// Zapisy kolorów i odcienie. Korzysta z nich lupa na ekranie i ekran Kolory.
export const ZAPISY = ['HEX', 'RGB', 'HSL'];
export const naHex = (r, g, b) => '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
export const zHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function hsl(h) {
  const [r, g, b] = zHex(h).map((x) => x / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m;
  if (!d) return [0, 0, l * 100];
  const k = M === r ? (g - b) / d + (g < b ? 6 : 0) : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [k * 60, d / (1 - Math.abs(2 * l - 1)) * 100, l * 100];
}
export function zHsl(h, s, l) {
  s /= 100; l /= 100;
  const f = (n) => { const k = (n + h / 30) % 12; return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255; };
  return naHex(f(0), f(8), f(4));
}
export function zapis(h, i) {
  if (i === 1) return 'rgb(' + zHex(h).join(', ') + ')';
  if (i === 2) { const [a, b, c] = hsl(h).map(Math.round); return `hsl(${a % 360}, ${b}%, ${c}%)`; }
  return h.toUpperCase();
}
// Od najjaśniejszego do najciemniejszego, w tej samej barwie.
export const odcienie = (h) => { const [a, s] = hsl(h); return [94, 84, 72, 60, 48, 38, 28, 19, 11].map((l) => zHsl(a, s, l)); };
export const jasny = (h) => { const [r, g, b] = zHex(h); return r * .299 + g * .587 + b * .114 > 150; };
// To, co ktoś wpisał albo wkleił: #abc, aabbcc, rgb(1, 2, 3) albo hsl(1, 2%, 3%).
export function odczytaj(t) {
  t = t.trim().toLowerCase();
  let m = t.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (m) return '#' + (m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]);
  m = t.match(/^(rgb|hsl)?\(?\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})%?(?:\s*,\s*|\s+)(\d{1,3})%?\s*\)?$/);
  if (!m) return '';
  const l = m.slice(2).map(Number);
  if (m[1] === 'hsl') return l[0] <= 360 && l[1] <= 100 && l[2] <= 100 ? zHsl(...l) : '';
  return l.every((x) => x < 256) ? naHex(...l) : '';
}
