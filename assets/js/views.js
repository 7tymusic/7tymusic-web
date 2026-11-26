/* 7TY · navegación por apartados, calculadora de presupuestos y valoraciones */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var WA = '34673721316';
  var main = document.querySelector('main');
  if (!main) return;

  /* ── 1. la navegación va con las pestañas de site.js (una pestaña por grupo de apartados) ── */

  /* ── 2. calculadora de presupuestos ── */
  var SVC = [
    { id: 'mmb', t: 'Mix Master Básico', d: 'Hasta 7 pistas · 3 revisiones', p: 190 },
    { id: 'mma', t: 'Mix Master Avanzado', d: 'Pistas sin límite · 4 revisiones', p: 220 },
    { id: 'mb', t: 'Master Básico', d: '1 pista · 1 revisión', p: 45 },
    { id: 'ms', t: 'Master por stems', d: 'Hasta 6 pistas · 2 revisiones', p: 65 },
    { id: 'bc', t: 'Beat custom', d: 'Beat a medida con licencia exclusiva', p: 250 },
    { id: 'pc', t: 'Producción completa', d: 'Beat + mezcla + master, 100% regalías', p: 400 },
    { id: 'rec', t: 'Solo grabación', d: 'Sesión por horas', p: 0 }
  ];
  var C = { svc: 'mmb', songs: 1, rev: 0, hours: 0 };
  var LIM = { songs: [1, 20], rev: [0, 20], hours: [0, 40] };
  var eur = function (n) { return (Math.round(n * 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + '€'; };
  function disc(n) { return n >= 5 ? 15 : n >= 3 ? 10 : n >= 2 ? 5 : 0; }
  function svcOf() { return SVC.find(function (s) { return s.id === C.svc; }); }
  function calc() {
    var s = svcOf(), songs = s.id === 'rec' ? 0 : C.songs, base = s.p * songs, d = disc(songs), off = Math.round(base * d) / 100;
    var lines = [];
    if (songs) lines.push([s.t + ' × ' + songs + (songs === 1 ? ' tema' : ' temas'), base]);
    if (d) lines.push(['Descuento por ' + songs + ' temas (−' + d + '%)', -off]);
    if (C.rev) lines.push(['Revisiones extra × ' + C.rev, C.rev * 7]);
    if (C.hours) lines.push(['Grabación × ' + C.hours + ' h', C.hours * 40]);
    var total = lines.reduce(function (a, l) { return a + l[1]; }, 0);
    return { s: s, songs: songs, lines: lines, total: total, d: d };
  }
  function calcMsg(r) {
    return 'Hola 7TY, he calculado un presupuesto en la web:\n' + r.lines.map(function (l) { return '· ' + l[0] + ': ' + eur(l[1]); }).join('\n') + '\nTotal orientativo: ' + eur(r.total) + '\n\nMi proyecto: ';
  }
  function renderCalc() {
    var svcEl = $('#calc-svc'); if (!svcEl) return;
    svcEl.innerHTML = SVC.map(function (s) {
      var on = s.id === C.svc;
      return '<button type="button" class="calc-opt' + (on ? ' on' : '') + '" role="radio" aria-checked="' + on + '" data-svc-id="' + s.id + '"><b>' + s.t + '</b><span>' + s.d + '</span><em>' + (s.p ? s.p + '€' + (s.id === 'rec' ? '' : '/tema') : '40€/h') + '</em></button>';
    }).join('');
    var isRec = C.svc === 'rec';
    if (isRec && !C.hours) C.hours = 2;
    $('#calc-songs').textContent = isRec ? '—' : C.songs; $('#calc-rev').textContent = C.rev; $('#calc-hours').textContent = C.hours;
    document.querySelectorAll('[data-step="songs"]').forEach(function (b) { b.disabled = isRec; });
    var r = calc();
    document.querySelectorAll('.calc-tiers span').forEach(function (el, i) { el.classList.toggle('on', [5, 10, 15][i] === r.d); });
    $('#calc-lines').innerHTML = r.lines.length ? r.lines.map(function (l) { return '<li' + (l[1] < 0 ? ' class="off"' : '') + '><span>' + l[0] + '</span><b>' + eur(l[1]) + '</b></li>'; }).join('') : '<li><span>Elige un servicio</span><b>—</b></li>';
    $('#calc-total').textContent = eur(r.total);
    $('#calc-wa').href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(calcMsg(r));
  }
  if ($('#calc-svc')) {
    $('#calc-svc').addEventListener('click', function (e) {
      var b = e.target.closest('[data-svc-id]'); if (!b) return;
      var was = C.svc; C.svc = b.dataset.svcId; if (was === 'rec' && C.svc !== 'rec' && C.hours === 2) C.hours = 0;
      renderCalc(); var nb = document.querySelector('[data-svc-id="' + C.svc + '"]'); if (nb) nb.focus();
    });
    $('#calc-svc').addEventListener('keydown', function (e) {
      var k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!k) return; e.preventDefault();
      var i = SVC.findIndex(function (s) { return s.id === C.svc; }); C.svc = SVC[(i + k + SVC.length) % SVC.length].id; renderCalc();
      var nb = document.querySelector('[data-svc-id="' + C.svc + '"]'); if (nb) nb.focus();
    });
    document.querySelector('.calc').addEventListener('click', function (e) {
      var b = e.target.closest('[data-step]'); if (!b || b.disabled) return;
      var k = b.dataset.step, v = C[k] + (+b.dataset.d); C[k] = Math.min(LIM[k][1], Math.max(LIM[k][0], v)); renderCalc();
    });
    $('#calc-form').addEventListener('click', function () {
      var r = calc(), what = $('#c-what'), msg = $('#c-msg'); if (!what || !msg) return;
      var map = { mmb: 'Mezcla y master', mma: 'Mezcla y master', mb: 'Mezcla y master', ms: 'Mezcla y master', bc: 'Beat custom', pc: 'Beat custom', rec: 'Grabación' };
      what.value = map[r.s.id] || what.value;
      msg.value = calcMsg(r).replace(/^Hola 7TY, he/, 'He').replace(/\n\nMi proyecto: $/, '\n\nMi proyecto: ');
      msg.dispatchEvent(new Event('input', { bubbles: true }));
      setTimeout(function () { msg.focus(); msg.setSelectionRange(msg.value.length, msg.value.length); }, 50);
    });
    renderCalc();
  }

  /* ── 3. valoraciones (llegan por WhatsApp; se publican desde el panel) ── */
  var stars = 0, rate = $('#rate');
  function renderStars() {
    $('#rate-stars').innerHTML = [1, 2, 3, 4, 5].map(function (n) {
      return '<button type="button" role="radio" aria-checked="' + (n === stars) + '" aria-label="' + n + (n === 1 ? ' estrella' : ' estrellas') + '" data-star="' + n + '" class="' + (n <= stars ? 'on' : '') + '">★</button>';
    }).join('');
  }
  function rateMsg() {
    return 'Hola 7TY, te dejo mi valoración desde la web:\n' + '★★★★★'.slice(0, stars) + '☆☆☆☆☆'.slice(stars) + ' (' + stars + '/5)\n' +
      'Artista: ' + $('#rate-who').value.trim() + '\nServicio: ' + $('#rate-what').value + '\nOpinión: ' + $('#rate-text').value.trim() +
      '\n\n' + ($('#rate-ok').checked ? '✔ Acepto que se publique en la web con mi nombre artístico.' : '✘ No quiero que se publique en la web.');
  }
  function syncRate() { $('#rate-wa').href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent(rateMsg()); }
  if (rate) {
    renderStars(); syncRate();
    $('#rate-stars').addEventListener('click', function (e) { var b = e.target.closest('[data-star]'); if (!b) return; stars = +b.dataset.star; renderStars(); syncRate(); $('#rate-msg').textContent = ''; var nb = document.querySelector('[data-star="' + stars + '"]'); if (nb) nb.focus(); });
    $('#rate-stars').addEventListener('keydown', function (e) {
      var k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!k) return; e.preventDefault();
      stars = Math.min(5, Math.max(1, (stars || 0) + k)); renderStars(); syncRate(); var nb = document.querySelector('[data-star="' + stars + '"]'); if (nb) nb.focus();
    });
    rate.addEventListener('input', function () { syncRate(); $('#rate-msg').textContent = ''; });
    rate.addEventListener('change', syncRate);
    rate.addEventListener('submit', function (e) { e.preventDefault(); });
    $('#rate-wa').addEventListener('click', function (e) {
      var err = !stars ? 'ELIGE DE 1 A 5 ESTRELLAS' : !$('#rate-who').value.trim() ? 'FALTA TU NOMBRE ARTÍSTICO' : !$('#rate-text').value.trim() ? 'CUÉNTANOS TU OPINIÓN' : '';
      if (err) { e.preventDefault(); $('#rate-msg').textContent = err; return; }
      syncRate(); $('#rate-msg').textContent = '¡GRACIAS! ABRIENDO WHATSAPP…';
    });
  }
})();
