import { szklo } from './czesci/plynne.js';
import { Component, h, render } from 'preact';
import { widok } from './widok.gen.js';
import { wolaj, sluchaj, upuszczanie, blad, toBlad, krok } from './most.js';
import { uklad } from './czesci/uklad.js';
import { kolejka } from './czesci/kolejka.js';
import { pobieranie } from './czesci/pobieranie.js';
import { konwersja, rodzaj } from './czesci/konwersja.js';
import { wykres } from './czesci/wykres.js';
import { edycja } from './czesci/edycja.js';
import { projekty } from './czesci/projekty.js';
import { eksport } from './czesci/eksport.js';
import { dokumenty, ROZ as CZYTANE } from './czesci/dokumenty.js';
import { zasoby } from './czesci/zasoby.js';
import { menedzer } from './czesci/menedzer.js';
import { autostart } from './czesci/autostart.js';
import { pogoda } from './czesci/pogoda.js';
import { niebo } from './czesci/niebo.js';
import { pulpit } from './czesci/pulpit.js';
import { siec } from './czesci/siec.js';
import { powitanie } from './czesci/powitanie.js';
import { narzedzia } from './czesci/narzedzia.js';
import { organizer } from './czesci/organizer.js';
import { statystyki } from './czesci/statystyki.js';
import { profil } from './czesci/profil.js';
import { oProjekcie } from './czesci/o-projekcie.js';
import { powiadomienia } from './czesci/powiadomienia.js';
import { ustawienia } from './czesci/ustawienia.js';
import { przenoszenie } from './czesci/przenoszenie.js';
import { szyba } from './czesci/szyba.js';
import { poswiata } from './czesci/poswiata.js';
import { foldery } from './czesci/foldery.js';
import { tlo } from './czesci/tlo.js';
import { plikiPdf } from './czesci/pliki-pdf.js';
import { zEkranu } from './czesci/z-ekranu.js';
import { porzadki } from './czesci/porzadki.js';
import { automat } from './czesci/automat.js';
import { benchmark } from './czesci/benchmark.js';
import { zrzuty } from './czesci/zrzuty.js';
import { jezyki } from './czesci/jezyki.js';
import { miejsca } from './czesci/miejsca.js';
import { paleta } from './czesci/paleta.js';
import { zgloszenie } from './czesci/zgloszenie.js';
import { moduly, widac } from './czesci/moduly.js';
import { $t, jezykStart } from './czesci/jezyk.js';
import { bezRuchu, mimoWindows } from './czesci/ruch.js';

// Co zapisujemy na dysku i pod jaką nazwą. Zmiana któregokolwiek pola zapisuje całą grupę.
const ZAPIS = {
  ust: ['aut', 'bgs', 'ntf', 'osz', 'ani', 'aniw', 'glo', 'glx', 'glp', 'gls', 'glr', 'glf', 'gla', 'glb', 'upd', 'hwa', 'ori', 'sky', 'stp', 'tr', 'ql', 'md', 'sv', 'tu', 'wu', 'rf', 'acc', 'tha', 'thm', 'apw', 'skr', 'skn', 'sch', 'pmw', 'col', 'sub', 'thu', 'nzw', 'lfo', 'folder', 'folder2', 'cia', 'pdark', 'cf', 'df', 'thc', 'zsc', 'zdg', 'ukm'],
  pulpit: ['wor', 'wsz', 'fola', 'ulu'],
  foldery: ['pli'],
  profil: ['avn', 'avg', 'avp', 'pxd'],
  nagrywanie: ['ng', 'ngl', 'ocj'],
  zrzuty: ['zr'],
  kolory: ['kh', 'kp', 'kf'],
  organizer: ['evs', 'tks', 'nts', 'onc'],
  narzedzia: ['zh', 'als', 'rh', 'rl', 'ctx', 'tmT', 'kur', 'lo2'],
  pogoda: ['mia', 'wh', 'wdane'],
  siec: ['sph', 'nazwy'],
  edycja: ['cl', 'sc', 'ek', 'ef', 'fst', 'fad', 'gus', 'kad', 'gul', 'epf', 'epd', 'epl'],
  dokumenty: ['docs'],
  powiadomienia: ['ncl'],
  ekran: ['ost', 'zi', 'ei', 'dtb', 'prt', 'ct', 'oct', 'ntab', 'rsel', 'range', 'rtb', 'mgo', 'mgd', 'se'],
  benchmarkWybor: ['bmw', 'bmd'],
  automatyzacje: ['atr'],
  start: ['witany', 'od'],
};

export class App extends Component {
  constructor(p) {
    super(p);
    if (DEV) window.A = this; // do sprawdzania ekranów w przeglądarce
    const d = p.start.dane || {};
    this.sprzet = p.start.sprzet;
    this.wersja = p.start.wersja;
    this.pobrane = p.start.pobrane;
    this.dg = {};
    // 2: ktoś pracuje w oknie, 1: okno widać, ale nikt go teraz nie używa, 0: okna nie widać.
    this.tryb = 2;
    this.zp = {};
    const st = {
      scr: 'home', ost: 'home', wel: false, wst: 0, wcz: false, witany: false, od: 0, vis: 0, down: true, um: false, W: innerWidth, H: innerHeight, over: false, go: {}, toastT: '', toastOn: false, toastZ: false, toastG: false,
      dyski: p.start.dyski || [], obs: 0, obc: 0, jobs: [], folder: '', folder2: '', cia: '',
      ...this.setDef(), ...this.plDef(), ...this.koDef(), ...this.edDef(), ...this.epDef(), ...this.gusDef(), ...this.doDef(), ...this.reDef(p.start), ...this.mgDef(), ...this.asDef(), ...this.homDef(), ...this.netDef(), ...this.weaDef(), ...this.zDef(), ...this.oDef(), ...this.stDef(d), ...this.prDef(), ...this.ncDef(), ...this.folDef(), ...this.pdDef(), ...this.zeDef(p.start.mini), ...this.poDef(), ...this.bmDef(), ...this.jzDef(), ...this.zrDef(), ...this.palDef(), ...this.zgDef(), ...this.atDef(), ...this.kqDef(),
    };
    // Okno, które wraca po zwolnieniu pamięci, pokazuje też tę samą zakładkę. Po zwykłym starcie liczy się tylko ekran.
    if (d.ekran && !p.start.powrot) d.ekran = { ost: d.ekran.ost };
    for (const [g, k] of Object.entries(ZAPIS)) for (const n of k) if (d[g] && d[g][n] !== undefined && d[g][n] !== null) st[n] = d[g][n];
    this.folStart(st, d);
    // Wersja 0.1 potrafiła zapisać tu trasę pakietów zamiast ustawienia okna.
    if (typeof st.tr !== 'number') st.tr = 1;
    st.wel = !st.witany;
    // Minutnik startuje z ostatnio ustawionym czasem.
    st.tml = st.tmT;
    // Chyba że właśnie odlicza, na przykład włączony w mini widgecie.
    if (p.start.minutnik) Object.assign(st, this.mnPola(p.start.minutnik));
    if (st.witany && (st.stp === 1 || p.start.powrot)) st.scr = st.ost;
    // Do wersji 0.17 statystyki były osobnym ekranem, a część narzędzi stała na wspólnej liście.
    if (st.scr === 'sta') { st.scr = 'pro'; st.prt = 1; }
    if (!widac(st.scr, st.ukm)) st.scr = 'home';
    if (!this.LISTY.too.includes(st.zi)) st.zi = 0;
    if (!this.LISTY.ekr.includes(st.ei)) st.ei = 12;
    st.ost = st.scr;
    this.state = st;
    this.state.jobs = this.zlozZadania([], p.start.zadania || []);
    this.welInit();
    this.weaInit();
  }

  componentDidMount() {
    szklo(this.apl());
    this.zInit();
    this.edInit();
    this.bmInit();
    this.jzInit();
    this.ml = matchMedia('(prefers-color-scheme: light)');
    this.ml.addEventListener('change', () => this.forceUpdate());
    mimoWindows(this.state.aniw);
    bezRuchu.addEventListener('change', () => this.forceUpdate(() => this.budz()));
    addEventListener('resize', () => this.setState({ W: innerWidth, H: innerHeight }, () => this.place()));
    addEventListener('contextmenu', (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });
    addEventListener('keydown', (e) => { if (['F5', 'F7'].includes(e.key) || (e.ctrlKey && /^[rpufgjk]$/i.test(e.key) && !(e.key.toLowerCase() === 'f' && this.state.scr === 'doc'))) e.preventDefault(); });

    addEventListener('keydown', (e) => this.skrotOkna(e));
    sluchaj('zasoby', (x) => this.probka(x));
    sluchaj('zadania', (l) => this.setState((s) => ({ jobs: this.zlozZadania(s.jobs, l) })));
    sluchaj('zadanie-koniec', (z) => this.poZadaniu(z));
    sluchaj('notatka', (n) => this.onPrzyjmij([n]));
    sluchaj('podzespoly', (x) => { this.sprzet = x.sprzet; this.setState({ dyski: x.dyski }); });
    sluchaj('tryb', (n) => this.ustawTryb(n));
    sluchaj('polecenia', () => this.polecenia());
    sluchaj('ostrzezenie', (x) => this.ncAdd(x.k, x.n, x.s, undefined, x.t));
    sluchaj('speedtest', (x) => this.netTest(x));
    sluchaj('urzadzenie', (x) => this.netUrz(x));
    sluchaj('skan', (x) => this.setState({ dvp: x }));
    upuszczanie(() => this.setState({ over: true }), () => this.setState({ over: false }), (l, x, y) => this.upuszczono(l, x, y));

    addEventListener('visibilitychange', () => this.sprawdzTryb());
    for (const e of ['keydown', 'wheel', 'pointerdown']) addEventListener(e, () => this.tryb < 2 && this.sprawdzTryb(), { passive: true });
    addEventListener('scroll', () => this.gE && this.glowBudz(), { passive: true, capture: true });
    // Gdy ekran wjechał albo panel zmienił wysokość, światło trafia w nowe miejsce także wtedy, gdy mysz stoi.
    addEventListener('animationend', (e) => this.gE && e.target.matches('.scr') && this.glowBudz(), { passive: true });
    addEventListener('transitionend', (e) => this.gE && e.propertyName === 'height' && this.glowBudz(), { passive: true });
    // Widok za oknem w widgecie pogody powstaje na wymiar, gdy widget przestanie się rozciągać.
    addEventListener('transitionend', (e) => e.propertyName === 'width' && e.target.matches('.hwb') && this.odswiezObraz(), { passive: true });

    this.sekundy = setInterval(() => this.zegar(), 1000);
    this.nowyEkran(this.state.scr);
    this.odswiezObraz();
    this.zalegle(this.props.start);
    this.polecenia();
    if (this.props.start.awaria) this.later(() => this.say($t('Ostatnio program zamknął się przez błąd'), true, true), 1200);
    // Okno pokazuje się dopiero teraz, więc nikt nie zobaczy pustego tła.
    requestAnimationFrame(() => requestAnimationFrame(() => wolaj('gotowe')));
    setTimeout(() => wolaj('gotowe'), 400);
    if (this.state.wel) this.later(() => this.wr && this.wr.focus({ preventScroll: true }), 60);
  }

  componentDidUpdate(_, przed) {
    const s = this.state;
    szklo(this.apl());
    for (const g in ZAPIS) if (ZAPIS[g].some((k) => s[k] !== przed[k])) this.zapisz(g);
    if (s.aniw !== przed.aniw) mimoWindows(s.aniw);
    this.epZmiana(przed);
    if (['als', 'evs', 'drz', 'tmr'].some((k) => s[k] !== przed[k])) this.budzikUstaw();
    if (['tmr', 'tme', 'tmT', 'tml'].some((k) => s[k] !== przed[k])) this.mnWyslij();
    const ekran = s.scr !== przed.scr || (przed.wel && (!s.wel || (s.wst === 6 && przed.wst !== 6)));
    if (ekran) this.nowyEkran(s.scr);
    else if (s.wor !== przed.wor || s.ukm !== przed.ukm || s.dyski !== przed.dyski) this.pomiar();
    this.odswiezObraz(ekran);
  }

  /* ---------- zapis ---------- */
  zapisz(g) { clearTimeout(this.zp[g]); this.zp[g] = setTimeout(() => this.zapiszGrupe(g), 350); }
  zapiszGrupe(g) {
    clearTimeout(this.zp[g]);
    delete this.zp[g];
    return wolaj('zapisz', { klucz: g, wartosc: Object.fromEntries(ZAPIS[g].map((k) => [k, this.state[k]])) });
  }
  zapiszTeraz() { this.stZapisz(); return Promise.all([this.epTeraz(), ...Object.keys(this.zp).map((g) => this.zapiszGrupe(g))]); }
  static grupy() { return ZAPIS; }

  /* ---------- ruch na ekranie ---------- */
  spokoj() { return !this.state.ani || (bezRuchu.matches && !this.state.aniw); }

  // Ile klatek na sekundę potrzebuje to, co teraz widać. Zero oznacza, że nic się nie rusza i nie ma po co rysować.
  klatki() { return Math.max(this.tlFps(), this.klatkiEkranu()); }
  klatkiEkranu() {
    const s = this.state;
    // Element w ręce też, bo bez klatek zostałby w miejscu.
    if (this.prz && this.tryb) return 60;
    if (this.tryb < 2) return 0;
    if (s.wel) return 0;
    // Stoper i minutnik to nie ozdoba, więc działają także przy wyłączonych animacjach.
    const zk = this.zTen() < 0 ? 0 : this.zKlatki();
    if (zk) return zk;
    if (this.spokoj()) return 0;
    if (s.scr === 'wea') return this.wm ? 60 : this.skyFps(this.skW);
    // Podpis rysuje się przez chwilę, a potem nazwy krążą już powoli.
    if (s.scr === 'abo') return this.sgG < 1 ? 30 : 20;
    const W = this.wyTen();
    return Math.max(W ? W.n * 1000 / W.okres : 0, s.scr === 'home' && this.wJest('wea') ? this.szFps() : 0);
  }
  // Jedna pętla dla wszystkiego, co się rusza, żeby karta graficzna składała obraz raz, a nie dla każdego wykresu osobno.
  // Między klatkami śpi, a gdy nagle potrzeba szybszego ruchu, nie czeka do końca przerwy.
  budz(odNowa) {
    const ile = this.klatki();
    if (this.czeka && (odNowa || ile > this.czekaF * 1.5)) { clearTimeout(this.czeka); this.czeka = this.raf = 0; }
    if (this.raf || !ile) return;
    const k = (now) => {
      this.raf = 0;
      this.draw(now);
      const f = this.klatki();
      if (!f) return;
      this.raf = 1;
      this.czekaF = f;
      if (f >= 60) return requestAnimationFrame(k);
      // Gdy tempo nadaje wykres, następna klatka wypada dokładnie w chwili jego kroku.
      const W = this.wyTen(), T = W && W.okres / W.n, teraz = performance.now(), krok = W && 1000 / T >= f - .1, przerwa = krok ? this.wyNast(W, teraz) - teraz : 1000 / f;
      // Wcześniej budzimy się najwyżej o tyle, ile krok wykresu wybacza. Inaczej ta klatka przyszłaby za wcześnie, nic nie przesunęła i trzeba by drugiej.
      this.czeka = setTimeout(() => { this.czeka = 0; requestAnimationFrame(k); }, przerwa - (krok ? Math.min(8, T * .08) : 8));
    };
    this.raf = 1;
    requestAnimationFrame(k);
  }
  draw(now) {
    const s = this.state, cicho = this.spokoj() || this.tryb < 2, W = this.wyTen();
    if (this.tl) this.tlDraw(now, !this.tlFps());
    if (this.prz) this.przKrok(now);
    if (W) this.wyKrok(W, performance.now()); // czas klatki bywa starszy o całe odświeżenie ekranu
    if (s.scr === 'home') this.szDraw(now, cicho);
    if (s.scr === 'wea') { if (this.wm) this.weaDraw(now, cicho); this.skyDraw(now, cicho, this.skW); }
    if (this.zTen() >= 0) this.zStep(now);
    if (s.scr === 'abo') this.abStep(now, cicho);
  }
  // Po każdej zmianie danych albo wyglądu. Ekran bez ruchu dostaje jeden rysunek i dalej odpoczywa.
  odswiezObraz(ekran) {
    if (!this.tryb) return;
    const t = performance.now();
    this.skW.cel = this.szy.cel = null;
    // Nowy pomiar wyznacza nowy rytm kroków wykresu.
    const przed = this.wyTen(), od = przed && przed.od;
    this.wykresy();
    const W = this.wyTen(), nowe = W && W.od !== od;
    if (this.state.scr === 'wea') this.weaDraw(t, this.spokoj() || this.tryb < 2);
    if (ekran) this.glPo = t + (this.thk() === 'per' ? 1000 : 420); // w Perle panele wjeżdżają po kolei
    if (this.gE) this.glowBudz();
    if (this.klatki()) this.budz(ekran || nowe);
    // Dopiero po pierwszym rysunku wiadomo, czy w widgecie pogody coś się rusza.
    else { this.draw(t); this.budz(); }
  }

  /* ---------- sen okna ---------- */
  ustawTryb(n) {
    const przed = this.tryb;
    if (n === przed && n) return;
    this.tryb = n;
    if (!n) return this.zasnij();
    if (przed) this.forceUpdate(); else this.wstan();
  }
  // Pierwszy ruch myszy albo klawisz po przerwie: pytamy program, czy okno znów pracuje na pełnych obrotach.
  sprawdzTryb() {
    const t = performance.now();
    if (t < (this.trybT || 0)) return;
    this.trybT = t + 1000;
    wolaj('tryb').then((n) => this.ustawTryb(n));
  }
  zasnij() {
    clearInterval(this.sekundy);
    clearTimeout(this.tmZ);
    if (this.state.run) this.edStop();
    this.przKoniec();
    this.forceUpdate();
    this.zapisz('ekran');
    this.zapiszTeraz();
    wolaj('usypiam', { zwolnij: this.moznaZwolnic() });
  }
  wstan() {
    wolaj('pobudka').then((x) => {
      this.wczytajHistorie(x.historia);
      this.setState((s) => ({ pr: x.historia.p, jobs: this.zlozZadania(s.jobs, x.zadania) }));
      this.mnPrzyjmij(x.minutnik);
      this.onPrzyjmij(x.notatki);
      this.zalegle(x);
      this.polecenia();
      // W międzyczasie okno mogło znowu zniknąć.
      if (!this.tryb) return;
      this.nowyEkran(this.state.scr);
      this.tmTik();
      this.zegar();
      clearInterval(this.sekundy);
      this.sekundy = setInterval(() => this.zegar(), 1000);
    });
  }
  // Zadania skończone, ostrzeżenia i dzwonki, które minęły, gdy okno spało albo go nie było.
  zalegle({ skonczone, zalegle, ostrzezenia }) {
    for (const x of ostrzezenia || []) this.ncAdd(x.k, x.n, x.s, undefined, x.t);
    for (const z of skonczone || []) this.poZadaniu(z);
    if (!zalegle || !zalegle.length) return;
    this.alPow = new Set(zalegle.filter((x) => x[1]).map((x) => x[0]));
    this.alOst = Math.min(this.alOst, ...zalegle.map((x) => x[0] - 1));
    this.zTik();
  }
  // Okno schowane na dłużej można zamknąć i później otworzyć od nowa, ale tylko wtedy, gdy nic przy tym nie przepadnie:
  // żadna praca nie trwa i nigdzie nie zostało coś wpisane albo otwarte, czego nie ma w zapisanych danych.
  moznaZwolnic() {
    const s = this.state, pusto = (...k) => k.every((x) => !s[x] || (Array.isArray(s[x]) && !s[x].length));
    return pusto('zgl', 'wel', 'wed', 'pdl', 'pd1', 'pdw', 'oct2', 'ocw', 'ngc', 'pow', 'pox', 'swr', 'swa', 'drz', 'dzw', 'sp', 'spl', 'ate', 'pgr', 'pgh', 'trr', 'kroki', 'dvr', 'dev') && pusto('link', 'an', 'files', 'file', 'dcur', 'dload', 'ewc', 'ecz', 'epo', 'epb') && pusto('zx', 'rout', 'qv2', 'qv3', 'qs', 'qres', 'aln', 'ocn', 'okn', 'wq') && !this.hs.length && !Object.values(s.go).some(Boolean);
  }

  // Raz na sekundę: minutnik, alarmy, zmiana dnia i licznik czasu w aplikacji.
  zegar() {
    const d = this.dA(0);
    if (d !== this.dzis) { const nowy = !!this.dzis; this.dzis = d; if (nowy) this.forceUpdate(); }
    this.zTik();
    this.stTik();
    this.weaTik();
    if (this.tryb === 1 && this.zTen() >= 0) this.zStep(performance.now());
    if (['res', 'home'].includes(this.state.scr)) this.reTik();
  }

  // Wołane przy każdym wejściu na ekran, żeby pokazał świeże dane.
  nowyEkran(e) {
    krok('ekran ' + e);
    this.odetchnij();
    if (this.state.wel && this.state.wst < 6) return;
    this.pomiar();
    if (['home', 'res', 'dl', 'con'].includes(e)) wolaj('dyski').then((dyski) => this.setState({ dyski }));
    if (e === 'home' || e === 'res') this.reTik(true);
    if (e === 'res' && this.state.rtb === 3) this.bmWejscie();
    if (e === 'int') this.netWejscie();
    if (e === 'edi') this.edWejscie();
    if (e === 'doc' && !this.state.dtb) this.doWejscie();
    if (e === 'set') { this.setWejscie(); this.bmWejscie(); }
    if (e === 'too') this.kursy();
    if (this.zTen() >= 0) this.zWejscie();
    if (e === 'home' || e === 'wea') this.weaTik(true);
  }

  // Po przejściu przez ekrany przeglądarka trzyma to, co po nich zostało. 20 sekund po ostatniej zmianie ekranu prosimy, żeby to oddała.
  odetchnij() {
    clearTimeout(this.odT);
    this.odT = setTimeout(() => {
      if (!this.tryb) return;
      if (this.state.run || [...document.querySelectorAll('video,audio')].some((x) => !x.paused)) return this.odetchnij();
      wolaj('odetchnij');
    }, 20000);
  }

  // Pliki z menu Windows i to, co ktoś wybrał w szybkim okienku.
  polecenia() {
    wolaj('polecenia').then((l) => {
      const pliki = l.filter((x) => x.typ === 'konwertuj').flatMap((x) => x.pliki), e = l.filter((x) => x.typ === 'ekran').at(-1);
      for (const x of l) if (x.typ === 'serwis') this.stSerwis(x.n);
      const a = l.filter((x) => x.typ === 'adres').at(-1);
      if (a && !this.state.wel) { this.nav('dl'); this.plLink(a.url); }
      const t = l.filter((x) => x.typ === 'tekst').at(-1);
      if (t) this.ocGotowe(t);
      for (const x of l) if (x.typ === 'nagranie') this.ngGotowe(x);
      for (const x of l) if (x.typ === 'zrzut') this.zrGotowe(x);
      // Okno dopiero wraca na ekran, a zrzut ma je zastać narysowane.
      if (l.some((x) => x.typ === 'zglos')) this.later(() => this.zgOtworz(), 500);
      const k = l.filter((x) => x.typ === 'kolory').at(-1);
      if (k) this.kwGotowe(k);
      if (e && !this.state.wel) { this.idzDo(e.ekran, e.stan || {}); if (e.stan && e.stan.kolejka && !this.state.kqo && this.kqJest()) this.kqPrzelacz(); }
      if (pliki.length) wolaj('pliki', { sciezki: pliki }).then((p) => { this.nav('con'); this.put(p.filter((x) => !x.k)); });
    });
  }

  // Skróty działające na każdym ekranie.
  skrotOkna(e) {
    const s = this.state;
    // Działa także przy otwartym menu i na powitaniu, bo zrzut ma pokazać to, co akurat widać.
    if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); return s.dzw || this.zgOtworz(); }
    if (s.wel || s.dzw || s.pal || s.zgl) return;
    if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') this.palOtworz({ typ: 'szukaj' });
    else if (e.key === 'Escape' && (s.kqo || s.nco || s.um)) { this.kqZamknij(); this.setState({ nco: false, um: false }); }
  }

  upuszczono(sciezki, x, y) {
    const nad = document.elementFromPoint(x, y);
    this.setState({ over: false });
    if (this.state.zgl) return;
    wolaj('pliki', { sciezki }).then((l) => {
      const p = l.filter((x) => !x.k), e = this.state.scr;
      if (!p.length || this.state.wel) return;
      const kazdy = (f) => p.every(f), jeden = p.length === 1;
      // Ekran, który sam czeka na takie pliki, bierze je bez pytania.
      if (e === 'edi' && kazdy((x) => [0, 1].includes(rodzaj(x.n)))) return this.edDodaj(p);
      if (e === 'con' && kazdy((x) => rodzaj(x.n) >= 0)) return this.put(p);
      if (e === 'doc' && this.state.dtb && kazdy((x) => /\.pdf$/i.test(x.n))) return this.pdDodaj(p);
      if (e === 'doc' && !this.state.dtb && jeden && CZYTANE.includes(p[0].n.split('.').pop().toLowerCase())) return this.docPlik(p[0]);
      if (jeden && rodzaj(p[0].n) === 2) { if (this.narz(5)) return this.qRead({ plik: p[0].p }); if (this.narz(8)) return this.ocPlik(p[0]); }
      if (e === 'home' && jeden && nad && nad.closest('[data-szk]') && rodzaj(p[0].n) >= 0) return this.koSzybki(p[0]);
      const a = this.akcje(p);
      if (!a.length) return this.sayZle(jeden ? $t('Tego pliku nie umiem otworzyć') : $t('Tych plików nie umiem otworzyć'));
      if (a.length === 1) return a[0].go();
      this.palOtworz({ typ: 'pliki', pliki: p });
    });
  }

  /* ---------- drobiazgi wspólne ---------- */
  cx(v, el) { if (v[0] !== 'v') return v; const k = this.thk() + v; this.cxs = this.cxs || {}; return this.cxs[k] || (this.cxs[k] = getComputedStyle(el).getPropertyValue(v.slice(4, -1)).trim() || '#888888'); }
  later(f, ms) { return setTimeout(f, ms); }
  // Cyfry, które się zmieniły, dostają krótką animację.
  digs(k, str) {
    str = String(str);
    const o = this.dg[k];
    if (!o || o.s !== str) this.dg[k] = { s: str, a: [...str.replace(/ /g, '\u00a0')].map((c, i) => { const p = o && o.s.length === str.length ? o.a[i] : null; return !p ? { c, k: '' } : p.c === c ? p : { c, k: p.k === 'd0' ? 'd1' : 'd0' }; }) };
    return this.dg[k].a;
  }
  nav(id) {
    if (this.prz && this.state.scr !== id) this.przKoniec();
    if (id === 'sta') { this.setState({ prt: 1 }); id = 'pro'; }
    const o = ['home', 'dl', 'con', 'edi', 'doc', 'ekr', 'res', 'int', 'org', 'wea', 'too', 'pro', 'set', 'abo'];
    this.setState((s) => (s.scr === id ? { um: false } : { scr: id, ost: id, um: false, wed: false, wad: false, wdr: null, wnw: '', dmsg: '', cmsg: '', bad: false, vis: s.vis + 1, down: o.indexOf(id) > o.indexOf(s.scr) }));
  }
  // Przycisk z trzema stanami: nazwa, praca, gotowe. Gdy f zwróci false, wraca bez „gotowe”.
  async press(k, f) {
    if (this.state.go[k]) return;
    const ph = (n) => this.setState((s) => ({ go: { ...s.go, [k]: n } }));
    ph(1);
    const t = performance.now();
    let w;
    try { w = await f(); } catch (e) { this.sayZle(blad(e)); w = false; }
    await new Promise((r) => setTimeout(r, Math.max(0, 380 - (performance.now() - t))));
    if (w === false) return ph(0);
    ph(2);
    this.later(() => ph(0), 1500);
  }
  say(text, zle = false, zglos = false) { this.setState({ toastT: text, toastOn: true, toastZ: zle, toastG: zglos }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ toastOn: false }), zglos ? 8000 : 3500); }
  // Komunikat o czymś, co się nie udało: wykrzyknik zamiast znaku zgody.
  sayZle(text) { this.say(text, true, toBlad(text)); }
  skopiuj(v, m) { wolaj('schowek', { tekst: v }).then(() => this.say(m || $t('Skopiowano'))).catch((e) => this.sayZle(blad(e))); }

  render() { return widok(this.renderVals()); }
}
Object.assign(App.prototype, uklad, kolejka, pobieranie, konwersja, wykres, edycja, projekty, eksport, dokumenty, zasoby, menedzer, autostart, pogoda, niebo, pulpit, siec, powitanie, narzedzia, organizer, statystyki, profil, oProjekcie, powiadomienia, ustawienia, przenoszenie, szyba, poswiata, foldery, tlo, plikiPdf, zEkranu, porzadki, benchmark, jezyki, zrzuty, miejsca, paleta, automat, zgloszenie, moduly);

Promise.all([wolaj('wczytaj'), jezykStart()]).then(([start]) => render(h(App, { start }), document.getElementById('app')));
