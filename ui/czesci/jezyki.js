// Wybór języka: lista z podglądem, w którym najechanie na język stawia scenkę z jego kraju.
// Scenka to sześć obrazów z narzedzia/scenki. Ruch jest w całości w CSS (klasy jz… w styl.css) i kończy się sam, więc stojąca scenka nic nie kosztuje.
import { wolaj, sluchaj, blad } from '../most.js';
import { JEZYKI, jezyk, ustawJezyk, $t } from './jezyk.js';
import { SCENKI } from './scenki.js';
import { STOLICE } from './pogoda.js';

const WARSTWY = ['dol', 'tlo', 'a', 'b', 'c', 'poj'];
// To, co unosi się nad scenką: rodzaj i liczba sztuk.
const W_POWIETRZU = { pl: ['bocian', 3], en: ['ptak', 5], de: ['snieg', 16], es: ['ptak', 4], fr: ['balon', 2], ja: ['platek', 16], zh: ['lampion', 8], cs: ['ptak', 5] };
const KOLOR = { pl: '#e0525c', en: '#5b84d8', de: '#6f93c9', es: '#f0a23c', fr: '#7f9be0', ja: '#f191b4', zh: '#46b0a0', cs: '#d9a24a' };
const plik = (k, n) => 'jez-' + k + '-' + n + '.webp';
// Stały rozrzut, żeby każde pokazanie scenki wyglądało tak samo.
const los = (i, z) => { const x = Math.sin(i * 12.9898 + z * 78.233) * 43758.5453; return x - Math.floor(x); };

export const jezyki = {
  jzDef() { return { jzS: [], jzN: null, jzW: '' }; },
  jzInit() {
    // Język zmienia się naraz we wszystkich oknach, dlatego każde słucha tego samego zdarzenia.
    sluchaj('jezyk', (k) => this.jzZmien(k));
  },
  async jzZmien(k) {
    if (k === jezyk) return;
    const zmien = () => ustawJezyk(k).then(() => new Promise((ok) => { this.cz = null; this.setState({ jzW: '' }, ok); }));
    if (this.spokoj() || this.tryb < 2 || !document.startViewTransition) await zmien();
    else { document.documentElement.classList.add('jzm'); await document.startViewTransition(zmien).finished.catch(() => {}); document.documentElement.classList.remove('jzm'); }
    // Na powitaniu razem z językiem zmienia się miasto w pogodzie, o ile nikt go jeszcze nie wybrał.
    const { witany, mia } = this.state;
    if (!witany && mia.length === 1 && Object.values(STOLICE).some((x) => x.la === mia[0].la && x.lo === mia[0].lo)) this.setState({ mia: [{ ...STOLICE[k] }], wdane: {} }, () => { this.weaLicz(); this.weaTik(true); });
    this.odswiezObraz();
  },
  jzWybierz(k) {
    clearTimeout(this.jzT);
    this.jzPokaz(k);
    if (k === jezyk || this.state.jzW) return;
    this.setState({ jzW: k });
    wolaj('zmien_jezyk', { jez: k }).catch((e) => { this.setState({ jzW: '' }); this.sayZle(blad(e)); });
  },
  // Obrazy wczytują się przed ruchem, więc warstwy nie wyskakują w trakcie.
  async jzPokaz(k) {
    const s = this.state.jzS;
    if (this.jzC === k && s.length) return;
    this.jzC = k;
    // Zawsze te same sześć obrazów: nowe przy każdym wejściu trzymałyby rozpakowane grafiki, dopóki przeglądarka sama nie posprząta.
    this.jzO = this.jzO || WARSTWY.map(() => new Image());
    await Promise.all(this.jzO.map((o, i) => { o.src = plik(k, WARSTWY[i]); return o.decode().catch(() => {}); }));
    if (this.jzC !== k) return;
    const id = (this.jzId = (this.jzId || 0) + 1);
    // Bez animacji poprzednia scenka znika od razu. Inaczej obie stałyby chwilę jedna na drugiej.
    if (this.spokoj()) return this.setState({ jzS: [{ id, k }] });
    this.setState((q) => ({ jzS: [...q.jzS.filter((x) => !x.out).slice(-1).map((x) => ({ ...x, out: 1 })), { id, k }] }));
    this.later(() => this.setState((q) => (q.jzS.some((x) => x.out && x.id < id) ? { jzS: q.jzS.filter((x) => x.id >= id) } : null)), 240);
  },
  jzNad(k) { clearTimeout(this.jzT); this.setState({ jzN: k }); this.jzT = this.later(() => this.jzPokaz(k), 90); },
  jzPoza() { clearTimeout(this.jzT); this.setState({ jzN: null }); this.jzT = this.later(() => this.jzPokaz(this.state.jzW || jezyk), 500); },
  jzStart() { this.jzC = null; this.setState({ jzS: [], jzN: null }); this.later(() => this.jzPokaz(jezyk), 220); },
  jzVals() {
    const s = this.state, teraz = s.jzW || jezyk;
    return {
      jzL: JEZYKI.map(([k, n]) => ({ k, n, on: k === teraz ? 'true' : 'false', l: k, w: k === teraz ? 1 : 0, sk: k === teraz ? 'scale(1)' : 'scale(.4)', go: () => this.jzWybierz(k), nad: () => this.jzNad(k), poza: () => this.jzPoza() })),
      jzK: KOLOR[s.jzS.length ? s.jzS[s.jzS.length - 1].k : jezyk], jzO: s.jzS.length ? 1 : 0,
      jzS: s.jzS.map((x) => {
        const [r, n] = W_POWIETRZU[x.k];
        return {
          id: x.id, cl: (x.out ? 'jzo' : 'jzi') + ' jz-' + x.k,
          l: WARSTWY.map((w, i) => { const [a, b, c, d] = SCENKI[x.k][w]; return { k: w, cl: 'jw-' + w, s: plik(x.k, w), x: a, y: b, w: c, h: d, i }; }),
          // Trzepot skrzydeł i obrót płatków (n razy) kończą się razem z lotem. Bez końca kazałyby rysować klatki, choć nic już nie widać.
          p: Array.from({ length: n }, (_, i) => {
            const lot = r === 'ptak' || r === 'bocian', d = los(i, 3) * (lot ? 5 : 6), t = 6 + los(i, 4) * 5;
            return { k: i, cl: 'jp-' + r, x: Math.round((i + los(i, 1)) / n * 96), y: Math.round(4 + los(i, 2) * 34), d: d.toFixed(2), t: t.toFixed(2), n: Math.ceil(lot ? (d + t * 6) / (r === 'ptak' ? 0.5 : 0.8) : (d + 0.8 + t * 4) / 2.2), z: (0.6 + los(i, 5) * 0.6).toFixed(2) };
          }),
        };
      }),
    };
  },
};
