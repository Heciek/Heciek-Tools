// Spis wszystkich napisów do przetłumaczenia: z szablonów HTML, z kodu JS i z programu w Rust.
// Braki wypisuje zbuduj.mjs. Z dopiskiem --braki pokazuje całą listę.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'acorn';

const TU = dirname(fileURLToPath(import.meta.url));
const JS = [TU, join(TU, 'czesci')].flatMap((k) => readdirSync(k).filter((f) => f.endsWith('.js') && !f.endsWith('.gen.js')).map((f) => join(k, f)));

function zJs(plik, klucze) {
  const idz = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(idz);
    if (!n.type) return;
    // $t('...'), znacznik N('...') i odmiana ile(n, '...', '...', '...').
    if (n.type === 'CallExpression') {
      const a = n.arguments, f = n.callee.name;
      if ((f === '$t' || f === 'N') && a[0] && a[0].type === 'Literal') klucze.add(a[0].value);
      if (f === 'ile' && a.length === 4 && a.slice(1).every((x) => x.type === 'Literal')) klucze.add(a.slice(1).map((x) => x.value).join('|'));
    }
    if (n.type === 'TaggedTemplateExpression' && n.tag.name === '$t') klucze.add(n.quasi.quasis.map((q) => q.value.cooked).reduce((a, c, i) => a + '{' + (i - 1) + '}' + c));
    for (const k in n) if (k !== 'type') idz(n[k]);
  };
  idz(parse(readFileSync(plik, 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }).body);
}

// Zdania z programu w Rust. Poznaje je po polskich znakach i typowych początkach, a te bez nich stoją w rust.lista. Sprawdzianów i dziennika błędów nie czyta.
const RUST = join(TU, '..', 'src-tauri', 'src'), NIE_NAPISY = [/^Heciek Tools/, /^nie udało się uruchomić/, /^Poznań$/, /^nieznany błąd$/, /^(wątek|katalog) /, /:$/, /^Nie znaleziono tu$/, /^plik /];
function zRust() {
  const klucze = new Set(readFileSync(join(TU, 'jezyki', 'rust.lista'), 'utf8').split('\n').filter(Boolean));
  for (const f of readdirSync(RUST).filter((f) => f.endsWith('.rs') && !f.startsWith('testy') && f !== 'dziennik.rs')) {
    const kod = readFileSync(join(RUST, f), 'utf8').split(/#\[cfg\((?:all\()?test[^\n]*\n\s*mod \w+ \{/)[0].replace(/^\s*\/\/.*$/gm, '').replace(/eprintln!\(.*$/gm, '');
    for (const [, t] of kod.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) {
      if (!/[ąćęłńóśźż]|^(Nie|W|To|Ten|Plik) /i.test(t) || NIE_NAPISY.some((r) => r.test(t))) continue;
      let i = 0;
      klucze.add(t.replace(/\{[^}]*\}/g, () => `{${i++}}`));
    }
  }
  return [...klucze];
}

export function spisz(zHtml) {
  const rust = zRust(), klucze = new Set(zHtml);
  for (const f of JS) zJs(f, klucze);
  for (const k of rust) klucze.add(k);
  return { klucze: [...klucze], rust, wzory: rust.filter((k) => /\{\d\}/.test(k)) };
}

// Powiadomienia, zasobnik i menu pod prawym przyciskiem tłumaczy sam program, więc dostaje swój wycinek słowników.
export function dlaRust({ rust }) {
  const w = {};
  for (const j of ['en', 'de', 'es', 'fr', 'ja', 'zh', 'cs']) {
    const p = join(TU, 'jezyki', j + '.json'), s = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
    w[j] = Object.fromEntries(rust.filter((k) => s[k]).map((k) => [k, s[k]]));
  }
  return JSON.stringify(w);
}

export function sprawdz({ klucze }, dev) {
  let zle = 0;
  for (const j of ['en', 'de', 'es', 'fr', 'ja', 'zh', 'cs']) {
    const p = join(TU, 'jezyki', j + '.json'), s = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {}, brak = klucze.filter((k) => !s[k]);
    const zmienne = klucze.filter((k) => s[k] && (k.match(/\{\d\}/g) || []).some((z) => !s[k].includes(z)));
    if (brak.length) console.warn(`Język ${j}: brakuje ${brak.length} z ${klucze.length}${brak.length < 40 || process.argv.includes('--braki') ? ':\n  ' + brak.join('\n  ') : ''}`);
    if (zmienne.length) console.warn(`Język ${j}: zgubiona zmienna:\n  ` + zmienne.join('\n  '));
    zle += brak.length + zmienne.length;
  }
  if (zle && !dev && !process.argv.includes('--mimo-brakow')) throw new Error('Słowniki są niepełne. Uzupełnij je w ui/jezyki/ albo dodaj --mimo-brakow');
}
