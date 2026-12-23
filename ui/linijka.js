// Linijka nad wszystkimi oknami i pomiar prostokąta. Osobne, lekkie okno.
import { getCurrentWindow, LogicalSize, PhysicalPosition } from '@tauri-apps/api/window';
import { $t, jezykStart } from './czesci/jezyk.js';
import { pl } from './czesci/liczby.js';

await jezykStart();

const q = new URLSearchParams(location.search), okno = getCurrentWindow(), $ = (i) => document.getElementById(i);
const NAMM = +q.get('namm') || 3.78; // ile pikseli ekranu ma jeden milimetr
const JEDN = [['px', 1, 10, 5, 100], ['cm', NAMM * 10, NAMM, 5, 1], [$t('cale'), NAMM * 25.4, NAMM * 25.4 / 8, 4, 1]];
const zapis = (px, j) => (j ? pl((px / JEDN[j][1]).toFixed(j === 1 ? 1 : 2)) : Math.round(px)) + ' ' + JEDN[j][0];
const zamknij = () => okno.close();
$('j').title = $t('Zmień jednostkę');
$('r').title = $('r').ariaLabel = $t('Obróć');
$('x').title = $t('Zamknij (Esc)');
$('x').ariaLabel = $t('Zamknij');
$('h').textContent = $t('Przeciągnij myszą po ekranie, aby zmierzyć prostokąt. Esc zamyka.');
addEventListener('contextmenu', (e) => { e.preventDefault(); zamknij(); });

if (q.get('obszar')) obszar(); else linijka();

function linijka() {
  let j = 0, pion = false, kur = null;
  const l = $('l'), c = l.querySelector('canvas'), g = c.getContext('2d');
  l.style.display = 'block';
  l.style.opacity = q.get('krycie') || 1;
  const rysuj = () => {
    const d = devicePixelRatio || 1, w = Math.round(innerWidth * d), h = Math.round(innerHeight * d), dl = pion ? h : w, [, jed, krok, sr, opis] = JEDN[j], duzy = j === 2 ? 8 : 10;
    c.width = w; c.height = h;
    $('j').textContent = JEDN[j][0];
    g.fillStyle = g.strokeStyle = '#3b3113';
    g.font = '600 ' + 12.5 * d + "px 'Inter Variable', sans-serif";
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i * krok <= dl; i++) {
      const p = i * krok, glowny = i % duzy === 0, s = (glowny ? 24 : i % sr === 0 ? 17 : 10) * d;
      g.globalAlpha = glowny ? 1 : .6;
      g.lineWidth = Math.max(1, Math.round((glowny ? 1.4 : 1) * d));
      g.beginPath();
      const o = Math.round(p) + (g.lineWidth % 2) / 2;
      if (pion) { g.moveTo(0, o); g.lineTo(s, o); } else { g.moveTo(o, 0); g.lineTo(o, s); }
      g.stroke();
      if (glowny && i) { const t = String(j ? i / duzy : i / duzy * opis); pion ? g.fillText(t, 40 * d, p) : g.fillText(t, p, 35 * d); }
    }
    g.globalAlpha = 1;
    if (kur === null) return;
    g.strokeStyle = g.fillStyle = '#d3262b'; g.lineWidth = Math.max(1, Math.round(d));
    g.beginPath();
    pion ? (g.moveTo(0, kur + .5), g.lineTo(w, kur + .5)) : (g.moveTo(kur + .5, 0), g.lineTo(kur + .5, h));
    g.stroke();
    const t = zapis(kur, j), sz = g.measureText(t).width + 16 * d, x = pion ? 6 * d : Math.min(w - sz - 4 * d, kur + 6 * d), y = pion ? Math.min(h - 28 * d, kur + 5 * d) : h - 32 * d;
    g.beginPath(); g.roundRect(x, y, sz, 24 * d, 7 * d); g.fill();
    g.fillStyle = '#fff'; g.fillText(t, x + sz / 2, y + 12.5 * d);
  };
  addEventListener('resize', rysuj);
  document.fonts.ready.then(rysuj);
  l.addEventListener('pointermove', (e) => { kur = Math.round((pion ? e.clientY : e.clientX) * devicePixelRatio); if (e.target.closest('#m')) kur = null; rysuj(); });
  l.addEventListener('pointerleave', () => { kur = null; rysuj(); });
  l.addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.target.closest('button')) okno.startDragging(); });
  $('x').onclick = zamknij;
  $('j').onclick = () => { j = (j + 1) % 3; rysuj(); };
  $('r').onclick = async () => { pion = !pion; kur = null; document.body.className = pion ? 'pion' : ''; await okno.setSize(new LogicalSize(innerHeight, innerWidth)); rysuj(); };
  addEventListener('keydown', async (e) => {
    if (e.key === 'Escape') return zamknij();
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k) return;
    e.preventDefault();
    const p = await okno.outerPosition(), n = e.shiftKey ? 10 : 1;
    okno.setPosition(new PhysicalPosition(p.x + k[0] * n, p.y + k[1] * n));
  });
  rysuj();
}

function obszar() {
  const o = $('o'), p = $('p'), w = $('w');
  let od = null;
  o.style.display = 'block';
  o.addEventListener('pointerdown', (e) => { if (e.button) return; od = [e.clientX, e.clientY]; o.setPointerCapture(e.pointerId); $('h').style.display = 'none'; ruch(e); });
  o.addEventListener('pointermove', (e) => od && ruch(e));
  o.addEventListener('pointerup', () => { od = null; });
  addEventListener('keydown', (e) => e.key === 'Escape' && zamknij());
  function ruch(e) {
    const x = Math.min(od[0], e.clientX), y = Math.min(od[1], e.clientY), a = Math.abs(od[0] - e.clientX), b = Math.abs(od[1] - e.clientY), d = devicePixelRatio;
    Object.assign(p.style, { display: 'block', left: x + 'px', top: y + 'px', width: a + 'px', height: b + 'px' });
    w.textContent = Math.round(a * d) + ' × ' + Math.round(b * d) + ' px, ' + zapis(a * d, 1).replace(' cm', '') + ' × ' + zapis(b * d, 1);
    w.style.display = 'block';
    const s = w.offsetWidth;
    w.style.left = Math.max(8, Math.min(innerWidth - s - 8, x + a / 2 - s / 2)) + 'px';
    w.style.top = (y + b + 46 > innerHeight ? Math.max(8, y - 42) : y + b + 10) + 'px';
  }
}
