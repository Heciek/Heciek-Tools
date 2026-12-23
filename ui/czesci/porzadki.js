// Porządki na dysku. Program tylko pokazuje, co zajmuje miejsce. O usunięciu decyduje człowiek i nawet wtedy pliki idą do Kosza.
import { wolaj, sluchaj, blad } from '../most.js';
import { ile, plikow, kiedy, pl } from './liczby.js';
import { $t, tx } from './jezyk.js';

const DNI = [30, 90, 180];
// Rozmiar w bajtach, liczony jak w Eksploratorze.
const waga = (b) => { const g = b / 1073741824, m = b / 1048576; return g >= 1 ? pl(g.toFixed(g < 10 ? 2 : 1)) + ' GB' : m >= 1 ? pl(m.toFixed(m < 10 ? 1 : 0)) + ' MB' : Math.max(b ? 1 : 0, Math.round(b / 1024)) + ' KB'; };
const katalog = (p) => p.replace(/[\\/][^\\/]*$/, '') || p;

export const porzadki = {
  poDef() { return { pot: 0, pod: 1, pom: null, pow: null, pox: null, poz: {}, poq: false, pob: '' }; },
  poInit() { sluchaj('porzadki', (x) => this.state.pow && this.setState((s) => (s.pow ? { pow: { ...s.pow, ...x } } : null))); },
  poWejscie() { wolaj('moje_foldery').then((pom) => this.setState({ pom })).catch(() => {}); },
  async poSzukaj(co, folder) {
    if (this.state.pow) return;
    const nr = (this.poN = (this.poN || 0) + 1);
    this.setState({ pow: { co, n: 0, b: 0, k: folder || '' }, pox: null, poz: {}, poq: false, pob: '' });
    try {
      const w = co === 'stare' ? await wolaj('stare_pobrania', { dni: DNI[this.state.pod] }) : await wolaj('porzadki', { co, folder });
      if (nr === this.poN) this.setState({ pox: { co, folder, ...w } });
    } catch (e) { if (nr === this.poN && e !== 'przerwane') this.setState({ pob: blad(e) }); }
    if (nr === this.poN) this.setState({ pow: null });
  },
  poStop() { this.poN = (this.poN || 0) + 1; this.setState({ pow: null }); wolaj('porzadki_przerwij'); },
  poFolder(nr) { wolaj('porzadki_folder', { nr }).then((w) => this.setState((s) => ({ pox: { ...s.pox, ...w }, poz: {}, poq: false }))).catch((e) => this.sayZle(blad(e))); },
  poZaznacz(x) { this.setState((s) => { const poz = { ...s.poz }; if (poz[x.p]) delete poz[x.p]; else poz[x.p] = x.b || 1; return { poz, poq: false }; }); },
  // W każdej grupie zostaje najstarszy plik, czyli najpewniej oryginał.
  poKopie() { const poz = {}; for (const g of this.state.pox.grupy) for (const x of g.l.slice(1)) poz[x.p] = x.b; this.setState({ poz, poq: false }); },
  async poUsun() {
    const s = this.state, pliki = Object.keys(s.poz);
    if (this.poU || !pliki.length || !s.poq) return;
    this.poU = true;
    try {
      const w = await wolaj('porzadki_kosz', { pliki, zostaw: s.pox.co === 'duplikaty' ? s.pox.grupy.map((g) => g.l.map((x) => x.p)) : [] }), nie = new Set(w.usuniete), bez = (l) => l.filter((x) => !nie.has(x.p));
      this.setState((q) => {
        const x = { ...q.pox };
        if (x.pliki) { x.pliki = bez(x.pliki); if (x.co === 'stare') { x.ile -= nie.size; x.razem -= w.b; } }
        if (x.grupy) { x.grupy = x.grupy.map((g) => ({ ...g, l: bez(g.l) })).filter((g) => g.l.length > 1); x.odzysk = Math.max(0, x.odzysk - w.b); x.ile = x.grupy.length; }
        return { pox: x, poz: {}, poq: false };
      });
      const n = w.usuniete.length;
      this.say(w.zle.length ? $t`Do Kosza: ${plikow(n)}. Pominięto ${w.zle.length}, bo są używane, zmieniły się albo nie mieszczą się w Koszu.` : $t`Przeniesiono do Kosza ${plikow(n)}, ${waga(w.b)}. Miejsce zwolni się po opróżnieniu Kosza.`);
      // Rozmiary folderów też się zmieniły.
      if (n && s.pox.co === 'miejsce') this.poSzukaj('miejsce', s.pox.folder);
      wolaj('dyski').then((dyski) => this.setState({ dyski }));
    } catch (e) { this.sayZle(blad(e)); this.setState({ poq: false }); }
    this.poU = false;
  },
  poVals() {
    const s = this.state, set = (o) => this.setState(o), t = s.pot, w = s.pow, x = s.pox && s.pox.co === ['miejsce', 'duplikaty', 'stare'][t] ? s.pox : null, Z = Object.keys(s.poz), zb = Object.values(s.poz).reduce((a, b) => a + b, 0);
    // `o` to opis pod nazwą, `z` widoczność znaku zaznaczenia. Plików systemu nie da się zaznaczyć.
    const W = (q, data) => { const on = !!s.poz[q.p]; return { p: q.p, n: q.n, o: [data ? kiedy(q.zm) : '', q.k ? $t('folder') : '', q.ch ? $t('plik systemu albo programu') : '', katalog(q.p)].filter(Boolean).join(', '), b: waga(q.b), on: on ? 'true' : 'false', z: on ? 1 : 0, v: q.ch ? 'hidden' : 'visible', bc: on ? 'var(--ac)' : 'var(--g5a)', bg: on ? 'var(--ac)' : 'transparent', zaz: () => this.poZaznacz(q), fol: () => this.pokaz(q.p, true) }; };
    const maks = x && x.foldery && x.foldery[0] ? x.foldery[0].b : 1, M = [...(s.dyski || []).map((d) => ({ n: $t`Dysk ${d.m}`, p: /^[a-z]:$/i.test(d.m) ? d.m + '\\' : d.m, d: 1 })), ...(s.pom || []).map((x) => ({ ...x, n: tx(x.n) }))];
    return { PO: {
      t: this.pick([$t('Co zajmuje miejsce'), $t('Duplikaty'), $t('Stare pobrania')], t, (i) => { if (i === t) return; if (w) this.poStop(); set({ pot: i, poz: {}, poq: false, pob: '' }); }), tx: t * 148,
      start: !w && !x, trwa: !!w, wj: !w && !!x, x: () => set({ pox: null, poz: {}, poq: false }), bl: s.pob,
      st: [$t('Zobacz, co zajmuje najwięcej miejsca'), $t('Znajdź te same pliki zapisane kilka razy'), $t('Znajdź pobrane pliki, o których już nie pamiętasz')][t],
      so: [$t('Wybierz dysk albo folder. Cały dysk sprawdza się zwykle od kilkunastu sekund do kilku minut.'), $t('Porównuję zawartość, a nie nazwy. Pomijam Windows, programy, gry i pliki mniejsze niż 1 MB.'), $t('Sprawdzam folder Pobrane i folder zapisu z Ustawień. Liczy się dzień, w którym plik pojawił się na dysku.')][t],
      miej: t < 2, m: M.filter((m) => t === 0 || !m.d || M.length < 3).map((m) => ({ n: m.n, go: () => this.poSzukaj(t ? 'duplikaty' : 'miejsce', m.p) })), inny: () => wolaj('wybierz', { co: 'folder', rozszerzenia: [] }).then((l) => l[0] && this.poSzukaj(t ? 'duplikaty' : 'miejsce', l[0].p)),
      dni: t === 2, d: this.pick(DNI.map((d) => $t`Ponad ${d} dni`), s.pod, (pod) => this.setState({ pod }, () => x && this.poSzukaj('stare'))), dx: s.pod * 128, stare: () => this.poSzukaj('stare'),
      pb: w ? (w.proc != null ? Math.floor(w.proc) + '%' : waga(w.b)) : '', pn: w ? (w.proc != null ? $t('Porównuję pliki o tym samym rozmiarze') : w.co === 'stare' ? $t('Sprawdzam Pobrane') : $t`Sprawdzono ${plikow(w.n)}`) : '', pk: w && w.proc == null ? w.k : '', stop: () => this.poStop(),
      w0: !w && !!x && t === 0, w1: !w && !!x && t === 1, w2: !w && !!x && t === 2,
      dr: x && x.droga ? x.droga.map((q, i) => ({ n: q.n || x.korzen, d: i < x.droga.length - 1, c: i < x.droga.length - 1 ? 'var(--ga0)' : 'var(--gf5)', go: () => i < x.droga.length - 1 && this.poFolder(q.i) })) : [], raz: x && t === 0 ? waga(x.b) + ', ' + plikow(x.plikow).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + (x.bezDostepu ? $t`. Foldery bez dostępu: ${x.bezDostepu}` : '') : '',
      f: x && x.foldery ? x.foldery.map((q) => ({ i: q.i, n: q.n, b: waga(q.b), w: Math.max(.5, q.b / maks * 100), go: () => this.poFolder(q.i) })) : [], f0: !!x && t === 0 && !x.foldery.length, p: x && t === 0 ? x.pliki.map((q) => W(q)) : [], p0: !!x && t === 0 && !x.pliki.length,
      du: x && t === 1 ? (x.ile ? $t`${x.ile} ${ile(x.ile, 'grupa takich samych plików', 'grupy takich samych plików', 'grup takich samych plików')}, do odzyskania ${waga(x.odzysk)}` : $t('Nie ma tu powtórzonych plików większych niż 1 MB')) : '', duj: !!x && t === 1 && !!x.grupy.length, kop: () => this.poKopie(),
      g: x && t === 1 ? x.grupy.map((g) => ({ i: g.l[0].p, t: $t`${g.l.length} ${ile(g.l.length, 'taki sam plik', 'takie same pliki', 'takich samych plików')} po ${waga(g.b)}`, l: g.l.map((q) => W(q, 1)) })) : [],
      su: x && t === 2 ? (x.ile ? $t`${plikow(x.ile)} sprzed ponad ${DNI[s.pod]} dni, razem ${waga(x.razem)}` : $t`Nie ma tu plików starszych niż ${DNI[s.pod]} dni`) : '', s: x && t === 2 ? x.pliki.map((q) => W(q, 1)) : [],
      zj: !!Z.length && !w, pyt0: !s.poq, pyt1: s.poq, zt: s.poq ? $t`Przenieść do Kosza ${plikow(Z.length)}, ${waga(zb)}?` : $t`Zaznaczono ${plikow(Z.length)}, ${waga(zb)}`, tt: $t('Tak, do Kosza'), odz: () => set({ poz: {}, poq: false }), pyt: () => set({ poq: true }), nie: () => set({ poq: false }), tak: () => this.poUsun(),
    } };
  },
};
