// Widget pogody na Pulpicie: widok za oknem. Gdy pada albo jest mgła, szyba jest zaparowana i można ją przetrzeć myszą.
// Widok składa się raz, a potem na płótno trafiają gotowe warstwy: widok, para, drobne krople i kilka dużych w ruchu.
// Przy bezchmurnym niebie nic się nie rusza, więc widget nie rysuje ani jednej klatki.
import chmuraA from '../obrazy/chmura-a.webp';
import chmuraB from '../obrazy/chmura-b.webp';
import chmuraC from '../obrazy/chmura-c.webp';
import trawa from '../obrazy/trawa.webp';
import snieg from '../obrazy/snieg.webp';

const OBRAZY = { a: chmuraA, b: chmuraB, c: chmuraC, trawa, snieg };
// Chmury przy danej pogodzie: obraz, środek i podstawa w częściach widgetu, szerokość w częściach wysokości, krycie, prędkość.
const CHMURY = {
  s: [],
  p: [['c', .3, .4, .62, .8, 1.5], ['b', .78, .56, 1.02, 1, 2.6]],
  c: [['b', .16, .4, 1.25, .75, 1.6], ['c', .96, .36, 1, .8, 2.1], ['a', .62, .68, 1.12, 1, 3]],
  r: [['b', .12, .5, 1.1, .4, 0], ['a', .58, .69, 1.06, 1, 0]],
  n: [['b', .1, .46, 1.1, .5, 0], ['a', .6, .66, 1, .95, 0]],
  t: [['b', .1, .46, 1.3, .8, 0], ['c', .95, .4, 1.05, .8, 0], ['a', .58, .7, 1.16, 1, 0]],
};
const plotno = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const los = (a, b) => a + Math.random() * (b - a);
const mx = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const rgb = (a, al = 1) => `rgba(${a.map((v) => Math.round(v)).join()},${al})`;

export const szyba = {
  szDef() {
    this.szy = {};
    this.szRef = (e) => { this.szy.c = e; if (!e) this.szy = {}; };
  },
  // Ile klatek na sekundę potrzebuje szyba.
  szFps() {
    const Q = this.szy;
    if (!this.state.sky || !Q.c || !Q.stan) return 0;
    if (Q.znika || Q.palec > performance.now()) return 40;
    if (Q.duze.some((k) => k.v > 0)) return 30;
    if (Q.stan.k === 'n') return 24;
    // Chmury płyną wolno, a krople, które dopiero rosną, prawie stoją.
    return Q.stan.szklo ? 12 : Q.stan.chmury.some((x) => x[5]) ? 10 : 0;
  },
  szObrazy() {
    if (!this.szO) {
      this.szO = {};
      Promise.all(Object.entries(OBRAZY).map(([k, src]) => { const i = new Image(); i.src = src; return i.decode().then(() => { this.szO[k] = i; }); }))
        .then(() => { this.szGotowe = true; this.odswiezObraz(); }).catch((e) => console.error(e));
    }
    return this.szGotowe;
  },
  szStan() {
    const c = this.cities[Math.min(this.state.wh, this.cities.length - 1)], X = this.weaHour(c, c.h), V = this.skyTarget(true).v, k = { m: 's', q: 'p' }[X.k] || X.k, mgla = X.o === 'Mgła';
    return { k, mgla, V, zimno: V[15] > .8, szklo: k === 'r' || k === 't' || k === 'n' || mgla, chmury: CHMURY[k], miasto: this.state.wh, deszcz: k === 'r' || k === 't' ? V[12] : 0 };
  },

  /* ---------- widok za oknem ---------- */
  // Obraz przyciemniony i zabarwiony na daną porę dnia.
  szBarwa(o, w, h, tony) {
    const c = plotno(w, h), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(o, 0, 0, c.width, c.height); g.globalCompositeOperation = 'source-atop';
    for (const [kol, a] of tony) if (a > .01) { g.fillStyle = rgb(kol, a); g.fillRect(0, 0, c.width, c.height); }
    return c;
  },
  szWidok(Q, w, h) {
    const S = Q.stan, V = S.V, top = V.slice(0, 3), bot = V.slice(3, 6), D = V[6], dk = V[7], ov = V[8], gloom = V[11], noc = 1 - Math.min(1, D * 1.25), g = (Q.tlo = plotno(w, h)).getContext('2d'), O = this.szO;
    let G = g.createLinearGradient(0, 0, 0, h * .86); G.addColorStop(0, rgb(top)); G.addColorStop(.55, rgb(mx(top, bot, .62))); G.addColorStop(1, rgb(bot)); g.fillStyle = G; g.fillRect(0, 0, w, h);
    const gwiazdy = Math.max(0, noc * (1 - ov * 1.1)), sx = Math.max(0, Math.min(1, V[16])), X = w * (.56 + .3 * sx), Y = h * (.56 - .3 * Math.sin(Math.PI * sx)), slonce = V[9] * Math.min(1, D * 1.6 + dk * .5);
    if (gwiazdy > .02) {
      const r = ((q) => () => (q = (q * 16807) % 2147483647) / 2147483647)(77); g.fillStyle = '#ffffff';
      for (let i = 0; i < 90; i++) { const y = r() * .72; g.globalAlpha = gwiazdy * (.2 + r() * .75) * (1 - y); g.beginPath(); g.arc(r() * w, y * h, h * (.0014 + r() * .0022), 0, 7); g.fill(); }
      const x = w * .76, y = h * .3, R = h * .075; g.globalAlpha = gwiazdy;
      G = g.createRadialGradient(x, y, R * .6, x, y, R * 5); G.addColorStop(0, 'rgba(196,208,255,.34)'); G.addColorStop(1, 'rgba(196,208,255,0)'); g.fillStyle = G; g.fillRect(x - R * 5, y - R * 5, R * 10, R * 10);
      G = g.createRadialGradient(x - R * .4, y - R * .4, R * .1, x, y, R); G.addColorStop(0, '#fffdf4'); G.addColorStop(.7, '#e6e8f2'); G.addColorStop(1, '#b9c0d6'); g.fillStyle = G; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
      g.fillStyle = 'rgba(140,150,184,.34)'; g.filter = `blur(${R * .09}px)`; for (const [a, b, q] of [[-.3, -.15, .26], [.28, .1, .2], [-.05, .42, .17], [.2, -.45, .13]]) { g.beginPath(); g.arc(x + a * R, y + b * R, q * R, 0, 7); g.fill(); }
      g.filter = 'none'; g.globalAlpha = 1;
    }
    if (slonce > .02) {
      const s = mx([255, 240, 205], [255, 178, 104], dk), R = h * .95; g.globalAlpha = slonce; g.globalCompositeOperation = 'screen';
      G = g.createRadialGradient(X, Y, 0, X, Y, R); G.addColorStop(0, rgb(s, .95)); G.addColorStop(.055, rgb(s, .7)); G.addColorStop(.12, rgb(s, .42)); G.addColorStop(.24, rgb(s, .22)); G.addColorStop(.5, rgb(s, .08)); G.addColorStop(1, rgb(s, 0)); g.fillStyle = G; g.fillRect(0, 0, w, h);
      G = g.createRadialGradient(X, Y, 0, X, Y, h * .062); G.addColorStop(0, '#fffefa'); G.addColorStop(.72, '#fffaf0'); G.addColorStop(1, 'rgba(255,248,232,0)'); g.fillStyle = G; g.beginPath(); g.arc(X, Y, h * .062, 0, 7); g.fill();
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
    const tony = [[[255, 255, 255], V[9] * D * .3], [[60, 78, 108], gloom * .34], [[255, 142, 92], dk * (1 - ov * .6) * .34], [[13, 19, 44], noc * (.8 - dk * .35 - ov * .14)]];
    Q.obl = S.chmury.map(([n, x, y, sz, al, v]) => { const o = O[n], W = sz * h, H = W * o.height / o.width; return { o: this.szBarwa(o, W, H, tony), x: x * w - W / 2, y: y * h - H, W, al, v: v * h / 322 }; });
    // Wzgórze trzyma proporcje: w szerokim widgecie widać więcej łąki, w wąskim jej środek.
    const o = O[S.zimno ? 'snieg' : 'trawa'], W = Math.max(w, h * 1.62), H = W * o.height / o.width, dol = Math.min(H, h * .52);
    Q.ziemia = plotno(w, h); const z = Q.ziemia.getContext('2d');
    z.drawImage(this.szBarwa(o, W, H, [[[206, 196, 96], S.zimno ? 0 : V[9] * D * .12], [[52, 74, 88], gloom * .3], [[255, 128, 66], dk * .2], [[6, 12, 30], noc * (.74 - dk * .25)]]), (w - W) * .72, h - dol);
    // Dal ginie we mgle.
    z.globalCompositeOperation = 'source-atop'; G = z.createLinearGradient(0, h - dol, 0, h); G.addColorStop(0, rgb(bot, .34 + gloom * .16)); G.addColorStop(.5, rgb(bot, .06)); G.addColorStop(1, 'rgba(6,14,24,.3)'); z.fillStyle = G; z.fillRect(0, 0, w, h);
    // Lekkie przyciemnienie pod napisami.
    Q.cien = plotno(w, h); const q = Q.cien.getContext('2d'); G = q.createRadialGradient(0, 0, 0, 0, 0, h * .95); G.addColorStop(0, 'rgba(8,20,44,.42)'); G.addColorStop(1, 'rgba(8,20,44,0)'); q.fillStyle = G; q.fillRect(0, 0, w, h); G = q.createLinearGradient(0, h * .6, 0, h); G.addColorStop(0, 'rgba(6,14,26,0)'); G.addColorStop(1, 'rgba(6,14,26,.4)'); q.fillStyle = G; q.fillRect(0, h * .6, w, h * .4);
  },
  szZloz(Q, g, w, h) {
    g.drawImage(Q.tlo, 0, 0);
    for (const c of Q.obl) { g.globalAlpha = c.al; g.drawImage(c.o, c.v ? (((c.x + c.W + Q.wiatr * c.v) % (w + c.W)) + w + c.W) % (w + c.W) - c.W : c.x, c.y); }
    g.globalAlpha = 1; g.drawImage(Q.ziemia, 0, 0);
  },

  /* ---------- szyba ---------- */
  szSzklo(Q, w, h, odNowa) {
    const S = Q.stan, g = (Q.widok = plotno(w, h)).getContext('2d'); this.szZloz(Q, g, w, h);
    // Zaparowany widok: rozmyty na małym płótnie i lekko rozjaśniony mleczną barwą.
    const m = plotno(w / 4, h / 4), q = m.getContext('2d'), r = h / 4 * .042; q.filter = `blur(${r}px)`; q.drawImage(Q.widok, -r * 2, -r * 2, m.width + r * 4, m.height + r * 4); q.filter = 'none';
    q.fillStyle = rgb(mx([84, 98, 134], [168, 184, 206], S.V[6]), S.mgla ? .42 : S.k === 'n' ? .26 : .17 + .1 * (1 - S.V[6])); q.fillRect(0, 0, m.width, m.height);
    Q.mleko = m;
    if (odNowa || !Q.para) {
      // Maska mówi, gdzie jest para. Kolor dokładamy osobno, bo wielokrotne nakładanie go na siebie psułoby odcienie.
      Q.maska = plotno(w, h); Q.para = plotno(w, h); Q.rosa = plotno(w, h); Q.duze = [];
      const p = Q.maska.getContext('2d'); p.fillStyle = '#000'; p.fillRect(0, 0, w, h);
      if (S.k === 'n') this.szSzron(Q, w, h);
      if (S.deszcz) {
        // Szyba nie zaczyna od zera: po części kropel zostały już smugi.
        for (let i = 0; i < 7; i++) { const x = los(.03, .97) * w, y0 = los(-.2, .5) * h, y1 = y0 + los(.3, .9) * h, s = los(.016, .034) * h; for (let y = y0; y < y1; y += s * .5) this.szZetrzyj(Q, x + Math.sin(y / h * 9 + i) * s * .3, y, s, .3); }
        for (let i = 0, n = Math.round(w * h / (h * h) * (70 + 90 * S.deszcz)); i < n; i++) this.szKropelka(Q, w, h);
        for (let i = 0; i < 4; i++) this.szDuza(Q, w, h, los(.05, .8) * h);
      }
    }
    Q.nowaPara = true;
  },
  // Mróz trzyma się brzegów szyby.
  szSzron(Q, w, h) {
    const p = Q.maska.getContext('2d'); p.save(); p.globalCompositeOperation = 'destination-out'; p.translate(w * .54, h * .46); p.scale(w / h, 1);
    const G = p.createRadialGradient(0, 0, h * .2, 0, 0, h * .62); G.addColorStop(0, 'rgba(0,0,0,1)'); G.addColorStop(.55, 'rgba(0,0,0,.75)'); G.addColorStop(1, 'rgba(0,0,0,0)'); p.fillStyle = G; p.fillRect(-h, -h, h * 2, h * 2); p.restore();
  },
  // Miękki ślad w parze; sila mówi, ile pary znika za jednym dotknięciem.
  szZetrzyj(Q, x, y, r, sila) {
    if (!Q.pedzel) { const c = Q.pedzel = plotno(64, 64), g = c.getContext('2d'), G = g.createRadialGradient(32, 32, 0, 32, 32, 32); G.addColorStop(0, '#000'); G.addColorStop(.5, 'rgba(0,0,0,.85)'); G.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = G; g.fillRect(0, 0, 64, 64); }
    const g = Q.maska.getContext('2d'); Q.nowaPara = true; g.globalCompositeOperation = 'destination-out'; g.globalAlpha = sila; g.drawImage(Q.pedzel, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  },
  // Kropla działa jak mała soczewka: pokazuje widok pomniejszony i do góry nogami.
  szKropla(g, Q, x, y, rx, ry, al) {
    const w = Q.widok.width, h = Q.widok.height, zx = Math.min(w, rx * 9), zy = Math.min(h, ry * 9), sx = Math.max(0, Math.min(w - zx, x - zx / 2)), sy = Math.max(0, Math.min(h - zy, y - zy / 2));
    g.save(); g.globalAlpha = al; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.clip();
    g.translate(x, y); g.scale(1, -1); g.drawImage(Q.widok, sx, sy, zx, zy, -rx, -ry, rx * 2, ry * 2); g.scale(1, -1);
    let G = g.createLinearGradient(-rx * .3, -ry, rx * .3, ry); G.addColorStop(0, 'rgba(4,14,30,.5)'); G.addColorStop(.45, 'rgba(4,14,30,.08)'); G.addColorStop(1, 'rgba(255,255,255,.3)'); g.fillStyle = G; g.fillRect(-rx, -ry, rx * 2, ry * 2);
    g.scale(rx, ry); G = g.createRadialGradient(0, 0, .62, 0, 0, 1); G.addColorStop(0, 'rgba(4,12,26,0)'); G.addColorStop(1, 'rgba(4,12,26,.42)'); g.fillStyle = G; g.fillRect(-1, -1, 2, 2);
    g.fillStyle = 'rgba(255,255,255,.72)'; g.beginPath(); g.ellipse(-.34, -.46, .2, .11, -.6, 0, 7); g.fill(); g.restore();
  },
  szKropelka(Q, w, h, x = Math.random() * w, y = Math.random() * h, r = h * (.004 + .0115 * Math.pow(Math.random(), 2.2))) { this.szKropla(Q.rosa.getContext('2d'), Q, x, y, r, r * los(.85, 1.2), .9); },
  szDuza(Q, w, h, y = los(-.02, .55) * h, x = los(.04, .96) * w) { if (Q.duze.length < 9) Q.duze.push({ x, y, r: h * .006, R: h * los(.02, .035), v: 0, cel: 0, t: los(.4, 3.5), wy: 1, f: Math.random() * 7, od: 0 }); },
  szRuch(Q, w, h, dt) {
    const S = Q.stan, ro = Q.rosa.getContext('2d');
    // Szyba powoli znów zachodzi parą, a w puste miejsca wracają drobne krople.
    Q.mgT = (Q.mgT || 0) + dt;
    if (Q.mgT > .3) {
      Q.mgT = 0; Q.mgN = (Q.mgN || 0) + 1;
      // Większy krok co chwilę zamiast małego za każdym razem: bardzo małe giną w zaokrągleniach i para nigdy by nie wróciła.
      if (S.k !== 'n' && Q.mgN % 2) { const p = Q.maska.getContext('2d'); p.fillStyle = `rgba(0,0,0,${S.mgla ? .07 : .06})`; p.fillRect(0, 0, w, h); Q.nowaPara = true; }
      if (S.deszcz) for (let i = 0; i < 1 + S.deszcz * 2; i++) if (Math.random() < .55) this.szKropelka(Q, w, h);
      // Drobne krople też wysychają, inaczej z czasem zakryłyby wszystko.
      if (S.deszcz) { ro.globalCompositeOperation = 'destination-out'; const x = Math.random() * w, y = Math.random() * h, r = h * .035; ro.beginPath(); ro.arc(x, y, r, 0, 7); ro.fill(); ro.globalCompositeOperation = 'source-over'; }
    }
    if (S.deszcz) { Q.nowa = (Q.nowa ?? 1) - dt * (.35 + S.deszcz * .6) * Math.min(2, w / h); if (Q.nowa < 0) { Q.nowa = los(.5, 1.6); if (Q.duze.length < 4 + S.deszcz * 3) this.szDuza(Q, w, h); } }
    for (const k of Q.duze) {
      k.r += (k.R - k.r) * Math.min(1, dt * 1.4); k.t -= dt;
      // Kropla to rusza, to przystaje, jak na prawdziwej szybie.
      if (k.t < 0) { const stoi = k.cel > 0 && Math.random() < .45; k.cel = stoi ? 0 : h * los(.07, .42); k.t = stoi ? los(.3, 1.6) : los(.35, 1.3); }
      k.v += (k.cel - k.v) * Math.min(1, dt * (k.cel > k.v ? 3.2 : 6)); if (k.v < h * .004 && !k.cel) k.v = 0;
      if (!k.v) continue;
      const krok = k.v * dt, n = Math.max(1, Math.ceil(krok / (k.r * .7)));
      for (let i = 0; i < n; i++) {
        k.y += krok / n; k.x += Math.sin(k.y / h * 13 + k.f) * krok / n * .1; k.od += krok / n;
        this.szZetrzyj(Q, k.x, k.y - k.r * .4, k.r * 1.35, .3);
        ro.globalCompositeOperation = 'destination-out'; ro.beginPath(); ro.ellipse(k.x, k.y, k.r * 1.1, k.r * 1.3, 0, 0, 7); ro.fill(); ro.globalCompositeOperation = 'source-over';
      }
      // Po drodze zostawia za sobą okruchy wody i trochę maleje.
      if (k.od > h * .06) { k.od = -h * los(0, .06); this.szKropelka(Q, w, h, k.x + los(-.4, .4) * k.r, k.y - k.r * 2.4, k.r * los(.16, .36)); k.R *= .985; }
    }
    Q.duze = Q.duze.filter((k) => k.y < h + k.r * 3);
  },
  // Mysz przeciera szybę. Czasem z dolnego brzegu śladu spływa kropla.
  szMysz(e) {
    const Q = this.szy, S = Q.stan; if (!S || !S.szklo || !Q.para || this.tryb < 2 || this.spokoj() || !this.state.sky) return;
    const b = Q.c.getBoundingClientRect(), z = Q.para.width / b.width, x = (e.clientX - b.left) * z, y = (e.clientY - b.top) * z, h = Q.para.height, r = h * .075, t = performance.now();
    const M = Q.mysz && t - Q.mysz.t < 160 ? Q.mysz : { x, y }, d = Math.hypot(x - M.x, y - M.y), n = Math.max(1, Math.ceil(d / (r * .3))), ro = Q.rosa.getContext('2d');
    for (let i = 1; i <= n; i++) { const X = M.x + (x - M.x) * i / n, Y = M.y + (y - M.y) * i / n; this.szZetrzyj(Q, X, Y, r, .5); ro.globalCompositeOperation = 'destination-out'; ro.beginPath(); ro.arc(X, Y, r * .72, 0, 7); ro.fill(); ro.globalCompositeOperation = 'source-over'; }
    Q.duze = Q.duze.filter((k) => Math.hypot(k.x - x, k.y - y) > r * .8);
    Q.mysz = { x, y, t }; Q.palec = t + 180; Q.starte = (Q.starte || 0) + d;
    if (S.deszcz && Q.starte > h * .9) { Q.starte = 0; this.szDuza(Q, Q.para.width, h, Math.min(h * .9, y + r * .8), x + los(-.5, .5) * r); }
    this.budz();
  },

  szSnieg(Q, g, w, h, t) {
    if (!Q.platki) { Q.platki = Array.from({ length: Math.round(70 * Math.min(2, w / h)) }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() })); const c = Q.platek = plotno(32, 32), q = c.getContext('2d'), G = q.createRadialGradient(16, 16, 0, 16, 16, 16); G.addColorStop(0, '#fff'); G.addColorStop(.35, 'rgba(255,255,255,.85)'); G.addColorStop(1, 'rgba(255,255,255,0)'); q.fillStyle = G; q.fillRect(0, 0, 32, 32); }
    for (const q of Q.platki) { const r = h * (.006 + q.z * q.z * .014), y = ((q.y + t * (.05 + q.z * .09)) % 1) * (h + 4 * r) - 2 * r, x = ((q.x + t * .006 * (1 + q.z)) % 1) * w + Math.sin(t * (.6 + q.z) + q.x * 40) * h * .02; g.globalAlpha = .45 + q.z * .45; g.drawImage(Q.platek, x - r, y - r, r * 2, r * 2); }
    g.globalAlpha = 1;
  },
  szPiorun(Q, g, w, h, now) {
    if (!Q.B || now > Q.B.n) { const P = [[w * los(.5, .86), h * .4]]; while (P[P.length - 1][1] < h * .72) { const l = P[P.length - 1]; P.push([l[0] + los(-.05, .05) * h, l[1] + los(.03, .075) * h]); } Q.B = { t: Q.B ? now : now + 1200, n: now + los(5500, 10500), P }; }
    const u = (now - Q.B.t) / 560; if (u < 0 || u >= 1) return 0;
    const a = Math.pow(1 - u, 2) * (u > .16 && u < .26 ? .35 : 1);
    g.beginPath(); Q.B.P.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.lineJoin = 'round'; g.strokeStyle = `rgba(178,176,255,${.4 * a})`; g.lineWidth = h * .026; g.stroke(); g.strokeStyle = `rgba(255,253,244,${a})`; g.lineWidth = h * .007; g.stroke();
    return a;
  },

  szDraw(now, still) {
    const Q = this.szy, c = Q.c; if (!c || !c.clientWidth || !this.szObrazy()) return;
    still = still || !this.state.sky;
    if (!Q.cel) {
      const S = this.szStan(), d = Math.min(1.5, window.devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d);
      Q.cel = S; const klucz = S.V.map((v, i) => (i < 6 ? Math.round(v / 2) : v.toFixed(2))).slice(0, 17).join() + [S.k, S.mgla, w, h];
      if (klucz !== Q.klucz) {
        const P = Q.stan, inny = !P || P.k !== S.k || P.mgla !== S.mgla || P.miasto !== S.miasto, rozmiar = Q.w !== w || Q.h !== h;
        // Nowa pogoda przenika się z poprzednią.
        if (P && inny && !rozmiar && !still) { Q.stary = plotno(w, h); Q.stary.getContext('2d').drawImage(c, 0, 0); Q.znika = now + 600; }
        if (rozmiar) { c.width = Q.w = w; c.height = Q.h = h; }
        Q.klucz = klucz; Q.stan = S; Q.wiatr = Q.wiatr || 0; Q.duze = inny || rozmiar ? [] : Q.duze; Q.rys = false;
        this.szWidok(Q, w, h);
        if (S.szklo) this.szSzklo(Q, w, h, inny || rozmiar); else Q.widok = Q.maska = Q.para = Q.rosa = Q.mleko = null;
      }
    }
    const S = Q.stan, w = Q.w, h = Q.h, f = this.szFps();
    // Pętla bywa szybsza, niż trzeba szybie, na przykład w czasie przenoszenia widgetu.
    if (Q.rys && (still || !f || now - Q.T < 800 / f)) return;
    const dt = still || !Q.rys ? 0 : Math.min(.12, (now - Q.T) / 1000), g = c.getContext('2d'); Q.T = now; Q.rys = true; Q.wiatr += dt;
    if (S.szklo) {
      if (dt) this.szRuch(Q, w, h, dt);
      g.drawImage(Q.widok, 0, 0);
      const blask = S.k === 't' && !still ? this.szPiorun(Q, g, w, h, now) : 0;
      if (S.k === 'n') this.szSnieg(Q, g, w, h, Q.wiatr);
      if (Q.nowaPara) { const p = Q.para.getContext('2d'); Q.nowaPara = false; p.globalCompositeOperation = 'copy'; p.drawImage(Q.mleko, 0, 0, w, h); p.globalCompositeOperation = 'destination-in'; p.drawImage(Q.maska, 0, 0); }
      g.drawImage(Q.para, 0, 0);
      if (blask) { g.fillStyle = `rgba(206,208,255,${.3 * blask})`; g.fillRect(0, 0, w, h); }
      g.drawImage(Q.rosa, 0, 0);
      for (const k of Q.duze) { const s = Math.min(1, k.v / (h * .3)); this.szKropla(g, Q, k.x, k.y, k.r * (1 - s * .12), k.r * (1.12 + s * .4), Math.min(1, k.r / (h * .009))); }
    } else this.szZloz(Q, g, w, h);
    g.drawImage(Q.cien, 0, 0);
    if (Q.znika) { const a = (Q.znika - now) / 600; if (a > 0) { g.globalAlpha = a * a * (3 - 2 * a); g.drawImage(Q.stary, 0, 0); g.globalAlpha = 1; } else Q.znika = Q.stary = null; }
  },
};
