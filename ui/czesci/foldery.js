// Foldery ze skina APPLE: pod szklaną okładką widać trzy ostatnie pliki, a pod myszą wysuwają się i rozkładają w wachlarz.
// Ruch robi CSS (klasy fol, fok, fop w styl.css). Tutaj powstaje lista plików i ich okładki.
import { wolaj } from '../most.js';
import { plikow } from './liczby.js';
import { $t, naJezyk } from './jezyk.js';

const NAJ = 120; // tyle ostatnich plików pamiętamy
let FOLDERY;
naJezyk(() => { FOLDERY = [['dl', $t('Pobrane')], ['con', $t('Po konwersji')], ['doc', $t('Dokumenty')], ['edi', $t('Montaże')]]; });
// Tło karty pliku, który nie ma obrazu: dźwięk, dokument albo coś, z czego nie da się zrobić okładki.
const BARWA = { dl: 'linear-gradient(150deg, #4aa8ff, #2456d8)', con: 'linear-gradient(150deg, #3ddc84, #0b8f6a)', doc: 'linear-gradient(170deg, #ffffff, #dfe3ec)', edi: 'linear-gradient(150deg, #ff7d9c, #a93ae0)' };
const katalog = (p) => p.replace(/[\\/][^\\/]*$/, '');
const roz = (p) => (/\.([a-z0-9]{1,5})$/i.exec(p) || ['', ''])[1].toUpperCase();

export const foldery = {
  folDef() { this.okl = new Map(); return { pli: [] }; },
  // Kto miał już wcześniej aplikację, dostaje foldery na Pulpicie raz. Potem może je usunąć i nie wrócą.
  folStart(st, d) {
    if (d.pulpit) {
      st.wsz = { ...this.homDef().wsz, ...st.wsz };
      if (!d.pulpit.fola && !st.wor.includes('fol')) st.wor = st.wor[0] === 'perf' && st.wor[1] === 'wea' ? ['perf', 'wea', 'fol', ...st.wor.slice(2)] : [...st.wor, 'fol'];
      st.fola = 1;
      // Szybki dostęp doszedł w wersji 0.18. W niezmienionym układzie mieści się w ostatnim rzędzie, a w własnym staje na końcu.
      if (!d.pulpit.ulu && !st.wor.includes('fav')) {
        const w = d.pulpit.wsz || {}, stary = st.wor.filter((k) => k !== 'fol').join() === 'perf,wea,net,dsk,qc,qd' && w.qc === 3 && w.qd === 3;
        if (stary) st.wsz = { ...st.wsz, qc: 2, qd: 2 };
        st.wor = [...st.wor, 'fav'];
      }
    }
    if (!d.foldery) st.pli = st.ncl.filter((x) => x.p && !x.out).map((x) => ({ k: x.k, p: x.p }));
  },
  folPlik(z) {
    if (z.pliki) return z.pliki.slice().reverse().forEach((plik) => this.folPlik({ rodzaj: z.rodzaj, plik }));
    if (z.plik) this.setState((s) => ({ pli: [{ k: z.rodzaj, p: z.plik }, ...s.pli.filter((x) => x.p !== z.plik)].slice(0, NAJ) }));
  },

  // Okładki powstają po kolei, żeby kilka filmów naraz nie zajęło procesora.
  folOkladka(p) {
    if (this.okl.has(p)) return this.okl.get(p);
    this.okl.set(p, '');
    this.oklK = (this.oklK || Promise.resolve()).then(() => wolaj('okladka', { plik: p })).then((m) => { if (m) { this.okl.set(p, m); this.forceUpdate(); } }).catch(() => {});
    return '';
  },
  folJeden([k, n]) {
    const s = this.state, L = k === 'doc' ? s.docs : s.pli.filter((x) => x.k === k), ile = L.length;
    return {
      k, n, s: ile ? plikow(ile) : $t('Pusty'), p: ile ? '' : 'pus', a: n + ', ' + (ile ? plikow(ile) : $t('pusty folder')), d: k === 'doc' ? $t('Otwórz dokumenty') : ile || k === 'dl' ? $t('Otwórz folder') : k === 'con' ? $t('Przejdź do konwersji') : $t('Przejdź do edycji'),
      // Najnowszy plik leży na wierzchu.
      l: L.slice(0, 3).map((x, i) => { const m = k === 'doc' ? '' : this.folOkladka(x.p); return { i, m, e: m ? '' : roz(x.p), b: BARWA[k], c: k === 'doc' ? '#4a5064' : '#ffffff' }; }).reverse(),
      go: () => { if (k === 'dl') this.pokaz(this.katalog(), false); else if (k === 'doc' || !ile) this.nav(k); else this.pokaz(katalog(L[0].p), false); },
      ruch: this.folRuch, wyj: this.folWyj,
    };
  },
  // Okładka lekko obraca się za myszą.
  folRuch(e) { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--fx', ((e.clientX - r.left) / r.width * 2 - 1).toFixed(2)); },
  folWyj(e) { e.currentTarget.style.setProperty('--fx', 0); },
  folVals() {
    const s = this.state;
    if (s.scr === 'dl') return { fld: [this.folJeden(FOLDERY[0])] };
    if (!this.wJest('fol')) return {};
    // Ile folderów się zmieści: zależy od szerokości widgetu.
    const b = this.homLay(s.wor, this.homW()).b.fol;
    return { flw: FOLDERY.filter((f) => this.widac(f[0])).slice(0, Math.max(1, Math.min(4, Math.floor((b.w - 44) / 238)))).map((f) => this.folJeden(f)) };
  },
};
