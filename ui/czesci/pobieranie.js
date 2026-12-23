// Ekran Pobieranie i widget szybkiego pobierania.
import { wolaj, blad } from '../most.js';
import { rozmiar, minuty, ile, folder, pojemnosc, brak, czas } from './liczby.js';
import { $t, tx } from './jezyk.js';

const RODZAJE = ['wideo', 'dzwiek', 'grafika'];
const WYS = 40; // wysokość wiersza na liście filmów
const JAK = 56, OBOK = 162; // wysokość wiersza na liście jakości i wszystkiego, co na karcie stoi nad nią i pod nią
const ZAPAS = 5;
const PACZKA = 300; // tyle filmów czytamy na początek, resztę na życzenie
const MBIT = { '2160p': 13, '1440p': 7, '1080p': 2.8, '720p': 1.6, '480p': 0.9, M4A: 0.13, '320K': 0.32, '192K': 0.192, '128K': 0.128 }; // typowe wartości, do szacowania rozmiaru listy
const NAZWY = ['tytul', 'numer', 'data'];
const filmow = (n) => n + ' ' + ile(n, 'film', 'filmy', 'filmów');
const mbit = (v) => MBIT[v.jak && v.jak !== '0' ? v.jak : v.f] || 0;
// „1:20”, „80” i „1:02:03” na sekundy.
export const sekundy = (t) => { t = t.trim().replace(',', '.'); return /^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(t) ? t.split(':').reduce((a, x) => a * 60 + +x, 0) : NaN; };
const adres = (t) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(t.trim());

export const pobieranie = {
  // an: null, albo { st: 'czeka' | 'skl' | 'blad' | 'jest', w, blad, o }, gdzie o.lista prosi o całą playlistę zamiast jednego filmu.
  // lw: adresy filmów zaznaczonych na liście, lg: grupa (filmy, Shorts, transmisje), nzw: sposób nazywania plików, null dobiera go sam.
  plDef() { this.lsRef = (e) => { this.lsE = e; }; this.jkRef = (e) => { if (e) this.jkE = e; }; return { lw: new Set(), lg: 0, lq: '', ly: 0, lh: 8, lwc: false, nzw: null, lfo: true, frg: false, fra: '', frb: '', link: '', an: null, kind: 0, q: 0, sub: false, thu: false, df: 'MP4', dmsg: '', bad: false, err: 0 }; },

  katalog() { return this.state.folder || this.pobrane; },
  // Miejsce na dysku, na którym leży folder zapisu.
  wolne(p) {
    const L = this.state.dyski, m = (p || '').toLowerCase(), d = L.filter((x) => m.startsWith(x.m.toLowerCase())).sort((a, b) => b.m.length - a.m.length)[0] || L[0];
    return d ? $t`Wolne na ${d.m === '/' ? 'dysku' : d.m} ${pojemnosc(d.wolne)}` : '';
  },

  plLink(t) {
    this.setState({ link: t, dmsg: '', bad: false });
    clearTimeout(this.plT);
    if (adres(t)) this.plT = setTimeout(() => this.plSprawdz(t.trim()), 450);
    else if (!t.trim()) { this.plN = (this.plN || 0) + 1; this.setState({ an: null }); }
  },
  plWklej() {
    if (this.state.link.trim()) return this.plSprawdz(this.state.link.trim(), true);
    wolaj('schowek', { tekst: null }).then((t) => { t = t.trim(); if (adres(t)) this.plLink(t); else this.setState((s) => ({ bad: true, err: s.err + 1, an: { st: 'blad', blad: $t('W schowku nie ma adresu strony') } })); }).catch((e) => this.sayZle(blad(e)));
  },
  async plSprawdz(url, jeszcze, o = {}) {
    clearTimeout(this.plT);
    if (!adres(url)) return this.setState((s) => ({ bad: true, err: s.err + 1, an: { st: 'blad', blad: $t('To nie wygląda na adres strony') } }));
    const s = this.state;
    if (!jeszcze && s.an && s.an.url === url && s.an.st !== 'blad') return;
    const n = (this.plN = (this.plN || 0) + 1);
    this.setState({ an: { st: 'czeka', url } });
    try {
      if (await wolaj('przygotuj_skladniki')) { if (n === this.plN) this.setState({ an: { st: 'skl', url, o } }); return; }
      const w = await wolaj('sprawdz_adres', { url, ciastka: s.cia, ile: PACZKA, lista: !!o.lista });
      if (n !== this.plN) return;
      const kind = w[RODZAJE[s.kind]].length ? s.kind : Math.max(0, RODZAJE.findIndex((k) => w[k].length));
      this.plPokaz(url, w, kind, o);
    } catch (e) {
      if (n === this.plN) this.setState({ an: { st: 'blad', url, o, blad: blad(e), pl: String(e) } });
    }
  },
  plPokaz(url, w, kind, o) {
    this.setState({ an: { st: 'jest', url, w, o }, kind, q: this.plJakosc(w, kind), lg: 0, lq: '', ly: 0, lwc: false, fra: '0:00', frb: w.czas ? minuty(w.czas) : '', frg: false, lw: w.wpisy && !w.listy ? this.lsNowe(w, 0, kind) : new Set() }, () => this.jkWidac());
  },
  // Wybrana jakość ma być widoczna od razu, także gdy lista się przewija.
  jkWidac() { if (this.jkE) this.jkE.scrollTop = this.state.q * JAK - (this.jkE.clientHeight - JAK) / 2; },
  // Karta jednego filmu rośnie z najdłuższą z trzech list, żeby nie skakała przy zmianie zakładki. Gdy brakuje miejsca,
  // lista się przewija, a ostatni wiersz jest ucięty w połowie, żeby było widać, że są następne.
  plWysokosc(w, wask) {
    const ile = Math.max(...RODZAJE.map((k) => w[k].length)), max = Math.min(640, this.state.H - (wask ? 190 : 400));
    if (OBOK + ile * JAK <= Math.max(388, max)) return Math.max(388, OBOK + ile * JAK);
    return OBOK + (Math.max(4, Math.floor((max - OBOK) / JAK - .5)) + .5) * JAK;
  },
  // Jakość wybrana w Ustawieniach albo najbliższa niższa. Przy liście filmów „najlepsza” to 1080p, bo 4K zajęłoby cały dysk.
  plJakosc(w, kind) {
    if (kind) return 0;
    const m = [w.wpisy ? 1080 : 1e5, 1080, 720][this.state.ql], i = w.wideo.findIndex((x) => (parseInt(x.t) || 0) <= m);
    return Math.max(0, i);
  },
  poSkladnikach() {
    const { an } = this.state;
    if (an && an.st === 'skl') this.plSprawdz(an.url, true, an.o);
    const c = this.plCzeka; this.plCzeka = null;
    if (c) this.plSzybko(c.url, c.df).catch((e) => this.sayZle(blad(e)));
  },

  plDodaj(w, kind, v, fr) {
    const s = this.state, rodzaj = RODZAJE[kind];
    this.stSerwis(w.serwis);
    return wolaj('dodaj_zadanie', {
      przepis: { ...this.plPrzepis(w, kind, v), url: w.url, napisy: s.sub && kind === 0 ? w.napisy || null : null, adresy: v.adresy || [], nazwa: kind === 0 ? (v.f === 'MP4' ? '' : v.f) : kind === 2 ? w.tytul : '', mb: fr ? 0 : v.mb || 0, ...fr },
      t: (w.tytul || $t('Bez tytułu')) + (fr ? ` (${minuty(fr.od)}–${minuty(fr.do)})` : ''), f: v.f, mb: v.mb && fr && w.czas ? v.mb * (fr.do - fr.od) / w.czas : v.mb || 0,
    });
  },
  plPrzepis(w, kind, v) {
    const s = this.state;
    return { typ: 'pobieranie', rodzaj: RODZAJE[kind], selektor: v.sel || '', kontener: v.kon || '', jakosc: v.jak || '', miniatura: s.thu && kind !== 2, folder: this.katalog(), ciastka: s.cia };
  },
  // Zakres wpisany w polach. Pusty koniec oznacza koniec filmu.
  plFragment(w) {
    const s = this.state, a = s.fra.trim() ? sekundy(s.fra) : 0, b = s.frb.trim() ? sekundy(s.frb) : w.czas || NaN;
    if (!(a >= 0) || !(b >= 0)) throw $t('Wpisz początek i koniec, na przykład 1:20 i 2:05');
    if (b <= a) throw $t('Koniec musi być po początku');
    if (w.czas && a >= w.czas) throw $t`Ten film trwa ${minuty(w.czas)}`;
    return { od: a, do: w.czas ? Math.min(b, w.czas) : b };
  },

  /* ---------- lista filmów ---------- */
  lsMoze: (x) => !x.lista && !x.zywo,
  lsMam: (x, kind) => (kind === 1 ? x.mamd : x.mamw),
  lsNowe(w, g, kind) { return new Set(w.wpisy.filter((x) => x.g === g && this.lsMoze(x) && !this.lsMam(x, kind)).map((x) => x.url)); },
  // Filmy z otwartej grupy, które pasują do wyszukiwania.
  lsWidac(w) { const s = this.state, q = s.lq.trim().toLowerCase(); return w.wpisy.filter((x) => x.g === s.lg && (!q || x.t.toLowerCase().includes(q))); },
  lsKlik(L, i, shift) {
    const x = L[i];
    if (x.lista) return this.setState({ link: x.url }, () => this.plSprawdz(x.url, true));
    if (!this.lsMoze(x)) return;
    const lw = new Set(this.state.lw), na = !lw.has(x.url), od = shift && this.lsOst ? L.indexOf(this.lsOst) : -1;
    for (const y of od < 0 ? [x] : L.slice(Math.min(od, i), Math.max(od, i) + 1)) if (this.lsMoze(y)) lw[na ? 'add' : 'delete'](y.url);
    this.lsOst = x;
    this.setState({ lw });
  },
  lsReszta() {
    const { an } = this.state, n = this.plN;
    this.setState({ lwc: true });
    wolaj('sprawdz_adres', { url: an.url, ciastka: this.state.cia, ile: 0, lista: !!(an.o && an.o.lista) }).then((w) => { if (n === this.plN) this.setState({ an: { ...an, w, cala: true }, lwc: false }); }).catch((e) => { if (n === this.plN) this.setState({ lwc: false }); this.sayZle(blad(e)); });
  },
  lsPrzewin(e) {
    const y = Math.floor(e.target.scrollTop / WYS / 3) * 3, h = Math.ceil(e.target.clientHeight / WYS);
    if (y !== this.state.ly || h !== this.state.lh) this.setState({ ly: y, lh: h });
  },
  lsNazwa(w) { const n = this.state.nzw; return n == null ? (w.listy ? 2 : 1) : n; },
  lsFolder(w) { return (w.listy && w.autor) || w.tytul || $t('Bez tytułu'); },
  // Każda grupa kanału to osobne zadanie: filmy trafiają do folderu kanału, a reszta do podfolderów.
  lsDodaj(w, kind, v) {
    const s = this.state, F = this.lsFolder(w);
    this.stSerwis(w.serwis);
    return Promise.all(w.grupy.map((G, g) => {
      const l = w.wpisy.filter((x) => x.g === g && s.lw.has(x.url)), pod = g && G.n ? tx(G.n) : '';
      if (!l.length) return null;
      return wolaj('dodaj_zadanie', {
        przepis: { ...this.plPrzepis(w, kind, v), url: w.url, napisy: s.sub && kind === 0 ? 'pl,pl-PL,en,en-US,en-GB' : null, wpisy: l.map((x) => ({ url: x.url, t: x.t, nr: x.nr })), nazwy: NAZWY[this.lsNazwa(w)], podfolder: s.lfo ? [F, pod] : [] },
        t: pod ? F + ', ' + pod : F, f: v.f, mb: this.lsMb(l, v),
      });
    })).then(() => this.setState({ lw: new Set() }));
  },
  lsMb: (l, v) => l.reduce((a, x) => a + (x.czas || 0), 0) * mbit(v) / 8,

  lsVals(w, v) {
    const s = this.state, L = this.lsWidac(w), moze = L.filter(this.lsMoze), zazn = moze.filter((x) => s.lw.has(x.url)).length, wsz = moze.length > 0 && zazn === moze.length, G = w.grupy[s.lg] || { ile: 0 }, set = (o) => this.setState(o), ruszaj = (o) => { if (this.lsE) this.lsE.scrollTop = 0; set({ ly: 0, ...o }); };
    const mam = moze.some((x) => this.lsMam(x, s.kind)), nm = this.lsNazwa(w), okno = this.lsE ? Math.ceil(this.lsE.clientHeight / WYS) || s.lh : s.lh, od = Math.max(0, Math.min(s.ly, L.length - okno) - ZAPAS), wiecej = !this.state.an.cala && G.ile >= PACZKA;
    const grupy = w.grupy.length > 1 ? w.grupy.map((x, i) => ({ t: tx(x.n) + ' ' + x.ile + (x.ile >= PACZKA && !this.state.an.cala ? '+' : ''), on: i === s.lg, go: () => ruszaj({ lg: i }) })) : [];
    if (w.listy) { if (!grupy.length) grupy.push({ t: $t('Filmy') + ' ' + G.ile, on: true, go: () => {} }); grupy.push({ t: $t('Playlisty'), on: false, go: () => { this.setState({ link: w.listy }); this.plSprawdz(w.listy, true); } }); }
    return {
      lsG: grupy.map((x) => ({ ...x, b: x.on ? 'var(--g2c)' : 'transparent', c: x.on ? 'var(--gff)' : 'var(--ga0)' })), lsGd: grupy.length ? 'flex' : 'none',
      lsq: s.lq, lsqS: (e) => ruszaj({ lq: e.target.value }), lsqK: (e) => e.key === 'Escape' && ruszaj({ lq: '' }),
      lsA: wsz ? 'true' : zazn ? 'mixed' : 'false', lsAb: zazn ? 'var(--ac)' : 'transparent', lsAr: zazn ? 'var(--ac)' : 'var(--g5a)', lsAo: wsz ? 1 : 0, lsAk: zazn && !wsz ? 1 : 0, lsAd: moze.length ? 'flex' : 'none',
      lsAt: () => { const lw = new Set(s.lw); moze.forEach((x) => lw[wsz ? 'delete' : 'add'](x.url)); set({ lw }); },
      lsAn: zazn ? $t`${zazn} z ${moze.length}` : $t('Zaznacz wszystkie'),
      lsNd: mam ? 'flex' : 'none', lsNg: () => { const lw = new Set(s.lw); moze.forEach((x) => lw[this.lsMam(x, s.kind) ? 'delete' : 'add'](x.url)); set({ lw }); },
      lsRef: this.lsRef, lsSc: (e) => this.lsPrzewin(e), lsH: L.length * WYS, lsPu: L.length ? 'none' : 'flex', lsPt: s.lq.trim() ? $t('Żaden film nie pasuje') : $t('Ta lista jest pusta'),
      lsr: L.slice(od, od + okno + ZAPAS * 2 + 3).map((x, i) => {
        const on = s.lw.has(x.url), m = this.lsMam(x, s.kind), moz = this.lsMoze(x);
        return { k: od + i, y: (od + i) * WYS, t: x.t, nr: x.lista ? '' : x.nr, d: x.lista ? $t('Otwórz listę') : x.zywo ? $t('Transmisja') : m ? $t('Już pobrane') : x.czas ? minuty(x.czas) : '', dc: m && moz ? 'var(--tea)' : 'var(--ga0)', on: x.lista ? undefined : on ? 'true' : 'false', ro: x.lista ? 'button' : 'checkbox', dis: x.zywo, b: on ? 'var(--ac)' : 'transparent', r: on ? 'var(--ac)' : 'var(--g5a)', o: on ? 1 : 0, kd: x.lista ? 'none' : 'grid', c: x.zywo ? 'var(--ga0)' : 'var(--gf5)', go: (e) => this.lsKlik(L, od + i, e.shiftKey) };
      }),
      lsWd: wiecej ? 'flex' : 'none', lsWt: s.lwc ? $t('Wczytuję całą listę') : G.razem > G.ile ? $t`Widać ${G.ile} z ${G.razem}` : $t`Widać pierwsze ${G.ile}`, lsWs: s.lwc ? 'sp' : '', lsWk: s.lwc ? 'block' : 'none', lsWb: s.lwc ? 'none' : 'flex', lsWg: () => this.lsReszta(),
      lsNz: this.pick([$t('Tytuł'), $t('Numer'), $t('Data')], nm, (i) => set({ nzw: i })), lsNx: nm * 100,
      lsEx: [$t('Tytuł filmu.mp4'), $t('01. Tytuł filmu.mp4'), $t('2026-05-14 Tytuł filmu.mp4')][nm].replace('mp4', v ? (v.kon || 'mp4') : 'mp4'),
      lsFt: s.lfo ? $t`Folder: ${this.lsFolder(w)}` : $t('Wszystko trafi prosto do folderu zapisu'),
    };
  },

  // Szybkie pobieranie z Pulpitu: adres i format, bez wybierania jakości.
  async plSzybko(url, df) {
    if (await wolaj('przygotuj_skladniki')) { this.plCzeka = { url, df }; this.say($t('Najpierw pobieram składniki. Potem film ruszy sam.')); return true; }
    const w = await wolaj('sprawdz_adres', { url, ciastka: this.state.cia, ile: PACZKA }), kind = { MP4: 0, MP3: 1, JPG: 2 }[df], L = w[RODZAJE[kind]];
    if (w.wpisy) { this.plLista(url, w, kind); return true; }
    if (!L.length) throw [$t('Pod tym adresem nie ma filmu'), $t('Pod tym adresem nie ma dźwięku'), $t('Pod tym adresem nie ma grafiki')][kind];
    await this.plDodaj(w, kind, kind === 1 ? L.find((x) => x.kon === 'mp3' && x.jak === '192K') || L[0] : L[this.plJakosc(w, kind)]);
    return true;
  },

  // Lista filmów wymaga wyboru, więc zamiast pobierać wszystko, otwieramy ją na ekranie Pobieranie.
  plLista(url, w, kind) { this.plN = (this.plN || 0) + 1; this.nav('dl'); this.setState({ link: url }); this.plPokaz(url, w, w[RODZAJE[kind]].length ? kind : 0, {}); },

  folderWybierz(pole) { wolaj('wybierz', { co: 'folder', rozszerzenia: [] }).then((l) => { if (l[0]) { this.setState({ [pole]: l[0].p }); wolaj('dyski').then((dyski) => this.setState({ dyski })); } }); },

  plVals() {
    const s = this.state, a = s.an, w = a && a.st === 'jest' ? a.w : null, L = w ? w[RODZAJE[s.kind]] : [], v = L[Math.min(s.q, L.length - 1)], skl = s.jobs.find((j) => j.rodzaj === 'skl');
    const ls = !!(w && w.wpisy), wyb = ls ? w.wpisy.filter((x) => s.lw.has(x.url)) : [], n = ls ? w.wpisy.filter((x) => !x.lista).length : 0, trwa = wyb.reduce((a, x) => a + (x.czas || 0), 0), tylkoListy = ls && !n;
    const fr = s.frg && w && !ls && s.kind < 2 && !w.trwa, mb = v && v.mb && !fr ? ', ' + rozmiar(v.mb) : '', cta = tylkoListy ? $t('Wybierz listę') : ls ? (wyb.length ? $t`Pobierz ${wyb.length} ${ile(wyb.length, 'film', 'filmy', 'filmów')}` : $t('Zaznacz filmy')) : fr ? $t('Pobierz fragment') : $t`Pobierz${mb}`;
    const kw = ls ? 100 : 120, wask = s.W < 1350, nisko = !wask && s.H < 770, wys = ls ? Math.max(388, Math.min(640, s.H - 400)) : w ? this.plWysokosc(w, wask) : 388;
    const dysk = this.wolne(this.katalog()), mbL = ls && v ? this.lsMb(wyb, v) : v ? v.mb : 0, D = s.dyski.find((x) => (this.katalog() || '').toLowerCase().startsWith(x.m.toLowerCase())) || s.dyski[0], malo = !!D && mbL * 1e6 > D.wolne;
    const zListy = !!w && !ls && /youtube\.com\/watch\?.*[?&]list=|youtu\.be\/[^?]+\?.*list=/.test(a.url);
    return {
      ...(ls ? this.lsVals(w, v) : null), dlLs: ls, dlJd: !!w && !ls, dlHh: wys, dlHz: wask ? 'auto' : wys + 'px', dlWz: wask ? 'auto' : '384px', dlKi: wask ? 'column' : 'row', dlF1: wask ? 'none' : 1, dlKq: wask ? '0 0 auto' : 1, dlKm: wask ? 220 : 150, dlOv: wask || nisko ? 'auto' : 'visible', dlCo: ls && !wyb.length ? .45 : 1, dlCd: ls && !wyb.length,
      dlZl: zListy ? 'flex' : 'none', dlZg: () => this.plSprawdz(a.url, true, { lista: true }),
      frD: w && !ls && s.kind < 2 && !w.trwa, frO: fr ? 1 : 0, frV: fr ? 'visible' : 'hidden', fra: s.fra, frb: s.frb, fraS: (e) => this.setState({ fra: e.target.value }), frbS: (e) => this.setState({ frb: e.target.value }), ...this.tg('frg'), ...this.tg('lfo'),
      link: s.link, typeLink: (e) => this.plLink(e.target.value), linkKey: (e) => { if (e.key === 'Enter' && s.link.trim()) this.plSprawdz(s.link.trim()); if (e.key === 'Escape') this.plLink(''); }, useLink: () => this.plWklej(), linkB: s.link.trim() ? $t('Sprawdź') : $t('Wklej'),
      fcl: 'p f' + (s.err ? ' s' + s.err % 2 : ''), fbr: s.bad ? 'var(--red)' : 'var(--g4a)',
      dlPusto: !a, dlCzeka: !!a && a.st === 'czeka', dlSkl: !!a && a.st === 'skl', dlBlad: !!a && a.st === 'blad', dlJest: !!w,
      dlE: a && a.blad, dlRe: () => (a.url ? this.plSprawdz(a.url, true, a.o) : this.plWklej()), dlEs: a && a.blad && /zalogow|logowani|ciastk/i.test(a.pl || a.blad) ? 'flex' : 'none', dlSet: () => { this.setState({ se: 2 }); this.nav('set'); },
      dlSo: skl ? $t`Brakujące składniki, razem około ${rozmiar(skl.mb)}. To dzieje się tylko raz, potem film pojawi się sam.` : $t('To dzieje się tylko raz, potem film pojawi się sam.'),
      dlB: brak(skl ? skl.p : 0), dlPt: skl ? tx(skl.info) || $t`${Math.floor(skl.p)}% z około ${rozmiar(skl.mb)}` : $t('Zaczynam'),
      dlT: w && (w.tytul || $t('Bez tytułu')), dlO: w && [w.serwis, ls ? (wyb.length && trwa ? $t`${filmow(wyb.length)}, razem ${czas(trwa)}` : n ? filmow(n) : '') : w.czas ? minuty(w.czas) : '', w.autor !== w.tytul && w.autor].filter(Boolean).join(', '), dlM: w && w.miniatura, dlMj: !!(w && w.miniatura), dlMn: !!(w && !w.miniatura),
      kinds: [$t('Wideo'), $t('Dźwięk'), $t('Grafika')].map((t, i) => { const jest = !!w && w[RODZAJE[i]].length > 0; return { t, on: i === s.kind, dis: !jest, o: jest ? 1 : 0.35, c: i === s.kind ? 'var(--gff)' : 'var(--ga0)', pick: () => jest && this.setState({ kind: i, q: this.plJakosc(w, i) }, () => this.jkWidac()) }; }), kindsX: s.kind * kw, kw,
      quals: L.map((x, i) => ({ t: tx(x.t) + (x.opis || ''), d: (ls ? this.lsMb(wyb, x) : x.mb) ? $t`ok. ${rozmiar(ls ? this.lsMb(wyb, x) : x.mb)}` : '', on: i === s.q, pick: () => this.setState({ q: i }) })), qY: Math.min(s.q, Math.max(0, L.length - 1)) * JAK, jkRef: this.jkRef,
      cta, gf: this.gp('f', cta), full: () => v && (!ls || wyb.length) && this.press('f', async () => (ls ? this.lsDodaj(w, s.kind, v) : this.plDodaj(w, s.kind, v, fr ? this.plFragment(w) : null))),
      dlF: folder(this.katalog()), dlFp: this.katalog(), dlFz: () => this.folderWybierz('folder'), dlW: malo ? $t`${dysk}, to za mało` : dysk, dlWc: malo ? 'var(--red)' : 'var(--ga0)',
      ...this.tg('sub'), ...this.tg('thu'), ...this.tg('ntf'), subO: w && !w.wpisy && !w.napisy ? 0.45 : 1, subT2: w && !w.wpisy && !w.napisy ? $t('Dołącz napisy, ten film ich nie ma') : $t('Dołącz napisy'),
    };
  },
};
