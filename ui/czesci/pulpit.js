import { kiedy, dzPelny, MIES_KR } from './liczby.js';
import { IK } from './ikony.js';
import { $t } from './jezyk.js';

// Wysokość widgetu i szerokości, które może mieć, w szóstych częściach Pulpitu.
const WIDGETY = { fav: { h: 194, s: [2, 3, 4, 6] }, perf: { h: 326, s: [4, 6] }, wea: { h: 326, s: [2, 3] }, net: { h: 300, s: [3, 4, 6] }, dsk: { h: 300, s: [2, 3] }, qc: { h: 194, s: [2, 3] }, qd: { h: 194, s: [2, 3] }, que: { h: 300, s: [2, 3, 4] }, doc: { h: 300, s: [2, 3] }, tsk: { h: 300, s: [2, 3] }, evt: { h: 300, s: [2, 3] }, act: { h: 300, s: [3, 4] }, fol: { h: 300, s: [2, 3, 4, 6] } };

export const pulpit = {
  homLay(order, W) {
    const sz = this.state.wsz, G = 20, H = WIDGETY, out = {}, rows = []; let r = [], n = 0;
    // Foldery są tylko w skinie APPLE, a widgety schowanych modułów czekają na liście, ale nie zajmują miejsca.
    order.filter((k) => this.wMoze(k)).forEach((k) => { if (n + sz[k] > 6) { rows.push(r); r = []; n = 0; } r.push(k); n += sz[k]; }); if (r.length) rows.push(r);
    let y = 0; rows.forEach((q) => { const sum = q.reduce((a, k) => a + sz[k], 0), h = Math.max(...q.map((k) => H[k].h)), kol = (W + G) / sum; let n = 0; q.forEach((k) => { const x = Math.round(kol * n), w = Math.round(kol * (n += sz[k])) - G - x; out[k] = { x, y, w, h }; }); y += h + G; });
    return { b: out, H: Math.max(0, y - G) };
  },
  // Klawiatura przesuwa widget o jedno miejsce wśród tych, które widać.
  homMove(k, m) { this.setState((s) => { const V = s.wor.filter((q) => this.wMoze(q)), cel = V[V.indexOf(k) + m]; if (!cel) return null; const L = s.wor.filter((q) => q !== k); L.splice(L.indexOf(cel) + (m > 0 ? 1 : 0), 0, k); return { wor: L }; }); },
  homDown(k, e) {
    if (e.button || e.target.closest('button') || !this.hg) return; e.preventDefault(); e.currentTarget.focus({ preventScroll: true });
    this.homPusc && this.homPusc();
    const el = e.currentTarget.parentElement, lot = this.prz && this.prz.k === k ? this.prz : null, przed = this.state.wor;
    const pt = (v) => { const r = this.hg.getBoundingClientRect(), z = r.width / this.hg.offsetWidth || 1; return [(v.clientX - r.left) / z, (v.clientY - r.top) / z]; }, b0 = this.homLay(przed, this.homW()).b[k];
    // Widget złapany w locie zostaje tam, gdzie jest, zamiast wracać na miejsce.
    const b = lot ? { ...b0, x: lot.x, y: lot.y } : b0, p = pt(e), ox = p[0] - b.x, oy = p[1] - b.y, kat = lot ? lot.kat : 0, sk = lot ? lot.sk : 1; let mysz = e;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
    // Szuka kolejności, przy której miejsce widgetu wypada najbliżej kursora. Obecna ma lekką przewagę, więc widgety nie skaczą tam i z powrotem.
    const szukaj = (q, x, y) => {
      const W = this.homW(), T0 = this.state.wor, cx = q[0], cy = q[1], L = T0.filter((o) => o !== k), t0 = T0.join(); let best = null;
      for (let i = 0; i <= L.length; i++) { const T = [...L.slice(0, i), k, ...L.slice(i)], n = this.homLay(T, W).b[k], dx = Math.max(n.x - cx, 0, cx - n.x - n.w), dy = Math.max(n.y - cy, 0, cy - n.y - n.h), d = Math.hypot(dx, dy) * 4 + Math.hypot(n.x + n.w / 2 - x - b.w / 2, n.y + n.h / 2 - y - b.h / 2) * .25 - (T.join() === t0 ? 10 : 0); if (!best || d < best.d - .5) best = { d, T }; }
      if (best.T.join() !== t0) this.setState({ wor: best.T });
    };
    const klatka = (P, dt) => {
      const sc = this.hg.parentElement, r = sc.getBoundingClientRect(), y = mysz.clientY, v = y > r.bottom - 60 ? Math.min(1, (y - r.bottom + 60) / 60) : y < r.top + 60 ? -Math.min(1, (r.top + 60 - y) / 60) : 0;
      // Przy krawędzi lista przewija się tym szybciej, im bliżej brzegu jest ręka.
      if (v) sc.scrollTop += v * 900 * dt;
      if (P.ost === mysz && P.sc === sc.scrollTop) return;
      P.ost = mysz; P.sc = sc.scrollTop;
      const q = pt(mysz); P.tx = q[0] - ox; P.ty = q[1] - oy; szukaj(q, P.tx, P.ty);
    };
    const P = this.przStart({ k, el, x: b.x, y: b.y, w: b.w, ox, oy, kat, sk, klatka, meta: () => { const n = this.homLay(this.state.wor, this.homW()).b[k] || b; return [n.x, n.y]; }, koniec: () => { off(); this.setState({ wdr: null }); } });
    const mv = (v) => { mysz = v; }, off = () => { for (const [n, f] of N) window.removeEventListener(n, f, true); if (this.homPusc === up) this.homPusc = null; };
    const up = () => { off(); P.pusc = true; this.budz(); this.setState((s) => (s.wdr ? { wdr: { ...s.wdr, pusc: true } } : null)); };
    const esc = (v) => { if (v.key !== 'Escape') return; v.preventDefault(); v.stopPropagation(); this.setState({ wor: przed }); up(); };
    const N = [['pointermove', mv], ['pointerup', up], ['pointercancel', up], ['keydown', esc]];
    for (const [n, f] of N) window.addEventListener(n, f, true);
    this.homPusc = up;
    this.setState({ wnw: '', wdr: { k, x: b.x, y: b.y, w: b.w, h: b.h, pusc: false } });
  },
  homVals() {
    const s = this.state, W = this.homW(), L = this.homLay(s.wor, W), D = s.wdr, X = {}, nm = { 2: '1/3', 3: '1/2', 4: '2/3', 6: $t('Cała') }, C = { DOCX: ['var(--blu2)', 'var(--tbl)'], DOC: ['var(--stl)', 'var(--tgr)'], PDF: ['var(--cor)', 'var(--tre)'], TXT: ['var(--gd0)', 'var(--g2b)'], MD: ['var(--tea)', 'var(--tte)'] };
    Object.keys(WIDGETY).forEach((k) => {
      const jest = this.wMoze(k), on = s.wor.includes(k) && jest, b = L.b[k] || { x: 0, y: L.H + 20, w: 400, h: 200 }, d = D && D.k === k;
      X['hw_' + k] = { v: on, a: !on && jest, x: d ? D.x : b.x, y: d ? D.y : b.y, w: d && !D.pusc ? D.w : b.w, h: b.h, z: d ? 9 : k === 'wea' && s.hwo ? 3 : 1, k: 'hwb' + (d ? ' hwd' : '') + (s.wnw === k ? ' hwn' : ''), bc: d ? 'var(--ac)' : 'var(--g5c)', cu: d ? 'grabbing' : 'grab', dn: (e) => this.homDown(k, e),
        key: (e) => { if (e.target !== e.currentTarget) return; const m = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (m) { e.preventDefault(); this.homMove(k, m); } if (e.key === 'Delete') this.setState({ wor: s.wor.filter((q) => q !== k) }); },
        rm: () => this.setState((z) => ({ wor: z.wor.filter((q) => q !== k), wnw: '' })), add: () => { this.setState((z) => ({ wor: z.wor.includes(k) ? z.wor : [...z.wor, k], wnw: k, wad: false })); this.later(() => { const sc = this.hg && this.hg.parentElement; if (sc) sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' }); }, 60); },
        sz: WIDGETY[k].s.map((q) => ({ t: nm[q], on: s.wsz[k] === q ? 'true' : 'false', b: s.wsz[k] === q ? 'var(--g3a)' : 'transparent', c: s.wsz[k] === q ? 'var(--gff)' : 'var(--ga0)', go: () => this.setState((z) => ({ wsz: { ...z.wsz, [k]: q } })) })) };
    });
    const D0 = new Date(), live = s.jobs.filter((j) => !j.out).slice(0, 4).map((j) => this.wiersz(j)), all = Object.keys(WIDGETY).every((k) => s.wor.includes(k) || !this.wMoze(k));
    const M = D && L.b[D.k], U = this.uluLista();
    return { ...X, hgk: D && !D.pusc ? 'hgd' : '', hsv: !!M, hsx: M ? M.x : 0, hsy: M ? M.y : 0, hsw: M ? M.w : 0, hsh: M ? M.h : 0, hgRef: this.hgRef, hgh: L.H, hge: L.H ? 'none' : 'flex', wed: s.wed, wedT: () => this.setState({ wed: !s.wed, wad: false, wnw: '' }), wedl: s.wed ? $t('Gotowe') : $t('Dostosuj'), wedf: s.wed ? '#ffffff' : 'var(--gff)', wedb: s.wed ? 'var(--ac)' : 'var(--g22)', wedc: s.wed ? 'transparent' : 'var(--g3a)', wedd: s.wed ? $t('Przeciągnij widget, zmień jego szerokość albo usuń go') : dzPelny(D0), wedr: s.wed ? 'flex' : 'none', wed0: { o: s.wed ? 0 : 1, t: s.wed ? 'scale(.5)' : 'scale(1)' }, wed1: { o: s.wed ? 1 : 0, t: s.wed ? 'scale(1)' : 'scale(.5)' },
      wrst: () => this.setState({ ...this.homDef(), wed: true }), wadT: () => this.setState({ wad: !s.wad }), wado: s.wad ? 1 : 0, wadv: s.wad ? 'visible' : 'hidden', wadt: s.wad ? 'translateY(0px) scale(1)' : 'translateY(-8px) scale(.98)', wadr: s.wad ? 'rotate(45deg)' : 'rotate(0deg)', wadx: s.wad ? 'true' : 'false', wadn: all ? 'block' : 'none',
      ulul: U.map((m) => ({ id: m.id, t: m.kr, o: m.t, c: 'var(--' + m.c + ')', i: IK[m.ik], go: () => this.idzTam(m) })), ulup: !U.length, uluE: () => this.palOtworz({ typ: 'ulubione' }),
      hq: live, hqn: live.length ? 'none' : 'flex', toDoc: () => this.idzDo('doc', { dtb: 0 }), hdl: s.docs.slice(0, 4).map((d) => ({ n: d.n, ex: d.ex, m: kiedy(d.t).split(',')[0], c: (C[d.ex] || C.TXT)[0], bg: (C[d.ex] || C.TXT)[1], go: () => { this.idzDo('doc', { dtb: 0 }); this.docOtworz(d.p); } })), hdn: s.docs.length ? 'none' : 'flex', ...(['tsk', 'evt', 'act'].some((k) => this.wJest(k)) ? this.hxVals() : {}) };
  },
  homDef() { this.hgRef = (e) => { this.hg = e; }; return { wor: ['perf', 'wea', 'fol', 'net', 'dsk', 'qc', 'qd', 'fav'], fola: 1, wsz: { fav: 2, fol: 6, tsk: 2, evt: 2, act: 3, perf: 4, wea: 2, net: 4, dsk: 2, qc: 2, qd: 2, que: 3, doc: 3 }, wed: false, wad: false, wdr: null, wnw: '' }; },
  hxVals() {
    const s = this.state, T0 = this.dA(0), C = ['var(--blu)', 'var(--tea)', 'var(--org)', 'var(--pin)', 'var(--cor)'], T = s.tks.filter((k) => !k.out && k.d === T0).sort((a, b) => (a.ok ? 1 : 0) - (b.ok ? 1 : 0) || b.p - a.p), dn = T.filter((k) => k.ok).length;
    if (this.haK !== this.stW + T0) { this.haK = this.stW + T0; const ps = ['', '', '', '', ''], tw = this.stD(0).w; let m = 0; for (let i = 0; i < 25 * 7 + tw + 1; i++) { const x = this.stD(i), c = 25 - Math.floor((i + 6 - tw) / 7), l = x.m === 0 ? 0 : x.m < 25 ? 1 : x.m < 50 ? 2 : x.m < 90 ? 3 : 4; if (i < 7) m += x.m; ps[l] += 'M' + (c * 23 + 5) + ' ' + (x.w * 23.5) + 'h10a5 5 0 015 5v10a5 5 0 01-5 5h-10a5 5 0 01-5-5v-10a5 5 0 015-5z'; } this.haP = ps; this.haM = m; }
    return { toOrgT: () => { this.setState({ oct: 1 }); this.nav('org'); }, toOrgC: () => { this.setState({ oct: 0 }); this.nav('org'); }, toSta: () => this.nav('sta'), htc: T.length ? $t`${dn} z ${T.length}` : '', hte: T.length ? 'none' : 'block', htl: T.slice(0, 4).map((k) => ({ n: k.n, on: k.ok ? 'true' : 'false', r: 12, bc: k.ok ? 'var(--tea)' : k.p ? 'var(--org)' : 'var(--g5a)', bg: k.ok ? 'var(--tea)' : 'transparent', ds: k.ok ? 0 : 24, c: k.ok ? 'var(--ga0)' : 'var(--gf5)', st: k.ok ? 100 : 0, go: () => this.setState((q) => ({ tks: q.tks.map((z) => z.id === k.id ? { ...z, ok: z.ok ? 0 : 1 } : z) })) })),
      hel: s.evs.filter((e) => e.d >= T0).sort((a, b) => (a.d + a.h) < (b.d + b.h) ? -1 : 1).slice(0, 4).map((e) => ({ n: e.n, d: +e.d.slice(8), m: MIES_KR[+e.d.slice(5, 7) - 1], c: C[e.c], h: e.h || $t('cały dzień'), go: () => { this.setState({ oct: 0, ocs: e.d, ocm: (+e.d.slice(0, 4) - +T0.slice(0, 4)) * 12 + +e.d.slice(5, 7) - +T0.slice(5, 7) }); this.nav('org'); } })),
      hac: this.haP.map((d, i) => ({ d, c: ['var(--g26)', ...[28, 50, 74, 100].map((p) => 'color-mix(in oklab, var(--blu) ' + p + '%, var(--g1f))')][i] })), has: $t`W tym tygodniu ${Math.floor(this.haM / 60)} h ${this.haM % 60} min` };
  },
};
