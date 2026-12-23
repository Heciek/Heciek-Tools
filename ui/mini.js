// Mini widget na pulpicie Windows: jeden moduł albo kilka naraz.
import { Component, h, render } from 'preact';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { wolaj, sluchaj } from './most.js';
import { klasa, motyw } from './czesci/uklad.js';
import { akcenty } from './czesci/ustawienia.js';
import { L } from './czesci/lucide.js';
import { pogoda, klucz, IKONY } from './czesci/pogoda.js';
import { minuty, godzina, czas, f1 } from './czesci/liczby.js';
import { $t, tx, jezykStart, ustawJezyk } from './czesci/jezyk.js';

const ILE = 40; // tyle ostatnich pomiarów pokazuje wykres
const POLE = [232, 108], BRZEG = 4; // te same liczby są w mini.rs
const IK = { nast: L['chevron-right'], otw: L['external-link'], x: L['x'], gra: L['play'], pau: L['pause'], od: L['rotate-ccw'], ust: L['settings'], wpr: L['skip-forward'], wst: L['skip-back'], nuta: L['music'] };
const ikona = (d, r = 15, w = 2) => h('svg', { width: r, height: r, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('path', { d }));
const guzik = (n, d, go, k, o) => h('button', { type: 'button', title: n, 'aria-label': n, class: k, onClick: go, ...o }, ikona(d, k ? 20 : 14, k ? 2 : 2.25));
const pasek = (p) => h('div', { class: 'pas' }, h('i', { style: { transform: 'scaleX(' + Math.max(0, Math.min(1, p || 0)).toFixed(4) + ')' } }));
const siatka = (m) => { const n = m.mo.length, k = [1, n, Math.min(2, n)][m.uk]; return [k, Math.ceil(n / k)]; };

class Mini extends Component {
  constructor(p) {
    super(p);
    this.jasno = matchMedia('(prefers-color-scheme: light)');
    this.state = { h: [], x: null, prog: null, bl: '', ...this.zDanych(p.start) };
    if (p.start.pomiar) Object.assign(this.state, { x: p.start.pomiar, h: [p.start.pomiar.cpu] });
  }
  zDanych({ mini, ust, pogoda: w, minutnik, muzyka, kolejka, notatka }) { return { m: mini, ust: ust || {}, wea: w || null, min: minutnik || { koniec: null, dlugosc: 600, zostalo: 600 }, mu: muzyka, ko: kolejka, not: notatka }; }
  wczytaj() { return wolaj('mini_dane').then((d) => this.setState(this.zDanych(d), () => this.tik())); }
  componentDidMount() {
    sluchaj('mini', (m) => { const nowe = m.mo.join() !== this.state.m.mo.join() || m.nt !== this.state.m.nt; this.setState({ m }, () => (nowe ? this.wczytaj() : this.tik())); });
    sluchaj('mini-dane', () => this.wczytaj());
    sluchaj('minutnik', (min) => this.setState({ min }, () => this.tik()));
    sluchaj('muzyka', (mu) => this.setState({ mu }, () => this.tik()));
    sluchaj('mini-kolejka', (ko) => this.setState({ ko }));
    sluchaj('zasoby', (x) => this.setState((s) => ({ x, h: [...s.h, x.cpu].slice(-ILE) })));
    sluchaj('jezyk', (k) => ustawJezyk(k).then(() => this.forceUpdate()));
    this.jasno.addEventListener('change', () => this.forceUpdate());
    addEventListener('contextmenu', (e) => { if (!e.target.closest('textarea')) e.preventDefault(); });
    addEventListener('resize', () => this.forceUpdate());
    addEventListener('keydown', (e) => { if (['F5', 'F7'].includes(e.key) || (e.ctrlKey && /^[rpfgju+\-0=]$/i.test(e.key))) e.preventDefault(); });
    // Gdy ktoś przechodzi do innego programu, notatka się zapisuje, a przyciski znikają.
    addEventListener('blur', () => { if (document.activeElement) document.activeElement.blur(); });
    this.tik();
    document.fonts.ready.then(() => requestAnimationFrame(() => wolaj('mini_gotowe')));
  }
  zmien(z) { wolaj('mini_zmien', { zmiana: z }); }
  ma(n) { return this.state.m.mo.includes(n); }

  // Budzi się tylko wtedy, gdy ma co zmienić: minutnik i grająca muzyka co sekundę, pogoda co minutę. Reszta dostaje zmiany sama.
  tik() {
    clearTimeout(this.z);
    const { min, mu } = this.state, za = [];
    if (this.ma(1)) { this.pogoda(); za.push(60000); }
    if (this.ma(2) && min.koniec) { const z = min.koniec - Date.now(); if (z > 0) za.push(z % 1000 || 1000); }
    if (this.ma(3) && mu && mu.gra && mu.dl) { const p = this.miejsce(); if (p < mu.dl) za.push(Math.max(50, 1000 - p * 1000 % 1000)); }
    if (za.length) this.z = setTimeout(() => this.tik(), Math.min(...za));
    this.forceUpdate();
  }

  /* ---------- pogoda ---------- */
  miasto() { const w = this.state.wea; return w && w.mia && (w.mia[w.wh] || w.mia[0]) || pogoda.weaDef.call({ szDef() {}, skW: {} }).mia[0]; }
  // Świeższą prognozę mogło pobrać główne okno. Gdy śpi, widget pobiera ją sam.
  prognoza() {
    const k = klucz(this.miasto()), a = this.state.prog && this.state.prog.k === k ? this.state.prog.d : null, b = this.state.wea && this.state.wea.wdane ? this.state.wea.wdane[k] : null;
    return !a || (b && b.t > a.t) ? b : a;
  }
  pogoda() {
    const m = this.miasto(), k = klucz(m), d = this.prognoza(), co = [15, 30, 60][this.state.ust.rf ?? 1] * 60000;
    if (this.pob || Date.now() < (this.nast || 0) || (d && Date.now() - d.t < co)) return;
    this.pob = true;
    pogoda.weaPobierz(m).then((n) => this.setState({ prog: { k, d: n }, bl: '' })).catch(() => { this.nast = Date.now() + 55000; this.setState({ bl: $t('Brak połączenia z internetem') }); }).finally(() => { this.pob = false; });
  }

  /* ---------- minutnik ---------- */
  ustaw(koniec, dlugosc, zostalo) { wolaj('minutnik_ustaw', { stan: { koniec, dlugosc, zostalo } }); }
  zostalo() { const { min } = this.state; return min.koniec ? Math.max(0, Math.ceil((min.koniec - Date.now()) / 1000 - .02)) : min.zostalo; }
  start(s, dl = this.state.min.dlugosc) { this.ustaw(Date.now() + s * 1000, dl, s); }

  /* ---------- widoki ---------- */
  procesor() {
    const { x, h: H } = this.state, n = Math.round(x ? x.cpu : 0), X = (i) => (100 - (H.length - 1 - i) * 100 / (ILE - 1)).toFixed(1), Y = (v) => (37 - Math.min(100, v) * .35).toFixed(1), d = H.map((v, i) => (i ? 'L' : 'M') + X(i) + ' ' + Y(v)).join('');
    return [h('h1', null, $t('Procesor')), h('div', { class: 'r' }, h('b', { style: { width: '78px' } }, n + '%'), h('svg', { width: 112, height: 38, viewBox: '0 0 100 38', preserveAspectRatio: 'none', 'aria-hidden': 'true', style: { flex: 1, color: 'var(--ac)' } }, H.length > 1 ? [h('path', { d: d + 'L100 38L' + X(0) + ' 38Z', fill: 'currentColor', opacity: .2 }), h('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' })] : null)), h('small', null, x ? $t`Pamięć ${Math.round(x.ram)}%` : $t('Mierzę'))];
  }
  niebo() {
    const m = this.miasto(), c = pogoda.weaMiasto(m, this.prognoza()), P = pogoda.weaPom.call({ state: this.state.ust }), n = pogoda.weaHour(c, c.h);
    return [h('h1', null, m.n), h('div', { class: 'r' }, h('span', { style: { color: 'var(--ac3, var(--gf5))', display: 'grid' } }, ikona(IKONY[c.brak ? 'c' : n.o === 'Mgła' ? 'g' : n.k], 40, 1.5)), h('b', null, P.sg(c, n.t)), c.brak ? null : h('div', { style: { marginLeft: 'auto', textAlign: 'right' } }, h('small', null, $t`Maks. ${P.sg(c, c.d[0].b)}`), h('small', null, $t`Min. ${P.sg(c, c.d[0].a)}`))), h('small', null, c.brak ? this.state.bl || $t('Pobieram prognozę') : P.op(n))];
  }
  minutnik() {
    const { min } = this.state, z = this.zostalo(), idzie = !!min.koniec && z > 0, gotowy = !min.koniec && z === min.dlugosc, koniec = z === 0;
    if (koniec || gotowy) return [h('h1', null, koniec ? $t('Czas minął') : $t('Minutnik')), h('div', { class: 'r' }, h('b', null, minuty(koniec ? 0 : z)), h('span', { style: { flex: 1 } }), guzik($t('Start'), IK.gra, () => this.start(min.dlugosc), 'gl ma')), h('div', { style: { display: 'none' } })];
    return [h('h1', null, idzie ? $t`Koniec o ${godzina(min.koniec)}` : $t('Wstrzymany')), h('div', { class: 'r', style: { gap: '8px' } }, h('b', { class: z >= 3600 ? 'dl' : '', style: { flex: 1 } }, minuty(z)), guzik($t('Od nowa'), IK.od, () => this.ustaw(null, min.dlugosc, min.dlugosc), 'gl dr'), guzik(idzie ? $t('Pauza') : $t('Wznów'), idzie ? IK.pau : IK.gra, () => (idzie ? this.ustaw(null, min.dlugosc, z) : this.start(z)), 'gl')), pasek(min.dlugosc && z / min.dlugosc)];
  }
  gotowce() {
    const { min } = this.state;
    if (min.koniec || (min.zostalo && min.zostalo !== min.dlugosc)) return null;
    return h('div', { style: { display: 'flex', gap: '5px' } }, [5, 10, 25].map((m) => h('button', { type: 'button', class: 'cz', style: { height: '24px' }, onClick: () => this.start(m * 60, m * 60) }, $t`${m} min`)));
  }

  /* ---------- muzyka ---------- */
  miejsce() { const { mu } = this.state, p = mu.gra ? mu.poz + (Date.now() - mu.kiedy) / 1000 * mu.tempo : mu.poz; return Math.max(0, mu.dl ? Math.min(mu.dl, p) : p); }
  muzyka() {
    const { mu } = this.state, co = (x) => () => wolaj('muzyka_steruj', { co: x });
    if (!mu) return [h('h1', null, $t('Muzyka')), h('p', { class: 'pu' }, $t('Nic teraz nie gra'))];
    const p = this.miejsce();
    return [
      h('div', { class: 'ut' }, mu.okl ? h('img', { src: mu.okl, alt: '' }) : h('span', { class: 'okl' }, ikona(IK.nuta, 20, 1.75)), h('div', { title: [mu.tytul, mu.autor].filter(Boolean).join(', ') }, h('strong', null, mu.tytul || $t('Bez tytułu')), h('small', null, mu.autor || '\u00a0'))),
      h('div', { class: 'ster' }, guzik($t('Poprzedni utwór'), IK.wst, co('pop'), 'mu', { disabled: !mu.pop }), guzik(mu.gra ? $t('Pauza') : $t('Odtwórz'), mu.gra ? IK.pau : IK.gra, co('graj'), 'mu gr', { disabled: !mu.graj }), guzik($t('Następny utwór'), IK.wpr, co('nast'), 'mu', { disabled: !mu.nast }), h('small', null, mu.dl ? minuty(Math.floor(p)) + ' / ' + minuty(Math.floor(mu.dl)) : '')),
      mu.dl ? pasek(p / mu.dl) : null,
    ];
  }

  /* ---------- notatka ---------- */
  // `nb` to tekst właśnie wpisywany. Dopóki ktoś pisze, nic z zewnątrz go nie podmienia.
  notPisz(b) { const n = this.state.not && this.state.not.n; this.setState((s) => ({ nb: { id: s.nb ? s.nb.id : n ? n.id : '', b } })); clearTimeout(this.nT); this.nT = setTimeout(() => this.notZapisz(), 500); }
  notZapisz() {
    clearTimeout(this.nT);
    const { nb } = this.state;
    if (!nb || nb.b === this.nZ) return;
    this.nZ = nb.b;
    return wolaj('mini_notatka', { id: nb.id, tresc: nb.b });
  }
  notKoniec() { const p = this.notZapisz(); if (this.state.nb) Promise.resolve(p).then(() => this.wczytaj()).then(() => { this.nZ = null; this.setState({ nb: null }); }); }
  notatka() {
    const { not, nb } = this.state, n = not && not.n;
    return [h('h1', null, n && n.n || $t('Notatka')), h('textarea', { class: 'hsc', value: nb ? nb.b : n ? n.b : '', placeholder: $t('Kliknij i zapisz coś'), 'aria-label': $t('Treść notatki'), spellcheck: false, onInput: (e) => this.notPisz(e.target.value), onBlur: () => this.notKoniec(), onKeyDown: (e) => { if (e.key === 'Escape') e.target.blur(); } })];
  }
  notNast() { const { not } = this.state, i = not.l.indexOf(not.n && not.n.id); this.zmien({ nt: not.l[(i + 1) % not.l.length] }); }

  /* ---------- pobieranie ---------- */
  kolejka() {
    const { ko } = this.state;
    if (!ko) return [h('h1', null, $t('Pobieranie')), h('p', { class: 'pu' }, $t('Kolejka jest pusta'))];
    const st = ko.stan, trwa = st === 'trwa', zle = st === 'blad', ok = st === 'gotowe', L = ko.lz, reszta = ko.ile - 1, go = (co) => () => wolaj('zadanie', { id: ko.id, co });
    const gora = [reszta > 0 ? h('em', { title: $t`Jeszcze w kolejce: ${reszta}` }, '+' + reszta) : null, tx(ko.t)];
    if (ok || zle) return [h('h1', null, gora), h('div', { class: 'r' }, h('b', { class: 'sl', style: { flex: 1, color: zle ? 'var(--red)' : 'var(--tea)' } }, ok ? $t('Gotowe') : $t('Błąd')), zle ? guzik($t('Spróbuj ponownie'), IK.od, go('wznow'), 'gl ma') : null), zle ? h('small', { title: tx(ko.info) }, tx(ko.info)) : pasek(1)];
    const opis = trwa ? [L ? $t`${L[0]} z ${L[1]}` : '', ko.v && (ko.rodzaj === 'dl' || ko.rodzaj === 'skl') ? f1(ko.v) + ' MB/s' : '', ko.zost != null ? czas(ko.zost) : ''].filter(Boolean).slice(-2) : [];
    return [h('h1', { title: tx(ko.t) }, gora), h('div', { class: 'r' }, h('b', null, Math.floor(ko.p) + '%'), h('div', { style: { flex: 1 } }, opis.map((x) => h('small', null, x))), guzik(st === 'pauza' ? $t('Wznów') : $t('Wstrzymaj'), st === 'pauza' ? IK.gra : IK.pau, go(st === 'pauza' ? 'wznow' : 'pauza'), 'gl ma')), pasek(ko.p / 100)];
  }

  /* ---------- wielkość ---------- */
  // Uchwyt stoi w rogu zwróconym do środka ekranu, bo widget rośnie od tego brzegu, przy którym leży.
  rog() { if (!this.cg) wolaj('mini_rog').then((rog) => this.setState((s) => (s.rog && s.rog.join() === rog.join() ? null : { rog }))); }
  ciagnij(e) {
    e.preventDefault();
    const { rog, m } = this.state, [k, w] = siatka(m), W = k * POLE[0] + BRZEG, H = w * POLE[1] + BRZEG, u = e.currentTarget;
    const c = this.cg = { x: e.screenX, y: e.screenY, k: innerWidth / W, rog, sk: m.sk, idzie: false };
    u.setPointerCapture(e.pointerId);
    // Następna zmiana czeka, aż okno przyjmie poprzednią, więc szybki ruch nie robi zatoru.
    const wyslij = () => { if (c.idzie || c.nowe == null || c.nowe === c.sk) return; c.idzie = true; c.sk = c.nowe; wolaj('mini_zmien', { zmiana: { sk: c.sk }, rog: c.rog }).finally(() => { c.idzie = false; wyslij(); }); };
    const ruch = (z) => { const dx = (z.screenX - c.x) * (rog[0] ? -1 : 1), dy = (z.screenY - c.y) * (rog[1] ? -1 : 1); c.nowe = Math.max(80, Math.min(200, Math.round((c.k + (dx * W + dy * H) / (W * W + H * H)) * 100))); wyslij(); };
    const koniec = () => { this.cg = null; u.removeEventListener('pointermove', ruch); u.removeEventListener('lostpointercapture', koniec); this.rog(); };
    u.addEventListener('pointermove', ruch);
    u.addEventListener('lostpointercapture', koniec);
  }

  /* ---------- całość ---------- */
  // Dokąd prowadzi moduł. Muzyka gra w innym programie, więc nie ma swojego ekranu.
  cel(n) { const { not } = this.state; return [['res', {}], ['wea', {}], ['org', { oct: 3, ct: 0 }], null, ['org', not && not.n ? { oct: 2, onc: not.n.id } : { oct: 2 }], ['dl', { kolejka: true }]][n]; }
  polec([ekran, stan]) { wolaj('okienko_polec', { polecenie: { typ: 'ekran', ekran, stan }, pokaz: true }); }
  modul(n, i, kol) {
    const { m, not, min } = this.state, ile = m.mo.length, T = [() => this.procesor(), () => this.niebo(), () => this.minutnik(), () => this.muzyka(), () => this.notatka(), () => this.kolejka()][n](), c = this.cel(n), rog = i === kol - 1;
    if (n === 2) { const g = this.gotowce(); if (g) T[2] = g; }
    // Bez pary ostatni moduł zajmuje cały wiersz.
    const sam = kol > 1 && i === ile - 1 && ile % kol === 1, B = [
      n === 4 && not && not.l.length > 1 ? guzik($t('Następna notatka'), IK.nast, () => this.notNast()) : null,
      ile === 1 ? guzik($t('Następny widok'), n === 4 ? IK.wpr : IK.nast, () => this.zmien({ mo: [m.ko[(m.ko.indexOf(n) + 1) % m.ko.length]] })) : null,
      c ? guzik($t('Otwórz w Heciek Tools'), IK.otw, () => this.polec(c)) : null,
      ...(rog ? [guzik($t('Ustawienia widgetu'), IK.ust, () => this.polec(['set', { se: 7 }])), guzik($t('Schowaj widget'), IK.x, () => this.zmien({ wl: false }))] : []),
    ].filter(Boolean);
    return h('section', { key: n, class: 'po' + (i % kol ? ' lw' : '') + (i >= kol ? ' nad' : ''), style: { '--nav': B.length * 27 + 'px', gridColumn: sam ? '1 / -1' : 'auto' }, onDblClick: (e) => { if (c && !e.target.closest('button,textarea')) this.polec(c); } }, T, B.length ? h('nav', null, B) : null);
  }
  render() {
    const { m, ust, rog } = this.state, th = motyw(ust, this.jasno.matches), A = akcenty(th), [kol, wie] = siatka(m), W = kol * POLE[0] + BRZEG, H = wie * POLE[1] + BRZEG, k = Math.min(innerWidth / W, innerHeight / H);
    return h('div', { class: 'mn ' + klasa(th) + (m.kr < 50 ? ' prz' : ''), style: { width: W + 'px', height: H + 'px', '--ac': (A[ust.acc || 0] || A[0])[1], '--kr': m.kr / 100, '--ca': m.ca / 100, transform: Math.abs(k - 1) < .004 ? 'none' : 'scale(' + k + ')' }, onPointerEnter: () => this.rog(), onPointerDown: (e) => { if (e.button === 0 && !e.target.closest('button,textarea,.uch')) getCurrentWindow().startDragging(); } },
      h('i', { class: 'tlo2' }), h('main', { style: { gridTemplateColumns: 'repeat(' + kol + ',1fr)' } }, m.mo.map((n, i) => this.modul(n, i, kol))),
      rog ? h('i', { class: 'uch u' + (rog[1] ? 'g' : 'd') + (rog[0] ? 'l' : 'p'), title: $t('Przeciągnij, aby zmienić wielkość'), onPointerDown: (e) => e.button === 0 && this.ciagnij(e) }) : null);
  }
}

jezykStart().then(() => wolaj('mini_dane')).then((start) => render(h(Mini, { start }), document.getElementById('app')));
