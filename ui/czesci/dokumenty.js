// Ekran Dokumenty: czytnik DOCX, DOC, ODT, RTF, PDF, TXT i Markdown.
import { wolaj, adresPliku, blad } from '../most.js';
import { kiedy, nazwa } from './liczby.js';
import { $t } from './jezyk.js';

export const ROZ = ['docx', 'doc', 'odt', 'rtf', 'pdf', 'txt', 'md', 'markdown', 'log', 'csv', 'json', 'ini', 'xml'];
const KOLOR = { DOCX: ['var(--blu2)', 'var(--tbl)'], ODT: ['var(--blu2)', 'var(--tbl)'], RTF: ['var(--vio)', 'var(--g2b)'], DOC: ['var(--stl)', 'var(--tgr)'], PDF: ['var(--cor)', 'var(--tre)'], TXT: ['var(--gd0)', 'var(--g2b)'], MD: ['var(--tea)', 'var(--tte)'] };
const LUPA = [.8, .9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const CZCIONKA = { h1: [30, 600, 36, 1.2], h2: [20, 600, 34, 1.3], h3: [17, 600, 26, 1.35], p: [16, 400, 14, 1.65], li: [16, 400, 9, 1.6], cy: [16, 400, 14, 1.65], tx: [15, 400, 2, 1.6], cd: [14.5, 400, 0, 1.7] };
const NAJ = 6000;
const roz = (p) => { const e = (nazwa(p).split('.').pop() || '').toLowerCase(); return e === 'markdown' ? 'MD' : e.toUpperCase(); };

// Wyróżnienia w wierszu Markdown zamienia na tekst i listę [od, do, rodzaj]: 1 gruby, 2 kursywa, 4 podkreślenie, 8 kod.
export function wiersz(t) {
  const f = [];
  let o = '';
  const re = /!?\[([^\]]*)\]\([^)]*\)|(\*\*|__)(.+?)\2|(`+)(.+?)\4|(?<![\w*])([*_])(?!\s)(.+?)(?<!\s)\6(?!\w)|\\([\\`*_{}[\]()#+\-.!|>])/g;
  let i = 0;
  for (const m of t.matchAll(re)) {
    o += t.slice(i, m.index);
    i = m.index + m[0].length;
    const od = o.length;
    if (m[8]) { o += m[8]; continue; }
    if (m[5]) { o += m[5]; f.push([od, o.length, 8]); continue; }
    const w = wiersz(m[1] ?? m[3] ?? m[7] ?? '');
    o += w.x;
    for (const q of w.f) f.push([q[0] + od, q[1] + od, q[2]]);
    if (m[1] === undefined || m[0][0] !== '!') f.push([od, o.length, m[1] !== undefined ? 4 : m[3] !== undefined ? 1 : 2]);
  }
  return { x: o + t.slice(i), f };
}

export const dokumenty = {
  doDef() {
    this.rdRef = (e) => { this.rd = e; };
    this.rpRef = (e) => { this.rp = e; };
    this.pdfRef = (e) => { this.pdE = e; if (!e && this.pdf) { this.pdf.zamknij(); this.pdf = null; this.dok = null; } };
    this.dok = null;
    return { dtb: 0, docs: [], dcur: null, dload: false, dpdf: false, dspis: [], dstr: 1, dhn: 0, dq: '', dhit: 0, tocI: 0, dmsg2: '', zm: 1, cpd: false };
  },
  docParse(src, zwykly) {
    const L = src.replace(/^\ufeff/, '').split(/\r?\n/), out = [];
    if (zwykly) {
      // Wiersze łączymy po sto, żeby nawet duży plik otwierał się od razu.
      for (let i = 0; i < L.length; i += 100) out.push({ k: 'tx', x: L.slice(i, i + 100).join('\n') || ' ' });
      return out;
    }
    let p = null, tb = null, kod = null;
    for (const l of L) {
      if (/^\s*(```|~~~)/.test(l)) { if (kod) { out.push({ k: 'cd', x: kod.join('\n') || ' ' }); kod = null; } else kod = []; p = tb = null; continue; }
      if (kod) { kod.push(l); continue; }
      const h = l.match(/^(#{1,6})\s+(.*?)\s*#*$/), li = l.match(/^(\s*)([-*+]|\d+[.)])\s+(?:\[( |x)\]\s+)?(.*)/i), cy = l.match(/^>\s?(.*)/);
      if (/^\s*\|/.test(l)) { const c = l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((v) => wiersz(v.trim()).x); if (c.every((v) => /^:?-+:?$/.test(v))) continue; if (!tb) out.push(tb = { k: 'tb', r: [] }); tb.r.push(c); p = null; continue; }
      tb = null;
      if (h) { out.push({ k: h[1].length === 1 ? 'h1' : h[1].length === 2 ? 'h2' : 'h3', ...wiersz(h[2]) }); p = null; }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { p = null; }
      else if (li) { out.push({ k: 'li', nr: li[3] ? (li[3] === ' ' ? '☐' : '☑') : /\d/.test(li[2]) ? li[2] : undefined, w: Math.min(3, Math.floor(li[1].length / 2)), ...wiersz(li[4]) }); p = null; }
      else if (cy) { if (p && p.k === 'cy') p.z += ' ' + cy[1].trim(); else out.push(p = { k: 'cy', z: cy[1].trim() }); }
      else if (!l.trim()) p = null;
      else if (p && p.k === 'p') p.z += ' ' + l.trim();
      else out.push(p = { k: 'p', z: l.trim() });
    }
    if (kod) out.push({ k: 'cd', x: kod.join('\n') });
    return out.map((b) => (b.z === undefined ? b : { k: b.k, ...wiersz(b.z) })).filter((b) => b.k === 'tb' || b.x.trim());
  },

  /* ---------- otwieranie ---------- */
  doWejscie() {
    const s = this.state;
    if (s.docs.length) this.setState({ docs: [...s.docs].sort((a, b) => b.t - a.t) });
    if (this.docNast) { const p = this.docNast; this.docNast = null; return this.docOtworz(p); }
    if (s.dcur && this.dok) return;
    const p = s.dcur || (s.docs[0] && [...s.docs].sort((a, b) => b.t - a.t)[0].p);
    if (p) this.docOtworz(p, true);
  },
  docPlik(f) {
    if (!ROZ.includes(roz(f.p).toLowerCase()) && !/\.md$/i.test(f.n)) return this.setState({ dmsg2: $t('Tego formatu nie da się tu otworzyć') });
    this.docOtworz(f.p);
  },
  docWybierz() { wolaj('wybierz', { co: 'plik', rozszerzenia: ROZ }).then((l) => l[0] && this.docPlik(l[0])); },
  async docOtworz(p, samo) {
    if (this.state.scr !== 'doc' || !this.rd) { this.docNast = p; return; }
    if (this.state.dcur === p && !this.state.dload && this.dok && this.dok.p === p) return;
    const nr = (this.doNr = (this.doNr || 0) + 1), ex = roz(p);
    if (this.pdf) { this.pdf.zamknij(); this.pdf = null; }
    this.setState({ dcur: p, dload: true, dpdf: false, dspis: [], dstr: 1, dhn: 0, dq: '', dhit: 0, tocI: 0, dmsg2: '' });
    this.rd.scrollTop = 0;
    if (this.rp) this.rp.style.transform = 'scaleX(0)';
    try {
      let b = [], spis = [];
      if (ex === 'PDF') {
        if (!(await wolaj('plik_do_podgladu', { plik: p }))) throw $t('Nie znaleziono tego pliku');
        const m = await (this.pdM = this.pdM || import(new URL('./pdf.js', import.meta.url).href));
        if (nr !== this.doNr || !this.pdE) return;
        const x = await m.otworzPdf(adresPliku(p), this.rd, this.pdE, { skala: this.state.zm, ciemny: this.state.pdark === true });
        if (nr !== this.doNr) return x.zamknij();
        this.pdf = x;
        spis = await x.spis();
      } else {
        const d = await wolaj('dokument', { plik: p });
        if (nr !== this.doNr) return;
        b = d.tekst != null ? this.docParse(d.tekst, ex !== 'MD') : d.b;
        if (!b.length) b = [{ k: 'p', x: $t('Ten dokument jest pusty.') }];
      }
      if (nr !== this.doNr) return;
      this.dok = { p, b: b.slice(0, NAJ), ex };
      this.setState((s) => ({ dload: false, dpdf: ex === 'PDF', dspis: spis, dmsg2: b.length > NAJ ? $t('Długi dokument, widać jego początek') : '', docs: this.docDopisz(s.docs, p, ex, samo) }));
    } catch (e) {
      if (nr !== this.doNr) return;
      const t = typeof e === 'string' ? e : $t('Nie udało się otworzyć tego pliku'), brak = /nie znaleziono/i.test(t);
      this.dok = null;
      this.setState((s) => ({ dload: false, dcur: null, dmsg2: samo && brak ? '' : t, docs: brak ? s.docs.filter((d) => d.p !== p) : s.docs }));
    }
  },
  docDopisz(l, p, ex, samo) {
    const j = l.findIndex((d) => d.p === p), n = { p, n: nazwa(p), ex, t: samo && j >= 0 ? l[j].t : Date.now() };
    return j >= 0 ? l.map((d, i) => (i === j ? n : d)) : [n, ...l].slice(0, 20);
  },

  /* ---------- poruszanie się po treści ---------- */
  docTo(el) {
    const r = this.rd; if (!r || !el) return;
    r.scrollTo({ top: Math.max(0, r.scrollTop + el.getBoundingClientRect().top - r.getBoundingClientRect().top - 60), behavior: this.spokoj() ? 'auto' : 'smooth' });
  },
  docScroll() {
    const r = this.rd; if (!r) return;
    const mx = r.scrollHeight - r.clientHeight, s = this.state;
    if (this.rp) this.rp.style.transform = `scaleX(${mx > 4 ? Math.min(1, r.scrollTop / mx) : 0})`;
    if (this.pdf) {
      const n = this.pdf.strona();
      let i = 0;
      s.dspis.forEach((x, k) => { if (x.nr <= n) i = k; });
      if (n !== s.dstr || (i !== s.tocI && Date.now() > (this.tl || 0))) this.setState({ dstr: n, tocI: Date.now() > (this.tl || 0) ? i : s.tocI });
      return;
    }
    const top = r.getBoundingClientRect().top, hs = this.tocB || [];
    let i = 0;
    hs.forEach((b, k) => { const e = r.querySelector('[data-b="' + b + '"]'); if (e && e.getBoundingClientRect().top - top < 110) i = k; });
    if (mx > 4 && r.scrollTop >= mx - 3) i = Math.max(i, hs.length - 1);
    if (i !== s.tocI && Date.now() > (this.tl || 0)) this.setState({ tocI: i });
  },
  docSzukaj(t) {
    this.setState({ dq: t, dhit: 0 });
    if (this.pdf) {
      clearTimeout(this.dsT);
      const f = this.pdf;
      this.dsT = setTimeout(() => f.szukaj(t).then((n) => { if (n === null || this.pdf !== f) return; this.setState({ dhn: n, dhit: 0 }); if (n) f.pokaz(0); }), 200);
    } else if (t.trim()) this.docWynik(0);
  },
  docWynik(k) {
    this.setState({ dhit: k });
    if (this.pdf) this.pdf.pokaz(k);
    else this.later(() => this.docTo(this.rd && this.rd.querySelector('[data-hit="' + k + '"]')), 30);
  },
  docZoom(z) {
    if (z === this.state.zm) return;
    this.setState({ zm: z });
    if (this.pdf) this.pdf.powieksz(z);
  },
  async docKopiuj() {
    const D = this.dok; if (!D) return;
    const x = this.pdf ? await this.pdf.tekst() : D.b.map((b) => (b.k === 'tb' ? b.r.map((r) => r.join('\t')).join('\n') : (b.nr ? b.nr + ' ' : '') + (b.x || ''))).join('\n');
    wolaj('schowek', { tekst: x }).then(() => { this.setState({ cpd: true }); this.later(() => this.setState({ cpd: false }), 1500); }).catch((e) => this.setState({ dmsg2: blad(e) }));
  },

  // Dwie zakładki: czytanie i PDF. W tle liczymy tylko tę, którą widać.
  dtUstaw(dtb) { if (dtb !== this.state.dtb) this.setState((s) => ({ dtb, zv: s.zv + 1 }), () => (dtb ? this.zWejscie() : this.doWejscie())); },
  docVals() {
    const t = this.state.dtb, X = { dtbl: this.pick([$t('Czytanie'), $t('PDF')], t, (i) => this.dtUstaw(i)), dtbX: t * 116, dczy: !t, dsub: t ? $t('Oryginalne pliki zostają bez zmian') : 'DOCX, DOC, ODT, RTF, PDF, TXT, Markdown' };
    return t ? X : { ...X, ...this.docCzyt() };
  },
  docCzyt() {
    const s = this.state, sw = this.sw, D = this.dok && this.dok.p === s.dcur ? this.dok : null, di = s.docs.findIndex((d) => d.p === s.dcur), q = s.dq.trim().toLowerCase(), pdf = s.dpdf && !s.dload, dark = s.dpdf ? s.pdark === true : this.pdk();
    const pg = dark ? { bg: '#1d1d1d', fg: '#e9e9e9', ln: '#3a3a3a', sk: '#2d2d2d', nt: '#33291a', th: '#262626', kd: '#2b2b2b' } : { bg: '#fbfbfa', fg: '#1c1c1c', ln: '#d5d5d2', sk: '#e6e6e3', nt: '#fbecd0', th: '#f0f0ed', kd: '#ececea' };
    let n = 0;
    // Dzieli tekst w miejscach, gdzie zmienia się wyróżnienie albo zaczyna się szukane słowo.
    const seg = (x, f) => {
      const w = [], c = new Set([0, x.length]);
      if (q) { const l = x.toLowerCase(); for (let j = l.indexOf(q); j >= 0; j = l.indexOf(q, j + q.length)) { w.push([j, j + q.length, n++]); c.add(j); c.add(j + q.length); } }
      for (const [a, b] of f || []) { c.add(a); c.add(Math.min(b, x.length)); }
      const P = [...c].sort((a, b) => a - b), o = [];
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], h = w.find((y) => a >= y[0] && a < y[1]), z = (f || []).reduce((m, y) => (a >= y[0] && a < y[1] ? m | y[2] : m), 0), t = h && h[2] === s.dhit;
        o.push({ x: x.slice(a, P[i + 1]), h: h && a === h[0] ? String(h[2]) : '', b: h ? (t ? '#ffb347' : dark ? '#5d4a1e' : '#ffe9a8') : z & 8 ? pg.kd : 'transparent', c: h ? (t || !dark ? '#1c1c1c' : '#fff3d1') : 'inherit', w: z & 1 ? 600 : 'inherit', i: z & 2 ? 'italic' : 'inherit', u: z & 4 ? 'underline' : 'none' });
      }
      return o.length ? o : [{ x: '', h: '', b: 'transparent', c: 'inherit', w: 'inherit', i: 'inherit', u: 'none' }];
    };
    const mono = "Consolas, 'Cascadia Mono', monospace", B = D && !s.dpdf && !s.dload ? D.b : [];
    const blocks = B.map((b, i) => b.k === 'im' ? { i, txt: false, tab: false, img: true, mt: 18, src: b.src }
      : b.k === 'tb' ? { i, txt: false, tab: true, img: false, mt: 18, rows: b.r.map((r, k) => ({ fw: k ? 400 : 600, bg: k ? 'transparent' : pg.th, bt: k ? '1px solid ' + pg.ln : '0', cs: r.map((c) => ({ sg: seg(c) })) })) }
      : { i, txt: true, tab: false, img: false, sg: seg(b.x || '', b.f), fs: CZCIONKA[b.k][0], fw: CZCIONKA[b.k][1], mt: i ? (b.k === 'cd' ? 16 : CZCIONKA[b.k][2]) : 0, lh: CZCIONKA[b.k][3], ff: b.k === 'tx' || b.k === 'cd' ? mono : 'inherit', pl: b.k === 'li' ? 6 + (b.w || 0) * 22 : b.k === 'cd' || b.k === 'cy' ? 16 : 0, dot: b.k === 'li' && !b.nr ? 'block' : 'none', nrd: b.nr ? 'block' : 'none', nr: b.nr || '', bl: b.k === 'cy' ? '3px solid ' + pg.ln : '0' });
    const heads = B.map((b, i) => ({ ...b, i })).filter((b) => ['h1', 'h2', 'h3'].includes(b.k)); this.tocB = heads.map((b) => b.i);
    const hits = s.dpdf ? s.dhn : n, zi = LUPA.indexOf(s.zm), plynnie = !this.spokoj(), hit = Math.min(s.dhit, Math.max(0, hits - 1));
    const spis = pdf ? s.dspis.map((x, k) => ({ t: x.t, h: x.poz ? 2 : 1, go: () => this.pdf && this.pdf.naStrone(x.nr, plynnie), k })) : heads.map((b) => ({ t: b.x, h: b.k === 'h1' ? 1 : b.k === 'h2' ? 2 : 3, go: () => this.docTo(this.rd && this.rd.querySelector('[data-b="' + b.i + '"]')) }));
    return {
      dn: s.dcur ? nazwa(s.dcur) : $t('Nie otwarto żadnego dokumentu'), dold: D && D.ex === 'DOC' && !s.dload ? 'block' : 'none', dload: s.dload, dready: !s.dload, blocks, pg, rcl: 'pz', dy: Math.max(0, di) * 66, dyo: di >= 0 ? 1 : 0, dmsg2: s.dmsg2,
      dpp: pdf || !s.dcur ? 'none' : 'block', dpd: s.dpdf ? 'block' : 'none', dpe: s.dcur ? 'none' : 'grid', dbar: s.dcur && !s.dload ? 1 : .4, pdfRef: this.pdfRef,
      dlist: s.docs.map((d) => ({ key: d.p, n: d.n, ex: d.ex.slice(0, 4), m: kiedy(d.t), c: (KOLOR[d.ex] || KOLOR.TXT)[0], bg: (KOLOR[d.ex] || KOLOR.TXT)[1], on: d.p === s.dcur ? 'true' : 'false', go: () => this.docOtworz(d.p) })), dlo: s.docs.length ? 'none' : 'block',
      toc: spis.map((b, k) => ({ t: b.t, c: k === s.tocI ? 'var(--gff)' : 'var(--ga0)', w: k === s.tocI ? 600 : 400, pl: b.h * 10 + 2, go: () => { this.tl = Date.now() + 900; this.setState({ tocI: k }); b.go(); } })), too: spis.length ? 1 : 0, toy: Math.min(s.tocI, Math.max(0, spis.length - 1)) * 38,
      tocn: s.dload || !s.dcur ? '' : pdf ? $t`Strona ${s.dstr} z ${this.pdf ? this.pdf.ile : 1}` : spis.length ? '' : $t('Ten plik nie ma nagłówków.'), tocm: spis.length ? 14 : 0,
      dq: s.dq, dhc: q ? (hits ? $t`${hit + 1} z ${hits}` : 'brak') : '', dho: hits ? 1 : .35, setDq: (e) => this.docSzukaj(e.target.value), dcv: s.dq ? 'visible' : 'hidden', dclr: () => this.docSzukaj(''), dnext: () => { if (hits) this.docWynik((hit + 1) % hits); },
      dkey: (e) => { if (e.key === 'Enter' && hits) this.docWynik((hit + (e.shiftKey ? hits - 1 : 1)) % hits); if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.docSzukaj(''); } },
      zm: s.zm, zt: Math.round(s.zm * 100) + '%', zin: () => this.docZoom(LUPA[Math.min(LUPA.length - 1, zi + 1)]), zout: () => this.docZoom(LUPA[Math.max(0, zi - 1)]), zrst: () => this.docZoom(1),
      t0: sw(dark), t1: sw(!dark), thl: dark ? $t('Jasna strona') : $t('Ciemna strona'), pth: () => { this.setState({ pdark: !dark }); if (this.pdf) this.pdf.ciemny(!dark); },
      c0: sw(!s.cpd), c1: sw(s.cpd), dcopy: () => this.docKopiuj(),
      rdRef: this.rdRef, rpRef: this.rpRef, rscroll: () => this.docScroll(),
      dzc: 'b dz', dzb: s.over ? 'var(--org)' : 'var(--g4a)', dzg: s.over ? 'var(--tor)' : 'transparent', dzs: s.over ? 'scale(1.15) translateY(-3px)' : 'scale(1) translateY(0px)', dopen: () => this.docWybierz(), dopn: s.over ? $t('Upuść tutaj') : $t('Otwórz dokument'),
    };
  },
};
