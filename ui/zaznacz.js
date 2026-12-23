// Przyciemniony ekran, na którym zaznacza się fragment do odczytania tekstu albo do nagrania.
import { wolaj } from './most.js';
import { $t, jezykStart } from './czesci/jezyk.js';

await jezykStart();

const q = new URLSearchParams(location.search), nr = +q.get('nr') || 0, tekst = q.get('co') === 'tekst', $ = (i) => document.getElementById(i);
const o = $('o'), p = $('p'), w = $('w');
let od = null, koniec = false;

$('t').textContent = tekst ? $t('Zaznacz tekst, który chcesz skopiować') : $t('Zaznacz fragment do nagrania albo kliknij, aby nagrać cały ekran');
$('e').textContent = $t('Esc anuluje');
const anuluj = () => { if (!koniec) { koniec = true; wolaj('zaznacz_anuluj'); } };
const ramka = (e) => ({ x: Math.min(od[0], e.clientX), y: Math.min(od[1], e.clientY), w: Math.abs(od[0] - e.clientX), h: Math.abs(od[1] - e.clientY) });

function ruch(e) {
  const r = ramka(e), d = devicePixelRatio;
  if (r.w < 4 && r.h < 4) return;
  o.className = 'f';
  Object.assign(p.style, { display: 'block', left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  w.textContent = Math.round(r.w * d) + ' × ' + Math.round(r.h * d);
  w.style.display = 'block';
  w.style.left = Math.max(8, Math.min(innerWidth - w.offsetWidth - 8, r.x + r.w / 2 - w.offsetWidth / 2)) + 'px';
  w.style.top = (r.y + r.h + 44 > innerHeight ? Math.max(8, r.y + r.h - 42) : r.y + r.h + 10) + 'px';
}

addEventListener('contextmenu', (e) => { e.preventDefault(); anuluj(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape') anuluj(); });
o.addEventListener('pointerdown', (e) => { if (e.button) return; od = [e.clientX, e.clientY]; o.setPointerCapture(e.pointerId); $('h').style.display = 'none'; });
o.addEventListener('pointermove', (e) => od && ruch(e));
o.addEventListener('pointercancel', anuluj);
o.addEventListener('pointerup', (e) => {
  if (!od || koniec) return;
  const r = ramka(e), d = devicePixelRatio;
  // Samo kliknięcie znaczy cały ekran, ale tekst z całego ekranu to zwykle przypadek, więc prosimy o zaznaczenie.
  if (tekst && (r.w * d < 8 || r.h * d < 8)) { od = null; o.className = ''; p.style.display = w.style.display = 'none'; $('h').style.display = ''; return; }
  koniec = true;
  wolaj('zaznaczono', { nr, x: r.x * d, y: r.y * d, w: r.w * d, h: r.h * d });
});
document.fonts.ready.then(() => requestAnimationFrame(() => wolaj('zaznacz_gotowe', { nr })));
setTimeout(() => wolaj('zaznacz_gotowe', { nr }), 600);
