// Gotowe ustawienia eksportu: kształt filmu, wymiary i limit rozmiaru pliku. Obraz liczy `Kadr` w media.rs.
import { $t, naJezyk } from './jezyk.js';

let GOTOWE;
naJezyk(() => { GOTOWE = [$t('Własne'), 'YouTube', 'TikTok', 'Discord']; });
// Discord: 20 MB bez Nitro (od sierpnia 2026), 50 MB z Nitro Basic. 10 MB przyjmą też starsze limity serwerów.
const LIMITY = [10, 20, 50, 500], TIKTOK = 287;
// Od ilu kb/s jaka wysokość obrazu wygląda jeszcze dobrze.
const PROGI = [[20000, 2160], [4500, 1080], [1800, 720], [900, 540], [550, 480], [200, 360]];

export const eksport = {
  gusDef() { return { gus: 0, kad: 1, gul: 1 }; },
  // Dla Discorda wysokość wynika z długości: im dłuższy film, tym mniejszy obraz mieści się w limicie. 0 oznacza, że się nie zmieści.
  gusWys(T) { const k = LIMITY[this.state.gul] * 8000 * .95 / Math.max(.5, T); return (PROGI.find(([od]) => k >= od) || [0, 0])[1]; },
  gusKadr(T) {
    const { gus, kad: tryb, gul } = this.state;
    if (gus === 1) return { x: 16, y: 9, min: 720, maks: 2160, tryb, limit: 0, jakosc: 2 };
    if (gus === 2) return { x: 9, y: 16, min: 1080, maks: 1080, tryb, limit: TIKTOK, jakosc: 1 };
    if (gus === 3) return { x: 0, y: 0, min: 0, maks: this.gusWys(T), tryb: 2, limit: LIMITY[gul], jakosc: 1 };
    return null;
  },
  gusLimit() { const s = this.state; return s.gus === 2 ? TIKTOK : s.gus === 3 ? LIMITY[s.gul] : Infinity; },
  gusNazwa() { return this.state.gus ? ' ' + GOTOWE[this.state.gus] : ''; },
  gusBlad(T) {
    const s = this.state;
    if (!s.gus) return '';
    if (!s.cl.some((c) => c.wi)) return $t('Te ustawienia są dla filmów, a w montażu nie ma obrazu');
    return s.gus === 3 && !this.gusWys(T) ? $t`Ten montaż jest za długi na ${LIMITY[s.gul]} MB` : '';
  },
  // Prostokąt, w którym podgląd pokazuje film. Przy gotowych ustawieniach ma kształt wyniku.
  gusRama(W, H) {
    const g = this.state.gus, r = g === 1 ? 16 / 9 : g === 2 ? 9 / 16 : 0;
    if (!r || !this.state.cl.length) return { w: W, h: H, x: 0, y: 0 };
    const w = Math.min(W, H * r), h = w / r;
    return { w, h, x: (W - w) / 2, y: (H - h) / 2 };
  },
  gusPrzytnij() { const s = this.state; return (s.gus === 1 || s.gus === 2) && s.kad === 0; },
  gusVals(T) {
    const s = this.state, g = s.gus, po = () => this.edPokaz(), wys = g === 3 ? this.gusWys(T) : 0;
    const guzik = (t, on, pick) => ({ t, on, c: on ? 'var(--gff)' : 'var(--gc8)', b: on ? 'var(--blu)' : 'var(--g33)', g: on ? 'var(--tbl)' : 'transparent', pick });
    return {
      gusl: GOTOWE.map((t, i) => guzik(t, i === g, () => this.setState({ gus: i, emsg: '' }, po))), gus0: !g, gusk: g === 1 || g === 2, gus3: g === 3,
      kadl: this.pick([$t('Przytnij'), $t('Rozmyte tło'), $t('Czarne pasy')], s.kad, (i) => this.setState({ kad: i }, po)), kadX: s.kad * 109.33,
      gull: LIMITY.map((x, i) => guzik(x + ' MB', i === s.gul, () => this.setState({ gul: i, emsg: '' }))),
      guso: g === 1 ? $t('Poziomy film 16:9 w najwyższej jakości. Rozdzielczość jak w nagraniu, do 4K.') : g === 2 ? $t`Pionowy film 1080 × 1920, najwyżej ${TIKTOK} MB. Pasuje też do Reels i Shorts.` : g === 3 ? (T && !wys ? this.gusBlad(T) || $t`Ten montaż jest za długi na ${LIMITY[s.gul]} MB` : $t`Film zmieści się w limicie, a obraz będzie miał najwyżej ${wys}p. Bez Nitro limit to 20 MB, z Nitro Basic 50 MB.`) : '', gusoc: g === 3 && T && !wys ? 'var(--org)' : 'var(--ga0)',
      gusb: (g === 1 || g === 2) && s.kad === 1 ? 1 : 0,
    };
  },
};
