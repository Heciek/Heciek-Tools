// Jedyne miejsce, w którym interfejs rozmawia z programem w Rust.
import { invoke, convertFileSrc } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { $t, tx } from './czesci/jezyk.js';

/* ---------- dziennik błędów ---------- */
// Usterki z każdego okna trafiają do dziennika w Rust, który usuwa z nich prywatne dane. Powtórka w ciągu minuty nic nie kosztuje.
const SKAD = location.pathname.replace(/^\/|\.html$/g, '') || 'index', zapisane = new Map();
export function doDziennika(skad, e) {
  const t = e instanceof Error ? e.stack && e.stack.includes(e.message) ? e.stack : e + '\n' + e.stack : typeof e === 'string' ? e : JSON.stringify(e);
  const k = skad + t, teraz = Date.now();
  if (!t || teraz - (zapisane.get(k) || 0) < 6e4) return;
  if (zapisane.size > 100) zapisane.clear();
  zapisane.set(k, teraz);
  invoke('dziennik_wpis', { skad: SKAD + ', ' + skad, tresc: t.slice(0, 4000) }).catch(() => {});
}
addEventListener('error', (e) => doDziennika('usterka', e.error || e.message + ' ' + e.filename + ':' + e.lineno));
addEventListener('unhandledrejection', (e) => doDziennika('usterka', e.reason));

// Ostatnie kroki: same nazwy ekranów i poleceń, tylko w pamięci. Zabiera je zgłoszenie błędu.
const kroki = [], CICHE = /^(zapisz|tryb|pomiar|usypiam|dziennik_wpis|zgloszenie_\w+|dzwonki|gotowe|polecenia|minutnik_ustaw|procesy|programy|ikony_programow|dyski)$/;
export const krok = (t) => { if (kroki.length && kroki.at(-1)[1] === t) kroki.at(-1)[2]++; else { kroki.push([new Date(), t, 1]); if (kroki.length > 40) kroki.shift(); } };
export const ostatnieKroki = () => kroki.map(([d, t, n]) => d.toTimeString().slice(0, 8) + ' ' + t + (n > 1 ? ' ×' + n : ''));

// Przerwanie na życzenie i pusty schowek to nie błędy.
export const wolaj = (nazwa, dane) => {
  if (!CICHE.test(nazwa)) krok(nazwa);
  return invoke(nazwa, dane).catch((e) => { if (e !== 'przerwane' && nazwa !== 'schowek') doDziennika(nazwa, e); throw e; });
};
export const sluchaj = (nazwa, f) => listen(nazwa, (e) => f(e.payload));
export const adresPliku = (sciezka) => (sciezka ? convertFileSrc(sciezka) : '');

export const okno = {
  zmniejsz: () => getCurrentWindow().minimize(),
  powieksz: () => getCurrentWindow().toggleMaximize(),
  zamknij: () => getCurrentWindow().close(),
};

// Pliki upuszczone z Eksploratora. Tylko tędy dostajemy ich pełne ścieżki.
export const upuszczanie = (nad, poza, puszczone) =>
  getCurrentWebview().onDragDropEvent(({ payload: p }) => {
    if (p.type === 'enter') nad(p.paths);
    else if (p.type === 'leave') poza();
    else if (p.type === 'drop') puszczone(p.paths, p.position.x / devicePixelRatio, p.position.y / devicePixelRatio);
  });

// Silnik zgłasza błędy gotowym polskim zdaniem, a tx znajduje jego tłumaczenie. Inne błędy to usterki w kodzie, więc trafiają do konsoli.
export const blad = (e) => (ostatni = typeof e === 'string' ? tx(e) : (console.error(e), doDziennika('usterka', e), $t('Coś poszło nie tak. Spróbuj jeszcze raz.')));
// Czy ten komunikat powstał z błędu, a nie z podpowiedzi typu „Zaznacz plik”. Tylko przy takim ma sens przycisk Zgłoś.
let ostatni = '';
export const toBlad = (t) => !!t && t === ostatni;
