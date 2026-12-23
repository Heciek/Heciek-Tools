// Statystyki użycia. Liczą się tylko na tym komputerze i nigdzie nie są wysyłane.
import { wolaj } from '../most.js';
import { f1, ile, plikow, DNI, MIES_KR, dzMies } from './liczby.js';
import { $t, naJezyk, jezyk } from './jezyk.js';

let NAZWY;
naJezyk(() => { NAZWY = { home: $t('Pulpit'), dl: $t('Pobieranie'), con: $t('Konwersja'), edi: $t('Edycja'), doc: $t('Dokumenty'), ekr: $t('Ekran'), res: $t('Komputer'), int: $t('Internet'), wea: $t('Pogoda'), org: $t('Organizer'), too: $t('Narzędzia'), sta: $t('Statystyki'), set: $t('Ustawienia'), pro: $t('Profil'), abo: $t('O projekcie') }; });
const KOLORY = ['var(--blu)', 'var(--tea)', 'var(--org)', 'var(--vio)', 'var(--g8a)'];
const STARE = ['statistics', 'Statistik', 'estadísticas', 'statistiques', '統計', '统计', 'statistiky'];
const dodaj = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };

export const statystyki = {
  stDef(d) { this.stt = this.stWczytaj(d); this.stW = 0; this.stc = {}; return { spr: 1, stk: 0, sth: -1, stkv: 0 }; },
  // Do wersji 0.17.0 klucz zapisu był tłumaczony, więc w innych językach statystyki trafiały obok. Przenosimy je pod właściwy.
  stWczytaj(d) {
    const w = { ...((d.statystyki || {}).dni || {}) }, ile = (x) => Object.values(x.e || {}).reduce((a, b) => a + b, 0) + (x.d || 0) + (x.c || 0);
    this.stStare = STARE.filter((k) => d[k]);
    for (const k of this.stStare) for (const [t, x] of Object.entries(d[k].dni || {})) if (!w[t] || ile(x) > ile(w[t])) w[t] = x;
    return w;
  },
  // Dzień: e sekundy na ekranach, g sekundy w godzinach, d pobrane, c przekonwertowane, mb pobrane MB, s serwisy, f formaty, n największy plik.
  stDzis(t) { const k = t ? this.dK(new Date(t)) : this.dA(0); return this.stt[k] || (this.stt[k] = { e: {}, g: {}, d: 0, c: 0, mb: 0, s: {}, f: {}, n: null }); },
  stTik() {
    const s = this.state;
    if (this.tryb < 2 || s.wel || !document.hasFocus()) return;
    const d = this.stDzis();
    dodaj(d.e, s.scr); dodaj(d.g, new Date().getHours());
    if (++this.stI >= 60 || !this.stI) this.stZapisz();
  },
  stZapisz() {
    this.stI = 0; this.stW++; this.stc = {};
    const g = this.dA(-800);
    for (const k in this.stt) if (k < g) delete this.stt[k];
    wolaj('zapisz', { klucz: 'statystyki', wartosc: { dni: this.stt } });
    for (const klucz of this.stStare.splice(0)) wolaj('zapisz', { klucz, wartosc: null });
  },
  stSerwis(n) { if (n) { dodaj(this.stDzis().s, n); this.stZapisz(); } },
  stPlik(z) {
    const d = this.stDzis(z.kiedy), n = z.lz ? z.lz[0] : 1, r = (((z.pliki || [])[0] || z.plik || '').split('.').pop() || '').toUpperCase();
    if (z.rodzaj === 'dl') { d.d += n; d.mb += z.mb; if (!z.lz && (!d.n || z.mb > d.n[1])) d.n = [z.t, z.mb]; } else d.c++;
    if (r && r.length < 6) dodaj(d.f, r === 'JPEG' ? 'JPG' : r, n);
    this.stZapisz();
    if (this.state.scr === 'pro') this.forceUpdate();
  },
  stD(i) {
    if (this.stcD !== this.dA(0)) { this.stcD = this.dA(0); this.stc = {}; }
    if (this.stc[i]) return this.stc[i];
    const t = new Date(); t.setHours(12, 0, 0, 0); t.setDate(t.getDate() - i);
    const r = this.stt[this.dK(t)], sek = r ? Object.values(r.e).reduce((a, b) => a + b, 0) : 0;
    return (this.stc[i] = { m: r ? Math.max(Math.round(sek / 60), r.d || r.c || sek > 20 ? 1 : 0) : 0, d: r ? r.d : 0, c: r ? r.c : 0, mb: r ? r.mb : 0, r, t, w: (t.getDay() + 6) % 7 });
  },
  hmPos(e, el, tip, cell) {
    const b = el.getBoundingClientRect(), vb = el.viewBox.baseVal, k = Math.min(b.width / vb.width, b.height / vb.height), ox = b.left + (b.width - vb.width * k) / 2, oy = b.top + (b.height - vb.height * k) / 2, c = cell((e.clientX - ox) / k, (e.clientY - oy) / k), r = el.querySelector('[data-r]');
    if (!c) { r.style.opacity = 0; tip.style.opacity = 0; return; }
    r.setAttribute('x', c.x - 1); r.setAttribute('y', c.y - 1); r.setAttribute('width', c.w + 2); r.setAttribute('height', c.h + 2); r.style.opacity = 1;
    tip.querySelector('[data-a]').textContent = c.a; tip.querySelector('[data-b]').textContent = c.b; const q = tip.offsetParent.getBoundingClientRect(), z = q.width / tip.offsetParent.offsetWidth || 1, X = (ox + (c.x + c.w / 2) * k - q.left) / z, Y = (oy + c.y * k - q.top) / z, W = tip.offsetWidth, mx = tip.offsetParent.offsetWidth - W - 8;
    tip.style.transform = 'translate(' + Math.max(8, Math.min(mx, X - W / 2)).toFixed(1) + 'px,' + (Y - tip.offsetHeight - 10).toFixed(1) + 'px)'; tip.style.opacity = 1;
  },
  stRekordy(Y, dt, H) {
    let n = null; const F = {}; let razem = 0;
    for (const k in this.stt) { const d = this.stt[k]; if (d.n && (!n || d.n[1] > n[1])) n = d.n; for (const f in d.f) { dodaj(F, f, d.f[f]); razem += d.f[f]; } }
    const u = Object.entries(F).sort((a, b) => b[1] - a[1])[0];
    return { sr_0: Y.mr ? $t`${Y.mr} ${ile(Y.mr, 'dzień', 'dni', 'dni')} z rzędu` : $t('Jeszcze nic'), sq_0: '', sr_1: Y.best ? dt(Y.bi) : $t('Jeszcze nic'), sq_1: Y.best ? H(Y.best) : '', sr_2: n ? n[0] : $t('Jeszcze nic'), sq_2: n ? (n[1] < 1000 ? Math.round(n[1]) + ' MB' : f1(n[1] / 1000) + ' GB') : '', sr_3: u ? u[0] : $t('Jeszcze nic'), sq_3: u ? Math.round(u[1] / razem * 100) + '%' : '' };
  },
  hmOff(el, tip) { if (el) el.querySelector('[data-r]').style.opacity = 0; if (tip) tip.style.opacity = 0; },
  stVals() {
    const pick = this.pick, s = this.state, set = (o) => this.setState(o), X = {}, N = [7, 30, 365][s.spr], WN = [...DNI.slice(1), DNI[0]],  H = (m) => m < 60 ? $t`${m} min` : $t`${Math.floor(m / 60)} h${m % 60 && m < 6000 ? $t` ${m % 60} min` : ''}`;
    const sum = (a, b) => { const o = { m: 0, d: 0, c: 0, mb: 0 }; for (let i = a; i < b; i++) { const x = this.stD(i); o.m += x.m; o.d += x.d; o.c += x.c; o.mb += x.mb; } return o; }, A = sum(0, N), B = sum(N, 2 * N), gb = (v) => v < 1000 ? Math.round(v) + ' MB' : f1(v / 1000) + ' GB', per = [$t('w tamtym tygodniu'), $t('w tamtym miesiącu'), $t('rok wcześniej')][s.spr];
    [[H(A.m), A.m, B.m, H(B.m)], [String(A.d), A.d, B.d, B.d], [String(A.c), A.c, B.c, B.c], [gb(A.mb), A.mb, B.mb, gb(B.mb)]].forEach((v, i) => { const up = v[1] >= v[2]; X['st' + i] = this.digs('st' + i, v[0].replace(/ /g, '\u00a0')); X['sg' + i + 'c'] = up ? 'var(--tea)' : 'var(--cor)'; X['sg' + i + 'r'] = up ? 0 : 180; X['sg' + i + 't'] = v[3] + ' ' + per; X['sg' + i + 'o'] = v[1] === v[2] ? 'none' : 'block'; });
    const C = ['var(--g26)', ...[28, 50, 74, 100].map((p) => 'color-mix(in oklab, var(--blu) ' + p + '%, var(--g1f))')], rr = (x, y, w, h, r) => 'M' + (x + r) + ' ' + y + 'h' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' ' + r + 'v' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 -' + r + ' ' + r + 'h-' + (w - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 -' + r + ' -' + r + 'v-' + (h - 2 * r) + 'a' + r + ' ' + r + ' 0 0 1 ' + r + ' -' + r + 'z';
    const tw = this.stD(0).w, L0 = 38, P = (1200 - L0 + 3) / 53, S = P - 3.2, T0 = 22, days = 52 * 7 + tw + 1, PY = 23.2;
    if (this.stYk !== this.stW + '|' + this.dA(0) + jezyk) { this.stYk = this.stW + '|' + this.dA(0) + jezyk; const ps = ['', '', '', '', ''], mo = []; let act = 0, best = 0, bi = 0, run = 0, mr = 0, lm = -1; for (let i = days - 1; i >= 0; i--) { const x = this.stD(i), q = days - 1 - i, c = Math.floor(q / 7), l = x.m === 0 ? 0 : x.m < 25 ? 1 : x.m < 50 ? 2 : x.m < 90 ? 3 : 4; ps[l] += rr(+(L0 + c * P).toFixed(2), +(T0 + x.w * PY).toFixed(2), +S.toFixed(2), 20, 5); if (x.m) { act++; run++; mr = Math.max(mr, run); } else run = 0; if (x.m > best) { best = x.m; bi = i; } if (x.w === 0 && x.t.getDate() < 8 && x.t.getMonth() !== lm && c < 51) { lm = x.t.getMonth(); mo.push({ x: (L0 + c * P).toFixed(1), n: MIES_KR[lm] + (jezyk === 'pl' && lm !== 4 ? '.' : '') }); } } this.stY = { ps, mo, act, mr, best, bi }; }
    const Y = this.stY, dt = (i) => { const d = this.stD(i).t; return dzMies(d); };
    Object.assign(X, { spr: pick([$t('Tydzień'), $t('Miesiąc'), $t('Rok')], s.spr, (i) => set({ spr: i })), sprX: s.spr * 96, stys: Y.act + ' ' + ile(Y.act, 'aktywny dzień', 'aktywne dni', 'aktywnych dni'), stya: $t`Mapa aktywności z ostatniego roku. Aktywne dni: ${Y.act}`, stmo: Y.mo, stw0: T0 + 14.5, stw1: T0 + 2 * PY + 14.5, stw2: T0 + 4 * PY + 14.5, stlv: Y.ps.map((d, i) => ({ d, c: C[i], dl: i * 55 })),
      hmRef: this.hmR = this.hmR || ((e) => { this.hmE = e; }), hmtRef: this.hmTR = this.hmTR || ((e) => { this.hmT = e; }), hml: () => this.hmOff(this.hmE, this.hmT), hmm: (e) => this.hmPos(e, this.hmE, this.hmT, (x, y) => { const c = Math.floor((x - L0) / P), r = Math.floor((y - T0) / PY), i = days - 1 - (c * 7 + r); if (c < 0 || c > 52 || r < 0 || r > 6 || i < 0) return null; const d = this.stD(i); return { x: L0 + c * P, y: T0 + r * PY, w: S, h: 20, a: WN[r] + ', ' + dt(i), b: d.m ? $t`${H(d.m)}, pliki: ${d.d + d.c}` : $t('Brak aktywności') }; }) });
    const R = []; for (let i = 0; i < N; i++) if (this.stD(i).r) R.push(this.stD(i).r);
    const zbierz = (k) => { const o = {}; R.forEach((r) => { for (const n in r[k]) dodaj(o, n, r[k][n]); }); return Object.entries(o).sort((x, y) => y[1] - x[1]); };
    let K = zbierz(['e', 's', 'f'][s.stk]); if (s.stk === 0) K = K.map(([n, v]) => [NAZWY[n] || n, v]);
    if (K.length > 5) K = [...K.slice(0, 4), [$t('Inne'), K.slice(4).reduce((q, x) => q + x[1], 0)]];
    const tot = K.reduce((q, x) => q + x[1], 0);
    Object.assign(X, { stk: pick([$t('Narzędzia'), $t('Serwisy'), $t('Formaty')], s.stk, (i) => set({ stk: i, sth: -1, stkv: s.stkv + 1 })), stkX: s.stk * 80, sbk: 'se' + s.stkv % 2, sbl: () => { if (s.sth !== -1) set({ sth: -1 }); }, sbn: K.length ? 'none' : 'flex', sbnt: [$t('Tu pojawi się podział czasu między ekrany'), $t('Tu pojawią się serwisy, z których pobierasz'), $t('Tu pojawią się formaty Twoich plików')][s.stk], sbs: K.map((k, i) => { const p = k[1] / tot * 100; return { n: k[0], c: KOLORY[i], p: (p < 1 ? '<1' : Math.round(p)) + '%', v: s.stk === 0 ? H(Math.max(1, Math.round(k[1] / 60))) : plikow(k[1]), f: (Math.max(1.5, p) + (s.sth === i ? 4.5 : 0)).toFixed(1), o: s.sth === -1 || s.sth === i ? 1 : .4, hv: () => { if (this.state.sth !== i) set({ sth: i }); } }; }) });
    // Średnia liczba minut w danej godzinie danego dnia tygodnia.
    const PD = Array.from({ length: 7 }, () => Array(24).fill(0)); let maxPD = 0; for (let i = 0; i < N; i++) { const d = this.stD(i); if (d.r) for (const g in d.r.g) PD[d.w][g] += d.r.g[g] / 60 / Math.max(1, N / 7); } PD.forEach((w) => w.forEach((v) => { maxPD = Math.max(maxPD, v); }));
    const hv = (w, h) => maxPD ? PD[w][h] / maxPD * 100 : 0;
    const HP = ['', '', '', '', ''], hx = 36, hw = 404 / 24, hy = 47; let bw = 0, bh = 0, bv = 0; for (let w = 0; w < 7; w++) for (let h = 0; h < 24; h++) { const v = hv(w, h); if (v > bv) { bv = v; bw = w; bh = h; } HP[v < 2 ? 0 : v < 25 ? 1 : v < 50 ? 2 : v < 75 ? 3 : 4] += rr(+(hx + h * hw).toFixed(2), w * hy, +(hw - 3).toFixed(2), 44, 5); }
    Object.assign(X, { stpi: !bv ? $t('Zbieram dane') : $t`Najczęściej ${[$t('w poniedziałki'), $t('we wtorki'), $t('w środy'), $t('w czwartki'), $t('w piątki'), $t('w soboty'), $t('w niedziele')][bw]} o ${bh}:00`, stpa: $t('Mapa pory dnia i dnia tygodnia'), sthl: [...[$t('Pon.'), $t('Wt.'), $t('Śr.'), $t('Czw.'), $t('Pt.'), $t('Sob.'), $t('Nd.')].map((n, i) => ({ n, x: 0, y: i * hy + 27 })), ...[0, 6, 12, 18].map((h) => ({ n: h + ':00', x: hx + h * hw, y: 349 }))], sthv: HP.map((d, i) => ({ d, c: C[i], dl: 120 + i * 55 })),
      hhRef: this.hhR = this.hhR || ((e) => { this.hhE = e; }), hhtRef: this.hhTR = this.hhTR || ((e) => { this.hhT = e; }), hhl: () => this.hmOff(this.hhE, this.hhT), hhm: (e) => this.hmPos(e, this.hhE, this.hhT, (x, y) => { const h = Math.floor((x - hx) / hw), w = Math.floor(y / hy); if (h < 0 || h > 23 || w < 0 || w > 6) return null; const v = Math.min(60, Math.round(PD[w][h])); return { x: hx + h * hw, y: w * hy, w: hw - 3, h: 44, a: WN[w] + ', ' + h + ':00', b: v < 1 ? $t('Prawie nigdy') : $t`Średnio ${v} min` }; }),
      ...this.stRekordy(Y, dt, H) });
    return X;
  },
};
