// Profil: karta użytkownika, statystyki i pierwsze kroki, a do tego kopia danych z Ustawień.
import { wolaj, blad } from '../most.js';
import { kiedy, dzRok, mcRok } from './liczby.js';
import { $t, jezyk } from './jezyk.js';

const KRAWEDZ = ['#5B9DFF', '#2FB59A', '#F0A03C', '#E66BA6', '#8A6BF0'];

const ck = (on, r) => ({ on: on ? 'true' : 'false', r, bc: on ? r === 12 ? 'var(--tea)' : 'var(--ac)' : 'var(--g5a)', bg: on ? r === 12 ? 'var(--tea)' : 'var(--ac)' : 'transparent', ds: on ? 0 : 24 });

export const profil = {
  prDef() { return { prt: 0, avn: '', avg: 0, avp: '', hcn: 0, pxo: [true, true, true, true, true, true, true], pxs: 0, pxd: 0, pdh: false, pxi: null }; },
  // Zapisuje wybrane części danych do pliku, który można wczytać na innym komputerze.
  async prKopia() {
    const s = this.state, G = this.constructor.grupy(), o = s.pxo, z = (g) => Object.fromEntries(G[g].map((k) => [k, s[k]])), d = {};
    if (o[0]) for (const g of ['ust', 'pulpit', 'profil', 'narzedzia', 'pogoda', 'siec', 'start', 'nagrywanie', 'zrzuty', 'benchmarkWybor']) d[g] = z(g);
    if (o[0]) d.mini = s.mi;
    if (o[1] || o[2]) d.organizer = { ...(o[1] ? { evs: s.evs, tks: s.tks } : {}), ...(o[2] ? { nts: s.nts, onc: s.onc } : {}) };
    if (o[3]) d.powiadomienia = z('powiadomienia');
    if (o[4]) d.statystyki = { dni: this.stt };
    if (o[5]) d.kolory = z('kolory');
    if (o[6]) d.benchmark = (await wolaj('benchmark_stan')).lista;
    const t = JSON.stringify({ aplikacja: 'Heciek Tools', wersja: this.wersja, zapisano: new Date().toISOString(), dane: d });
    return wolaj('zapisz_jako', { nazwa: 'heciek-kopia-' + this.dA(0) + '.json', tresc: t, binarnie: false });
  },
  // Najpierw pokazuje, co jest w kopii. Obecne dane zmieniają się dopiero po potwierdzeniu.
  async prWczytaj(plik) {
    try {
      const j = JSON.parse(await wolaj('czytaj_tekst', { plik }));
      if (j.aplikacja !== 'Heciek Tools' || !j.dane || typeof j.dane !== 'object') throw 0;
      const d = j.dane, o = d.organizer || {}, n = (l) => (Array.isArray(l) ? l.length : 0), L = [];
      if (d.ust) L.push($t('ustawienia i motyw'));
      if (o.evs || o.tks) L.push($t`kalendarz i zadania (${n(o.evs) + n(o.tks)})`);
      if (o.nts) L.push($t`notatki (${o.nts.filter((z) => z.n || z.b).length})`);
      if (d.powiadomienia) L.push($t('powiadomienia'));
      if (d.statystyki) L.push($t('statystyki'));
      if (d.kolory) L.push($t`kolory i palety (${n(d.kolory.kh) + n(d.kolory.kp)})`);
      if (n(d.benchmark)) L.push($t`wyniki benchmarku (${n(d.benchmark)})`);
      if (!L.length) throw 0;
      this.setState({ pxi: { j, t: $t`Kopia z ${dzRok(new Date(j.zapisano))}`, l: L.join(', ') } });
    } catch (e) { this.sayZle($t('To nie jest kopia danych z Heciek Tools')); }
  },
  async prPrzywroc() {
    const x = this.state.pxi, j = x && x.j;
    if (!j || this.pxR) return;
    this.pxR = true;
    try {
      const G = this.constructor.grupy(), d = {};
      // Bierzemy tylko znane pola, a resztę zostawiamy taką, jaka jest teraz.
      for (const g in G) if (j.dane[g]) { d[g] = Object.fromEntries(G[g].map((k) => [k, this.state[k]])); for (const k of G[g]) if (j.dane[g][k] !== undefined) d[g][k] = j.dane[g][k]; }
      // Na innym komputerze folderów z kopii może nie być. Wtedy zostają te, które działają tutaj.
      if (d.ust) for (const k of ['folder', 'folder2', 'cia']) if (d.ust[k] && d.ust[k] !== this.state[k] && !(await wolaj('pliki', { sciezki: [d.ust[k]] })).length) d.ust[k] = this.state[k];
      if (j.dane.mini) d.mini = j.dane.mini;
      if (j.dane.statystyki && j.dane.statystyki.dni) d.statystyki = { dni: j.dane.statystyki.dni };
      // Wyniki z kopii dochodzą do tych, które już tu są.
      if (Array.isArray(j.dane.benchmark)) {
        const l = [...(await wolaj('benchmark_stan')).lista, ...j.dane.benchmark.filter((w) => w && w.id)];
        d.benchmark = l.filter((w, i) => l.findIndex((x) => x.id === w.id) === i).sort((a, b) => b.id - a.id).slice(0, 50);
      }
      await this.bezZapisu();
      await wolaj('przywroc_dane', { dane: d });
      location.reload();
    } catch (e) { this.pxR = false; this.sayZle($t('Nie udało się wczytać kopii')); }
  },
  async prUsun() { await this.bezZapisu(); if (this.state.aut) await wolaj('autostart', { wlacz: false }).catch(() => {}); await wolaj('usun_dane'); location.reload(); },
  // Zatrzymuje zapisy czekające w kolejce, żeby nie nadpisały nowych danych.
  async bezZapisu() { for (const g in this.zp) clearTimeout(this.zp[g]); this.zp = {}; this.zapisz = this.stZapisz = () => {}; },

  // Rysuje przód karty jako obraz PNG.
  async prObraz(X) {
    const c = document.createElement('canvas'), W = 900, H = 1260, g = c.getContext('2d'), s = this.state; c.width = W; c.height = H;
    const kol = KRAWEDZ[s.avg], tlo = g.createLinearGradient(0, 0, W, H); tlo.addColorStop(0, '#20242e'); tlo.addColorStop(1, '#101216');
    g.beginPath(); g.roundRect(0, 0, W, H, 56); g.clip(); g.fillStyle = tlo; g.fillRect(0, 0, W, H);
    const p = g.createRadialGradient(W * 0.8, 0, 0, W * 0.8, 0, 900); p.addColorStop(0, kol + '88'); p.addColorStop(1, kol + '00'); g.fillStyle = p; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.font = '600 34px "Inter Variable", Segoe UI, sans-serif'; g.fillText('Heciek Tools', 64, 104);
    const r = 150, x = W / 2, y = 430; g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
    if (s.avp) { const o = new Image(); o.src = s.avp; await o.decode(); g.drawImage(o, x - r, y - r, 2 * r, 2 * r); } else { const q = g.createLinearGradient(x - r, y - r, x + r, y + r); q.addColorStop(0, kol); q.addColorStop(1, '#d6dcf0'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 130px "Inter Variable", Segoe UI, sans-serif'; g.fillText((s.avn.trim() || 'U')[0].toUpperCase(), x, y + 8); }
    g.restore(); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#ffffff'; g.font = '700 74px "Inter Variable", Segoe UI, sans-serif'; g.fillText(s.avn.trim() || $t('Użytkownik'), x, 700, W - 120); g.fillStyle = '#b9c0cf'; g.font = '400 32px "Inter Variable", Segoe UI, sans-serif'; g.fillText(X.hcod, x, 760);
    g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(64, 960, W - 128, 2);
    [[X.hst0, $t('aktywnych dni')], [X.hst1, $t('pobrań')], [X.hst2, $t('dni z rzędu')]].forEach(([a, b], i) => { const q = 64 + (W - 128) / 6 * (2 * i + 1); g.fillStyle = '#ffffff'; g.font = '700 72px "Inter Variable", Segoe UI, sans-serif'; g.fillText(String(a), q, 1080); g.fillStyle = '#b9c0cf'; g.font = '400 28px "Inter Variable", Segoe UI, sans-serif'; g.fillText(b, q, 1130); });
    const p2 = await wolaj('zapisz_jako', { nazwa: 'karta-heciek-tools.png', tresc: c.toDataURL('image/png').split(',')[1], binarnie: true }); if (p2) this.say($t('Zapisano kartę'));
  },
  hcSet(x, y, on) { const e = this.hcE; if (!e) return; e.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); e.style.setProperty('--my', (y * 100).toFixed(1) + '%'); e.style.setProperty('--rx', ((.5 - y) * 22).toFixed(2) + 'deg'); e.style.setProperty('--ry', ((x - .5) * 26).toFixed(2) + 'deg'); e.style.setProperty('--fo', on ? 1 : .35); },
  prVals() {
    const s = this.state, set = (o) => this.setState(o), X = this.stVals(), D1 = new Date(s.od || Date.now()), od = $t`Z nami od ${jezyk === 'pl' ? dzRok(D1).replace(/^\d+ /, '') : /en|de/.test(jezyk) ? mcRok(D1) : mcRok(D1).toLowerCase()}`; const Y = this.stY, ps = ['', '', '', '', ''], tw = this.stD(0).w; let dl = 0; for (let i = 0; i < 365; i++) dl += this.stD(i).d;
    if (this.hcK !== this.stYk) { this.hcK = this.stYk; for (let i = 0; i < 15 * 7 + tw + 1; i++) { const x = this.stD(i), c = 15 - Math.floor((i + 6 - tw) / 7), l = x.m === 0 ? 0 : x.m < 25 ? 1 : x.m < 50 ? 2 : x.m < 90 ? 3 : 4; ps[l] += 'M' + (c * 15.7 + 1) + ' ' + (x.w * 15.7 + 4) + 'h7a3 3 0 013 3v4a3 3 0 01-3 3h-4a3 3 0 01-3-3v-4a3 3 0 013-3z'; } this.hcP = ps; }
    const go = (scr, o) => () => this.idzDo(scr, o), D = [[$t('Ustaw nazwę i avatar'), s.avn.trim().length > 0, () => { const e = document.querySelector('#pravn'); if (e) e.focus({ preventScroll: true }); }], [$t('Pobierz pierwszy plik'), dl > 0, go('dl'), 'dl'], [$t('Wybierz motyw'), !!s.thc, go('set', { se: 1 })], [$t('Dodaj coś do kalendarza'), s.evs.length > 0, go('org'), 'org'], [$t('Zapisz kopię danych'), !!s.pxd, () => this.idzDo('set', { se: 8 })]].filter((d) => !d[3] || this.widac(d[3])), dn = D.filter((d) => d[1]).length;
    return { ...X, hcRef: this.hcR = this.hcR || ((e) => { this.hcE = e; }), hcm: (e) => { if (s.ani === false) return; const b = e.currentTarget.getBoundingClientRect(); this.hcSet((e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height, 1); }, hcl: () => this.hcSet(.5, .5, 0), hcf: () => set({ hcn: s.hcn + 1 }), hcr: s.hcn * 180, hcal: s.hcn % 2 ? $t('Tył karty, pokaż przód') : $t('Karta użytkownika, pokaż tył'), hcg: KRAWEDZ[s.avg] || KRAWEDZ[0], hst0: Y.act, hst1: dl, hst2: Y.mr, hcw: this.hcP.map((d, i) => ({ d, o: [.12, .32, .52, .74, 1][i] })), hcod: od, hcsv: () => this.prObraz({ hst0: Y.act, hst1: dl, hst2: Y.mr, hcod: od }).catch((e) => this.sayZle(blad(e))), avrd: s.avp ? 'flex' : 'none',
      prtl: this.pick([$t('Profil'), $t('Statystyki')], s.prt, (prt) => set({ prt })), prtX: s.prt * 116, prt0: !s.prt, prt1: !!s.prt, prsub: s.prt ? $t('Liczone tylko na tym komputerze') : $t('Wszystko zostaje na tym komputerze'),
      pst: dn === D.length ? $t('Wszystko gotowe') : $t`${dn} z ${D.length}`, psq: D.map((d) => ({ n: d[0], ...ck(d[1], 12), w: d[1] ? 100 : 0, c: d[1] ? 'var(--ga0)' : 'var(--gf5)', st: d[1] ? 100 : 0, go: d[2] })) };
  },
  // Kopia i usuwanie danych, dział w Ustawieniach.
  kopVals() {
    const s = this.state, set = (o) => this.setState(o);
    const PX = [[$t('Ustawienia i motyw'), ''], [$t('Kalendarz i zadania'), s.evs.length + s.tks.length + ''], [$t('Notatki'), s.nts.filter((z) => z.n || z.b).length + ''], [$t('Powiadomienia'), s.ncl.length + ''], [$t('Statystyki'), Object.keys(this.stt).length + ''], [$t('Kolory i palety'), s.kh.length + s.kp.length + ''], [$t('Wyniki benchmarku'), s.bmL.length + '']], n = s.pxo.filter(Boolean).length;
    const run = async () => { if (s.pxs) return; if (!n) return this.say($t('Zaznacz, co zapisać w kopii')); set({ pxs: 1 }); let p = null; try { p = await this.prKopia(); } catch (e) { this.sayZle(blad(e)); } if (!p) return set({ pxs: 0 }); set({ pxs: 2, pxd: Date.now() }); this.later(() => set({ pxs: 0 }), 1800); };
    const dd = () => { set({ pdh: true }); clearTimeout(this.pdT); this.pdT = setTimeout(() => this.prUsun(), 1200); };
    return {
      pxi: !!s.pxi, pxn: !s.pxi, pxit: s.pxi ? s.pxi.t : '', pxil: s.pxi ? s.pxi.l : '', pxiT: () => this.prPrzywroc(), pxiN: () => set({ pxi: null }),
      pxl: s.pxd ? $t`Ostatnia: ${kiedy(s.pxd, true)}` : $t('Jeszcze nie zapisano'), pxs: PX.map((p, i) => ({ n: p[0], v: p[1], ...ck(s.pxo[i], 8), go: () => set({ pxo: s.pxo.map((v, j) => j === i ? !v : v) }) })), pxgo: run, pxb: s.pxs === 1 ? 1 : 0, pxbk: s.pxs === 1 ? 'pxf' : '', pxtk: 'd' + s.pxs % 2, pxt: s.pxs === 1 ? $t('Zapisywanie') : s.pxs === 2 ? $t('Gotowe') : $t('Eksportuj'), pxim: () => wolaj('wybierz', { co: 'plik', rozszerzenia: ['json'] }).then((l) => l[0] && this.prWczytaj(l[0].p)),
      pdd: dd, pdu: () => { clearTimeout(this.pdT); if (this.state.pdh) set({ pdh: false }); }, pdk1: (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); dd(); } }, pds: s.pdh ? 'scale(.98)' : 'scale(1)', pdc: s.pdh ? 'hf1' : 'hf0', pdx: s.pdh ? 1 : 0, pdt: s.pdh ? $t('Trzymaj dalej') : $t('Przytrzymaj, aby usunąć'),
    };
  },
};
