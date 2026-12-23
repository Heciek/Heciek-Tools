// Języki. Kluczem jest polski tekst z kodu, a tłumaczenia leżą w ui/jezyki/. Wczytuje się tylko wybrany język.
// $t('Gotowe') tłumaczy zdanie, $t`Zostało ${n} min` zdanie ze zmiennymi (w słowniku: „Zostało {0} min”).
import { invoke } from '@tauri-apps/api/core';
import { WZORY } from './wzory.gen.js';

export const JEZYKI = [['pl', 'Polski'], ['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['fr', 'Français'], ['ja', '日本語'], ['zh', '简体中文'], ['cs', 'Čeština']];
// Po angielsku, japońsku i chińsku ułamek dziesiętny ma kropkę.
const KROPKA = ['en', 'ja', 'zh'];
const PELNE = { pl: 'pl-PL', en: 'en-GB', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', ja: 'ja-JP', zh: 'zh-CN', cs: 'cs-CZ' };

export let jezyk = 'pl';
let slownik = {}, wzory = null;
const klucze = new WeakMap(), zmiany = [], wczytane = { pl: {} };

const wstaw = (z, w) => z.replace(/\{(\d)\}/g, (_, i) => (w[i] == null || w[i] === false ? '' : w[i]));
export function $t(k, ...w) {
  if (typeof k === 'string') return wstaw2(slownik[k] || k, w);
  if (!Array.isArray(k)) return k;
  let n = klucze.get(k);
  if (!n) klucze.set(k, n = k.reduce((a, c, i) => a + '{' + (i - 1) + '}' + c));
  return wstaw(slownik[n] || n, w);
}
const wstaw2 = (z, w) => (w.length ? wstaw(z, w) : z);

// Odmiana przez liczby: klucz to trzy polskie formy, a tłumaczenie ma ich tyle, ile potrzebuje dany język.
export function ile(n, a, b, c) {
  const f = (slownik[a + '|' + b + '|' + c] || '').split('|');
  if (jezyk === 'pl' || !f[0]) return n === 1 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c;
  return f[jezyk === 'cs' ? (n === 1 ? 0 : n > 1 && n < 5 ? 1 : 2) : jezyk === 'fr' ? (n < 2 ? 0 : 1) : n === 1 ? 0 : 1] ?? f[0];
}

// Zdania, które przychodzą gotowe z programu w Rust. Te ze zmienną w środku rozpoznaje po stałej części.
export function tx(s) {
  if (typeof s !== 'string' || jezyk === 'pl' || !s) return s;
  if (slownik[s]) return slownik[s];
  wzory ||= WZORY.map((k) => [k, new RegExp('^' + k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '(.+?)') + '$', 's')]);
  for (const [k, r] of wzory) { const m = r.exec(s); if (m && slownik[k]) return wstaw(slownik[k], m.slice(1).map(tx)); }
  return s;
}

/* ---------- liczby i daty ---------- */
export const lokalny = () => PELNE[jezyk];
// Kalkulator i zapis liczb używają w środku przecinka. Tu dostaje on postać, której używa dany język.
export const ulamek = (s) => (KROPKA.includes(jezyk) ? String(s).replace(/,/g, '.') : String(s));
const formaty = {};
export const data = (d, o) => (formaty[jezyk + JSON.stringify(o)] ||= new Intl.DateTimeFormat(PELNE[jezyk], o)).format(d);
export const godzina = (d) => new Date(d).toLocaleTimeString(PELNE[jezyk], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/* ---------- zmiana języka ---------- */
// Stałe z napisami na górze pliku powstają od nowa po każdej zmianie języka: naJezyk(() => { NAZWY = [...]; }).
export const naJezyk = (f) => { zmiany.push(f); f(); };
export const wczytajJezyk = async (k) => (wczytane[k] ||= await (await fetch('jezyki/' + k + '.json')).json());
export async function ustawJezyk(k) {
  if (!PELNE[k]) k = 'en';
  const s = await wczytajJezyk(k).catch((e) => { console.error(e); return null; });
  if (!s) return false;
  slownik = s; jezyk = k;
  document.documentElement.lang = PELNE[k];
  for (const f of zmiany) f();
  return true;
}
// Każde okno woła to przed pierwszym rysunkiem.
export const jezykStart = () => invoke('jezyk').then(ustawJezyk).catch((e) => console.error(e));
