// Zapis liczb, rozmiarów i dat w wybranym języku.
import { $t, naJezyk, ile, ulamek, data, godzina } from './jezyk.js';
export { ile, godzina };
export const pl = (v) => ulamek(String(v).replace('.', ','));
export const f1 = (v) => pl((+v || 0).toFixed(1));
export const plikow = (n) => n + ' ' + ile(n, 'plik', 'pliki', 'plików');

// Rozmiar podany w MB.
export function rozmiar(mb) {
  if (!mb) return '0 MB';
  if (mb < 0.1) return Math.max(1, Math.round(mb * 1000)) + ' KB';
  if (mb < 10) return f1(mb).replace(/[.,]0$/, '') + ' MB';
  if (mb < 1000) return Math.round(mb) + ' MB';
  return f1(mb / 1000).replace(/[.,]0$/, '') + ' GB';
}
// Pojemność dysku podana w bajtach, liczona tak jak w Eksploratorze Windows.
export function pojemnosc(b) {
  const g = b / 1073741824;
  return g < 1000 ? Math.round(g) + ' GB' : pl((g / 1024).toFixed(g < 10240 ? 1 : 0)).replace(/[.,]0$/, '') + ' TB';
}
export function czas(s) {
  s = Math.max(0, Math.round(s));
  if (s < 60) return s + ' s';
  if (s < 3600) return $t`${Math.floor(s / 60)} min${s % 60 && s < 600 ? ' ' + (s % 60) + ' s' : ''}`;
  return $t`${Math.floor(s / 3600)} godz.${Math.floor(s / 60) % 60 ? $t` ${Math.floor(s / 60) % 60} min` : ''}`;
}
// 12:40 albo 1:02:03
export function minuty(s) {
  s = Math.round(s || 0);
  const p = (n) => String(n).padStart(2, '0');
  return (s >= 3600 ? Math.floor(s / 3600) + ':' + p(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + p(s % 60);
}
// Dwa ostatnie człony ścieżki, bo cała zwykle się nie mieści.
export function folder(p) {
  const c = (p || '').split(/[\\/]/).filter(Boolean);
  return c.length > 2 ? c.slice(-2).join('\\') : c.join('\\') || p;
}
export const nazwa = (p) => (p || '').split(/[\\/]/).pop();

const duza = (s) => s[0].toUpperCase() + s.slice(1);
// Nazwy dni od niedzieli i skróty miesięcy, takie jak podaje system.
export let DNI, MIES_KR;
naJezyk(() => {
  DNI = Array.from({ length: 7 }, (_, i) => duza(data(new Date(2023, 0, i + 1, 12), { weekday: 'long' })));
  MIES_KR = Array.from({ length: 12 }, (_, i) => data(new Date(2023, i, 1, 12), { month: 'short' }).replace(/\.$/, ''));
});
// „22 grudnia”, „22 grudnia 2026”, „Wtorek, 22 grudnia”, „Grudzień 2026”
export const dzMies = (d) => data(d, { day: 'numeric', month: 'long' });
export const dzRok = (d) => data(d, { day: 'numeric', month: 'long', year: 'numeric' });
export const dzPelny = (d) => duza(data(d, { weekday: 'long', day: 'numeric', month: 'long' }));
export const mcRok = (d) => duza(data(d, { month: 'long', year: 'numeric' }));
const doba = (d) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);

// „przed chwilą”, „dzisiaj, 14:05”, „wczoraj”, „12 grudnia”
export function kiedy(ms, zGodzina) {
  if (typeof ms !== 'number') return ms || '';
  const d = new Date(ms), t = new Date(), r = doba(t) - doba(d), g = d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  if (t - d < 90000 && t >= d) return $t('przed chwilą');
  if (r === 0) return $t`dzisiaj, ${g}`;
  if (r === 1) return $t`wczoraj${zGodzina ? ', ' + g : ''}`;
  return d.getFullYear() !== t.getFullYear() ? dzRok(d) : dzMies(d);
}
// Słupki to gotowe paski zsunięte o tyle procent, ile brakuje do pełna. Pusty zsuwa się odrobinę dalej, żeby nie został po nim włos.
export const brak = (v) => (v > 0 ? +(100 - Math.min(100, v)).toFixed(1) : 110);
