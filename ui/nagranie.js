// Panel nagrywania: odlicza, pokazuje czas i kończy. Na nagraniu go nie widać.
import { getCurrentWindow } from '@tauri-apps/api/window';
import { wolaj } from './most.js';
import { minuty } from './czesci/liczby.js';
import { $t, jezykStart } from './czesci/jezyk.js';

await jezykStart();

const $ = (i) => document.getElementById(i), t = $('t'), b = $('b'), p = $('p');
let zegar = 0, trwa = false, koniec = false;

const stop = () => { if (koniec) return; koniec = true; clearInterval(zegar); b.disabled = true; if (trwa) t.textContent = $t('Zapisuję'); wolaj('nagranie_stop'); };
b.textContent = $t('Anuluj');
b.onclick = stop;
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !trwa) stop(); });
p.addEventListener('pointerdown', (e) => { if (e.button === 0 && e.target !== b) getCurrentWindow().startDragging(); });

async function start() {
  t.className = '';
  t.textContent = $t('Startuję');
  b.disabled = true;
  try { await wolaj('nagranie_start'); } catch (e) { return; } // okno aplikacji pokaże powód
  if (koniec) return;
  const od = (await wolaj('nagranie_stan')).od || Date.now(), pisz = () => { t.textContent = minuty(Math.floor((Date.now() - od) / 1000)); };
  trwa = true;
  p.className = 't';
  b.textContent = $t('Zakończ');
  b.disabled = false;
  pisz();
  zegar = setInterval(pisz, 500);
}

let n = 3;
document.fonts.ready.then(() => requestAnimationFrame(() => {
  wolaj('nagranie_gotowe');
  const i = setInterval(() => { if (koniec) return clearInterval(i); if (--n) t.textContent = n; else { clearInterval(i); start(); } }, 800);
}));
