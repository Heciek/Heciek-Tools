// Ekran Internet: test łącza, ping, trasa pakietów, urządzenia w sieci i adresy.
import { wolaj, blad } from '../most.js';
import { f1, ile, kiedy, pl, brak } from './liczby.js';
import { $t } from './jezyk.js';

const SKALA = [0, 10, 50, 100, 250, 500, 1000];
const KROKI = 30;
const naTarczy = (v) => { let i = 0; while (i < 5 && v > SKALA[i + 1]) i++; return (i + Math.min(1, (v - SKALA[i]) / (SKALA[i + 1] - SKALA[i]))) / 6 * 100; };
// 0 router, 1 komputer, 2 telefon, 3 telewizor, 4 drukarka, 5 konsola, 6 nieznane
const RODZAJE = [[/router|brama|gateway/i, 0], [/komputer|laptop|desktop|macbook|\bpc\b|serwer|server|nas\b/i, 1], [/telefon|phone|android|galaxy|pixel|redmi|xiaomi|oneplus|tablet|ipad/i, 2], [/telewizor|\btv\b|-tv|bravia|chromecast|shield|roku/i, 3], [/drukark|print|epson|brother|canon|^hp[0-9a-f]{6}/i, 4], [/konsol|xbox|playstation|\bps[45]\b|nintendo/i, 5]];
// Druga cyfra adresu 2, 6, A albo E oznacza adres losowy, typowy dla telefonów i laptopów.
const losowy = (mac) => !!mac && /^.[26AE]/i.test(mac);
const trzy = (v) => (v == null ? '–' : v < 100 ? pl(v < 10 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)) : String(Math.round(v)));

export const siec = {
  netDef() {
    return { ntab: 0, ntv: 0, nh: '1.1.1.1', ips: false, pub: '', karta: undefined, sp: null, spl: null, spe: '', sph: [], pg: Array(48).fill(undefined), pgr: false, pgn: 0, pgh: '', pge: '', kroki: [], trr: false, trh: '', tre: '', dev: [], dvr: false, dvp: 0, dve: '', nazwy: {} };
  },
  netWejscie() {
    wolaj('karta_sieciowa').then((karta) => this.setState({ karta })).catch(() => this.setState({ karta: null }));
    if (this.netS) return;
    this.netS = true;
    for (const e of ['online', 'offline']) addEventListener(e, () => this.state.scr === 'int' && this.netWejscie());
  },

  /* ---------- test łącza ---------- */
  netTest({ ph, v }) {
    this.setState(({ sp }) => (sp ? { sp: { ph, v, D: ph === 1 ? [...sp.D, v] : sp.D, U: ph === 2 ? [...sp.U, v] : sp.U, op: ph ? sp.op : v } } : null));
  },
  netStart() {
    if (this.state.sp) return;
    this.setState({ sp: { ph: 0, v: 0, D: [], U: [], op: null }, spl: null, spe: '' });
    wolaj('speedtest').then((w) => {
      this.setState((s) => ({ sp: null, spl: s.sp, sps: w.serwer, sph: [{ t: Date.now(), a: w.pob, b: w.wys, p: w.ping, w: w.wah }, ...s.sph].slice(0, 30), spn: 1 }));
      this.say($t`Test zakończony: ${trzy(w.pob)} Mb/s`);
    }).catch((e) => this.setState({ sp: null, spe: blad(e) }));
  },

  /* ---------- ping ---------- */
  async netPing() {
    if (this.state.pgr) return this.setState({ pgr: false });
    const host = this.state.nh.trim(), nr = (this.pgNr = (this.pgNr || 0) + 1), trwa = () => this.pgNr === nr && this.state.pgr && this.state.scr === 'int' && this.state.ntab === 1;
    if (!host) return;
    await new Promise((r) => this.setState({ pgr: true, pgh: host, pge: '', pg: Array(48).fill(undefined) }, r));
    while (trwa()) {
      const t = performance.now();
      let v;
      try { v = await wolaj('ping', { host }); } catch (e) { if (this.pgNr === nr) this.setState({ pgr: false, pge: blad(e) }); return; }
      if (this.pgNr !== nr) return;
      this.setState((s) => ({ pg: [...s.pg.slice(1), v], pgn: s.pgn + 1 }));
      await new Promise((r) => setTimeout(r, Math.max(200, 1000 - (performance.now() - t))));
    }
    if (this.pgNr === nr && this.state.pgr) this.setState({ pgr: false });
  },

  /* ---------- trasa ---------- */
  async netTrasa() {
    const host = this.state.nh.trim();
    if (this.state.trr || !host) return;
    this.setState({ trr: true, trh: host, kroki: [], tre: '' });
    try {
      // Pytamy o kilka kroków naraz, a pokazujemy je po kolei.
      const l = [], P = {}, pytaj = (n) => (P[n] = P[n] || wolaj('krok_trasy', { host, ttl: n }));
      for (let n = 1, cisza = 0; n <= KROKI; n++) {
        for (let k = n; k < n + 5 && k <= KROKI; k++) pytaj(k).catch(() => {});
        const x = await P[n];
        l.push(x);
        this.setState({ kroki: l.slice() });
        if (x.cel) break;
        cisza = x.ip ? 0 : cisza + 1;
        if (cisza === 5) { l.length -= 5; this.setState({ kroki: l.slice(), tre: $t('Dalej węzły nie odpowiadają') }); break; }
      }
    } catch (e) { this.setState({ tre: blad(e) }); }
    this.setState({ trr: false });
  },

  /* ---------- urządzenia ---------- */
  netKlucz: (u) => (u.rola === 'ten' ? 'ten' : u.mac || u.ip),
  netUrz(u) {
    if (!this.state.dvr) return;
    this.setState((s) => ({ dev: s.dev.some((x) => x.ip === u.ip) ? s.dev : [...s.dev, u] }));
  },
  netSkan() {
    if (this.state.dvr) return;
    this.setState({ dvr: true, dvp: 0, dve: '', dev: [] });
    wolaj('skanuj_siec').then((l) => {
      const s = this.state, znane = Object.keys(s.nazwy).length > 0, nazwy = { ...s.nazwy };
      const dev = l.map((u) => {
        const k = this.netKlucz(u), byl = nazwy[k];
        nazwy[k] = { ...byl, h: u.n || (byl && byl.h) || '', ip: u.ip, mac: u.mac, rola: u.rola, ost: Date.now() };
        return { ...u, nowe: znane && !byl };
      });
      // Pamiętamy urządzenia z ostatniego miesiąca, resztę zapominamy, chyba że mają własną nazwę.
      for (const k in nazwy) if (!nazwy[k].n && Date.now() - nazwy[k].ost > 30 * 864e5) delete nazwy[k];
      this.setState({ dvr: false, dvp: 1, dev, nazwy });
    }).catch((e) => this.setState({ dvr: false, dve: blad(e) }));
  },
  netLista() {
    const s = this.state, brama = s.karta && s.karta.brama, L = s.dev.map((u) => ({ ...u, on: true })), ja = new Set(L.map((u) => this.netKlucz(u)));
    if (!s.dvr) for (const [k, z] of Object.entries(s.nazwy)) if (!ja.has(k) && k !== 'ten' && !L.some((u) => u.ip === z.ip)) L.push({ ip: z.ip, mac: z.mac, n: z.h, rola: z.rola === 'router' && z.ip === brama ? 'router' : '', on: false, ost: z.ost });
    const w = { router: 0, ten: 1 };
    return L.map((u) => {
      const k = this.netKlucz(u), z = s.nazwy[k] || {}, h = (u.n || z.h || '').replace(/\.(home|lan|local|localdomain|fritz\.box)$/i, ''), n = z.n !== undefined ? z.n : u.rola === 'ten' ? $t('Ten komputer') : u.rola === 'router' ? $t('Router') : h || $t('Nieznane urządzenie');
      const r = u.rola === 'router' ? 0 : u.rola === 'ten' ? 1 : (RODZAJE.find(([re]) => re.test(n) || re.test(h)) || [0, 6])[1];
      const d = u.rola === 'ten' ? this.sprzet.system : u.rola === 'router' ? $t`Brama sieci${h ? ', ' + h : ''}` : h && h !== n ? h : u.mac ? (losowy(u.mac) ? $t('Losowy adres MAC, zwykle telefon lub laptop') : $t`Adres MAC ${u.mac}`) : $t('Bez dodatkowych informacji');
      return { ...u, k, n, r, d: u.on ? d : $t`Ostatnio ${kiedy(u.ost)}`, lp: (w[u.rola] ?? 2) + (u.on ? 0 : 10) };
    }).sort((a, b) => a.lp - b.lp || a.ip.localeCompare(b.ip, undefined, { numeric: true }));
  },

  /* ---------- adresy ---------- */
  async netPub() {
    if (this.state.pub) return this.state.pub;
    try { const pub = await wolaj('adres_publiczny'); this.setState({ pub }); return pub; } catch (e) { this.sayZle(blad(e)); return ''; }
  },

  netVals() {
    const s = this.state, sp = s.sp, busy = !!sp, K = s.karta || {}, last = sp || s.spl, ost = s.sph[0], sw = this.sw;
    const wynik = busy ? [sp.D.length ? sp.D[sp.D.length - 1] : null, sp.U.length ? sp.U[sp.U.length - 1] : null, sp.op, null] : ost ? [ost.a, ost.b, ost.p, ost.w] : [null, null, null, null], D = wynik.map(trzy);
    // Test kończy się wcześniej, gdy łącze pracuje równo. Gotowy wykres rozciągamy wtedy na całe miejsce.
    const linia = (A, x0) => { if (!A || A.length < 2) return ['', '']; const M = Math.max(10, ...A) * 1.1, l = A.slice(0, 32), dl = busy ? 31 : l.length - 1, X = (i) => (x0 + i * 294 / dl).toFixed(1), d = 'M' + l.map((v, i) => X(i) + ' ' + (68 - v / M * 60).toFixed(1)).join('L'); return [d, d + 'L' + X(l.length - 1) + ' 70L' + x0 + ' 70Z']; };
    const pd = linia(last && last.D, 0), pu = linia(last && last.U, 306), S = (k, on, a, b) => ({ [k]: { k: on ? 'shm' : 'shs', t: on ? a : b } });
    const byly = s.pg.filter((v) => v !== undefined), ok = byly.filter((v) => v !== null), mx = Math.max(30, ...ok), teraz = byly.length ? byly[byly.length - 1] : undefined, sr = ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
    const trm = Math.max(10, ...s.kroki.map((x) => x.ms || 0)), cel = s.kroki.length && s.kroki[s.kroki.length - 1].cel, L = s.ntab === 3 ? this.netLista() : [], hm = Math.max(1, ...s.sph.slice(0, 7).map((x) => x.a)), zn = s.dev.length, siatka = K.ip ? K.ip.replace(/\d+$/, '0') + '/24' : $t('lokalną');
    const kop = (v) => () => (v ? this.skopiuj(v, $t`Skopiowano ${v}`) : this.sayZle($t('Brak połączenia z siecią'))), kropki = '•••.•••.•••.•••';
    return {
      nst: s.karta === undefined ? $t('Sprawdzam połączenie') : !s.karta ? $t('Brak połączenia') : K.wifi ? $t('Połączono przez Wi-Fi') : $t('Połączono kablem'), nsc: s.karta ? 'var(--tea)' : s.karta === null ? 'var(--red)' : 'var(--ga0)',
      ...S('spS', busy, [$t('Sprawdzam opóźnienie'), $t('Mierzę pobieranie'), $t('Mierzę wysyłanie')][busy ? sp.ph : 0], s.spe || (s.spl ? $t`Gotowe. Wynik jest w historii${s.sps ? $t`, serwer: ${s.sps}` : ''}.` : $t('Test trwa do 20 sekund. Szybkie łącze zużyje nawet kilkaset MB danych.'))),
      ...S('pgS', s.pgr, $t`Wysyłam pakiety do ${s.pgh}`, s.pge || (s.pgh ? $t`Ostatni pomiar: ${s.pgh}` : $t('Wpisz adres i rozpocznij pomiar'))),
      ...S('trS', s.trr, $t`Szukam trasy do ${s.trh}`, s.tre || (cel ? $t`Pakiet dotarł do celu w ${s.kroki.length} ${ile(s.kroki.length, 'kroku', 'krokach', 'krokach')}` : $t('Zobacz, przez jakie węzły idą Twoje dane'))),
      ...S('dvS', s.dvr, $t`Przeszukuję sieć ${siatka}`, s.dve || (zn ? $t`Znaleziono ${zn} ${ile(zn, 'urządzenie', 'urządzenia', 'urządzeń')}` : L.length ? $t('Urządzenia z poprzednich skanów') : $t('Sprawdź, co jest podłączone do Twojej sieci'))),
      ntb: this.pick(['Speedtest', 'Ping', $t('Trasa'), $t('Urządzenia')], s.ntab, (i) => { if (i !== s.ntab) this.setState({ ntab: i, ntv: s.ntv + 1, pgr: false }); }), ntbX: s.ntab * 122, nt0: s.ntab === 0, nt1: s.ntab === 1, nt2: s.ntab === 2, nt3: s.ntab === 3, ntk: 'se' + s.ntv % 2,
      goff2: busy && sp.ph ? 100 - naTarczy(sp.v) : 100, gvis: busy && sp.ph && sp.v > 1 ? 1 : 0, gcol: busy && sp.ph === 2 ? 'var(--org)' : 'var(--blu)', gnum: busy ? (sp.ph ? (sp.v < 100 ? f1(sp.v) : Math.round(sp.v)) : Math.round(sp.v)) : '', gunit: busy && !sp.ph ? 'ms' : 'Mb/s', gn: sw(busy), gs: sw(!busy), gsp: busy ? 'none' : 'auto', spGo: () => this.netStart(), spL: s.spl || s.spe ? $t('Powtórz') : $t('Start'), spd: pd[0], spa: pd[1], spu: pu[0], spb: pu[1],
      sr0: this.digs('sr0', D[0]), sr1: this.digs('sr1', D[1]), sr2: this.digs('sr2', D[2]), sr3: this.digs('sr3', D[3]),
      suf: [[$t('film 4K'), 25, 0], [$t('gry online'), 10, 3], [$t('wideorozmowy'), 8, 4], [$t('duże wysyłki'), 50, 40]].map(([t, a, b]) => ({ t, o: !busy && ost && ost.a >= a && ost.b >= b ? 1 : .32 })),
      sph: s.sph.slice(0, 7).map((x, i) => ({ key: x.t, d: kiedy(x.t), a: trzy(x.a), b: trzy(x.b), k: i || !s.spn ? '' : 'nf', br: brak(x.a / hm * 100) })), sphn: s.sph.length ? 'none' : 'block',
      nh: s.nh, setNh: (e) => this.setState({ nh: e.target.value }), nkey: (e) => { if (e.key === 'Enter') { if (s.ntab === 1) { if (!s.pgr) this.netPing(); } else this.netTrasa(); } }, npre: ['1.1.1.1', '8.8.8.8', ...(K.brama ? [K.brama] : [])].map((t) => ({ t, go: () => this.setState({ nh: t }) })),
      pgGo: () => this.netPing(), pgL: s.pgr ? $t('Zatrzymaj') : $t('Rozpocznij'),
      pgb: s.pg.map((v, i) => ({ h: v === undefined ? 3 : v === null ? 100 : Math.max(6, v / mx * 88), c: v === undefined ? 'var(--g2a)' : v === null ? 'var(--red)' : v > Math.max(60, sr * 2) ? 'var(--org)' : 'var(--tea)', t: v === undefined ? '' : v === null ? $t('utracony') : trzy(v) + ' ms', k: i === 47 && s.pgr && byly.length ? 'pb' + s.pgn % 2 : '' })),
      pg0: this.digs('pg0', teraz === null ? '–' : trzy(teraz)), pg1: this.digs('pg1', trzy(sr)), pg2: this.digs('pg2', ok.length ? trzy(Math.max(...ok)) : '–'), pg3: this.digs('pg3', byly.length ? pl((100 - ok.length / byly.length * 100).toFixed(1)).replace(',0', '') : '–'),
      trGo: () => this.netTrasa(), trL: s.trr ? $t('Szukam') : $t('Śledź trasę'), trh: Math.max(0, s.kroki.length - 1) * 72, tro: s.kroki.length > 1 ? 1 : 0,
      trr: s.kroki.map((x, i) => ({ i: i + 1, n: x.cel ? s.trh : x.ip ? (x.ip === K.brama ? $t('Router') : x.n || $t('Węzeł bez nazwy')) : $t('Brak odpowiedzi'), ip: x.ip || $t('ten węzeł nie ujawnia adresu'), ms: x.ms == null ? '–' : trzy(x.ms) + ' ms', b: brak(x.ms == null ? 0 : Math.max(2, x.ms / trm * 100)), c: x.cel ? 'var(--tea)' : x.ip ? 'var(--blu2)' : 'var(--g5a)' })),
      dvGo: () => this.netSkan(), dvL: s.dvr ? $t('Skanuję') : $t('Skanuj sieć'), dvb: brak(s.dvr ? Math.max(4, s.dvp * 100) : zn ? 100 : 0), dvc: s.dvr ? 'var(--blu)' : 'var(--tea)',
      dvr: L.map((u) => {
        const x = { key: u.ip, n: u.n, d: u.d, ip: u.ip, c: u.nowe ? 'var(--org)' : 'var(--gd0)', nw: u.nowe ? 'flex' : 'none', s: u.on ? $t('Aktywne') : $t('Nieobecne'), sk: u.on ? 'hal' : '', sb: u.on ? 'var(--tea)' : 'transparent', sc: u.on ? 'var(--tea)' : 'var(--g7a)', set: (e) => { const n = e.target.value; this.setState((q) => ({ nazwy: { ...q.nazwy, [u.k]: { ip: u.ip, mac: u.mac, h: u.n0 || '', rola: u.rola, ost: Date.now(), ...q.nazwy[u.k], n } } })); }, out: (e) => { if (!e.target.value.trim()) this.setState((q) => { const { n, ...r } = q.nazwy[u.k] || {}; return { nazwy: { ...q.nazwy, [u.k]: r } }; }); } };
        for (let j = 0; j < 7; j++) x['i' + j] = j === u.r ? 1 : 0;
        return x;
      }),
      lvRef: this.lvRef, lvd: f1(s.pr.pob) + ' MB/s', lvu: f1(s.pr.wys) + ' MB/s',
      ippub: s.ips && s.pub ? s.pub : kropki, ipst: s.pub.length > 15 ? 11 : 14, ipal: s.ips ? $t('Ukryj adres publiczny') : $t('Pokaż adres publiczny'), ie0: sw(!s.ips), ie1: sw(s.ips), ipT: async () => { if (s.ips) return this.setState({ ips: false }); if (await this.netPub()) this.setState({ ips: true }); },
      ipl: K.ip || $t('brak'), ipr: K.brama || $t('brak'), cpPub: async () => { const p = await this.netPub(); if (p) this.skopiuj(p, $t('Skopiowano adres publiczny')); }, cpLoc: kop(K.ip), cpGw: kop(K.brama),
    };
  },
};
