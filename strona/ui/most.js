// Odpowiednik ui/most.js z programu: jedyne miejsce, w którym ekrany rozmawiają z przeglądarką.
import { invoke, listen, convertFileSrc, upuszczanie as pliki } from './rdzen.js';
import { $t, tx } from './czesci/jezyk.js';

export const doDziennika = () => {}, krok = () => {}, ostatnieKroki = () => [];
export const wolaj = (nazwa, dane) => invoke(nazwa, dane);
export const sluchaj = (nazwa, f) => listen(nazwa, (e) => f(e.payload));
export const adresPliku = (sciezka) => (sciezka ? convertFileSrc(sciezka) : '');
export const okno = { zmniejsz() {}, powieksz() {}, zamknij() {} };
export const upuszczanie = pliki;

let ostatni = '';
export const blad = (e) => (ostatni = typeof e === 'string' ? tx(e) : (console.error(e), $t('Coś poszło nie tak. Spróbuj jeszcze raz.')));
export const toBlad = (t) => !!t && t === ostatni;
