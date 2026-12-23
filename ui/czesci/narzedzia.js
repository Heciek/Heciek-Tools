// Ekran Narzędzia: kalkulator, przelicznik, czas, licznik tekstu, losowanie, kody QR i linijka.
import { wolaj, adresPliku, sluchaj, blad } from '../most.js';
import { pl, DNI, godzina } from './liczby.js';
import { $t, naJezyk, ulamek, data, jezyk } from './jezyk.js';

let WALUTY;
naJezyk(() => { WALUTY = { PLN: $t('złoty'), EUR: $t('euro'), USD: $t('dolar'), GBP: $t('funt'), CHF: $t('frank'), CZK: $t('korona czeska'), NOK: $t('korona norweska'), SEK: $t('korona szwedzka'), DKK: $t('korona duńska'), UAH: $t('hrywna'), JPY: $t('jen'), HUF: $t('forint'), CAD: $t('dolar kanadyjski') }; });
const OBRAZY = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
const DRZEMKA = 5;

export const narzedzia = {
  zDef() {
    return { zi: 0, ei: 12, zv: 0, zsc: true, zx: '', zdone: '', zerr2: 0, zh: [], kur: null,
      uc: 0, uf: 2, ug: 5, uv: '12', urt: 0, ct: 0, ctv: 0, tmT: 600, tml: 600, tmr: false, tme: 0, tdr: false, swr: false, sws: 0, swa: 0, swl: [], als: [], drz: [], dzw: null, alh: '07:30', aln: '',
      ctx: '',
      rt: 0, rtv: 0, ra: '1', rb: '49', rn2: 6, ru: true, rs: true, rout: [], rgo: 0, rh: [], rl: '', rw: -1, rlg: 0,
      qt: 0, qtv: 0, qk: 0, qv2: '', qv3: '', qs: '', qp: '', qc2: 0, qrd: 0, qres: '', qim: '', qmsg: '', lu: 0, lv2: false, lo2: 88, lx2: 150, ly2: 128, lm: null, lc: null };
  },
  /* kalkulator */
  zEval(src) {
    const T = src.replace(/\s/g, ''), F = { sin: 1, cos: 1, tan: 1, ln: 1, log: 1, '√': 1 }; let i = 0; const D = this.state.zdg !== false ? Math.PI / 180 : 1, bad = () => { throw 0; };
    const prim = () => {
      const c = T[i]; if (c === undefined) bad();
      if (/[\d,]/.test(c)) { let n = ''; while (i < T.length && /[\d,]/.test(T[i])) n += T[i++]; const v = Number(n.replace(',', '.')); if (isNaN(v)) bad(); return v; }
      if (c === 'π') { i++; return Math.PI; } if (c === 'e') { i++; return Math.E; }
      if (c === '(') { i++; const v = add(); if (T[i] === ')') i++; else if (i < T.length) bad(); return v; }
      for (const f in F) if (T.startsWith(f, i)) { i += f.length; const v = T[i] === '(' ? prim() : pow(); return f === 'sin' ? Math.sin(v * D) : f === 'cos' ? Math.cos(v * D) : f === 'tan' ? Math.tan(v * D) : f === 'ln' ? Math.log(v) : f === 'log' ? Math.log10(v) : Math.sqrt(v); }
      return bad();
    };
    const post = () => { let v = prim(); for (;;) { const c = T[i]; if (c === '²') { i++; v = v * v; } else if (c === '!') { i++; if (v < 0 || v > 170 || v % 1) bad(); let q = 1; for (let k = 2; k <= v; k++) q *= k; v = q; } else return v; } };
    const pow = () => { if (T[i] === '−') { i++; return -pow(); } const a = post(); if (T[i] === '^') { i++; return Math.pow(a, pow()); } return a; };
    let pct = false; const una = () => { let v = pow(); pct = false; while (T[i] === '%') { i++; v /= 100; pct = true; } return v; };
    const mul = () => { let v = una(), p = pct; for (;;) { const c = T[i]; if (c === '×') { i++; v *= una(); p = false; } else if (c === '÷') { i++; v /= una(); p = false; } else if (c && /[\dπe(√sctl]/.test(c)) { v *= una(); p = false; } else { pct = p; return v; } } };
    const add = () => { let v = mul(); for (;;) { const c = T[i]; if (c === '+' || c === '−') { i++; let b = mul(); if (pct) b = v * b; v = c === '+' ? v + b : v - b; pct = false; } else return v; } };
    const v = add(); if (i < T.length || !isFinite(v)) bad(); return v;
  },
  zFmt(v, g) { if (Math.abs(v) < 1e-12) v = 0; let s = Math.abs(v) >= 1e15 || (v && Math.abs(v) < 1e-9) ? v.toExponential(8).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(+v.toPrecision(12)); if (s.includes('e')) return s.replace('.', ',').replace(/e(-?\d+)/, '×10^$1').replace('-', '−'); let [a, b] = s.split('.'); if (g !== false) a = a.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); return (b ? a + ',' + b : a).replace('-', '−'); },
  zTry(x) { try { return this.zEval(x); } catch (e) { return null; } },
  zKey(k) {
    this.setState((s) => {
      let x = s.zx; const fresh = !!s.zdone, last = s.zdone, op = /^[+−×÷^%²!]$/.test(k);
      if (k === 'C') return { zx: '', zdone: '' };
      if (k === '⌫') return fresh ? { zx: '', zdone: '' } : { zx: x.replace(/(sin\(|cos\(|tan\(|log\(|ln\(|√\(|.)$/, ''), zdone: '' };
      if (k === '=') { const v = this.zTry(x); if (!x || fresh) return {}; if (v === null) return { zerr2: s.zerr2 + 1 }; const r = this.zFmt(v, false); return { zdone: r, zh: [{ x, r: this.zFmt(v), nw: 1 }, ...s.zh.map((q) => ({ ...q, nw: 0 }))].slice(0, 9) }; }
      if (fresh) x = op || k === '1/x' || k === '±' ? last : '';
      if (k === '±') return { zx: x[0] === '−' ? x.slice(1).replace(/^\((.*)\)$/, '$1') : x ? '−' + (/^[\d,]+$/.test(x) ? x : '(' + x + ')') : '−', zdone: '' };
      if (k === '1/x') return { zx: x ? '1÷(' + x + ')' : '1÷', zdone: '' };
      if (k === 'Ans') return { zx: x + (s.zh[0] ? s.zh[0].r.replace(/\u00a0/g, '') : ''), zdone: '' };
      if (/^[+×÷^%²!]$/.test(k) && !x) return {};
      if (/^[+−×÷^]$/.test(k) && /[+−×÷^]$/.test(x) && !(k === '−' && /[×÷^]$/.test(x))) x = x.slice(0, -1);
      if (k === ',') { const m = x.match(/[\d,]*$/)[0]; if (m.includes(',')) return {}; if (!m) k = '0,'; }
      return x.length > 60 ? {} : { zx: x + (/^(sin|cos|tan|ln|log|√)$/.test(k) ? k + '(' : k), zdone: '' };
    });
  },
  /* przelicznik */
  uSet() { if (this.uJ !== jezyk) { this.uJ = jezyk; this.uS = null; } return this.uS = this.uS || [
    [$t('Długość'), [['mm', .001, $t('milimetry')], ['cm', .01, $t('centymetry')], ['m', 1, $t('metry')], ['km', 1000, $t('kilometry')], [$t('cal'), .0254, $t('cale')], ['ft', .3048, $t('stopy')], ['yd', .9144, $t('jardy')], ['mi', 1609.344, $t('mile')], ['nmi', 1852, $t('mile morskie')]]],
    [$t('Masa'), [['g', .001, $t('gramy')], ['dag', .01, $t('dekagramy')], ['kg', 1, $t('kilogramy')], ['t', 1000, $t('tony')], ['oz', .028349523125, $t('uncje')], ['lb', .45359237, $t('funty')]], 2, 5],
    [$t('Temperatura'), [['°C', 1, $t('Celsjusza')], ['°F', 1, $t('Fahrenheita')], ['K', 1, $t('kelwiny')]], 0, 1],
    [$t('Powierzchnia'), [['cm²', .0001, $t('centymetry kw.')], ['m²', 1, $t('metry kw.')], ['a', 100, $t('ary')], ['ha', 10000, $t('hektary')], ['km²', 1e6, $t('kilometry kw.')], ['ac', 4046.8564224, $t('akry')], ['ft²', .09290304, $t('stopy kw.')]], 1, 6],
    [$t('Objętość'), [['ml', .001, $t('mililitry')], ['l', 1, $t('litry')], ['m³', 1000, $t('metry sześc.')], [$t('łyżka'), .015, $t('łyżki stołowe')], [$t('szkl.'), .25, $t('szklanki')], ['gal', 3.785411784, $t('galony USA')], ['pt', .473176473, $t('pinty USA')]], 1, 4],
    [$t('Prędkość'), [['km/h', 1 / 3.6, $t('kilometry na godzinę')], ['m/s', 1, $t('metry na sekundę')], ['mph', .44704, $t('mile na godzinę')], ['w', .514444444, $t('węzły')]], 0, 2],
    [$t('Dane'), [['KB', 1e3, $t('kilobajty')], ['MB', 1e6, $t('megabajty')], ['GB', 1e9, $t('gigabajty')], ['TB', 1e12, $t('terabajty')], ['MiB', 1048576, $t('mebibajty')], ['GiB', 1073741824, $t('gibibajty')], ['Mb', 125000, $t('megabity')]], 2, 5],
    [$t('Czas'), [['s', 1, $t('sekundy')], ['min', 60, $t('minuty')], ['h', 3600, $t('godziny')], ['d', 86400, $t('dni')], [$t('tydz.'), 604800, $t('tygodnie')], [$t('rok'), 31557600, $t('lata')]], 2, 1],
    [$t('Waluty'), Object.keys(WALUTY).filter((k) => k === 'PLN' || !this.state.kur || this.state.kur.r[k]).map((k) => [k, k === 'PLN' ? 1 : this.state.kur ? this.state.kur.r[k] : NaN, WALUTY[k]]), 1, 0]]; },
  // Średnie kursy NBP, tabela A. Bank publikuje je raz dziennie.
  kursy() {
    const k = this.state.kur;
    if (this.kuP || (k && Date.now() - k.t < 6 * 36e5)) return;
    this.kuP = true;
    wolaj('pobierz_tekst', { url: 'https://api.nbp.pl/api/exchangerates/tables/A/?format=json' }).then((x) => {
      const t = JSON.parse(x)[0], r = {};
      for (const q of t.rates) if (WALUTY[q.code]) r[q.code] = q.mid;
      this.uS = null;
      this.setState({ kur: { t: Date.now(), d: t.effectiveDate, r }, kue: '' });
    }).catch((e) => this.setState({ kue: String(e.message ? $t('Nie udało się odczytać kursów') : e) })).finally(() => { this.kuP = false; });
  },
  uCon(c, v, a, b) { if (c === 2) { const k = a === 0 ? v + 273.15 : a === 1 ? (v + 459.67) * 5 / 9 : v; return b === 0 ? k - 273.15 : b === 1 ? k * 9 / 5 - 459.67 : k; } const U = this.uSet()[c][1]; return v * U[a][1] / U[b][1]; },
  uFmt(v, c) { if (!isFinite(v)) return ''; if (c === 8) { const q = v.toFixed(v && Math.abs(v) < .1 ? 4 : 2).split('.'); return q[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + ',' + q[1]; } const a = Math.abs(v); return this.zFmt(+(a >= 1000 ? v.toFixed(2) : v.toPrecision(6))); },
  /* kod QR: tryb bajtowy, korekcja M, wersje 1-10 */
  qrMake(text) {
    const B = [...new TextEncoder().encode(text)], EC = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]], AL = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
    let v = 0, cap = 0; for (; v < 10; v++) { const e = EC[v]; cap = e[1] * e[2] + (e[3] || 0) * (e[4] || 0); if (B.length <= cap - (v < 9 ? 2 : 3)) break; } if (v > 9) return null;
    const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); }; put(4, 4); put(B.length, v < 9 ? 8 : 16); B.forEach((b) => put(b, 8)); for (let i = 0; i < 4 && bits.length < cap * 8; i++) bits.push(0); while (bits.length % 8) bits.push(0);
    const D = []; for (let i = 0; i < bits.length; i += 8) D.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let p = 0; D.length < cap; p++) D.push(p % 2 ? 17 : 236);
    const X = [], L = []; let x = 1; for (let i = 0; i < 255; i++) { X[i] = x; L[x] = i; x <<= 1; if (x & 256) x ^= 285; } const mul = (a, b) => a && b ? X[(L[a] + L[b]) % 255] : 0;
    const rs = (d, n) => { let g = [1]; for (let i = 0; i < n; i++) { const q = Array(g.length + 1).fill(0); g.forEach((c, j) => { q[j] ^= c; q[j + 1] ^= mul(c, X[i]); }); g = q; } const r = [...d, ...Array(n).fill(0)]; for (let i = 0; i < d.length; i++) { const c = r[i]; if (c) g.forEach((q, j) => { r[i + j] ^= mul(q, c); }); } return r.slice(d.length); }; this.qrRs = rs;
    const e = EC[v], bl = []; let o = 0; for (let k = 0; k < 2; k++) for (let i = 0; i < (e[1 + 2 * k] || 0); i++) { const d = D.slice(o, o += e[2 + 2 * k]); bl.push([d, rs(d, e[0])]); }
    const out = [], mx = Math.max(...bl.map((b) => b[0].length)); for (let i = 0; i < mx; i++) bl.forEach((b) => { if (i < b[0].length) out.push(b[0][i]); }); for (let i = 0; i < e[0]; i++) bl.forEach((b) => out.push(b[1][i]));
    const n = 21 + 4 * v, M = Array.from({ length: n }, () => Array(n).fill(null)), F = Array.from({ length: n }, () => Array(n).fill(false)), st = (r, c, q) => { if (r >= 0 && c >= 0 && r < n && c < n) { M[r][c] = q ? 1 : 0; F[r][c] = true; } };
    [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([a, b]) => { for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const m = Math.max(Math.abs(r - 3), Math.abs(c - 3)); st(a + r, b + c, m !== 2 && m < 4); } });
    AL[v].forEach((a) => AL[v].forEach((b) => { if (F[a][b] && !(a === 6 || b === 6)) return; if ((a < 9 && b < 9) || (a < 9 && b > n - 10) || (a > n - 10 && b < 9)) return; for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) st(a + r, b + c, Math.max(Math.abs(r), Math.abs(c)) !== 1); }));
    for (let i = 8; i < n - 8; i++) { if (!F[6][i]) st(6, i, i % 2 === 0); if (!F[i][6]) st(i, 6, i % 2 === 0); }
    const fmt = (m) => { let q = m << 10; for (let i = 14; i >= 10; i--) if (q >> i & 1) q ^= 0x537 << (i - 10); const w = ((m << 10) | q) ^ 0x5412; for (let i = 0; i < 15; i++) { const b = w >> i & 1; if (i < 6) st(i, 8, b); else if (i < 8) st(i + 1, 8, b); else st(n - 15 + i, 8, b); if (i < 8) st(8, n - 1 - i, b); else if (i < 9) st(8, 15 - i, b); else st(8, 14 - i, b); } st(n - 8, 8, 1); return w; }; fmt(0);
    if (v >= 6) { let q = (v + 1) << 12; for (let i = 17; i >= 12; i--) if (q >> i & 1) q ^= 0x1f25 << (i - 12); const w = ((v + 1) << 12) | q; this.qrV = w; for (let i = 0; i < 18; i++) { const b = w >> i & 1; st(Math.floor(i / 3), n - 11 + i % 3, b); st(n - 11 + i % 3, Math.floor(i / 3), b); } }
    let k = 0; const nb = out.length * 8; for (let c = n - 1, up = true; c > 0; c -= 2) { if (c === 6) c--; for (let q = 0; q < n; q++) { const r = up ? n - 1 - q : q; for (let j = 0; j < 2; j++) if (!F[r][c - j]) { M[r][c - j] = k < nb ? out[k >> 3] >> (7 - (k & 7)) & 1 : 0; k++; } } up = !up; }
    const MK = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2]; let best = null;
    for (let m = 0; m < 8; m++) { fmt(m); const G = M.map((R, r) => R.map((q, c) => F[r][c] ? q : q ^ (MK[m](r, c) === 0 ? 1 : 0))); let p = 0; for (const tr of [0, 1]) for (let r = 0; r < n; r++) { let run = 0, l = -1, w = 0; for (let c = 0; c < n; c++) { const q = tr ? G[c][r] : G[r][c]; if (q === l) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { run = 1; l = q; } w = (w << 1 | q) & 2047; if (c > 9 && (w === 1488 || w === 93)) p += 40; } } let dk = 0; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dk += G[r][c]; if (r && c && G[r][c] === G[r - 1][c] && G[r][c] === G[r][c - 1] && G[r][c] === G[r - 1][c - 1]) p += 3; } p += Math.floor(Math.abs(dk / n / n * 100 - 50) / 5) * 10; if (!best || p < best.p) best = { p, G, m }; }
    return { n, G: best.G, m: best.m, v: v + 1 };
  },
  qrPath(t) { if (this.qrT === t) return this.qrC; const q = t ? this.qrMake(t) : null; let d = ''; if (q) q.G.forEach((R, r) => { for (let c = 0; c < q.n; c++) if (R[c]) { let e = c; while (R[e + 1]) e++; d += 'M' + c + ' ' + r + 'h' + (e - c + 1) + 'v1h-' + (e - c + 1) + 'z'; c = e; } }); this.qrT = t; return this.qrC = { d, n: q ? q.n : 21, ok: !!q, v: q ? q.v : 0 }; },
  // Ile klatek na sekundę potrzebuje ekran. Pierścień minutnika przesuwa się po jednym pikselu, więc im dłuższe
  // odliczanie, tym rzadziej się rysuje: przy dziesięciu minutach niecałe dwa razy na sekundę.
  zKlatki() {
    const s = this.state;
    if (s.rgo || s.rwk) return 60;
    if (!this.narz(2)) return 0;
    return s.ct === 1 && s.swr ? 20 : s.ct === 0 && s.tmr ? Math.min(15, 980 / s.tmT) : 0;
  },
  zStep(now) {
    const s = this.state;
    if (this.tmE) this.tmLuk();
    if (s.swr && this.swE) this.swE.textContent = this.swF(s.swa + Date.now() - s.sws);
    if (s.rgo) { const e = now - s.rgo; if (now - (this.rT || 0) > 55) { this.rT = now; this.setState((q) => ({ rsh: q.rout.map((v, i) => e > 420 + i * 90 ? v : q.rlo + Math.floor(Math.random() * (q.rhi - q.rlo + 1))), rgo: e > 420 + q.rout.length * 90 ? 0 : q.rgo })); } }
    if (s.rwk) { const e = now - s.rwk, L = this.rlA(), st = 60 + e * .12; if (now - (this.rwT || 0) > st) { this.rwT = now; if (e > 2300) this.setState({ rwk: 0, rw: this.rwF, rwd: true }); else this.setState((q) => ({ rw: (q.rw + 1) % L.length })); } }
  },
  swF(ms) { const p = (v) => String(v).padStart(2, '0'), c = Math.floor(ms / 10); return (c >= 360000 ? Math.floor(c / 360000) + ':' : '') + p(Math.floor(c / 6000) % 60) + ':' + p(Math.floor(c / 100) % 60) + ulamek(',') + p(c % 100); },
  rnd(n) { const a = new Uint32Array(1); try { crypto.getRandomValues(a); return a[0] % n; } catch (e) { return Math.floor(Math.random() * n); } },
  rlA() { return this.state.rl.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 40); },
  zInit() {
    this.alOst = Date.now();
    this.pdInit();
    this.poInit();
    this.atInit();
    this.mnZ = this.props.start.minutnik ? this.mnKlucz(this.props.start.minutnik) : '';
    this.mnWyslij();
    sluchaj('minutnik', (m) => this.mnPrzyjmij(m));
    sluchaj('mini', (mi) => this.setState({ mi }));
    this.budzikUstaw();
    sluchaj('budzik', () => this.zTik());
    this.zkd = (e) => {
      const s = this.state, z = this.zTen(); if (z < 0 || s.wel || s.dzw || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (z === 0) { const k = { Enter: '=', '=': '=', Backspace: '⌫', Delete: 'C', '*': '×', '/': '÷', '-': '−', '.': ',', ',': ',', '+': '+', '%': '%', '^': '^', '(': '(', ')': ')', '!': '!' }[e.key] || (/^\d$/.test(e.key) ? e.key : ''); if (k) { e.preventDefault(); this.zKey(k); } }
      if (z === 2 && s.ct < 2 && !s.dzw && e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); s.ct ? this.swGo() : this.tmGo(); }
    };
    this.zps = (e) => { const s = this.state; if (!this.narz(5) || s.qt !== 1) return; const f = [...(e.clipboardData ? e.clipboardData.items : [])].find((x) => x.type.startsWith('image/')); if (f) this.qPlik(f.getAsFile()); };
    addEventListener('keydown', this.zkd); addEventListener('paste', this.zps); this.swRef = (e) => { this.swE = e; if (e) e.textContent = this.swF(this.state.swr ? this.state.swa + Date.now() - this.state.sws : this.state.swa); }; this.lsRef = (e) => { this.lsE = e; }; this.tmRef = (e) => { this.tmE = e; if (e) this.tmLuk(); };
  },
  /* ---------- minutnik, alarmy i przypomnienia ---------- */
  // Minutnik jest wspólny z mini widgetem, a pilnuje go program. `mnZ` to stan, o którym obie strony już wiedzą.
  mnStan(s = this.state) { return { koniec: s.tmr ? Math.round(s.tme) : null, dlugosc: s.tmT, zostalo: s.tmr ? s.tmT : s.tml }; },
  mnKlucz(m = this.mnStan()) { return m.koniec ? 'k' + m.koniec + ',' + m.dlugosc : 's' + m.zostalo + ',' + m.dlugosc; },
  mnWyslij() { const m = this.mnStan(), k = this.mnKlucz(m); if (k !== this.mnZ) { this.mnZ = k; wolaj('minutnik_ustaw', { stan: m }); } },
  mnPola(m) { return { tmr: !!m.koniec, tme: m.koniec || 0, tmT: m.dlugosc, tml: m.koniec ? Math.max(0, Math.ceil((m.koniec - Date.now()) / 1000)) : m.zostalo }; },
  mnPrzyjmij(m) {
    if (!m) return;
    const k = this.mnKlucz(m);
    if (k === this.mnZ) return;
    this.mnZ = k;
    this.setState({ ...this.mnPola(m), tmf: false }, () => this.tmTik());
  },
  tmGo() { this.setState((s) => (s.tmr ? { tmr: false } : { tmr: true, tmf: false, tme: Date.now() + (s.tml || s.tmT) * 1000, tml: s.tml || s.tmT }), () => { this.tmTik(); this.budzikUstaw(); }); },
  // Odliczanie na ekranie, zawsze równo z pełną sekundą.
  tmTik() {
    clearTimeout(this.tmZ);
    const s = this.state;
    if (!s.tmr || !this.tryb) return;
    const z = s.tme - Date.now(), l = Math.max(0, Math.ceil(z / 1000 - .02));
    if (z <= 20) return this.zTik();
    if (l !== s.tml) { if (this.narz(2)) this.setState({ tml: l }); else s.tml = l; }
    this.tmZ = setTimeout(() => this.tmTik(), z % 1000 || 1000);
  },
  tmLuk() {
    const s = this.state, zost = s.tmr ? Math.max(0, s.tme - Date.now()) / 1000 : s.tml;
    this.tmE.style.strokeDashoffset = (100 - (s.tmT ? Math.min(1, zost / s.tmT) * 100 : 0)).toFixed(2);
  },
  // Najbliższa godzina alarmu po podanej chwili. Alarm bez zaznaczonych dni dzwoni raz.
  alNast(a, od) {
    const [h, m] = a.h.split(':').map(Number);
    for (let i = 0; i < 8; i++) {
      const d = new Date(od);
      d.setDate(d.getDate() + i);
      d.setHours(h, m, 0, 0);
      if (d > od && (a.d[(d.getDay() + 6) % 7] || !a.d.some(Boolean))) return d.getTime();
    }
    return null;
  },
  // Wszystko, co ma się odezwać po podanej chwili: [kiedy, rodzaj, dane].
  zDzwonki(od) {
    const s = this.state, l = [];
    if (s.tmr) l.push([Math.round(s.tme), 'min']);
    for (const d of s.drz) l.push([d.t, 'drz', d]);
    for (const a of s.als) if (a.on) { const t = this.alNast(a, od); if (t) l.push([t, 'alarm', a]); }
    for (const e of s.evs) if (e.h) { const t = new Date(e.d + 'T' + e.h).getTime(); l.push([t - 600000, 'wyd', e, false], [t, 'wyd', e, true]); }
    // Stan ekranu odświeża się z opóźnieniem, więc to ta granica pilnuje, żeby nic nie zadzwoniło dwa razy.
    return l.filter((x) => x[0] > od);
  },
  // Schowane okno śpi, a po dłuższym czasie w ogóle go nie ma. Dlatego dzwonków pilnuje program: dostaje całą listę,
  // a powtarzane alarmy na dwa tygodnie naprzód.
  budzikUstaw() {
    const l = this.zDzwonki(this.alOst);
    for (const x of l.slice()) if (x[1] === 'alarm' && x[2].d.some(Boolean)) for (let t = x[0], i = 1; i < 14; i++) l.push([(t = this.alNast(x[2], t)), 'alarm', x[2]]);
    const lista = l.filter((x) => x[1] !== 'min').sort((a, b) => a[0] - b[0]).slice(0, 80).map(([t, typ, d, teraz]) => ({ t, ...this.dzTekst(typ, d, t, teraz), glosny: typ !== 'wyd', trwaly: typ === 'alarm' || typ === 'wyd' })), klucz = JSON.stringify(lista);
    this.buT = lista.length ? lista[0].t : null;
    if (klucz !== this.buK) { this.buK = klucz; wolaj('dzwonki', { lista }); }
  },
  dzTekst(typ, d, t, teraz) {
    if (typ === 'min') return { tytul: $t('Czas minął'), tresc: $t`Minutnik ${Math.round(this.state.tmT / 60)} min` };
    if (typ === 'wyd') return { tytul: (teraz ? $t('Teraz: ') : $t('Za 10 minut: ')) + d.n, tresc: $t`Początek o ${d.h}` };
    return { tytul: d.n, tresc: $t`Alarm o ${godzina(t)}` };
  },
  zTik() {
    const od = this.alOst, t = Date.now();
    if (t - od < 200) return;
    const L = this.zDzwonki(od).filter((x) => x[0] <= t + 20);
    this.alOst = Math.max(t, ...L.map((x) => x[0]));
    if (!L.length) { if (this.buT && this.buT <= t) this.budzikUstaw(); return; }
    for (const [kiedy, typ, d, teraz] of L) {
      const pozno = t - kiedy > 15 * 60000, g = godzina(kiedy);
      if (typ === 'min') {
        this.setState({ tmr: false, tml: 0, tmf: true });
        this.later(() => this.setState({ tmf: false }), 6000);
        this.ncAdd('clk', $t('Czas minął'), $t('Minutnik zakończył odliczanie'));
        this.dzwon({ typ, g: $t('Czas minął'), n: $t`Minutnik ${Math.round(this.state.tmT / 60)} min` });
      } else if (typ === 'wyd') {
        const n = this.dzTekst(typ, d, kiedy, teraz);
        this.ncAdd('cal', d.n, teraz ? $t`Początek o ${d.h}` : $t`Za 10 minut, o ${d.h}`, '', kiedy);
        // Gdy okno spało, powiadomienie pokazał już program.
        if (this.state.ntf && !pozno && !(this.alPow && this.alPow.has(kiedy))) { wolaj('powiadom', n).catch(() => {}); this.say(n.tytul); }
      } else {
        if (typ === 'drz') this.setState((s) => ({ drz: s.drz.filter((x) => x !== d) }));
        else if (!d.d.some(Boolean)) this.setState((s) => ({ als: s.als.map((a) => (a.id === d.id ? { ...a, on: false } : a)) }));
        this.ncAdd('clk', d.n, pozno ? $t`Przegapiony alarm z ${g}` : $t`Alarm o ${g}`, '', kiedy);
        if (!pozno) this.dzwon({ typ: 'alarm', g: typ === 'drz' ? g : d.h, n: d.n });
      }
    }
    this.later(() => this.budzikUstaw(), 0);
  },
  dzwon(dzw) {
    this.setState({ dzw });
    wolaj('pokaz_okno');
    if (this.state.ntf) wolaj('powiadom', { tytul: dzw.typ === 'min' ? $t('Czas minął') : dzw.n, tresc: dzw.typ === 'min' ? dzw.n : $t`Alarm o ${dzw.g}` }).catch(() => {});
    // Trzy krótkie tony co półtorej sekundy, coraz głośniej. Po dwóch minutach cichną same.
    clearInterval(this.dzI);
    const od = Date.now();
    try { this.ac = this.ac || new AudioContext(); this.ac.resume(); } catch (_) { return; }
    const graj = () => {
      if (Date.now() - od > 120000) return this.dzCisza();
      const A = this.ac, g = Math.min(.32, .08 + (Date.now() - od) / 60000);
      [[0, 659], [.16, 784], [.32, 988]].forEach(([d, f]) => {
        const o = A.createOscillator(), v = A.createGain(), t = A.currentTime + d;
        o.type = 'sine'; o.frequency.value = f;
        v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .02); v.gain.exponentialRampToValueAtTime(.0008, t + .42);
        o.connect(v).connect(A.destination); o.start(t); o.stop(t + .45);
      });
    };
    graj();
    this.dzI = setInterval(graj, 1500);
    this.later(() => { const e = document.getElementById('dzw'); if (e) e.focus({ preventScroll: true }); }, 60);
  },
  // Działający dźwięk zużywa procesor nawet w ciszy, więc po dzwonku go wyłączamy.
  dzCisza() { clearInterval(this.dzI); this.dzI = 0; if (this.ac) this.ac.suspend(); },
  dzVals() {
    const d = this.state.dzw, koniec = () => { this.dzCisza(); this.setState({ dzw: null }); };
    return {
      dzw: !!d, dzg: d ? d.g : '', dzn: d ? d.n : '', dzd: d && d.typ === 'alarm' ? 'flex' : 'none', dzx: koniec,
      dzs: () => { koniec(); this.setState((s) => ({ drz: [...s.drz, { t: Date.now() + DRZEMKA * 60000, n: d.n }] }), () => this.budzikUstaw()); this.say($t`Zadzwonię za ${DRZEMKA} minut`); },
      dzk: (e) => { if (e.key === 'Escape') { e.preventDefault(); koniec(); } },
    };
  },
  swGo() { this.setState((s) => s.swr ? { swr: false, swa: s.swa + Date.now() - s.sws } : { swr: true, sws: Date.now() }); },
  /* ---------- odczyt kodów QR ---------- */
  async qRead(co, obraz) {
    this.setState({ qt: 1, qrd: 1, qmsg: '', qim: obraz || '' });
    if (co.plik && await wolaj('plik_do_podgladu', { plik: co.plik })) this.setState({ qim: adresPliku(co.plik) });
    const t = performance.now();
    try {
      const qres = await wolaj('czytaj_qr', { plik: null, dane: null, ...co });
      await new Promise((r) => setTimeout(r, this.spokoj() ? 0 : Math.max(0, 700 - (performance.now() - t))));
      this.setState({ qrd: 2, qres });
    } catch (e) { this.setState({ qrd: 0, qres: '', qim: '', qmsg: blad(e) }); }
  },
  qPlik(f) {
    const r = new FileReader();
    r.onload = () => this.qRead({ dane: r.result.slice(r.result.indexOf(',') + 1) }, r.result);
    r.readAsDataURL(f);
  },
  qWybierz() { wolaj('wybierz', { co: 'plik', rozszerzenia: OBRAZY }).then((l) => l[0] && this.qRead({ plik: l[0].p })); },
  // Zapis utworzonego kodu, z białym marginesem potrzebnym do odczytu.
  async qZapisz(q, kolor, svg) {
    if (!q.ok) return this.say($t('Najpierw wpisz treść kodu'));
    const m = q.n + 8;
    let tresc;
    if (svg) tresc = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 ' + m + ' ' + m + '" shape-rendering="crispEdges"><path fill="#fff" d="M-4-4h' + m + 'v' + m + 'h-' + m + 'z"/><path fill="' + kolor + '" d="' + q.d + '"/></svg>';
    else {
      const k = Math.ceil(1024 / m), c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = c.height = m * k;
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.width);
      g.setTransform(k, 0, 0, k, 4 * k, 4 * k); g.fillStyle = kolor; g.fill(new Path2D(q.d));
      tresc = c.toDataURL('image/png').split(',')[1];
    }
    wolaj('zapisz_jako', { nazwa: 'kod-qr.' + (svg ? 'svg' : 'png'), tresc, binarnie: !svg }).then((p) => p && this.say($t('Zapisano kod QR'))).catch((e) => this.sayZle(blad(e)));
  },
  lPos(e) { const r = this.lsE.getBoundingClientRect(), z = r.width / this.lsE.offsetWidth || 1; return { x: (e.clientX - r.left) / z, y: (e.clientY - r.top) / z, w: this.lsE.offsetWidth, h: this.lsE.offsetHeight }; },
  // Dane potrzebne dopiero po wejściu do konkretnego narzędzia.
  zWejscie() { const z = this.zTen(); if (z === 8) this.ocJezyki(); if (z === 10) this.poWejscie(); if (z === 12 || z === 13) this.zrWejscie(z); if (z === 14) this.atWejscie(); this.later(() => document.querySelector('#nzl [aria-current=page]')?.scrollIntoView({ block: 'nearest' }), 0); },
  zVals() {
    const pick = this.pick, s = this.state, ten = this.zTen(), L0 = this.LISTY[s.scr] || [], set = (o) => this.setState(o), N = [$t('Kalkulator'), $t('Przelicznik'), $t('Czas'), $t('Licznik tekstu'), $t('Losowanie'), $t('Kody QR'), $t('Linijka ekranowa'), $t('PDF'), $t('Tekst z ekranu'), $t('Nagrywanie ekranu'), $t('Porządki na dysku'), $t('Mini widget'), $t('Zrzuty ekranu'), $t('Kolory'), $t('Automatyzacje')], X = {}, sg = (k, st, arr, w, f) => ({ [k]: pick(arr, s[st], f || ((i) => set({ [st]: i }))), [k + 'X']: s[st] * w });
    for (let i = 0; i < N.length; i++) { X['zp' + i] = ten === i; X['zn' + i] = { on: ten === i ? 'page' : 'false', c: ten === i ? 'var(--gff)' : 'var(--gb4)', i: ten === i ? (s.scr === 'ekr' ? 'var(--ekr)' : 'var(--lim)') : 'var(--ga8)', go: () => { if (ten !== i) this.setState({ [s.scr === 'ekr' ? 'ei' : 'zi']: i, zv: s.zv + 1 }, () => this.zWejscie()); } }; }
    X.zny = Math.max(0, L0.indexOf(ten)) * 52; X.zk = 'se' + s.zv % 2; X.zsub = [$t('Możesz pisać na klawiaturze'), $t('9 kategorii'), s.tmr ? $t('Minutnik odlicza w tle') : $t('Minutnik, stoper i alarmy'), $t('Liczy podczas pisania'), $t('Liczby i pozycje z listy'), $t('Tworzenie i odczyt'), $t('Mierzy wszystko, co widać na ekranie'), $t('Oryginalne pliki zostają bez zmian'), $t('Kopiuje napisy, których nie da się zaznaczyć'), $t('Film z tego, co robisz na komputerze'), $t('Do Kosza trafia tylko to, co potwierdzisz'), $t('Zawsze pod ręką, nad innymi oknami'), $t('Obrazy zostają na tym komputerze'), $t('Kolor z dowolnego miejsca na ekranie'), $t('Działają w tle, także przy zamkniętym oknie')][ten];
    X.DZ = { b: s.over ? 'var(--blu)' : 'var(--g4a)', g: s.over ? 'var(--tbl)' : 'transparent' };
    if (ten > 6) Object.assign(X, [() => this.pdVals(), () => this.ocVals(), () => this.ngVals(), () => this.poVals(), () => this.miVals(), () => this.zrVals(), () => this.kwVals(), () => this.atVals()][ten - 7]());
    if (ten === 0) {
      const dn = !!s.zdone, pv = !dn && s.zx ? this.zTry(s.zx) : null, simple = /^−?[\d,]*$/.test(s.zx), len = (dn ? s.zdone : s.zx).length, sci = [['sin', 'cos', 'tan'], ['ln', 'log', '√'], ['²', '^', '1/x'], ['(', ')', '!'], ['π', 'e', 'Ans']], bas = [['C', '±', '%', '÷'], ['7', '8', '9', '×'], ['4', '5', '6', '−'], ['1', '2', '3', '+'], ['⌫', '0', ',', '=']], lb = { '²': 'x²', '^': 'xʸ', '!': 'n!', Ans: $t('Ost.') }, al = { '⌫': $t('Usuń znak'), C: $t('Wyczyść'), '±': $t('Zmień znak'), '÷': $t('Podziel'), '×': $t('Pomnóż'), '−': $t('Odejmij'), '+': $t('Dodaj'), '=': $t('Oblicz'), '√': $t('Pierwiastek'), Ans: $t('Ostatni wynik') };
      const g = (x) => x.replace(/\d+(?=,|\D|$)/g, (m, o, t) => t[o - 1] === ',' ? m : m.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'));
      Object.assign(X, sg('zmo', 'zmi', [$t('Zwykły'), $t('Naukowy')], 104, (i) => set({ zsc: !!i })), sg('zdeg', 'zdgi', [$t('Stopnie'), $t('Radiany')], 84, (i) => set({ zdg: !i })), { zmoX: s.zsc ? 104 : 0, zdegX: s.zdg === false ? 84 : 0, zdo: s.zsc ? 1 : 0 });
      X.zmo = pick([$t('Zwykły'), $t('Naukowy')], s.zsc ? 1 : 0, (i) => set({ zsc: !!i })); X.zdeg = pick([$t('Stopnie'), $t('Radiany')], s.zdg === false ? 1 : 0, (i) => set({ zdg: !i }));
      const bg = (n) => n > 34 ? 26 : n > 22 ? 34 : n > 13 ? 44 : 60;
      Object.assign(X, { zxs: ulamek(dn ? g(s.zx) + ' =' : g(s.zx) || '0'), zrs: ulamek(dn ? g(s.zdone) : pv !== null && !simple ? '= ' + this.zFmt(pv) : ''), zf1: dn ? 20 : bg(len), zw1: dn ? 400 : 600, zc1: dn || !s.zx ? 'var(--ga0)' : 'var(--gf5)', zf2: dn ? bg(len) : 26, zw2: dn ? 600 : 400, zc2: dn ? 'var(--gf5)' : 'var(--ga0)', zcr: dn ? 'none' : 'inline-block', zsh: s.zerr2 ? 's' + s.zerr2 % 2 : '', zcol: s.zsc ? 7 : 4,
        zks: bas.flatMap((r, i) => [...(s.zsc ? sci[i] : []), ...r]).map((k) => ({ t: ulamek(lb[k] || k), a: al[k] || lb[k] || k, go: () => this.zKey(k), b: this.apl() && /^[÷×−+=]$/.test(k) ? '#ee7f00' : k === '=' ? 'var(--ac)' : /^[\d,⌫]$/.test(k) ? 'var(--g2a)' : /^[C±%÷×−+]$/.test(k) ? 'var(--g33)' : 'var(--g1f)', c: k === '=' || (this.apl() && /^[÷×−+]$/.test(k)) ? '#ffffff' : /^[÷×−+]$/.test(k) ? 'var(--blu2)' : 'var(--gf5)', f: /^[\d,=÷×−+]$/.test(k) ? 24 : 18 })),
        zhl: s.zh.map((q) => ({ x: ulamek(g(q.x)), r: ulamek(q.r), k: 'nb hdr' + (q.nw ? ' nf' : ''), go: () => set({ zx: s.zdone || !s.zx ? q.r.replace(/\u00a0/g, '') : s.zx + q.r.replace(/\u00a0/g, ''), zdone: '' }) })), zhe: s.zh.length ? 'none' : 'block', zhc: () => set({ zh: [] }) });
    }
    if (ten === 1) {
      const U = this.uSet(), [cn, L] = U[s.uc], v = Number(s.uv.replace(/\s/g, '').replace(',', '.')), ok = s.uv.trim() && !isNaN(v), ot = ok ? ulamek(this.uFmt(this.uCon(s.uc, v, s.uf, s.ug), s.uc)) : '–';
      Object.assign(X, { ucs: U.map((c, i) => ({ t: c[0], on: i === s.uc ? 'true' : 'false', b: i === s.uc ? 'var(--ac)' : 'var(--g22)', c: i === s.uc ? '#ffffff' : 'var(--gd6)', go: () => set({ uc: i, uf: c[2] ?? 2, ug: c[3] ?? 5, ulv: (s.ulv || 0) + 1 }) })), uop: L.map((q, i) => ({ v: String(i), t: q[0] + ', ' + q[2] })), uau: String(s.uf), ubu: String(s.ug), uas: (v) => set({ uf: +v }), ubs: (v) => set({ ug: +v }),
        uv: s.uv, uset: (e) => set({ uv: e.target.value.replace(/[^\d,.\s-]/g, '').slice(0, 14) }), uswp: () => set({ uf: s.ug, ug: s.uf, urt: s.urt + 180, uv: ok ? ot.replace(/\u00a0/g, '').replace('−', '-') : s.uv }), urt: s.urt, uout: this.digs('uout', ot + ' '), ulk: 'se' + (s.ulv || 0) % 2, unt: s.uc === 8 ? (s.kur ? $t`Średnie kursy NBP z ${data(new Date(s.kur.d + 'T12:00'), { day: 'numeric', month: 'numeric', year: 'numeric' })}` : s.kue || $t('Pobieram kursy NBP')) : ok ? $t`${s.uv} ${L[s.uf][0]} to` : '',
        uls: L.map((q, i) => ({ u: q[0], n: q[2], v: ok ? ulamek(this.uFmt(this.uCon(s.uc, v, s.uf, i), s.uc)) : '–', go: () => set({ ug: i }), i })).filter((q) => q.i !== s.uf && q.i !== s.ug) });
    }
    if (ten === 2) {
      const p2 = (n) => String(n).padStart(2, '0'), l = s.tml, tx = l >= 3600 ? Math.floor(l / 3600) + ':' + p2(Math.floor(l / 60) % 60) + ':' + p2(l % 60) : p2(Math.floor(l / 60)) + ':' + p2(l % 60), idle = !s.tmr && l === s.tmT, mm = Math.round(s.tmT / 60), sm = (m) => { m = Math.max(1, Math.min(120, Math.round(m))); set({ tmT: m * 60, tml: m * 60, tmr: false, tmf: false }); }, sw = s.swr ? s.swa + Date.now() - s.sws : s.swa, Lp = s.swl, mn = Math.min(...Lp), mxl = Math.max(...Lp);
      const DN = [$t('Pn'), $t('Wt'), $t('Śr'), $t('Cz'), $t('Pt'), $t('So'), $t('Nd')], DA = [...DNI.slice(1), DNI[0]], now = Date.now(); const nx = s.als.reduce((q, a) => { const t = a.on ? this.alNast(a, Date.now()) : null; return t && (!q || t < q) ? t : q; }, null); const nd = nx && Math.ceil((nx - now) / 60000);
      Object.assign(X, sg('ctb', 'ct', [$t('Minutnik'), $t('Stoper'), $t('Alarmy')], 116, (i) => { if (i !== s.ct) set({ ct: i, ctv: s.ctv + 1 }); }), { ct0: s.ct === 0, ct1: s.ct === 1, ct2: s.ct === 2, ctk: 'se' + s.ctv % 2,
        tmd: this.digs('tmd', tx), tmRef: this.tmRef, tmck: s.tmr ? 'tmc' : 'tmc tmw', tmcol: s.tmf || l === 0 ? 'var(--tea)' : 'var(--ac)', tms: s.tmr ? $t`Koniec o ${godzina(s.tme)}` : l === 0 ? $t('Czas minął') : idle ? $t('Gotowy do startu') : $t('Wstrzymany'), tmk: s.tmf ? 'tmf' : '', tmL: s.tmr ? $t('Pauza') : l === 0 || idle ? $t('Start') : $t('Wznów'), tmGo: () => this.tmGo(), tmRe: () => { set({ tmr: false, tml: s.tmT, tmf: false }); this.later(() => this.budzikUstaw(), 0); },
        tmeo: s.tmr ? .25 : 1, tmep: s.tmr ? 'none' : 'auto', tmm: mm, trx: -(s.tdr ? s.tdv : mm) * 14, trcl: s.tdr ? '' : 'trg', tmpr: [1, 5, 10, 15, 25, 45].map((m) => ({ t: $t`${m} min`, b: mm === m ? 'var(--g33)' : 'var(--g22)', c: mm === m ? 'var(--gff)' : 'var(--gc8)', go: () => sm(m) })),
        trd: (e) => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); this.trz = r.width / e.currentTarget.offsetWidth || 1; this.trS = { x: e.clientX, v: mm, l: e.clientX, t: performance.now(), s: 0 }; set({ tdr: true, tdv: mm, tmr: false }); },
        trmv: (e) => { const q = this.trS; if (!q) return; const t = performance.now(); q.s = .6 * q.s + .4 * ((e.clientX - q.l) / this.trz / Math.max(1, t - q.t)); q.l = e.clientX; q.t = t; let v = q.v - (e.clientX - q.x) / this.trz / 14; v = v < 1 ? 1 - (1 - v) * .35 : v > 120 ? 120 + (v - 120) * .35 : v; const m = Math.max(1, Math.min(120, Math.round(v))); set({ tdv: v, tmT: m * 60, tml: m * 60 }); },
        tru: () => { const q = this.trS; if (!q) return; this.trS = null; const fl = performance.now() - q.t < 60 ? q.s * 140 / 14 : 0; set({ tdr: false }); sm(s.tdv - fl); }, trk: (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key]; if (d) { e.preventDefault(); sm(mm + d); } },
        swRef: this.swRef, swL: s.swr ? $t('Stop') : s.swa ? $t('Wznów') : $t('Start'), swGo: () => this.swGo(), swL2: s.swr ? $t('Okrążenie') : $t('Wyzeruj'), swLap: () => { if (s.swr) { const tot = s.swa + Date.now() - s.sws, pr = s.swl.reduce((a, b) => a + b, 0); set({ swl: [tot - pr, ...s.swl] }); } else { set({ swa: 0, swl: [] }); if (this.swE) this.swE.textContent = this.swF(0); } }, swe: Lp.length ? 'none' : 'block',
        swls: Lp.map((q, i) => ({ i: Lp.length - i, t: this.swF(q), w: q / mxl * 100, c: Lp.length > 1 && q === mn ? 'var(--tea)' : Lp.length > 1 && q === mxl ? 'var(--org)' : 'var(--blu)', m: Lp.length > 1 && q === mn ? $t('najszybsze') : Lp.length > 1 && q === mxl ? $t('najwolniejsze') : '' })),
        alnx: nx ? $t`Najbliższy alarm zadzwoni za ${nd >= 1440 ? Math.floor(nd / 1440) + (nd < 2880 ? $t(' dzień ') : $t(' dni ')) : ''}${nd >= 60 ? $t`${Math.floor(nd / 60) % 24} godz. ` : ''}${nd % 60} min` : s.als.length ? $t('Wszystkie alarmy są wyłączone') : $t('Nie masz jeszcze alarmów'), alle: $t('Alarmy dzwonią, gdy Heciek Tools działa, także w tle.'), alls: s.als.map((a) => { const up = (o) => set({ als: s.als.map((q) => q.id === a.id ? { ...q, ...o } : q) }); return { h: a.h, n: a.n, o: a.on ? 1 : .5, on: a.on ? 'true' : 'false', b: a.on ? 'var(--ac)' : 'var(--g3a)', x: a.on ? 20 : 0, go: () => up({ on: !a.on }), del: () => { set({ als: s.als.filter((q) => q.id !== a.id) }); this.say($t`Usunięto alarm ${a.h}`); }, ds: DN.map((t, i) => ({ t, a: DA[i], on: a.d[i] ? 'true' : 'false', b: a.d[i] ? 'var(--g33)' : 'transparent', c: a.d[i] ? 'var(--gff)' : 'var(--ga0)', go: () => up({ d: a.d.map((q, j) => j === i ? 1 - q : q) }) })) }; }),
        alh: s.alh, alhS: (e) => { let v = e.target.value.replace(/[^\d:]/g, ''); if (/^\d{3,4}$/.test(v)) v = v.slice(0, 2) + ':' + v.slice(2); set({ alh: v.slice(0, 5) }); }, aln: s.aln, alnS: (e) => set({ aln: e.target.value }), aladd: () => this.alAdd(), alkey: (e) => { if (e.key === 'Enter') this.alAdd(); } });
    }
    if (ten === 3) {
      const T = s.ctx, w = T.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) || [], sen = (T.match(/[^.!?…]+(?:[.!?…]+|$)/g) || []).filter((q) => /[\p{L}\p{N}]/u.test(q)).length, n = [...T].length, pol = /[^\x00-\x7f]/.test(T), tm = (q) => { const c = Math.ceil(w.length / q * 60); return !w.length ? '0 s' : c < 60 ? c + ' s' : $t`${Math.floor(c / 60)} min ${c % 60 ? c % 60 + ' s' : ''}`; }, F = {}; w.forEach((q) => { const k = q.toLowerCase(); if (k.length > 3) F[k] = (F[k] || 0) + 1; });
      Object.assign(X, { ctx: T, ctS: (e) => set({ ctx: e.target.value }), ctC: () => this.skopiuj(T, $t('Skopiowano tekst')), ctX: () => set({ ctx: '' }), ctP: () => wolaj('schowek', { tekst: null }).then((q) => set({ ctx: q })).catch((e) => this.sayZle(blad(e))), ct_z: this.digs('ct_z', String(n)), ct_s: this.digs('ct_s', String(w.length)), ct_b: this.digs('ct_b', String([...T.replace(/\s/g, '')].length)), ct_n: this.digs('ct_n', String(sen)), ct_r: this.digs('ct_r', tm(220)), ct_m: this.digs('ct_m', tm(135)),
        ctl: [[$t('Post na X'), 280], [$t('Opis strony w Google'), 160], [pol ? $t('SMS z polskimi znakami') : 'SMS', pol ? 70 : 160]].map(([a, m]) => ({ n: a, t: n > m ? $t`o ${n - m} za dużo` : $t`zostało ${m - n}`, w: Math.min(100, n / m * 100), c: n > m ? 'var(--red)' : n > m * .9 ? 'var(--org)' : 'var(--tea)', c2: n > m ? 'var(--red)' : 'var(--ga0)' })), ctw: Object.entries(F).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 5).map(([a, b]) => ({ w: a, n: b })) });
    }
    if (ten === 4) {
      const a = Number(s.ra), b = Number(s.rb), R = s.rgo ? s.rsh || s.rout : s.rout, rk = R.length || s.rn2, rz = rk > 16 ? 54 : rk > 10 ? 64 : rk > 6 ? 78 : 96, L = this.rlA(); X.rlt = s.rl;
      Object.assign(X, sg('rtb', 'rt', [$t('Liczby'), $t('Z listy')], 116, (i) => { if (i !== s.rt) set({ rt: i, rtv: s.rtv + 1 }); }), { rtx0: s.rt === 0, rtx1: s.rt === 1, rtk: 'se' + s.rtv % 2, rz: { w: rz, p: Math.round(rz * .2), r: Math.round(rz * .3), f: Math.round(rz * .42) }, rol: !R.length ? Array.from({ length: s.rn2 }, () => ({ v: '?', b: 'var(--g26)', c: 'var(--g7a)', k: 'q' })) : R.map((v, i) => { const st = !s.rgo || performance.now() - s.rgo > 420 + i * 90; return { v: this.zFmt(v), b: st ? 'var(--ac)' : 'var(--g2a)', c: st ? 'var(--gff)' : 'var(--ga0)', k: 'q ' + (st && this.used2 ? 'pop' : '') }; }),
        ra: s.ra, rb: s.rb, raS: (e) => set({ ra: e.target.value.replace(/[^\d-]/g, '').slice(0, 7), rmsg: '' }), rbS: (e) => set({ rb: e.target.value.replace(/[^\d-]/g, '').slice(0, 7), rmsg: '' }), rnd: this.digs('rnd', String(s.rn2)), rnm: () => set({ rn2: Math.max(1, s.rn2 - 1), rmsg: '' }), rnp: () => set({ rn2: Math.min(24, s.rn2 + 1), rmsg: '' }), rmsg: s.rmsg || '',
        ru: s.ru, ruT: () => set({ ru: !s.ru }), ruB: s.ru ? 'var(--ac)' : 'var(--g3a)', ruX: s.ru ? 20 : 0, rso: s.rs, rsoT: () => set({ rs: !s.rs }), rsoB: s.rs ? 'var(--ac)' : 'var(--g3a)', rsoX: s.rs ? 20 : 0, rhl: s.rh.slice(0, 2).map((q) => ({ t: q.join(', ') })), rhd: s.rh.length ? 'flex' : 'none', rcpy: () => (s.rout.length ? this.skopiuj(s.rout.join(', '), $t('Skopiowano liczby')) : this.say($t('Najpierw wylosuj liczby'))),
        rgoF: () => { if (s.ra === '' || s.rb === '' || isNaN(a) || isNaN(b)) return set({ rmsg: $t('Podaj obie liczby') }); const lo = Math.min(a, b), hi = Math.max(a, b), m = hi - lo + 1; if (s.ru && m < s.rn2) return set({ rmsg: $t`W tym zakresie są tylko ${m} różne liczby` }); const o = []; while (o.length < s.rn2) { const v = lo + this.rnd(m); if (!s.ru || !o.includes(v)) o.push(v); } if (s.rs) o.sort((q, z) => q - z); this.used2 = true; set({ rout: o, rlo: lo, rhi: hi, rgo: !this.spokoj() ? performance.now() : 0, rh: s.rout.length ? [s.rout, ...s.rh].slice(0, 5) : [], rmsg: '' }); },
        rlS: (e) => set({ rl: e.target.value, rw: -1, rwd: false, rwk: 0 }), rll: L.map((n, i) => ({ n, b: i === s.rw ? s.rwd ? 'var(--ac)' : 'var(--g4a)' : 'var(--g22)', c: i === s.rw ? s.rwd ? '#ffffff' : 'var(--gf5)' : 'var(--gd6)', t: i === s.rw && s.rwd ? 'scale(1.12)' : 'scale(1)' })), rwn: s.rwd ? L[s.rw] || '' : '', rwg: () => { if (L.length < 2) return this.say($t('Wpisz co najmniej dwie pozycje')); this.rwF = this.rnd(L.length); this.rwT = 0; if (!this.spokoj()) set({ rwk: performance.now(), rwd: false, rw: Math.max(0, s.rw) }); else set({ rw: this.rwF, rwd: true }); } });
    }
    if (ten === 5) {
      const QC = [[$t('Czarny'), '#101318'], [$t('Niebieski'), '#1A4CFC'], [$t('Zielony'), '#0B6B55'], [$t('Bordowy'), '#8E2140'], [$t('Fioletowy'), '#4B2FA0']], esc = (x) => x.replace(/([\\;,:"])/g, '\\$1'), val = s.qk === 2 ? (s.qs ? 'WIFI:T:' + (s.qp ? 'WPA' : 'nopass') + ';S:' + esc(s.qs) + ';' + (s.qp ? 'P:' + esc(s.qp) + ';' : '') + ';' : '') : s.qk === 1 ? s.qv3 : s.qv2, q = this.qrPath(val), was = this.qrT;
      const ex = this.qrE = this.qrE || (() => { const c = this.qrC; this.qrT = null; const e = this.qrPath('Heciek Tools'); this.qrC = c; this.qrT = was; return e; })();
      const adr = /^https:\/\/\S+$/i.test(s.qres.trim());
      Object.assign(X, sg('qtb', 'qt', [$t('Utwórz'), $t('Odczytaj')], 116, (i) => { if (i !== s.qt) set({ qt: i, qtv: s.qtv + 1 }); }), sg('qks', 'qk', [$t('Adres'), $t('Tekst'), 'Wi-Fi'], 116), { qt0: s.qt === 0, qt1: s.qt === 1, qtk: 'se' + s.qtv % 2, qw0: s.qk < 2, qw1: s.qk === 2, qll2: s.qk ? $t('Treść') : $t('Adres strony'), qph: s.qk ? $t('Wpisz dowolny tekst') : 'https://', qtx: s.qk === 1 ? s.qv3 : s.qv2, qtS: (e) => set({ [s.qk === 1 ? 'qv3' : 'qv2']: e.target.value }), qsv: s.qs, qsS: (e) => set({ qs: e.target.value }), qpv: s.qp, qpS: (e) => set({ qp: e.target.value }),
        qcs: QC.map(([n, c], i) => ({ n, c, on: i === s.qc2 ? 'true' : 'false', o: i === s.qc2 ? 1 : 0, t: i === s.qc2 ? 'scale(1.15)' : 'scale(1)', go: () => set({ qc2: i }) })), qrdp: q.d, qrvb: '0 0 ' + q.n + ' ' + q.n, qrcol: QC[s.qc2][1], qrk: '', qinf: !val ? $t('Wpisz treść, a kod pojawi się od razu') : !q.ok ? $t('Tekst jest za długi na jeden kod') : $t('Kod działa. Zeskanuj go telefonem.'), qsave: () => this.qZapisz(q, QC[s.qc2][1], false), qsvg: () => this.qZapisz(q, QC[s.qc2][1], true), qcopy: () => (val ? this.skopiuj(val, $t('Skopiowano treść kodu')) : this.say($t('Najpierw wpisz treść kodu'))),
        qexp: ex.d, qexv: '0 0 ' + ex.n + ' ' + ex.n, qim: s.qim, qimd: s.qim ? 'block' : 'none', qexd: s.qim ? 'none' : 'block', qwyb: () => this.qWybierz(), qtyp: adr ? $t('Odczytano adres strony') : /^WIFI:/i.test(s.qres) ? $t('Odczytano dane sieci Wi-Fi') : $t('Odczytano tekst'), qopd: adr ? 'flex' : 'none', qop: () => wolaj('otworz_strone', { url: s.qres.trim() }).catch((e) => this.sayZle(blad(e))), qio: s.qrd ? 1 : .18, qsl: s.qrd === 1 ? 'qsc' : '', qslo: s.qrd === 1 ? 1 : 0, qro: s.qrd === 2 ? 1 : 0, qrt2: s.qrd === 2 ? 'translateY(0px)' : 'translateY(14px)', qres: s.qres, qrc: () => this.skopiuj(s.qres), qmsg: s.qmsg, qzb: s.over ? 'var(--blu)' : 'var(--g4a)', qzg: s.over ? 'var(--tbl)' : 'transparent', qzt: s.over ? $t('Upuść tutaj') : $t('Upuść tu obraz z kodem QR') });
    }
    if (ten === 6) {
      const U = [[1, 'px', 10, 5, 100], [37.795, 'cm', 3.7795, 5, 1], [96, $t('cala'), 12, 4, 1]][s.lu], len = s.lv2 ? 420 : 640, V = s.lv2; let a = '', b = ''; const lt = []; for (let i = 0; i * U[2] <= len - 8; i++) { const p = (4 + i * U[2]).toFixed(1), big = i % 10 === 0 && s.lu < 2 || s.lu === 2 && i % 8 === 0, md = i % U[3] === 0, L = big ? 24 : md ? 17 : 10, seg = V ? 'M0 ' + p + 'H' + L : 'M' + p + ' 0V' + L; if (big) { b += seg; if (i) lt.push(V ? { x: 38, y: +p, t: s.lu ? i / (s.lu === 1 ? 10 : 8) : i * 10 } : { x: +p, y: 35, t: s.lu ? i / (s.lu === 1 ? 10 : 8) : i * 10 }); } else a += seg; }
      const f = (v) => s.lu ? pl((v / U[0]).toFixed(s.lu === 1 ? 1 : 2)) + ' ' + (s.lu === 1 ? 'cm' : $t('cala')) : Math.round(v) + ' px', M = s.lm, mb = M ? { x: Math.min(M.x, M.a), y: Math.min(M.y, M.b), w: Math.abs(M.a - M.x), h: Math.abs(M.b - M.y) } : { x: 0, y: 0, w: 0, h: 0 }; mb.t = f(mb.w) + ' × ' + f(mb.h); const c = s.lc;
      Object.assign(X, sg('lus', 'lu', [$t('Piksele'), $t('Centymetry'), $t('Cale')], 88), { lsRef: this.lsRef, lrot: () => set({ lv2: !V, lx2: V ? 150 : 90, ly2: V ? 128 : 40, lc: null }), lop: s.lo2, lopS: (e) => set({ lo2: +e.target.value }), lro: s.lo2 / 100, lrx: s.lx2, lry: s.ly2, lrw: V ? 74 : len, lrh: V ? len : 74, lt1: a, lt2: b, ltl: lt, lmv: M && mb.w + mb.h > 6 ? 'block' : 'none', lmb: mb, lshow: () => wolaj('linijka', { krycie: s.lo2 / 100, obszar: false }).catch((e) => this.sayZle(blad(e))), lobsz: () => wolaj('linijka', { krycie: 1, obszar: true }).catch((e) => this.sayZle(blad(e))),
        lcp: c === null ? '' : V ? 'M0 ' + c + 'H74' : 'M' + c + ' 0V74', lcd: c === null ? 'none' : 'grid', lct: c === null ? '' : f(Math.max(0, c - 4)), lcx: V ? 6 : Math.max(4, Math.min(len - 76, (c || 0) + 6)), lcy: V ? Math.min(len - 32, (c || 0) + 5) : 44,
        lpd: (e) => { const p = this.lPos(e); try { this.lsE.setPointerCapture(e.pointerId); } catch (x) {} if (p.x >= s.lx2 && p.x <= s.lx2 + (V ? 74 : len) && p.y >= s.ly2 && p.y <= s.ly2 + (V ? len : 74)) this.lD = { r: 1, x: p.x - s.lx2, y: p.y - s.ly2 }; else { this.lD = { r: 0 }; set({ lm: { x: p.x, y: p.y, a: p.x, b: p.y } }); } },
        lpm: (e) => { const p = this.lPos(e), d = this.lD; if (d && d.r) set({ lx2: Math.round(Math.max(-40, Math.min(p.w - (V ? 34 : len - 60), p.x - d.x))), ly2: Math.round(Math.max(-20, Math.min(p.h - (V ? len - 60 : 40), p.y - d.y))) }); else if (d) set({ lm: { ...this.state.lm, a: Math.max(0, Math.min(p.w, p.x)), b: Math.max(0, Math.min(p.h, p.y)) } }); else { const q = V ? p.y - s.ly2 : p.x - s.lx2; set({ lc: q > 4 && q < len - 4 ? Math.round(q) : null }); } }, lpu: () => { this.lD = null; }, lpl: () => { if (!this.lD) set({ lc: null }); } });
    }
    return X;
  },
  alAdd() { const s = this.state; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.alh)) return this.say($t('Wpisz godzinę, na przykład 07:30')); this.setState({ als: [...s.als, { id: Date.now(), h: s.alh, n: s.aln.trim() || $t('Alarm'), d: [0, 0, 0, 0, 0, 0, 0], on: true }].sort((a, b) => a.h < b.h ? -1 : 1), aln: '' }); this.say($t`Dodano alarm na ${s.alh}`); },
};
