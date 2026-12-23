// Wspólna oprawa: pasek boczny, pasek okna i to, który ekran liczy swoje dane.
import { okno } from '../most.js';
import { L } from './lucide.js';
import { TLA } from './tlo.js';
import { $t, naJezyk } from './jezyk.js';

// Nazwa i kolor. Miejsce w menu liczy moMenu() z moduly.js.
let EKRANY;
naJezyk(() => { EKRANY = { home: [$t('Pulpit'), 'var(--gff)'], dl: [$t('Pobieranie'), 'var(--blu)'], con: [$t('Konwersja'), 'var(--tea)'], edi: [$t('Edycja'), 'var(--cor)'], doc: [$t('Dokumenty'), 'var(--org)'], ekr: [$t('Ekran'), 'var(--ekr)'], res: [$t('Komputer'), 'var(--vio)'], int: [$t('Internet'), 'var(--cya)'], org: [$t('Organizer'), 'var(--pin)'], wea: [$t('Pogoda'), 'var(--sky)'], too: [$t('Narzędzia'), 'var(--lim)'], set: [$t('Ustawienia'), '#ffffff'], pro: [$t('Profil'), '#ffffff'], abo: [$t('O projekcie'), '#ffffff'] }; });
const JEST = { home: 'isHome', dl: 'isDl', con: 'isCon', edi: 'isEdi', doc: 'isDoc', res: 'isRes', int: 'isInt', wea: 'isWea', org: 'isOrg', too: 'isToo', ekr: 'isEkr', set: 'isSet', pro: 'isPro', abo: 'isAbo' };
const MOTYWY = ['gra', 'czn', 'gna', 'sli', 'jas', 'pap', 'per', 'app', 'jad', 'sol', 'cob', 'ros', 'was', 'aur', 'orc', 'vio', 'emb'];

// APPLE ma wersję jasną (apj) i ciemną (app). apw: 0 jasna, 1 ciemna, 2 jak w Windows.
export const motyw = (u, jasno) => { const k = u.tha ? (jasno ? 'jas' : 'gra') : MOTYWY[u.thm || 0]; return k === 'app' && (u.apw === 0 || (u.apw === 2 && jasno)) ? 'apj' : k; };
export const klasa = (k) => (k === 'apj' ? 'th-app th-apj' : 'th-' + k);

export const uklad = {
  lgt() { return ['jas', 'pap', 'per', 'jad', 'was', 'apj'].includes(this.thk()); },
  pdk() { return this.state.pdark === null ? !this.lgt() : this.state.pdark; },
  // APPLE ma kilka rzeczy, których nie da się zrobić samymi kolorami: foldery, przyciski okna i wyspę z komunikatem.
  apl() { return ['app', 'apj'].includes(this.thk()); },
  thk() { return motyw(this.state, this.ml && this.ml.matches); },
  setThm(o) {
    const f = () => this.setState({ ...o, thc: 1 }), d = document;
    if (!d.startViewTransition || this.spokoj()) return f();
    try { d.startViewTransition(() => new Promise((q) => { f(); setTimeout(q, 40); })); } catch (e) { f(); }
  },
  // Szerokość miejsca na treść ekranu.
  homW() { return Math.max(700, this.state.W - (this.state.col ? 80 : 240) - 40); },

  // Czy ekran ma własne miejsce na upuszczone pliki.
  maPole() { const s = this.state; return ['dl', 'con', 'edi', 'doc'].includes(s.scr) ? s.scr !== 'dl' : this.narz(5) || this.narz(8) || (s.scr === 'home' && this.wJest('qc')); },

  // Dwa stany ikony: widoczna i schowana.
  sw(on) { return { o: on ? 1 : 0, t: on ? 'scale(1)' : 'scale(.5)' }; },
  // Trzy stany przycisku: nazwa, praca, gotowe.
  gp(k, l, w = $t('Dodaję do kolejki'), g = $t('Dodano do kolejki')) { const n = this.state.go[k] || 0, f = (i) => ({ o: i === n ? 1 : 0, t: i === n ? 'translateY(0px)' : i < n ? 'translateY(-10px)' : 'translateY(10px)' }); return { a: f(0), b: f(1), c: f(2), sp: n === 1 ? 'sp' : '', d: n === 2 ? 0 : 24, l: [l, w, g][n] }; },
  tg(k) { const s = this.state; return { [k]: s[k], [k + 'T']: () => this.setState({ [k]: !this.state[k] }), [k + 'B']: s[k] ? 'var(--ac)' : 'var(--g3a)', [k + 'X']: s[k] ? 20 : 0 }; },
  pick(arr, cur, fn) { return arr.map((t, i) => ({ t, on: i === cur, c: i === cur ? 'var(--gff)' : 'var(--ga0)', pick: () => fn(i) })); },

  ukladVals() {
    const s = this.state, M = this.moMenu(), w = { mkr: M.kr, sc: 'scr ' + (s.down ? 'f' : 'k') + s.vis % 2 };
    for (const k in JEST) w[JEST[k]] = s.scr === k && !(s.wel && s.wst < 6);
    w.n = Object.fromEntries(Object.keys(EKRANY).map((k) => [k, { go: () => this.nav(k), cur: s.scr === k ? 'page' : 'false', c: s.scr === k ? 'var(--gff)' : 'var(--ga8)', i: s.scr === k ? EKRANY[k][1] : 'var(--ga8)', z: k in M.y ? '' : 'mz' }]));
    // Z menu użytkownika zawsze otwiera się karta, a nie statystyki oglądane ostatnio.
    w.n.pro.go = () => this.idzDo('pro', { prt: 0 });
    const live = s.jobs.filter((j) => ['czeka', 'trwa', 'pauza'].includes(j.stan) && !j.out), pr = live.length ? live.reduce((q, j) => q + j.p, 0) / live.length : 100, zle = s.jobs.filter((j) => j.stan === 'blad' && !j.out).length;
    return Object.assign(w, {
      root: klasa(this.thk()) + ' ' + (!s.glo ? 'app off' : s.glx ? 'app gx' : 'app') + (s.ani ? '' : ' na') + [' spi', ' cichy', ''][this.tryb] + (s.col ? ' col' : ''),
      tlo: !!TLA[this.thk()], tlk: TLA[this.thk()] ? ' rtl' : '', tlRf: this.tlRf = this.tlRf || ((e) => this.tlRef(e)),
      move: (e) => this.glow(e),
      mt: EKRANY[s.scr][0], ny: this.mnY = M.y[s.scr] ?? this.mnY ?? 0, no: s.scr in M.y ? 1 : 0,
      uml: s.col ? 66 : 0, umb: s.col ? 0 : 64, umo: s.um ? 1 : 0, umv: s.um ? 'visible' : 'hidden', umt: s.um ? 'translateY(0px) scale(1)' : 'translateY(8px) scale(.97)', umx: s.um ? 'true' : 'false', umT: () => this.setState({ um: !s.um }), stc: s.scr === 'set' ? 'var(--gff)' : 'var(--ga8)', stv: s.col ? 'hidden' : 'visible',
      sw: s.col ? 80 : 240, lo: s.col ? 0 : 1, lx: s.col ? -8 : 0, open: live.length || '', bo: live.length && !s.col ? 1 : 0, bd: live.length && s.col ? 1 : 0, cr: s.col ? 180 : 0, cl: s.col ? $t('Rozwiń pasek') : $t('Zwiń pasek'), ex: s.col ? 'false' : 'true',
      fold: () => { this.setState({ col: !s.col }); this.later(() => this.place(), 0); },
      kqk: this.kqJest() ? '' : ' nie', rc: live.length ? 'var(--blu)' : zle ? 'var(--red)' : 'var(--tea)', ro: (94.2 * (1 - pr / 100)).toFixed(1), q1: $t('Kolejka'), q2: live.length ? $t`${Math.floor(pr)}%, zostało ${live.length}` : zle ? $t`${zle} z błędem` : $t('Wszystko gotowe'), ql: live.length ? $t`Kolejka, ${Math.floor(pr)}%` : zle ? $t('Kolejka') + ', ' + $t`${zle} z błędem` : $t('Kolejka pusta'),
      kq: s.kqo ? { o: 1, t: 'translateX(0px) scale(1)' } : { o: 0, t: 'translateX(-8px) scale(.97)' }, kqv: s.kqo ? 'visible' : 'hidden', kqx: s.kqo ? 'true' : 'false', kql: s.col ? 66 : 226, kqw: s.kqw, kqT: () => this.kqPrzelacz(),
      ap: this, pal: !!s.pal, palK: s.pal ? 'p' + s.pal.k : '', palGo: () => this.palOtworz({ typ: 'szukaj' }), odl: s.over && !this.maPole(),
      toDl: () => this.nav('dl'), toCon: () => this.nav('con'), toRes: () => { this.setState({ rsel: 0, rtb: 1 }); this.nav('res'); }, toWea: () => { this.setState({ wc: s.wh, wd: 0, hwo: false }); this.nav('wea'); },
      apl: this.apl(), napl: !this.apl(), toast: { k: s.toastOn ? 'jest' : '', o: s.toastOn ? 1 : 0, t: s.toastOn ? 'translateY(0px) scale(1)' : 'translateY(16px) scale(.96)', c: s.toastZ ? 'var(--org)' : 'var(--tea)', d: s.toastZ ? L['triangle-alert'] : L['check'] }, toastT: s.toastT, toastG: s.toastG && s.toastOn, zgGo: () => this.zgOtworz(), zgl: s.zgl,
      okMin: () => okno.zmniejsz(), okMax: () => okno.powieksz(), okX: () => this.zapiszTeraz().finally(() => okno.zamknij()),
      // Klik poza otwartym menu zamyka je.
      away: (e) => {
        const z = {}, st = this.state;
        for (const [k, sel] of [['nco', '[data-nc]'], ['hwo', '[data-hw]'], ['wad', '[data-add]'], ['um', '[data-um]'], ['kqo', '[data-kq]'], ['epo', '[data-ep]']]) if (st[k] && !e.target.closest(sel)) z[k] = false;
        if ('kqo' in z) { delete z.kqo; this.kqZamknij(); }
        if (Object.keys(z).length) this.setState(z);
      },
    });
  },

  // Liczymy tylko to, co jest na widoku, dzięki temu odświeżanie jest lekkie.
  renderVals() {
    const s = this.state, e = s.scr, w = this.ukladVals();
    Object.assign(w, this.gwVals(), this.dzVals(), this.ncVals(), this.setVals(), this.welVals());
    if (s.wel ? s.wst > 1 && s.wst < 5 : e === 'set' && s.se === 9) Object.assign(w, this.moVals());
    if (s.wel && s.wst < 6) return w;
    if (s.kqw || ['home', 'dl', 'con'].includes(e)) Object.assign(w, this.kolejkaVals());
    if (s.kqw) w.kqj = w.jobs;
    if (this.apl() && ['home', 'dl'].includes(e)) Object.assign(w, this.folVals());
    if (e === 'home') Object.assign(w, this.homVals(), this.szybkieVals(), this.perfVals(), this.weaHomeVals());
    if (e === 'dl') Object.assign(w, this.plVals());
    if (e === 'con') Object.assign(w, this.koVals());
    if (e === 'edi') Object.assign(w, this.edVals());
    if (e === 'doc') Object.assign(w, this.docVals());
    if (e === 'res') Object.assign(w, this.menVals());
    if (e === 'int') Object.assign(w, this.netVals());
    if (e === 'wea') Object.assign(w, this.weaVals());
    if (e === 'org') Object.assign(w, this.oVals());
    if (this.zTen() >= 0) Object.assign(w, this.zVals());
    if (e === 'pro') Object.assign(w, this.prVals());
    if (e === 'abo') Object.assign(w, this.abVals());
    return w;
  },
};
