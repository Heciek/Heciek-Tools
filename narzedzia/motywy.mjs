// Liczy kolory motywów z ruchomym tłem i zapisuje je do ui/motywy.css. Uruchom: node narzedzia/motywy.mjs
// Każdy motyw ma pięć kolorów ze swojej grafiki, reszta to ich mieszanki.
import { writeFileSync } from 'node:fs';

const liczby = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (l) => '#' + l.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, p) => { const [x, y] = [liczby(a), liczby(b)]; return hex(x.map((v, i) => v + (y[i] - v) * p)); };
const szkl = (h, a) => `rgba(${liczby(h)},${a})`;
const szary = (v) => '#' + v.toString(16).padStart(2, '0').repeat(3);

// k: klasa, tlo: kolor pod spodem, ac: przyciski, jas: jasny odcień na wykresy i zaznaczenia, bar: czym zabarwione są szarości i płyty.
const CIEMNE = [
  { k: 'sol', tlo: '#070604', ac: '#9c5a06', jas: '#eeb544', bar: '#a8742a', cya: '#d9c08a', sky: '#f0cf86', vio: '#c98f5a', pin: '#e8a78a', org: '#f5835f' },
  { k: 'cob', tlo: '#010825', ac: '#1248d9', jas: '#73a5fb', bar: '#3c5fc0', cya: '#7fd4f5', sky: '#a5c6fd', vio: '#a99bff', pin: '#e6b4d8', org: '#f0c48a' },
  { k: 'ros', tlo: '#070507', ac: '#c01858', jas: '#ee679a', bar: '#a8466c', cya: '#d9b3e0', sky: '#e8bccd', vio: '#c08af0', pin: '#ff9fc0', org: '#f4b27a' },
  { k: 'aur', tlo: '#050807', ac: '#0b7c61', jas: '#62dbb2', bar: '#3f8f78', cya: '#7fd6e0', sky: '#9bd6c1', vio: '#a3b8f0', pin: '#e0a9c4', org: '#e8c26a' },
  { k: 'orc', tlo: '#05020c', ac: '#8529b0', jas: '#c77ae8', bar: '#7a4a98', cya: '#9fb0f5', sky: '#c4b2f0', vio: '#9d86ff', pin: '#f08fd0', org: '#f0b27e' },
  { k: 'vio', tlo: '#050509', ac: '#6a35d0', jas: '#a480ef', bar: '#6a52a8', cya: '#8fb8f5', sky: '#c3b6df', vio: '#d08cf0', pin: '#e9a0d8', org: '#f0bb80' },
  { k: 'emb', tlo: '#060606', ac: '#be370f', jas: '#f08a58', bar: '#94533c', cya: '#e0b49c', sky: '#f0c4ac', vio: '#d98a9a', pin: '#f2a0a0', org: '#ffd27a' },
];
const JASNE = [
  { k: 'jad', tlo: '#f3faf6', ac: '#0f7a66', jas: '#0f7a66', tekst: '#043d37', cya: '#0c7580', sky: '#2b7391', vio: '#5e58c4', pin: '#a8447c', org: '#8f5a00' },
  { k: 'was', tlo: '#fbf6ee', ac: '#b9290f', jas: '#a8290f', tekst: '#2a1a18', cya: '#4f6f78', sky: '#5b6a86', vio: '#7a4a78', pin: '#a8406a', org: '#935600' },
];

const ciemny = (m) => {
  const s = (v, p) => mix(szary(v), m.bar, p), bialy = mix('#ffffff', m.jas, .18), b = (a) => szkl(bialy, a), plyta = mix('#17171b', m.bar, m.k === 'cob' ? .2 : .1);
  const z = { ov: szkl(mix(m.tlo, plyta, .5), .78), shd: 'rgba(0,0,0,.6)', g00: '#000000', g0d: m.tlo, g10: 'rgba(0,0,0,.3)', g11: mix('#0d0d10', m.bar, .08), g13: mix('#101013', m.bar, .09), g17: szkl(plyta, { sol: .85, aur: .86, cob: .87 }[m.k] || .82), g1a: mix('#1b1b1f', m.bar, .1), g1c: b(.05), g1f: b(.055), g22: mix('#252529', m.bar, .12), g23: b(.07), g24: mix('#28282c', m.bar, .14), g26: b(.09), g2a: b(.11), g2b: b(.09), g2c: mix('#2b2b30', m.bar, .13), g2e: b(.09), g30: b(.11), g33: b(.13), g35: b(.14), g38: b(.15), g3a: b(.17), g3d: b(.17), g43: b(.22), g44: b(.23), g4a: b(.26) };
  for (const v of [0x5a, 0x5c, 0x6a, 0x7a, 0x7d]) z['g' + v.toString(16)] = s(v + 14, .2);
  for (const v of [0x88, 0x8a, 0xa0, 0xa8, 0xb0, 0xb4]) z['g' + v.toString(16)] = s(v + 26, .13);
  for (const v of [0xc4, 0xc8, 0xd0, 0xd6, 0xe2, 0xe8, 0xf0, 0xf5]) z['g' + v.toString(16)] = s(v + 4, .05);
  const K = { blu: m.jas, blu2: mix(m.jas, '#ffffff', .25), foc: mix(m.jas, '#ffffff', .3), vio: m.vio, tea: m.k === 'aur' ? '#8fe08a' : '#5fd6a8', org: m.org, cor: '#f58c86', sky: m.sky, cya: m.cya, pin: m.pin, lim: '#c9d472', red: '#ff6b6b' };
  return ['dark', { ...z, gff: '#ffffff', ...K, tbl: szkl(K.blu, .18), tte: szkl(K.tea, .16), tvi: szkl(K.vio, .17), tor: szkl(K.org, .16), tre: szkl(K.red, .18), tgr: b(.09), stl: mix('#b4b8c2', m.jas, .3), tsk: szkl(K.sky, .15), tnt: szkl(K.blu, .18) }];
};
const jasny = (m) => {
  const c = (a) => szkl(m.tekst, a), s = (v, p) => mix(szary(v), m.tekst, p), bi = mix('#ffffff', m.tlo, .5);
  const z = { ov: szkl(bi, .82), shd: szkl(m.tekst, .22), g00: bi, g0d: m.tlo, g10: c(.055), g11: bi, g13: mix(m.tlo, '#ffffff', .35), g17: szkl(bi, m.k === 'was' ? .9 : .84), g1a: bi, g1c: c(.035), g1f: c(.04), g22: mix(m.tlo, m.tekst, .035), g23: c(.05), g24: mix(m.tlo, m.tekst, .06), g26: c(.1), g2a: c(.1), g2b: c(.07), g2c: '#ffffff', g2e: c(.08), g30: c(.07), g33: c(.14), g35: c(.16), g38: c(.18), g3a: c(.2), g3d: c(.2), g43: c(.26), g44: c(.27), g4a: c(.32) };
  // Szarości są odwrócone: im wyższy numer, tym ciemniejszy tekst.
  const J = { '5a': 0x90, '5c': 0x8d, '6a': 0x72, '7a': 0x62, '7d': 0x60, 88: 0x5a, '8a': 0x58, a0: 0x4e, a8: 0x48, b0: 0x43, b4: 0x40, c4: 0x34, c8: 0x30, d0: 0x2a, d6: 0x26, e2: 0x1a, e8: 0x16, f0: 0x12, f5: 0x10 };
  for (const k in J) z['g' + k] = s(J[k], .28);
  const K = { blu: m.jas, blu2: mix(m.jas, '#000000', .1), foc: m.jas, vio: m.vio, tea: m.k === 'jad' ? '#2f7a1f' : '#0b7a5c', org: m.org, cor: '#b83a44', sky: m.sky, cya: m.cya, pin: m.pin, lim: '#5c6a06', red: '#c22b34' };
  return ['light', { ...z, gff: mix('#080808', m.tekst, .2), ...K, tbl: szkl(K.blu, .13), tte: szkl(K.tea, .13), tvi: szkl(K.vio, .13), tor: szkl(K.org, .14), tre: szkl(K.red, .13), tgr: c(.07), stl: mix('#5a6068', m.tekst, .3), tsk: szkl(K.sky, .13), tnt: szkl(K.blu, .13) }];
};

let css = '/* Plik tworzy narzedzia/motywy.mjs. Zmieniaj kolory tam, nie tutaj. */\n';
for (const [m, [schemat, z]] of [...CIEMNE.map((m) => [m, ciemny(m)]), ...JASNE.map((m) => [m, jasny(m)])]) {
  css += `.th-${m.k}{color-scheme:${schemat};${Object.entries(z).map(([k, v]) => `--${k}:${v}`).join(';')}}\n.th-${m.k}:not(.app){--ac:${m.ac}}.th-${m.k}:not(.app)>span{background:url('./obrazy/tlo-${m.k}.webp') center/cover!important}.app.th-${m.k} .tlo{background:url('./obrazy/tlo-${m.k}.webp') center/cover}\n`;
}
writeFileSync(new URL('../ui/motywy.css', import.meta.url), css);
