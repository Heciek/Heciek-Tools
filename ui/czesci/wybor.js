// Lista rozwijana, ta sama na każdym ekranie. Systemowa nie słucha motywów i ma inny ruch niż reszta aplikacji.
import { Component, h } from 'preact';
import { L } from './lucide.js';
import { zwykly } from './szukaj.js';

const WIERSZ = 38, NAJWYZEJ = 312;
let nr = 0;

export class Wybor extends Component {
  constructor(p) {
    super(p);
    this.id = 'wyb' + ++nr;
    this.state = { jest: false, na: 0, m: null };
    this.poza = (e) => { if (!this.g.contains(e.target) && !this.l.contains(e.target)) this.zamknij(); };
    this.ruch = (e) => { if (!this.l || !this.l.contains(e.target)) this.zamknij(); };
  }
  componentWillUnmount() { this.sluchaj(false); }
  sluchaj(tak) {
    const f = tak ? 'addEventListener' : 'removeEventListener';
    window[f]('pointerdown', this.poza, true);
    window[f]('scroll', this.ruch, true);
    window[f]('resize', this.ruch);
    window[f]('blur', this.ruch);
  }
  otworz() {
    const p = this.props.lista || [], r = this.g.getBoundingClientRect(), w = Math.min(NAJWYZEJ, p.length * WIERSZ + 12), dol = innerHeight - r.bottom - 12, gora = dol < w && r.top > dol;
    const m = { left: Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 120) - 8)) + 'px', minWidth: Math.round(r.width) + 'px', maxHeight: Math.min(NAJWYZEJ, gora ? r.top - 12 : dol) + 'px', transformOrigin: gora ? '50% 100%' : '50% 0', ...(gora ? { bottom: innerHeight - r.top + 6 + 'px' } : { top: r.bottom + 6 + 'px' }) };
    this.setState({ jest: true, na: Math.max(0, p.findIndex((x) => x.v === this.props.value)), m }, () => {
      // Warstwa nad całą stroną, bo panele przycinają to, co z nich wystaje.
      if (this.l && !this.l.matches(':popover-open')) this.l.showPopover();
      this.pokaz('center');
    });
    this.sluchaj(true);
  }
  zamknij() { this.sluchaj(false); if (this.state.jest) this.setState({ jest: false }); }
  pokaz(block = 'nearest') { const e = this.l && this.l.children[this.state.na]; if (e) e.scrollIntoView({ block }); }
  wez(x) { this.zamknij(); this.g.focus({ preventScroll: true }); if (x && x.v !== this.props.value) this.props.onPick(x.v); }
  klawisz(e) {
    const p = this.props.lista || [], s = this.state, na = (n) => { e.preventDefault(); this.setState({ na: Math.max(0, Math.min(p.length - 1, n)) }, () => this.pokaz()); };
    if (!s.jest) { if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); this.otworz(); } return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.zamknij(); }
    else if (e.key === 'Tab') this.zamknij();
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.wez(p[s.na]); }
    else if (e.key === 'ArrowDown') na(s.na + 1);
    else if (e.key === 'ArrowUp') na(s.na - 1);
    else if (e.key === 'Home') na(0);
    else if (e.key === 'End') na(p.length - 1);
    else if (e.key.length === 1 && !e.ctrlKey && !e.altKey) {
      const t = performance.now();
      this.co = (t - (this.kiedy || 0) < 700 ? this.co : '') + e.key;
      this.kiedy = t;
      const i = p.findIndex((x) => zwykly(x.t).startsWith(zwykly(this.co)));
      if (i >= 0) na(i);
    }
  }
  render() {
    const { lista, value, style, 'aria-label': opis } = this.props, s = this.state, p = lista || [], w = p.find((x) => x.v === value);
    return h('div', { class: 'wyb0', style },
      h('button', { type: 'button', class: 'wyb1 b', ref: (e) => { this.g = e; }, role: 'combobox', 'aria-label': opis, 'aria-haspopup': 'listbox', 'aria-expanded': String(s.jest), 'aria-controls': this.id, 'aria-activedescendant': s.jest ? this.id + '-' + s.na : undefined, onClick: () => (s.jest ? this.zamknij() : this.otworz()), onKeyDown: (e) => this.klawisz(e) },
        h('span', null, w ? w.t : ''),
        h('svg', { class: 'm', width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', style: { transform: s.jest ? 'rotate(180deg)' : 'none' } }, h('path', { d: L['chevron-down'] }))),
      s.jest ? h('div', { id: this.id, popover: 'manual', role: 'listbox', 'aria-label': opis, class: 'wyb2 wys hsc', style: s.m, ref: (e) => { this.l = e; } },
        p.map((x, i) => h('div', { key: x.v, id: this.id + '-' + i, role: 'option', 'aria-selected': String(x.v === value), class: 'wyb3' + (i === s.na ? ' na' : ''), onPointerMove: () => i !== s.na && this.setState({ na: i }), onPointerDown: (e) => e.preventDefault(), onClick: () => this.wez(x) },
          h('span', null, x.t),
          h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'var(--blu)', 'stroke-width': 2.25, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', style: { opacity: x.v === value ? 1 : 0 } }, h('path', { d: L['check'] }))))) : null);
  }
}
