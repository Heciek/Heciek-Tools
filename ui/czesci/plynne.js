// Płynne szkło motywu APPLE. Brzeg elementu załamuje to, co pod nim leży, jak wypukła soczewka, a środek zostaje czysty.
// Mapa przesunięć zależy od rozmiaru i zaokrąglenia, więc powstaje raz na rozmiar i leży w pamięci. Sam filtr liczy karta graficzna.

// Element, zaokrąglenie, szerokość załamanego brzegu, siła w pikselach, rozmycie i nasycenie tła.
// Pasek boczny i kapsuły przełączników leżą na gładkim tle, więc wystarcza im sam jasny brzeg z CSS.
const SZKLA = [
  ['.szp,.gls,.scr>div:first-child .pil:not(.pri,[style*="--ac"]),.scr [data-add]>button', 99, 13, 16, 1.6, 1.4],
  ['.wys,.pal .okk', 22, 20, 30, 9, 1.5],
];
const NS = 'http://www.w3.org/2000/svg', filtry = new Map();
let miejsce, nr = 0, obs;

// Czerwony kanał mówi, o ile przesunąć w poziomie, zielony w pionie. 128 to brak ruchu.
function mapa(w, h, r, b) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), d = x.createImageData(w, h), p = d.data;
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 4) {
    const px = k + .5 - w / 2, py = j + .5 - h / 2, qx = Math.abs(px) - w / 2 + r, qy = Math.abs(py) - h / 2 + r;
    let nx = 0, ny = 0, od;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; od = r - l; nx = qx / l; ny = qy / l; }
    else if (qx > qy) { od = r - qx; nx = 1; } else { od = r - qy; ny = 1; }
    // Im bliżej krawędzi, tym bardziej stromy brzeg i mocniejsze załamanie.
    const t = Math.min(1, Math.max(0, 1 - od / b)), s = 1 - Math.sqrt(1 - t * t);
    p[i] = 128 - 127 * s * nx * Math.sign(px); p[i + 1] = 128 - 127 * s * ny * Math.sign(py); p[i + 2] = 128; p[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return c.toDataURL();
}

const wezel = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };

function filtr(w, h, r, b, sila, roz, nas) {
  r = Math.min(r, w / 2, h / 2); b = Math.min(b, w / 2, h / 2);
  const k = [w, h, r, b, sila, roz, nas].join();
  if (filtry.has(k)) return filtry.get(k);
  if (!miejsce) { miejsce = wezel('svg', { width: 0, height: 0, 'aria-hidden': true, style: 'position:absolute' }); document.body.append(miejsce); }
  // Zmiana wielkości okna robi dużo rozmiarów. Trzymamy tylko ostatnie.
  if (filtry.size > 40) { filtry.clear(); miejsce.replaceChildren(); document.querySelectorAll('[data-szk]').forEach((e) => { delete e.dataset.szk; }); }
  const id = 'szk' + nr++, f = wezel('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
  if (roz) f.append(wezel('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: roz, result: 'r' }));
  f.append(
    wezel('feImage', { href: mapa(w, h, r, b), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'm' }),
    wezel('feDisplacementMap', { in: roz ? 'r' : 'SourceGraphic', in2: 'm', scale: sila * 2, xChannelSelector: 'R', yChannelSelector: 'G', result: 'z' }),
    wezel('feColorMatrix', { in: 'z', type: 'saturate', values: nas }),
  );
  miejsce.append(f); filtry.set(k, `url(#${id})`);
  return filtry.get(k);
}

function naloz(e, [, r, b, sila, roz, nas]) {
  const w = e.offsetWidth, h = e.offsetHeight;
  if (w < 8 || h < 8 || e.dataset.szk === w + 'x' + h) return;
  const f = filtr(w, h, r, b, sila, roz, nas);
  e.dataset.szk = w + 'x' + h; e.style.setProperty('--szf', f);
}

// Wołane po każdym rysowaniu. Element już opisany kosztuje jedno porównanie.
export function szklo(jest) {
  if (!jest) { if (obs) { obs.disconnect(); obs = null; document.querySelectorAll('[data-szk]').forEach((e) => { delete e.dataset.szk; e.style.removeProperty('--szf'); }); } return; }
  obs ||= new ResizeObserver((l) => l.forEach(({ target: e }) => { const s = SZKLA.find((q) => e.matches(q[0])); if (s) naloz(e, s); else obs.unobserve(e); }));
  for (const s of SZKLA) document.querySelectorAll(s[0]).forEach((e) => { if (!e.dataset.szk) obs.observe(e); });
}
