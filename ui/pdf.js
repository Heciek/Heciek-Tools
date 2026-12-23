// Czytnik PDF. Ładuje się dopiero przy pierwszym pliku PDF, więc nie obciąża startu aplikacji.
import { getDocument, GlobalWorkerOptions, TextLayer } from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import { $t } from './czesci/jezyk.js';

const BAZA = new URL('./', import.meta.url).href;
GlobalWorkerOptions.workerSrc = BAZA + 'pdf.worker.js';
const ODSTEP = 18;

export async function otworzPdf(url, okno, miejsce, opcje) {
  const r = await fetch(url);
  if (!r.ok) throw $t('Nie udało się odczytać pliku');
  const zadanie = getDocument({ data: new Uint8Array(await r.arrayBuffer()), wasmUrl: BAZA, standardFontDataUrl: BAZA, isEvalSupported: false });
  zadanie.onPassword = () => zadanie.destroy();
  let dok;
  try { dok = await zadanie.promise; } catch (e) {
    throw /password|destroyed/i.test(String(e.name + e.message)) ? $t('Ten plik jest chroniony hasłem') : $t('Ten plik PDF jest uszkodzony');
  }
  const p = new Pdf(dok, okno, miejsce, opcje);
  await p.uloz();
  return p;
}

class Pdf {
  constructor(dok, okno, miejsce, { skala, ciemny }) {
    Object.assign(this, { dok, okno, miejsce, skala, tresc: [], wyniki: [], ten: -1 });
    this.ile = dok.numPages;
    miejsce.classList.toggle('ciemna', ciemny);
    this.oko = new IntersectionObserver((l) => { for (const x of l) x.isIntersecting ? this.rysuj(x.target._s) : this.zwolnij(x.target._s); }, { root: okno, rootMargin: '900px 0px' });
  }
  async uloz() {
    const v = (await this.dok.getPage(1)).getViewport({ scale: 1 });
    this.szer1 = v.width;
    this.S = Array.from({ length: this.ile }, (_, i) => {
      const e = document.createElement('div');
      e.className = 'pdfs';
      const s = { nr: i + 1, e, w: v.width, h: v.height, stan: 0 };
      e._s = s;
      return s;
    });
    this.miejsce.replaceChildren(...this.S.map((s) => s.e));
    this.wymiar();
    for (const s of this.S) this.oko.observe(s.e);
  }
  k() { return Math.min(900, Math.max(320, this.okno.clientWidth - 48)) * this.skala / this.szer1; }
  wymiar() {
    const k = this.k();
    for (const s of this.S) { s.e.style.width = Math.round(s.w * k) + 'px'; s.e.style.height = Math.round(s.h * k) + 'px'; }
  }
  // Powiększenie: strony od razu dostają nowy rozmiar, a ostry obraz dorysowuje się chwilę później.
  powieksz(skala) {
    const m = this.gdzie();
    this.skala = skala;
    this.odswiez();
    this.okno.scrollTop = this.S[m.i].e.offsetTop + m.u * this.S[m.i].e.offsetHeight;
  }
  odswiez() {
    this.wymiar();
    for (const s of this.S) if (s.stan) { s.stan = 0; s.praca && s.praca.cancel(); this.rysuj(s); }
  }
  gdzie() {
    const y = this.okno.scrollTop, i = Math.max(0, this.S.findIndex((s) => s.e.offsetTop + s.e.offsetHeight + ODSTEP > y));
    return { i, u: (y - this.S[i].e.offsetTop) / this.S[i].e.offsetHeight };
  }
  strona() { const y = this.okno.scrollTop + this.okno.clientHeight * .4; let i = 0; while (i < this.ile - 1 && this.S[i + 1].e.offsetTop <= y) i++; return i + 1; }

  rysuj(s) {
    if (s.stan) return s.gotowe;
    s.stan = 1;
    const nr = (s.proba = (s.proba || 0) + 1);
    return (s.gotowe = (async () => {
      const str = await this.dok.getPage(s.nr), v1 = str.getViewport({ scale: 1 });
      if (s.proba !== nr || !s.stan) return;
      if (v1.width !== s.w || v1.height !== s.h) { s.w = v1.width; s.h = v1.height; const k = this.k(); s.e.style.width = Math.round(s.w * k) + 'px'; s.e.style.height = Math.round(s.h * k) + 'px'; }
      const k = this.k(), g = Math.min(2, devicePixelRatio || 1), v = str.getViewport({ scale: k * g }), c = document.createElement('canvas');
      c.width = Math.round(v.width); c.height = Math.round(v.height);
      s.praca = str.render({ canvas: c, viewport: v });
      try { await s.praca.promise; } catch (_) { return; }
      if (s.proba !== nr || !s.stan) return;
      const t = document.createElement('div'), tr = await this.tekstStrony(s.nr);
      t.className = 'textLayer';
      t.style.setProperty('--total-scale-factor', k);
      const w = new TextLayer({ textContentSource: { items: tr.items, styles: tr.styles, lang: null }, container: t, viewport: str.getViewport({ scale: k }) });
      await w.render();
      if (s.proba !== nr || !s.stan) return;
      s.divy = w.textDivs;
      s.e.replaceChildren(c, t);
      this.podswietl();
    })());
  }
  zwolnij(s) {
    if (!s.stan) return;
    s.stan = 0;
    if (s.praca) s.praca.cancel();
    s.divy = null;
    const c = s.e.querySelector('canvas');
    if (c) c.width = c.height = 0;
    s.e.replaceChildren();
  }

  async tekstStrony(nr) {
    if (this.tresc[nr]) return this.tresc[nr];
    const t = await (await this.dok.getPage(nr)).getTextContent(), items = t.items.filter((x) => x.str !== undefined);
    let s = '';
    const od = items.map((x) => { const o = s.length; s += x.str + (x.hasEOL ? ' ' : ''); return o; });
    return (this.tresc[nr] = { items, styles: t.styles, s, od, linie: items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('') });
  }
  async tekst() { const l = []; for (let i = 1; i <= this.ile; i++) l.push((await this.tekstStrony(i)).linie); return l.join('\n\n'); }

  // Szuka w całym pliku i zwraca liczbę wyników.
  async szukaj(q) {
    const nr = (this.sz = (this.sz || 0) + 1);
    this.wyniki = []; this.ten = -1;
    q = q.trim().toLowerCase().replace(/\s+/g, ' ');
    if (q) for (let i = 1; i <= this.ile; i++) {
      const s = (await this.tekstStrony(i)).s.toLowerCase();
      if (nr !== this.sz) return null;
      for (let j = s.indexOf(q); j >= 0; j = s.indexOf(q, j + q.length)) this.wyniki.push({ nr: i, od: j, po: j + q.length });
    }
    this.podswietl();
    return this.wyniki.length;
  }
  zakresy(w) {
    const s = this.S[w.nr - 1], t = this.tresc[w.nr], l = [];
    if (!s.divy) return l;
    t.items.forEach((x, i) => {
      const a = Math.max(0, w.od - t.od[i]), b = Math.min(x.str.length, w.po - t.od[i]), n = s.divy[i] && s.divy[i].firstChild;
      if (a < b && n && n.nodeType === 3 && n.length >= b) { const r = new Range(); r.setStart(n, a); r.setEnd(n, b); l.push(r); }
    });
    return l;
  }
  podswietl() {
    if (!window.Highlight) return;
    const a = [], b = [];
    this.wyniki.forEach((w, i) => (i === this.ten ? b : a).push(...this.zakresy(w)));
    CSS.highlights.set('wynik', new Highlight(...a));
    CSS.highlights.set('wynik-ten', new Highlight(...b));
  }
  async pokaz(k) {
    const w = this.wyniki[k];
    if (!w) return;
    this.ten = k;
    const s = this.S[w.nr - 1];
    if (!s.divy) this.okno.scrollTop = s.e.offsetTop - 40;
    await this.rysuj(s);
    if (this.ten !== k) return;
    const r = this.zakresy(w)[0];
    this.podswietl();
    if (r) this.okno.scrollTo({ top: this.okno.scrollTop + r.getBoundingClientRect().top - this.okno.getBoundingClientRect().top - this.okno.clientHeight * .3 });
  }

  // Spis treści zapisany w pliku.
  async spis() {
    const o = (await this.dok.getOutline().catch(() => null)) || [], l = [];
    const idz = async (x, poz) => {
      for (const w of x) {
        if (l.length > 200) return;
        try {
          const d = typeof w.dest === 'string' ? await this.dok.getDestination(w.dest) : w.dest;
          if (d) l.push({ t: w.title, poz, nr: (typeof d[0] === 'object' ? await this.dok.getPageIndex(d[0]) : d[0]) + 1 });
        } catch (_) { /* wpis bez miejsca w pliku pomijamy */ }
        if (poz < 1) await idz(w.items || [], poz + 1);
      }
    };
    await idz(o, 0);
    return l;
  }
  naStrone(nr, plynnie) { this.okno.scrollTo({ top: this.S[nr - 1].e.offsetTop - 20, behavior: plynnie ? 'smooth' : 'auto' }); }
  ciemny(v) { this.miejsce.classList.toggle('ciemna', v); }
  zamknij() {
    this.sz = (this.sz || 0) + 1;
    this.oko.disconnect();
    if (window.Highlight) { CSS.highlights.delete('wynik'); CSS.highlights.delete('wynik-ten'); }
    for (const s of this.S || []) this.zwolnij(s);
    this.miejsce.replaceChildren();
    this.dok.loadingTask.destroy();
  }
}

/* ---------- miniatury stron w narzędziach do PDF ---------- */
// Rysują się tylko te strony, które widać, po jednej naraz, żeby duży plik nie zatrzymał komputera.
export async function miniatury(url, miejsce, klik) {
  const r = await fetch(url);
  if (!r.ok) throw $t('Nie udało się odczytać pliku');
  const zadanie = getDocument({ data: new Uint8Array(await r.arrayBuffer()), wasmUrl: BAZA, standardFontDataUrl: BAZA, isEvalSupported: false });
  zadanie.onPassword = () => zadanie.destroy();
  let dok;
  try { dok = await zadanie.promise; } catch (e) { throw /password|destroyed/i.test(String(e.name + e.message)) ? $t('Ten plik jest chroniony hasłem') : $t('Ten plik PDF jest uszkodzony'); }
  let koniec = false, idzie = false;
  const czeka = new Set(), S = [];
  const nastepna = async () => {
    if (idzie || koniec) return;
    const e = czeka.values().next().value;
    if (!e) return;
    czeka.delete(e);
    idzie = true;
    try {
      const str = await dok.getPage(e._nr), v1 = str.getViewport({ scale: 1 }), c = document.createElement('canvas'), v = str.getViewport({ scale: Math.min(118 / v1.width, 150 / v1.height) * Math.min(2, devicePixelRatio || 1) });
      c.width = Math.round(v.width); c.height = Math.round(v.height);
      await str.render({ canvas: c, viewport: v }).promise;
      if (!koniec) e.firstChild.replaceChildren(c);
      str.cleanup();
    } catch (_) { /* strona bez podglądu zostaje z samym numerem */ }
    idzie = false;
    nastepna();
  };
  const oko = new IntersectionObserver((l) => { for (const x of l) { if (!x.isIntersecting) { if (czeka.delete(x.target)) x.target._byl = false; continue; } if (!x.target._byl) { x.target._byl = true; czeka.add(x.target); } } nastepna(); }, { root: miejsce.parentElement, rootMargin: '200px 0px' });
  for (let i = 1; i <= dok.numPages; i++) {
    const b = document.createElement('button'), o = document.createElement('span'), n = document.createElement('span');
    b.type = 'button'; b._nr = i; n.textContent = i; b.setAttribute('aria-label', $t`Strona ${i}`);
    b.append(o, n);
    b.onclick = () => klik(i);
    S.push(b);
  }
  miejsce.replaceChildren(...S);
  for (const b of S) oko.observe(b);
  return {
    // `l`: wybrane strony albo null, gdy dzielimy cały plik po `co` stron. Wtedy na przemian przyciemnia kolejne części.
    zaznacz(l, co) {
      const W = l && new Set(l);
      S.forEach((b, i) => { b.className = W ? (W.has(i + 1) ? 'jest' : '') : 'cz' + Math.floor(i / co) % 2; if (W) b.setAttribute('aria-pressed', W.has(i + 1)); else b.removeAttribute('aria-pressed'); });
    },
    zamknij() { koniec = true; oko.disconnect(); czeka.clear(); miejsce.replaceChildren(); zadanie.destroy(); },
  };
}
