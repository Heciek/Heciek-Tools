// Animowane niebo. Obraz powstaje tylko tak często, jak tego wymaga ruch: chmury i promienie płyną powoli,
// deszcz i śnieg potrzebują więcej klatek, a w nieużywanym oknie niebo stoi w miejscu.
export const niebo = {
  // Ile klatek na sekundę potrzebuje teraz niebo.
  skyFps(Q) {
    if (!this.state.sky || !Q.c) return 0;
    const V = Q.V;
    return !V || Q.plynie || Math.abs((Q.M || 0) - (Q.P || 0)) > .01 ? 30 : V[12] > .02 || V[14] > .5 ? 24 : V[13] > .02 ? 20 : 10;
  },
  // hm: pogoda na teraz w mieście z Pulpitu, z tego korzysta też widget (szyba.js).
  skyTarget(hm) {
    const s = hm ? { wd: 0, whv: -1, wc: Math.min(this.state.wh, this.cities.length - 1) } : this.state, S = hm ? { c: this.cities[s.wc] } : this.weaSet(), c = S.c, T = s.whv, st = s.wd ? s.wd * 24 : c.h, di = T >= 0 ? Math.min(6, Math.floor((st + T) / 24)) : s.wd, d = c.d[di], X = T >= 0 ? S.H[T] : s.wd ? { h: 12, k: d.c, r: d.r, w: d.w } : { ...this.weaHour(c, c.h), h: c.g };
    const k = { m: 's', q: 'p' }[X.k] || X.k, t = (X.h - c.r) / (c.s - c.r), alt = t > 0 && t < 1 ? Math.sin(Math.PI * t) : -Math.min(1, Math.min(Math.abs(X.h - c.r), Math.abs(X.h - c.s), Math.abs(X.h + 24 - c.s)) / 1.6);
    const sm = (a, b, v) => { v = Math.max(0, Math.min(1, (v - a) / (b - a))); return v * v * (3 - 2 * v); }, mx = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
    const D = sm(-.55, .4, alt), W = Math.exp(-Math.pow((alt - .05) / .34, 2)), ov = { s: 0, p: .18, c: .8, r: 1, n: .95, t: 1 }[k], P = { s: [[30, 104, 194], [104, 180, 238]], p: [[34, 104, 188], [112, 178, 230]], c: [[74, 98, 128], [136, 158, 182]], r: [[36, 60, 92], [88, 118, 146]], n: [[72, 98, 140], [150, 172, 202]], t: [[32, 30, 58], [86, 80, 122]] }[k];
    const NT = mx([8, 13, 36], [20, 25, 38], ov), NB = mx([34, 46, 98], [44, 52, 72], ov), dk = W * (1 - ov * .78), top = mx(mx(NT, P[0], D), [66, 58, 124], dk * .7), bot = mx(mx(NB, P[1], D), [246, 142, 92], dk * .9), wet = .45 + X.r / 180, cold = k === 'n' ? 1 : d.b <= 0 ? .85 : 0;
    return { v: [...top, ...bot, D, dk, ov, k === 's' || k === 'p' ? 1 : 0, { s: .12, p: .52, c: 1, r: 1, n: 1, t: 1 }[k], { s: 0, p: .06, c: .35, r: .8, n: .3, t: 1 }[k], k === 'r' || k === 't' ? wet : 0, k === 'n' ? wet : 0, k === 't' ? 1 : 0, cold, Math.max(-.12, Math.min(1.12, t)), X.w], key: s.wc + '/' + di };
  },
  skyMake(w, h, Q) {
    const mk = (a, b, f) => { const c = document.createElement('canvas'); c.width = a; c.height = b; f(c.getContext('2d')); return c; }, rnd = ((q) => () => (q = (q * 16807) % 2147483647) / 2147483647)(77);
    const puff = [[[60, 74, 30], [98, 52, 38], [142, 58, 34], [176, 78, 24], [30, 84, 18]], [[44, 80, 24], [82, 62, 32], [122, 46, 36], [160, 68, 28], [188, 84, 16]], [[36, 82, 20], [70, 70, 26], [108, 62, 30], [146, 74, 24]]];
    const cloud = (P, a, b) => mk(420, 220, (g) => { g.scale(2, 2); g.beginPath(); g.rect(0, 0, 210, 101); g.clip(); g.filter = 'blur(1.2px)'; g.fillStyle = b; P.forEach(([x, y, r]) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }); g.filter = 'none'; g.globalCompositeOperation = 'source-atop'; P.forEach(([x, y, r]) => { const G = g.createRadialGradient(x - r * .2, y - r * .5, 0, x - r * .1, y - r * .2, r * 1.05); G.addColorStop(0, a); G.addColorStop(1, a.replace(/[\d.]+\)$/, '0)')); g.fillStyle = G; g.beginPath(); g.arc(x, y, r * 1.1, 0, 7); g.fill(); }); const F = g.createLinearGradient(0, 70, 0, 101); F.addColorStop(0, 'rgba(0,0,0,0)'); F.addColorStop(1, 'rgba(0,0,0,.85)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = F; g.fillRect(0, 0, 210, 101); });
    // Chmury i księżyc zostają na następne wejście na ekran.
    const O = this.skK, K = this.skK = Q.K = { w, h, light: O ? O.light : puff.map((p) => cloud(p, 'rgba(255,255,255,1)', 'rgba(204,219,238,1)')), dark: O ? O.dark : puff.map((p) => cloud(p, 'rgba(136,150,174,1)', 'rgba(94,108,134,1)')) };
    K.moon = O ? O.moon : mk(120, 120, (g) => { g.fillStyle = '#eef0ff'; g.beginPath(); g.arc(60, 60, 38, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(78, 48, 34, 0, 7); g.fill(); });
    K.cl = [[.62, .2, .92, 0], [.86, .34, .72, 1], [.4, .12, .62, 2], [.74, .06, 1.05, 1], [.12, .16, .7, 0], [.98, .14, .95, 2], [.54, .32, .6, 1], [.26, .04, .86, 0], [.8, .22, 1.15, 0]].map(([x, y, z, i]) => ({ x: x * 1.3, y, z, i }));
    K.dr = Array.from({ length: 150 }, () => ({ x: rnd(), y: rnd(), z: rnd() })); K.st = Array.from({ length: 46 }, () => ({ x: rnd(), y: rnd() * .7, r: .5 + rnd() * .9, p: rnd() * 7 })); K.sp = Array.from({ length: 22 }, () => ({ x: rnd(), y: rnd(), p: rnd() }));
    const ridge = (base, A) => { const p = new Path2D(); p.moveTo(-20, h + 20); for (let x = -20; x <= w + 20; x += 6) p.lineTo(x, base + A.reduce((q, [a, l, f]) => q + Math.sin(x / l + f) * a, 0)); p.lineTo(w + 20, h + 20); p.closePath(); return p; }, fy = (x) => h - 26 + Math.sin(x / 92 + 1.1) * 8 + Math.sin(x / 37) * 2.5;
    K.far = ridge(h - 48, [[12, 74, 2], [6, 31, .5]]); K.mid = ridge(h - 36, [[9, 110, 4.4], [4, 43, 1]]); K.near = ridge(h - 26, [[8, 92, 1.1], [2.5, 37, 0]]);
    K.tree = new Path2D(); K.cap = new Path2D();
    [.05, .085, .11, .3, .47, .5, .615, .64, .66, .8, .825, .93, .955, .98].forEach((q, i) => { const x = q * w, y = fy(x) + 3, H = 17 + (i * 37 % 13); for (let j = 0; j < 3; j++) { const b = y - H * (.12 + j * .26), r = H * (.3 - j * .07); K.tree.moveTo(x - r, b); K.tree.lineTo(x, b - H * .46); K.tree.lineTo(x + r, b); K.tree.closePath(); K.cap.moveTo(x - r * .55, b - H * .2); K.cap.lineTo(x, b - H * .46); K.cap.lineTo(x + r * .55, b - H * .2); K.cap.quadraticCurveTo(x, b - H * .1, x - r * .55, b - H * .2); } });
  },
  // Część obrazu, która się nie rusza, powstaje raz i potem trafia na płótno gotowa.
  skyWarstwa(Q, nazwa, klucz, w, h, d, rysuj) {
    const L = Q.W || (Q.W = {}), o = L[nazwa] || (L[nazwa] = { c: document.createElement('canvas') });
    if (o.k !== klucz) {
      o.k = klucz; o.c.width = Math.round(w * d); o.c.height = Math.round(h * d);
      const g = o.c.getContext('2d'); g.setTransform(d, 0, 0, d, 0, 0); rysuj(g);
    }
    return o.c;
  },
  skyDraw(now, still, Q) {
    const c = Q.c; if (this.state.scr !== 'wea' || !c || !c.clientWidth) { Q.V = null; return; }
    still = still || !this.state.sky || this.spokoj();
    const dt = Math.min(.15, (now - (Q.T || now)) / 1000); Q.T = now;
    const w = c.clientWidth, h = c.clientHeight, d = Math.min(1.5, window.devicePixelRatio || 1); if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
    if (!Q.K || Q.K.w !== w || Q.K.h !== h) this.skyMake(w, h, Q);
    // Stojące niebo rysujemy ponownie dopiero wtedy, gdy zmieni się pogoda, pora dnia albo rozmiar.
    const K = Q.K, T = Q.cel || (Q.cel = this.skyTarget()), sg = still ? T.v.join() + w + '/' + d : '', skip = still && Q.sg === sg && Q.sc === c, e = 1 - Math.exp(-dt / .28); Q.sg = sg; Q.sc = c; if (skip) return;
    Q.V = !Q.V || still ? T.v.slice() : Q.V.map((v, i) => v + (T.v[i] - v) * e);
    Q.plynie = !still && Q.V.some((v, i) => Math.abs(v - T.v[i]) > (i < 6 ? 1 : .01)); if (!Q.plynie) Q.V = T.v.slice();
    const V = Q.V, [, , , , , , D, dk, ov, clear, cl, gloom, rain, snow, bolt, cold, sx, wind] = V, g = c.getContext('2d'), rgb = (a, al = 1) => `rgba(${a.map((v) => Math.round(v)).join()},${al})`, mx = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f), top = V.slice(0, 3), bot = V.slice(3, 6);
    Q.A = (Q.A || 0) + dt; Q.X = (Q.X || 0) + dt * (3 + wind * .55); const t = Q.A, px = Q.P = (Q.P || 0) + ((Q.M || 0) - (Q.P || 0)) * Math.min(1, dt * 5);
    // Gotowa warstwa trafia na płótno piksel w piksel. W czasie zmiany pogody kolory płyną, więc rysujemy wprost.
    const roz = w + '/' + h + '/' + d, naloz = (o, y) => { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(o, 0, y); g.setTransform(d, 0, 0, d, 0, 0); };
    let G; const kolory = (g) => { const G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, rgb(top)); G.addColorStop(.92, rgb(bot)); g.fillStyle = G; g.fillRect(0, 0, w, h); };
    if (Q.plynie) { g.setTransform(d, 0, 0, d, 0, 0); kolory(g); } else naloz(this.skyWarstwa(Q, 'tlo', rgb(top) + rgb(bot) + roz, w, h, d, kolory), 0);
    const night = Math.max(0, 1 - D * 1.5) * Math.max(0, 1 - ov * 1.06);
    if (night > .02) { g.fillStyle = '#ffffff'; K.st.forEach((q) => { g.globalAlpha = night * (.45 + .45 * Math.sin(t * 1.3 + q.p)); g.beginPath(); g.arc(q.x * w - px * 2, q.y * h, q.r, 0, 7); g.fill(); }); g.globalAlpha = night; const mxx = w * .8 - px * 3, my = h * .47; G = g.createRadialGradient(mxx, my, 8, mxx, my, 90); G.addColorStop(0, 'rgba(190,200,255,.34)'); G.addColorStop(1, 'rgba(190,200,255,0)'); g.fillStyle = G; g.fillRect(mxx - 90, my - 90, 180, 180); g.drawImage(K.moon, mxx - 40, my - 40, 80, 80); g.globalAlpha = 1; }
    const X = w * (.52 + .42 * sx) - px * 3, Y = h * .86 - Math.sin(Math.PI * Math.max(-.1, Math.min(1.1, sx))) * h * .45, sun = clear * Math.min(1, D * 1.6 + dk * .5);
    if (sun > .02) {
      const core = mx([255, 226, 120], [255, 168, 92], dk), R = 150 + Math.sin(t * .8) * 6; g.globalAlpha = sun; G = g.createRadialGradient(X, Y, 10, X, Y, R); G.addColorStop(0, rgb(core, .75)); G.addColorStop(.3, rgb(core, .28)); G.addColorStop(1, rgb(core, 0)); g.fillStyle = G; g.fillRect(X - R, Y - R, R * 2, R * 2);
      g.save(); g.translate(X, Y); g.rotate(t * .05); G = g.createRadialGradient(0, 0, 24, 0, 0, 120); G.addColorStop(0, rgb(core, .34)); G.addColorStop(1, rgb(core, 0)); g.fillStyle = G; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, q = .07 + .03 * Math.sin(t * .9 + i * 1.7); g.moveTo(0, 0); g.lineTo(Math.cos(a - q) * 125, Math.sin(a - q) * 125); g.lineTo(Math.cos(a + q) * 125, Math.sin(a + q) * 125); } g.fill(); g.restore();
      G = g.createRadialGradient(X - 6, Y - 8, 3, X, Y, 27); G.addColorStop(0, '#fffbe6'); G.addColorStop(1, rgb(core)); g.fillStyle = G; g.beginPath(); g.arc(X, Y, 26, 0, 7); g.fill(); g.globalAlpha = 1;
    }
    const n = K.cl.length, vis = .35 + .65 * Math.max(D, dk * .8);
    K.cl.forEach((q, i) => { const a = Math.max(0, Math.min(1, cl * n - i)); if (a < .02) return; const S = 210 * q.z, x = ((q.x * w + Q.X * q.z * .9) % (w * 1.3 + 60)) - S * .55 - px * 7 * q.z, m = Math.max(0, Math.min(1, (x + S / 2 - w * .3) / (w * .34))), y = q.y * h - 26 + Math.sin(t * .3 + i) * 2, A = a * (.22 + .78 * m) * vis; g.globalAlpha = A * (1 - gloom); if (gloom < .98) g.drawImage(K.light[q.i], x, y, S, S * .524); g.globalAlpha = A * gloom; if (gloom > .02) g.drawImage(K.dark[q.i], x, y, S, S * .524); }); g.globalAlpha = 1;
    const lit = .3 + .7 * D, sw = mx([72, 88, 128], [232, 240, 250], D), hill = (g, p, a, f, o) => { g.save(); g.translate(-px * o, 0); g.fillStyle = rgb(mx(mx(a.map((v) => v * lit), sw, cold * f), bot, o < 4 ? .42 - o * .07 : .08)); g.fill(p); };
    // Wzgórza stoją w miejscu, więc rysujemy je raz i potem tylko nakładamy gotowy obraz.
    const teren = (g) => { hill(g, K.far, [58, 104, 128], .72, 2); g.restore(); hill(g, K.mid, [42, 98, 88], .8, 3.5); g.restore(); hill(g, K.near, [30, 78, 60], .94, 6);
    g.fillStyle = rgb(mx([22, 58, 50].map((v) => v * (.35 + .65 * D)), bot, .06)); g.fill(K.tree); if (cold > .02) { g.globalAlpha = cold * .92; g.fillStyle = rgb(sw); g.fill(K.cap); g.globalAlpha = 1; } g.restore(); };
    const wys = 120, stoi = !Q.plynie && Math.abs(px - (Q.wx ?? 9)) < .02;
    Q.wx = px;
    if (stoi) naloz(this.skyWarstwa(Q, 'teren', V.slice(0, 16).map((v) => v.toFixed(2)).join() + roz, w, wys, d, (g) => { g.translate(0, wys - h); teren(g); }), c.height - Math.round(wys * d)); else teren(g);
    if (rain > .02) {
      const N = K.dr.length * Math.min(1, rain), sl = Math.min(.7, wind / 62); g.lineCap = 'round';
      for (let b = 0; b < 3; b++) {
        // Każda z trzech warstw deszczu to ta sama smuga nałożona wiele razy.
        const l = 9 + b * 5, sm = this.skyWarstwa(Q, 'smuga' + b, sl.toFixed(2) + d, l * sl + 4, l + 4, d, (g) => { g.lineCap = 'round'; g.strokeStyle = `rgba(190,220,250,${.34 + b * .17})`; g.lineWidth = .9 + b * .45; g.beginPath(); g.moveTo(l * sl + 2, l + 2); g.lineTo(2, 2); g.stroke(); });
        for (let i = b; i < N; i += 3) { const q = K.dr[i], sp = 1.5 + b * .55 + q.z * .3, u = (q.y + t * sp) % 1, y = u * (h + 40) - 20, x = ((q.x + t * sl * .3 * sp * h / w + u * sl * h / w) % 1.1) * w; g.drawImage(sm, x - l * sl - 2, y - l - 2, sm.width / d, sm.height / d); }
      }
      { g.strokeStyle = 'rgba(200,226,250,.5)'; g.lineWidth = 1; g.beginPath(); K.sp.forEach((q) => { const u = (q.p + t * 1.7) % 1, x = (q.x * 7.3 + Math.floor(q.p + t * 1.7) * .377) % 1 * w, y = h - 4 - q.y * 18, r = 1 + u * 5; if (u < .55) { g.moveTo(x + r, y); g.ellipse(x, y, r, r * .35, 0, 0, 7); } }); g.globalAlpha = Math.min(1, rain); g.stroke(); g.globalAlpha = 1; }
    }
    if (snow > .02) {
      const N = K.dr.length * Math.min(1, snow);
      for (let b = 0; b < 3; b++) {
        const R = 1.7 + b * .8, pl = this.skyWarstwa(Q, 'platek' + b, '' + d, 2 * R, 2 * R, d, (g) => { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(R, R, R, 0, 7); g.fill(); });
        g.globalAlpha = .5 + b * .2;
        for (let i = b; i < N; i += 3) { const q = K.dr[i], sp = .075 + b * .045 + q.z * .03, u = (q.y + t * sp) % 1, y = u * (h + 16) - 8, x = (((q.x + t * wind * .0011 * (1 + b * .5)) % 1.06) * w) + Math.sin(t * (.7 + q.z * .6) + i) * (5 + b * 4) - px * b * 3, r = 1 + b * .8 + q.z * .7; g.drawImage(pl, x - r, y - r, 2 * r, 2 * r); }
      }
      g.globalAlpha = 1;
    }
    if (bolt > .5 && !still) {
      if (!Q.B || now > Q.B.n) { const x0 = w * (.6 + Math.random() * .3), P = [[x0, 34]]; while (P[P.length - 1][1] < h * .82) { const l = P[P.length - 1]; P.push([l[0] + (Math.random() - .5) * 30, l[1] + 12 + Math.random() * 14]); } Q.B = { t: Q.B ? now : now + 900, n: now + 5200 + Math.random() * 3500, P }; }
      const u = (now - Q.B.t) / 520; if (u >= 0 && u < 1) { const a = Math.pow(1 - u, 2); g.fillStyle = `rgba(206,204,255,${.26 * a})`; g.fillRect(0, 0, w, h); g.beginPath(); Q.B.P.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.lineJoin = 'round'; g.strokeStyle = `rgba(180,170,255,${.4 * a})`; g.lineWidth = 8; g.stroke(); g.strokeStyle = `rgba(255,252,235,${a})`; g.lineWidth = 2.4; g.stroke(); }
    }
    // Przyciemnienie pod napisami.
    naloz(this.skyWarstwa(Q, 'cien', roz, w, h, d, (g) => {
      let G = g.createLinearGradient(0, 0, w * .66, 0); G.addColorStop(0, 'rgba(6,14,30,.52)'); G.addColorStop(.6, 'rgba(6,14,30,.34)'); G.addColorStop(1, 'rgba(6,14,30,0)'); g.fillStyle = G; g.fillRect(0, 0, w * .66, h);
    }), 0);
  },
};
