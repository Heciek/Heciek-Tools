// Ikony z zestawu Lucide (https://lucide.dev, licencja ISC) jako pojedyncze ścieżki.
// node narzedzia/ikony.mjs <rozpakowany pakiet lucide-static> [nazwa…]
// Z nazwami: wypisuje ścieżki do wklejenia w szablon. Bez nazw: tworzy od nowa ui/czesci/lucide.js z nazw użytych w kodzie.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const l = (n) => String(+(+n).toFixed(3));
const kolo = (x, y, r, s = r) => `M${l(x - r)} ${l(y)}a${l(r)} ${l(s)} 0 1 0 ${l(2 * r)} 0a${l(r)} ${l(s)} 0 1 0 ${l(-2 * r)} 0z`;
const NA = {
  // Małe „m” na początku liczy się od końca poprzedniej ścieżki, więc przy łączeniu musi być duże.
  path: (a) => a.d.replace(/^m\s*(-?\d*\.?\d+)[\s,]*(-?\d*\.?\d+)(.*)$/s, (_, x, y, r) => `M${x} ${y}` + (/^[\s,]*[-\d.]/.test(r) ? 'l' : '') + r.trim()),
  line: (a) => `M${a.x1} ${a.y1}L${a.x2} ${a.y2}`,
  circle: (a) => kolo(+a.cx, +a.cy, +a.r),
  ellipse: (a) => kolo(+a.cx, +a.cy, +a.rx, +a.ry),
  polyline: (a) => 'M' + a.points.trim(),
  polygon: (a) => 'M' + a.points.trim() + 'z',
  rect: (a) => {
    const x = +(a.x || 0), y = +(a.y || 0), w = +a.width, h = +a.height, r = Math.min(+(a.rx ?? a.ry ?? 0), w / 2, h / 2);
    if (!r) return `M${l(x)} ${l(y)}h${l(w)}v${l(h)}h${l(-w)}z`;
    const k = (dx, dy) => `a${l(r)} ${l(r)} 0 0 1 ${l(dx)} ${l(dy)}`;
    return `M${l(x + r)} ${l(y)}h${l(w - 2 * r)}${k(r, r)}v${l(h - 2 * r)}${k(-r, r)}h${l(2 * r - w)}${k(-r, -r)}v${l(2 * r - h)}${k(r, -r)}z`;
  },
};
export const wczytaj = (pakiet) => (n) => {
  const p = join(pakiet, 'icons', n + '.svg');
  if (!existsSync(p)) throw new Error('Nie ma ikony ' + n);
  const w = readFileSync(p, 'utf8');
  return [...w.slice(w.indexOf('<svg')).matchAll(/<(path|line|circle|ellipse|polyline|polygon|rect)\b([^>]*)>/g)].map(([, t, a]) => NA[t](Object.fromEntries([...a.matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])))).join('');
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [pakiet, ...nazwy] = process.argv.slice(2), d = wczytaj(pakiet), ui = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui');
  if (nazwy.length) for (const n of nazwy) console.log(n + '\n' + d(n));
  else {
    const pliki = [...readdirSync(ui).map((f) => join(ui, f)), ...readdirSync(join(ui, 'czesci')).map((f) => join(ui, 'czesci', f))].filter((f) => f.endsWith('.js') && !/lucide\.js$|\.gen\.js$/.test(f));
    const uzyte = new Set(pliki.flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bL\['([a-z0-9-]+)'\]/g)].map((m) => m[1])));
    writeFileSync(join(ui, 'czesci', 'lucide.js'), '// Tworzy narzedzia/ikony.mjs, nie poprawiaj ręcznie. Ikony: Lucide (https://lucide.dev), licencja ISC, © Lucide Icons and Contributors.\nexport const L = {\n'
      + [...uzyte].sort().map((n) => `  '${n}': '${d(n)}',\n`).join('') + '};\n');
    console.log(uzyte.size + ' ikon w ui/czesci/lucide.js');
  }
}
