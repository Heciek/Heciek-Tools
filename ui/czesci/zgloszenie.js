// Zgłoś błąd: zrzut okna, dane o programie i dziennik błędów w jednym pliku. Przed zapisem widać wszystko, co w nim będzie.
import { Component, h } from 'preact';
import { wolaj, blad, ostatnieKroki } from '../most.js';
import { ikona } from './ikony.js';
import { nazwa } from './liczby.js';
import { $t } from './jezyk.js';

// Szerszy zrzut zmniejszamy, żeby plik dało się wysłać każdą drogą.
const SZER = 1920;

export const zgloszenie = {
  zgDef() { return { zgl: false }; },
  // Najpierw zrzut, a dopiero po nim okno zgłoszenia, bo na obrazie ma być to, co ktoś chce pokazać.
  async zgOtworz() {
    if (this.state.zgl || this.zgR) return;
    this.zgR = true;
    // Wyszukiwarka i menu użytkownika schodzą z ekranu, a przycisk Zgłoś ma zostać na zrzucie razem z komunikatem.
    const czekaj = this.state.um || this.state.pal ? 280 : 40;
    this.setState({ um: false, pal: null });
    await new Promise((r) => setTimeout(r, czekaj));
    this.zgObraz = await wolaj('zgloszenie_zrzut').then((b) => createImageBitmap(new Blob([b], { type: 'image/png' }))).catch(() => null);
    this.zgR = false;
    this.setState({ zgl: true, toastOn: false });
  },
  zgZamknij() {
    if (this.zgObraz) this.zgObraz.close();
    this.zgObraz = null;
    this.setState({ zgl: false });
  },
  // To, czego o programie nie wie Rust. Same nazwy i liczby.
  zgOkno() {
    const s = this.state, w = /Edg\/(\d+)/.exec(navigator.userAgent); // Dalej są same zera, a „143.0.0.0” czyszczenie wzięłoby za adres IP.
    return { kroki: ostatnieKroki(), pary: [['Ekran', s.wel ? 'powitanie ' + s.wst : [s.scr, 'zi' + s.zi, 'ei' + s.ei, 'se' + s.se, 'rtb' + s.rtb, 'oct' + s.oct, 'dtb' + s.dtb].join(' ')], ['Motyw', this.thk()], ['Okno', innerWidth + '×' + innerHeight + ', ' + Math.round(devicePixelRatio * 100) + '%'], ['WebView2', w ? w[1] : '']] };
  },
};

export class Zgloszenie extends Component {
  constructor(p) {
    super(p);
    this.obraz = p.app.zgObraz;
    // zak: zakryte prostokąty, wid: 0 obraz, 1 treść pliku.
    this.state = { opis: p.app.zgOpis || '', zrz: !!this.obraz, dzi: true, wid: this.obraz ? 0 : 1, zak: [], dane: null, robi: false, zle: '', plik: '' };
    this.przed = document.activeElement;
  }
  componentDidMount() {
    this.pole.focus({ preventScroll: true });
    this.rysuj();
    wolaj('zgloszenie_dane', { okno: this.props.app.zgOkno() }).then((dane) => this.setState({ dane })).catch((e) => this.setState({ zle: blad(e), dane: { dane: '', dziennik: '' } }));
  }
  componentDidUpdate(_, s) {
    if (s.zak !== this.state.zak || s.wid !== this.state.wid || s.zrz !== this.state.zrz) this.rysuj();
    if (!s.plik && this.state.plik) this.okno.querySelector('.zgp').focus();
  }
  componentWillUnmount() { if (this.przed && this.przed.isConnected && this.przed !== document.body) this.przed.focus({ preventScroll: true }); }

  // Prostokąty zamalowują obraz na stałe, więc w pliku nie ma tego, co było pod nimi.
  maluj(c, zak) {
    const o = this.obraz, k = Math.min(1, SZER / o.width), d = c.getContext('2d');
    c.width = Math.round(o.width * k); c.height = Math.round(o.height * k);
    d.imageSmoothingQuality = 'high';
    d.drawImage(o, 0, 0, c.width, c.height);
    d.fillStyle = '#101114';
    for (const r of zak) d.fillRect(Math.floor(r.x * c.width), Math.floor(r.y * c.height), Math.ceil(r.w * c.width), Math.ceil(r.h * c.height));
  }
  rysuj(nowy) { if (this.obraz && this.plotno) this.maluj(this.plotno, nowy ? [...this.state.zak, nowy] : this.state.zak); }
  ciagnij(e) {
    if (e.button) return;
    const c = e.currentTarget, R = c.getBoundingClientRect(), g = (v) => Math.max(0, Math.min(1, v)), m = (q) => [g((q.clientX - R.left) / R.width), g((q.clientY - R.top) / R.height)], [x0, y0] = m(e);
    c.setPointerCapture(e.pointerId);
    let r = null;
    c.onpointermove = (q) => { const [x, y] = m(q); r = { x: Math.min(x, x0), y: Math.min(y, y0), w: Math.abs(x - x0), h: Math.abs(y - y0) }; this.rysuj(r); };
    c.onpointerup = c.onpointercancel = () => {
      c.onpointermove = c.onpointerup = c.onpointercancel = null;
      if (r && r.w * R.width > 4 && r.h * R.height > 4) this.setState((s) => ({ zak: [...s.zak, r] })); else this.rysuj();
    };
  }

  tekst() { const { dane: d, dzi } = this.state; return d ? [d.dane, dzi && d.dziennik].filter(Boolean).join('\n\n') : ''; }
  async zapisz() {
    const s = this.state;
    if (s.robi || !s.dane) return;
    this.setState({ robi: true, zle: '' });
    try {
      let obraz = null;
      if (s.zrz && this.obraz) { const c = document.createElement('canvas'); this.maluj(c, s.zak); obraz = c.toDataURL('image/webp', .92); }
      const plik = await wolaj('zgloszenie_zapisz', { opis: s.opis, tekst: this.tekst(), obraz });
      this.props.app.zgOpis = '';
      this.setState({ plik, robi: false });
    } catch (e) { this.setState({ robi: false, zle: blad(e) }); }
  }
  zamknij() { this.props.app.zgZamknij(); }
  klawisz(e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); return this.zamknij(); }
    if (e.key === 'Enter' && e.ctrlKey && !this.state.plik) return this.zapisz();
    if (e.key !== 'Tab') return;
    const l = [...this.okno.querySelectorAll('button:not(:disabled),textarea,pre')], a = l.indexOf(document.activeElement);
    if (e.shiftKey ? a <= 0 : a === l.length - 1) { e.preventDefault(); l.at(e.shiftKey ? -1 : 0).focus(); }
  }

  przelacznik(n, o, on, go, wyl) {
    return h('button', { type: 'button', role: 'switch', class: 'zgt', 'aria-checked': String(on), disabled: wyl, onClick: go }, h('span', { class: 'okt' }, h('b', null, n), h('span', null, o)), h('i', { 'aria-hidden': 'true' }));
  }
  gotowe() {
    const { plik } = this.state, A = this.props.app;
    return [h('div', { class: 'zgk', key: 'g', role: 'status' }, h('span', { class: 'zgo' }, ikona('ok', 30)), h('h3', null, $t('Zapisano zgłoszenie błędu')), h('p', { class: 'zgn' }, nazwa(plik)), h('p', null, $t`Plik czeka w folderze ${nazwa(plik.replace(/[\\/][^\\/]*$/, ''))}. Wyślij go osobie, od której masz program.`)),
      h('div', { class: 'zgd', key: 'd' }, h('span', null), h('button', { type: 'button', class: 'zgb', onClick: () => this.zamknij() }, $t('Zamknij')), h('button', { type: 'button', class: 'zgb zgp', onClick: () => A.pokaz(plik, true) }, $t('Pokaż w folderze')))];
  }
  render() {
    const s = this.state, A = this.props.app, ob = !!this.obraz, zakl = (n, t) => h('button', { type: 'button', 'aria-pressed': String(s.wid === n), onClick: () => this.setState({ wid: n }) }, t);
    return h('div', { class: 'pal zgl', onKeyDown: (e) => this.klawisz(e) }, h('div', { class: 'okk', role: 'dialog', 'aria-modal': 'true', 'aria-label': $t('Zgłoś błąd'), ref: (e) => { this.okno = e; } },
      h('div', { class: 'okp' }, h('span', { style: { color: 'var(--org)', display: 'grid' } }, ikona('ble', 22)), h('h2', null, $t('Zgłoś błąd')), h('button', { type: 'button', class: 'okb jest', 'aria-label': $t('Zamknij'), title: $t('Zamknij'), onClick: () => this.zamknij() }, h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'aria-hidden': 'true' }, h('path', { d: 'M18 6L6 18M6 6l12 12' })))),
      s.plik ? this.gotowe() : [
        h('div', { class: 'zgs', key: 's' },
          h('div', { class: 'zgl1' },
            h('div', { class: 'zgw' }, h('div', { class: 'okz' }, ob ? zakl(0, $t('Zrzut okna')) : null, zakl(1, $t('Treść pliku'))), s.wid === 0 && s.zak.length ? h('button', { type: 'button', class: 'zgc', onClick: () => this.setState((q) => ({ zak: q.zak.slice(0, -1) })) }, $t('Cofnij zakrycie')) : null),
            s.wid === 0 ? h('div', { class: 'zgi' + (s.zrz ? '' : ' nie') }, h('canvas', { ref: (e) => { this.plotno = e; }, role: 'img', 'aria-label': $t('Zrzut okna'), onPointerDown: (e) => s.zrz && this.ciagnij(e) }))
              : h('pre', { class: 'zgx', tabIndex: 0, 'aria-label': $t('Treść pliku') }, s.dane ? this.tekst() : $t('Zbieram dane')),
            h('p', null, s.wid === 0 ? $t('Przeciągnij po obrazie, żeby zakryć to, czego nie chcesz pokazać.') : $t('Nazwy plików, adresy stron i nazwa użytkownika są już usunięte.'))),
          h('div', { class: 'zgr' },
            h('label', null, h('span', null, $t('Co się stało?')), h('textarea', { ref: (e) => { this.pole = e; }, value: s.opis, maxLength: 4000, placeholder: $t('Co było robione i co poszło nie tak'), onInput: (e) => { A.zgOpis = e.target.value; this.setState({ opis: A.zgOpis }); } })),
            this.przelacznik($t('Dołącz zrzut okna'), ob ? $t('Tylko Heciek Tools, bez innych programów') : $t('Nie udało się go zrobić'), s.zrz, () => this.setState({ zrz: !s.zrz }), !ob),
            this.przelacznik($t('Dołącz dziennik błędów'), $t('Co i kiedy się nie udało'), s.dzi, () => this.setState({ dzi: !s.dzi })))),
        h('div', { class: 'zgd', key: 'd' }, h('span', { role: 'status', class: s.zle ? 'zle' : '' }, s.zle || $t('Program niczego nie wysyła. Zapisze plik w Pobranych.')),
          h('button', { type: 'button', class: 'zgb zgp', disabled: !s.dane || s.robi, onClick: () => this.zapisz() }, s.dane ? $t('Zapisz zgłoszenie') : $t('Zbieram dane')))]));
  }
}
