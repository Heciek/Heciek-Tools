// Ekran Ustawienia.
import { bezRuchu } from './ruch.js';
import { wolaj } from '../most.js';
import { folder, nazwa, rozmiar } from './liczby.js';
import { $t, naJezyk } from './jezyk.js';
import { klasa, motyw } from './uklad.js';

let AKCENT;
naJezyk(() => { AKCENT = [['Heciek', '#1a4cfc'], [$t('Fioletowy'), '#7a4df0'], [$t('Morski'), '#0a8570'], [$t('Koralowy'), '#d3414a'], [$t('Bursztynowy'), '#ad6200'], [$t('Grafitowy'), '#5b616e']]; });
let MOTYWY;
naJezyk(() => { MOTYWY = [['gra', $t('Grafit')], ['czn', $t('Czerń')], ['gna', $t('Granat')], ['sli', $t('Śliwka')], ['jas', $t('Jasny')], ['pap', $t('Papier')], ['per', $t('Perła')], ['app', 'APPLE'], ['jad', 'Jade Flow'], ['sol', 'Solar Bloom'], ['cob', 'Cobalt Flow'], ['ros', 'Rose Bloom'], ['was', 'Ember Wash'], ['aur', 'Aurora Bloom'], ['orc', 'Orchid Flow'], ['vio', 'Violet Bloom'], ['emb', 'Ember Bloom']]; });
// Motywy z ruchomym tłem mają na początku listy akcentów kolor ze swojej grafiki.
const Z_GRAFIKI = { jad: '#0f7a66', sol: '#9c5a06', cob: '#1248d9', ros: '#c01858', was: '#b9290f', aur: '#0b7c61', orc: '#8529b0', vio: '#6a35d0', emb: '#be370f' };
const PRZELACZNIKI = ['aut', 'bgs', 'ntf', 'osz', 'ani', 'glo', 'glx', 'col', 'upd', 'hwa', 'ori', 'sky', 'tha', 'skr', 'sch', 'pmw'];

// W Perle główny kolor jest czarny. Pozostałe akcenty działają w niej tak samo jak wszędzie.
let CZARNY;
naJezyk(() => { CZARNY = [$t('Czarny'), '#1c1d21']; });
// APPLE ma kolory systemowe Apple, lekko przyciemnione, żeby biały napis na przycisku był czytelny.
let SYSTEMOWE;
naJezyk(() => { SYSTEMOWE = [[$t('Niebieski'), '#0a78f0'], [$t('Fioletowy'), '#a044d8'], [$t('Zielony'), '#1c8a3c'], [$t('Różowy'), '#e0305a'], [$t('Pomarańczowy'), '#c25e00'], [$t('Grafitowy'), '#6e6e78']]; });

export const akcenty = (motyw) => (motyw === 'app' || motyw === 'apj' ? SYSTEMOWE : motyw === 'per' ? [CZARNY, ...AKCENT.slice(1)] : Z_GRAFIKI[motyw] ? [[$t('Z motywu'), Z_GRAFIKI[motyw]], ...AKCENT.slice(1)] : AKCENT);
// Kolejność działów w menu. Numery są zapisane w danych, więc nowy dział dostaje kolejny, choć stoi wyżej.
const DZIALY = [0, 9, 6, 1, 7, 2, 3, 4, 8, 5];
export let SKROTY;
naJezyk(() => { SKROTY = [$t('Alt + Spacja'), $t('Ctrl + Alt + Spacja'), $t('Ctrl + Shift + Spacja')]; });

export const ustawienia = {
  setDef() { return { ukm: [], se: 0, sen: 0, aut: false, bgs: true, ntf: true, osz: true, ani: true, aniw: false, glo: true, glx: true, glp: 0, gls: 65, glr: 10, glf: 0, gla: '#ff7ab8', glb: '#6f8cff', upd: true, hwa: true, ori: true, sky: true, stp: 0, tr: 1, ql: 1, md: 2, sv: 0, tu: 0, wu: 0, rf: 1, acc: 0, tha: false, thm: 0, apw: 1, thc: 0, col: false, skr: true, skn: 0, skd: null, sch: true, pmw: true, pdark: null, up: 0, cc: 0, skl: null }; },
  setWejscie() {
    this.jzStart();
    wolaj('skladniki', { aktualizuj: false }).then((skl) => this.setState({ skl }));
    wolaj('pamiec_podreczna', { wyczysc: false }).then((cc) => this.setState({ cc }));
    this.setSkrot();
    this.zrSkroty();
    wolaj('autostart', { wlacz: null }).then((aut) => this.setState({ aut })).catch(() => {});
  },
  setAut(v) { this.setState({ aut: v }); wolaj('autostart', { wlacz: v }).then((aut) => this.setState({ aut })).catch((e) => { this.setState({ aut: !v }); this.sayZle(e); }); },
  // Który skrót działa. Gdy wybrany zajął inny program, działa pierwszy wolny.
  setSkrot() { clearTimeout(this.skT); wolaj('skrot').then((skd) => this.setState({ skd })); },
  setCia(i) {
    if (i === 0) this.setState({ cia: '' });
    if (i === 1) this.setState({ cia: 'firefox' });
    if (i === 2) wolaj('wybierz', { co: 'plik', rozszerzenia: ['txt'] }).then((l) => l[0] && this.setState({ cia: l[0].p }));
  },
  setAktualizuj() {
    if (this.state.up === 1) return;
    this.setState({ up: 1 });
    wolaj('skladniki', { aktualizuj: true }).then((skl) => this.setState({ skl, up: 2 })).catch((e) => { this.setState({ up: 0 }); this.sayZle(e); });
  },
  setVals() {
    const s = this.state, set = (o) => this.setState(o), AK = akcenty(this.thk()), X = { ac: AK[s.acc][1], accs: AK.map(([n, c], i) => ({ n, c, on: i === s.acc ? 'true' : 'false', o: i === s.acc ? 1 : 0, t: i === s.acc ? 'scale(1.18)' : 'scale(1)', go: () => set({ acc: i }) })), setb: ['set', 'pro', 'abo'].includes(s.scr) ? 'var(--g26)' : 'transparent' };
    // Reszta jest potrzebna tylko w Ustawieniach, a motywy także na ekranie powitalnym.
    if (s.scr !== 'set' && !s.wel) return X;
    const teraz = this.thk(), sg = (k, st, arr, w) => { X[k] = this.pick(arr, s[st], (i) => set({ [st]: i })); X[k + 'X'] = s[st] * w; };
    // Animacje mogą być wyłączone tu albo w Windows. Włączenie tutaj jest ważniejsze od Windows.
    const ruch = !this.spokoj(), ruchT = () => set(ruch ? { ani: false } : { ani: true, aniw: bezRuchu.matches });
    PRZELACZNIKI.forEach((k) => { X[k] = s[k] ? 'true' : 'false'; X[k + 'T'] = () => (k === 'tha' ? this.setThm({ tha: !s.tha }) : k === 'aut' ? this.setAut(!s.aut) : set({ [k]: !this.state[k] })); X[k + 'B'] = s[k] ? 'var(--ac)' : 'var(--g3a)'; X[k + 'X2'] = s[k] ? 20 : 0; });
    Object.assign(X, { ani: ruch ? 'true' : 'false', aniT: ruchT, aniB: ruch ? 'var(--ac)' : 'var(--g3a)', aniX2: ruch ? 20 : 0, jzR: ruch, jzB: !ruch, jzBt: s.ani ? $t('Animacje są wyłączone w Windows.') : $t('Animacje są wyłączone.') });
    for (let i = 0; i < DZIALY.length; i++) { X['se' + i] = s.se === i; X['sn' + i] = { on: s.se === i ? 'page' : 'false', c: s.se === i ? 'var(--gff)' : 'var(--gb4)', go: () => { if (s.se !== i) set({ se: i, sen: s.sen + 1, zv: s.zv + 1 }); } }; }
    sg('stl', 'stp', [$t('Pulpit'), $t('Ostatni ekran')], 132); sg('trl', 'tr', [$t('Zakończ'), $t('Ukryj w zasobniku')], 154); sg('qll', 'ql', [$t('Najlepsza'), '1080p', '720p'], 92); sg('svl', 'sv', [$t('Obok oryginału'), $t('Wybrany folder')], 150); sg('tul', 'tu', ['°C', '°F'], 72); sg('wul', 'wu', ['km/h', 'm/s'], 72); sg('rfl', 'rf', [$t`${15} min`, $t`${30} min`, $t('1 godz.')], 92);
    // Skrót przełącza się dopiero po zapisaniu ustawień.
    const skrot = (o) => { set({ ...o, skd: undefined }); clearTimeout(this.skT); this.skT = setTimeout(() => this.zapiszGrupe('ust').then(() => this.setSkrot()), 60); };
    X.skrT = () => skrot({ skr: !s.skr });
    X.skl = this.pick(SKROTY, s.skn, (i) => skrot({ skn: i })); X.sklX = s.skn * 158;
    const ci = s.cia === '' ? 0 : s.cia === 'firefox' ? 1 : 2, k = s.skl;
    const wybrany = this.apl() ? 'app' : teraz;
    const karty = MOTYWY.map(([k2, n], i) => ({ k: klasa(k2 === 'app' ? motyw({ thm: i, apw: s.apw }, this.ml && this.ml.matches) : k2), n, on: k2 === wybrany ? 'true' : 'false', b: k2 === wybrany ? 'var(--ac)' : 'var(--g33)', o: k2 === wybrany ? 1 : 0, c: k2 === wybrany ? 'var(--gff)' : 'var(--ga0)', go: () => { if (k2 !== wybrany || s.tha) this.setThm({ thm: i, tha: false }); } }));
    X.apwl = this.pick([$t('Jasna'), $t('Ciemna'), $t('Jak w Windows')], s.apw, (i) => { if (i !== s.apw) this.setThm({ apw: i }); }); X.apwX = s.apw * 124;
    return Object.assign(X, s.se === 0 || s.wel ? this.jzVals() : {}, s.se === 6 ? { zrU: this.zrUst() } : {}, s.se === 8 ? this.kopVals() : {}, {
      ths: karty.filter((x) => !Z_GRAFIKI[x.k.slice(3)]), thr: karty.filter((x) => Z_GRAFIKI[x.k.slice(3)]),
      sny: DZIALY.indexOf(s.se) * 52, sec: 'se' + s.sen % 2,
      mdv: this.digs('mdv', s.md), mdm: () => set({ md: Math.max(1, s.md - 1) }), mdp: () => set({ md: Math.min(4, s.md + 1) }), mdmo: s.md > 1 ? 1 : 0.35, mdpo: s.md < 4 ? 1 : 0.35,
      setF: folder(this.katalog()), setFp: this.katalog(), pickF: () => this.folderWybierz('folder'),
      setK: folder(s.folder2 || this.pobrane), setKp: s.folder2 || this.pobrane, pickK: () => this.folderWybierz('folder2'), setKd: s.sv === 1 ? 'flex' : 'none',
      cil: this.pick([$t('Bez logowania'), 'Firefox', $t('Plik')], ci, (i) => this.setCia(i)), cilX: ci * 116, cio: ci === 2 ? $t`Używam pliku ${nazwa(s.cia)}.` : ci === 1 ? $t('Korzystam z logowania zapisanego w Firefoksie.') : $t('Potrzebne przy filmach z ograniczeniem wieku i prywatnych.'),
      sknD: s.skr ? 'flex' : 'none', sknC: s.skd === s.skn || s.skd === undefined ? 'var(--ga0)' : 'var(--org)',
      sknO: s.skd === undefined || s.skd === s.skn ? $t('Ten sam skrót otwiera i chowa okienko.') : s.skd === null ? $t('Inny program zajął wszystkie trzy skróty. Okienko otworzysz z ikony w zasobniku.') : $t`${SKROTY[s.skn]} zajął inny program, na przykład Copilot. Na razie działa ${SKROTY[s.skd]}.`,
      schC: () => { wolaj('schowek_zmien', { id: 0, co: 'wyczysc' }); this.say($t('Wyczyszczono historię schowka. Przypięte zostały.')); },
      setW: this.wersja, sklO: !k ? $t('Sprawdzam wersje') : k.ytdlp ? $t`yt-dlp ${k.ytdlp}${k.ffmpeg ? ', FFmpeg' : ''}${k.deno ? ', Deno' : ''}. Zajmują ${rozmiar(k.mb)}.` : $t('Pobiorą się przy pierwszym użyciu, około 160 MB.'), sklD: k && k.ytdlp ? 'flex' : 'none',
      cch: rozmiar(s.cc), clrC: () => { wolaj('zadanie', { id: 0, co: 'wyczysc' }); wolaj('pamiec_podreczna', { wyczysc: true }).then((cc) => set({ cc })); set({ ncl: [] }); this.say($t('Wyczyszczono historię i miniatury')); },
      upgo: () => this.setAktualizuj(), upl: [$t('Sprawdź aktualizacje'), $t('Sprawdzam'), $t('Masz najnowszą wersję')][s.up], ups: s.up === 1 ? 'sp' : '', upd1: s.up === 1 ? 'block' : 'none',
      srst: () => { const { se, sen, cc, up, skl, thc, aut, skd, ...d } = this.setDef(); set({ ...d, cia: '' }); this.zrZmien(this.zrDef().zr); this.skT = setTimeout(() => this.zapiszGrupe('ust').then(() => this.setSkrot()), 60); if (s.aut) this.setAut(false); this.say($t('Przywrócono ustawienia domyślne')); },
    });
  },
};
