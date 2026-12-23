// Składa interfejs: szablony HTML -> funkcje Preact, a potem pakuje wszystko do dist/.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { spisz, sprawdz, dlaRust } from './slownik.mjs';

const TU = dirname(fileURLToPath(import.meta.url));
const DIST = join(TU, '..', 'dist');
const dev = process.argv.includes('--dev');
// Zmniejszony tak jak wydanie, ale z dostępem do aplikacji dla narzedzia/pomiar.
const pomiar = process.argv.includes('--pomiar');
// Znaczniki, za którymi stoi własny składnik, a nie element strony.
const SKLADOWE = { wybor: 'Wybor', paleta: 'Paleta', zgloszenie: 'Zgloszenie' };
const PUSTE = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source']);

/* ---------- czytanie szablonu ---------- */
function czytaj(src) {
  const korzen = { tag: '', attrs: [], dzieci: [] };
  const stos = [korzen];
  let i = 0;
  const tekst = (t) => {
    if (t && !(/^\s*$/.test(t) && t.includes('\n'))) stos.at(-1).dzieci.push({ tekst: t });
  };
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) {
      tekst(src.slice(i));
      break;
    }
    tekst(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) {
      i = src.indexOf('-->', lt) + 3;
      continue;
    }
    if (src[lt + 1] === '/') {
      const gt = src.indexOf('>', lt);
      const tag = src.slice(lt + 2, gt).trim();
      const w = stos.pop();
      if (w.tag !== tag) throw new Error(`Zły znacznik </${tag}>, otwarty był <${w.tag}>, przy: ${src.slice(lt - 90, lt + 20)}`);
      i = gt + 1;
      continue;
    }
    const m = /^<([a-zA-Z][\w-]*)/.exec(src.slice(lt, lt + 60));
    if (!m) {
      tekst('<');
      i = lt + 1;
      continue;
    }
    let p = lt + m[0].length;
    const w = { tag: m[1], attrs: [], dzieci: [] };
    for (;;) {
      while (/\s/.test(src[p])) p++;
      if (src[p] === '>' || src.startsWith('/>', p)) break;
      const a = /^[^\s=>/]+/.exec(src.slice(p, p + 80))[0];
      p += a.length;
      let v = true;
      if (src[p] === '=') {
        p++;
        const q = src[p];
        if (q === '"' || q === "'") {
          const e = src.indexOf(q, p + 1);
          v = src.slice(p + 1, e);
          p = e + 1;
        } else {
          v = /^[^\s>]+/.exec(src.slice(p))[0];
          p += v.length;
        }
      }
      w.attrs.push([a, v]);
    }
    const sam = src[p] === '/';
    i = p + (sam ? 2 : 1);
    stos.at(-1).dzieci.push(w);
    if (!sam && !PUSTE.has(w.tag)) stos.push(w);
  }
  if (stos.length > 1) throw new Error(`Niezamknięty znacznik <${stos.at(-1).tag}>`);
  return korzen.dzieci;
}

/* ---------- zamiana na kod ---------- */
const ENC = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const enc = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#\d+);/g, (_, e) => ENC[e] ?? String.fromCharCode(+e.slice(1)));

function sciezka(e, zakres) {
  const [g, ...r] = e.trim().split('.');
  if (g === 'true' || g === 'false') return g;
  return (zakres.has(g) ? '$' + g : 'v.' + g) + r.map((x) => '?.' + x).join('');
}

// Napisy, które ktoś czyta albo słyszy: treść i te atrybuty.
const CZYTANE = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'aria-roledescription', 'aria-valuetext']);
const zHtml = new Set();
function napis(s, zakres) {
  const cz = s.split(/\{\{\s*(.*?)\s*\}\}/), stale = cz.filter((_, i) => i % 2 === 0).join('');
  if (!/\p{L}{2}|^\p{L}$/u.test(enc(stale))) return wart(s, zakres);
  const [, przed, srodek, po] = /^(\s*)([^]*?)(\s*)$/.exec(enc(cz.map((c, i) => (i % 2 ? `{${(i - 1) / 2}}` : c)).join('')));
  zHtml.add(srodek);
  const w = cz.filter((_, i) => i % 2).map((c) => ',T(' + sciezka(c, zakres) + ')').join('');
  return [[przed && JSON.stringify(przed), `$t(${JSON.stringify(srodek)}${w})`, po && JSON.stringify(po)].filter(Boolean).join('+'), cz.length === 1];
}

// Zwraca [kod, czyStałe].
function wart(s, zakres) {
  const cz = s.split(/\{\{\s*(.*?)\s*\}\}/);
  if (cz.length === 1) return [JSON.stringify(enc(s)), true];
  if (cz.length === 3 && !cz[0] && !cz[2]) return [sciezka(cz[1], zakres), false];
  const kod = cz.map((c, i) => (i % 2 ? `T(${sciezka(c, zakres)})` : JSON.stringify(enc(c)))).filter((c) => c !== '""');
  return [kod.join('+'), false];
}

function styl(s, zakres) {
  const pola = new Map();
  const cz = [];
  let stale = true;
  let gl = 0;
  let ost = 0;
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === '(' || c === '{') gl++;
    else if (c === ')' || c === '}') gl--;
    else if ((c === ';' && !gl) || i === s.length) {
      cz.push(s.slice(ost, i));
      ost = i + 1;
    }
  }
  for (const d of cz) {
    const k = d.indexOf(':');
    if (k < 0) continue;
    const n = d.slice(0, k).trim();
    const [kod, st] = wart(d.slice(k + 1).trim(), zakres);
    if (!st) stale = false;
    pola.delete(n);
    pola.set(n, st || kod.includes('+') ? kod : `T(${kod})`);
  }
  return ['{' + [...pola].map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(',') + '}', stale];
}

// Fragmenty bez zmiennych powstają raz na język, dzięki temu odświeżanie ekranu jest lżejsze.
const stale = [];
const mapa = new Map();
function wynies(kod) {
  if (!kod.startsWith('h(')) return kod;
  if (!mapa.has(kod)) {
    const n = mapa.size;
    mapa.set(kod, `_${n}()`);
    stale.push(`const _${n}=()=>S[${n}]||(S[${n}]=${kod});`);
  }
  return mapa.get(kod);
}

// Duży fragment, którego często nie widać, na przykład cały ekran, dostaje własną funkcję.
// Przeglądarka tłumaczy ją na kod maszynowy dopiero przy pierwszym pokazaniu, więc program szybciej startuje.
const DUZY = 3000;
const osobne = [];
function osobno(kod) {
  osobne.push(`const E${osobne.length}=(v)=>${kod};`);
  return `E${osobne.length - 1}(v)`;
}

// Klasy wynikające z wyglądu elementu. Skiny, które zmieniają kształty, a nie tylko kolory, łapią się właśnie za nie:
// pri główny przycisk, pil przycisk o małym zaokrągleniu, seg przełącznik, tor pasek postępu, slup słupek, wys okienko nad ekranem.
function role(w, A) {
  const s = typeof A.style === 'string' ? A.style : '', r = [], px = (n) => { const m = [...s.matchAll(new RegExp('(?:^|; )' + n + ': (\\d+)px', 'g'))].at(-1); return m ? +m[1] : 0; };
  if (w.tag === 'button') {
    if (s.includes('background: var(--ac)')) r.push('pri');
    if (/^b( |$)/.test(A.class || '') && px('height') >= 32 && px('height') <= 56 && px('border-radius') >= 8 && px('border-radius') <= 15) r.push('pil');
  }
  if (s.includes('background: var(--g10); border-radius: 10px; padding: 3px')) r.push('seg');
  if (px('height') === 6 && s.includes('overflow: hidden') && /background: var\(--g\w\w\)/.test(s)) r.push('tor');
  if (w.dzieci.some((d) => d.attrs && d.attrs.some(([n, v]) => n === 'class' && v === 'vh'))) r.push('slup');
  if (s.includes('var(--shd)') && !A.class?.includes('p ')) r.push('wys');
  return r.join(' ');
}

function wezel(w, zakres) {
  if (w.tekst !== undefined) return napis(w.tekst, zakres);
  const A = Object.fromEntries(w.attrs);
  if (w.tag === 'sc-if') {
    const kod = lista(w.dzieci, zakres, true);
    return [`(${wart(A.value, zakres)[0]})?${zakres.size || kod.length < DUZY ? kod : osobno(kod)}:null`, false];
  }
  if (w.tag === 'sc-for') {
    const z = new Set(zakres).add(A.as);
    const klucz = A.key ? sciezka(A.key.replace(/[{}]/g, ''), z) : '$i';
    return [`L(${wart(A.list, zakres)[0]}).map(($${A.as},$i)=>h(F,{key:${klucz}},${lista(w.dzieci, z, false)}))`, false];
  }
  const rola = role(w, A);
  if (rola) {
    const k = w.attrs.find((a) => a[0] === 'class');
    if (k) k[1] += ' ' + rola;
    else w.attrs.push(['class', rola]);
  }
  let st = true;
  const pr = [];
  for (const [nazwa, v] of w.attrs) {
    if (nazwa.startsWith('hint-')) continue;
    if (nazwa === 'style') {
      const [k, s] = styl(v, zakres);
      st &&= s;
      pr.push('style:' + k);
      continue;
    }
    if (v === true) {
      pr.push(JSON.stringify(nazwa) + ':true');
      continue;
    }
    const pisane = w.tag === 'textarea' || (w.tag === 'input' && !['file', 'checkbox', 'radio'].includes(A.type));
    const [k, s] = CZYTANE.has(nazwa) ? napis(v, zakres) : wart(v, zakres);
    st &&= s;
    pr.push(JSON.stringify(nazwa === 'onChange' && pisane ? 'onInput' : nazwa) + ':' + k);
  }
  const d = w.dzieci.map((x) => wezel(x, zakres));
  for (const x of d) st &&= x[1];
  const kody = d.map((x) => (x[1] ? wynies(x[0]) : x[0]));
  return [`h(${SKLADOWE[w.tag] || JSON.stringify(w.tag)},{${pr.join(',')}}${kody.length ? ',' + kody.join(',') : ''})`, st];
}

function lista(dzieci, zakres, fragment) {
  const k = dzieci.map((x) => {
    const [c, s] = wezel(x, zakres);
    return s ? wynies(c) : c;
  });
  if (!k.length) return 'null';
  if (k.length === 1) return k[0];
  return fragment ? `h(F,null,${k.join(',')})` : k.join(',');
}

let src = readFileSync(join(TU, 'szablon.html'), 'utf8');
// Ekrany mogą zawierać wspólne kawałki, np. wiersz kolejki.
const wstaw = (t) => t.replace(/<!-- ekran: ([\w-]+) -->/g, (_, n) => wstaw(readFileSync(join(TU, 'ekrany', n + '.html'), 'utf8')));
src = wstaw(src);
const cialo = lista(czytaj(src).filter((x) => x.tekst === undefined || x.tekst.trim()), new Set(), true);
writeFileSync(
  join(TU, 'widok.gen.js'),
  `// Plik tworzony automatycznie przez zbuduj.mjs. Nie edytuj.
import { h, Fragment as F } from 'preact';
import { $t, naJezyk } from './czesci/jezyk.js';
import { Wybor } from './czesci/wybor.js';
import { Paleta } from './czesci/paleta.js';
import { Zgloszenie } from './czesci/zgloszenie.js';
let S=[];naJezyk(()=>{S=[];});
const T=(x)=>x==null||x===false||x===true?'':''+x,L=(x)=>x||[];
${stale.join('\n')}
${osobne.join('\n')}
export const widok=(v)=>${cialo};
`,
);

/* ---------- języki ---------- */
const spis = spisz(zHtml);
writeFileSync(join(TU, 'czesci', 'wzory.gen.js'), `// Plik tworzony automatycznie przez zbuduj.mjs. Nie edytuj.\nexport const WZORY = ${JSON.stringify(spis.wzory)};\n`);
writeFileSync(join(TU, '..', 'src-tauri', 'jezyki.gen.json'), dlaRust(spis));
sprawdz(spis, dev);

/* ---------- pakowanie ---------- */
mkdirSync(join(DIST, 'jezyki'), { recursive: true });
for (const f of readdirSync(join(TU, 'jezyki'))) if (f.endsWith('.json')) writeFileSync(join(DIST, 'jezyki', f), JSON.stringify(JSON.parse(readFileSync(join(TU, 'jezyki', f), 'utf8'))));
if (existsSync(join(TU, 'zasoby'))) for (const f of readdirSync(join(TU, 'zasoby'))) copyFileSync(join(TU, 'zasoby', f), join(DIST, f));
for (const f of ['index.html', 'linijka.html', 'okienko.html', 'zaznacz.html', 'nagranie.html', 'mini.html', 'kadr.html', 'licencja-lucide.txt']) if (existsSync(join(TU, f))) copyFileSync(join(TU, f), join(DIST, f));
for (const f of readdirSync(join(TU, 'obrazy'))) if (f.startsWith('jez-')) copyFileSync(join(TU, 'obrazy', f), join(DIST, f));
const PDF = join(TU, '../node_modules/pdfjs-dist');
for (const [z, d] of [['legacy/build/pdf.worker.min.mjs', 'pdf.worker.js'], ['wasm/openjpeg.wasm', 'openjpeg.wasm'], ['wasm/jbig2.wasm', 'jbig2.wasm'], ['wasm/qcms_bg.wasm', 'qcms_bg.wasm'], ['standard_fonts/FoxitSymbol.pfb', 'FoxitSymbol.pfb'], ['standard_fonts/FoxitDingbats.pfb', 'FoxitDingbats.pfb']]) copyFileSync(join(PDF, z), join(DIST, d));
const wejscia = { styl: join(TU, 'styl.css'), 'okienko-styl': join(TU, 'okienko-styl.css'), 'mini-styl': join(TU, 'mini-styl.css') };
for (const n of ['app', 'pdf', 'linijka', 'okienko', 'zaznacz', 'nagranie', 'mini', 'kadr']) if (existsSync(join(TU, n + '.js'))) wejscia[n] = join(TU, n + '.js');
const r = await build({
  entryPoints: wejscia,
  bundle: true,
  format: 'esm',
  target: 'chrome120',
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  outdir: DIST,
  loader: { '.woff2': 'file', '.webp': 'file' },
  assetNames: '[name]',
  legalComments: 'none',
  metafile: true,
  define: { DEV: String(dev || pomiar) },
});
for (const [k, o] of Object.entries(r.metafile.outputs)) console.log(k.split('/').pop().padEnd(44), (o.bytes / 1024).toFixed(1) + ' KB');
