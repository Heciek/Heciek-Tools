// To, co bierze się wprost z ekranu: tekst z zaznaczonego fragmentu i nagrania. A do tego sterowanie mini widgetem.
import { wolaj, blad } from '../most.js';
import { ile, kiedy, rozmiar } from './liczby.js';
import { $t } from './jezyk.js';

const OBRAZY = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
const dwie = (n) => String(n).padStart(2, '0');

export const zEkranu = {
  zeDef(mi) { return { oct2: '', ocb: '', ocw: false, ocj: '', ocl: null, ng: { ob: 0, dz: true, mi: false, ku: true, kl: 0, ed: true }, ngl: [], ngc: false, mi: mi || { wl: false, mo: [0], ko: [0, 1, 2, 3, 4, 5], uk: 0, kr: 92, ca: 100, sk: 100, nt: '' } }; },
  przel(n, o, on, go) { return { n, o, on: on ? 'true' : 'false', b: on ? 'var(--ac)' : 'var(--g3a)', x: on ? 20 : 0, go }; },

  /* ---------- tekst ---------- */
  ocJezyki() { if (!this.state.ocl) wolaj('jezyki_tekstu').then((ocl) => this.setState({ ocl })).catch(() => {}); },
  ocZaznacz() { wolaj('zaznacz_tekst', { jezyk: this.state.ocj, zwin: true }).catch((e) => this.sayZle(blad(e))); },
  ocWybierz() { wolaj('wybierz', { co: 'plik', rozszerzenia: OBRAZY }).then((l) => l[0] && this.ocPlik(l[0])); },
  async ocPlik(f) {
    if (!OBRAZY.includes(f.n.split('.').pop().toLowerCase())) return this.setState({ ocb: $t('To nie jest obraz, który da się odczytać') });
    this.setState({ ocw: true, ocb: '' });
    try { this.setState({ oct2: await wolaj('tekst_z_pliku', { plik: f.p, jezyk: this.state.ocj }) }); } catch (e) { this.setState({ ocb: blad(e), oct2: '' }); }
    this.setState({ ocw: false });
  },
  // Zaznaczony tekst jest już w schowku. Tu można go poprawić.
  ocGotowe(x) {
    this.setState({ oct2: x.tekst, ocb: x.blad });
    if (!x.pokaz) return;
    if (!this.narz(8)) this.doNarz(8);
    if (x.tekst) this.say($t('Skopiowano tekst'));
  },
  ocVals() {
    const s = this.state, t = s.oct2, n = [...t].length, w = (t.match(/\S+/g) || []).length;
    return { OC: {
      zaz: () => this.ocZaznacz(), plik: () => !s.ocw && this.ocWybierz(), pusto: !t, jest: !!t, t, tS: (e) => this.setState({ oct2: e.target.value }), kop: () => this.skopiuj(t, $t('Skopiowano tekst')), x: () => this.setState({ oct2: '', ocb: '' }),
      pol: () => this.setState({ oct2: t.replace(/([^\n])-\n(?=\p{Ll})/gu, '$1').replace(/([^\n])\n(?!\n)/g, '$1 ') }), il: w + ' ' + ile(w, 'słowo', 'słowa', 'słów') + ', ' + n + ' ' + ile(n, 'znak', 'znaki', 'znaków'),
      jl: s.ocl && s.ocl.length > 1 ? [{ v: '', t: $t('Język Windows') }, ...s.ocl.map((x) => ({ v: x.k, t: x.n }))] : null, j: s.ocj, jS: (ocj) => this.setState({ ocj }),
      zt: s.over ? $t('Upuść tutaj') : s.ocw ? $t('Odczytuję tekst') : s.ocb || $t('Upuść tu zdjęcie albo zrzut ekranu'), zo: s.ocb ? $t('Zaznacz większy fragment albo spróbuj z innym obrazem') : $t('Tekst z zaznaczonego fragmentu ekranu od razu trafi do schowka'),
    } };
  },

  /* ---------- nagrywanie ---------- */
  ngNazwa() { const d = new Date(); return $t`Nagranie ${d.getFullYear()}-${dwie(d.getMonth() + 1)}-${dwie(d.getDate())} ${dwie(d.getHours())}.${dwie(d.getMinutes())}`; },
  async ngStart() {
    try {
      if (await wolaj('przygotuj_skladniki')) return this.setState({ ngc: true });
      const n = this.state.ng;
      await wolaj('nagraj', { opcje: { obszar: n.ob === 1, dzwiek: n.dz, mikrofon: n.mi, kursor: n.ku, kl: n.kl ? 60 : 30, gpu: this.state.hwa, folder: '', nazwa: this.ngNazwa(), edycja: n.ed } });
    } catch (e) { this.sayZle(blad(e)); }
  },
  // FFmpeg właśnie się pobrał. Nagrywanie nie rusza samo, bo ktoś mógł już robić coś innego.
  ngSkladniki(ok) { if (this.state.ngc) { this.setState({ ngc: false }); if (ok) this.say($t('Można nagrywać')); } },
  ngGotowe(x) {
    if (x.blad) return this.say(x.blad);
    const f = x.plik;
    this.setState((s) => ({ ngl: [{ p: f.p, n: f.n, b: f.b, t: Date.now() }, ...s.ngl].slice(0, 7) }));
    this.ncAdd('nag', f.n, $t('Zapisano nagranie'), f.p);
    if (!x.edycja) return this.say($t('Zapisano nagranie'));
    this.nav('edi');
    this.edDodaj([{ n: f.n, p: f.p }]);
  },
  ngVals() {
    const s = this.state, n = s.ng, set = (o) => this.setState({ ng: { ...n, ...o } }), P = (k, a, b) => this.przel(a, b, n[k], () => set({ [k]: !n[k] })), skl = s.jobs.find((j) => j.rodzaj === 'skl');
    return { NG: {
      ob: this.pick([$t('Cały ekran'), $t('Fragment')], n.ob, (ob) => set({ ob })), obx: n.ob * 132, kl: this.pick([$t`${30} klatek/s`, $t`${60} klatek/s`], n.kl, (kl) => set({ kl })), klx: n.kl * 100,
      op: [P('dz', $t('Dźwięk komputera'), $t('Wszystko, co słychać z głośników')), P('mi', $t('Mikrofon'), $t('Twój głos')), P('ku', $t('Kursor myszy'), $t('Widać, gdzie klikasz')), P('ed', $t('Po nagraniu otwórz w Edycji'), $t('Od razu przytniesz początek i koniec'))],
      gt: s.ngc ? $t`Pobieram FFmpeg${skl && skl.p ? ', ' + Math.floor(skl.p) + '%' : ''}` : $t('Zacznij nagrywać'), go: () => !s.ngc && this.ngStart(),
      op2: s.ngc ? $t('Potrzebny tylko raz. Dam znać, gdy będzie można nagrywać.') : n.ob ? $t('Zaznaczysz fragment myszą, a potem zacznie się odliczanie. Kończysz przyciskiem w małym panelu, którego nie widać na nagraniu.') : $t('Okno się schowa i zacznie się odliczanie. Kończysz przyciskiem w małym panelu, którego nie widać na nagraniu.'),
      l: s.ngl.map((x) => ({ p: x.p, n: x.n.replace(/\.\w+$/, ''), o: kiedy(x.t, true) + ', ' + rozmiar(x.b / 1e6), edy: () => { this.nav('edi'); this.edDodaj([{ n: x.n, p: x.p }]); }, fol: () => this.pokaz(x.p, true) })), pusto: !s.ngl.length,
      fol: () => (s.ngl[0] ? this.pokaz(s.ngl[0].p, true) : this.sayZle($t('Nie masz jeszcze nagrań'))),
    } };
  },

  /* ---------- mini widget ---------- */
  miZmien(z) { this.setState((s) => ({ mi: { ...s.mi, ...z } })); wolaj('mini_zmien', { zmiana: z }).catch((e) => this.sayZle(blad(e))); },
  // Wyłączony moduł zostaje na swoim miejscu, więc po włączeniu wraca tam, gdzie był.
  miModul(n) {
    const m = this.state.mi, jest = m.mo.includes(n);
    if (jest && m.mo.length === 1) return this.say($t('Zostaw co najmniej jeden moduł'));
    this.miZmien({ mo: m.ko.filter((x) => (x === n ? !jest : m.mo.includes(x))) });
  },
  miPrzesun(i, o) { const m = this.state.mi, ko = [...m.ko]; [ko[i], ko[i + o]] = [ko[i + o], ko[i]]; this.miZmien({ ko, mo: ko.filter((x) => m.mo.includes(x)) }); },
  miVals() {
    const m = this.state.mi, s = this.state;
    const M = [[$t('Procesor'), $t('Obciążenie z ostatniej chwili i pamięć')], [$t('Pogoda'), $t('Miasto wybierasz na ekranie Pogoda')], [$t('Minutnik'), $t('Wspólny z Organizerem')], [$t('Muzyka'), $t('Co gra na komputerze i sterowanie')], [$t('Notatka'), $t('Z Notatnika, można w niej pisać')], [$t('Pobieranie'), $t('Postęp kolejki i wstrzymywanie')]];
    const suwak = (k, n, od, d) => ({ n, od, do: d, v: m[k], p: (m[k] - od) / (d - od) * 100, s: (e) => { const v = +e.target.value; this.setState((q) => ({ mi: { ...q.mi, [k]: v } })); clearTimeout(this.miT); this.miT = setTimeout(() => this.miZmien({ [k]: v }), 90); } });
    return { MW: {
      wl: this.przel($t('Pokazuj na pulpicie Windows'), $t('Małe okienko zawsze na wierzchu'), m.wl, () => this.miZmien({ wl: !m.wl })),
      mo: m.ko.map((n, i) => ({ ...this.przel(M[n][0], M[n][1], m.mo.includes(n), () => this.miModul(n)), i: n, gora: () => i && this.miPrzesun(i, -1), dol: () => i < m.ko.length - 1 && this.miPrzesun(i, 1), go1: i ? 1 : .3, do1: i < m.ko.length - 1 ? 1 : .3, ga: $t`${M[n][0]}: wyżej`, da: $t`${M[n][0]}: niżej` })),
      uk: this.pick([$t('W kolumnie'), $t('W rzędzie'), $t('Dwie kolumny')], m.uk, (uk) => this.miZmien({ uk })), ukx: m.uk * 118, kilka: m.mo.length > 1,
      su: [suwak('sk', $t('Wielkość'), 80, 200), suwak('kr', $t('Krycie tła'), 0, 100), suwak('ca', $t('Krycie całości, gdy nie ma na nim myszy'), 20, 100)],
      not: m.mo.includes(4), nt: s.nts.some((n) => n.id === m.nt) ? m.nt : '', ntl: [{ v: '', t: $t('Przypięta albo ostatnio otwarta') }, ...s.nts.map((n) => ({ v: n.id, t: n.n || n.b.trim().split('\n')[0].slice(0, 40) || $t('Bez tytułu') }))], ntS: (nt) => this.miZmien({ nt }),
    } };
  },
};
