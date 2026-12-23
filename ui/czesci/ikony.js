// Ikony list: szybkie okienko, wyszukiwarka i Szybki dostęp na Pulpicie.
import { h } from 'preact';
import { L } from './lucide.js';

export const IK = {
  szu: L['search'], pob: L['download'], nut: L['music'], obr: L['image'], www: L['globe'], kal: L['calculator'], zam: L['arrow-right-left'], zeg: L['timer'], zrz: L['crop'], kro: L['pipette'],
  txt: L['text-initial'], los: L['dices'], qr: L['qr-code'], lin: L['ruler'], kon: L['refresh-cw'], edy: L['scissors'], dok: L['file-text'], wyk: L['chart-line'], net: L['wifi'], pog: L['cloud-sun'],
  cal: L['calendar-days'], ust: L['settings'], dom: L['house'], ble: L['bug'], sch: L['clipboard'], ok: L['check'], kre: L['loader-circle'], pin: L['pin'], kos: L['trash-2'], aut: L['folder-cog'],
  nag: L['video'], kom: L['cpu'], prf: L['user'], plu: L['plus'], dzi: L['split'], zmn: L['shrink'],
};
export const ikona = (n, r = 20, k) => h('svg', { class: k, width: r, height: r, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': r > 24 ? 1.5 : 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('path', { d: IK[n] }));
