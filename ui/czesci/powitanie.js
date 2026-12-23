// Zdjęcie na avatar zmniejszamy do małego kwadratu, żeby zapisane dane były lekkie.
import { $t } from './jezyk.js';
async function avatar(f) {
  const b = await createImageBitmap(f), n = Math.min(b.width, b.height), c = document.createElement('canvas');
  c.width = c.height = 192;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(b, (b.width - n) / 2, (b.height - n) / 2, n, n, 0, 0, 192, 192);
  return c.toDataURL('image/webp', 0.9);
}

// Kroki powitania (pole wst): 0 logo, 1 język, 2 imię, 3 moduły, 4 wygląd, 5 pożegnalne zdanie, 6 odsłonięcie pulpitu.
// Cały ruch to przejścia i jednorazowe animacje CSS (klasy pw, pi, pcz, pwk w styl.css), więc między krokami nic się nie rysuje.
const CZESC = 3000;

export const powitanie = {
  welInit() {
    this.wRef = (e) => { this.wr = e; };
    if (this.state.wel) this.welCzesc();
  },
  // „Cześć” wita tylko na początku. Po powrocie z dalszego kroku logo pokazuje się od razu.
  welCzesc() { clearTimeout(this.wT); this.state.wcz = !this.spokoj(); if (this.state.wcz) this.wT = this.later(() => this.setState({ wcz: false }), CZESC); },
  welGo() { this.welCzesc(); this.setState({ wel: true, wst: 0, um: false }); this.wFokus(0); },
  wFokus(n) { this.later(() => { const e = this.wr && (n === 2 ? this.wr.querySelector('#wname') : this.wr); if (e && this.state.wst === n) e.focus({ preventScroll: true }); }, n === 2 ? 420 : 60); },
  wKrok(n) { clearTimeout(this.wT); this.setState({ wst: n, wcz: false }); this.wFokus(n); if (n === 1) this.jzStart(); if (n === 5) this.wT = this.later(() => this.wKoniec(), this.spokoj() ? 1200 : 2300); },
  wKoniec() {
    if (this.state.wst > 5) return;
    clearTimeout(this.wT);
    this.setState((s) => ({ wst: 6, wcz: false, witany: true, od: s.od || Date.now() }));
    this.nav('home');
    this.later(() => this.setState({ wel: false }), 700);
  },
  welVals() {
    const s = this.state, n = s.wst, nm = s.avn.trim(), G = [[$t('Zorza'), 'linear-gradient(140deg, #5B9DFF, #B197FC 55%, #F0A27A)'], [$t('Morze'), 'linear-gradient(140deg, #2FB59A, #3F86E8)'], [$t('Zachód'), 'linear-gradient(140deg, #F2A65A, #D94F70)'], [$t('Las'), 'linear-gradient(140deg, #9BBF4A, #2B8A6B)'], [$t('Noc'), 'linear-gradient(140deg, #6D74D8, #3A3560)']];
    const kl = (i) => (i === n || (i === 5 && n > 5) ? 'pa' : i < n ? 'pp' : '');
    return { wel: s.wel, wo: n > 5 ? 0 : 1, wtr: n > 5 ? 'scale(1.035)' : 'scale(1)', wRef: this.wRef, wkl: 'pk' + n + (n === 0 && s.wcz ? ' pcc' : ''),
      wcz: n === 0 && s.wcz, wbl: (n === 0 && s.wcz) || n === 5, wp0: kl(0), wp1: kl(1), wp2: kl(2), wp3: kl(3), wp4: kl(4), wp5: kl(5), wjz: n === 1 || n === 2, wjk: n === 1 ? '' : 'jzz', wkon: nm ? $t`Miło Cię widzieć, ${nm}` : $t('Wszystko gotowe'),
      wbo: n > 0 && n < 5 ? 1 : 0, wbv: n > 0 && n < 5 ? 'visible' : 'hidden', wkr: [1, 2, 3, 4].map((i) => ({ w: i === n ? 26 : 8, c: i === n ? 'var(--gf5)' : 'var(--g44)' })),
      wDalej: () => n < 5 && this.wKrok(n + 1), wWstecz: () => n && this.wKrok(n - 1), wOpen: () => this.wKoniec(), wAgain: () => this.welGo(),
      // Kto nie chce czekać na powitanie, klika albo naciska dowolny klawisz.
      wKlik: (e) => { if (e.target.closest('button')) return; if (s.wcz && n === 0) this.setState({ wcz: false }); else if (n === 5) this.wKoniec(); },
      wKey: (e) => { if (e.target.tagName === 'BUTTON' || e.key === 'Tab' || n > 5) return; if (n === 0 && s.wcz) this.setState({ wcz: false }); else if (n === 5) this.wKoniec(); else if (e.key === 'Enter') { e.preventDefault(); this.wKrok(n + 1); } else if (e.key === 'Escape' && n) this.wKrok(n - 1); },
      avn: s.avn, avSet: (e) => this.setState({ avn: e.target.value }), avnm: nm || $t('Użytkownik'), umal: $t`${nm || $t('Użytkownik')}, menu użytkownika`, avl: s.avp ? '' : (nm || 'U')[0].toUpperCase(), avb: s.avp ? 'url(' + s.avp + ') center / cover' : G[s.avg][1], avt: s.avp ? $t('Własne zdjęcie') : $t('Kolor avatara'), avg0: s.avp ? 'none' : 'block', avg1: s.avp ? 'block' : 'none',
      avPick: (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) avatar(f).then((avp) => this.setState({ avp })).catch(() => this.sayZle($t('Nie udało się odczytać tego obrazu'))); }, avRm: () => this.setState({ avp: '' }), avs: G.map(([n, c], i) => ({ n, c, on: i === s.avg ? 'true' : 'false', o: i === s.avg ? 1 : 0, t: i === s.avg ? 'scale(1.18)' : 'scale(1)', go: () => this.setState({ avg: i }) })) };
  },
};
