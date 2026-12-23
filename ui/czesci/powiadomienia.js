// Dzwonek w pasku okna: lista tego, co się wydarzyło.
import { kiedy } from './liczby.js';
import { L } from './lucide.js';
import { $t, tx } from './jezyk.js';

const RODZAJ = {
  dl: ['var(--blu)', L['download'], 'dl'],
  con: ['var(--tea)', L['refresh-cw'], 'con'],
  edi: ['var(--cor)', L['scissors'], 'edi'],
  nag: ['var(--cor)', L['video'], 'ekr'],
  cal: ['var(--pin)', L['calendar-days'], 'org'],
  clk: ['var(--lim)', L['alarm-clock'], 'org'],
  dsk: ['var(--org)', L['hard-drive'], 'res'],
  cpu: ['var(--blu)', L['cpu'], 'res'],
  aut: ['var(--lim)', L['folder-cog'], 'too'],
  zle: ['var(--red)', L['circle-alert'], 'dl'],
};

export const powiadomienia = {
  ncDef() { return { nco: false, ncq: 0, ncl: [] }; },
  ncAdd(k, n, s, p, t = Date.now()) { this.setState((q) => ({ ncl: [{ id: 'p' + Date.now() + Math.random(), k, n, s, p, t, u: 1 }, ...q.ncl.filter((x) => !x.out)].slice(0, 40), ncq: q.ncq + 1 })); },
  ncVals() {
    // Część wpisów przyszła z programu w Rust gotowym polskim zdaniem.
    const s = this.state, set = (o) => this.setState(o), un = s.ncl.filter((x) => x.u && !x.out).length, L = s.ncl.filter((x) => !x.out);
    const up = (f) => this.setState((q) => ({ ncl: q.ncl.map(f) })), drop = () => this.later(() => this.setState((q) => ({ ncl: q.ncl.filter((x) => !x.out) })), 520);
    return {
      nca: un ? $t`Powiadomienia, nieprzeczytane: ${un}` : $t('Powiadomienia'), ncx: s.nco ? 'true' : 'false', ncT: () => set({ nco: !s.nco, um: false }), nck: s.ncq ? 'bl' + s.ncq % 2 : '', nco: un ? 1 : 0, nct: un ? 'scale(1)' : 'scale(.4)', ncn: un > 9 ? '9+' : un || '',
      ncpo: s.nco ? 1 : 0, ncpv: s.nco ? 'visible' : 'hidden', ncpt: s.nco ? 'translateY(0px) scale(1)' : 'translateY(-8px) scale(.97)', ncr: () => up((x) => ({ ...x, u: 0 })), ncrd: un ? 'flex' : 'none', nce: s.ncl.length ? 'none' : 'flex', ncf: L.length ? 'flex' : 'none', ncc: () => { up((x) => ({ ...x, out: 1, u: 0 })); drop(); },
      ncs: !s.nco ? [] : s.ncl.map((x, i) => {
        const n = tx(x.n), o = tx(x.s);
        const r = RODZAJ[x.k] || RODZAJ.zle;
        return {
          id: x.id, n, s: x.k === 'zle' || x.k === 'dsk' ? o : x.k === 'cpu' || x.k === 'aut' ? [o, kiedy(x.t, true)].filter(Boolean).join(', ') : o + ' ' + kiedy(x.t, true), c: r[0], i: r[1], u: x.u && !x.out ? 1 : 0, h: x.out ? 0 : 70, o: x.out ? 0 : 1, t: x.out ? 'translateX(46px)' : 'translateX(0px)', dl: x.out ? Math.min(i, 5) * 32 : 0,
          rm: () => { up((q) => (q.id === x.id ? { ...q, out: 1, u: 0 } : q)); drop(); },
          go: () => { up((q) => (q.id === x.id ? { ...q, u: 0 } : q)); set({ nco: false }); if (x.p) return this.pokaz(x.p, true); if (x.k === 'clk') return this.doNarz(2); if (x.k === 'aut') return this.doNarz(14); if (x.k === 'nag') return this.doNarz(9); if (x.k === 'cal') return this.idzDo('org', { oct: 0 }); this.nav(r[2]); if (x.k === 'dsk') set({ rsel: 3, rtb: 1 }); if (x.k === 'cpu') set({ rtb: 0, mgo: 'c', mgd: true }); },
        };
      }),
    };
  },
};
