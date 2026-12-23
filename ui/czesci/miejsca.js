// Gdzie mieszka które narzędzie. Numery są zapisane w danych i w poleceniach z innych okien, więc się nie zmieniają,
// nawet gdy narzędzie przenosi się na inny ekran.
const EKRAN = [12, 9, 8, 13, 6], NARZEDZIA = [0, 1, 3, 4, 5, 14];
const DOM = { 2: ['org', { oct: 3 }], 7: ['doc', { dtb: 1 }], 10: ['res', { rtb: 4 }], 11: ['set', { se: 7 }] };
// Pola, które wolno ustawić przy przejściu na ekran.
const POLA = ['zi', 'ei', 'ct', 'se', 'ntab', 'oct', 'onc', 'rtb', 'dtb', 'prt'];

export const dom = (n) => DOM[n] || (EKRAN.includes(n) ? ['ekr', { ei: n }] : ['too', { zi: n }]);

export const miejsca = {
  LISTY: { ekr: EKRAN, too: NARZEDZIA },
  // Numer narzędzia, które jest teraz na widoku, albo -1.
  zTen(s = this.state) {
    return { too: s.zi, ekr: s.ei, doc: s.dtb ? 7 : -1, res: s.rtb === 4 ? 10 : -1, org: s.oct === 3 ? 2 : -1, set: s.se === 7 ? 11 : -1 }[s.scr] ?? -1;
  },
  narz(n) { return this.zTen() === n; },
  // Przejście na ekran i od razu do właściwej zakładki.
  idzDo(ekran, stan = {}) {
    const { rtb, ...o } = Object.fromEntries(POLA.filter((k) => k in stan).map((k) => [k, stan[k]]));
    const s = this.state, bez = s.scr === ekran, przed = this.zTen();
    if (bez && Object.keys(o).some((k) => o[k] !== s[k])) this.setState({ ...o, zv: s.zv + 1 }); else this.setState(o);
    if (rtb != null) this.rtUstaw(rtb);
    this.nav(ekran);
    // Na innym ekranie dane wczyta samo wejście.
    if (bez) this.later(() => { if (this.zTen() !== przed) this.zWejscie(); if (ekran === 'doc' && !this.state.dtb) this.doWejscie(); }, 0);
  },
  doNarz(n, o) { const [e, s] = dom(n); this.idzDo(e, { ...s, ...o }); },
};
