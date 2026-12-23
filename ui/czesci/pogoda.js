// Pogoda z Open-Meteo: ekran Pogoda i widget na Pulpicie.
import { wolaj } from '../most.js';
import { L } from './lucide.js';
import { ile, pl, DNI, dzMies, dzPelny } from './liczby.js';
import { $t, naJezyk, jezyk } from './jezyk.js';

export const klucz = (m) => m.la.toFixed(2) + ',' + m.lo.toFixed(2);
// Kod pogody WMO zamieniony na obrazek i opis.
// Opisy zostają tu po polsku, bo reszta kodu je porównuje. Tłumaczy je dopiero weaPom.
const N = (x) => x;
function kod(k) {
  if (k === 0) return ['s', ''];
  if (k === 1) return ['s', N('Prawie bezchmurnie')];
  if (k === 2) return ['p', ''];
  if (k === 3) return ['c', ''];
  if (k === 45 || k === 48) return ['c', N('Mgła')];
  if (k >= 51 && k <= 57) return ['r', N('Mżawka')];
  if (k === 66 || k === 67) return ['r', N('Marznący deszcz')];
  if (k >= 61 && k <= 65) return ['r', [N('Słaby deszcz'), N('Deszcz'), N('Mocny deszcz')][(k - 61) >> 1]];
  if (k >= 80 && k <= 82) return ['r', N('Przelotny deszcz')];
  if (k >= 71 && k <= 75) return ['n', [N('Słaby śnieg'), N('Śnieg'), N('Mocny śnieg')][(k - 71) >> 1]];
  if (k === 77 || k === 85 || k === 86) return ['n', N('Przelotny śnieg')];
  if (k >= 96) return ['t', N('Burza z gradem')];
  if (k >= 95) return ['t', N('Burza')];
  return ['c', ''];
}
let OPIS;
naJezyk(() => { OPIS = { s: $t('Słonecznie'), m: $t('Bezchmurnie'), p: $t('Częściowe zachmurzenie'), q: $t('Częściowe zachmurzenie'), c: $t('Pochmurno'), r: $t('Deszcz'), n: $t('Śnieg'), t: $t('Burza') }; });
// Znaki pogody na widget Pulpitu i mini widget.
export const IKONY = { s: L['sun'], m: L['moon'], c: L['cloud'], p: L['cloud-sun'], q: L['cloud-moon'], r: L['cloud-rain'], n: L['cloud-snow'], t: L['cloud-lightning'], g: L['cloud-fog'] };
let KIERUNKI;
naJezyk(() => { KIERUNKI = [$t('w niedzielę'), $t('w poniedziałek'), $t('we wtorek'), $t('w środę'), $t('w czwartek'), $t('w piątek'), $t('w sobotę')]; });
const godz = (t) => { const [g, m] = t.slice(11).split(':'); return +g + m / 60; };
const zegar = (t) => t.slice(11).replace(/^0/, '');

// Pierwsze miasto dla nowej osoby. Resztę dodaje sama.
export const STOLICE = {
  pl: { n: 'Warszawa', k: 'Polska', la: 52.23, lo: 21.01 }, en: { n: 'London', k: 'United Kingdom', la: 51.51, lo: -0.13 }, de: { n: 'Berlin', k: 'Deutschland', la: 52.52, lo: 13.41 }, es: { n: 'Madrid', k: 'España', la: 40.42, lo: -3.7 },
  fr: { n: 'Paris', k: 'France', la: 48.85, lo: 2.35 }, ja: { n: '東京', k: '日本', la: 35.68, lo: 139.69 }, zh: { n: '北京', k: '中国', la: 39.91, lo: 116.4 }, cs: { n: 'Praha', k: 'Česko', la: 50.09, lo: 14.42 },
};

export const pogoda = {
  weaDef() {
    this.skW = {}; this.szDef();
    // Po wyjściu z ekranu gotowe warstwy nieba oddają pamięć.
    this.skRef = (e) => { this.skW.c = e; if (!e) this.skW.W = null; };
    this.wbRef = (e) => { this.wb = e; }; this.waRef = (e) => { this.wa = e; }; this.wpRef = (e) => { this.wkr = e; };
    return { mia: [{ ...STOLICE[jezyk] }], wdane: {}, wc: 0, wh: 0, wd: 0, wm: 0, wq: '', wzn: null, whv: -1, hwo: false, wbl: '' };
  },
  weaInit() { const s = this.state; if (!s.mia.length) s.mia = this.weaDef().mia; s.wh = Math.min(s.wh, s.mia.length - 1); s.wc = s.wh; this.weaLicz(); },

  /* ---------- pobieranie danych ---------- */
  // Zostawiamy tylko te liczby, które widać na ekranie.
  async weaPobierz(m) {
    const u = 'latitude=' + m.la + '&longitude=' + m.lo + '&timezone=auto';
    const [a, b] = await Promise.all([
      wolaj('pobierz_tekst', { url: 'https://api.open-meteo.com/v1/forecast?' + u + '&forecast_days=7&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m,is_day,relative_humidity_2m,pressure_msl&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max,wind_direction_10m_dominant' }),
      wolaj('pobierz_tekst', { url: 'https://air-quality-api.open-meteo.com/v1/air-quality?' + u + '&current=european_aqi' }).catch(() => 'null'),
    ]);
    const j = JSON.parse(a), q = JSON.parse(b), H = j.hourly, D = j.daily, c = (l) => l.map((x) => Math.round(x ?? 0)), d = (l) => l.map((x) => Math.round((x ?? 0) * 10) / 10);
    return { t: Date.now(), off: j.utc_offset_seconds, H: [d(H.temperature_2m), d(H.apparent_temperature), c(H.precipitation_probability), c(H.weather_code), c(H.wind_speed_10m), c(H.is_day), c(H.relative_humidity_2m), c(H.pressure_msl)], D: D.time.map((t, i) => [t, D.weather_code[i], Math.round(D.temperature_2m_max[i]), Math.round(D.temperature_2m_min[i]), D.sunrise[i], D.sunset[i], D.precipitation_probability_max[i] || 0, Math.round(D.wind_speed_10m_max[i]), D.wind_direction_10m_dominant[i] || 0]), C: [j.current.temperature_2m, j.current.apparent_temperature, j.current.weather_code, j.current.wind_speed_10m], ai: q && q.current ? q.current.european_aqi : null };
  },
  // Odświeża prognozę, gdy jest starsza niż ustawiony odstęp.
  weaTik(odrazu) {
    const s = this.state, t = Date.now();
    if (this.weM !== Math.floor(t / 60000)) { this.weM = Math.floor(t / 60000); this.weaLicz(); if (s.scr === 'wea' || s.scr === 'home') this.setState({}); }
    if (this.weP || (s.scr !== 'wea' && (s.scr !== 'home' || !this.widac('wea'))) || (!odrazu && t < (this.weN || 0))) return;
    const co = [15, 30, 60][s.rf] * 60000, L = s.mia.filter((m, i) => (s.scr === 'wea' || i === s.wh) && !((s.wdane[klucz(m)] || {}).t > t - co));
    if (!L.length) return;
    this.weP = true;
    Promise.all(L.map((m) => this.weaPobierz(m).then((x) => [klucz(m), x]))).then((n) => {
      const zyje = new Set(this.state.mia.map(klucz)), w = Object.fromEntries([...Object.entries(this.state.wdane), ...n].filter(([k]) => zyje.has(k)));
      this.state.wdane = w; this.weaLicz(); this.zapisz('pogoda'); this.setState({ wbl: '' }); this.weN = 0;
    }).catch((e) => { this.weN = Date.now() + 60000; this.setState({ wbl: String(e.message ? $t('Nie udało się odczytać prognozy') : e) }); }).finally(() => { this.weP = false; });
  },
  weaLicz() { this.cities = this.state.mia.map((m) => this.weaMiasto(m, this.state.wdane[klucz(m)])); },
  weaMiasto(m, x) {
    const pusty = { n: m.n, k: m.k, brak: true, h: 12, g: 12, r: 7, s: 17, sr: '–', ss: '–', ai: null, H: null, d: Array.from({ length: 7 }, (_, i) => ({ c: 'c', o: '', b: 0, a: 0, r: 0, w: 0, wd: 0, t: new Date(Date.now() + i * 864e5) })) };
    if (!x) return pusty;
    const l = new Date(Date.now() + x.off * 1000), ile2 = Math.round((Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()) - Date.parse(x.D[0][0] + 'T00:00Z')) / 864e5);
    if (ile2 < 0 || ile2 > 4) return pusty;
    const D = x.D.slice(ile2), H = x.H.map((a) => a.slice(ile2 * 24)); while (D.length < 7) D.push(D[D.length - 1]);
    const g = l.getUTCHours() + l.getUTCMinutes() / 60;
    return {
      n: m.n, k: m.k, h: l.getUTCHours(), g, r: godz(D[0][4]), s: godz(D[0][5]), sr: zegar(D[0][4]), ss: zegar(D[0][5]), ai: x.ai, H, t: x.t,
      // Świeży pomiar jest dokładniejszy niż godzinowa prognoza.
      C: ile2 === 0 && Date.now() - x.t < 75 * 60000 ? x.C : null,
      d: D.map((q, i) => { const [c, o] = kod(q[1]), dt = new Date(q[0] + 'T12:00'); dt.setDate(dt.getDate() + Math.max(0, i - (x.D.length - ile2 - 1))); return { c, o, b: q[2], a: q[3], r: q[6], w: q[7], wd: q[8], t: dt, r2: godz(q[4]), s2: godz(q[5]), sr: zegar(q[4]), ss: zegar(q[5]) }; }),
    };
  },
  weaHour(c, abs) {
    if (!c.H) return { h: abs % 24, t: 0, f: 0, r: 0, w: 0, k: 'c', o: '' };
    const i = Math.max(0, Math.min(c.H[0].length - 1, abs)), T = c.C && abs === c.h ? c.C : null, [z, o] = kod(T ? T[2] : c.H[3][i]), dzien = c.H[5][i];
    return { h: abs % 24, t: T ? T[0] : c.H[0][i], f: T ? T[1] : c.H[1][i], r: c.H[2][i], w: T ? T[3] : c.H[4][i], k: z === 's' && !dzien ? 'm' : z === 'p' && !dzien ? 'q' : z, o: z === 's' && !dzien ? '' : o };
  },
  weaSet() {
    const s = this.state, c = this.cities[s.wc] || this.cities[0], st = s.wd ? s.wd * 24 : c.h, H = Array.from({ length: 24 }, (_, i) => this.weaHour(c, st + i)), g = ['t', 'r', 'w'][s.wm], v = H.map((x) => x[g]);
    const lo = s.wm ? 0 : Math.min(...v), hi = s.wm === 1 ? 100 : s.wm === 2 ? Math.max(30, ...v) : Math.max(lo + 5, ...v), Y = v.map((x) => 138 - (x - lo) / (hi - lo) * 104);
    return { c, H, v, Y };
  },
  weaDraw(now, still) {
    if (!this.wkr || !this.wa) return;
    const Y = this.weaSet().Y, key = Y.map((y) => Math.round(y)).join();
    if (key !== this.wk) { this.wm = { t: now, a: this.wcu && this.wpe === this.wkr ? this.wcu.slice() : Y.map(() => 138) }; this.wk = key; } else if (this.wpe !== this.wkr) this.wm = { t: now, a: Y.map(() => 138) };
    this.wpe = this.wkr; if (!this.wm) return;
    const p = still ? 1 : Math.max(0, Math.min(1, (now - this.wm.t) / 420)), e = 1 - Math.pow(1 - p, 3), C = this.wcu = Y.map((y, i) => this.wm.a[i] + (y - this.wm.a[i]) * e), X = (i) => (i + .5) * 560 / 24;
    let d = `M0 ${C[0].toFixed(1)}L${X(0).toFixed(1)} ${C[0].toFixed(1)}`; for (let i = 1; i < 24; i++) { const k = 560 / 24 / 3, a = C[i - 1] + (C[i] - C[Math.max(0, i - 2)]) / 6, b = C[i] - (C[Math.min(23, i + 1)] - C[i - 1]) / 6; d += `C${(X(i - 1) + k).toFixed(1)} ${a.toFixed(1)} ${(X(i) - k).toFixed(1)} ${b.toFixed(1)} ${X(i).toFixed(1)} ${C[i].toFixed(1)}`; } d += `L560 ${C[23].toFixed(1)}`;
    this.wkr.setAttribute('d', d); this.wa.setAttribute('d', d + 'L560 150L0 150Z'); if (p === 1) this.wm = null;
  },
  /* ---------- szukanie miast ---------- */
  weaSzukaj(t) {
    this.setState({ wq: t });
    clearTimeout(this.weS); const q = t.trim(), n = (this.weSn = (this.weSn || 0) + 1);
    if (q.length < 2) return this.setState({ wzn: null });
    this.weS = setTimeout(() => {
      wolaj('pobierz_tekst', { url: 'https://geocoding-api.open-meteo.com/v1/search?count=6&language=' + jezyk + '&format=json&name=' + encodeURIComponent(q) })
        .then((x) => { if (n === this.weSn) this.setState({ wzn: (JSON.parse(x).results || []).map((r) => ({ n: r.name, k: [r.admin1, r.country].filter((y, i, a) => y && y !== r.name && a.indexOf(y) === i).join(', '), la: r.latitude, lo: r.longitude })) }); })
        .catch(() => { if (n === this.weSn) this.setState({ wzn: 'blad' }); });
    }, 280);
  },
  weaDodaj(m) {
    const s = this.state, j = s.mia.findIndex((x) => klucz(x) === klucz(m)), mia = j < 0 ? [...s.mia, m] : s.mia;
    s.mia = mia; this.weaLicz();
    this.setState({ mia: mia.slice(), wc: j < 0 ? mia.length - 1 : j, wd: 0, wq: '', wzn: null, whv: -1 }, () => this.weaTik(true));
  },

  weaPom() {
    const s = this.state;
    return { sg: (c, v) => { if (c.brak) return '–'; const r = Math.round(s.tu ? v * 1.8 + 32 : v); return (r < 0 ? '−' + -r : String(r)) + '°'; }, op: (x) => (x.o ? $t(x.o) : OPIS[x.k || x.c]), hh: (h) => h + ':00' };
  },
  weaHomeVals() {
    const s = this.state, C = this.cities, c = C[s.wh] || C[0], { sg, op, hh } = this.weaPom(), n = this.weaHour(c, c.h), o = s.hwo;
    return {
      szRef: this.szRef, szm: (e) => this.szMysz(e), hwik: IKONY[c.brak ? 'c' : n.o === 'Mgła' ? 'g' : n.k], hwsz: s.wsz.wea > 2, hwn: c.n, hwd: this.digs('hwd', sg(c, n.t)), hwds: c.brak ? s.wbl || $t('Pobieram prognozę') : op(n), hwmm: c.brak ? '' : $t`Maks. ${sg(c, c.d[0].b)} Min. ${sg(c, c.d[0].a)}`,
      hwh: c.brak ? [] : Array.from({ length: 5 }, (_, j) => { const x = this.weaHour(c, c.h + j); return { t: j ? hh(x.h) : $t('Teraz'), v: sg(c, x.t), i: IKONY[x.o === 'Mgła' ? 'g' : x.k], o: j ? .78 : 1 }; }),
      hwx: o ? 'true' : 'false', hwm: () => this.setState({ hwo: !o }), hwr: o ? 'rotate(180deg)' : 'rotate(0deg)', hwo: o ? 1 : 0, hwv: o ? 'visible' : 'hidden', hwt: o ? 'translateY(0px)' : 'translateY(-6px)',
      hwl: C.map((x, j) => { const z = this.weaHour(x, x.h); return { n: x.n, t: sg(x, z.t), i: '#w-' + z.k, c: j === s.wh ? 'var(--gff)' : 'var(--gc4)', go: () => { this.setState({ wh: j, hwo: false }); this.later(() => this.weaTik(true), 0); } }; }),
    };
  },
  weaVals() {
    const s = this.state, C = this.cities, { sg, op, hh } = this.weaPom(), wf = (v) => (s.wu ? pl((v / 3.6).toFixed(1)) + ' m/s' : Math.round(v) + ' km/h');
    const { c, H, v, Y } = this.weaSet(), N = this.weaHour(c, c.h), i = s.wd, d = c.d[i], T = s.whv, hz = T >= 0 ? H[T] : null, di = hz ? Math.min(6, Math.floor(((i ? i * 24 : c.h) + T) / 24)) : i, ik = hz ? hz.k : i ? d.c : N.k, w = hz ? hz.w : i ? d.w : N.w, tv = hz ? hz.t : i ? d.b : N.t, pol = this.weaHour(c, i * 24 + 13), fl = hz ? hz.f : i ? pol.f : N.f;
    const nm = c.d.map((x, j) => (j === 0 ? $t('Dzisiaj') : j === 1 ? $t('Jutro') : DNI[x.t.getDay()])), dt = (x) => dzMies(x.t), lo = Math.min(...c.d.map((x) => x.a)), hi = Math.max(lo + 1, ...c.d.map((x) => x.b));
    const go = (j) => { this.setState({ wc: j, wd: 0, whv: -1 }); }, un = [(x) => sg(c, x), (x) => x + '%', wf][s.wm], many = C.length > 1, fd = Array.isArray(s.wzn) ? s.wzn : [], q = s.wq.trim().length > 1 && s.wzn !== null;
    const ph = i ? .5 : (c.g - c.r) / (c.s - c.r), up = ph > 0 && ph < 1, pc = Math.max(0, Math.min(1, ph)), home = s.wh === s.wc, min = c.t ? Math.floor((Date.now() - c.t) / 60000) : 0, hi2 = i * 24 + (i ? 13 : c.h), wil = c.H ? c.H[6][Math.min(c.H[6].length - 1, hi2)] : 0, cis = c.H ? c.H[7][Math.min(c.H[7].length - 1, hi2)] : 0, ai = c.ai == null ? -1 : c.ai <= 40 ? 0 : c.ai <= 60 ? 1 : 2;
    return {
      wup: (s.wbl ? s.wbl + '. ' : '') + (c.brak ? (s.wbl ? '' : s.wbl || $t('Pobieram prognozę')) : $t`Zaktualizowano ${min < 1 ? $t('przed chwilą') : min < 60 ? $t`${min} ${ile(min, 'minutę', 'minuty', 'minut')} temu` : $t('ponad godzinę temu')}, dane: Open-Meteo`),
      wq: s.wq, setWq: (e) => this.weaSzukaj(e.target.value), wkey: (e) => { if (e.key === 'Enter' && fd[0]) this.weaDodaj(fd[0]); if (e.key === 'Escape') this.weaSzukaj(''); }, wsg: fd.map((x) => ({ n: x.n, k: x.k, go: () => this.weaDodaj(x) })), wso: q ? 1 : 0, wsv: q ? 'visible' : 'hidden', wsx: q ? 'true' : 'false', wst: q ? 'translateY(0px)' : 'translateY(-6px)', wno: q && !fd.length ? 'block' : 'none', wnot: s.wzn === 'blad' ? $t('Brak połączenia z internetem') : $t('Nie znaleziono takiego miasta'),
      wcl: C.map((x, j) => { const z = this.weaHour(x, x.h); return { n: x.n, d: x.brak ? s.wbl || $t('Pobieram prognozę') : op(z), t: sg(x, z.t), i: '#w-' + z.k, h: j === s.wh ? 1 : 0, on: j === s.wc ? 'true' : 'false', go: () => go(j) }; }), wy: s.wc * 70,
      wn: c.n, skRef: this.skRef, skm: (e) => { const b = e.currentTarget.getBoundingClientRect(); this.skW.M = (e.clientX - b.left) / b.width * 2 - 1; }, skl: () => { this.skW.M = 0; }, wdt: hz ? nm[di] + ', ' + hh(hz.h) : i ? dzPelny(d.t) : $t`Teraz, ${Math.floor(c.g)}:${String(Math.floor(c.g % 1 * 60 + .001)).padStart(2, '0')}`, wt: this.digs('wt', sg(c, tv)), wds: c.brak ? s.wbl || $t('Pobieram prognozę') : hz ? op(hz) : i ? op(d) : op(N), wfl: $t`Odczuwalna ${sg(c, fl)}`, wmm: $t`Min. ${sg(c, c.d[di].a)} Maks. ${sg(c, c.d[di].b)}`,
      wbg: { s: '#241f16', m: '#181a26', p: '#1b2029', q: '#191c26', c: '#1d1f23', r: '#15202e', n: '#1e242d', t: '#201d2b' }[ik],
      wih: home ? 'true' : 'false', whc: home ? '#ffffff' : 'var(--gd6)', wht: home ? $t('Na Pulpicie') : $t('Pokaż na Pulpicie'), wsetH: () => this.setState({ wh: s.wc }), wdo: many ? 1 : .35,
      wdel: () => { if (!many) return this.say($t('Musi zostać co najmniej jedno miasto')); const mia = s.mia.filter((_, j) => j !== s.wc), dom = home ? 0 : s.wh > s.wc ? s.wh - 1 : s.wh; s.mia = mia; this.weaLicz(); this.setState({ mia: mia.slice(), wc: Math.min(s.wc, mia.length - 1), wd: 0, wh: dom, whv: -1 }); },
      wht2: i ? $t`Prognoza ${i === 1 ? $t('na jutro') : KIERUNKI[d.t.getDay()]}` : $t('Najbliższa doba'), wms: this.pick([$t('Temperatura'), $t('Opady'), $t('Wiatr')], s.wm, (x) => this.setState({ wm: x })), wmsX: s.wm * 100, wcc: ['var(--org)', 'var(--blu)', 'var(--tea)'][s.wm], wcal: $t`${[$t('Temperatura'), $t('Szansa opadów'), $t('Wiatr')][s.wm]} godzina po godzinie`,
      whs: Array.from({ length: 8 }, (_, j) => { const x = H[j * 3 + 1]; return { x: j * 12.5, y: Y[j * 3 + 1] / 1.5, v: un(Math.round(v[j * 3 + 1])), i: '#w-' + x.k, t: hh(x.h), c: 'var(--ga0)' }; }), wlo: T >= 0 ? .25 : 1, wto: T >= 0 ? 1 : 0, wtx: (Math.max(0, T) + .5) / .24, wtl: (Math.max(0, T) + .5) / .24, wts: T < 6 ? -12 : T > 17 ? -88 : -50, wtt: hz ? hh(hz.h) + '\u2003' + sg(c, hz.t) + '\u2003opady ' + hz.r + '%\u2003wiatr ' + wf(hz.w) : '',
      whm: (e) => { const b = this.wb && this.wb.getBoundingClientRect(); if (!b || !b.width) return; const x = Math.max(0, Math.min(23, Math.floor((e.clientX - b.left) / b.width * 24))); if (x !== this.state.whv) this.setState({ whv: x }); }, whl: () => this.setState({ whv: -1 }), wbRef: this.wbRef, waRef: this.waRef, wpRef: this.wpRef,
      wsu: d.sr || c.sr, wse: d.ss || c.ss, wso2: c.brak ? 100 : 100 - pc * 100, wsr: pc * 180, wsd: up && !c.brak ? 1 : 0, wwi: c.brak ? '–' : wf(i ? d.w : N.w), wwd: d.wd, whu: c.brak ? '–' : wil + '%', wpr: c.brak ? '–' : cis + ' hPa', wai: c.brak ? '–' : ai < 0 ? $t('Brak danych') : [$t('Dobre'), $t('Umiarkowane'), $t('Złe')][ai], wac: ai < 0 ? 'var(--ga0)' : ['var(--tea)', 'var(--org)', 'var(--red)'][ai],
      wdl: c.d.map((x, j) => ({ n: nm[j], d: dt(x), i: '#w-' + x.c, r: x.r ? x.r + '%' : '', rc: x.r > 50 ? 'var(--blu2)' : 'var(--ga0)', a: sg(c, x.a), b: sg(c, x.b), l: (x.a - lo) / (hi - lo) * 100, w: Math.max(4, (x.b - x.a) / (hi - lo) * 100), on: j === i ? 'true' : 'false', go: () => this.setState({ wd: j, whv: -1 }) })), wdy: i * 91,
    };
  },
};
