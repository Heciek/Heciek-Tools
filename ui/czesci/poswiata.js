// Poświata pod kursorem. Jedno małe płótno jeździ za myszą nad panelami i rysuje tylko krawędzie w zasięgu,
import { $t } from './jezyk.js';
// dzięki temu ruch myszy nie odmalowuje paneli razem z całą ich zawartością.
const ZANIK = 280; // ms

export const poswiata = {
  glow(e) {
    if (this.tryb < 2) this.sprawdzTryb();
    if (!this.state.glo) return;
    this.gE = { x: e.clientX, y: e.clientY, t: e.target };
    // Pole, w którym ktoś pisze, ma własną krawędź, bo świeci mocniej niż panele.
    const f = document.activeElement && document.activeElement.closest('.p.f');
    if (f) { const r = f.getBoundingClientRect(); f.style.setProperty('--x', Math.round(e.clientX - r.left) + 'px'); f.style.setProperty('--y', Math.round(e.clientY - r.top) + 'px'); }
    this.glowBudz();
  },
  glowBudz() { if (!this.gQ) this.gQ = requestAnimationFrame((t) => { this.gQ = 0; this.glowDraw(t); }); },
  // Mysz wyszła poza okno: światło gaśnie.
  glowKoniec() { this.gE = null; this.glowBudz(); },

  // Panele w świetle: wszystkie na ekranie albo tylko te pod kursorem.
  glPanele(E) {
    if (this.state.glx) return document.querySelectorAll('[data-glow]');
    const l = [];
    for (let p = E.t.closest && E.t.closest('[data-glow]'); p; p = p.parentElement && p.parentElement.closest('[data-glow]')) l.push(p);
    return l;
  },
  glowDraw(t) {
    // Na ekranach 144 Hz i szybszych wystarcza co druga klatka.
    const dt = t - (this.gT || 0);
    if (dt < 10) return this.glowBudz();
    this.gT = t;
    const E = this.gE, c = this.gC, wszystkie = this.state.glx, A = (this.gA = this.gA || new Map()), w = new Set(E ? this.glPanele(E) : []), rog = document.querySelector('[data-gsp]');
    if (!c) return;
    // Panel rozjaśnia się i gaśnie płynnie. Gdy świecą wszystkie naraz, nowe panele ekranu dostają światło od razu.
    for (const p of w) if (!A.has(p)) A.set(p, wszystkie && this.gJasno ? 1 : 0);
    const zm = Math.min(1, dt / ZANIK);
    let ruch = false;
    for (const [p, a] of A) {
      const n = w.has(p) ? Math.min(1, a + zm) : a - zm;
      if (n <= 0 || !p.isConnected) A.delete(p); else { A.set(p, n); ruch = ruch || n < 1; }
    }
    this.gJasno = A.size > 0 && !ruch;
    if (E) this.gO = E;
    if (this.gO) this.glKlatka(this.gO, c, A);
    if (rog) { rog.style.opacity = E ? 1 : 0; if (E) rog.style.transform = `translate(${Math.round(E.x)}px,${Math.round(E.y)}px)`; }
    // Gdy ekran dopiero wjeżdża, światło jedzie razem z panelami.
    if (ruch || (E && t < (this.glPo || 0))) this.glowBudz();
  },
  glKlatka(O, c, A) {
    const d = devicePixelRatio || 1, R = Math.round(this.glR() * d), X = Math.round(O.x * d), Y = Math.round(O.y * d), L = [];
    const px = (r) => ({ l: Math.round(r.left * d), g: Math.round(r.top * d), pr: Math.round(r.right * d), dl: Math.round(r.bottom * d) });
    for (const [p, a] of A) {
      const r = px(p.getBoundingClientRect()), o = this.glOkno(p), k = o && px(o.getBoundingClientRect());
      L.push({ ...r, a, r: this.glRog(p) * d, pole: p.classList.contains('f'), pisze: p.matches('.f:focus-within'), k: k && (k.g > r.g || k.dl < r.dl || k.l > r.l || k.pr < r.pr) ? k : null });
    }
    this.glRysuj(c, X, Y, R, d, L.filter((p) => !p.pisze), false);
    if (this.gB) this.glRysuj(this.gB, X, Y, Math.round(R * 1.3), d, L.filter((p) => !p.pole), true);
  },
  // Panel w przewijanej liście świeci tylko tam, gdzie go widać.
  glOkno(p) {
    if (p.glOkno === undefined) { p.glOkno = null; for (let q = p.parentElement; q && !q.classList.contains('app'); q = q.parentElement) if (getComputedStyle(q).overflowY !== 'visible') { p.glOkno = q; break; } }
    return p.glOkno;
  },
  glRog(p) { return p.glRog || (p.glRog = parseFloat(getComputedStyle(p).borderTopLeftRadius) || 0); },

  // Rysuje w kwadracie o środku pod kursorem: krawędzie albo rozmycie wewnątrz paneli.
  glRysuj(c, X, Y, R, d, L, wnetrze) {
    const w = L.filter((p) => {
      const dx = Math.max(p.l - X, 0, X - p.pr), dy = Math.max(p.g - Y, 0, Y - p.dl);
      if (dx * dx + dy * dy >= R * R) return false;
      return wnetrze || dx || dy || Math.min(X - p.l, p.pr - X, Y - p.g, p.dl - Y) < R;
    });
    if (!w.length) { if (c.pelne) { c.getContext('2d').clearRect(0, 0, c.width, c.height); c.pelne = false; } return; }
    if (c.width !== 2 * R) { c.width = c.height = 2 * R; c.glKlucz = ''; }
    c.style.width = c.style.height = 2 * R / d + 'px';
    const g = c.getContext('2d'), s = this.state, K = this.glKolory(c), klucz = K.join() + s.gls + '/' + s.glf;
    if (c.glKlucz !== klucz) {
      const G = g.createRadialGradient(R, R, 0, R, R, R), o = (k, a) => `rgba(${k},${a.toFixed(4)})`, ls = .1 + s.gls * .0088, lb = s.glf / 100;
      if (wnetrze) { G.addColorStop(0, o(K[0], lb * .3)); G.addColorStop(.45, o(K[1], lb * .13)); G.addColorStop(1, o(K[1], 0)); } else { G.addColorStop(0, o(K[0], ls)); G.addColorStop(.38, o(K[1], ls)); G.addColorStop(.68, o(K[2], ls)); G.addColorStop(1, o(K[2], 0)); }
      c.glKlucz = klucz; c.glG = G;
    }
    g.clearRect(0, 0, 2 * R, 2 * R);
    g.strokeStyle = g.fillStyle = c.glG;
    const gr = g.lineWidth = Math.max(1, Math.floor(d)), x0 = X - R, y0 = Y - R;
    for (const p of w) {
      g.globalAlpha = p.a;
      if (p.k) { g.save(); g.beginPath(); g.rect(p.k.l - x0, p.k.g - y0, p.k.pr - p.k.l, p.k.dl - p.k.g); g.clip(); }
      const m = wnetrze ? gr : gr / 2;
      g.beginPath(); g.roundRect(p.l - x0 + m, p.g - y0 + m, p.pr - p.l - 2 * m, p.dl - p.g - 2 * m, Math.max(0, p.r - m));
      if (wnetrze) g.fill(); else g.stroke();
      if (p.k) g.restore();
    }
    g.globalAlpha = 1;
    c.pelne = true;
    c.style.transform = `translate(${x0 / d}px,${y0 / d}px)`;
  },
  // Kolory z ustawień mogą odwoływać się do motywu, więc przeglądarka zamienia je na liczby.
  glKolory(c) {
    const s = this.state, k = [this.thk(), s.glp, s.gla, s.glb, s.acc].join();
    if (this.gK !== k) {
      this.gK = k;
      this.gKl = this.glPaleta().slice(1).map((x) => { c.style.color = x; const m = getComputedStyle(c).color, n = m.match(/[\d.]+/g).map(Number); return (m.startsWith('color(') ? n.slice(0, 3).map((v) => Math.round(v * 255)) : n.slice(0, 3)).join(); });
      c.style.color = '';
    }
    return this.gKl;
  },
  glR() { return 90 + this.state.glr * 3; },

  /* ---------- ustawienia poświaty ---------- */
  glPalety() {
    const s = this.state, W = '#FFFFFF', mx = (c, p) => 'color-mix(in srgb, ' + c + ' ' + p + '%, ' + W + ')';
    return [[$t('Zorza'), '#5B9DFF', '#B197FC', '#F0A27A'], [$t('Kolor akcentu'), 'var(--ac)', mx('var(--ac)', 62), 'var(--ac)'], [$t('Ocean'), '#5FD8F0', '#4C8DFF', '#3FD0B0'], [$t('Zachód słońca'), '#FFA066', '#FF6F91', '#B57BFF'], [$t('Las'), '#B4DE62', '#3FCB9A', '#2FA7B5'], [$t('Róż'), '#FF8FC4', '#C58BFF', '#8FA8FF'], [$t('Neutralna'), 'var(--gff)', 'var(--gff)', 'var(--gff)'], [$t('Własna'), s.gla, s.glb, s.gla]];
  },
  glPaleta() { const G = this.glPalety(); return G[this.state.glp] || G[0]; },
  gwDraw(x, y) { const e = this.gwE; if (!e) return; e.querySelectorAll('.gpc').forEach((p) => { p.style.setProperty('--x', (x - p.offsetLeft).toFixed(1) + 'px'); p.style.setProperty('--y', (y - p.offsetTop).toFixed(1) + 'px'); }); e.querySelector('[data-s]').style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)'; },
  gwVals() {
    const s = this.state, set = (o) => this.setState(o), G = this.glPalety(), C = this.glPaleta(), on = s.glo, rs = (k) => (e) => set({ [k]: +e.target.value });
    const w = { gl1: C[1], gl2: C[2], gl3: C[3], gls: (.1 + s.gls * .0088).toFixed(3), glr: this.glR(), glb: s.glx ? (s.glf / 100).toFixed(2) : 0, moveL: () => this.glowKoniec(), gplRef: this.gplRef = this.gplRef || ((e) => { this.gC = e; }), gprRef: this.gprRef = this.gprRef || ((e) => { this.gB = e; }), gpr: on && s.glx && s.glf > 0, gprm: this.lgt() ? 'multiply' : 'screen' };
    if (s.scr !== 'set') return w;
    return Object.assign(w, { gwh: on ? 330 : 0, gwo: on ? 1 : 0, gwv: on ? 'visible' : 'hidden', gws: s.gls, gwr: s.glr, gwf: s.glf, gwsS: rs('gls'), gwrS: rs('glr'), gwfS: rs('glf'), gwfo: s.glx ? 1 : .35, gwfp: s.glx ? 'auto' : 'none', gwco: s.glp === 7 ? 1 : 0, gwcv: s.glp === 7 ? 'visible' : 'hidden', gwa: s.gla, gwb: s.glb, gwaS: (e) => set({ gla: e.target.value }), gwbS: (e) => set({ glb: e.target.value }),
      gwS: G.map((g, i) => ({ n: g[0], c: i === 1 || i === 6 ? g[1] : 'linear-gradient(135deg, ' + g[1] + ' 12%, ' + g[2] + ' 52%, ' + g[3] + ' 92%)', on: i === s.glp ? 'true' : 'false', t: i === s.glp ? 'scale(.8)' : 'scale(1)', r: i === s.glp ? 3 : 0, r2: i === s.glp ? 5 : 0, go: () => set({ glp: i }) })), gwR: this.gwRf = this.gwRf || ((e) => { this.gwE = e; if (e) this.gwDraw(168, 118); }), gwm: (e) => { const b = e.currentTarget.getBoundingClientRect(); this.gwDraw(e.clientX - b.left, e.clientY - b.top); } });
  },
};
