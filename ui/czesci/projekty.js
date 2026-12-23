// Projekty w edytorze: zapis montażu do pliku, powrót do niego i zapis automatyczny.
import { wolaj, blad } from '../most.js';
import { nazwa, folder } from './liczby.js';
import { $t } from './jezyk.js';

// Co wchodzi do pliku projektu, razem z ustawieniami eksportu.
const POLA = ['cl', 'sc', 'ek', 'ef', 'fst', 'fad', 'gus', 'kad', 'gul'];
const bezRoz = (p) => nazwa(p).replace(/\.[^.]+$/, '');
const kat = (p) => p.slice(0, Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/')) + 1);
const liczba = (v, d, a, b) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

// Plik mógł ktoś poprawić ręcznie albo uszkodzić, więc bierzemy z niego tylko to, co rozumie edytor.
function klip(c, st) {
  if (!c || typeof c.p !== 'string' || !(c.src > 0) || !(c.b > c.a) || !(c.a >= 0) || !Number.isFinite(c.b) || !Number.isInteger(c.id)) throw $t('To nie jest projekt z Heciek Tools');
  const w = { id: c.id, n: String(c.n || nazwa(c.p)), p: c.p, src: c.src, wi: !st && !!c.wi, dz: !!c.dz, a: c.a, b: c.b, v: liczba(c.v, 100, 0, 200), sp: liczba(c.sp, 1, .25, 4), rv: !!c.rv };
  if (c.st) w.st = liczba(c.st, 0, 0, 99);
  return st ? { ...w, st: w.st || 0, nz: c.nz ? String(c.nz) : '', ns: liczba(c.ns, 1, 1, 99), t: liczba(c.t, 0, 0, 1e6), l: liczba(c.l, 0, 0, 99) | 0, k: c.k ?? null } : { ...w, ob: liczba(c.ob, 0, 0, 3) | 0, fh: !!c.fh, fv: !!c.fv, od: !!c.od };
}

export const projekty = {
  // epf plik projektu, epd zmiany czekają na zapis, epl ostatnie projekty, epo menu (2: pytanie o niezapisany montaż), epb projekt, któremu brakuje nagrań.
  epDef() { return { epf: '', epd: false, epl: [], epo: 0, epb: null, epx: false }; },
  epPola(s = this.state) { return Object.fromEntries(POLA.map((k) => [k, s[k]])); },
  epTresc(s) { return { aplikacja: 'Heciek Tools', rodzaj: 'projekt', wersja: 1, ...this.epPola(s) }; },

  /* ---------- zapis automatyczny ---------- */
  epZmiana(przed) {
    const s = this.state;
    if (!s.epf || s.epf !== przed.epf || s.epb || !POLA.some((k) => s[k] !== przed[k])) return;
    if (!s.epd) this.setState({ epd: true });
    this.epPlan();
  },
  epPlan() { clearTimeout(this.epT); this.epT = setTimeout(() => (this.dr ? this.epPlan() : this.epTeraz()), 1500); },
  // Zapisy idą jeden po drugim, żeby starszy nie wylądował na dysku po nowszym.
  epTeraz() {
    clearTimeout(this.epT);
    return (this.epW = (this.epW || Promise.resolve()).then(async () => {
      const s = this.state;
      if (!s.epf || !s.epd || s.epb) return;
      try {
        await wolaj('projekt_zapisz', { plik: s.epf, nazwa: '', tresc: this.epTresc(s) });
        const q = this.state;
        if (q.epf === s.epf) this.setState({ epx: false, epd: POLA.some((k) => q[k] !== s[k]) });
      } catch (e) { if (!s.epx) this.sayZle(blad(e)); this.setState({ epx: true }); }
    }));
  },

  /* ---------- zapisz, nowy, otwórz ---------- */
  async epZapisz(jako) {
    if (!this.edJest()) { this.setState({ emsg: $t('Najpierw dodaj klip') }); return false; }
    if (this.state.epf && !jako) { await this.epTeraz(); if (!this.state.epx) this.say($t('Zapisano projekt')); return !this.state.epx; }
    const s = this.state, n = s.epf ? bezRoz(s.epf) : bezRoz((s.cl[0] || s.sc[0]).p);
    try {
      const p = await wolaj('projekt_zapisz', { plik: null, nazwa: n, tresc: this.epTresc(s) });
      if (!p) return false;
      const zmiany = POLA.some((k) => this.state[k] !== s[k]);
      this.setState({ epf: p, epd: zmiany, epx: false, epl: this.epOst(p), epo: 0 });
      if (zmiany) this.epPlan();
      this.say($t`Zapisano: ${nazwa(p)}`);
      return true;
    } catch (e) { this.sayZle(blad(e)); return false; }
  },
  epOst(p) { return [p, ...this.state.epl.filter((x) => x !== p)].slice(0, 6); },
  // Zanim montaż zniknie z ekranu, musi być zapisany albo ktoś musi świadomie z niego zrezygnować.
  async epStraz(dalej) {
    await this.epTeraz();
    if (!this.edJest() || (this.state.epf && !this.state.epd)) return dalej();
    this.epDalej = dalej;
    this.setState({ epo: 2 });
  },
  epCzysto() { if (this.state.run) this.edStop(); clearTimeout(this.epT); this.hs = []; this.re = []; this.ph = 0; this.wv = {}; this.kop = {}; },
  epNowy() { this.epCzysto(); this.edSet([], [], { sel: null, epf: '', epd: false, epx: false, epo: 0, epb: null, ek: 0, ef: 0 }); },
  epWybierz() { this.setState({ epo: 0 }); wolaj('wybierz', { co: 'plik', rozszerzenia: ['heciek'] }).then((l) => l[0] && this.epOtworz(l[0].p)).catch((e) => this.sayZle(blad(e))); },
  epOtworz(p) { return this.epStraz(() => this.epCzytaj(p)); },
  async epCzytaj(p) {
    this.setState({ epo: 0 });
    try {
      const j = await wolaj('projekt_otworz', { plik: p });
      const d = { cl: j.cl.map((c) => klip(c)), sc: j.sc.map((c) => klip(c, true)), ek: j.ek === 1 ? 1 : 0, ef: [0, 1, 2].includes(j.ef) ? j.ef : 0, fst: !!j.fst, fad: !!j.fad, gus: [0, 1, 2, 3].includes(j.gus) ? j.gus : 0, kad: [0, 1, 2].includes(j.kad) ? j.kad : 1, gul: [0, 1, 2, 3].includes(j.gul) ? j.gul : 1 };
      // Na nowym komputerze najpierw muszą pobrać się składniki, a potem projekt otworzy się sam.
      if (await wolaj('przygotuj_skladniki')) { this.edPotem = p; return this.setState({ ecz: true, emsg: $t('Projekt otworzy się, gdy pobierze się FFmpeg') }); }
      const brak = await this.epBraki(d);
      if (brak.length) return this.setState({ epb: { p, d, brak } });
      await this.epWczytaj(p, d);
    } catch (e) {
      this.sayZle(blad(e));
      if (this.state.epf !== p) this.setState((s) => ({ epl: s.epl.filter((x) => x !== p) }));
    }
  },
  async epBraki(d) {
    const P = [...new Set([...d.cl, ...d.sc].map((c) => c.p))], sa = new Set((await wolaj('pliki', { sciezki: P })).map((x) => x.p));
    return P.filter((p) => !sa.has(p)).map((p) => ({ p, n: nazwa(p) }));
  },
  async epWczytaj(p, d, more = {}) {
    const W = [...d.cl, ...d.sc];
    // Dopiero po tym okno może czytać te pliki.
    await Promise.all([...new Set(W.map((c) => c.p))].map((x) => wolaj('info_media', { plik: x }).catch(() => {})));
    this.epCzysto();
    this.edByl = true;
    this.cid = Math.max(this.cid, 0, ...W.map((c) => c.id));
    const { cl, sc, ...r } = d;
    this.edSet(cl, sc, { ...r, sel: null, epf: p, epd: false, epx: false, epb: null, epo: 0, ...(p ? { epl: this.epOst(p) } : {}), ...more });
    if (more.epd) this.epPlan();
  },

  /* ---------- brakujące nagrania ---------- */
  // Nowy plik musi pasować do klipów, które z niego korzystają.
  async epPasuje(stary, nowy) {
    const { d } = this.state.epb, K = [...d.cl, ...d.sc].filter((c) => c.p === stary), i = await wolaj('info_media', { plik: nowy });
    const st = Math.max(0, ...K.map((c) => c.st || 0));
    if (K.some((c) => c.wi) && !i.wideo) throw $t('W tym pliku nie ma obrazu');
    if (K.some((c) => c.dz) && i.sciezki.length <= st) throw $t('W tym pliku nie ma dźwięku');
    if (Math.max(...K.map((c) => c.b)) > i.czas + .1) throw $t('Ten plik jest krótszy niż klipy w projekcie');
    return Math.floor(i.czas * 100) / 100;
  },
  async epWskaz(b) {
    const l = await wolaj('wybierz', { co: 'plik', rozszerzenia: [b.n.split('.').pop().toLowerCase(), 'mp4', 'mkv', 'mov', 'webm', 'mp3', 'wav', 'm4a'].filter((x, i, a) => a.indexOf(x) === i) });
    if (!l[0] || !this.state.epb) return;
    const nowe = new Map();
    try { nowe.set(b.p, [l[0].p, await this.epPasuje(b.p, l[0].p)]); } catch (e) { return this.setState((s) => ({ epb: s.epb && { ...s.epb, zle: blad(e) } })); }
    // Pozostałe nagrania zwykle leżą w tym samym folderze.
    const inne = this.state.epb.brak.filter((x) => x.p !== b.p), sa = await wolaj('pliki', { sciezki: inne.map((x) => kat(l[0].p) + x.n) });
    for (const x of inne) { const q = sa.find((y) => y.n === x.n && !y.k); if (q) await this.epPasuje(x.p, q.p).then((src) => nowe.set(x.p, [q.p, src]), () => {}); }
    const e = this.state.epb, m = (c) => { const q = nowe.get(c.p); return q ? { ...c, p: q[0], n: nazwa(q[0]), src: q[1], b: Math.min(c.b, q[1]) } : c; };
    const d = { ...e.d, cl: e.d.cl.map(m), sc: e.d.sc.map(m) }, brak = e.brak.filter((x) => !nowe.has(x.p));
    if (brak.length) return this.setState({ epb: { ...e, d, brak, zle: '' } });
    await this.epWczytaj(e.p, d, { epd: !!e.p });
  },
  // Bez brakujących klipów powstaje osobny montaż, a plik projektu zostaje taki, jaki był.
  epPomin() {
    const e = this.state.epb, zle = new Set(e.brak.map((x) => x.p)), f = (c) => !zle.has(c.p);
    return this.epWczytaj('', { ...e.d, cl: e.d.cl.filter(f), sc: e.d.sc.filter(f) }, { emsg: e.p ? $t('Otwarto kopię bez brakujących klipów. Plik projektu się nie zmienił.') : $t('Część plików zniknęła z dysku, więc usunięto ich klipy') });
  },
  epAnuluj() { if (this.state.epb.start) this.epNowy(); else this.setState({ epb: null }); },

  epVals() {
    const s = this.state, b = s.epb, zam = (f) => () => { this.setState({ epo: 0 }); f(); };
    return {
      epn: s.epf ? bezRoz(s.epf) : $t('Bez nazwy'), epnt: s.epf || $t('Projekt'), eps: s.epx ? $t('Nie udało się zapisać') : s.epd ? $t('Zapisuję') : s.epf ? $t('Zapisano') : this.edJest() ? $t('Niezapisany') : '', epsc: s.epx ? 'var(--org)' : 'var(--ga0)',
      epoT: () => this.setState((q) => ({ epo: q.epo ? 0 : 1 })), epox: s.epo ? 'true' : 'false', epoo: s.epo ? 1 : 0, epov: s.epo ? 'visible' : 'hidden', epot: s.epo ? 'translateY(0px) scale(1)' : 'translateY(-6px) scale(.98)', epo1: s.epo !== 2, epo2: s.epo === 2,
      epN: () => this.epStraz(() => this.epNowy()), epO: zam(() => this.epWybierz()), epZ: () => this.epZapisz(), epJ: () => this.epZapisz(true), epzo: this.edJest() ? 1 : .4,
      epi: s.epf ? $t('Zmiany zapisują się same.') : $t('Po pierwszym zapisie zmiany będą zapisywać się same.'),
      epls: s.epl.map((p) => ({ k: p, n: bezRoz(p), f: folder(kat(p).slice(0, -1)), t: p, c: p === s.epf ? 'var(--blu)' : 'var(--gf5)', go: () => (p === s.epf ? this.setState({ epo: 0 }) : this.epOtworz(p)) })), eplo: s.epl.length > 0,
      epTak: async () => { if (await this.epZapisz(!s.epf || s.epx)) this.epDalej(); }, epNie: () => this.epDalej(), epCo: () => this.setState({ epo: 0 }),
      epb: !!b, epbl: b ? b.brak.map((x) => ({ k: x.p, n: x.n, f: kat(x.p).slice(0, -1), go: () => this.epWskaz(x).catch((e) => this.sayZle(blad(e))) })) : [], epbz: b ? b.zle || '' : '', epbp: () => this.epPomin(), epba: () => this.epAnuluj(), epbo: b && (b.p || !b.start) ? 'flex' : 'none', epbn: b && b.p ? $t`Projekt ${bezRoz(b.p)} korzysta z plików, których nie ma na swoim miejscu.` : $t('Montaż korzysta z plików, których nie ma na swoim miejscu.'),
    };
  },
};
