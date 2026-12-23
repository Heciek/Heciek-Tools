// Narzędzia do PDF: łączenie, dzielenie i zmniejszanie. Oryginały zostają nietknięte, a nowe pliki powstają obok nich.
import { wolaj, sluchaj, adresPliku, blad } from '../most.js';
import { ile, plikow, rozmiar, nazwa } from './liczby.js';
import { $t, naJezyk } from './jezyk.js';

let POZIOMY;
naJezyk(() => { POZIOMY = [$t('Prawie nie widać różnicy. Dobre do druku.'), $t('Dobra jakość na ekranie i do wysłania.'), $t('Najmniejszy plik. Zdjęcia będą mniej ostre.')]; });
const stron = (n) => n + ' ' + ile(n, 'strona', 'strony', 'stron');

// „1-3, 5” zamienia na numery stron. Zwraca null, gdy czegoś nie da się zrozumieć.
export function zakres(t, maks) {
  const w = [];
  for (const c of t.split(/[,;\s]+(?![-–])/).filter(Boolean)) {
    const m = c.match(/^(\d+)(?:[-–](\d*))?$/);
    if (!m) return null;
    const a = +m[1], b = m[2] === undefined ? a : m[2] ? +m[2] : maks;
    if (!a || a > maks || b > maks || !b) return null;
    for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) if (!w.includes(i)) w.push(i);
  }
  return w;
}
// Odwrotnie: numery na możliwie krótki zapis.
export function zapisz(l) {
  const w = [];
  for (let i = 0; i < l.length; i++) { let j = i; while (l[j + 1] === l[j] + 1) j++; w.push(j > i ? l[i] + '-' + l[j] : String(l[i])); i = j; }
  return w.join(', ');
}

export const plikiPdf = {
  pdDef() { return { pdt: 0, pdl: [], pd1: null, pdr: 0, pdz: '', pdc: 2, pdp: 1, pdw: null, pdx: null, pdb: '' }; },
  pdInit() { sluchaj('pdf', (p) => this.state.pdw && this.setState((s) => (s.pdw ? { pdw: { ...s.pdw, p: (s.pdw.i + p) / s.pdw.n * 100 } } : null))); },
  pdWybierz() { if (!this.state.pdw) wolaj('wybierz', { co: this.state.pdt === 1 ? 'plik' : 'pliki', rozszerzenia: ['pdf'] }).then((l) => l.length && this.pdDodaj(l)); },
  async pdDodaj(l) {
    if (this.state.pdw) return;
    const p = l.filter((x) => /\.pdf$/i.test(x.n));
    if (!p.length) return this.setState({ pdb: $t('Tu można dodać tylko pliki PDF') });
    const S = await wolaj('pdf_strony', { pliki: p.map((x) => x.p) }).catch((e) => { this.setState({ pdb: blad(e) }); return []; });
    const nowe = p.map((x, i) => ({ id: (this.pdN = (this.pdN || 0) + 1), p: x.p, n: x.n, b: x.b, s: S[i] && S[i].n, zle: S[i] ? S[i].blad || '' : $t('Nie udało się odczytać') }));
    if (this.state.pdt === 1) {
      const f = nowe[0];
      if (f.zle) return this.setState({ pdb: f.zle });
      return this.setState({ pd1: f, pdz: '', pdb: '', pdx: null }, () => this.pdObrazki());
    }
    this.setState((s) => ({ pdl: [...s.pdl, ...nowe], pdb: '', pdx: null }));
  },
  // Miniatury stron rysują się dopiero, gdy ktoś do nich przewinie.
  async pdObrazki() {
    const f = this.state.pd1, E = this.pdEl;
    if (this.pdM2) { this.pdM2.zamknij(); this.pdM2 = null; }
    const nr = (this.pdNr = (this.pdNr || 0) + 1);
    if (!f || !E) return;
    try {
      if (!(await wolaj('plik_do_podgladu', { plik: f.p }))) throw $t('Tego pliku już tu nie ma');
      const m = await (this.pdM = this.pdM || import(new URL('./pdf.js', import.meta.url).href));
      if (nr !== this.pdNr) return;
      const x = await m.miniatury(adresPliku(f.p), E, (n) => this.pdStrona(n));
      if (nr !== this.pdNr) return x.zamknij();
      this.pdM2 = x;
      this.pdZaznacz();
    } catch (e) { if (nr === this.pdNr) this.setState({ pdb: blad(e) }); }
  },
  pdStrona(n) {
    const s = this.state;
    if (s.pdr) return;
    const l = zakres(s.pdz, s.pd1.s) || [];
    this.setState({ pdz: zapisz(l.includes(n) ? l.filter((x) => x !== n) : [...l, n].sort((a, b) => a - b)), pdx: null });
  },
  pdZaznacz() { const s = this.state; if (this.pdM2 && s.pd1) this.pdM2.zaznacz(s.pdr ? null : zakres(s.pdz, s.pd1.s) || [], s.pdr === 1 ? 1 : s.pdr === 2 ? s.pdc : 0); },
  async pdPraca(t, n, f) {
    if (this.state.pdw) return;
    this.setState({ pdw: { t, n, i: 0, p: 0 }, pdx: null, pdb: '' });
    try { this.setState({ pdx: await f() }); } catch (e) { this.setState({ pdb: /przerwan/i.test(String(e)) ? '' : blad(e) }); }
    this.setState({ pdw: null });
  },
  pdPolacz() {
    const l = this.state.pdl.filter((x) => !x.zle);
    if (l.length < 2) return this.say($t('Dodaj co najmniej dwa pliki'));
    this.pdPraca($t('Łączę pliki'), 1, async () => { const w = await wolaj('pdf_polacz', { pliki: l.map((x) => x.p), folder: null }); return { ...w, o: stron(l.reduce((a, x) => a + x.s, 0)) + ', ' + rozmiar(w.po / 1e6) }; });
  },
  pdGrupy() {
    const s = this.state, n = s.pd1.s, l = Array.from({ length: n }, (_, i) => i + 1);
    if (s.pdr === 0) { const z = zakres(s.pdz, n); return z && z.length ? [z] : null; }
    const k = s.pdr === 1 ? 1 : s.pdc;
    return Array.from({ length: Math.ceil(n / k) }, (_, i) => l.slice(i * k, i * k + k));
  },
  pdPodziel() {
    const s = this.state, grupy = this.pdGrupy();
    if (!grupy) return this.say(s.pdz.trim() ? $t`Sprawdź numery stron. Ten plik ma ${stron(s.pd1.s)}` : $t('Kliknij strony albo wpisz ich numery'));
    this.pdPraca($t('Zapisuję strony'), 1, async () => { const w = await wolaj('pdf_podziel', { plik: s.pd1.p, grupy, folder: null }); return { ...w, o: (grupy.length > 1 ? $t`${plikow(grupy.length)} w nowym folderze` : stron(grupy[0].length)) + ', ' + rozmiar(w.po / 1e6) }; });
  },
  pdZmniejsz() {
    const l = this.state.pdl.filter((x) => !x.zle), poziom = this.state.pdp;
    if (!l.length) return;
    this.pdStop = false;
    this.pdPraca($t('Zmniejszam'), l.length, async () => {
      const w = { pliki: [], przed: 0, po: 0 }, bez = [];
      let zle = '';
      for (const [i, x] of l.entries()) {
        if (this.pdStop) break;
        this.setState((s) => ({ pdw: { ...s.pdw, i, t: l.length > 1 ? $t`Zmniejszam ${i + 1} z ${l.length}` : $t('Zmniejszam') } }));
        try {
          const r = await wolaj('pdf_zmniejsz', { plik: x.p, poziom, folder: null });
          if (r.bez_zmian) bez.push(x.n); else { w.pliki.push(...r.pliki); w.przed += r.przed; w.po += r.po; }
          this.setState((s) => ({ pdl: s.pdl.map((y) => (y.id === x.id ? { ...y, po: r.bez_zmian ? -1 : r.po } : y)) }));
        } catch (e) { if (!this.pdStop) zle = x.n + ': ' + blad(e); }
      }
      if (zle) this.setState({ pdb: zle });
      if (!w.pliki.length) { if (bez.length) throw bez.length > 1 ? $t('Tych plików nie da się już zmniejszyć') : $t('Tego pliku nie da się już zmniejszyć'); if (zle) throw zle; throw 'przerwane'; }
      return { ...w, o: $t`Było ${rozmiar(w.przed / 1e6)}, jest ${rozmiar(w.po / 1e6)}, czyli ${Math.round((1 - w.po / w.przed) * 100)}% mniej` };
    });
  },
  pdVals() {
    const s = this.state, set = (o) => this.setState(o), t = s.pdt, L = s.pdl, f = s.pd1, w = s.pdx, praca = !!s.pdw, ok = L.filter((x) => !x.zle);
    const przes = (i, d) => () => { const l = L.slice(), [x] = l.splice(i, 1); l.splice(Math.max(0, Math.min(l.length, i + d)), 0, x); set({ pdl: l, pdx: null }); };
    const G = t === 1 && f ? this.pdGrupy() : null;
    if (t === 1 && f) this.later(() => this.pdZaznacz(), 0);
    return { PD: {
      t: this.pick([$t('Połącz'), $t('Podziel'), $t('Zmniejsz')], t, (i) => i !== t && !praca && set({ pdt: i, pdx: null, pdb: '' })), tx: t * 116,
      pusto: t === 1 ? !f : !L.length, jest: t !== 1 && !!L.length, inny: t === 1 && !!f, v0: t === 0 && !!L.length, v1: t === 1 && !!f, v2: t === 2 && !!L.length,
      zt: s.over ? $t('Upuść tutaj') : t === 1 ? $t('Upuść tu plik PDF') : $t('Upuść tu pliki PDF'), zo: [$t('Ułożysz je w dowolnej kolejności i zapiszesz jako jeden plik'), $t('Wybierzesz strony albo podzielisz cały plik na części'), $t('Zdjęcia i skany w środku zajmą mniej miejsca')][t],
      dodaj: () => this.pdWybierz(), bl: s.pdb,
      l: L.map((x, i) => ({ id: x.id, nr: i + 1 + '.', n: x.n, o: x.zle || [stron(x.s), rozmiar(x.b / 1e6) + (t === 2 && x.po > 0 ? ' → ' + rozmiar(x.po / 1e6) : '')].join(', ') + (t === 2 && x.po === -1 ? $t(', nie da się już zmniejszyć') : ''), c: x.zle ? 'var(--red)' : 'var(--ga0)', po: t === 0, up: przes(i, -1), dn: przes(i, 1), rm: () => !praca && set({ pdl: L.filter((y) => y !== x), pdx: null }) })),
      sum: t === 1 ? (s.pdr === 0 ? (G ? $t`Wybrano ${stron(G[0].length)}` : $t('Kliknij strony albo wpisz ich numery')) : $t`Powstanie ${plikow(G ? G.length : 0)}`) : plikow(ok.length) + (t === 0 ? $t`, razem ${stron(ok.reduce((a, x) => a + x.s, 0))}` : ', ' + rozmiar(ok.reduce((a, x) => a + x.b, 0) / 1e6)),
      polacz: () => this.pdPolacz(), podziel: () => this.pdPodziel(), zmniejsz: () => this.pdZmniejsz(), dzt: s.pdr ? $t('Podziel plik') : $t('Zapisz wybrane strony'),
      tr: this.pick([$t('Wybrane strony'), $t('Każda osobno'), $t('Co kilka stron')], s.pdr, (i) => set({ pdr: i, pdx: null })), trx: s.pdr * 132, tr0: s.pdr === 0, tr2: s.pdr === 2, dn: f ? f.n + ', ' + stron(f.s) : '',
      zak: s.pdz, zakS: (e) => set({ pdz: e.target.value.replace(/[^\d,;\s–-]/g, ''), pdx: null }), wsz: () => set({ pdz: f.s > 1 ? '1-' + f.s : '1', pdx: null }), zad: () => set({ pdz: '', pdx: null }),
      co: s.pdc, cot: ile(s.pdc, 'stronę', 'strony', 'stron'), com: () => set({ pdc: Math.max(2, s.pdc - 1), pdx: null }), cop: () => set({ pdc: Math.min(Math.max(2, f ? f.s - 1 : 99), s.pdc + 1), pdx: null }),
      ref: this.pdRef = this.pdRef || ((e) => { this.pdEl = e; if (e) this.pdObrazki(); else { this.pdNr = (this.pdNr || 0) + 1; if (this.pdM2) { this.pdM2.zamknij(); this.pdM2 = null; } } }),
      po: this.pick([$t('Lekko'), $t('Zalecane'), $t('Najmocniej')], s.pdp, (i) => !praca && set({ pdp: i })), pox: s.pdp * 116, poo: POZIOMY[s.pdp],
      pr: praca, npr: !praca, prt: praca ? s.pdw.t : '', prp: praca ? (t === 2 ? s.pdw.p : 100) : 0, prs: praca && t === 2, stop: () => { this.pdStop = true; wolaj('pdf_przerwij'); },
      wj: !!w && !praca, wn: w ? (w.pliki.length > 1 ? $t`Zapisano ${plikow(w.pliki.length)}` : $t`Zapisano ${nazwa(w.pliki[0])}`) : '', wo: w ? w.o : '', w1: !!w && w.pliki.length === 1, wotw: () => this.pokaz(w.pliki[0], false), wfol: () => this.pokaz(w.pliki[0], true),
    } };
  },
};
