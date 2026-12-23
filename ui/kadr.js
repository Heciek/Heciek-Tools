// Zatrzymany obraz ekranu. Służy do zrzutu z edycją i do pobierania koloru. Jedno okno na monitor.
import { wolaj, blad } from './most.js';
import { invoke } from '@tauri-apps/api/core';
import { L } from './czesci/lucide.js';
import { $t, jezykStart } from './czesci/jezyk.js';
import { naHex, zapis, jasny } from './czesci/barwy.js';
import { rysuj, pudlo, granice, trafiony, przesun, wys } from './czesci/rysunek.js';

await jezykStart();

const q = new URLSearchParams(location.search), nr = +q.get('nr') || 0, kolor = q.get('co') === 'kolor', $ = (i) => document.getElementById(i);
const o = $('o'), T = $('t'), G = $('g'), g = G.getContext('2d');
let W = 0, H = 0, koniec = false, opcje = {};

const anuluj = () => { if (!koniec) { koniec = true; wolaj('zaznacz_anuluj'); } };
// Piksele obrazu na jeden piksel strony. Obraz zawsze wypełnia cały monitor.
const kx = () => W / innerWidth, ky = () => H / innerHeight;
const punkt = (e) => [Math.max(0, Math.min(W, e.clientX * kx())), Math.max(0, Math.min(H, e.clientY * ky()))];
function podpowiedz(t, x = $t('Esc anuluje'), zle = false) { $('h').hidden = !t; $('d').textContent = t || ''; $('x').textContent = x; $('h').className = zle ? 'zle' : ''; }

addEventListener('contextmenu', (e) => { e.preventDefault(); if (e.target.id !== 'e') wstecz(); });
let wstecz = anuluj;

async function start() {
  let dane;
  try {
    const [b, d] = await Promise.all([wolaj('kadr_obraz', { nr }), wolaj('kadr_dane')]);
    const [w, h] = new Uint32Array(b, 0, 2);
    dane = new ImageData(new Uint8ClampedArray(b, 8, w * h * 4), w, h);
    W = T.width = w; H = T.height = h; opcje = d;
  } catch (e) { return anuluj(); }
  T.getContext('2d', { alpha: false }).putImageData(dane, 0, 0);
  if (kolor) lupa(dane.data); else zrzut();
  document.fonts.ready.then(() => requestAnimationFrame(() => wolaj('zaznacz_gotowe', { nr })));
  setTimeout(() => wolaj('zaznacz_gotowe', { nr }), 600);
}

/* ---------- kolor ---------- */
function lupa(D) {
  const N = 17, l = $('l'), lc = l.querySelector('canvas'), c = lc.getContext('2d'), m = document.createElement('canvas'), k = m.getContext('2d'), zebrane = [];
  let x = -1, y = 0;
  m.width = m.height = N;
  $('z').hidden = true;
  podpowiedz($t('Kliknij, aby skopiować kolor. Shift i kliknięcie zbiera paletę.'));
  const barwa = () => { const i = (y * W + x) * 4; return naHex(D[i], D[i + 1], D[i + 2]); };
  function pokaz(cx, cy) {
    const b = k.createImageData(N, N), r = N >> 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = x + i - r, v = y + j - r, p = (j * N + i) * 4, s = (v * W + u) * 4, jest = u >= 0 && v >= 0 && u < W && v < H;
      for (let n = 0; n < 3; n++) b.data[p + n] = jest ? D[s + n] : 20;
      b.data[p + 3] = 255;
    }
    k.putImageData(b, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(m, 0, 0, 374, 374);
    c.strokeStyle = 'rgba(128,128,128,.28)'; c.lineWidth = 1;
    c.beginPath();
    for (let i = 1; i < N; i++) { c.moveTo(i * 22 + .5, 0); c.lineTo(i * 22 + .5, 374); c.moveTo(0, i * 22 + .5); c.lineTo(374, i * 22 + .5); }
    c.stroke();
    const h = barwa();
    c.lineWidth = 5; c.strokeStyle = '#000'; c.strokeRect(r * 22 - 1, r * 22 - 1, 24, 24);
    c.lineWidth = 2.5; c.strokeStyle = '#fff'; c.strokeRect(r * 22 - 1, r * 22 - 1, 24, 24);
    l.querySelector('b').style.background = h;
    l.querySelector('span').textContent = zapis(h, opcje.kf || 0);
    l.hidden = false;
    const w = l.offsetWidth, hh = l.offsetHeight;
    l.style.transform = `translate(${cx + 26 + w > innerWidth ? cx - 26 - w : cx + 26}px,${cy + 26 + hh > innerHeight ? cy - 26 - hh : cy + 26}px)`;
  }
  const ustaw = (a, b) => { x = Math.max(0, Math.min(W - 1, a)); y = Math.max(0, Math.min(H - 1, b)); };
  o.addEventListener('pointermove', (e) => { ustaw(Math.floor(e.clientX * kx()), Math.floor(e.clientY * ky())); pokaz(e.clientX, e.clientY); });
  document.documentElement.addEventListener('pointerleave', () => { l.hidden = true; });
  const wez = async (zbieraj) => {
    if (koniec || x < 0) return;
    const h = barwa();
    if (zebrane.at(-1) !== h) zebrane.push(h);
    if (zbieraj && zebrane.length < 12) {
      const b = document.createElement('b'); b.style.background = h;
      if ($('k').childElementCount < zebrane.length) $('k').append(b);
      $('k').hidden = false;
      return podpowiedz($t('Shift i kliknięcie dodaje kolejny kolor. Enter kończy.'));
    }
    oddaj();
  };
  const oddaj = async () => {
    koniec = true;
    try { await wolaj('kolory_gotowe', { kolory: zebrane, tekst: zapis(zebrane.at(-1), opcje.kf || 0) }); } catch (e) { koniec = false; podpowiedz(blad(e), undefined, true); }
  };
  o.addEventListener('pointerdown', (e) => { if (e.button === 0) { ustaw(Math.floor(e.clientX * kx()), Math.floor(e.clientY * ky())); wez(e.shiftKey); } });
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return anuluj();
    if (e.key === 'Enter' && !koniec) { e.preventDefault(); return zebrane.length ? oddaj() : wez(false); }
    const r = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!r || x < 0) return;
    e.preventDefault();
    const n = e.shiftKey ? 10 : 1;
    ustaw(x + r[0] * n, y + r[1] * n);
    pokaz((x + .5) / kx(), (y + .5) / ky());
  });
}

/* ---------- zrzut ---------- */
const KOLORY = ['#ff3b30', '#ff9500', '#ffd60a', '#30c553', '#1a6dff', '#ffffff', '#16181d'];
const GRUBE = [3, 5, 8];
const IK = { wsk: L['mouse-pointer-2'], strz: L['arrow-up-right'], ram: L['square'], olo: L['pencil'], tek: L['type'], zam: L['grid-3x3'], cof: L['undo-2'], pon: L['redo-2'], x: L['x'] };
const UCHWYTY = [[0, 0, 'nwse'], [.5, 0, 'ns'], [1, 0, 'nesw'], [1, .5, 'ew'], [1, 1, 'nwse'], [.5, 1, 'ns'], [0, 1, 'nesw'], [0, .5, 'ew']];

function zrzut() {
  const p = $('p'), w = $('w'), n = $('n'), pole = $('e');
  let r = null, edycja = false, narz = 'strz', kol = KOLORY[0], gr = 1, el = [], bylo = [], bedzie = [], wyb = -1, ruch = null, szkic = null, pisze = null, czeka = false, praca = false;
  try { const z = JSON.parse(localStorage.kadr || '{}'); if (KOLORY.includes(z.kol)) kol = z.kol; if (GRUBE[z.gr]) gr = z.gr; } catch (e) { /* bez zapisanych wyborów */ }
  const grubosc = () => GRUBE[gr] * kx();
  const opis = $t('Zaznacz fragment albo kliknij, aby wziąć cały ekran');
  podpowiedz(opis);

  /* rysowanie */
  const maluj = () => { if (czeka) return; czeka = true; requestAnimationFrame(() => { czeka = false; obraz(true); }); };
  function obraz(znaki) {
    if (G.width !== W) { if (!el.length && !szkic) return; G.width = W; G.height = H; }
    g.clearRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
    rysuj(g, [...el.filter((_, i) => !pisze || pisze.i !== i), ...(szkic ? [szkic] : [])], T, jasny);
    if (znaki && wyb >= 0 && el[wyb]) {
      const b = granice(g, el[wyb]), l = 6 * kx();
      g.setLineDash([5 * kx(), 4 * kx()]); g.lineWidth = 1.5 * kx();
      for (const [c, d] of [['#000', 0], ['#fff', 4.5 * kx()]]) { g.strokeStyle = c; g.lineDashOffset = d; g.strokeRect(b.x - l, b.y - l, b.w + 2 * l, b.h + 2 * l); }
    }
    g.restore();
  }
  function ramka() {
    const x = r.x / kx(), y = r.y / ky(), sz = r.w / kx(), wy = r.h / ky();
    p.hidden = w.hidden = false;
    $('z').hidden = true;
    Object.assign(p.style, { left: x + 'px', top: y + 'px', width: sz + 'px', height: wy + 'px' });
    w.textContent = Math.round(r.w) + ' × ' + Math.round(r.h);
    w.style.left = Math.max(8, Math.min(innerWidth - w.offsetWidth - 8, x)) + 'px';
    w.style.top = (y > 44 ? y - 38 : y + 10) + 'px';
    if (!edycja) return;
    // Pasek staje pod zaznaczeniem, a gdy nie ma tam miejsca, nad nim albo w środku.
    const a = n.offsetWidth, b = n.offsetHeight, py = y + wy + 14 + b < innerHeight - 6 ? y + wy + 14 : y - 52 - b > 6 ? y - 52 - b : innerHeight - b - 16;
    n.style.transform = `translate(${Math.round(Math.max(8, Math.min(innerWidth - a - 8, x + sz / 2 - a / 2)))}px,${Math.round(py)}px)`;
  }

  /* historia */
  const zmien = (l) => { bylo.push(el); bedzie = []; el = l; odswiez(); };
  const cofnij = () => { if (bylo.length) { bedzie.push(el); el = bylo.pop(); wyb = -1; odswiez(); } };
  const ponow = () => { if (bedzie.length) { bylo.push(el); el = bedzie.pop(); wyb = -1; odswiez(); } };

  /* pasek */
  const NARZ = [['wsk', $t('Przesuń i zaznacz')], ['strz', $t('Strzałka')], ['ram', $t('Ramka')], ['olo', $t('Ołówek')], ['tek', $t('Tekst')], ['zam', $t('Zamazywanie')]];
  const prz = (h, t, f, kl) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = h; b.title = t; b.ariaLabel = t; if (kl) b.className = kl; b.onclick = () => { zatwierdz(); f(); b.blur(); }; n.append(b); return b; };
  const kreska = () => n.append(document.createElement('u'));
  const ik = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IK[k]}"/></svg>`;
  const napis = (b, t) => { b.textContent = t; return b; };
  const pn = NARZ.map(([k, t], i) => prz(ik(k), t + ' (' + (i + 1) + ')', () => narzedzie(k)));
  kreska();
  const NK = [$t('Czerwony'), $t('Pomarańczowy'), $t('Żółty'), $t('Zielony'), $t('Niebieski'), $t('Biały'), $t('Czarny')];
  const pk = KOLORY.map((c, i) => prz(`<b style="background:${c}"></b>`, NK[i], () => { kol = c; wybrany({ c }); }, 'c'));
  kreska();
  const pg = [$t('Cienko'), $t('Średnio'), $t('Grubo')].map((t, i) => prz(`<b style="width:${5 + i * 4}px;height:${5 + i * 4}px"></b>`, t, () => { gr = i; wybrany({ s: grubosc() }); }, 's'));
  kreska();
  const pc = prz(ik('cof'), $t('Cofnij') + ' (Ctrl + Z)', cofnij), pp = prz(ik('pon'), $t('Ponów') + ' (Ctrl + Y)', ponow);
  kreska();
  prz(ik('x'), $t('Anuluj') + ' (Esc)', anuluj);
  napis(prz('', $t('Zapisz w folderze Obrazy') + ' (Ctrl + S)', () => oddaj('zapisz'), 't'), $t('Zapisz'));
  napis(prz('', $t('Kopiuj do schowka') + ' (Ctrl + C)', () => oddaj('kopiuj'), 't g'), $t('Kopiuj'));
  function wybrany(z) {
    try { localStorage.kadr = JSON.stringify({ kol, gr }); } catch (e) { /* bez zapisu */ }
    if (wyb >= 0 && el[wyb]) zmien(el.map((x, i) => (i === wyb ? { ...x, ...z } : x))); else odswiez();
  }
  function narzedzie(k) { narz = k; wyb = -1; odswiez(); }
  function odswiez() {
    if (!edycja) return;
    NARZ.forEach(([k], i) => { pn[i].ariaPressed = String(narz === k); });
    KOLORY.forEach((c, i) => { pk[i].ariaPressed = String(kol === c); });
    pg.forEach((b, i) => { b.ariaPressed = String(gr === i); });
    pc.disabled = !bylo.length; pp.disabled = !bedzie.length;
    o.style.cursor = { wsk: 'default', tek: 'text' }[narz] || 'crosshair';
    maluj();
  }

  /* tekst */
  function pisz(i, x, y) {
    const e = i >= 0 ? el[i] : { r: 'tek', x, y: y - wys({ s: grubosc() }) * .62, c: kol, s: grubosc(), t: '' };
    pisze = { i, e }; wyb = -1;
    pole.value = e.t; pole.hidden = false;
    const c = jasny(e.c) ? 'rgba(0,0,0,.72)' : 'rgba(255,255,255,.92)';
    Object.assign(pole.style, { left: e.x / kx() + 'px', top: e.y / ky() + 'px', fontSize: wys(e) / kx() + 'px', color: e.c, caretColor: e.c, textShadow: [[1, 1], [-1, 1], [1, -1], [-1, -1], [0, 1.5], [0, -1.5], [1.5, 0], [-1.5, 0]].map(([a, b]) => `${a}px ${b}px 1px ${c}`).join(',') });
    szer(); maluj();
    setTimeout(() => pole.focus(), 0);
  }
  function szer() { pole.style.width = '10px'; pole.style.height = '0'; pole.style.width = pole.scrollWidth + 6 + 'px'; pole.style.height = pole.scrollHeight + 'px'; }
  function zatwierdz() {
    if (!pisze) return false;
    const { i, e } = pisze, t = pole.value.replace(/\s+$/, '');
    pisze = null; pole.hidden = true; pole.blur();
    if (i < 0 ? t : t !== e.t) zmien(i < 0 ? [...el, { ...e, t }] : t ? el.map((x, j) => (j === i ? { ...e, t } : x)) : el.filter((_, j) => j !== i)); else maluj();
    return true;
  }
  pole.addEventListener('input', szer);
  pole.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); zatwierdz(); }
  });

  /* mysz */
  UCHWYTY.forEach(([a, b, k], i) => { const u = document.createElement('i'); Object.assign(u.style, { left: a * 100 + '%', top: b * 100 + '%', cursor: k + '-resize' }); u.dataset.i = i; u.hidden = true; p.append(u); });
  const wsrod = (x, y) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
  o.addEventListener('pointerdown', (e) => {
    if (e.button || koniec || praca || e.target === pole || e.target.closest('#n')) return;
    const [x, y] = punkt(e);
    if (zatwierdz()) return;
    e.preventDefault();
    o.setPointerCapture(e.pointerId);
    if (!$('h').hidden && edycja) podpowiedz('');
    if (!edycja) { ruch = { t: 'nowy', x, y }; return; }
    if (e.target.dataset.i) { ruch = { t: 'uchwyt', u: UCHWYTY[e.target.dataset.i], r, x, y }; return; }
    if (!wsrod(x, y)) {
      // Dopóki nic nie narysowano, można po prostu zaznaczyć od nowa.
      if (!el.length && !bylo.length) ruch = { t: 'nowy', x, y, stary: r };
      return;
    }
    const i = narz === 'wsk' || narz === 'tek' ? trafiony(g, el, x, y, 6 * kx()) : -1;
    if (narz === 'wsk') { wyb = i; ruch = i >= 0 ? { t: 'element', x, y, i, e: el[i], el } : { t: 'kadr', x, y, r }; return odswiez(); }
    if (narz === 'tek') return pisz(i >= 0 && el[i].r === 'tek' ? i : -1, x, y);
    ruch = { t: 'rysuj', x, y };
    if (narz === 'olo') szkic = { r: 'olo', c: kol, s: grubosc(), p: [[x, y]] };
    else szkic = { r: narz, c: kol, s: grubosc(), x, y, w: 0, h: 0, los: Math.random() * 1e9 | 1 };
  });
  o.addEventListener('pointermove', (e) => {
    if (!ruch) return;
    const [x, y] = punkt(e), dx = x - ruch.x, dy = y - ruch.y;
    if (ruch.t === 'nowy') {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4 && !ruch.duzy) return;
      ruch.duzy = true; edycja = false; n.hidden = true; uchwyty(true);
      r = calkowite({ x: ruch.x, y: ruch.y, w: dx, h: dy });
      podpowiedz('');
      return ramka();
    }
    if (ruch.t === 'uchwyt') {
      const [a, b] = ruch.u, s = ruch.r, q2 = { ...s };
      if (a === 0) { q2.x += dx; q2.w -= dx; } if (a === 1) q2.w += dx;
      if (b === 0) { q2.y += dy; q2.h -= dy; } if (b === 1) q2.h += dy;
      r = calkowite(q2);
      ramka(); return maluj();
    }
    if (ruch.t === 'kadr') { const s = ruch.r; r = { ...s, x: Math.round(Math.max(0, Math.min(W - s.w, s.x + dx))), y: Math.round(Math.max(0, Math.min(H - s.h, s.y + dy))) }; ramka(); return maluj(); }
    if (ruch.t === 'element') { if (!ruch.dalej && Math.hypot(dx, dy) < 3) return; ruch.dalej = true; el = ruch.el.map((q2, i) => (i === ruch.i ? przesun(ruch.e, dx, dy) : q2)); return maluj(); }
    if (narz === 'olo') { for (const c of e.getCoalescedEvents?.() || [e]) { const t = punkt(c), u = szkic.p.at(-1); if (Math.hypot(t[0] - u[0], t[1] - u[1]) > 2) szkic.p.push(t); } return maluj(); }
    let a = dx, b = dy;
    if (e.shiftKey) {
      if (narz === 'strz') { const k = Math.round(Math.atan2(b, a) / (Math.PI / 4)) * Math.PI / 4, d = Math.hypot(a, b); a = Math.cos(k) * d; b = Math.sin(k) * d; }
      else { const d = Math.max(Math.abs(a), Math.abs(b)); a = Math.sign(a || 1) * d; b = Math.sign(b || 1) * d; }
    }
    szkic = { ...szkic, w: a, h: b };
    maluj();
  });
  const pusc = (e) => {
    if (!ruch) return;
    const t = ruch;
    ruch = null;
    if (t.t === 'nowy') {
      if (!t.duzy && t.stary) return;
      if (!t.duzy || r.w < 4 || r.h < 4) r = { x: 0, y: 0, w: W, h: H };
      return zacznij();
    }
    if (t.t === 'element' && t.dalej) { bylo.push(t.el); bedzie = []; }
    if (t.t === 'rysuj') {
      const s = szkic, dosc = s.r === 'olo' ? s.p.length > 1 : Math.hypot(s.w, s.h) > 5 * kx();
      szkic = null;
      if (dosc) return zmien([...el, s.r === 'olo' || s.r === 'strz' ? s : { ...s, ...pudlo(s) }]);
    }
    odswiez();
  };
  o.addEventListener('pointerup', pusc);
  o.addEventListener('pointercancel', pusc);
  o.addEventListener('dblclick', (e) => { if (!edycja || narz !== 'wsk' || e.target.closest('#n')) return; const [x, y] = punkt(e), i = trafiony(g, el, x, y, 6 * kx()); if (i >= 0 && el[i].r === 'tek') pisz(i); });
  function calkowite(s) { const b = pudlo(s), x = Math.round(Math.max(0, b.x)), y = Math.round(Math.max(0, b.y)); return { x, y, w: Math.max(1, Math.round(Math.min(W, b.x + b.w)) - x), h: Math.max(1, Math.round(Math.min(H, b.y + b.h)) - y) }; }
  const uchwyty = (h) => p.querySelectorAll('i').forEach((u) => { u.hidden = h; });
  function zacznij() {
    edycja = true;
    podpowiedz('');
    n.hidden = false; uchwyty(false);
    wolaj('kadr_wybrano', { nr });
    odswiez(); ramka();
  }

  /* klawisze */
  wstecz = () => { if (zatwierdz()) return; if (wyb >= 0) { wyb = -1; return odswiez(); } anuluj(); };
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') { e.preventDefault(); return wstecz(); }
    if (!edycja || praca || ruch) return;
    const zrob = c && k === 'z' ? (e.shiftKey ? ponow : cofnij) : c && k === 'y' ? ponow : c && k === 'c' ? () => oddaj('kopiuj') : c && k === 's' ? () => oddaj('zapisz') : e.key === 'Enter' && e.target.tagName !== 'BUTTON' ? () => oddaj('kopiuj')
      : (e.key === 'Delete' || e.key === 'Backspace') && wyb >= 0 ? () => { const i = wyb; wyb = -1; zmien(el.filter((_, j) => j !== i)); } : !c && !e.altKey && NARZ[+e.key - 1] ? () => narzedzie(NARZ[+e.key - 1][0]) : null;
    if (zrob) { e.preventDefault(); zrob(); }
  });

  /* wynik */
  async function oddaj(co) {
    if (praca || koniec) return;
    praca = true;
    wyb = -1;
    obraz(false);
    const c = document.createElement('canvas'), d = c.getContext('2d', { alpha: false, willReadFrequently: true });
    c.width = r.w; c.height = r.h;
    d.drawImage(T, -r.x, -r.y);
    if (G.width === W) d.drawImage(G, -r.x, -r.y);
    const t = new Date(), z = (x) => String(x).padStart(2, '0');
    try {
      await invoke('zrzut_gotowy', new Uint8Array(d.getImageData(0, 0, r.w, r.h).data.buffer), { headers: { 'x-w': String(r.w), 'x-h': String(r.h), 'x-co': co === 'kopiuj' && opcje.za ? 'oba' : co, 'x-czas': `${t.getFullYear()}-${z(t.getMonth() + 1)}-${z(t.getDate())} ${z(t.getHours())}.${z(t.getMinutes())}.${z(t.getSeconds())}` } });
      koniec = true;
    } catch (e) { praca = false; podpowiedz(blad(e), $t('Spróbuj jeszcze raz'), true); }
  }
  if (DEV) window.K = { stan: () => ({ r, el, wyb, narz, bylo, bedzie }) };
}

start();
