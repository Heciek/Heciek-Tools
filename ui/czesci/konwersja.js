// Ekran Konwersja i widget szybkiej konwersji.
import { wolaj, blad } from '../most.js';
import { f1, pl, plikow, rozmiar } from './liczby.js';
import { $t } from './jezyk.js';

const WZOR = [/\.(mp4|mov|mkv|webm|avi|wmv|m4v|mpe?g|ts|mts|m2ts|flv|3gp|ogv|gif)$/i, /\.(mp3|wav|flac|m4a|ogg|aac|wma|opus|aiff?|amr)$/i, /\.(png|jpe?g|webp|bmp|tiff?|avif|heic|ico|tga)$/i];
export const rodzaj = (n) => WZOR.findIndex((w) => w.test(n));
export const ROZ_MEDIA = 'mp4 mov mkv webm avi wmv m4v mpg mpeg ts mts m2ts flv 3gp ogv gif mp3 wav flac m4a ogg aac wma opus aif aiff amr'.split(' ');
const ROZ = [...ROZ_MEDIA, ...'png jpg jpeg webp bmp tif tiff avif heic ico tga'.split(' ')];
// Format i to, jaką część rozmiaru zwykle zajmuje po konwersji.
const FORMATY = [[['MP4', 0.7], ['MKV', 0.7], ['WebM', 0.55], ['GIF', 1.6], ['MP3', 0.06]], [['MP3', 0.2], ['M4A', 0.17], ['FLAC', 0.6], ['WAV', 1]], [['WebP', 0.3], ['JPG', 0.4], ['PNG', 1], ['AVIF', 0.22]]];
const BEZ = ['FLAC', 'WAV', 'PNG'];

export const konwersja = {
  koDef() { return { files: [], fm: [0, 0, 0], ck: 0, cq: 1, fmsg: '', file: null, cf: 'MP4', cmsg: '', zerr: 0 }; },
  put(l) {
    const ok = l.filter((f) => rodzaj(f.n) >= 0).map((f) => ({ id: 'f' + (this.fi = (this.fi || 0) + 1), p: f.p, n: f.n, mb: f.b / 1e6, k: rodzaj(f.n), at: Date.now() }));
    this.setState((s) => { const byly = new Set(s.files.map((f) => f.p)), nowe = ok.filter((f) => !byly.has(f.p)); return { files: [...s.files, ...nowe], fmsg: ok.length < l.length ? $t('Pominięto pliki w nieobsługiwanym formacie') : '', ...(nowe.length ? { ck: nowe[0].k } : {}) }; });
  },
  koWybierz() { wolaj('wybierz', { co: 'pliki', rozszerzenia: ROZ }).then((l) => l.length && this.put(l)); },
  koSzybki(f) {
    if (rodzaj(f.n) < 0) return this.setState((s) => ({ cmsg: $t('Tego formatu nie da się przekonwertować'), zerr: s.zerr + 1 }));
    this.setState((s) => ({ file: { p: f.p, n: f.n, mb: f.b / 1e6, k: rodzaj(f.n) }, cmsg: '', cf: this.koLista(rodzaj(f.n)).includes(s.cf) ? s.cf : this.koLista(rodzaj(f.n))[0] }));
  },
  koLista(k) { return FORMATY[k].map((x) => x[0]); },
  koDodaj(f, format, jakosc) {
    const s = this.state;
    return wolaj('dodaj_zadanie', { przepis: { typ: 'konwersja', plik: f.p, format, jakosc, folder: s.sv === 1 ? s.folder2 || this.pobrane : null, gpu: s.hwa, usun: !s.ori }, t: f.n, f: format, mb: f.mb });
  },
  koIle(f) {
    const s = this.state, o = FORMATY[f.k][s.fm[f.k]], q = [0.55, 1, 1.5][s.cq];
    return Math.max(0.01, f.mb * o[1] * (BEZ.includes(o[0]) ? 1 : Math.min(q, Math.max(1, 1 / o[1]))));
  },

  koVals() {
    const s = this.state, sz = (v) => pl(v >= 10 ? Math.round(v) : +v.toFixed(v < 0.1 ? 2 : 1)), L = s.files.filter((f) => !f.out), n = L.length, tot = L.reduce((q, f) => q + this.koIle(f), 0), src = L.reduce((q, f) => q + f.mb, 0), KC = ['var(--blu)', 'var(--vio)', 'var(--org)'], fmt = FORMATY[s.ck][s.fm[s.ck]][0], t = n ? $t`Konwertuj ${plikow(n)}` : $t('Konwertuj');
    return {
      flist: s.files.map((f) => ({
        n: f.n, s: rozmiar(f.mb), o: 'ok. ' + rozmiar(this.koIle(f)), to: FORMATY[f.k][s.fm[f.k]][0], c: KC[f.k], k0: f.k === 0 ? 1 : 0, k1: f.k === 1 ? 1 : 0, k2: f.k === 2 ? 1 : 0, h: f.out ? 0 : 58, op: f.out ? 0 : 1, cl: Date.now() - f.at < 450 ? 'r nf' : 'r',
        pick: () => this.setState({ ck: f.k }),
        del: () => { this.setState((q) => ({ files: q.files.map((x) => (x.id === f.id ? { ...x, out: true } : x)) })); this.later(() => this.setState((q) => ({ files: q.files.filter((x) => x.id !== f.id) })), 280); },
      })),
      ckinds: this.pick([$t('Wideo'), $t('Dźwięk'), $t('Grafika')], s.ck, (i) => this.setState({ ck: i })), ckindsX: s.ck * 109.33,
      fmts: FORMATY[s.ck].map((o, i) => { const on = i === s.fm[s.ck]; return { t: s.ck === 0 && o[0] === 'MP3' ? $t('MP3, sam dźwięk') : o[0], on, c: on ? 'var(--gff)' : 'var(--gc8)', b: on ? 'var(--blu)' : 'var(--g33)', g: on ? 'var(--tbl)' : 'transparent', pick: () => this.setState((q) => ({ fm: q.fm.map((x, j) => (j === q.ck ? i : x)) })) }; }),
      qst: [$t('Mały plik'), $t('Zalecana'), $t('Najwyższa')].map((x, i) => ({ go: () => this.setState({ cq: i }), on: i === s.cq, t: x, c: i === s.cq ? 'var(--gff)' : 'var(--ga0)', al: ['flex-start', 'center', 'flex-end'][i] })), qx: s.cq * 158, qw: s.cq * 50, qv: BEZ.includes(fmt) ? $t`bez wpływu na ${fmt}` : '',
      tot: this.digs('tot', sz(tot)), src: sz(src), nf: n ? plikow(n) : $t('brak plików'), none: n ? 0 : 1, fmsg: s.fmsg, gk: this.gp('k', t), ktxt: t, koC: n ? 'visible' : 'hidden',
      czt: s.over ? $t('Upuść tutaj') : $t('Przeciągnij pliki lub wybierz z dysku'), zb2: s.over ? 'var(--blu)' : s.fmsg ? 'var(--red)' : 'var(--g4a)', zbg: s.over ? 'var(--tbl)' : 'transparent', zs: s.over ? 'scale(1.15) translateY(-3px)' : 'scale(1) translateY(0px)', zcl: 'b g' + (s.zerr ? ' s' + s.zerr % 2 : ''),
      addEx: () => this.koWybierz(), clear: () => this.setState({ files: [], fmsg: '' }),
      conv: () => { if (!n) return this.setState({ fmsg: $t('Najpierw dodaj pliki'), zerr: s.zerr + 1 }); this.press('k', async () => { for (const f of L) await this.koDodaj(f, FORMATY[f.k][s.fm[f.k]][0], s.cq); this.setState({ files: [], fmsg: '' }); }); },
    };
  },

  // Widgety Szybka konwersja i Szybkie pobieranie.
  szybkieVals() {
    const s = this.state, f = s.file;
    return {
      gq: this.gp('q', $t('Pobierz')), gc: this.gp('c', $t('Konwertuj')),
      link: s.link, typeLink: (e) => this.setState({ link: e.target.value, dmsg: '', bad: false }), linkKey: (e) => { if (e.key === 'Enter') this.szPobierz(); },
      fcl: 'p f' + (s.err ? ' s' + s.err % 2 : ''), fbr: s.bad ? 'var(--red)' : 'var(--g4a)', zcl: 'b g' + (s.zerr ? ' s' + s.zerr % 2 : ''), zbr: s.over ? 'var(--blu)' : s.cmsg ? 'var(--red)' : 'var(--g4a)', zbg: s.over ? 'var(--tbl)' : 'transparent', z0: this.sw(!f), z1: this.sw(!!f),
      cf: s.cf, df: s.df, setCf: (cf) => this.setState({ cf }), setDf: (df) => this.setState({ df }), dfl: ['MP4', 'MP3', 'JPG'].map((t) => ({ v: t, t })), cmsg: s.cmsg, dmsg: s.dmsg, cfl: (f ? this.koLista(f.k) : [...new Set(FORMATY.flat().map((x) => x[0]))]).map((t) => ({ v: t, t })),
      fileT: s.over ? $t('Upuść tutaj') : f ? f.n + ', ' + (f.mb < 0.1 ? rozmiar(f.mb) : f1(f.mb) + ' MB') : $t('Przeciągnij plik lub wybierz z dysku'), fileC: f || s.over ? 'var(--gf5)' : 'var(--ga0)', useFile: () => wolaj('wybierz', { co: 'plik', rozszerzenia: ROZ }).then((l) => l[0] && this.koSzybki(l[0])),
      convert: () => { if (!f) return this.setState({ cmsg: $t('Najpierw wybierz plik'), zerr: s.zerr + 1 }); this.press('c', async () => { await this.koDodaj(f, s.cf, 1); this.setState({ file: null }); }); },
      quick: () => this.szPobierz(),
    };
  },
  szPobierz() {
    const s = this.state, url = s.link.trim(), zle = (dmsg) => this.setState({ dmsg, bad: true, err: s.err + 1 });
    if (!url) return zle($t('Najpierw wklej adres'));
    if (!/^https?:\/\/\S+\.\S+/i.test(url)) return zle($t('To nie wygląda na adres strony'));
    this.press('q', async () => { try { await this.plSzybko(url, s.df); this.setState({ link: '' }); } catch (e) { zle(blad(e)); return false; } });
  },
};
