// Wykres liniowy. Linię rysujemy raz na pomiar, a między pomiarami tylko kopiujemy gotowy obraz przesunięty o całe piksele.
// Kopiowanie na płótno jest tańsze niż przesuwanie elementu stylem, bo wtedy przeglądarka od nowa układa wszystkie warstwy ekranu.
import { TLA } from './tlo.js';

const PROGI = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const LEWA = 44; // miejsce na podpisy osi
const PUNKTY = 60; // tyle odstępów widać na raz
const KROKOW = 20; // najwyżej tyle przesunięć na sekundę

export const wykres = {
  // Górna granica wykresu sieci dobrana do tego, co na nim widać.
  skala(set) {
    const m = Math.max(...set.map((a) => Math.max(0, ...a.slice(-62)))) * 1.05;
    return PROGI.find((p) => p >= m) || m;
  },

  // e: miejsce na wykres. set: serie, maks: wartość na górze, etyk: podpisy osi, wersja: numer danych,
  // okres: ile ms mija między punktami, od: kiedy przybył ostatni punkt, stare: poprzedni wykres w skali 0 do 1.
  plot(e, { set, cols, maks, etyk, wersja, okres, od, stare }) {
    if (!e) return;
    const W = e.wykres || this.wyNowy(e), d = Math.min(2, devicePixelRatio || 1), motyw = this.thk();
    if (!W.w || W.nieznany) { W.w = e.clientWidth; W.h = e.clientHeight; W.nieznany = false; }
    if (!W.w) return;
    const rozmiar = W.w + 'x' + W.h + '/' + d, os = rozmiar + motyw + etyk, linia = rozmiar + motyw + wersja + cols + maks, jedzie = this.tryb === 2 && !this.spokoj();
    if (W.kOs !== os) { W.kOs = os; this.wyOs(W, d, etyk); }
    if (W.kLinia !== linia || stare) {
      const zmiana = W.maks && Math.abs(W.maks - maks) > maks * 0.01 && jedzie;
      Object.assign(W, { kLinia: linia, d, perla: !!TLA[motyw] || motyw === 'per' || motyw === 'app', set, cols: cols.map((x) => this.cx(x, e)) });
      if (stare) { W.ruch = { t: 0, ms: 420, stare }; W.maks = maks; } else if (zmiana) W.ruch = { t: 0, ms: 350, od: W.maks, do: maks }; else if (!W.ruch || !W.ruch.do) W.maks = maks;
      this.wyLinia(W, performance.now());
    }
    this.wyJazda(W, okres, od, jedzie);
  },

  wyNowy(e) {
    const el = (t, s) => { const x = document.createElement(t); x.style.cssText = 'position:absolute;top:0;' + s; return x; };
    const W = { os: el('canvas', 'left:0;width:100%;height:100%'), okno: el('div', `left:${LEWA}px;right:0;height:100%;overflow:hidden`), lin: document.createElement('canvas'), wid: el('canvas', 'left:0') };
    W.okno.className = 'wyk'; W.okno.append(W.wid); e.append(W.os, W.okno);
    // Rozmiar czytamy tylko wtedy, gdy się zmienił.
    W.ro = new ResizeObserver(() => { if (!e.isConnected) return W.ro.disconnect(); if (e.clientWidth !== W.w || e.clientHeight !== W.h) { W.nieznany = true; this.wykresy(); } });
    W.ro.observe(e);
    return (e.wykres = W);
  },

  wyOs(W, d, etyk) {
    const c = W.os, g = c.getContext('2d'), top = 8, bot = W.h - 8;
    c.width = Math.round(W.w * d); c.height = Math.round(W.h * d);
    g.setTransform(d, 0, 0, d, 0, 0);
    g.font = '13px Inter, Segoe UI, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = this.cx('var(--ga0)', c); g.strokeStyle = this.cx('var(--g26)', c); g.lineWidth = 1;
    [0, 0.5, 1].forEach((v, i) => { const y = bot - v * (bot - top); g.fillText(etyk[i], 0, y); g.beginPath(); g.moveTo(LEWA, y); g.lineTo(W.w, y); g.stroke(); });
  },

  wyLinia(W, now) {
    const { d, h, set, cols, lin: c } = W, sx = (W.w - LEWA) / PUNKTY, w = Math.ceil((W.w - LEWA + sx + 2) * d), r = W.ruch, top = 8, bot = h - 8;
    let k = 1, stare = null;
    if (r) {
      if (!r.t) r.t = now;
      const p = Math.min(1, Math.max(0, (now - r.t) / r.ms)); k = 1 - Math.pow(1 - p, 3);
      if (r.do) W.maks = r.od + (r.do - r.od) * k; else if (p < 1) stare = r.stare;
      if (p < 1) { cancelAnimationFrame(W.raf); W.raf = requestAnimationFrame((t) => { this.wyLinia(W, t); this.wyKrok(W, performance.now()); }); } else W.ruch = null;
    }
    if (c.width !== w || c.height !== Math.round(h * d)) { c.width = w; c.height = Math.round(h * d); }
    const o = W.wid, ow = Math.round((W.w - LEWA) * d);
    if (o.width !== ow || o.height !== c.height) { o.width = ow; o.height = c.height; o.style.width = ow / d + 'px'; o.style.height = h + 'px'; }
    W.nowa = true;
    const g = c.getContext('2d'), y = (v) => bot - Math.min(1.02, v) * (bot - top);
    // Całe płótno, w pikselach ekranu. W jednostkach strony przy powiększeniu poniżej 100% zostawał nieczyszczony pas z prawej.
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(d, 0, 0, d, 0, 0); g.lineJoin = 'round'; g.lineWidth = 2;
    for (let i = set.length - 1; i >= 0; i--) {
      const a = set[i].slice(-62), brak = 62 - a.length;
      if (a.length < 2) continue;
      const o = stare && (stare[i] || stare[0]), s = o && o.length >= a.length ? o.slice(-a.length) : null;
      const P = a.map((v, j) => { v /= W.maks; return [(j + brak) * sx, y(s ? s[j] + (v - s[j]) * k : v)]; }), n = P.length - 1;
      g.beginPath(); g.moveTo(P[0][0], P[0][1]);
      for (let j = 1; j < n; j++) g.quadraticCurveTo(P[j][0], P[j][1], (P[j][0] + P[j + 1][0]) / 2, (P[j][1] + P[j + 1][1]) / 2);
      g.lineTo(P[n][0], P[n][1]); g.strokeStyle = cols[i]; g.stroke();
      if (i === 0) { g.lineTo(P[n][0], bot); g.lineTo(P[0][0], bot); g.closePath(); g.fillStyle = cols[0] + '1a'; if (W.perla) { const G = g.createLinearGradient(0, top, 0, bot); G.addColorStop(0, cols[0] + '4d'); G.addColorStop(1, cols[0] + '05'); g.fillStyle = G; } g.fill(); }
    }
  },

  // Między pomiarami obraz jedzie o jeden odstęp. Każdy krok to całe piksele ekranu, żeby linia była ostra.
  wyJazda(W, okres, od, jedzie) {
    const sx = (W.w - LEWA) / PUNKTY, pikseli = sx * W.d, krok = Math.max(1, Math.ceil(pikseli / (KROKOW * okres / 1000)));
    Object.assign(W, { okres, od, jedzie, sx, krok: krok / W.d, n: Math.max(1, Math.round(pikseli / krok)) });
    this.wyKrok(W, performance.now());
  },
  wyKrok(W, now) {
    const x = W.jedzie ? -W.krok * Math.max(0, Math.min(W.n, Math.floor((now - W.od) / W.okres * W.n + .1))) : -W.sx;
    if (x === W.x && !W.nowa) return;
    W.x = x; W.nowa = false;
    const g = W.wid.getContext('2d');
    g.globalCompositeOperation = 'copy'; g.drawImage(W.lin, Math.round(x * W.d), 0);
  },
  // Wykres na otwartym ekranie, o ile jest w ruchu.
  wyTen() { const e = { home: this.nv, int: this.lvc, res: this.rc }[this.state.scr], W = e && e.wykres; return W && W.jedzie && W.w ? W : null; },
  // Kiedy wypada następny krok.
  wyNast(W, now) { const T = W.okres / W.n; return W.od + (Math.floor((now - W.od) / T + .1) + 1) * T; },
};
