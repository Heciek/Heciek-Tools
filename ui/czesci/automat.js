// Automatyzacje: co ma się dziać z nowymi plikami w wybranych folderach. Pilnuje ich `automat.rs`, także przy zamkniętym oknie.
import { wolaj, sluchaj, blad } from '../most.js';
import { L } from './lucide.js';
import { folder, kiedy, nazwa, plikow } from './liczby.js';
import { $t, tx } from './jezyk.js';

const FORMATY = [['MP4', 'MKV', 'WebM', 'GIF'], ['MP3', 'M4A', 'FLAC', 'WAV'], ['JPG', 'PNG', 'WebP', 'AVIF']];
const BEZ = ['FLAC', 'WAV', 'PNG'];
const CO = ['konwersja', 'pdf', 'kopia', 'porzadek'];
const IKONY = [L['refresh-cw'], L['shrink'], L['copy'], L['folder-tree']];
const PUSTA = { co: 'konwersja', fmt: 'MP3', q: 1, f: '', cel: '', kosz: false, wl: true };
const sam = (p) => p.replace(/[\\/]+$/, '').toLowerCase();

export const automat = {
  atDef() { return { atr: [], ate: null, atm: '', ats: null, ato: null }; },
  atInit() { sluchaj('automat', () => { if (this.narz(14) && !this.atC) this.atC = this.later(() => { this.atC = 0; this.atCzytaj(); }, 400); }); },
  atCzytaj() { wolaj('automat_stan').then((ats) => this.setState({ ats })).catch(() => {}); },
  atWejscie() { this.atCzytaj(); wolaj('autostart', { wlacz: null }).then((aut) => this.setState({ aut })).catch(() => {}); },
  atNazwa(r) { return r.co === 'konwersja' ? $t`Zamiana na ${r.fmt}` : r.co === 'pdf' ? $t('Zmniejszanie PDF') : r.co === 'kopia' ? $t('Kopiowanie do folderu') : $t('Układanie w podfolderach'); },
  atEdytuj(r) { this.setState((s) => ({ ate: { ...PUSTA, ...r }, atm: '', ato: null, zv: s.zv + 1 })); },
  atFolder(k) { wolaj('wybierz', { co: 'folder', rozszerzenia: [] }).then((l) => l[0] && this.setState((s) => (s.ate ? { ate: { ...s.ate, [k]: l[0].p }, atm: '' } : null))).catch((e) => this.sayZle(blad(e))); },
  atZapisz() {
    const r = { ...this.state.ate };
    if (!r.f) return this.setState({ atm: $t('Najpierw wybierz folder') });
    if (r.co === 'porzadek') { r.cel = ''; r.kosz = false; }
    if (r.co === 'kopia') {
      if (r.cel.length < 2) return this.setState({ atm: $t('Wybierz, dokąd kopiować pliki') });
      if (sam(r.cel) === sam(r.f)) return this.setState({ atm: $t('Kopie muszą trafiać do innego folderu') });
    }
    r.wl = true;
    if (!r.id) r.id = 'a' + Date.now();
    this.setState((s) => ({ atr: s.atr.some((x) => x.id === r.id) ? s.atr.map((x) => (x.id === r.id ? r : x)) : [...s.atr, r], ate: null, atm: '', zv: s.zv + 1 }), async () => {
      try {
        await this.zapiszGrupe('automatyzacje');
        this.atCzytaj();
        const n = await wolaj('automat_obecne', { id: r.id, uruchom: false });
        if (n) this.setState({ ato: { id: r.id, n } });
      } catch (e) { this.sayZle(blad(e)); }
    });
  },
  atObecne() {
    const o = this.state.ato;
    this.setState({ ato: null });
    if (o) wolaj('automat_obecne', { id: o.id, uruchom: true }).then((n) => this.say($t`Biorę się za ${plikow(n)}`)).catch((e) => this.sayZle(blad(e)));
  },

  atVals() {
    const s = this.state, e = s.ate, S = (s.ats && s.ats.reguly) || {}, dz = (s.ats && s.ats.dziennik) || [], zm = (o) => this.setState((q) => ({ ate: { ...q.ate, ...o }, atm: '' }));
    const w = (on) => ({ on: on ? 'true' : 'false', b: on ? 'var(--ac)' : 'var(--g3a)', x: on ? 20 : 0 }), chip = (t, on, go) => ({ t, on: on ? 'true' : 'false', b: on ? 'var(--ac)' : 'var(--g33)', g: on ? 'var(--tbl)' : 'transparent', c: on ? 'var(--gff)' : 'var(--gc8)', go });
    const o = s.ato && s.atr.find((r) => r.id === s.ato.id), AT = {
      lista: !e, puste: !e && !s.atr.length, sa: !e && !!s.atr.length, ed: !!e, nowa: () => this.atEdytuj({}),
      r: s.atr.map((r) => {
        const x = S[r.id] || {}, st = !r.wl ? $t('Wyłączona') : x.stan === 'brak' ? $t('Nie ma teraz tego folderu') : x.stan === 'cel' ? $t('Nie ma teraz folderu zapisu') : x.stan === 'praca' ? $t`W toku: ${plikow(x.czeka)}` : $t('Czeka na nowe pliki'), n = this.atNazwa(r);
        return { id: r.id, i: IKONY[CO.indexOf(r.co)], n, p: r.f, f: folder(r.f) + (r.co === 'kopia' ? ' → ' + folder(r.cel) : ''), s: st, c: !r.wl ? 'var(--ga0)' : ['brak', 'cel'].includes(x.stan) ? 'var(--org)' : x.stan === 'praca' ? 'var(--blu)' : 'var(--tea)', g: x.ile ? $t`Gotowe: ${x.ile}` : '', o: r.wl ? 1 : .6, w: w(r.wl), a: $t`Włącz: ${n}`,
          go: () => this.atEdytuj(r), pok: () => this.pokaz(r.f, false), prz: () => this.setState((q) => ({ atr: q.atr.map((y) => (y.id === r.id ? { ...y, wl: !y.wl } : y)), ato: null }), () => this.zapiszGrupe('automatyzacje').then(() => this.atCzytaj())) };
      }),
      wz: [[{ co: 'konwersja', fmt: 'MP3' }, $t('Filmy i nagrania na MP3'), $t('Sam dźwięk z każdego filmu')], [{ co: 'konwersja', fmt: 'MP4' }, $t('Filmy na MP4'), $t('Format, który działa wszędzie')], [{ co: 'konwersja', fmt: 'JPG' }, $t('Zdjęcia na JPG'), $t('Na przykład HEIC z telefonu')], [{ co: 'pdf' }, $t('Mniejsze PDF'), $t('Skany gotowe do wysłania')], [{ co: 'kopia' }, $t('Kopia w drugim miejscu'), $t('Na inny dysk albo do chmury')], [{ co: 'porzadek', f: this.pobrane || '' }, $t('Porządek w Pobranych'), $t('Pliki trafią do podfolderów')]].map(([r, t, d]) => ({ t, o: d, i: IKONY[CO.indexOf(r.co)], go: () => this.atEdytuj(r) })),
      dz: dz.map((x, i) => ({ k: x.t + x.n + i, n: x.n, o: [x.blad ? tx(x.blad) : x.p ? folder(x.p) : $t('Bez zmian'), kiedy(x.t, true)].join(', '), c: x.blad ? 'var(--red)' : 'var(--tea)', i: x.blad ? L['triangle-alert'] : L['check'], cu: x.p ? 'pointer' : 'default', go: () => x.p && this.pokaz(x.p, true) })), dz0: !dz.length,
      pyt: !!o && !e, pt: o ? $t`W tym folderze pasuje już ${plikow(s.ato.n)}. Zrobić też to, co w nim leży?` : '', pk: !!o && o.kosz, tak: () => this.atObecne(), nie: () => this.setState({ ato: null }),
      au: s.atr.some((r) => r.wl) && !s.aut, auGo: () => this.setAut(true),
    };
    if (e) {
      const k = CO.indexOf(e.co), kon = k === 0, g = FORMATY.findIndex((l, i) => l.includes(e.fmt) && (e.fmt !== 'WebP' || i === 2)), pod = kon ? e.fmt.toUpperCase() : tx('Zmniejszone'), ce = !e.cel ? 0 : e.cel === '.' ? 1 : 2;
      Object.assign(AT, {
        tyt: e.id ? $t('Zmień automatyzację') : $t('Nowa automatyzacja'), f: e.f || $t('Wybierz folder'), fc: e.f ? 'var(--gf5)' : 'var(--ga0)', fGo: () => this.atFolder('f'),
        co: [$t('Konwertuj'), $t('Zmniejsz PDF'), $t('Kopiuj'), $t('Układaj')].map((t, i) => ({ ...chip(t, i === k, () => i !== k && zm({ co: CO[i], q: 1, ...(i === 2 && e.cel.length < 2 ? { cel: '' } : {}) })), i: IKONY[i] })),
        opis: [[$t('Dotyczy filmów w innych formatach.'), $t('Dotyczy filmów i nagrań. Z filmu zostanie sam dźwięk.'), $t('Dotyczy zdjęć i grafiki w innych formatach.')][g], $t('Zmniejsza obrazy w PDF. Gdy nic to nie da, nowy plik nie powstanie.'), $t('Kopiuje każdy nowy plik.'), $t('Przenosi filmy, muzykę, obrazy, dokumenty, archiwa i programy do osobnych podfolderów. Reszta zostaje na miejscu.')][k],
        kon, fm: [$t('Wideo'), $t('Dźwięk'), $t('Grafika')].map((t, i) => ({ t, l: FORMATY[i].map((x) => chip(x, i === g && x === e.fmt, () => zm({ fmt: x }))) })),
        jak: k === 1 || (kon && !BEZ.includes(e.fmt)), q: (k === 1 ? [$t('Najlepsza jakość'), $t('Zalecany'), $t('Najmniejszy')] : [$t('Mały plik'), $t('Zalecana'), $t('Najwyższa')]).map((t, i) => chip(t, i === e.q, () => zm({ q: i }))),
        gdz: k < 2, ce: [$t`Podfolder ${pod}`, $t('Ten sam folder'), $t('Inny folder')].map((t, i) => chip(t, i === ce, () => (i === 2 ? this.atFolder('cel') : zm({ cel: i ? '.' : '' })))), cp: k === 2 || (k < 2 && ce === 2), c: ce === 2 ? e.cel : $t('Wybierz folder'), cc: ce === 2 ? 'var(--gf5)' : 'var(--ga0)', cGo: () => this.atFolder('cel'),
        kj: k < 3, kw: w(e.kosz), kt: e.kosz ? $t('Każdy oryginał trafi do Kosza, gdy nowy plik będzie gotowy') : $t('Oryginały zostają na miejscu'), kGo: () => zm({ kosz: !e.kosz }),
        m: s.atm, zap: () => this.atZapisz(), anu: () => this.setState({ ate: null, atm: '', zv: s.zv + 1 }), us: !!e.id, usu: () => { this.setState({ atr: s.atr.filter((r) => r.id !== e.id), ate: null, atm: '', zv: s.zv + 1 }); this.say($t('Usunięto automatyzację')); },
      });
    }
    return { AT };
  },
};
