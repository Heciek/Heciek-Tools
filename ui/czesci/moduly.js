// Moduły, czyli ekrany z menu, które można schować na powitaniu i w Ustawieniach.
// Zapisujemy schowane (pole ukm), więc kto niczego nie wybierał, widzi wszystko, także ekrany dodane w nowszej wersji.
// Schowany ekran znika z menu, wyszukiwarki i Pulpitu, ale jego dane zostają, a alarmy i kolejka działają dalej.
import { $t, naJezyk } from './jezyk.js';
import { L } from './lucide.js';

// Kolejność i podział na grupy są takie jak w menu.
const GRUPY = [['home'], ['dl', 'con', 'edi', 'doc'], ['ekr', 'res', 'int'], ['org', 'wea', 'too']];
// Te same ikony co w menu.
const IKONY = { dl: L['download'], con: L['refresh-cw'], edi: L['scissors'], doc: L['file-text'], ekr: L['monitor'], res: L['cpu'], int: L['globe'], org: L['calendar-days'], wea: L['cloud-sun'], too: L['wrench'] };
let MODULY;
naJezyk(() => { MODULY = [
  ['dl', $t('Pobieranie'), $t('Filmy, dźwięk i grafika z internetu')],
  ['con', $t('Konwersja'), $t('Zmiana formatu plików')],
  ['edi', $t('Edycja'), $t('Przycinanie i łączenie')],
  ['doc', $t('Dokumenty'), $t('DOCX, PDF, TXT i inne')],
  ['ekr', $t('Ekran'), $t('Zrzuty, nagrywanie i kolory')],
  ['res', $t('Komputer'), $t('Programy, wykresy i porządki')],
  ['int', $t('Internet'), $t('Speedtest, ping i urządzenia w sieci')],
  ['org', $t('Organizer'), $t('Kalendarz, zadania i alarmy')],
  ['wea', $t('Pogoda'), $t('Prognoza dla Twoich miast')],
  ['too', $t('Narzędzia'), $t('Kalkulator, przelicznik i kody QR')],
]; });
// Narzędzia, które działają od razu, bez otwierania ekranu.
const Z_EKRANU = ['linijka', 'tekst', 'zrzut', 'kolor'];
export const widac = (ekran, ukm) => !ukm || !ukm.includes(Z_EKRANU.includes(ekran) ? 'ekr' : ekran);

// Z czego korzysta widget na Pulpicie. Znika, gdy schowane są wszystkie te moduły.
const WIDGET = { perf: ['res'], net: ['res'], dsk: ['res'], wea: ['wea'], qc: ['con'], qd: ['dl'], que: ['dl', 'con', 'edi'], doc: ['doc'], tsk: ['org'], evt: ['org'], fol: ['dl', 'con', 'doc', 'edi'] };

export const moduly = {
  widac(ekran) { return widac(ekran, this.state.ukm); },
  // Czy widget może teraz stać na Pulpicie. Schowany czeka na liście `wor`, więc wraca na swoje miejsce.
  wMoze(k) { return (k !== 'fol' || this.apl()) && (!WIDGET[k] || WIDGET[k].some((m) => this.widac(m))); },
  wJest(k) { return this.state.wor.includes(k) && this.wMoze(k); },
  moPrzelacz(id) { this.setState((s) => ({ ukm: s.ukm.includes(id) ? s.ukm.filter((x) => x !== id) : [...s.ukm, id] })); },

  // Miejsce każdego ekranu w menu i to, które kreski między grupami są potrzebne.
  moMenu() {
    const y = {}, kr = {};
    let n = 0;
    GRUPY.forEach((g, i) => { const l = g.filter((k) => this.widac(k)); kr['k' + i] = i && l.length ? '' : 'mz'; if (i && l.length) n += 17; for (const k of l) { y[k] = n; n += 48; } });
    return { y, kr };
  },
  moVals() {
    const { ukm } = this.state, wsz = !ukm.length;
    return {
      mol: MODULY.map(([k, n, o]) => { const on = !ukm.includes(k); return { k, n, o, i: IKONY[k], on: on ? 'true' : 'false', b: on ? 'var(--ac)' : 'var(--g3a)', x: on ? 20 : 0, go: () => this.moPrzelacz(k) }; }),
      moa: wsz ? $t('Odznacz wszystkie') : $t('Zaznacz wszystkie'), moaT: () => this.setState({ ukm: wsz ? MODULY.map((m) => m[0]) : [] }),
    };
  },
};
