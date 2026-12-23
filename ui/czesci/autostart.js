// Autostart: trzeci widok Menedżera zadań. Co uruchamia się razem z Windows, z włącznikiem przy każdym programie.
// Lista czyta się raz, przy wejściu na widok, i niczego nie sprawdza w tle.
import { wolaj, blad } from '../most.js';
import { f1, folder, kiedy } from './liczby.js';
import { $t, tx, lokalny } from './jezyk.js';

const mb = (v) => (v < 1000 ? Math.round(v) + ' MB' : f1(v / 1024) + ' GB');

export const autostart = {
  asDef() { return { asl: null, asz: null, asp: {} }; },

  asCzytaj() {
    const nr = this.asNr = (this.asNr || 0) + 1;
    return wolaj('programy_startu').then((l) => {
      if (nr !== this.asNr) return;
      // Włączone na górze. Po przełączeniu wiersz zostaje na miejscu aż do następnego wejścia.
      l.forEach((x) => { x.n = tx(x.n); });
      this.setState((s) => ({ asl: l.sort((a, b) => b.on - a.on || a.n.localeCompare(b.n, lokalny()) || (a.id < b.id ? -1 : 1)), asz: l.some((x) => x.id === s.asz) ? s.asz : null }));
    }).catch((e) => { if (nr === this.asNr) { this.setState((s) => ({ asl: s.asl || [] })); this.sayZle(blad(e)); } });
  },

  // Przełącznik rusza od razu, a gdy Windows odmówi, wraca.
  asPrzelacz(x) {
    if (x.st || this.state.asp[x.id]) return;
    const on = !x.on, ust = (o) => this.setState((s) => ({ asl: (s.asl || []).map((y) => (y.id === x.id ? { ...y, ...o } : y)) })), praca = (v) => this.setState((s) => ({ asp: { ...s.asp, [x.id]: v } }));
    this.asNr = (this.asNr || 0) + 1; // odczyt sprzed zmiany jest już nieaktualny
    ust({ on, od: on ? 0 : Date.now() }); praca(true);
    wolaj('zmien_start', { id: x.id, wlacz: on }).then(() => {
      this.say(on ? $t`${x.n} będzie startować z Windows` : $t`${x.n} nie będzie startować z Windows`);
      if (x.my) this.setState({ aut: on });
    }).catch((e) => { ust({ on: x.on, od: x.od }); this.sayZle(blad(e)); }).finally(() => praca(false));
  },

  asVals() {
    const s = this.state, L = s.asl || [], wl = L.filter((x) => x.on), x = L.find((y) => y.id === s.asz);
    const ikona = (y) => ({ ic: y.i, ma: !!y.i, nie: !y.i, l: (y.n[0] || '?').toUpperCase() });
    const wlacznik = (y) => ({ on: y.on ? 'true' : 'false', b: y.on ? 'var(--ac)' : 'var(--g3a)', x: y.on ? 20 : 0, o: y.st || s.asp[y.id] ? 0.5 : 1, st: !!y.st, a: $t`Uruchamiaj z Windows: ${y.n}`, go: () => this.asPrzelacz(y) });
    const w = {
      asr: L.map((y) => ({ id: y.id, n: y.n, ...ikona(y), w: wlacznik(y), c: y.on ? 'var(--gf5)' : 'var(--ga0)', io: y.on ? 1 : 0.55, f: y.br ? $t('Pliku tego programu już nie ma') : y.f || $t('Nieznany producent'), fc: y.br ? 'var(--org)' : 'var(--ga0)', r: y.r ? mb(y.r) : '', zn: y.id === s.asz ? 'true' : 'false', b: y.id === s.asz ? 'var(--g26)' : 'transparent', go: () => this.setState({ asz: y.id === s.asz ? null : y.id }) })),
      asPu: !L.length, asPt: s.asl ? $t('Nic nie uruchamia się razem z Windows') : $t('Czytam listę programów'), asPs: s.asl ? '' : 'sp', asPd: s.asl ? 'none' : 'block',
      asA: !!x, asB: !x,
      asq: [{ k: $t('Włączone'), v: s.asl ? wl.length : '–' }, { k: $t('Wyłączone'), v: s.asl ? L.length - wl.length : '–' }, { k: $t('Włączone zajmują teraz'), v: s.asl ? mb(this.asPamiec(wl)) : '–' }],
    };
    if (!x) return w;
    const plik = x.s && !x.br ? x.s : x.z === 1 ? x.p : '';
    return Object.assign(w, {
      ax: { n: x.n, ...ikona(x), f: x.f || $t('Nieznany producent'), w: wlacznik(x) },
      axi: [
        { k: $t('Teraz'), v: x.r ? $t`Działa, ${mb(x.r)}` : $t('Nie działa') },
        !x.on && x.od > 0 && { k: $t('Wyłączony'), v: kiedy(x.od, true) },
        { k: $t('Startuje na'), v: x.ws ? $t('wszystkich kontach') : $t('Twoim koncie') },
        { k: $t('Wpis'), v: [$t('Rejestr Windows'), $t('Folder Autostart'), $t('Aplikacja ze sklepu')][x.z] },
        x.s && { k: $t('Folder'), v: folder(x.s.replace(/[\\/][^\\/]*$/, '')), t: x.s },
      ].filter(Boolean),
      axp: x.p, axpd: x.p ? 'flex' : 'none',
      axu: x.st ? $t('O tym programie decyduje administrator komputera.') : x.br ? $t('Program został usunięty, a wpis po nim został. Możesz go spokojnie wyłączyć.') : x.ws ? $t('Windows zapyta o zgodę administratora, bo zmiana dotyczy wszystkich kont.') : x.my ? $t('Bez autostartu alarmy i przypomnienia zadziałają dopiero po otwarciu aplikacji.') : $t('Wyłączony program nadal działa, tylko trzeba go otworzyć samemu.'),
      axX: () => this.setState({ asz: null }), axF: () => this.pokaz(plik, true), axFd: plik ? 'flex' : 'none',
    });
  },
  // Dwa wpisy tego samego programu nie liczą się podwójnie.
  asPamiec(l) { return [...new Map(l.filter((x) => x.r).map((x) => [x.s || x.id, x.r])).values()].reduce((a, b) => a + b, 0); },
};
