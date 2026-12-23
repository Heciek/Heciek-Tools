// Zasoby komputera: pomiary z programu, wykresy w Menedżerze zadań i widgety Wydajność, Sieć i Dyski.
import { wolaj } from '../most.js';
import { f1, pl, pojemnosc, ile, brak } from './liczby.js';
import { $t, tx } from './jezyk.js';

const KROK = [1, 5, 60]; // co ile sekund przybywa punkt na wykresie minuty, pięciu minut i godziny
const SERIA = [0, 2, 1, 3, 4]; // procesor, grafika, pamięć, dysk, sieć: kolejność na ekranie a kolejność w pomiarach
const CO = ['cpu', 'gpu', 'ram', 'dysk', 'siec'];
const KOL = ['var(--blu)', 'var(--tea)', 'var(--vio)', 'var(--org)', 'var(--sky)'];
const DYSK = ['var(--blu)', 'var(--vio)', 'var(--tea)', 'var(--org)'];

export const zasoby = {
  reDef(start) {
    this.wczytajHistorie(start.historia);
    this.rcRef = (e) => { this.rc = e; };
    this.nvRef = (e) => { this.nv = e; };
    this.lvRef = (e) => { this.lvc = e; };
    this.gukRef = (e) => { this.guk = e; };
    return { range: 0, rsel: 0, rck: 0, pr: start.historia.p, proc: [], naj: null };
  },

  /* ---------- pomiary ---------- */
  // Program mierzy także wtedy, gdy okno śpi. Po przebudzeniu bierzemy od niego całą historię razem z sumami,
  // z których powstaną następne punkty wykresów.
  wczytajHistorie(x) {
    const t = performance.now();
    this.hist = x.d;
    this.suma = x.s;
    this.mija = x.o;
    this.at = x.o.map((s) => t - s * 1000);
    this.nr = (this.nr || KROK).map((n) => n + 1); // numer danych każdego zakresu, żeby wykres wiedział, że ma co rysować
  },
  // Dopisuje pomiar obejmujący podaną liczbę sekund, tak samo jak robi to program.
  dopisz(v, sek) {
    const t = performance.now();
    KROK.forEach((krok, z) => {
      let zost = Math.min(sek, krok * 62);
      while (zost > .001) {
        const ile = Math.min(zost, krok - this.mija[z]);
        v.forEach((w, i) => { this.suma[z][i] += w * ile; });
        this.mija[z] += ile;
        zost -= ile;
        if (this.mija[z] + .001 < krok) break;
        this.hist[z].forEach((s, i) => { s.push(this.suma[z][i] / this.mija[z]); if (s.length > 62) s.shift(); this.suma[z][i] = 0; });
        this.mija[z] = 0;
        this.at[z] = t - zost * 1000;
        this.nr[z]++;
      }
    });
  },
  probka(x) {
    this.dopisz([x.cpu, x.ram, x.gpu ? x.gpu.proc : 0, x.dysk, x.pob, x.wys], x.sek);
    // Ekrany bez pomiarów nie muszą się odświeżać co sekundę.
    // Lista programów rysuje się razem ze swoim odczytem.
    if (['home', 'int'].includes(this.state.scr) || (this.state.scr === 'res' && this.state.rtb === 1)) this.setState({ pr: x });
    else this.state.pr = x;
  },
  // Mówi programowi, jak dokładnie ma mierzyć: 2 wszystko, 1 liczby i wykres sieci, 0 tyle co do historii.
  pomiary() {
    const s = this.state, w = (k) => this.wJest(k);
    return s.scr === 'res' ? [1, 2, 0, +!s.bmS][s.rtb] : s.scr === 'int' || (s.scr === 'home' && (w('perf') || w('net') || (w('dsk') && s.dyski.length === 1))) ? 1 : 0;
  },
  pomiar() {
    const n = this.pomiary(), przed = this.pom;
    if (n === przed) return;
    this.pom = n;
    wolaj('pomiar', { ekran: n }).then((x) => { if (przed === 0 && x) { this.wczytajHistorie(x); this.setState({ pr: x.p }); } });
  },
  // Lista programów, które najbardziej obciążają komputer.
  reTik(odrazu) {
    const s = this.state, t = Date.now();
    if (s.scr === 'res' && !s.rtb) return this.mgTik(odrazu);
    if (s.scr === 'res' && s.rtb === 2) return odrazu && this.asCzytaj();
    if (s.scr === 'res' && s.rtb === 3) return;
    if (s.wel || this.reT || (!odrazu && t - (this.reO || 0) < (s.scr === 'res' ? 2000 : 4000) * (this.tryb < 2 ? 3 : 1) - 100)) return;
    if (s.scr === 'home' && !this.wJest('perf')) return;
    this.reT = true; this.reO = t;
    const co = s.scr === 'res' ? CO[s.rsel] : 'naj';
    wolaj('procesy', { co }).then((l) => { if (co === 'naj') this.setState({ naj: l }); else if (co === CO[this.state.rsel]) this.setState({ proc: l }); }).finally(() => { this.reT = false; });
  },

  dyskNazwa(d) { return d.m === '/' ? $t('Dysk systemowy') : (d.n || (d.m === 'C:' ? $t('System') : d.zew ? $t('Dysk wymienny') : $t('Dysk'))) + ' (' + d.m + ')'; },
  dyskiVals() {
    const L = this.state.dyski, p = this.state.pr, w = L.map((d, i) => { const z = d.raz - d.wolne, pc = Math.round(z / d.raz * 100); return { n: this.dyskNazwa(d), p: pc + '%', w: pc, o: $t`${pojemnosc(z)} z ${pojemnosc(d.raz)} zajęte`, c: pc >= 90 ? 'var(--org)' : DYSK[i % 4], wo: pojemnosc(d.wolne) }; });
    return { d1: L.length === 1, d2: L.length !== 1, dsl: w.slice(0, 3), ds0: w[0] || {}, rd: this.digs('rd', f1(p.odczyt)), wr: this.digs('wr', f1(p.zapis)), toDsk: () => { this.setState({ rsel: 3, rtb: 1 }); this.nav('res'); } };
  },

  watki() { return (this.state.pr.rdzenie || []).map((v) => ({ h: brak(Math.max(4, Math.round(v))), c: v > 85 ? 'var(--org)' : 'var(--blu)' })); },
  // Słupki wątków na wykresach: obciążenie albo taktowanie.
  watkiVals() {
    const s = this.state, p = s.pr, T = p.takty || [], jest = T.length > 0, takt = jest && s.rck === 1;
    // Pełny słupek to najwyższe taktowanie, jakie dotąd widzieliśmy.
    if (jest) this.taktMax = Math.max(this.taktMax || 0, this.sprzet.baza_ghz || 0, ...T);
    const g = (v) => pl(v.toFixed(1)), a = Math.min(...T), b = Math.max(...T);
    const thr = takt ? T.map((v, i) => ({ h: brak(Math.max(4, Math.round(v / this.taktMax * 100))), c: 'var(--tea)', t: $t`Wątek ${i + 1}: ${pl(v.toFixed(2))} GHz` })) : this.watki().map((x, i) => ({ ...x, t: $t`Wątek ${i + 1}: ${p.rdzenie[i]}%` }));
    return { thr, thra: takt ? $t('Taktowanie wątków procesora') : $t('Obciążenie wątków procesora'), rkt: takt ? (g(a) === g(b) ? g(a) : $t`od ${g(a)} do ${g(b)}`) + ' GHz' : $t('jeden słupek to jeden wątek'), rkd: jest ? 'flex' : 'none', rkl: this.pick([$t('Obciążenie'), $t('Taktowanie')], s.rck, (i) => this.setState({ rck: i })), rkX: s.rck * 92 };
  },
  // Od jak dawna działa komputer.
  dziala(c = 0) { const dni = Math.floor(c / 86400); return $t`${(dni ? dni + ' ' + ile(dni, 'dzień', 'dni', 'dni') + ' ' : '') + Math.floor(c / 3600) % 24} godz.${dni ? '' : $t` ${Math.floor(c / 60) % 60} min`}`; },
  stanKomputera() { const s = this.state, k = s.jobs.some((j) => j.stan === 'trwa' && (j.rodzaj === 'con' || j.rodzaj === 'edi')); return k ? $t('trwa konwersja, większe obciążenie') : s.pr.cpu > 85 ? $t('procesor pracuje na pełnych obrotach') : s.pr.cpu > 55 ? $t('większe obciążenie') : $t('komputer pracuje spokojnie'); },

  // Widgety Pulpitu.
  perfVals() {
    const s = this.state, p = s.pr, S = this.sprzet, g = p.gpu || {}, jest = !!p.gpu, vr = S.gpu ? S.gpu.vram : 0, ramp = p.ram, naj = s.naj, dzis = (x) => (x ? x[0] : $t('Mierzę'));
    return {
      load: this.stanKomputera(),
      cpu: this.digs('cpu', Math.round(p.cpu)), ram: this.digs('ram', Math.round(ramp)), gpu: this.digs('gpu', jest ? Math.round(g.proc) + '%' : '–'),
      thr: this.watki(), thra: $t`Obciążenie wątków procesora, liczba wątków: ${S.watki}`, ghz: pl((p.ghz || 0).toFixed(1)), topc: naj && naj.cpu ? tx(naj.cpu[0]) + ', ' + Math.round(naj.cpu[1]) + '%' : dzis(),
      gt: this.digs('gt', g.temp != null ? Math.round(g.temp) + '°C' : ''), gukRef: this.gukRef, gc1: g.proc > 85 ? 'var(--org)' : 'var(--tea)',
      vram: !jest ? $t('brak karty') : vr >= 0.4 && g.vram != null ? $t`${f1(g.vram)} z ${Math.round(vr)} GB` : $t('wspólna z RAM'), gwl: g.wat != null || g.moc != null ? $t('Pobór mocy') : $t('Model'), watt: g.wat != null ? Math.round(g.wat) + ' W' : g.moc != null ? $t`${Math.round(g.moc)}% limitu` : S.gpu ? S.gpu.n.replace(/\((R|TM)\)/gi, '') : '–',
      used: $t`${f1(p.ram_gb)} z ${Math.round(S.ram_gb)} GB`, topr: naj && naj.ram ? tx(naj.ram[0]) + ', ' + this.reIle(2, naj.ram[1]) : dzis(),
      cells: Array.from({ length: 16 }, (_, i) => ({ w: brak((ramp * 0.16 - i) * 100), c: ramp > 85 ? 'var(--org)' : 'var(--vio)' })), cela: $t`Zajęta pamięć, jedno pole to ${f1(S.ram_gb / 16)} GB`,
      nd: this.digs('nd', f1(p.pob)), nu: this.digs('nu', f1(p.wys)), nvRef: this.nvRef, toNet: () => { this.setState({ rsel: 4, rtb: 1 }); this.nav('res'); }, ...this.dyskiVals(),
    };
  },
  /* ---------- wykresy ---------- */
  // Wołane po każdej zmianie na ekranie. Gdy na wykresie nic się nie zmieniło, nie kosztuje nic.
  wykresy() {
    const s = this.state;
    if (s.scr === 'home') { this.siecWykres(this.nv); this.luk(this.guk, 201 * (1 - (s.pr.gpu ? s.pr.gpu.proc : 0) / 100)); }
    if (s.scr === 'int') this.siecWykres(this.lvc);
    if (s.scr === 'res' && this.rc) {
      const S = this.resSet(), z = s.range;
      this.plot(this.rc, { set: S.d, cols: S.c, maks: S.m, etyk: S.e, wersja: z + '/' + s.rsel + '/' + this.nr[z], okres: KROK[z] * 1000, od: this.at[z], stare: this.rmo });
      this.rmo = null;
    }
  },
  siecWykres(e) {
    const d = [this.hist[0][4], this.hist[0][5]], m = this.skala(d);
    this.plot(e, { set: d, cols: ['var(--blu)', 'var(--org)'], maks: m, etyk: ['0', pl(m / 2), pl(m)], wersja: this.nr[0], okres: 1000, od: this.at[0] });
  },
  // Łuk karty graficznej: sześć kroków w tych samych chwilach, w których ruszają się słupki.
  luk(e, cel) {
    if (!e || e.cel === cel) return;
    const od = e.cel, ruch = od != null && this.tryb === 2 && !this.spokoj() ? [.36, .64, .82, .93, .98, 1] : [1];
    e.cel = cel;
    clearTimeout(e.zegar);
    const krok = (i) => {
      const ile = od + (cel - od) * ruch[i];
      e.style.strokeDashoffset = (ruch.length > 1 ? ile : cel).toFixed(1);
      if (i + 1 < ruch.length) e.zegar = setTimeout(() => krok(i + 1), 66);
    };
    krok(0);
  },

  // Wykresy podzespołów.
  resSet() {
    const s = this.state, H = this.hist[s.range], i = s.rsel;
    if (i === 4) { const d = [H[4], H[5]], m = this.skala(d); return { d, c: ['var(--sky)', 'var(--org)'], m, e: ['0', pl(m / 2), pl(m)] }; }
    return { d: [H[SERIA[i]]], c: [KOL[i]], m: 100, e: ['0%', '50%', '100%'] };
  },
  // Zmiana podzespołu albo zakresu: stara linia płynnie przechodzi w nową.
  resMorf(o) { const S = this.resSet(); this.rmo = this.spokoj() || this.tryb < 2 ? null : S.d.map((x) => x.map((v) => v / S.m)); this.setState(o); },
  resPick(i) { if (i !== this.state.rsel) { this.resMorf({ rsel: i, proc: [] }); this.later(() => this.reTik(true), 0); } },
  reIle(i, v) { return i < 2 ? (v < 10 && v >= 0.05 ? f1(v) : Math.round(v)) + '%' : i === 2 ? (v < 1000 ? Math.round(v) + ' MB' : f1(v / 1024) + ' GB') : i === 3 ? f1(v) + ' MB/s' : v + ' ' + ile(v, 'połączenie', 'połączenia', 'połączeń'); },
  // Ekran ma pięć widoków: programy, wykresy, autostart, benchmark i porządki. Liczymy tylko ten, który widać.
  menVals() {
    const s = this.state, load = this.stanKomputera();
    return { rtp: !s.rtb, rtw: s.rtb === 1, rta: s.rtb === 2, rtq: s.rtb === 3, rtnn: s.rtn % 2, rtbX: s.rtb * 104, rtbl: this.pick([$t('Programy'), $t('Wykresy'), $t('Autostart'), $t('Benchmark'), $t('Porządki')], s.rtb, (i) => this.rtUstaw(i)), rload: s.rtb === 4 ? $t('Do Kosza trafia tylko to, co potwierdzisz') : s.rtb > 1 ? '' : load[0].toUpperCase() + load.slice(1), ...[this.mgVals, this.resVals, this.asVals, this.bmVals, () => ({})][s.rtb].call(this) };
  },
  resVals() {
    const s = this.state, p = s.pr, S = this.sprzet, g = p.gpu, i = s.rsel, D = s.dyski, f = (v) => Math.round(v || 0);
    const T = [[f(p.cpu), '%', p.cpu], g ? [f(g.proc), '%', g.proc] : ['–', '', 0], [f(p.ram), '%', p.ram], [f(p.dysk), '%', p.dysk], [f1(p.pob), 'MB/s', p.pob / this.skala([this.hist[0][4], this.hist[0][5]]) * 100]], rt = {};
    T.forEach((x, k) => { rt['rt' + k] = { v: this.digs('rt' + k, x[0]), u: x[1], b: brak(Math.max(2, Math.round(x[2]))), c: k < 4 && x[2] > 85 ? 'var(--org)' : KOL[k], on: k === i, go: () => this.resPick(k) }; });
    const H = this.hist[s.range][SERIA[i]], sr = H.length ? f(H.reduce((a, b) => a + b, 0) / H.length) + '%' : '–', mx = H.length ? f(Math.max(...H)) + '%' : '–';
    const najw = (i) => f1(Math.max(0, ...this.hist[s.range][i])) + ' MB/s', mhz = (v) => (v ? Math.round(v) + ' MHz' : bez), st = (v) => (v != null ? f(v) + '°C' : bez), gn = S.gniazda || [0, 0];
    const ram = S.ram_gb || 1, naj = Math.max(1, ...s.proc.map((x) => x[1])), dane = (b) => (b < 1e9 ? Math.round(b / 1e6) + ' MB' : f1(b / 1e9) + ' GB'), bez = $t('brak odczytu'), czysta = (n) => (n || '').replace(/\((R|TM|C)\)/gi, '').replace(/ (CPU|Processor)\b.*| \d+-Core.*| @.*/gi, '').replace(/\s+/g, ' ').trim();
    const pasek = (k, v, w, kol) => ({ k, v, s: [{ w, c: kol }] });
    const det = [
      { n: $t('Procesor'), s: czysta(S.cpu) + ', ' + S.rdzenie + ' ' + ile(S.rdzenie, 'rdzeń', 'rdzenie', 'rdzeni') + ', ' + S.watki + ' ' + ile(S.watki, 'wątek', 'wątki', 'wątków') + (S.baza_ghz ? $t`, bazowo ${pl(S.baza_ghz.toFixed(1))} GHz` : ''), st: [[$t('Taktowanie'), pl((p.ghz || 0).toFixed(2)) + ' GHz'], [$t('Średnio'), sr], [$t('Najwyżej'), mx], [$t('Temperatura płyty'), st(p.temp)], [$t('Procesy i wątki'), $t`${p.procesy} i ${p.nitki}`], [$t('Działa od'), this.dziala(p.czas)]], b: [], lg: [] },
      g ? { n: $t('Karta graficzna'), s: czysta(S.gpu.n), st: [[$t('Taktowanie rdzenia'), mhz(g.rdzen)], [$t('Taktowanie pamięci'), mhz(g.pamiec)], [$t('Najwyżej'), mx], [$t('Temperatura'), st(g.temp)], [$t('Pobór mocy'), g.wat != null ? f(g.wat) + ' W' : g.moc != null ? $t`${f(g.moc)}% limitu` : bez], [$t('Wentylatory'), g.went != null ? f(g.went) + '%' : g.obroty != null ? $t`${f(g.obroty)} obr./min` : bez]], b: S.gpu.vram >= 0.4 && g.vram != null ? [pasek($t('Pamięć karty'), $t`${f1(g.vram)} z ${Math.round(S.gpu.vram)} GB`, g.vram / S.gpu.vram * 100, KOL[1])] : [], lg: [] } : { n: $t('Karta graficzna'), s: $t('Windows nie podaje danych tej karty'), st: [], b: [], lg: [] },
      { n: $t('Pamięć RAM'), s: Math.round(ram) + ' GB', st: [[$t('Zajęte'), f1(p.ram_gb) + ' GB'], [$t('Dostępne'), f1(ram - p.ram_gb) + ' GB'], [$t('Podręczna'), f1(p.podr_gb) + ' GB'], [$t('Szybkość'), S.ram_mt ? S.ram_mt + ' MT/s' : bez], [$t('Obiecana programom'), p.obiec_max ? $t`${f1(p.obiec_gb)} z ${Math.round(p.obiec_max)} GB` : bez], [$t('Zajęte gniazda'), gn[1] ? $t`${gn[0]} z ${gn[1]}` : bez]], b: [{ k: $t('Podział pamięci'), v: $t`${f1(p.ram_gb)} z ${Math.round(ram)} GB zajęte`, s: [{ w: p.ram_gb / ram * 100, c: 'var(--vio)' }, { w: Math.min(100 - p.ram, p.podr_gb / ram * 100), c: 'color-mix(in oklab, var(--vio) 40%, var(--g26))' }] }], lg: [{ c: 'var(--vio)', t: $t('Programy i system') }, { c: 'color-mix(in oklab, var(--vio) 40%, var(--g26))', t: $t('Podręczna, zwalniana w razie potrzeby') }] },
      { n: D.length === 1 ? $t('Dysk') : $t('Dyski'), s: D.length + ' ' + ile(D.length, 'dysk', 'dyski', 'dysków'), st: [[$t('Średnia aktywność'), sr], [$t('Najwyżej'), mx], [$t('Temperatura'), st(p.dysk_temp)], [$t('Odczyt'), f1(p.odczyt) + ' MB/s'], [$t('Zapis'), f1(p.zapis) + ' MB/s'], [$t('Wolne miejsce'), pojemnosc(D.reduce((a, d) => a + d.wolne, 0))]], b: D.map((d) => pasek(this.dyskNazwa(d), $t`${pojemnosc(d.raz - d.wolne)} z ${pojemnosc(d.raz)} zajęte`, (d.raz - d.wolne) / d.raz * 100, KOL[3])), lg: [] },
      { n: $t('Sieć'), s: $t('Wykres w MB/s'), st: [[$t('Pobieranie'), f1(p.pob) + ' MB/s'], [$t('Wysyłanie'), f1(p.wys) + ' MB/s'], [$t('Najszybciej pobierano'), najw(4)], [$t('Najszybciej wysyłano'), najw(5)], [$t('Pobrano dzisiaj'), dane(p.dzis_pob || 0)], [$t('Wysłano dzisiaj'), dane(p.dzis_wys || 0)]], b: [{ k: $t('Udział pobierania i wysyłania dzisiaj'), v: dane((p.dzis_pob || 0) + (p.dzis_wys || 0)), s: [{ w: (p.dzis_pob || 0) / Math.max(1, (p.dzis_pob || 0) + (p.dzis_wys || 0)) * 100, c: 'var(--sky)' }, { w: (p.dzis_wys || 0) / Math.max(1, (p.dzis_pob || 0) + (p.dzis_wys || 0)) * 100, c: 'var(--org)' }] }], lg: [{ c: 'var(--sky)', t: $t('Pobieranie') }, { c: 'var(--org)', t: $t('Wysyłanie') }] }][i];
    return {
      ...rt, rx: i * 100, rname: det.n, rsub: det.s, rst: det.st.map(([k, v]) => ({ k, v })), rbs: det.b, rbg: det.b.length > 2 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)', rlg: i === 4 ? det.lg : [], rl2: i === 4 ? [] : det.lg, rl2d: i === 2 ? 'flex' : 'none', dkn: D.length === 1 ? $t('Dysk') : $t('Dyski'), rcp: i ? 0 : 1, rbo: i ? 1 : 0, rbp: i ? 'auto' : 'none', rcpH: i ? 'true' : 'false', ...this.watkiVals(),
      rps: s.proc.map((x, k) => ({ n: tx(x[0]), l: (x[0][0] || '?').toUpperCase(), lc: x[0] === 'Heciek Tools' ? 'var(--blu2)' : 'var(--gd0)', v: this.reIle(i, x[1]), vc: x[1] < 0.05 ? 'var(--ga0)' : 'var(--gf5)', b: brak(Math.round(x[1] / naj * 100)), c: KOL[i], y: k * 72, o: 1, h: 'false' })),
      rpn: [$t('Procesor'), $t('Karta graficzna'), $t('Pamięć RAM'), $t('Odczyt i zapis'), $t('Aktywne połączenia')][i], rcal: $t`${det.n}, historia obciążenia`, rago: [$t('minutę temu'), $t('5 minut temu'), $t('godzinę temu')][s.range], rcRef: this.rcRef,
      ranges: this.pick([$t`${1} min`, $t`${5} min`, $t('1 godz.')], s.range, (k) => { if (k !== s.range) this.resMorf({ range: k }); }), rangesX: s.range * 64,
    };
  },
};
