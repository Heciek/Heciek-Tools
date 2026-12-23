// Przenoszenie elementów ręką: widgety na Pulpicie i klipy na osi czasu.
// Złapany element wisi na kursorze, przechyla się zależnie od prędkości ręki, a puszczony dosuwa się na sprężynie.
// Położenie idzie prosto do stylu elementu, więc ruch myszy nie przelicza całego ekranu. Klatki daje wspólna pętla z app.js.
const RUCH = [900, 54], LOT = [250, 27], PRZECHYL = [190, 16], UNIES = [320, 26]; // sztywność i tłumienie sprężyn

const sprezyna = (P, x, v, cel, [k, c], dt) => { P[v] += ((cel - P[x]) * k - P[v] * c) * dt; P[x] += P[v] * dt; };

export const przenoszenie = {
  // o: { k nazwa, el element, x, y początek, w szerokość, ox, oy punkt chwytu, tylkoX, klatka(P) co klatkę, meta() miejsce docelowe, koniec() }
  // Zwraca obiekt, w którym chwytający ustawia cel: P.tx i P.ty. Puszczenie: P.pusc = true.
  przStart(o) {
    if (this.prz) this.przKoniec();
    const P = this.prz = { ...o, tx: o.x, ty: o.y, vx: 0, vy: 0, kat: o.kat || 0, vk: 0, sk: o.sk || 1, vs: 0, reka: 0, max: Math.max(1.4, Math.min(5.5, 2300 / o.w)), T: performance.now(), pusc: false };
    P.el.style.transformOrigin = o.ox + 'px ' + o.oy + 'px';
    P.el.style.willChange = 'transform';
    this.budz(true);
    return P;
  },
  przKrok(now) {
    const P = this.prz; if (!P) return;
    if (!P.el.isConnected) return this.przKoniec();
    const dt = Math.min(.05, Math.max(0, (now - P.T) / 1000)), cicho = this.spokoj(); P.T = now;
    if (!P.pusc && P.klatka) P.klatka(P, dt);
    if (this.prz !== P) return;
    if (P.pusc) [P.tx, P.ty] = P.meta();
    if (cicho) { P.x = P.tx; P.y = P.ty; if (P.pusc) return this.przKoniec(); } else {
      for (let n = Math.ceil(dt / .004), h = dt / n, i = 0; i < n; i++) {
        const S = P.pusc ? LOT : RUCH;
        sprezyna(P, 'x', 'vx', P.tx, S, h); sprezyna(P, 'y', 'vy', P.ty, S, h);
        // Przechył bierze się z prędkości ręki, lekko wygładzonej, żeby drżenie myszy go nie szarpało.
        P.reka += ((P.pusc ? 0 : P.vx) - P.reka) * Math.min(1, h * 22);
        sprezyna(P, 'kat', 'vk', P.max * Math.tanh(P.reka / 750), PRZECHYL, h);
        sprezyna(P, 'sk', 'vs', P.pusc ? 1 : 1 + Math.min(.03, 9 / P.w), UNIES, h);
      }
      if (P.pusc && Math.abs(P.x - P.tx) + Math.abs(P.y - P.ty) < .5 && Math.abs(P.vx) + Math.abs(P.vy) < 12 && Math.abs(P.kat) < .06) return this.przKoniec();
    }
    P.el.style.transform = (P.tylkoX ? `translateX(${P.x.toFixed(2)}px)` : `translate(${P.x.toFixed(2)}px, ${P.y.toFixed(2)}px)`) + (cicho ? '' : ` rotate(${P.kat.toFixed(3)}deg) scale(${P.sk.toFixed(4)})`);
  },
  // Kończy od razu: element staje dokładnie na swoim miejscu.
  przKoniec() {
    const P = this.prz; if (!P) return;
    this.prz = null;
    const [x, y] = P.meta(), s = P.el.style;
    s.transform = P.tylkoX ? `translateX(${x}px)` : `translate(${x}px, ${y}px)`;
    s.transformOrigin = s.willChange = '';
    P.koniec();
  },
};
