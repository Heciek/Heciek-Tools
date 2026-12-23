// Zrzuty ekranu i kolory: ustawienia, ostatnie pliki, zapamiętane kolory i palety. Sam ekran obsługuje ui/kadr.js.
import { wolaj, blad } from '../most.js';
import { kiedy } from './liczby.js';
import { $t } from './jezyk.js';
import { ZAPISY, zapis, odcienie, odczytaj } from './barwy.js';

const PO = [0, 3, 6];

export const zrzuty = {
  zrDef() { return { zr: { op: 0, sz: true, sk: true, za: false }, zrl: null, zrs: null, kh: [], kp: [], kf: 0, kw: '', kwt: '' }; },
  zrWejscie(z) {
    if (z === 12) this.zrLista();
    this.zrSkroty();
  },
  zrLista() { wolaj('zrzuty').then((zrl) => this.setState({ zrl })).catch(() => {}); },
  zrSkroty() { wolaj('skroty_ekranu').then((zrs) => this.setState({ zrs })).catch(() => {}); },
  zrZmien(o) {
    this.setState((s) => ({ zr: { ...s.zr, ...o }, zrs: null }));
    clearTimeout(this.zrT);
    this.zrT = setTimeout(() => this.zapiszGrupe('zrzuty').then(() => this.zrSkroty()), 60);
  },
  // Wiersz z przełącznikiem skrótu. Gdy skrót zajął inny program, mówi o tym kolorem.
  zrSkrot(k, nazwa, n, o) {
    const s = this.state, zajety = s.zr[k] && s.zrs && !s.zrs[k];
    return { ...this.przel(n, zajety ? $t`${nazwa} zajął inny program` : o, s.zr[k], () => this.zrZmien({ [k]: !s.zr[k] })), k: zajety ? 'var(--org)' : 'var(--ga0)' };
  },
  // Skróty włącza się w jednym miejscu, w Ustawieniach. Przy narzędziu widać tylko, czy działa.
  zrStan(k, nazwa, o) { const x = this.zrSkrot(k, nazwa, $t`Skrót ${nazwa}`, o); return { ...x, o: this.state.zr[k] ? x.o : $t('Wyłączony'), go: () => this.idzDo('set', { se: 6 }) }; },
  zrUst() { return [this.zrSkrot('sz', 'Alt + Shift + S', $t('Zrzut ekranu'), $t('Alt + Shift + S w dowolnym programie')), this.zrSkrot('sk', 'Alt + Shift + C', $t('Kolor z ekranu'), $t('Alt + Shift + C w dowolnym programie'))]; },
  zrGotowe(x) {
    if (x.plik && this.narz(12)) this.zrLista();
    if (x.pokaz) this.say(x.kopia ? $t('Skopiowano zrzut ekranu') : $t('Zapisano zrzut ekranu'));
  },
  zrVals() {
    const s = this.state, z = s.zr, l = s.zrl || [];
    return { ZR: {
      go: () => wolaj('zrzut_ekranu', { po: PO[z.op] || 0, zwin: true }).catch((e) => this.sayZle(blad(e))),
      op: this.pick([$t('Od razu'), $t`${PO[1]} s`, $t`${PO[2]} s`], z.op, (op) => this.zrZmien({ op })), opx: z.op * 88,
      sk: this.zrStan('sz', 'Alt + Shift + S', $t('Zrzut z dowolnego programu, bez otwierania okna')),
      pr: [{ ...this.przel($t('Zapisuj też skopiowane'), $t('Każdy zrzut trafi do folderu Obrazy, Heciek Tools'), z.za, () => this.zrZmien({ za: !z.za })), k: 'var(--ga0)' }],
      l: l.map((x) => ({ p: x.p, n: x.n.replace(/\.\w+$/, ''), o: kiedy(x.zm, true), m: x.mini, go: () => this.pokaz(x.p, false), kop: () => wolaj('zrzut_kopiuj', { plik: x.p }).then(() => this.say($t('Skopiowano zrzut ekranu'))).catch((e) => this.sayZle(blad(e))), fol: () => this.pokaz(x.p, true) })),
      pusto: !!s.zrl && !l.length, fol: () => (l[0] ? this.pokaz(l[0].p, true) : this.sayZle($t('Nie masz jeszcze zapisanych zrzutów'))),
    } };
  },

  /* ---------- kolory ---------- */
  kwGotowe(x) {
    this.setState({ kh: x.stan.kh, kp: x.stan.kp, kw: x.kolor, kwt: '' });
    if (!x.pokaz) return;
    if (!this.narz(13)) this.doNarz(13);
    this.say(x.ile > 1 ? $t('Zapisano paletę kolorów') : $t`Skopiowano ${x.tekst}`);
  },
  kwDodaj(k) { this.setState((s) => ({ kw: k, kh: [k, ...s.kh.filter((x) => x !== k)].slice(0, 32) })); },
  kwVals() {
    const s = this.state, k = s.kw || s.kh[0] || '#1a4cfc', kop = (h) => { const t = zapis(h, s.kf); this.skopiuj(t, $t`Skopiowano ${t}`); }, wez = (h) => { this.setState({ kw: h, kwt: '' }); kop(h); }, pr = (h) => ({ k: h, h: zapis(h, s.kf), go: () => wez(h) });
    return { KW: {
      go: () => wolaj('pobierz_kolor', { zwin: true }).catch((e) => this.sayZle(blad(e))),
      k, t: s.kwt, tS: (e) => { const t = e.target.value, h = odczytaj(t); this.setState({ kwt: t, ...(h ? { kw: h } : {}) }); }, tK: (e) => { if (e.key !== 'Enter') return; const h = odczytaj(s.kwt); if (h) { this.kwDodaj(h); this.setState({ kwt: '' }); } else if (s.kwt.trim()) this.sayZle($t('Nie znam takiego zapisu koloru')); },
      f: ZAPISY.map((n, i) => ({ n, v: zapis(k, i), go: () => { const t = zapis(k, i); this.skopiuj(t, $t`Skopiowano ${t}`); } })), od: odcienie(k).map(pr),
      zap: () => { this.setState((q) => ({ kp: [{ t: Date.now(), k: odcienie(k) }, ...q.kp].slice(0, 24) })); this.say($t('Zapisano paletę kolorów')); },
      kf: this.pick(ZAPISY, s.kf, (kf) => this.setState({ kf })), kfx: s.kf * 76,
      sk: this.zrStan('sk', 'Alt + Shift + C', $t('Zakraplacz z dowolnego programu')),
      h: s.kh.map(pr), jest: !!s.kh.length, pusto: !s.kh.length, x: () => this.setState({ kh: [], kw: k }), brak: !s.kp.length,
      p: s.kp.map((p) => ({ t: p.t, k: p.k.map(pr), kop: () => this.skopiuj(p.k.map((h) => zapis(h, s.kf)).join('\n'), $t('Skopiowano paletę')), del: () => this.setState((q) => ({ kp: q.kp.filter((x) => x.t !== p.t) })) })),
    } };
  },
};
