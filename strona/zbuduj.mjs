// Strona Heciek Tools: ekrany programu działające w zwykłej przeglądarce.
// node strona/zbuduj.mjs           folder dist-strona/ do wgrania na hosting
// node strona/zbuduj.mjs --jeden   dodatkowo jeden plik HTML, który otwiera się dwuklikiem
// Kopiuje ui/ do .strona/, nakłada strona/ui i strona/zmiany.mjs, dokłada tłumaczenia i uruchamia zwykły ui/zbuduj.mjs.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, readdirSync, appendFileSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ZMIANY } from './zmiany.mjs';

const TU = dirname(fileURLToPath(import.meta.url)), BAZA = join(TU, '..'), ROB = join(BAZA, '.strona'), UI = join(ROB, 'ui'), arg = process.argv.slice(2);

function zloz(jeden) {
  rmSync(ROB, { recursive: true, force: true });
  mkdirSync(join(ROB, 'src-tauri'), { recursive: true });
  cpSync(join(BAZA, 'ui'), UI, { recursive: true });
  for (const f of ['okienko', 'mini', 'kadr', 'linijka', 'zaznacz', 'nagranie']) for (const r of ['.js', '.html']) rmSync(join(UI, f + r), { force: true });
  symlinkSync(join(BAZA, 'node_modules'), join(ROB, 'node_modules'));
  symlinkSync(join(BAZA, 'src-tauri', 'src'), join(ROB, 'src-tauri', 'src'));
  const oryginal = (p) => readFileSync(join(BAZA, 'ui', p), 'utf8');
  for (const [p, l] of Object.entries(ZMIANY)) {
    let t = readFileSync(join(UI, p), 'utf8');
    for (const [i, f] of l.entries()) try { t = f(t, oryginal); } catch (e) { throw new Error(`strona/zmiany.mjs, ${p}, zmiana ${i + 1}: ${e.message}`); }
    writeFileSync(join(UI, p), t);
  }
  cpSync(join(TU, 'ui'), UI, { recursive: true });
  cpSync(join(BAZA, 'src-tauri', 'icons', 'icon.png'), join(UI, 'ikona.png'));
  appendFileSync(join(UI, 'styl.css'), '\n' + readFileSync(join(TU, 'ui', 'strona.css'), 'utf8'));
  writeFileSync(join(UI, 'licencje.txt'), [readFileSync(join(BAZA, 'LICENCJE.md'), 'utf8'), readFileSync(join(BAZA, 'ui', 'licencja-lucide.txt'), 'utf8'), ...['@cantoo/pdf-lib/LICENSE.md', 'jsqr/LICENSE', 'fflate/LICENSE', 'pdfjs-dist/LICENSE', 'preact/LICENSE', 'libheif-js/LICENSE'].map((p) => '\n\n===== ' + p + ' =====\n\n' + readFileSync(join(BAZA, 'node_modules', p), 'utf8'))].join('\n'));
  // Zdania z rdzen.js i praca.js tłumaczy się tak samo jak zdania z Rusta.
  appendFileSync(join(UI, 'jezyki', 'rust.lista'), '\n' + readFileSync(join(TU, 'jezyki', 'zdania.lista'), 'utf8'));
  for (const f of readdirSync(join(TU, 'jezyki')).filter((f) => f.endsWith('.json'))) {
    const cel = join(UI, 'jezyki', f);
    writeFileSync(cel, JSON.stringify({ ...JSON.parse(readFileSync(cel, 'utf8')), ...JSON.parse(readFileSync(join(TU, 'jezyki', f), 'utf8')) }));
  }
  execFileSync(process.execPath, [join(UI, 'zbuduj.mjs'), ...arg, ...(jeden ? ['--jeden'] : [])], { stdio: 'inherit' });
  return join(ROB, 'dist');
}

const bezJednego = arg.filter((x) => x !== '--jeden');
if (bezJednego.length !== arg.length) {
  arg.splice(0, arg.length, ...bezJednego);
  const D = zloz(true), t = (f) => readFileSync(join(D, f), 'utf8');
  const TYPY = { '.js': 'text/javascript', '.webp': 'image/webp', '.json': 'application/json' };
  const wszystkie = [...readdirSync(D), ...readdirSync(join(D, 'jezyki')).map((f) => 'jezyki/' + f)].filter((f) => TYPY[extname(f)] && f !== 'app.js' && statSync(join(D, f)).isFile());
  const srodek = wszystkie.map((f) => `<script type="text/plain" id="z:${f}" data-typ="${TYPY[extname(f)]}">${readFileSync(join(D, f)).toString('base64')}</script>`).join('\n');
  const html = t('index.html')
    .replace(/<link rel="(preload|icon)"[^>]*>\n?/g, '')
    .replace('<link rel="stylesheet" href="./styl.css">', () => '<style>' + t('styl.css') + '</style>')
    .replace('<script type="module" src="./app.js"></script>', () => srodek + '\n<script type="module">' + t('app.js').replace(/<\/script/g, '<\\/script') + '</script>');
  mkdirSync(join(BAZA, 'dist-strona-jeden'), { recursive: true });
  writeFileSync(join(BAZA, 'dist-strona-jeden', 'Heciek Tools w przegladarce.html'), html);
  console.log('Jeden plik:', (html.length / 1048576).toFixed(1), 'MB');
}
const D = zloz(false), CEL = join(BAZA, 'dist-strona');
rmSync(CEL, { recursive: true, force: true });
cpSync(D, CEL, { recursive: true });
