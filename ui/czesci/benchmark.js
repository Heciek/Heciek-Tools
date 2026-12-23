// Benchmark podzespołów. Mierzy program w Rust (benchmark.rs) i on trzyma wyniki, a tu jest tylko ich pokazywanie i porównywanie.
import { wolaj, sluchaj, blad } from '../most.js';
import { f1, pl, kiedy, dzRok, godzina } from './liczby.js';
import { $t, tx } from './jezyk.js';

const CZ = ['cpu', 'ram', 'gpu', 'dysk'];
const KOL = { cpu: 'var(--blu)', ram: 'var(--vio)', gpu: 'var(--tea)', dysk: 'var(--org)' };
// Ta sama maszyna daje co test trochę inny wynik. Mniejszych zmian nie nazywamy lepszymi ani gorszymi.
const SZUM = { cpu: .03, ram: .05, gpu: .03, dysk: .1 };
const liczba = (v) => (v == null ? '–' : v < 10 ? pl(v.toFixed(v < 1 ? 2 : 1)) : v < 100 ? f1(v) : String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, '\u00a0'));
const czysta = (n) => (n || '').replace(/\((R|TM|C)\)/gi, '').replace(/ (CPU|Processor)\b.*| \d+-Core.*| @.*/gi, '').replace(/\s+/g, ' ').trim();
const daj = (w, c, k) => { const x = w && w[c]; return !x ? null : c === 'gpu' ? x.karty[0][k] : x[k]; };
// Co mierzy każdy test: pole wyniku, nazwa, jednostka i czy mniej znaczy lepiej.
const MIARY = () => ({
  cpu: [['jeden', $t('Jeden wątek'), 'MIPS'], ['wiele', $t('Wszystkie wątki'), 'MIPS']],
  ram: [['odczyt', $t('Odczyt'), 'GB/s'], ['kopia', $t('Kopiowanie'), 'GB/s'], ['opoz', $t('Opóźnienie'), 'ns', true]],
  gpu: [['moc', $t('Moc obliczeniowa'), 'TFLOPS'], ['pasmo', $t('Pamięć karty'), 'GB/s']],
  dysk: [['so', $t('Odczyt ciągły'), 'MB/s'], ['sz', $t('Zapis ciągły'), 'MB/s'], ['lo', $t('Odczyt losowy'), 'MB/s'], ['lz', $t('Zapis losowy'), 'MB/s']],
});
const NAZWY = () => ({ cpu: $t('Procesor'), ram: $t('Pamięć RAM'), gpu: $t('Karta graficzna'), dysk: $t('Dysk') });
// Sens ma tylko porównanie tych samych testów, a przy dysku i karcie także tego samego urządzenia.
const taSama = (a, b, c) => !!a[c] && !!b[c] && a.wer === b.wer && (c === 'dysk' ? a.dysk.m === b.dysk.m : c !== 'gpu' || a.gpu.karty[0].n === b.gpu.karty[0].n);

export const benchmark = {
  bmDef() { return { bmw: CZ, bmd: '', bmL: [], bmS: null, bmM: {}, bmB: false, bmi: null, bmu: null, bmE: '' }; },
  bmInit() { sluchaj('benchmark', (x) => this.bmStan(x)); },
  bmWejscie() {
    return wolaj('benchmark_stan').then((x) => this.setState((s) => ({ bmL: x.lista, bmS: x.stan && x.stan.trwa ? x.stan : null, bmM: x.mb, bmB: x.bat, bmE: x.stan && x.stan.blad ? tx(x.stan.blad) : s.bmE, bmd: s.dyski.some((d) => d.m === s.bmd) ? s.bmd : (s.dyski.find((d) => d.m === 'C:') || s.dyski[0] || {}).m || '' }))).catch((e) => this.setState({ bmE: blad(e) }));
  },
  bmStan(x) {
    const trwal = !!this.state.bmS;
    // Pod innym ekranem nie ma czego odświeżać, a każde rysowanie zabiera moc mierzonemu procesorowi.
    if (x.trwa) { if (trwal && (this.state.scr !== 'res' || this.state.rtb !== 3)) this.state.bmS = x; else this.setState({ bmS: x, bmE: '' }); return; }
    if (!trwal) return;
    this.setState({ bmS: null, bmi: null, bmE: '' }, () => { this.pomiar(); this.bmWejscie(); });
    if (x.id) this.say($t('Benchmark zakończony'));
  },
  bmStart() {
    const s = this.state;
    if (s.bmS || !s.bmw.length) return;
    this.setState({ bmE: '', bmi: null, bmu: null, bmS: { trwa: true, czesci: s.bmw, proc: 0, w: {} } }, () => this.pomiar());
    wolaj('benchmark_start', { czesci: s.bmw, dysk: s.bmd }).catch((e) => this.setState({ bmS: null, bmE: blad(e) }));
  },
  bmUsun(id) { wolaj('benchmark_usun', { id }).then(() => this.setState((s) => ({ bmL: s.bmL.filter((w) => w.id !== id), bmu: null, bmi: s.bmi === id ? null : s.bmi }))); },

  // Pozostałe karty i dopiski, które nie mieszczą się w liczbach.
  bmOpis(w, c) {
    const S = this.sprzet, x = w && w[c];
    if (w && w.bl && w.bl[c]) return tx(w.bl[c]);
    if (c === 'cpu') return czysta(x ? x.n : S.cpu);
    if (c === 'ram') { const m = x ? x.mts : S.ram_mt; return Math.round(x ? x.gb : S.ram_gb) + ' GB' + (m ? ', ' + m + ' MT/s' : ''); }
    if (c === 'gpu') return x ? x.karty.map((k, i) => czysta(k.n) + (i ? ': ' + liczba(k.moc) + ' TFLOPS' : '')).join(', ') : S.gpu ? czysta(S.gpu.n) : '';
    if (x) return this.dyskNazwa(x);
    const d = this.state.dyski.find((d) => d.m === this.state.bmd);
    return d ? this.dyskNazwa(d) : '';
  },
  bmZmiana(w, p, c, [k, , , mniej]) {
    const a = daj(w, c, k), b = p && taSama(w, p, c) ? daj(p, c, k) : null;
    if (a == null || !b) return null;
    const r = a / b - 1;
    if (Math.abs(r) < SZUM[c]) return { t: $t('bez zmian'), c: 'var(--ga0)' };
    const v = Math.abs(r) * 100;
    return { t: (r > 0 ? '+' : '−') + (v < 10 ? f1(v) : Math.round(v)) + '%', c: (r > 0) !== !!mniej ? 'var(--tea)' : 'var(--org)' };
  },
  // Raport do pliku tekstowego.
  bmRaport(w, p) {
    const M = MIARY(), N = NAZWY(), S = this.sprzet, l = ['Heciek Tools ' + this.wersja + ', ' + $t('benchmark podzespołów'), dzRok(new Date(w.id)) + ', ' + godzina(w.id), S.system || ''];
    if (w.bat) l.push($t('Laptop pracował na baterii'));
    for (const c of CZ) {
      if (!w[c] && !(w.bl && w.bl[c])) continue;
      l.push('', N[c] + ': ' + this.bmOpis(w, c));
      if (w[c]) for (const m of M[c]) { const z = this.bmZmiana(w, p, c, m), v = daj(w, c, m[0]); if (v != null) l.push('  ' + m[1] + ': ' + liczba(v) + ' ' + m[2] + (c === 'dysk' && w.dysk[m[0] + 'i'] ? ' (' + liczba(w.dysk[m[0] + 'i']) + ' IOPS)' : '') + (z ? ', ' + z.t : '')); }
    }
    if (p) l.push('', $t`Zmiany w porównaniu z ${dzRok(new Date(p.id)) + ', ' + godzina(p.id)}`);
    l.push('', $t('Testy: 7-Zip 26.06, clpeak 3.1.1, DiskSpd 2.3'));
    return l.join('\r\n') + '\r\n';
  },
  bmPlik(w, p) {
    return this.press('bmz', async () => {
      const d = new Date(w.id), dd = (n) => String(n).padStart(2, '0');
      const g = await wolaj('zapisz_jako', { nazwa: 'benchmark-' + d.getFullYear() + '-' + dd(d.getMonth() + 1) + '-' + dd(d.getDate()) + '.txt', tresc: '\ufeff' + this.bmRaport(w, p), binarnie: false });
      return !!g;
    });
  },

  bmVals() {
    const s = this.state, set = (o) => this.setState(o), T = s.bmS, L = s.bmL, i = T ? -1 : Math.max(0, L.findIndex((w) => w.id === s.bmi)), w = T ? T.w || {} : L[i] || null, M = MIARY(), N = NAZWY(), W = s.bmw;
    // Każdy podzespół porównujemy z najbliższym wcześniejszym testem tego samego urządzenia.
    const wcz = (c) => (w && w[c] && L.slice(i + 1).find((p) => taSama(w, p, c))) || null;
    const KROK = { jeden: $t('Procesor: jeden wątek'), wiele: $t('Procesor: wszystkie wątki'), ram: $t('Pamięć RAM'), gpu: $t('Karta graficzna'), plik: $t('Dysk: przygotowanie pliku'), so: $t('Dysk: odczyt ciągły'), sz: $t('Dysk: zapis ciągły'), lo: $t('Dysk: odczyt losowy'), lz: $t('Dysk: zapis losowy') };
    const sek = W.reduce((a, c) => a + { cpu: 50, ram: 18, gpu: 10, dysk: 30 }[c], 0), pob = Math.round((s.bmM.cpu || 0) * !!W.includes('cpu') + (W.includes('ram') || W.includes('gpu') ? s.bmM.ram || 0 : 0) + (s.bmM.dysk || 0) * !!W.includes('dysk'));
    const zajety = !T && (s.jobs.some((j) => j.stan === 'trwa') || s.pr.cpu > 30), G = this.gp('bmz', $t('Zapisz do pliku'), $t('Zapisuję'), $t('Zapisano'));
    const wiersz = (c) => {
      const p = wcz(c), on = W.includes(c), teraz = T && T.czesc === c && T.pobrano == null, zle = !!(w && w.bl && w.bl[c]);
      return {
        k: c, n: N[c], o: this.bmOpis(w, c) || ' ', oc: zle ? 'var(--org)' : 'var(--ga0)', kc: KOL[c], cpu: c === 'cpu', ram: c === 'ram', gpu: c === 'gpu', dys: c === 'dysk',
        on: on ? 'true' : 'false', z: on ? 1 : 0, bc: on ? 'var(--ac)' : 'var(--g5a)', bg: on ? 'var(--ac)' : 'transparent', kr: on || !T ? 1 : .45, zaz: () => !T && set({ bmw: CZ.filter((x) => (x === c ? !on : W.includes(x))) }),
        wyb: c === 'dysk' && !T && s.dyski.length > 1, tr: !!teraz, kol: c === 'ram' ? 3 : 2,
        // Pod listą dysków nazwa jest potrzebna tylko wtedy, gdy wynik dotyczy innego dysku niż wybrany.
        oj: c !== 'dysk' || !!T || s.dyski.length < 2 || zle || !!(w && w.dysk && w.dysk.m !== s.bmd),
        m: M[c].map((m) => {
          const v = daj(w, c, m[0]), z = w && this.bmZmiana(w, p, c, m), naj = v == null ? 1 : L.filter((x) => taSama(w, x, c)).map((x) => daj(x, c, m[0])).filter((x) => x > 0).reduce((a, b) => (m[3] ? Math.min(a, b) : Math.max(a, b)), v);
          const tyt = v == null ? '' : $t`Najlepszy wynik: ${liczba(naj) + ' ' + m[2]}` + (c === 'dysk' && w.dysk[m[0] + 'i'] ? ', ' + liczba(w.dysk[m[0] + 'i']) + ' IOPS' : '');
          return { n: m[1], v: liczba(v), u: v == null ? '' : m[2], d: z ? z.t : '', dc: z ? z.c : 'var(--ga0)', t: tyt, w: v == null ? 0 : Math.max(2, (m[3] ? naj / v : v / naj) * 100), c: KOL[c] };
        }),
      };
    };
    const P = T ? null : w && CZ.map(wcz).filter(Boolean)[0];
    return { BM: {
      r: CZ.map(wiersz), dl: s.dyski.map((d) => ({ v: d.m, t: this.dyskNazwa(d) })), dv: s.bmd, ds: (bmd) => set({ bmd }),
      stoi: !T, trwa: !!T, moz: W.length ? 1 : .5, nie: W.length ? 'false' : 'true', start: () => this.bmStart(), stop: () => wolaj('benchmark_przerwij'),
      t: T ? (T.pobrano != null || !T.krok ? $t('Pobieram programy testujące') : KROK[T.krok]) : !W.length ? $t('Zaznacz, co mam zmierzyć') : $t`Test potrwa około ${sek < 55 ? sek + ' s' : Math.round(sek / 60) + ' min'}`,
      o: T ? $t('Nie używaj teraz komputera, a wynik będzie dokładniejszy.') : s.bmB ? $t('Podłącz ładowarkę. Na baterii laptop pracuje wolniej.') : zajety ? $t('Komputer jest teraz zajęty, więc wynik może być zaniżony.') : pob ? $t`Zamknij gry i ciężkie programy. Za pierwszym razem pobiorę ${pob} MB programów testujących.` : $t('Zamknij gry i ciężkie programy, żeby wynik był dokładny.'),
      oc: !T && (s.bmB || zajety) ? 'var(--org)' : 'var(--ga0)', e: s.bmE,
      p: T ? Math.floor(T.pobrano ?? T.proc ?? 0) + '%' : '', pw: T ? 100 - Math.min(100, T.pobrano ?? T.proc ?? 0) : 100,
      h: L.map((x, k) => { const on = !T && k === i, u = s.bmu === x.id; return { id: x.id, n: kiedy(x.id, true), o: (CZ.every((c) => x[c]) ? $t('Wszystkie podzespoły') : CZ.filter((c) => x[c]).map((c) => N[c]).join(', ')) + (x.bat ? ', ' + $t('na baterii') : ''), on: on ? 'true' : 'false', b: on ? 'var(--g26)' : 'transparent', go: () => !T && set({ bmi: x.id, bmu: null }), u: u ? $t('Na pewno?') : '', uz: !u, ut: u, us: () => (u ? this.bmUsun(x.id) : set({ bmu: x.id })), ua: $t`Usuń wynik: ${kiedy(x.id, true)}` }; }),
      h0: !L.length, hs: P ? $t`Zmiany liczę od wyniku: ${kiedy(P.id, true)}` : L.length ? $t('Po drugim teście zobaczysz tu porównanie.') : '',
      zj: !T && !!w, zap: () => this.bmPlik(w, P), zt: G.l,
    } };
  },
};
