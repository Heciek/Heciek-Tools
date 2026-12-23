// Szybkie okienko: jedno pole, w którym pobiera się link, liczy, szuka narzędzia i zagląda do historii schowka.
import { bezRuchu, mimoWindows } from './czesci/ruch.js';
import { Component, h, render } from 'preact';
import { wolaj, sluchaj, blad, adresPliku } from './most.js';
import { kiedy, ile } from './czesci/liczby.js';
import { klasa, motyw } from './czesci/uklad.js';
import { akcenty } from './czesci/ustawienia.js';
import { narzedzia } from './czesci/narzedzia.js';
import { pobieranie } from './czesci/pobieranie.js';
import { adres, dzialanie, przelicz, miejsca, popularne } from './czesci/szukaj.js';
import { ikona } from './czesci/ikony.js';
import { widac } from './czesci/moduly.js';
import { $t, jezykStart, ustawJezyk, tx, ulamek } from './czesci/jezyk.js';

// Tyle nieużywane okienko czeka w pamięci. W tym czasie otwiera się natychmiast.
const ZWOLNIJ_PO = 10 * 60000;
const krotko = (u) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

class Okienko extends Component {
  constructor(p) {
    super(p);
    this.pobrane = p.start.pobrane;
    this.jasno = matchMedia('(prefers-color-scheme: light)');
    this.state = { q: '', nr: 0, karta: '', lista: [], ze: [], robi: null, wej: 0, ...this.zDanych(p.start) };
  }
  zDanych({ ust, kur, ocj }) { return { ocj: ocj || '', ust: ust || {}, cia: '', sub: false, thu: false, ql: 1, folder: '', ...ust, kur: kur || (this.state && this.state.kur) || null }; }

  componentDidMount() {
    sluchaj('okienko-pokaz', (karta) => this.pokazane(karta));
    sluchaj('okienko-ukryte', () => this.ukryte());
    sluchaj('schowek', () => this.wczytaj());
    sluchaj('skladniki-koniec', (z) => this.poPobraniuSkladnikow(z));
    sluchaj('jezyk', (k) => ustawJezyk(k).then(() => this.forceUpdate()));
    addEventListener('keydown', (e) => this.klawisz(e));
    // Sam Alt, puszczony po skrócie, przenosiłby klawiaturę do menu okna.
    for (const e of ['keydown', 'keyup']) addEventListener(e, (x) => x.key === 'Alt' && x.preventDefault());
    addEventListener('contextmenu', (e) => e.preventDefault());
    requestAnimationFrame(() => requestAnimationFrame(() => this.gotowe()));
    setTimeout(() => this.gotowe(), 300);
  }
  gotowe() { if (!this.gt) { this.gt = true; wolaj('okienko_gotowe'); } }

  /* ---------- pokazywanie ---------- */
  async pokazane(karta) {
    clearTimeout(this.zw);
    this.jest = true;
    this.setState((s) => ({ karta, nr: 0, wej: s.wej + 1 }), () => { this.pole.focus(); this.pole.select(); });
    this.setState(this.zDanych(await wolaj('okienko_dane')));
    this.uS = null;
    this.kursy();
    this.wczytaj();
  }
  ukryte() {
    this.jest = false;
    clearTimeout(this.zn);
    this.setState((s) => ({ q: '', nr: 0, karta: '', lista: [], ze: [], robi: s.robi && s.robi.st === 'trwa' ? s.robi : null }));
    clearTimeout(this.zw);
    this.zw = setTimeout(() => this.zwolnij(), ZWOLNIJ_PO);
  }
  // Okienko znika z pamięci dopiero, gdy nic w nim nie trwa.
  zwolnij() {
    const r = this.state.robi;
    if (this.plCzeka || (r && r.st === 'trwa')) this.zw = setTimeout(() => this.zwolnij(), 60000);
    else if (!this.jest) wolaj('okienko_zwolnij');
  }
  ukryj(po = 0) { clearTimeout(this.zn); if (!po) return wolaj('okienko_ukryj'); this.zn = setTimeout(() => this.jest && wolaj('okienko_ukryj'), po); }

  /* ---------- schowek ---------- */
  // Po przypięciu wpis zmienia miejsce, a zaznaczenie idzie za nim.
  wczytaj(za) {
    const { q, karta } = this.state, n = (this.wn = (this.wn || 0) + 1);
    // Na zwykłej karcie w schowku szukamy dopiero od dwóch liter.
    if (!karta && q.trim().length === 1) return this.setState({ ze: [] });
    wolaj('schowek_lista', { szukaj: q }).then((l) => { if (n === this.wn) this.setState(karta ? { lista: l } : { ze: l.sort((a, b) => b.kiedy - a.kiedy) }, () => { const i = za ? this.wiersze.findIndex((x) => x.w && x.w.id === za) : -1; if (i >= 0) this.wskaz(i, true); }); });
  }
  wez(w, wklej) { wolaj('schowek_wez', { id: w.id, wklej }).then(() => wklej || this.zrobione($t('Skopiowano'))).catch((e) => this.setState({ robi: { st: 'blad', t: blad(e) } })); }
  zmien(w, co) { wolaj('schowek_zmien', { id: w.id, co }).then(() => this.wczytaj(co === 'przypnij' ? w.id : 0)); }

  /* ---------- pobieranie ---------- */
  // Wspólny kod z ekranu Pobieranie prosi o te trzy rzeczy.
  say(t) { this.mowi = t; }
  stSerwis(n) { if (n) wolaj('okienko_polec', { polecenie: { typ: 'serwis', n }, pokaz: false }); }
  // Filmy z playlisty wybiera się w głównym oknie.
  plLista(url) { this.mowi = $t('Otwieram listę filmów'); wolaj('okienko_polec', { polecenie: { typ: 'adres', url }, pokaz: true }); }
  async pobierz(url, df) {
    this.mowi = '';
    this.setState({ robi: { st: 'trwa', t: $t('Sprawdzam link'), df } });
    try {
      await this.plSzybko(url, df);
      if (this.plCzeka) return this.setState({ robi: { st: 'trwa', t: this.mowi, df } });
      this.zrobione(this.mowi || $t('Dodano do pobierania'), 1300);
    } catch (e) { this.niepowodzenie(blad(e)); }
  }
  poPobraniuSkladnikow(z) {
    const c = this.plCzeka;
    if (!c) return;
    this.plCzeka = null;
    if (z.stan === 'gotowe') this.pobierz(c.url, c.df);
    else this.niepowodzenie(tx(z.info));
  }
  niepowodzenie(t) {
    this.setState({ robi: this.jest ? { st: 'blad', t } : null });
    if (!this.jest) wolaj('powiadom', { tytul: $t('Nie udało się pobrać'), tresc: t });
  }
  zrobione(t, po = 650) { this.setState({ robi: this.jest ? { st: 'ok', t } : null }); if (this.jest) this.ukryj(po); }

  /* ---------- lista ---------- */
  idz(m) {
    if (m.ekran === 'linijka') { wolaj('linijka', { krycie: 0.88, obszar: false }).catch(() => {}); return this.ukryj(); }
    // Okienko musi zniknąć, zanim ekran się przyciemni.
    if (m.ekran === 'tekst') return wolaj('okienko_ukryj').then(() => wolaj('zaznacz_tekst', { jezyk: this.state.ocj || '', zwin: false })).catch(() => {});
    if (m.ekran === 'zrzut' || m.ekran === 'kolor') return wolaj('okienko_ukryj').then(() => setTimeout(() => wolaj(m.ekran === 'zrzut' ? 'zrzut_ekranu' : 'pobierz_kolor', { po: 0, zwin: false }).catch(() => {}), 150));
    if (m.ekran === 'zglos') return wolaj('okienko_polec', { polecenie: { typ: 'zglos' }, pokaz: true });
    wolaj('okienko_polec', { polecenie: { typ: 'ekran', ekran: m.ekran, stan: m.stan || {} }, pokaz: true });
  }
  zSchowka(w) {
    const ob = w.obraz, op = [kiedy(w.kiedy), ob ? ob[0] + ' × ' + ob[1] : w.znakow > 80 ? w.znakow + ' ' + ile(w.znakow, 'znak', 'znaki', 'znaków') : ''].filter(Boolean).join(', ');
    return { k: 's' + w.id, ik: ob ? 'obr' : adres(w.t) ? 'www' : 'txt', c: 'gd6', t: ob ? null : w.t, mini: ob && w.mini, dwa: true, o: op, a: $t('Wklej'), w, go: () => this.wez(w, true) };
  }
  linki(u) {
    const p = (df, t, ik) => ({ k: df, ik, c: 'blu', t, o: krotko(u), a: $t('Pobierz'), go: () => this.pobierz(u, df) });
    return [...(widac('dl', this.state.ust.ukm) ? [p('MP4', $t('Pobierz wideo'), 'pob'), p('MP3', $t('Pobierz sam dźwięk'), 'nut'), p('JPG', $t('Pobierz grafikę'), 'obr')] : []), ...(/^https:/i.test(u) ? [{ k: 'www', ik: 'www', c: 'ga0', t: $t('Otwórz w przeglądarce'), o: krotko(u), a: $t('Otwórz'), go: () => wolaj('otworz_strone', { url: u }).then(() => this.ukryj()).catch((e) => this.setState({ robi: { st: 'blad', t: blad(e) } })) }] : [])];
  }
  // Grupy wierszy: [nagłówek, wiersze].
  grupy() {
    const { q, karta, lista, ze } = this.state, t = q.trim();
    if (karta) { const p = lista.filter((w) => w.przypiety), r = lista.filter((w) => !w.przypiety); return [[$t('Przypięte'), p], [p.length ? $t('Ostatnio skopiowane') : '', r]].map(([n, l]) => [n, l.map((w) => this.zSchowka(w))]).filter((g) => g[1].length); }
    const g = [], M = (l) => l.map((m) => ({ k: 'm' + m.nr, ik: m.ik, c: m.c, t: m.t, o: m.o, a: $t('Otwórz'), go: () => this.idz(m) }));
    if (!t) {
      // Świeżo skopiowany link prawdopodobnie jest właśnie tym, po co ktoś otworzył okienko.
      const n = ze[0], u = n && n.t && Date.now() - n.kiedy < 5 * 60000 ? adres(n.t) : '';
      if (u) g.push([$t('Skopiowany link'), this.linki(u).slice(0, 2)]);
      g.push([$t('Schowek'), ze.filter((w) => !u || w !== n).slice(0, u ? 2 : 3).map((w) => this.zSchowka(w))], [$t('Narzędzia'), M(popularne(this.state.ust.ukm))]);
      return g.filter((x) => x[1].length);
    }
    const u = adres(t);
    if (u) return [['', this.linki(u)]];
    const d = dzialanie(t), v = d ? this.zTry(d) : null, w = v === null ? przelicz(t, this) : { t: ulamek(this.zFmt(v)), o: t.replace(/=$/, '').trim() + ' =', k: ulamek(this.zFmt(v, false)) };
    if (w) g.push(['', [{ k: 'wyn', ik: v === null ? 'zam' : 'kal', c: 'lim', t: w.t, o: w.o, wyn: true, a: $t('Kopiuj'), go: () => wolaj('schowek', { tekst: w.k }).then(() => this.zrobione($t`Skopiowano ${w.k}`)).catch((e) => this.setState({ robi: { st: 'blad', t: blad(e) } })) }]]);
    g.push([w ? $t('Narzędzia') : '', M(miejsca(t, this.state.ust.ukm))]);
    if (t.length > 1) g.push([$t('Ze schowka'), ze.slice(0, 4).map((x) => this.zSchowka(x))]);
    return g.filter((x) => x[1].length);
  }

  /* ---------- klawiatura ---------- */
  klawisz(e) {
    const s = this.state, L = this.wiersze || [], w = L[s.nr], stop = () => e.preventDefault();
    if (e.key === 'Escape') { stop(); return this.ukryj(); }
    if (e.key === 'Tab') { stop(); return this.karta(s.karta ? '' : 'schowek'); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { stop(); if (L.length) this.wskaz((s.nr + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length, true); return; }
    if (e.key === 'Enter') { stop(); if (w && !e.repeat && !this.zajete()) w.go(); return; }
    if (e.key === 'F5' || (e.ctrlKey && /^[rpfgju]$/i.test(e.key) && !(e.key.toLowerCase() === 'p' && w && w.w))) return stop();
    if (!w || !w.w) return;
    const p = this.pole;
    if (e.ctrlKey && e.key.toLowerCase() === 'c' && p.selectionStart === p.selectionEnd) { stop(); this.wez(w.w, false); }
    else if (e.ctrlKey && e.key.toLowerCase() === 'p') { stop(); this.zmien(w.w, $t('przypnij')); }
    else if (e.key === 'Delete' && p.selectionEnd === p.value.length && p.selectionStart === p.selectionEnd) { stop(); this.zmien(w.w, 'usun'); }
  }
  zajete() { const r = this.state.robi; return !!r && r.st !== 'blad'; }
  wskaz(nr, przewin) { this.setState({ nr }, () => { const e = przewin && document.querySelector('.okw.na'); if (e) e.scrollIntoView({ block: 'nearest' }); }); }
  karta(karta) { this.setState({ karta, nr: 0, robi: null }, () => { this.wczytaj(); this.pole.focus(); }); }

  wiersz(x, i) {
    const s = this.state, na = i === s.nr, w = x.w, guzik = (n, ik, co, k) => h('button', { type: 'button', class: 'okb' + (k ? ' jest' : ''), title: n, 'aria-label': n, tabIndex: -1, onClick: (e) => { e.stopPropagation(); this.zmien(w, co); this.pole.focus(); } }, ikona(ik, 17));
    return h('div', { key: x.k, id: 'w' + i, role: 'option', 'aria-selected': String(na), class: 'okw' + (na ? ' na' : ''), onPointerMove: () => s.nr !== i && this.wskaz(i), onClick: () => this.zajete() || x.go() },
      h('span', { class: 'oki', style: { '--ik': 'var(--' + x.c + ')' } }, ikona(x.ik)),
      h('span', { class: 'okt' + (x.wyn ? ' wyn' : '') }, x.mini ? h('img', { class: 'oko2' + (s.karta ? '' : ' mala'), src: adresPliku(x.mini), alt: $t('Skopiowany obraz') }) : h('b', { class: x.dwa && s.karta ? 'dwa' : '' }, x.t), h('span', null, x.o)),
      h('span', { class: 'okc' }, x.a),
      w && s.karta ? guzik(w.przypiety ? $t('Odepnij (Ctrl + P)') : $t('Przypnij (Ctrl + P)'), 'pin', $t('przypnij'), w.przypiety) : null,
      w && s.karta ? guzik($t('Usuń (Delete)'), 'kos', 'usun') : null);
  }
  stopka() {
    const r = this.state.robi, K = (k, t) => h('span', null, h('kbd', null, k), t);
    if (r) return h('div', { class: 'oks', role: 'status', style: { color: r.st === 'blad' ? 'var(--red)' : r.st === 'ok' ? 'var(--tea)' : 'var(--gd6)', height: 'auto', minHeight: '42px', paddingBlock: '8px', boxSizing: 'border-box', gap: '10px' } }, r.st !== 'blad' && ikona(r.st === 'ok' ? 'ok' : 'kre', 16, r.st === 'trwa' ? 'sp' : ''), h('span', null, r.t));
    return h('div', { class: 'oks' }, this.state.karta ? [K('Enter', $t('wklej')), K('Ctrl + C', $t('kopiuj')), K('Ctrl + P', $t('przypnij')), K('Delete', $t('usuń'))] : [K('Enter', $t('wybierz')), K('↑ ↓', $t('poruszaj się')), K('Tab', $t('historia schowka')), K('Esc', $t('zamknij'))]);
  }

  render() {
    mimoWindows(!!this.state.ust.aniw);
    const s = this.state, th = motyw(s.ust, this.jasno.matches), G = this.grupy(), A = akcenty(th), t = s.q.trim();
    this.wiersze = G.flatMap((g) => g[1]);
    if (s.nr >= this.wiersze.length) s.nr = Math.max(0, this.wiersze.length - 1);
    let i = 0;
    const pusto = s.karta ? (s.ust.sch === false && !t ? $t('Historia schowka jest wyłączona. Włączysz ją w Ustawieniach, w dziale Skróty i schowek.') : t ? $t('Nie ma tego w historii schowka') : $t('Skopiuj coś, a pojawi się tutaj')) : t ? $t('Nic nie pasuje. Możesz wkleić link, wpisać działanie albo nazwę narzędzia.') : '';
    return h('div', { class: 'okn ' + klasa(th) + (s.wej && s.ust.ani !== false && (!bezRuchu.matches || s.ust.aniw) ? ' wej' : ''), style: { '--ac': (A[s.ust.acc || 0] || A[0])[1] }, onPointerDown: (e) => e.target === e.currentTarget && this.ukryj() },
      h('main', { class: 'okk', key: 'k' + s.wej },
        h('div', { class: 'okp' }, h('span', { style: { color: 'var(--ga0)', display: 'grid' } }, ikona(s.karta ? 'sch' : 'szu', 21)),
          h('input', { ref: (e) => { if (e) this.pole = e; }, value: s.q, spellcheck: false, autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'lista', 'aria-activedescendant': 'w' + s.nr, 'aria-label': s.karta ? $t('Szukaj w historii schowka') : $t('Szybkie okienko'), placeholder: s.karta ? $t('Szukaj w schowku') : $t('Wklej link, policz albo znajdź narzędzie'), onInput: (e) => this.setState({ q: e.target.value, nr: 0, robi: this.zajete() ? s.robi : null }, () => this.wczytaj()) }),
          h('div', { class: 'okz' }, [['', $t('Wszystko')], ['schowek', $t('Schowek')]].map(([k, n]) => h('button', { type: 'button', tabIndex: -1, 'aria-pressed': String(s.karta === k), onClick: () => this.karta(k) }, n)))),
        h('div', { class: 'okl', id: 'lista', role: 'listbox' }, G.map(([n, l]) => h('div', { key: n || '-' }, n ? h('div', { class: 'okg' }, n) : null, l.map((x) => this.wiersz(x, i++)))), !this.wiersze.length && pusto ? h('div', { class: 'okq' }, pusto) : null),
        this.stopka()));
  }
}
for (const k of ['zEval', 'zTry', 'zFmt', 'uSet', 'uCon', 'uFmt', 'kursy']) Okienko.prototype[k] = narzedzia[k];
for (const k of ['katalog', 'plJakosc', 'plDodaj', 'plPrzepis', 'plSzybko']) Okienko.prototype[k] = pobieranie[k];

jezykStart().then(() => wolaj('okienko_dane')).then((start) => render(h(Okienko, { start }), document.getElementById('app')));
