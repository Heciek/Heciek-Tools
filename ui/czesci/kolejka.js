// Kolejka zadań: łączy listę z programu z animacjami na ekranie.
import { wolaj, blad } from '../most.js';
import { f1, rozmiar, czas, ile, brak } from './liczby.js';
import { rodzaj } from './konwersja.js';
import { $t, tx, naJezyk } from './jezyk.js';

let ROBI;
naJezyk(() => { ROBI = { dl: $t('Pobrano'), con: $t('Przekonwertowano'), edi: $t('Wyeksportowano') }; });

export const kolejka = {
  // Zadania, które zniknęły z listy, zostają jeszcze na chwilę, żeby wiersz mógł się zwinąć.
  zlozZadania(stare, nowe) {
    const t = Date.now(), byly = new Map(stare.map((j) => [j.id, j])), sa = new Set(nowe.map((j) => j.id));
    const zywe = nowe.filter((z) => z.stan !== 'gotowe'), gotowe = nowe.filter((z) => z.stan === 'gotowe').sort((a, b) => b.id - a.id);
    const l = [...zywe, ...gotowe].map((z) => ({ ...z, at: byly.has(z.id) ? byly.get(z.id).at : t }));
    const koniec = stare.filter((j) => !sa.has(j.id)).map((j) => (j.out ? j : { ...j, out: t }));
    if (koniec.some((j) => j.out === t)) this.later(() => this.setState((s) => ({ jobs: s.jobs.filter((j) => !j.out || Date.now() - j.out < 260) })), 300);
    for (const j of koniec) if (t - j.out < 280) l.splice(Math.min(stare.indexOf(j), l.length), 0, j);
    return l;
  },

  poZadaniu(z) {
    if (z.rodzaj === 'skl') {
      if (z.stan === 'gotowe') { this.say($t('Składniki gotowe')); this.poSkladnikach(); this.edSkladniki(true); this.ngSkladniki(true); }
      else { this.sayZle(blad(z.info)); this.edSkladniki(false); this.ngSkladniki(false); this.setState((s) => (s.an && s.an.st === 'skl' ? { an: { st: 'blad', blad: tx(z.info) } } : {})); }
      return;
    }
    // Automatyzacje mają jedno powiadomienie na całą serię, a wynik każdego pliku widać na ich ekranie.
    if (z.auto) { if (z.stan === 'gotowe') { this.stPlik(z); this.folPlik(z); } return; }
    if (z.stan === 'gotowe') {
      this.ncAdd(z.rodzaj === 'dl' ? 'dl' : z.rodzaj, z.t, z.lz ? $t`Filmy z listy: ${z.lz[0]} z ${z.lz[1]}` : ROBI[z.rodzaj], z.plik, z.kiedy);
      if (this.state.ntf) this.say(ROBI[z.rodzaj] + ': ' + tx(z.t));
      this.stPlik(z);
      this.folPlik(z);
    } else {
      this.ncAdd('zle', z.t, z.info, '', z.kiedy);
      this.sayZle(blad(z.info));
    }
  },

  zadanie(id, co) { wolaj('zadanie', { id, co }); },
  pokaz(sciezka, wFolderze) { wolaj('otworz', { sciezka, wFolderze }).catch((e) => this.sayZle(blad(e))); },

  wiersz(j) {
    const st = j.stan, ok = st === 'gotowe', zle = st === 'blad', trwa = st === 'trwa', p = Math.floor(j.p);
    const L = j.lz, opis = ok ? (L && L[0] < L[1] ? $t`${L[0]} z ${L[1]}, ${rozmiar(j.mb)}` : $t`Gotowe, ${rozmiar(j.mb)}`)
      : zle ? $t('Błąd')
      : st === 'pauza' ? $t`Wstrzymane, ${p}%`
      : !trwa ? tx(j.info) || $t('Czeka w kolejce')
      : j.info && !j.v ? tx(j.info)
      : [L ? $t`${L[0]} z ${L[1]}` : p + '%', j.v && (j.rodzaj === 'dl' || j.rodzaj === 'skl') ? f1(j.v) + ' MB/s' : '', j.zost != null ? czas(j.zost) : ''].filter(Boolean).join(', ');
    // Gotowy film, dźwięk albo grafika może iść od razu dalej.
    const n = ok && j.plik && !L ? j.plik.split(/[\\/]/).pop() : '', r = n ? rodzaj(n) : -1, dalej = (e, f) => () => { this.kqZamknij(); this.idzDo(e); f([{ n, p: j.plik, b: j.mb * 1e6 }]); };
    const w = (r === 0 || r === 1) && this.widac('edi'), x = w || (r >= 0 && this.widac('con'));
    return {
      dal: x, med: w, knw: r >= 0 && this.widac('con'), edy: dalej('edi', (l) => this.edDodaj(l)), kon: dalej('con', (l) => this.put(l)),
      id: j.id, hp: j.out ? 0 : zle ? 62 : x ? 104 : 74, op: zle ? tx(j.info) : opis, oc: zle ? 'var(--red)' : 'var(--ga0)', t: tx(j.t), f: j.f === 'obraz' ? 'obraz' : j.f, b: brak(j.p), c: ok ? 'var(--tea)' : zle ? 'var(--red)' : j.rodzaj === 'dl' || j.rodzaj === 'skl' ? 'var(--blu)' : 'var(--vio)', s: opis, er: zle, ner: !zle && !x, e: tx(j.info),
      al: ok && !j.plik ? $t('Gotowe') : ok ? $t('Pokaż w folderze') : zle ? $t('Spróbuj ponownie') : st === 'pauza' ? $t('Wznów') : $t('Wstrzymaj'),
      i0: this.sw(trwa || st === 'czeka'), i1: this.sw(st === 'pauza'), i2: this.sw(ok && !!j.plik), i3: this.sw(zle), dot: ok ? 0 : 1, dash: ok ? 0 : 24,
      h: j.out ? 0 : 62, o: j.out ? 0 : 1, k: Date.now() - j.at < 450 ? 'r nw' : 'r', cu: ok && j.plik ? 'pointer' : 'default',
      act: () => (ok ? j.plik && this.pokaz(j.plik, !L) : this.zadanie(j.id, zle || st === 'pauza' ? 'wznow' : 'pauza')),
      rm: () => this.zadanie(j.id, 'usun'), rml: ok || zle ? $t('Usuń z listy') : $t('Anuluj'),
      open: () => ok && j.plik && this.pokaz(j.plik, false),
    };
  },

  // Panel nad bieżącym ekranem. Treść znika dopiero po schowaniu, żeby nie zapadł się w połowie ruchu.
  // Kafelek w menu widać tylko w trakcie prac. Zostaje też przy błędzie, dopóki ktoś go nie ponowi albo nie usunie,
  // i pod otwartym panelem, żeby nie zniknął spod myszy. Gotowe pliki są na liście w Pobieraniu i w powiadomieniach.
  kqJest() { const s = this.state; return s.kqw || s.jobs.some((j) => !j.out && j.stan !== 'gotowe'); },
  kqDef() { return { kqo: false, kqw: false }; },
  kqZamknij() { if (!this.state.kqo) return; this.setState({ kqo: false }); clearTimeout(this.kqT); this.kqT = this.later(() => this.setState({ kqw: false }), 260); },
  kqPrzelacz() { if (this.state.kqo) return this.kqZamknij(); clearTimeout(this.kqT); this.setState({ kqo: true, kqw: true, um: false, nco: false }); },

  kolejkaVals() {
    const l = this.state.jobs.filter((j) => !j.out), n = (st) => l.filter((j) => j.stan === st).length, a = n('trwa'), c = n('czeka'), p = n('pauza'), g = n('gotowe'), b = n('blad');
    return {
      jobs: this.state.jobs.map((j) => this.wiersz(j)), jobn: l.length ? 'none' : 'flex',
      sum: [b && $t`${b} z błędem`, a && $t`${a} w toku`, c && $t`${c} w kolejce`, p && p + ' ' + ile(p, 'wstrzymane', 'wstrzymane', 'wstrzymanych'), g && $t`${g} gotowe`].filter(Boolean).slice(0, 3).join(', ') || $t('pusta'),
      jobc: g + b ? 'flex' : 'none', jobcl: () => wolaj('zadanie', { id: 0, co: 'wyczysc' }),
    };
  },
};
