// Menedżer zadań: lista programów, szczegóły zaznaczonego i kończenie pracy. Wykresy podzespołów są w zasoby.js.
import { wolaj } from '../most.js';
import { f1, pl, ile, folder, kiedy } from './liczby.js';
import { $t, tx, lokalny, jezyk } from './jezyk.js';

const WYS = 48; // wysokość wiersza
const ZAPAS = 6; // tyle wierszy rysujemy ponad to, co widać, żeby przewijanie nie odsłaniało pustych miejsc
const KOL = { c: 'var(--blu)', r: 'var(--vio)', d: 'var(--org)', g: 'var(--tea)' };
const PROC = { c: 1, g: 1 };

// W innych językach „Grafika” to obrazki, więc kolumna karty nazywa się po prostu GPU.
const GRAFIKA = () => (jezyk === 'pl' ? 'Grafika' : 'GPU');
const mb = (v) => (v < 1000 ? Math.round(v) + ' MB' : f1(v / 1024) + ' GB');
const procent = (v) => (v < 0.05 ? '0%' : v < 10 ? f1(v) + '%' : Math.round(v) + '%');
const predkosc = (v) => (v < 0.05 ? '0' : v < 100 ? f1(v) : Math.round(v)) + ' MB/s';
const napis = (k, v) => (PROC[k] ? procent(v) : k === 'r' ? mb(v) : predkosc(v));
const procesow = (n) => n + ' ' + ile(n, 'proces', 'procesy', 'procesów');

export const menedzer = {
  mgDef() {
    this.mgLista = (e) => { this.mgE = e; };
    this.mgIk = {}; // ikony, null: program jej nie ma
    this.mgKol = []; // ostatnia kolejność wierszy
    return { rtb: 0, rtn: 0, mgl: null, mgp: [], mgf: 0, mgs: '', mgo: 'c', mgd: true, mgz: null, mgi: null, mgq: 0, mgy: 0, mgh: 14 };
  },

  /* ---------- dane ---------- */
  // Lista odświeża się co dwie sekundy, a gdy używany jest inny program, trzy razy rzadziej.
  mgTik(odrazu) {
    const t = Date.now();
    if (this.mgT) { this.mgJeszcze = this.mgJeszcze || odrazu; return; }
    if (!odrazu && t - (this.mgO || 0) < (this.tryb < 2 ? 6000 : 2000) - 100) return;
    this.mgT = true; this.mgO = t;
    const z = this.state.mgz;
    wolaj('programy', { rozwiniety: z }).then((x) => {
      const jest = x.l.some((p) => p.k === this.state.mgz);
      this.setState((s) => ({ mgl: x.l.map((p) => ({ ...p, n: tx(p.n) })), mgp: s.mgz === z ? x.p : s.mgp, ...(jest ? null : { mgz: null, mgq: 0 }) }));
      this.mgIkony(x.l.map((p) => p.k));
    }).catch(() => {}).finally(() => { this.mgT = false; if (this.mgJeszcze) { this.mgJeszcze = false; this.mgTik(true); } });
  },
  mgIkony(k) {
    const n = k.filter((x) => !(x in this.mgIk));
    if (!n.length) return;
    n.forEach((x) => { this.mgIk[x] = null; });
    wolaj('ikony_programow', { klucze: n }).then((i) => { Object.assign(this.mgIk, i); this.forceUpdate(); }).catch(() => {});
  },
  mgZaznacz(k) {
    const n = this.state.mgz === k ? null : k;
    this.setState({ mgz: n, mgi: null, mgp: [], mgq: 0 });
    if (!n) return;
    this.later(() => this.mgTik(true), 0);
    wolaj('szczegoly_programu', { klucz: n }).then((x) => x.k === this.state.mgz && this.setState({ mgi: x })).catch(() => {});
  },
  // Kończy cały program albo jeden proces. Przycisk najpierw pyta, bo niezapisana praca przepada.
  mgZakoncz(p, proces) {
    return this.press('mgk', async () => {
      try { await wolaj('zakoncz_program', { klucz: p.k, pid: proces ? proces.pid : null, start: proces ? proces.s : null }); } finally { this.setState({ mgq: 0 }); this.mgTik(true); }
      this.say(p.k === 'explorer.exe' && !proces ? $t`Uruchomiono ponownie: ${p.n}` : proces ? $t`Zakończono proces ${proces.pid}` : $t`Zakończono: ${p.n}`);
    });
  },
  rtUstaw(i, o) { if (i !== this.state.rtb || o) this.setState((s) => ({ rtb: i, rtn: i === s.rtb ? s.rtn : s.rtn + 1, ...o }), () => { this.pomiar(); if (i === 3) this.bmWejscie(); if (i === 4) this.zWejscie(); this.reTik(true); this.odswiezObraz(true); }); },

  /* ---------- lista ---------- */
  // Dopóki mysz jest nad listą, wiersze nie zmieniają kolejności, żeby nie uciekały spod kursora.
  mgUloz(l) {
    const s = this.state, k = s.mgo, zn = s.mgd ? -1 : 1, por = (a, b) => (k === 'n' ? a.n.localeCompare(b.n, lokalny()) * zn : (a[k] - b[k]) * zn) || a.n.localeCompare(b.n, lokalny()) || (a.k < b.k ? -1 : 1);
    const w = [...l].sort(por);
    if (this.mgNad) {
      const m = new Map(this.mgKol.map((x, i) => [x, i]));
      w.sort((a, b) => (m.get(a.k) ?? 1e6) - (m.get(b.k) ?? 1e6));
    }
    this.mgKol = w.map((x) => x.k);
    return w;
  },
  mgPrzewin(e) {
    const y = Math.floor(e.target.scrollTop / WYS / 3) * 3, h = Math.ceil(e.target.clientHeight / WYS);
    if (y !== this.state.mgy || h !== this.state.mgh) this.setState({ mgy: y, mgh: h });
  },
  mgNaGore() { if (this.mgE) this.mgE.scrollTop = 0; },

  mgVals() {
    const s = this.state, p = s.pr, S = this.sprzet, set = (o) => this.setState(o), L = s.mgl || [], q = s.mgs.trim().toLowerCase(), ram = (S.ram_gb || 1) * 1024;
    const wid = this.mgUloz(L.filter((x) => (s.mgf === 0 || (s.mgf === 1) === (x.t === 0)) && (!q || x.n.toLowerCase().includes(q) || x.k.includes(q))));
    const sila = { c: (v) => v / 50, r: (v) => v / ram / 0.2, d: (v) => v / 80, g: (v) => v / 60 };
    const pole = (x, k) => ({ v: napis(k, x[k]), c: x[k] < 0.05 ? 'var(--g88)' : 'var(--gf5)', b: 'color-mix(in oklab, ' + KOL[k] + ' ' + Math.round(Math.min(1, sila[k](x[k])) ** 0.6 * 34) + '%, transparent)' });
    const okno = this.mgE ? Math.ceil(this.mgE.clientHeight / WYS) || s.mgh : s.mgh, od = Math.max(0, Math.min(s.mgy, wid.length - okno) - ZAPAS), razem = { c: procent(p.cpu), r: Math.round(p.ram) + '%', d: predkosc(p.odczyt + p.zapis), g: p.gpu ? procent(p.gpu.proc) : '–' };
    const kolumna = (k, n) => ({ n, v: razem[k] || '', on: s.mgo === k ? (s.mgd ? 'descending' : 'ascending') : 'none', c: s.mgo === k ? 'var(--gff)' : 'var(--ga0)', o: s.mgo === k ? 1 : 0, r: s.mgd ? 0 : 180, go: () => { this.mgNad = false; this.mgNaGore(); set(s.mgo === k ? { mgd: !s.mgd } : { mgo: k, mgd: k !== 'n' }); } });
    const ikona = (x) => ({ ic: this.mgIk[x.k], ma: !!this.mgIk[x.k], nie: !this.mgIk[x.k], l: (x.n[0] || '?').toUpperCase() });
    const w = {
      mgn: kolumna('n', $t('Program')), mgk: [['c', $t('Procesor')], ['r', $t('Pamięć')], ['d', $t('Dysk')], ['g', GRAFIKA()]].map(([k, n]) => kolumna(k, n)),
      mgRef: this.mgLista, mgSc: (e) => this.mgPrzewin(e), mgWe: () => { this.mgNad = true; }, mgWy: () => { this.mgNad = false; this.forceUpdate(); }, mgH: wid.length * WYS,
      mgr: wid.slice(od, od + okno + ZAPAS * 2 + 3).map((x, i) => ({ k: x.k, n: x.n, ...ikona(x), i: x.i > 1 ? x.i : '', w: x.w, y: (od + i) * WYS, on: x.k === s.mgz ? 'true' : 'false', b: x.k === s.mgz ? 'var(--g26)' : 'transparent', p: ['c', 'r', 'd', 'g'].map((k) => pole(x, k)), go: () => this.mgZaznacz(x.k) })),
      mgPu: !wid.length, mgPt: !s.mgl ? $t('Czytam listę programów') : q ? $t('Żaden działający program nie pasuje') : $t('Nic tu teraz nie działa'), mgPs: s.mgl ? '' : 'sp', mgPd: s.mgl ? 'none' : 'block',
      mgs: s.mgs, mgsS: (e) => { set({ mgs: e.target.value }); this.mgNaGore(); }, mgsK: (e) => e.key === 'Escape' && set({ mgs: '' }),
      mgfl: this.pick([$t('Wszystkie'), $t('Otwarte'), $t('W tle')], s.mgf, (i) => { this.mgNaGore(); set({ mgf: i }); }), mgfX: s.mgf * 92,
    };
    const x = L.find((y) => y.k === s.mgz);
    return Object.assign(w, { mgA: !!x, mgB: !x }, x ? this.mgProgram(x, ikona(x)) : this.mgKomputer(L));
  },

  // Panel z prawej, gdy nic nie jest zaznaczone.
  mgKomputer(L) {
    const p = this.state.pr, S = this.sprzet, g = p.gpu, w = (k, v) => ({ k, v }), liczba = (n) => String(n || 0).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
    const nic = $t('brak odczytu');
    return {
      mgc: [
        w($t('Taktowanie procesora'), pl((p.ghz || 0).toFixed(2)) + ' GHz'), g && w($t('Taktowanie karty'), g.rdzen ? Math.round(g.rdzen) + ' MHz' : nic), g && w($t('Temperatura karty'), g.temp != null ? Math.round(g.temp) + '°C' : nic), p.temp != null && w($t('Temperatura płyty'), Math.round(p.temp) + '°C'),
        w($t('Zajęta pamięć'), $t`${f1(p.ram_gb)} z ${Math.round(S.ram_gb)} GB`), w($t('Programy'), L.length || '–'), w($t('Procesy'), liczba(p.procesy)), w($t('Wątki'), liczba(p.nitki)), w($t('Uchwyty'), liczba(p.uchwyty)), w($t('Komputer działa od'), this.dziala(p.czas)),
      ].filter(Boolean),
    };
  },

  // Panel z prawej z zaznaczonym programem.
  mgProgram(x, ikona) {
    const s = this.state, d = s.mgi || {}, set = (o) => this.setState(o), powloka = x.k === 'explorer.exe', pyta = !!s.mgq, jeden = pyta && s.mgq.pid ? s.mgq : null, G = this.gp('mgk', '', '', '');
    return {
      mx: { n: x.n, ...ikona, f: x.w ? $t('Nie odpowiada') : x.k === 'system' ? $t('Części systemu Windows') : d.f || (x.t ? $t('Działa w tle') : $t('Otwarty program')), fc: x.w ? 'var(--org)' : 'var(--ga0)' },
      mxs: [[$t('Procesor'), 'c'], [$t('Pamięć'), 'r'], [$t('Dysk'), 'd'], [GRAFIKA(), 'g']].map(([k, n]) => ({ k, v: napis(n, x[n]), c: KOL[n] })),
      mxi: [x.od > 0 && { k: $t('Uruchomiony'), v: kiedy(x.od, true) }, { k: $t('Wątki'), v: x.nt }, d.s && { k: $t('Folder'), v: folder(d.s.replace(/[\\/][^\\/]*$/, '')), t: d.s }].filter(Boolean),
      mxn: procesow(x.i), mxp: s.mgp.map((p) => ({ id: p.pid + '/' + p.s, n: p.n, t: $t`${p.n}, numer ${p.pid}`, c: procent(p.c), r: mb(p.r), d: x.x ? 'none' : 'flex', a: $t`Zakończ proces ${p.pid}`, go: () => set({ mgq: p }) })),
      mxX: () => this.mgZaznacz(x.k), mxF: () => this.pokaz(d.s, true), mxFd: d.s ? 'flex' : 'none',
      mxo: pyta ? 0 : 1, mxov: pyta ? 'hidden' : 'visible', mxq: pyta ? 1 : 0, mxqv: pyta ? 'visible' : 'hidden', mxd: !x.x, mxz: x.x,
      mxzt: x.k === 'system' ? $t('Tych procesów potrzebuje Windows, więc nie można ich zakończyć.') : $t('To ta aplikacja. Zamkniesz ją w zasobniku systemowym.'),
      mxk: powloka && !jeden ? $t('Uruchom ponownie') : $t('Zakończ'), mxka: () => set({ mgq: 1 }), mxkn: () => set({ mgq: 0 }), mxkt: () => this.mgZakoncz(x, jeden), mxks: G.sp, mxkd: s.go.mgk === 1 ? 'block' : 'none',
      mxqt: jeden ? $t`Zakończę tylko proces ${jeden.pid}. Niezapisane zmiany przepadną.` : powloka ? $t('Pasek zadań i pulpit znikną na chwilę.') : x.i > 1 ? $t`Zakończę ${procesow(x.i)}. Niezapisane zmiany przepadną.` : $t('Niezapisane zmiany przepadną.'),
    };
  },
};
