// Lista na środku okna: wyszukiwarka pod Ctrl + K, wybór do Szybkiego dostępu i akcje dla upuszczonych plików.
import { Component, h } from 'preact';
import { wolaj, blad } from '../most.js';
import { ikona } from './ikony.js';
import { adres, dzialanie, przelicz, miejsca, wszystkie } from './szukaj.js';
import { plikow, rozmiar } from './liczby.js';
import { rodzaj } from './konwersja.js';
import { ROZ as CZYTANE } from './dokumenty.js';
import { $t, ulamek } from './jezyk.js';

const konc = (f) => f.n.split('.').pop().toLowerCase();
const OBRAZ = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];

export const paleta = {
  palDef() { return { pal: null, ulu: ['zrzut', 'too.0', 'too.1', 'org.3.0', 'doc.1', 'ekr.9'] }; },
  palOtworz(pal) { this.setState({ pal: { ...pal, k: (this.palN = (this.palN || 0) + 1) }, um: false, nco: false, kqo: false }); },
  palZamknij() { this.setState({ pal: null }); },
  // Otwiera narzędzie z listy. Kilka z nich robi od razu to, po co się je wybiera.
  idzTam(m) {
    const f = (n, d) => wolaj(n, d).catch((e) => this.sayZle(blad(e)));
    if (m.ekran === 'linijka') return f('linijka', { krycie: 0.88, obszar: false });
    if (m.ekran === 'tekst') return this.ocZaznacz();
    if (m.ekran === 'zrzut') return f('zrzut_ekranu', { po: 0, zwin: true });
    if (m.ekran === 'zglos') return this.zgOtworz();
    if (m.ekran === 'kolor') return f('pobierz_kolor', { zwin: true });
    this.idzDo(m.ekran, m.stan);
  },
  uluPrzelacz(id) { this.setState((s) => ({ ulu: s.ulu.includes(id) ? s.ulu.filter((x) => x !== id) : [...s.ulu, id] })); },
  uluLista() { const W = wszystkie(this.state.ukm); return this.state.ulu.map((id) => W.find((m) => m.id === id)).filter(Boolean); },

  // Co można zrobić z upuszczonymi plikami. Pierwsza pozycja jest najbardziej prawdopodobna.
  akcje(l) {
    const a = [], jeden = l.length === 1, kazdy = (f) => l.every(f), A = (ekran, k, ik, c, t, o, go) => a.push({ ekran, k, ik, c, t, o, a: $t('Wybierz'), go });
    const pdf = kazdy((x) => konc(x) === 'pdf'), pdfDo = (pdt) => () => {
      this.idzDo('doc', { dtb: 1 });
      // Trwającej pracy nie zmieniamy.
      if (!this.state.pdw) this.setState({ pdt, pdx: null, pdb: '' }, () => this.pdDodaj(l));
    };
    if (jeden && konc(l[0]) === 'heciek') A('edi', 'pro', 'edy', 'cor', $t('Otwórz projekt'), $t('Edycja'), () => { this.idzDo('edi'); if (!this.state.epb) this.epOtworz(l[0].p); });
    if (jeden && konc(l[0]) === 'json') A('set', 'kop', 'pob', 'ga0', $t('Wczytaj kopię danych'), $t('Najpierw zobaczysz, co w niej jest'), () => { this.idzDo('set', { se: 8 }); this.prWczytaj(l[0].p); });
    if (pdf && !jeden) A('doc', 'pol', 'dok', 'org', $t('Połącz w jeden plik'), $t('Kolejność ustawisz przed zapisem'), pdfDo(0));
    if (jeden && CZYTANE.includes(konc(l[0]))) A('doc', 'czy', 'dok', 'org', $t('Czytaj'), $t('Dokumenty'), () => { this.idzDo('doc', { dtb: 0 }); this.docPlik(l[0]); });
    if (pdf && jeden) { A('doc', 'dzi', 'dzi', 'org', $t('Podziel albo wybierz strony'), 'PDF', pdfDo(1)); A('doc', 'zmn', 'zmn', 'org', $t('Zmniejsz'), 'PDF', pdfDo(2)); }
    const m = l.filter((x) => rodzaj(x.n) >= 0), film = l.filter((x) => [0, 1].includes(rodzaj(x.n)));
    if (m.length) A('con', 'kon', 'kon', 'tea', $t('Konwertuj'), $t('Zmiana formatu plików'), () => { this.idzDo('con'); this.put(m); });
    if (film.length) A('edi', 'edy', 'edy', 'cor', $t('Edytuj'), $t('Przycinanie i łączenie'), () => { this.idzDo('edi'); this.edDodaj(film); });
    if (jeden && OBRAZ.includes(konc(l[0]))) {
      A('ekr', 'ocr', 'txt', 'ekr', $t('Odczytaj tekst'), $t('Tekst z ekranu'), () => { this.doNarz(8); this.ocPlik(l[0]); });
      A('too', 'qr', 'qr', 'lim', $t('Odczytaj kod QR'), $t('Kody QR'), () => { this.doNarz(5); this.qRead({ plik: l[0].p }); });
    }
    // Plik, z którym radzą sobie tylko schowane moduły, i tak da się otworzyć.
    const w = a.filter((x) => this.widac(x.ekran));
    return w.length ? w : a;
  },
};

export class Paleta extends Component {
  constructor(p) {
    super(p);
    this.state = { q: '', nr: 0 };
    this.przed = document.activeElement;
  }
  componentDidMount() { (this.pole || this.okno).focus({ preventScroll: true }); }
  // Klawiatura wraca tam, gdzie była, chyba że ktoś przeszedł na inny ekran.
  componentWillUnmount() { if (this.przed && this.przed.isConnected && this.przed !== document.body) this.przed.focus({ preventScroll: true }); }

  // Grupy wierszy: [nagłówek, wiersze].
  grupy() {
    const A = this.props.app, s = A.state, { typ, pliki } = s.pal, t = this.state.q.trim(), wybor = typ === 'ulubione';
    if (typ === 'pliki') return [['', A.akcje(pliki)]];
    const M = (l) => l.map((m) => { const jest = s.ulu.includes(m.id); return { k: m.id, ik: m.ik, c: m.c, t: m.t, o: m.o, m, jest, a: wybor ? (jest ? $t('Odepnij') : $t('Przypnij')) : $t('Otwórz'), zostan: wybor, go: () => (wybor ? A.uluPrzelacz(m.id) : A.idzTam(m)) }; });
    if (!t) { const U = A.uluLista(), id = new Set(s.ulu); return [[$t('Szybki dostęp'), M(U)], [$t('Wszystko'), M(wszystkie(s.ukm).filter((m) => !id.has(m.id)))]].filter((x) => x[1].length); }
    const g = [];
    if (!wybor) {
      const u = adres(t);
      if (u && A.widac('dl')) return [['', [{ k: 'url', ik: 'pob', c: 'blu', t: $t('Pobierz z tego adresu'), o: u, a: $t('Otwórz'), go: () => { A.nav('dl'); A.plLink(u); } }]]];
      const d = dzialanie(t), v = d ? A.zTry(d) : null, w = v === null ? przelicz(t, A) : { t: ulamek(A.zFmt(v)), o: t.replace(/=$/, '').trim() + ' =', k: ulamek(A.zFmt(v, false)) };
      if (w) g.push(['', [{ k: 'wyn', ik: v === null ? 'zam' : 'kal', c: 'lim', t: w.t, o: w.o, wyn: true, a: $t('Kopiuj'), go: () => A.skopiuj(w.k, $t`Skopiowano ${w.k}`) }]]);
    }
    g.push([g.length ? $t('Narzędzia') : '', M(miejsca(t, s.ukm))]);
    return g.filter((x) => x[1].length);
  }
  wez(x) { if (!x) return; if (!x.zostan) this.props.app.palZamknij(); x.go(); }
  klawisz(e) {
    const L = this.wiersze, s = this.state, stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (e.key === 'Escape') { stop(); return this.props.app.palZamknij(); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { stop(); if (L.length) this.setState({ nr: (s.nr + (e.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length }, () => { const w = this.okno.querySelector('.okw.na'); if (w) w.scrollIntoView({ block: 'nearest' }); }); return; }
    if (e.key === 'Enter') { stop(); if (!e.repeat) this.wez(L[s.nr]); return; }
    if (e.key === 'Tab') return stop();
    if (e.ctrlKey && e.key.toLowerCase() === 'p' && L[s.nr] && L[s.nr].m) { stop(); this.props.app.uluPrzelacz(L[s.nr].m.id); }
  }
  render() {
    const A = this.props.app, { typ, pliki } = A.state.pal, s = this.state, G = this.grupy(), pl = typ === 'pliki', K = (k, t) => h('span', null, h('kbd', null, k), t);
    this.wiersze = G.flatMap((g) => g[1]);
    const nr = Math.min(s.nr, Math.max(0, this.wiersze.length - 1));
    let i = 0;
    const wiersz = (x, n) => h('div', { key: x.k, id: 'pal' + n, role: 'option', 'aria-selected': String(n === nr), class: 'okw' + (n === nr ? ' na' : ''), onPointerMove: () => n !== s.nr && this.setState({ nr: n }), onClick: () => this.wez(x) },
      h('span', { class: 'oki', style: { '--ik': 'var(--' + x.c + ')' } }, ikona(x.ik)),
      h('span', { class: 'okt' + (x.wyn ? ' wyn' : '') }, h('b', null, x.t), h('span', null, x.o)),
      h('span', { class: 'okc' }, x.a),
      x.m ? h('button', { type: 'button', tabIndex: -1, class: 'okb' + (x.jest ? ' jest' : ''), title: x.jest ? $t('Odepnij od Szybkiego dostępu') : $t('Przypnij do Szybkiego dostępu'), 'aria-label': x.jest ? $t('Odepnij od Szybkiego dostępu') : $t('Przypnij do Szybkiego dostępu'), 'aria-pressed': String(x.jest), onClick: (e) => { e.stopPropagation(); A.uluPrzelacz(x.m.id); if (this.pole) this.pole.focus(); } }, ikona('pin', 17)) : null);
    return h('div', { class: 'pal', onPointerDown: (e) => e.target === e.currentTarget && A.palZamknij(), onKeyDown: (e) => this.klawisz(e) },
      h('div', { class: 'okk', role: 'dialog', 'aria-modal': 'true', tabIndex: -1, 'aria-label': pl ? $t('Co zrobić z plikiem') : typ === 'ulubione' ? $t('Szybki dostęp') : $t('Szukaj'), ref: (e) => { this.okno = e; } },
        h('div', { class: 'okp' }, h('span', { style: { color: 'var(--ga0)', display: 'grid' } }, ikona(pl ? 'dok' : typ === 'ulubione' ? 'pin' : 'szu', 21)),
          pl ? h('span', { class: 'okt' }, h('b', { style: { fontSize: '17px', fontWeight: 600 } }, pliki.length === 1 ? pliki[0].n : plikow(pliki.length)), h('span', null, rozmiar(pliki.reduce((q, x) => q + (x.b || 0), 0) / 1e6)))
            : h('input', { ref: (e) => { this.pole = e; }, value: s.q, spellcheck: false, autocomplete: 'off', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palL', 'aria-activedescendant': 'pal' + nr, 'aria-label': $t('Szukaj'), placeholder: typ === 'ulubione' ? $t('Wybierz narzędzia do Szybkiego dostępu') : $t('Znajdź narzędzie, policz albo wklej link'), onInput: (e) => this.setState({ q: e.target.value, nr: 0 }, () => { this.okno.querySelector('.okl').scrollTop = 0; }) })),
        h('div', { class: 'okl', id: 'palL', role: 'listbox' }, G.map(([n, l]) => h('div', { key: n || '-' }, n ? h('div', { class: 'okg' }, n) : null, l.map((x) => wiersz(x, i++)))), !this.wiersze.length ? h('div', { class: 'okq' }, $t('Nic nie pasuje. Możesz wkleić link, wpisać działanie albo nazwę narzędzia.')) : null),
        h('div', { class: 'oks' }, K('Enter', $t('wybierz')), K('↑ ↓', $t('poruszaj się')), pl ? null : K('Ctrl + P', $t('przypnij')), K('Esc', $t('zamknij')))));
  }
}
