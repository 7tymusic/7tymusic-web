// Genera content/agenda.json a partir del calendario publicado de Apple (iCloud).
//
// Solo guarda los huecos LIBRES dentro del horario del estudio. Nunca escribe
// títulos, notas, ubicaciones ni horas exactas de los eventos: en la web
// pública solo se ve cuándo hay hueco.
//
// Variables de entorno:
//   AGENDA_ICS_URL   enlace del calendario (webcal:// o https://)   [obligatoria, salvo AGENDA_ICS_FILE]
//   AGENDA_ICS_FILE  ruta a un .ics local (para pruebas)
//   AGENDA_DIAS      cuántos días hacia delante se publican           (14)
//   AGENDA_INICIO    hora a la que abre el estudio, HH:MM             (10:00)
//   AGENDA_FIN       hora a la que cierra el estudio, HH:MM           (22:00)
//   AGENDA_MINIMO    duración mínima de un hueco, en minutos          (60)
//   AGENDA_MARGEN    margen antes y después de cada evento, minutos   (0)
//   AGENDA_SALIDA    archivo de salida                                (../content/agenda.json)

import ICAL from 'ical.js';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const TZ = 'Europe/Madrid';
const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

const DIAS = clampInt(env.AGENDA_DIAS, 14, 1, 60);
const INICIO = hhmm(env.AGENDA_INICIO, '10:00');
const FIN = hhmm(env.AGENDA_FIN, '22:00');
const MINIMO = clampInt(env.AGENDA_MINIMO, 60, 15, 720) * 60e3;
const MARGEN = clampInt(env.AGENDA_MARGEN, 0, 0, 240) * 60e3;
const SALIDA = path.resolve(here, env.AGENDA_SALIDA || '../content/agenda.json');

function clampInt(v, def, min, max) { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; }
function hhmm(v, def) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim()) || /^(\d{1,2}):(\d{2})$/.exec(def); return +m[1] * 60 + +m[2]; }

// ── zona horaria de Madrid sin librerías ──
const dtf = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
function parts(ms) { const o = {}; for (const p of dtf.formatToParts(new Date(ms))) o[p.type] = +p.value || p.value; return o; }
function offsetMs(ms) { const p = parts(ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; }
// hora de pared en Madrid → instante UTC (ms)
function madrid(y, mo, d, minutes) {
  const guess = Date.UTC(y, mo - 1, d, 0, minutes);
  let t = guess - offsetMs(guess);
  t = guess - offsetMs(t);
  return t;
}
function isoMadrid(ms) {
  const p = parts(ms), off = Math.round(offsetMs(ms) / 60e3), s = off < 0 ? '-' : '+', a = Math.abs(off);
  const z = (n) => String(n).padStart(2, '0');
  return `${p.year}-${z(p.month)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}:00${s}${z(Math.floor(a / 60))}:${z(a % 60)}`;
}

async function loadIcs() {
  if (env.AGENDA_ICS_FILE) return readFile(env.AGENDA_ICS_FILE, 'utf8');
  const raw = String(env.AGENDA_ICS_URL || '').trim();
  if (!raw) throw new Error('Falta AGENDA_ICS_URL (el enlace del calendario de iCloud).');
  const url = raw.replace(/^webcals?:\/\//i, 'https://');
  const res = await fetch(url, { headers: { 'user-agent': '7tymusic-agenda' } });
  if (!res.ok) throw new Error(`iCloud respondió ${res.status} al descargar el calendario.`);
  const txt = await res.text();
  if (!/BEGIN:VCALENDAR/.test(txt)) throw new Error('El enlace no devolvió un calendario (.ics).');
  return txt;
}

function busyIntervals(icsText, from, to) {
  const comp = new ICAL.Component(ICAL.parse(icsText));
  for (const tz of comp.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const vevents = comp.getAllSubcomponents('vevent');
  // las excepciones de eventos repetidos (RECURRENCE-ID) se aplican al evento padre
  const overrides = new Map();
  for (const v of vevents) {
    if (v.hasProperty('recurrence-id')) {
      const uid = v.getFirstPropertyValue('uid');
      if (!overrides.has(uid)) overrides.set(uid, []);
      overrides.get(uid).push(v);
    }
  }

  const out = [];
  const add = (startMs, endMs, allDay, transp, status) => {
    if (String(transp || '').toUpperCase() === 'TRANSPARENT') return; // marcado como «libre»
    if (String(status || '').toUpperCase() === 'CANCELLED') return;
    if (endMs <= from || startMs >= to) return;
    out.push([startMs - MARGEN, endMs + MARGEN]);
  };
  const toMs = (t) => {
    if (t.isDate) return madrid(t.year, t.month, t.day, 0); // día completo: medianoche de Madrid
    return t.toJSDate().getTime();
  };

  for (const v of vevents) {
    if (v.hasProperty('recurrence-id')) continue;
    const ev = new ICAL.Event(v);
    for (const o of overrides.get(ev.uid) || []) ev.relateException(o);
    const transp = v.getFirstPropertyValue('transp'), status = v.getFirstPropertyValue('status');

    if (!ev.isRecurring()) {
      if (!ev.startDate) continue;
      const s = toMs(ev.startDate), e = ev.endDate ? toMs(ev.endDate) : s + (ev.startDate.isDate ? 864e5 : 0);
      add(s, e, ev.startDate.isDate, transp, status);
      continue;
    }
    const it = ev.iterator();
    let next, guard = 0;
    while ((next = it.next()) && guard++ < 5000) {
      const occ = ev.getOccurrenceDetails(next);
      const s = toMs(occ.startDate), e = toMs(occ.endDate);
      if (s >= to) break;
      const item = occ.item?.component || v;
      add(s, e, occ.startDate.isDate, item.getFirstPropertyValue('transp') ?? transp, item.getFirstPropertyValue('status') ?? status);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
}

function freeSlots(busy, now) {
  const today = parts(now);
  const days = [];
  for (let i = 0; i < DIAS; i++) {
    const base = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    const y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1, d = base.getUTCDate();
    let open = madrid(y, mo, d, INICIO), close = madrid(y, mo, d, FIN);
    if (FIN <= INICIO) close = madrid(y, mo, d + 1, FIN); // horario que pasa de medianoche
    if (open < now) open = now; // de hoy, solo lo que queda
    const free = [];
    let cur = open;
    for (const [s, e] of busy) {
      if (e <= cur || s >= close) continue;
      if (s > cur) free.push([cur, Math.min(s, close)]);
      cur = Math.max(cur, e);
      if (cur >= close) break;
    }
    if (cur < close) free.push([cur, close]);
    const slots = free
      .map(([s, e]) => [Math.ceil(s / 18e5) * 18e5, Math.floor(e / 18e5) * 18e5]) // redondeo a medias horas
      .filter(([s, e]) => e - s >= MINIMO)
      .map(([s, e]) => [isoMadrid(s), isoMadrid(e)]);
    days.push({ date: `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`, free: slots });
  }
  return days;
}

async function main() {
  const now = Date.now();
  const ics = await loadIcs();
  const from = now - 864e5, to = now + (DIAS + 1) * 864e5;
  const busy = busyIntervals(ics, from, to);
  const days = freeSlots(busy, now);

  const z = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const data = { tz: TZ, open: z(INICIO), close: z(FIN), days };

  // solo se reescribe si cambian los huecos (así no hay un commit cada hora sin motivo)
  let prev = null;
  try { prev = JSON.parse(await readFile(SALIDA, 'utf8')); } catch {}
  const same = prev && JSON.stringify({ tz: prev.tz, open: prev.open, close: prev.close, days: prev.days }) === JSON.stringify(data);
  const lastUpd = prev && Date.parse(prev.updated);
  // aun sin cambios, se refresca la fecha una vez al día para que la web sepa que sigue al día
  if (same && isFinite(lastUpd) && now - lastUpd < 20 * 3600e3) {
    console.log('Agenda sin cambios.');
    return;
  }
  await writeFile(SALIDA, JSON.stringify({ updated: new Date(now).toISOString(), ...data }, null, 2) + '\n');
  const total = days.reduce((n, d) => n + d.free.length, 0);
  console.log(`Agenda actualizada: ${total} huecos libres en ${DIAS} días (${busy.length} bloques ocupados leídos).`);
}

main().catch((e) => { console.error('Error:', e.message); process.exit(1); });
