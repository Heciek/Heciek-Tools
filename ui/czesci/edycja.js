// Ekran Edycja: oś czasu, podgląd i eksport montażu.
import { wolaj, adresPliku, blad } from '../most.js';
import { ile, nazwa, pl } from './liczby.js';
import { ROZ_MEDIA } from './konwersja.js';
import { $t } from './jezyk.js';

const ROZ = ROZ_MEDIA.filter((x) => x !== 'gif');
const KL = 20; // tyle klatek ma pasek podglądu
const PROB = 20; // tyle próbek głośności przypada na sekundę
const FORMATY = [['MP4', 'MKV', 'WebM'], ['MP3', 'M4A', 'WAV']];
const TEMPA = [.25, .5, 1, 1.5, 2, 4];
const PAS = 52; // wysokość jednej ścieżki dźwięku razem z odstępem
const DLUGI = 600; // dłuższych klipów od tyłu nie przygotowujemy do podglądu, bo trwałoby to za długo
const zejscie = (d) => Math.min(d / 3, .8);

export const edycja = {
  edDef() {
    this.ph = 0; this.ez = {}; this.ve = [null, null]; this.va = 0; this.hs = []; this.re = []; this.au = new Map(); this.kop = {};
    this.trkRef = (e) => { this.trk = e; };
    this.phRef = (e) => { this.phe = e; this.place(); };
    this.scRef = (e) => { this.scE = e; };
    this.v0Ref = (e) => this.edVid(0, e);
    this.v1Ref = (e) => this.edVid(1, e);
    return { cl: [], sc: [], et: 0, sel: null, pt: 0, run: false, emsg: '', ek: 0, ef: 0, fst: false, fad: false, dx: 0, ecz: false, ewc: false };
  },
  edInit() {
    this.cid = Math.max(0, ...this.edWszystkie().map((c) => c.id));
    addEventListener('resize', () => this.state.scr === 'edi' && this.later(() => this.edPokaz(), 60));
    this.edOst = 'k'; // co ktoś wskazał ostatnio: klip czy miejsce na osi. Tam trafia wklejany klip.
    addEventListener('pointerdown', (e) => { this.edMysz = e.target.closest('button'); }, { passive: true, capture: true });
    addEventListener('keydown', (e) => {
      if (e.key === 'Tab') this.edMysz = null;
      const s = this.state, t = e.target;
      if (s.scr !== 'edi' || s.wel || e.defaultPrevented || e.altKey || t.closest('input:not([type=range]), textarea, select') || s.epb) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' && s.epo) { this.setState({ epo: 0 }); return e.preventDefault(); }
      if (e.ctrlKey && (k === 's' || k === 'o')) { e.preventDefault(); if (!e.repeat) k === 'o' ? this.epWybierz() : this.epZapisz(e.shiftKey); return; }
      if (!(this.edJest() || (k === 'v' && e.ctrlKey) || this.hs.length || this.re.length) || (t.closest('input') && !e.ctrlKey)) return;
      const v = this.edVals();
      // Przycisk kliknięty myszą nie przejmuje spacji. Wybrany klawiaturą działa jak zwykle.
      if (k === ' ') { const b = t.closest('button:not(.cb):not(.hd)'); if (b && b !== this.edMysz) return; this.toggle(); }
      else if (k === 'arrowleft' || k === 'arrowright') this.edIdz(this.ph + (k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 5 : e.ctrlKey ? .04 : 1));
      else if (k === 'home') this.edIdz(0);
      else if (k === 'end') this.edIdz(this.total());
      else if (k === 'c' && e.ctrlKey) v.kopk();
      else if (k === 'x' && e.ctrlKey) { if (v.kopk() !== false) v.delc(); }
      else if (k === 'v' && e.ctrlKey) v.wklk();
      else if (k === 's' && !e.ctrlKey) v.split();
      else if (k === 'delete' || k === 'backspace') v.delc();
      else if (k === 'r' && !e.ctrlKey) v.revT();
      else if (k === 'd' && e.ctrlKey) v.dupl();
      else if ((k === 'y' && e.ctrlKey) || (k === 'z' && e.ctrlKey && e.shiftKey)) v.redo();
      else if (k === 'z' && e.ctrlKey) v.undo();
      else return;
      e.preventDefault();
    });
  },
  // Montaż z poprzedniego razu: sprawdzamy, czy pliki dalej są na miejscu.
  async edWejscie() {
    const pokaz = () => this.later(() => { this.place(); this.edPokaz(); }, 0);
    if (this.edByl || !this.edJest()) { this.edByl = true; return pokaz(); }
    this.edByl = true;
    this.later(() => this.place(), 0);
    const { cl, sc, epf } = this.state, brak = await this.epBraki({ cl, sc });
    if (brak.length) return this.setState({ epb: { p: epf, d: this.epPola(), brak, start: true } });
    await Promise.all([...new Set(this.edWszystkie().map((c) => c.p))].map((p) => wolaj('info_media', { plik: p }).catch(() => {})));
    this.edZapas();
    // Poprzednim razem program mógł zniknąć, zanim zdążył zapisać plik projektu.
    if (this.state.epd) this.epPlan();
    pokaz();
  },

  /* ---------- pliki ---------- */
  // Dźwięk dodany do filmu trafia na osobną ścieżkę, w miejsce znacznika. `sciezka` wymusza to także dla plików wideo.
  async edDodaj(l, sciezka) {
    const ok = l.filter((f) => ROZ.includes(f.n.split('.').pop().toLowerCase()));
    if (!ok.length) return this.setState({ emsg: $t('Do montażu można dodać tylko wideo i dźwięk') });
    if (await wolaj('przygotuj_skladniki')) { this.edCzeka = { l: [...(this.edCzeka ? this.edCzeka.l : []), ...ok], sciezka }; return this.setState({ ecz: true, emsg: '' }); }
    this.setState({ ewc: true, emsg: ok.length < l.length ? $t('Pominięto pliki, które nie są wideo ani dźwiękiem') : '' });
    const nowe = [], dz = [];
    let zle = '', film = this.state.cl.some((c) => c.wi);
    for (const f of ok) {
      try {
        const i = await wolaj('info_media', { plik: f.p });
        if (!(i.czas > .1)) throw $t`Plik ${f.n} nie ma długości`;
        const d = Math.floor(i.czas * 100) / 100, c = { id: ++this.cid, n: f.n, p: f.p, src: d, wi: !!i.wideo, dz: !!i.dzwiek, a: 0, b: d, v: 100 };
        if (sciezka && !i.dzwiek) throw $t`W pliku ${f.n} nie ma dźwięku`;
        if (sciezka || (film && !c.wi)) dz.push({ ...c, wi: false, st: 0 }); else { nowe.push(c); film = film || c.wi; }
      } catch (e) { zle = blad(e); }
    }
    this.setState({ ewc: false });
    if (nowe.length || dz.length) {
      this.edHist();
      const cl = [...this.state.cl, ...nowe];
      let t = this.ph;
      for (const c of dz) { c.t = +t.toFixed(2); c.l = 0; t += this.len(c); }
      this.edSet(cl, [...this.state.sc, ...dz], { sel: (nowe[0] || dz[0]).id, ...(cl.some((c) => c.wi) ? {} : { ek: 1, ef: this.state.ek ? this.state.ef : 0 }) });
      if (dz.length) this.edDojedz();
    }
    if (zle) this.setState({ emsg: zle });
  },
  edWybierz(sciezka) { wolaj('wybierz', { co: 'pliki', rozszerzenia: ROZ }).then((l) => l.length && this.edDodaj(l, sciezka)); },
  // Składniki właśnie się pobrały albo nie udało się ich pobrać.
  edSkladniki(ok) {
    const { l, sciezka } = this.edCzeka || { l: [] };
    this.edCzeka = null;
    if (this.state.ecz) this.setState({ ecz: false, emsg: ok ? '' : $t('Nie udało się pobrać FFmpeg') });
    if (ok && l.length) this.edDodaj(l, sciezka);
    const p = this.edPotem;
    this.edPotem = null;
    if (ok && p) this.epOtworz(p);
  },
  edPlik(p) {
    let z = this.ez[p];
    if (z) return z;
    z = this.ez[p] = { url: adresPliku(p) };
    const l = this.edWszystkie().filter((x) => x.p === p), wi = l.find((x) => x.wi);
    if (wi) wolaj('klatki', { plik: p, czas: wi.src }).then((x) => { z.spr = adresPliku(x); this.setState({}); }).catch(() => {});
    return z;
  },

  // Głośność jednej ścieżki z pliku. Czytamy ją dopiero wtedy, gdy jest co rysować.
  edFala(c) {
    if (!c.dz) return null;
    const z = this.edPlik(c.p), k = 'f' + (c.st || 0);
    if (z[k] === undefined) {
      z[k] = null;
      wolaj('fala', { plik: c.p, nr: c.st || 0 }).then((x) => { const b = atob(x); z[k] = Uint8Array.from(b, (q) => q.charCodeAt(0)); this.wv = {}; this.setState({}); }).catch(() => {});
    }
    return z[k];
  },

  /* ---------- podgląd ---------- */
  // Skąd odtwarzać klip i od której sekundy tego pliku. Okno nie umie grać do tyłu ani wybrać dalszej ścieżki dźwięku,
  // więc takie klipy dostają lekką kopię od FFmpeg. `null`, dopóki jej nie ma.
  edZr(c) {
    const z = this.edPlik(c.p);
    if (!c.rv && !c.st && (c.wi || !z.zly)) return { url: z.url, od: c.a, zly: z.zly };
    const k = this.edKopia(c);
    return k ? { url: k.url, od: c.rv ? k.b - c.b : c.a - k.a, zly: false } : null;
  },
  edKopia(c) {
    const n = [c.p, c.st || 0, !!c.rv, !!c.wi].join('|'), L = (this.kop[n] = this.kop[n] || []), ma = (x) => x.a <= c.a + .011 && x.b >= c.b - .011;
    const k = L.find((x) => x.url && ma(x));
    // W czasie przycinania zakres zmienia się co chwilę, więc kopia powstaje dopiero po puszczeniu myszy.
    if (k || this.dr || L.some(ma) || (c.wi && c.b - c.a > DLUGI)) return k;
    const x = { a: c.a, b: c.b };
    L.push(x);
    wolaj('zastepnik', { klip: { plik: c.p, a: c.a, b: c.b, st: c.st || 0, rv: !!c.rv }, wideo: !!c.wi })
      .then((p) => { x.url = adresPliku(p); }).catch(() => { x.zle = true; })
      .finally(() => this.setState({}, () => this.state.scr === 'edi' && this.edPokaz()));
    return null;
  },
  edZapas() { for (const c of this.edWszystkie()) if (c.rv || c.st) this.edZr(c); },
  // Dwa odtwarzacze na zmianę: gdy jeden gra klip, drugi czeka już ustawiony na początku następnego.
  edVid(i, e) {
    this.ve[i] = e;
    if (!e) return;
    e.onseeked = () => { if (e._cel != null && Math.abs(e._cel - e.currentTime) > .03) { const t = e._cel; e._cel = null; e.currentTime = t; } else e._cel = null; };
    e.onerror = () => this.edZly(e);
    e.onloadedmetadata = () => this.edObrot(e);
  },
  edZly(e) {
    const z = this.ez[e._p];
    if (z && z.url === e._u) { if (z.zly) return; z.zly = true; } else for (const L of Object.values(this.kop)) for (const k of L) if (k.url === e._u) { k.url = ''; k.zle = true; }
    this.setState({});
  },
  // Obrót i odbicia robi karta graficzna. Obrócony film skaluje się tak, żeby dalej mieścił się w podglądzie.
  edObrot(e) {
    const c = e._c || {}, o = (c.ob || 0) % 4;
    const W = e.offsetWidth, H = e.offsetHeight, k = W ? this.edSkala(W, H, (e.videoWidth || 16) / (e.videoHeight || 9), o) : 1;
    e.style.transform = o || c.fh || c.fv || k !== 1 ? `scale(${c.fh ? -k : k},${c.fv ? -k : k}) rotate(${o * 90}deg)` : '';
  },
  // Ile razy powiększyć film wpisany w ramę W × H, żeby po obrocie dalej się w niej mieścił albo, przy przycinaniu, całą ją wypełnił.
  edSkala(W, H, r, o) {
    const w = Math.min(W, H * r), h = w / r, [a, b] = o % 2 ? [h, w] : [w, h];
    return this.gusPrzytnij() ? Math.max(W / a, H / b) : o % 2 ? Math.min(W / a, H / b) : 1;
  },
  edUstaw(e, c, z, t) {
    const sp = c.sp || 1, cel = z.od + t * sp;
    e._c = c;
    if (e._u !== z.url) { e._u = z.url; e._p = c.p; e._cel = null; e.src = z.url; e.currentTime = cel; } else if (Math.abs(e.currentTime - cel) >= .02) { if (e.seeking) e._cel = cel; else e.currentTime = cel; }
    if (e.playbackRate !== sp) e.defaultPlaybackRate = e.playbackRate = sp;
  },
  edGlos(e, g) {
    if (g > 1 && !e._g) {
      try {
        const A = (this.ac = this.ac || new AudioContext());
        e._g = A.createGain();
        A.createMediaElementSource(e).connect(e._g).connect(A.destination);
      } catch (_) { e._g = null; }
    }
    if (e._g) { this.ac.resume(); e.volume = 1; e._g.gain.value = g; } else e.volume = Math.max(0, Math.min(1, g));
  },
  // Płynne wejście i zejście obejmuje cały montaż.
  edSila(c) {
    let g = c.od ? 0 : c.v / 100;
    if (this.state.fad) { const T = this.total(), k = zejscie(T); g *= Math.max(0, Math.min(1, this.ph / k, (T - this.ph) / k)); }
    return g;
  },
  edPokaz() {
    const q = this.at2(this.ph), V = this.ve, gra = this.state.run;
    if (!V[0] || !V[1] || !this.edByl) return;
    this.edDzwieki(gra);
    const z = q && this.edZr(q.c);
    this.vc = q ? q.c.id : null;
    if (!z) { for (const e of V) { e.pause(); e.style.opacity = 0; } return; }
    if (V[this.va]._u !== z.url && V[1 - this.va]._u === z.url) this.va = 1 - this.va;
    const e = V[this.va], o = V[1 - this.va];
    this.edUstaw(e, q.c, z, q.t);
    this.edObrot(e);
    e.style.opacity = q.c.wi && !z.zly ? 1 : 0; o.style.opacity = 0; o.pause();
    if (gra) { this.edGlos(e, this.edSila(q.c)); if (e.paused) e.play().catch(() => {}); this.edNastepny(q.i); } else e.pause();
  },
  edNastepny(i) { const n = this.state.cl[i + 1], z = n && this.edZr(n); if (z) this.edUstaw(this.ve[1 - this.va], n, z, 0); },
  // Ścieżki dźwięku mają własne odtwarzacze, które powstają tuż przed tym, zanim będą potrzebne.
  edDzwieki(gra) {
    const A = this.au, teraz = new Set();
    if (gra) for (const c of this.state.sc) {
      const l = this.len(c), t = this.ph - c.t, z = t > -2 && t < l && this.edZr(c), sp = c.sp || 1;
      if (!z) continue;
      let e = A.get(c.id);
      if (!e) { e = new Audio(); e.crossOrigin = 'anonymous'; e.preload = 'auto'; e.onerror = () => this.edZly(e); A.set(c.id, e); }
      teraz.add(c.id);
      const cel = z.od + Math.max(0, t) * sp, roz = Math.abs(e.currentTime - cel);
      if (e._u !== z.url) this.edUstaw(e, c, z, Math.max(0, t));
      else if (!e.seeking && roz > (e.paused ? .04 : .15 * Math.max(1, sp))) e.currentTime = cel;
      if (e.playbackRate !== sp) e.defaultPlaybackRate = e.playbackRate = sp;
      this.edGlos(e, this.edSila(c));
      if (t < 0) e.pause(); else if (e.paused && !e.ended) e.play().catch(() => {});
    }
    for (const [id, e] of A) if (!teraz.has(id)) { e.pause(); if (gra || !this.state.sc.some((c) => c.id === id)) { A.delete(id); e.onerror = null; e.removeAttribute('src'); e.load(); } }
  },

  /* ---------- oś czasu ---------- */
  tm2(v) { const m = Math.floor(v / 60), s = Math.floor(v % 60), d = Math.floor(v * 10 % 10); return m + ':' + String(s).padStart(2, '0') + ',' + d; },
  edWszystkie() { return [...this.state.cl, ...this.state.sc]; },
  edJest() { return this.state.cl.length + this.state.sc.length > 0; },
  len(c) { return (c.b - c.a) / (c.sp || 1); },
  // Długość samego obrazu i długość całości, razem ze ścieżkami dźwięku.
  totalK(cl = this.state.cl) { return cl.reduce((q, c) => q + this.len(c), 0); },
  total(cl = this.state.cl, sc = this.state.sc) { return Math.max(this.totalK(cl), ...sc.map((c) => c.t + this.len(c))); },
  width() { return this.homW() - 46; },
  pps() { return this.dr && this.dr.pps ? this.dr.pps : this.width() / Math.max(8, this.total()); },
  start(id, cl = this.state.cl) { let q = 0; for (const c of cl) { if (c.id === id) return q; q += this.len(c); } return q; },
  at2(v) { let q = 0; const cl = this.state.cl, K = this.totalK(); if (v > K + .005 && this.total() > K + .02) return null; for (let i = 0; i < cl.length; i++) { const l = this.len(cl[i]); if (v < q + l || i === cl.length - 1) return { i, c: cl[i], t: Math.min(l, Math.max(0, v - q)) }; q += l; } return null; },
  shift() { const d = this.dr; if (!d || d.t !== 'l') return 0; const c = this.state.cl.find((x) => x.id === d.id); return c ? (this.len(d.c0) - this.len(c)) * d.pps : 0; },
  place() {
    if (!this.phe) return; const d = this.dr; let x = this.ph * this.pps();
    if (d && d.t === 'l') x += this.shift();
    this.phe.style.transform = `translateX(${x}px)`;
  },
  seek(v) { this.ph = Math.max(0, Math.min(this.total(), v)); this.place(); this.edPokaz(); this.setState({ pt: this.ph }); },
  // Znacznik przestawiony ręcznie, a nie przy okazji innej zmiany.
  edIdz(v) { this.edOst = 'z'; this.seek(v); },
  edHist() { this.hs = [...this.hs, { cl: this.state.cl, sc: this.state.sc }].slice(-30); this.re = []; },
  // Każda zmiana klipów idzie tędy. Oddzielony dźwięk jedzie za swoim klipem, a ścieżki układają się tak, żeby nic na siebie nie zachodziło.
  edSet(cl, sc, more = {}, id = null) {
    sc = this.edPasy(sc, id);
    this.ph = Math.min(this.ph, this.total(cl, sc));
    this.setState({ cl, sc, emsg: '', pt: this.ph, ...more }, () => { this.place(); this.edZapas(); this.edPokaz(); });
  },
  setCl(cl, more = {}) { this.edSet(cl, this.edZa(this.state.cl, this.state.sc, cl), more); },
  setSc(sc, more = {}, id = null) { this.edSet(this.state.cl, sc, more, id); },
  edZa(old, sc, cl) {
    const glowa = (c) => (c.rv ? c.src - c.b : c.a) / (c.sp || 1);
    return sc.map((s) => {
      const o = s.k && old.find((c) => c.id === s.k), n = o && cl.find((c) => c.id === s.k);
      if (!n) return s;
      const inny = !o.rv !== !n.rv || (o.sp || 1) !== (n.sp || 1);
      const d = this.start(n.id, cl) - this.start(o.id, old) - (inny ? 0 : glowa(n) - glowa(o));
      return Math.abs(d) < .001 ? s : this.edCzas({ ...s, t: s.t + d });
    });
  },
  // To, co wystaje przed początek montażu, zostaje przycięte.
  edCzas(c) {
    if (c.t >= 0) return c;
    const d = Math.min(-c.t, this.len(c) - .1) * (c.sp || 1);
    return { ...c, t: 0, ...(d > 0 ? (c.rv ? { b: c.b - d } : { a: c.a + d }) : {}) };
  },
  // Klip `id` szuka wolnego miejsca jako ostatni, więc to on ustępuje pozostałym.
  edPasy(sc, id) {
    const g = [], wolny = (c, n) => g.every((x) => x.l !== n || x.t + this.len(x) <= c.t + .01 || x.t >= c.t + this.len(c) - .01);
    for (const c of sc.slice().sort((a, b) => (a.id === id) - (b.id === id) || a.l - b.l)) {
      let n = c.l;
      if (!wolny(c, n)) for (n = 0; !wolny(c, n);) n++;
      g.push(n === c.l ? c : { ...c, l: n });
    }
    const uz = [...new Set(g.map((x) => x.l))].sort((a, b) => a - b);
    return sc.map((c) => { const x = g.find((y) => y.id === c.id), l = uz.indexOf(x.l); return x.l === l ? x : { ...x, l }; });
  },
  // Zmiana zaznaczonego klipu, wszystko jedno, na której ścieżce leży.
  edZmien(f) {
    const { cl, sc, sel } = this.state, m = (c) => (c.id === sel ? { ...c, ...f(c) } : c);
    if (!this.edWszystkie().some((c) => c.id === sel)) return this.setState({ emsg: $t('Najpierw zaznacz klip') });
    this.edHist();
    if (cl.some((c) => c.id === sel)) this.setCl(cl.map(m)); else this.setSc(sc.map(m), {}, sel);
  },
  toggle() {
    this.edOst = 'z';
    if (this.state.run) return this.edStop();
    if (!this.edJest()) return;
    if (this.ph >= this.total() - .05) this.ph = 0;
    this.setState({ run: true }, () => this.edPokaz());
    let last = performance.now(), sent = last;
    const f = (n) => {
      if (!this.state.run) return;
      const cl = this.state.cl, i = cl.findIndex((c) => c.id === this.vc), c = cl[i], e = this.ve[this.va], dt = Math.min(.2, (n - last) / 1000), T = this.total();
      last = n;
      if (this.state.scr !== 'edi' || !e || !this.edJest()) return this.edStop();
      if (!c) this.ph += dt;
      else {
        const st = this.start(c.id), z = this.edZr(c), sam = !z || z.zly;
        // Gdy klipu nie da się pokazać na żywo, czas liczy zegar, a nie film.
        if (sam) this.ph += dt;
        else if (e._u === z.url && e.readyState >= 2 && !e.seeking) this.ph = Math.max(this.ph, st + Math.min(this.len(c), (e.currentTime - z.od) / (c.sp || 1)));
        if (this.ph - st >= this.len(c) - .015 || (e.ended && !sam && e._u === z.url)) {
          this.ph = st + this.len(c) + (i === cl.length - 1 ? .01 : .001);
          e.pause();
          const w = cl[i + 1], y = w && this.edZr(w);
          if (y && this.ve[1 - this.va]._u === y.url) this.va = 1 - this.va;
          if (this.ph < T - .02) this.edPokaz();
        } else if (!sam) this.edGlos(e, this.edSila(c));
      }
      if (this.ph >= T - .015) { this.ph = T; return this.edStop(); }
      this.edDzwieki(true);
      this.place();
      if (n - sent > 100) { sent = n; this.setState({ pt: this.ph }); }
      this.pr = requestAnimationFrame(f);
    };
    this.pr = requestAnimationFrame(f);
  },
  edStop() { cancelAnimationFrame(this.pr); for (const e of [...this.ve, ...this.au.values()]) if (e) e.pause(); if (this.ac && !this.dzI) this.ac.suspend(); this.setState({ run: false, pt: this.ph }); this.place(); },
  zoomOf() { const e = this.trk; return e && e.offsetWidth ? e.getBoundingClientRect().width / e.offsetWidth : 1; },
  grab(e, t, id) {
    if (e.button) return; if (t !== 'b') e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
    const c = this.edWszystkie().find((x) => x.id === id), pps = this.width() / Math.max(8, this.total()), s = !!c && this.state.sc.includes(c);
    this.edOst = t === 's' ? 'z' : 'k';
    this.dr = { t, id, x: e.clientX, x0: (e.clientX - this.trk.getBoundingClientRect().left) / this.zoomOf(), z: this.zoomOf(), pps, on: t === 's', c0: c, sc: s, y: e.clientY, l0: s ? c.t * pps : this.start(id) * pps, before: this.state.cl, bsc: this.state.sc, ile: Math.max(0, ...this.state.sc.map((q) => q.l + 1)) };
    if (t === 's') { this.dr.base = (e.clientX - this.trk.getBoundingClientRect().left) / this.dr.z; this.seek(this.dr.base / pps); }
    else if (t !== 'b') this.setState({ sel: id });
  },
  drag(e) {
    const d = this.dr; if (!d) return; const dx = (e.clientX - d.x) / d.z;
    if (d.t === 's') return this.seek((d.base + dx) / d.pps);
    if (!d.on) { if (Math.abs(dx) < 4 && !(d.sc && d.t === 'b' && Math.abs(e.clientY - d.y) > 8)) return; d.on = true; this.edHist();
      if (d.t === 'b' && !d.sc) {
        const el = e.currentTarget.closest('.cm,.cn'), id = d.id, w = this.len(this.state.cl.find((c) => c.id === id)) * d.pps;
        d.P = this.przStart({ k: 'klip' + id, el, x: d.l0, y: 0, w: Math.max(420, w), ox: Math.max(0, Math.min(w, d.x0 - d.l0)), oy: this.state.sc.length ? 46 : 66, tylkoX: true, meta: () => [+(this.start(id) * this.pps()).toFixed(1), 0], koniec: () => this.setState({}) });
      }
    }
    const cl = this.state.cl;
    if (d.sc) {
      const c = d.t === 'b' ? { ...d.c0, t: this.edPrzyciagnij(d, d.c0.t + dx / d.pps), l: Math.max(0, Math.min(d.ile, d.c0.l + Math.round((e.clientY - d.y) / d.z / PAS))) } : this.edTnij(d.c0, d.t, dx / d.pps);
      this.setState({ sc: d.bsc.map((x) => (x.id === d.id ? c : x)), sel: d.id });
    } else if (d.t === 'l' || d.t === 'r') {
      const n = cl.map((c) => (c.id === d.id ? this.edTnij(d.c0, d.t, dx / d.pps) : c)), c = n.find((x) => x.id === d.id), st = this.start(d.id, n);
      this.ph = d.t === 'l' ? st : Math.max(st, st + this.len(c) - .05);
      this.setState({ cl: n, sc: this.edZa(d.before, d.bsc, n), pt: this.ph }, () => { this.place(); if (!this.state.run) this.edPokaz(); });
    } else {
      const me = cl.find((c) => c.id === d.id), rest = cl.filter((c) => c.id !== d.id), mid = (d.l0 + dx) / d.pps + this.len(me) / 2;
      let q = 0, i = 0; for (const c of rest) { if (mid > q + this.len(c) / 2) i++; q += this.len(c); }
      if (d.P) d.P.tx = d.l0 + dx;
      if (cl.findIndex((c) => c.id === d.id) !== i || this.state.sel !== d.id || !d.wid) { d.wid = true; const n = [...rest.slice(0, i), me, ...rest.slice(i)]; this.setState({ cl: n, sc: this.edZa(d.before, d.bsc, n), sel: d.id }); }
    }
  },
  // Przycina klip z lewej albo prawej o tyle sekund na osi czasu. W klipie od tyłu lewy brzeg to koniec nagrania.
  edTnij(c, strona, d) {
    const k = (strona === 'l') === !c.rv ? 'a' : 'b', s = c.sp || 1, zn = c.rv ? -1 : 1, v = Math.round((c[k] + d * s * zn) * 10) / 10;
    const n = { ...c, [k]: k === 'a' ? Math.max(0, Math.min(c.b - .5 * s, v)) : Math.min(c.src, Math.max(c.a + .5 * s, v)) };
    if (strona === 'l' && c.t !== undefined) { n.t = c.t + this.len(c) - this.len(n); if (n.t < 0) { n[k] -= n.t * s * zn; n.t = 0; } }
    return n;
  },
  // Przesuwana ścieżka przyciąga się do znacznika i do brzegów innych klipów.
  edPrzyciagnij(d, t) {
    const l = this.len(d.c0), P = [0, this.ph];
    let q = 0, naj = 8 / d.pps, w = t;
    for (const c of d.before) P.push(q += this.len(c));
    for (const c of d.bsc) if (c.id !== d.id) P.push(c.t, c.t + this.len(c));
    for (const p of P) for (const x of [p, p - l]) if (Math.abs(x - t) < naj) { naj = Math.abs(x - t); w = x; }
    return +Math.max(0, Math.min(this.total(d.before, d.bsc), w)).toFixed(3);
  },
  // W ręce klip rusza się poza szablonem, więc szablon dostaje przez cały czas to samo miejsce początkowe.
  edX0(id, pps) { const P = this.prz; if (P.x0 === undefined) P.x0 = this.dr && this.dr.id === id ? this.dr.l0 : this.start(id) * pps; return P.x0; },
  drop2() { const d = this.dr; this.dr = null; if (d) { this.moved = d.on && d.t === 'b'; if (d.P) { d.P.pusc = true; this.budz(); } this.setState((s) => ({ pt: this.ph, sc: this.edPasy(s.sc, d.sc ? d.id : null) }), () => { this.place(); if (d.t !== 's') this.edZapas(); this.edPokaz(); }); } },
  nudge(e, id, k) {
    const s = { ArrowLeft: -.1, ArrowRight: .1 }[e.key]; if (!s) return; e.preventDefault(); this.edHist();
    const f = (c) => (c.id === id ? this.edTnij(c, k, s) : c);
    if (this.state.sc.some((c) => c.id === id)) this.setSc(this.state.sc.map(f), {}, id); else this.setCl(this.state.cl.map(f));
  },
  wave(c, w, y0 = 30) {
    const f = this.edFala(c), am = y0 - 4;
    if (!f) return 'M4 ' + y0 + 'H' + Math.max(4, w - 4).toFixed(1);
    const key = [c.p, c.st || 0, c.a, c.b, c.v, !!c.rv, y0, Math.round(w)].join();
    this.wv = this.wv || {};
    if (this.wv[key]) return this.wv[key];
    if (Object.keys(this.wv).length > 200) this.wv = {};
    const n = Math.floor(w / 4), g = c.v / 100, k = (c.b - c.a) / n;
    let o = '';
    for (let i = 0; i < n; i++) {
      const j0 = c.rv ? n - 1 - i : i, od = Math.floor((c.a + j0 * k) * PROB), po = Math.max(od + 1, Math.min(od + 400, Math.ceil((c.a + (j0 + 1) * k) * PROB)));
      let m = 0;
      for (let j = od; j < po && j < f.length; j++) if (f[j] > m) m = f[j];
      const y = Math.max(.8, Math.min(am, Math.pow(m / 255, .8) * am * g));
      o += 'M' + (i * 4 + 2) + ' ' + (y0 - y).toFixed(1) + 'V' + (y0 + y).toFixed(1);
    }
    return (this.wv[key] = o || 'M0 ' + y0);
  },
  // Klatki na klipie trzymają się czasu nagrania, więc przy przycinaniu nie przeskakują.
  edKlatki(c, w, pps) {
    const z = this.edPlik(c.p);
    if (!c.wi || !z.spr) return [];
    const s = c.sp || 1, x0 = (c.rv ? c.src - c.b : c.a) / s * pps, od = Math.floor(x0 / 128), po = Math.ceil((x0 + w) / 128), l = [];
    for (let i = od; i < po; i++) {
      const n = Math.max(0, Math.min(KL - 1, Math.floor((i + .5) * 128 / pps * s / c.src * KL)));
      l.push({ x: (i * 128 - x0).toFixed(1), s: 'url("' + z.spr + '")', p: -128 * (c.rv ? KL - 1 - n : n) });
    }
    return l;
  },
  edVals() {
    const s = this.state, cl = s.cl, pps = this.pps(), T = this.total(), sh = this.shift(), d = this.dr, sel = cl.find((c) => c.id === s.sel), si = cl.indexOf(sel), sc = s.sc, ssel = sc.find((c) => c.id === s.sel), any = sel || ssel, jest = this.edJest(), cur = cl.length ? this.at2(s.pt) : null, di = d ? cl.findIndex((c) => c.id === d.id) : -1;
    const ct = ssel ? { c: ssel, t: s.pt - ssel.t } : cur, can = ct && ct.t > .3 && this.len(ct.c) - ct.t > .3, dim = (v) => v ? 1 : .4, has = this.hs.length > 0, sw = this.sw, zi = cur ? this.edPlik(cur.c.p) : {}, zr = cur && cur.c.wi ? this.edZr(cur.c) : 1, sekunda = cur ? this.edSekunda(cur) : 0, skl = s.jobs.find((j) => j.rodzaj === 'skl' && !j.out);
    const tylC = zr ? null : cur.c, dlugi = tylC && tylC.b - tylC.a > DLUGI, pas = Math.max(0, ...sc.map((c) => c.l + 1)), W0 = this.homW() - 450, [gorah, kh, kf] = pas ? [420, 92, 56] : [476, 132, 72], // ze ścieżkami dźwięku klipy są niższe, żeby wszystko zmieściło się w oknie
       ob = cur ? (cur.c.ob || 0) % 4 : 0, R = this.gusRama(W0, gorah - 98), fw = Math.min(R.w, R.h * 16 / 9), ok1 = this.edSkala(R.w, R.h, 16 / 9, ob);
    const barwa = (c) => (c.v === 0 || !c.dz || c.od ? '#5a6270' : this.thk() === 'per' ? '#73767e' : '#7fb2ff'), opis = (c) => c.n + ((c.sp || 1) !== 1 ? '  ' + pl(c.sp) + '×' : '') + (c.rv ? $t('  od tyłu') : '') + '  ' + this.tm2(this.len(c)), sciezka = (c) => (c.ns > 1 ? (c.nz || $t`Ścieżka ${c.st + 1}`) + '  ' : '') + opis(c);
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600].find((v) => v * pps >= 80) || 7200, W = this.width();
    const ids = [...new Set([...(this.ids || []), ...cl.map((c) => c.id)])].sort((a, b) => a - b); this.ids = ids;
    const move = (by) => () => { if (!sel || si + by < 0 || si + by >= cl.length) return; this.edHist(); const n = cl.slice(); n.splice(si, 1); n.splice(si + by, 0, sel); this.setCl(n); };
    const T0 = this.prz && cl.find((c) => this.prz.k === 'klip' + c.id);
    const E = FORMATY[s.ek], tx = this.tm2(T).replace(/,\d$/, '');
    const zmien = (f) => () => this.edZmien(f), wl = (v, n) => ({ [n]: !!v, [n + 'B']: v ? 'var(--ac)' : 'var(--g3a)', [n + 'X']: v ? 20 : 0 });
    return {
      enf: cl.length ? cl.length + ' ' + ile(cl.length, 'klip', 'klipy', 'klipów') + (sc.length ? $t`, ${sc.length} ${ile(sc.length, 'ścieżka', 'ścieżki', 'ścieżek')} dźwięku` : '') : sc.length ? $t`${sc.length} ${ile(sc.length, 'ścieżka', 'ścieżki', 'ścieżek')} dźwięku` : $t('Pusty projekt'), eno: jest ? 'none' : 'grid', pho: jest ? 1 : 0, phh: 24 + kh + (pas ? pas * PAS + 4 : 0), pash: pas ? pas * PAS + 4 : 0, kh, kf, kw: kh - kf, kt: (kf - 72) / 2, gorah, scRef: this.scRef, emsg: s.emsg,
      eza: s.over ? $t('Upuść tutaj') : s.ecz ? $t`Pobieram FFmpeg${skl && skl.p ? ', ' + Math.floor(skl.p) + '%' : ''}` : s.ewc ? $t('Wczytuję pliki') : $t('Przeciągnij filmy lub nagrania'), ezb: s.ecz ? $t('Potrzebny tylko raz. Klipy pojawią się same.') : $t('albo wybierz je z dysku'), ezg: s.over ? 'var(--blu)' : 'var(--g4a)', ezc: s.over ? 'var(--tbl)' : 'transparent',
      v0Ref: this.v0Ref, v1Ref: this.v1Ref, eau: (cur && !cur.c.wi) || (!cl.length && sc.length) ? 1 : 0, ekl: cur && cur.c.wi && (!zr || zr.zly) ? 1 : 0, ekn: !tylC ? $t('Tego formatu nie da się odtworzyć na żywo, widać pojedyncze klatki') : dlugi ? $t('Długi klip od tyłu, widać pojedyncze klatki. Eksport będzie pełny.') : this.edZla(tylC) ? $t('Nie udało się przygotować podglądu, widać pojedyncze klatki') : $t('Przygotowuję podgląd od tyłu'), ekt: cur ? `translate(-50%, -50%) scale(${cur.c.fh ? -ok1 : ok1},${cur.c.fv ? -ok1 : ok1}) rotate(${ob * 90}deg)` : 'none', ekx: cur ? 'url("' + (zi.spr || '') + '")' : 'none', ekp: cur ? Math.min(KL - 1, Math.floor(sekunda / cur.c.src * KL)) / (KL - 1) * 100 : 0,
      tnow: this.tm2(Math.min(s.pt, T)), tall: this.tm2(T), cname: cur ? cur.c.n : '', pl: s.run ? $t('Wstrzymaj') : $t('Odtwórz'), p0: sw(!s.run), p1: sw(s.run), play: () => this.toggle(), toStart: () => this.edIdz(0), toEnd: () => this.edIdz(T), rmx: R.x, rmy: R.y, rmw: R.w, rmh: R.h, rmf: fw, rmg: fw * 9 / 16, rmt: R.w < W0 - 1 || R.h < gorah - 99 ? '#000000' : 'transparent', rmc: s.gus === 1 || s.gus === 2 ? 'var(--g10)' : 'var(--g00)',
      trkRef: this.trkRef, phRef: this.phRef, dmove: (e) => this.drag(e), dend: () => this.drop2(), seekD: (e) => this.grab(e, 's', null),
      ticks: Array.from({ length: Math.min(40, Math.floor((W - 48) / pps / step) + 1) }, (_, i) => ({ x: (i * step * pps).toFixed(1), t: this.tm2(i * step).replace(/,\d$/, '') })),
      trs: !!T0, trx: T0 ? (this.start(T0.id) * pps).toFixed(1) : 0, trw: T0 ? Math.max(4, this.len(T0) * pps - 4).toFixed(1) : 0,
      clips: ids.map((id) => {
        const c = cl.find((x) => x.id === id); if (!c) return { key: id, cl: 'cm', w: 0, x: 0, o: 0, z: 0, pe: 'none', sh: 'none', al: '', on: false, fr: [], d: 'M0 0', wc: 'none', lb: '', gd: 'none' };
        const i = cl.indexOf(c), drg = this.prz && this.prz.k === 'klip' + id, w = this.len(c) * pps, x = drg ? this.edX0(id, pps) : this.start(id) * pps + (d && d.t === 'l' && i >= di ? sh : 0), on = s.sel === id;
        return { key: id, cl: drg ? (this.prz.pusc ? 'cn' : 'cn cu') : d && d.t !== 'b' ? 'cn' : 'cm', w: w.toFixed(1), x: x.toFixed(1), o: 1, z: drg ? 4 : on ? 3 : 1, pe: 'auto', sh: on ? 'inset 0 0 0 2.5px var(--blu)' : 'none', al: c.n + ', ' + this.tm2(this.len(c)), on, fr: this.edKlatki(c, w, pps), d: this.wave(c, w - 4, (kh - kf) / 2), wc: barwa(c), lb: opis(c), gd: on ? 'flex' : 'none',
          bd: (e) => this.grab(e, 'b', id), hl: (e) => this.grab(e, 'l', id), hr: (e) => this.grab(e, 'r', id), kl: (e) => this.nudge(e, id, 'l'), kr: (e) => this.nudge(e, id, 'r'), pick: () => { if (this.moved) { this.moved = false; return; } this.setState({ sel: id, emsg: '' }); } };
      }),
      trks: sc.map((c) => {
        const id = c.id, w = this.len(c) * pps, on = s.sel === id;
        return { key: id, cl: d ? 'cn' : 'cm', w: Math.max(8, w).toFixed(1), x: (c.t * pps).toFixed(1), y: 8 + c.l * PAS, z: on ? 3 : 1, sh: on ? 'inset 0 0 0 2.5px var(--blu)' : 'none', al: sciezka(c), on, d: this.wave(c, w - 4, 23), wc: barwa(c), lb: sciezka(c), gd: on ? 'flex' : 'none',
          bd: (e) => this.grab(e, 'b', id), hl: (e) => this.grab(e, 'l', id), hr: (e) => this.grab(e, 'r', id), kl: (e) => this.nudge(e, id, 'l'), kr: (e) => this.nudge(e, id, 'r'), pick: () => { if (this.moved) { this.moved = false; return; } this.setState({ sel: id, emsg: '' }); } };
      }),
      dsp: dim(can), dse: dim(any), dml: dim(ssel ? ssel.t > 0 : sel && si > 0), dmr: dim(ssel || (sel && si < cl.length - 1)), dun: dim(has), dre: dim(this.re.length), ddu: dim(any), one1: 1,
      mvl: ssel ? zmien((c) => ({ t: Math.max(0, +(c.t - .1).toFixed(2)) })) : move(-1), mvr: ssel ? zmien((c) => ({ t: +(c.t + .1).toFixed(2) })) : move(1),
      split: () => {
        if (!can) return this.setState({ emsg: jest ? $t('Ustaw znacznik wewnątrz klipu') : $t('Najpierw dodaj klip') });
        this.edHist();
        const c = ct.c, m = +this.edSekunda(ct).toFixed(2), nid = ++this.cid, A = c.rv ? { ...c, a: m } : { ...c, b: m }, B = c.rv ? { ...c, id: nid, b: m } : { ...c, id: nid, a: m }, na2 = (x) => (x.id === c.id ? [A, B] : [x]);
        if (ssel) {
          const t = c.t + this.len(A), q = c.k && this.at2(t + .02);
          return this.setSc(sc.flatMap((x) => (x.id === c.id ? [A, { ...B, t, k: q && q.c.od && q.c.p === c.p ? q.c.id : c.k }] : [x])), { sel: nid });
        }
        // Oddzielony dźwięk, który zaczyna się za cięciem, należy już do drugiej części.
        const gr = this.start(c.id) + ct.t;
        this.edSet(cl.flatMap(na2), sc.map((x) => (x.k === c.id && x.t >= gr - .01 ? { ...x, k: nid } : x)), { sel: nid });
      },
      delc: () => {
        if (!any) return this.setState({ emsg: $t('Najpierw zaznacz klip') });
        this.edHist();
        if (ssel) return this.setSc(sc.filter((c) => c !== ssel), { sel: null });
        const n = cl.filter((c) => c !== sel);
        this.setCl(n, { sel: (n[Math.min(si, n.length - 1)] || {}).id ?? null, ...(!n.length && sc.length && !s.ek ? { ek: 1, ef: 0 } : {}) });
      },
      dupl: () => {
        if (!any) return this.setState({ emsg: $t('Najpierw zaznacz klip') });
        this.edWstaw(this.edZKlipem(any), any);
      },
      // Bez zaznaczenia kopiuje się klip, na którym stoi znacznik.
      kopk: () => {
        const c = any || (cur && cur.c);
        if (!c) { this.setState({ emsg: jest ? $t('Najpierw zaznacz klip') : $t('Najpierw dodaj klip') }); return false; }
        this.edSch = this.edZKlipem(c);
        this.setState({ sel: c.id, emsg: '' });
        this.say($t`Skopiowano klip ${c.n}`);
      },
      wklk: () => { if (!this.edSch) return this.setState({ emsg: $t('Najpierw skopiuj klip') }); this.edWstaw(this.edSch, this.edOst === 'k' ? any : null); }, dwk: dim(this.edSch), dko: dim(any || cur),
      undo: () => { if (has) this.edWroc(this.hs, this.re); }, redo: () => { if (this.re.length) this.edWroc(this.re, this.hs); },
      addc: () => this.edWybierz(), adds: () => this.edWybierz(true),
      eks: !any ? .4 : 1, eko: sel && sel.wi ? 1 : .4, etb: this.pick([$t('Klip'), $t('Eksport')], s.et, (i) => this.setState({ et: i })), etbX: s.et * 164, et0: s.et === 0, et1: s.et === 1,
      tmp: TEMPA.map((x) => { const on = !!any && (any.sp || 1) === x; return { t: pl(x) + '×', on, c: on ? 'var(--gff)' : 'var(--gc8)', b: on ? 'var(--blu)' : 'var(--g33)', g: on ? 'var(--tbl)' : 'transparent', pick: zmien(() => ({ sp: x })) }; }),
      ...wl(any && any.rv, 'rev'), revT: zmien((c) => ({ rv: !c.rv })),
      obr: this.edObraz(sel, (c) => ({ ob: ((c.ob || 0) + 1) % 4 })), odh: this.edObraz(sel, (c) => ({ fh: !c.fh })), odv: this.edObraz(sel, (c) => ({ fv: !c.fv })), odhP: !!(sel && sel.fh), odvP: !!(sel && sel.fv), odhC: sel && sel.fh ? 'var(--blu)' : 'var(--gd6)', odvC: sel && sel.fv ? 'var(--blu)' : 'var(--gd6)', obrC: sel && sel.ob ? 'var(--blu)' : 'var(--gd6)',
      klo: cur && cur.c.wi ? 1 : .4, klz: () => { if (!cur || !cur.c.wi) return this.setState({ emsg: $t('W tym miejscu nie ma obrazu') }); wolaj('zapisz_klatke', { klip: this.edDoZapisu(cur.c), czas: sekunda, folder: this.edFolder(cur.c.p), nazwa: cur.c.n.replace(/\.[^.]+$/, '') + $t(' klatka') }).then((p) => this.say($t`Zapisano: ${nazwa(p)}`)).catch((e) => this.sayZle(blad(e))); },
      odt: ssel ? $t('Zapisz tę ścieżkę jako plik') : sel && !sel.wi ? $t('Przenieś na osobną ścieżkę') : sel && sel.od ? $t('Połącz dźwięk z obrazem') : $t('Oddziel dźwięk od obrazu'), odo: dim(any && any.dz), odd: () => this.edOddziel(),
      vv: any ? any.v : 100, vt: any ? (sel && sel.od ? $t('Oddzielony') : any.v ? any.v + '%' : $t('Wyciszony')) : $t('brak zaznaczenia'), volStart: () => { if (any) this.edHist(); }, setVol: (e) => { let v = +e.target.value; if (Math.abs(v - 100) < 6) v = 100; const m = (c) => (c.id === this.state.sel ? { ...c, v } : c); this.setState((q) => ({ cl: q.cl.map(m), sc: q.sc.map(m) })); },
      ekinds: this.pick([$t('Wideo'), $t('Tylko dźwięk')], s.ek, (i) => this.setState({ ek: i, ef: 0 })), ekindsX: s.ek * 164,
      efmts: E.map((x, i) => ({ t: x, on: i === s.ef, c: i === s.ef ? 'var(--gff)' : 'var(--gc8)', b: i === s.ef ? 'var(--blu)' : 'var(--g33)', g: i === s.ef ? 'var(--tbl)' : 'transparent', pick: () => this.setState({ ef: i }) })),
      etxt: jest ? $t`Eksportuj ${tx}` : $t('Eksportuj'), ge: this.gp('e', $t('Eksportuj')),
      ...this.tg('fad'), ...this.tg('fst'), fsti: s.ek ? $t('Dotyczy tylko eksportu wideo.') : s.fst && (sc.length || cl.some((c) => (c.sp || 1) !== 1 || c.rv || c.ob || c.fh || c.fv || c.od)) ? $t('Ten montaż ma więcej niż cięcia, więc zapisze się dokładnie.') : s.fst ? $t('Obraz bez zmian, ale cięcia mogą się lekko przesunąć.') : $t('Dokładne cięcia, ale zapis trwa dłużej.'),
      ...this.gusVals(T), ...this.epVals(),
      exp: () => { if (!jest) return this.setState({ emsg: $t('Najpierw dodaj klip') }); if (!cl.length && !s.ek) return this.setState({ et: 1, emsg: $t('Został sam dźwięk, więc wybierz eksport „Tylko dźwięk”') }); const zle = this.gusBlad(T); if (zle) return this.setState({ et: 1, emsg: zle }); this.press('e', () => this.edEksport(s.gus ? 'MP4' : E[s.ef], T)); },
    };
  },
  // Która sekunda nagrania wypada w tym miejscu klipu.
  edSekunda({ c, t }) { return c.rv ? c.b - t * (c.sp || 1) : c.a + t * (c.sp || 1); },
  edZla(c) { return Object.values(this.kop).some((L) => L.some((k) => k.zle && k.a <= c.a + .011 && k.b >= c.b - .011)); },
  // Kopia klipu razem z jego oddzielonym dźwiękiem. Czas dźwięku liczy się od początku klipu.
  edZKlipem(c) { const { cl, sc } = this.state; return { c, tor: sc.includes(c), dz: cl.includes(c) ? sc.filter((x) => x.k === c.id).map((x) => ({ ...x, t: x.t - this.start(c.id) })) : [] }; },
  // Wkłada kopię zaraz za klipem `za`, a bez niego tam, gdzie stoi znacznik: film na najbliższym cięciu za nim, dźwięk dokładnie w tym miejscu.
  edWstaw({ c, tor, dz }, za) {
    const { cl, sc } = this.state, id = ++this.cid, n = { ...c, id };
    this.edHist();
    this.edOst = 'k';
    if (tor) return this.setSc([...sc, { ...n, k: null, t: +(za && sc.includes(za) ? za.t + this.len(za) : this.ph).toFixed(3) }], { sel: id }, id);
    let i = cl.indexOf(za) + 1;
    if (!i) { const q = this.at2(this.ph); i = !q ? cl.length : q.t < .05 ? q.i : q.i + 1; }
    const w = [...cl.slice(0, i), n, ...cl.slice(i)], t = this.start(id, w);
    this.edSet(w, [...this.edZa(cl, sc, w), ...dz.map((x) => this.edCzas({ ...x, id: ++this.cid, k: id, t: +(t + x.t).toFixed(3) }))], { sel: id });
  },
  edObraz(sel, f) { return () => (sel && sel.wi ? this.edZmien(f) : this.setState({ emsg: $t('Zaznacz klip z obrazem') })); },
  edWroc(skad, dokad) {
    const p = skad.pop(), W = [...p.cl, ...p.sc], s = this.state;
    dokad.push({ cl: s.cl, sc: s.sc });
    this.cid = Math.max(this.cid, ...W.map((c) => c.id));
    this.edSet(p.cl, p.sc, { sel: W.some((c) => c.id === s.sel) ? s.sel : (W[0] || {}).id ?? null });
  },
  // Dźwięk schodzi z klipu na osobne ścieżki, po jednej na każdą ścieżkę w pliku, na przykład grę i mikrofon.
  async edOddziel() {
    const id = this.state.sel, c = this.edWszystkie().find((x) => x.id === id);
    if (!c) return this.setState({ emsg: $t('Najpierw zaznacz klip') });
    if (!c.dz) return this.setState({ emsg: $t('W tym klipie nie ma dźwięku') });
    if (this.state.sc.includes(c)) {
      const s = this.state, f = FORMATY[1][s.ek ? s.ef : 0];
      return this.edZadanie([], [{ ...c, t: 0 }], f, c, c.n.replace(/\.[^.]+$/, '') + ' ' + (c.ns > 1 && c.nz ? c.nz.replace(/[<>:"/\\|?*]/g, ' ') : $t`ścieżka ${(c.st || 0) + 1}`), this.len(c) * .03).then(() => this.say($t('Dodano do kolejki'))).catch((e) => this.sayZle(blad(e)));
    }
    if (c.od) {
      this.edHist();
      // Klip mógł zostać pocięty już po oddzieleniu, więc dźwięk wraca do wszystkich części tego filmu.
      const cz = this.state.cl.filter((x) => x.od && x.p === c.p).map((x) => x.id);
      return this.edSet(this.state.cl.map((x) => (cz.includes(x.id) ? { ...x, od: false } : x)), this.state.sc.filter((x) => !cz.includes(x.k)));
    }
    let i;
    try { i = await wolaj('info_media', { plik: c.p }); } catch (e) { return this.setState({ emsg: blad(e) }); }
    const { cl, sc } = this.state;
    if (!cl.includes(c)) return;
    this.edHist();
    const nowe = i.sciezki.map((nz, st) => ({ id: ++this.cid, n: c.n, p: c.p, src: c.src, wi: false, dz: true, st, nz, ns: i.sciezki.length, a: c.a, b: c.b, v: c.v, sp: c.sp || 1, rv: !!c.rv, t: +this.start(id).toFixed(3), l: st, k: c.wi ? id : null }));
    this.edSet(c.wi ? cl.map((x) => (x === c ? { ...x, od: true } : x)) : cl.filter((x) => x !== c), [...sc, ...nowe], { sel: nowe[0].id, emsg: nowe.length > 1 ? $t`W pliku ${ile(nowe.length, 'była', 'były', 'było')} ${nowe.length} ${ile(nowe.length, 'ścieżka', 'ścieżki', 'ścieżek')} dźwięku, każda leży teraz osobno` : '' });
    this.edDojedz();
  },

  // Ekran się nie przewija, tylko sama lista ścieżek. Nowa ścieżka może wypaść pod jej krawędzią.
  edDojedz() { this.later(() => this.scE && this.scE.scrollTo({ top: this.scE.scrollHeight, behavior: this.spokoj() ? 'auto' : 'smooth' }), 60); },
  edFolder(p) { const s = this.state; return s.sv === 1 ? s.folder2 || this.pobrane : p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'))); },
  edDoZapisu({ p: plik, a, b, v, sp, rv, ob, fh, fv, od, st, t }) { return { plik, a, b, v, sp: sp || 1, rv: !!rv, ob: ob || 0, fh: !!fh, fv: !!fv, od: !!od, st: st || 0, t: t || 0 }; },
  edZadanie(klipy, sciezki, format, c, nazwa, mb, kadr = null) {
    const s = this.state;
    return wolaj('dodaj_zadanie', { przepis: { typ: 'eksport', klipy: klipy.map(this.edDoZapisu), sciezki: sciezki.map(this.edDoZapisu), format, szybki: !s.ek && s.fst, kadr, plynnie: s.fad, folder: this.edFolder(c.p), nazwa, gpu: s.hwa }, t: nazwa + '.' + format.toLowerCase(), f: format, mb: Math.max(.1, mb) });
  },
  edEksport(format, T) {
    const { cl, sc, ek, epf } = this.state, c = cl[0] || sc[0], bez = (n) => n.replace(/\.[^.]+$/, '');
    // Zapisany projekt ma własną nazwę, więc film dostaje ją zamiast nazwy pierwszego klipu.
    return this.edZadanie(cl, sc, format, c, (epf ? bez(nazwa(epf)) : $t`${bez(c.n)} montaż`) + this.gusNazwa(), Math.min(this.gusLimit(), T * (ek && !this.state.gus ? .03 : .8)), this.gusKadr(T));
  },
};
