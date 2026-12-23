// Mierzy interfejs w Chromium: start, pamięć, liczbę elementów i pracę procesora na każdym ekranie.
// To te same silniki, których używa WebView2, ale bez części w Rust i z grafiką liczoną programowo, więc liczby służą do porównań, a nie jako wynik z prawdziwego komputera.
// Uruchom: node narzedzia/pomiar/zmierz.mjs [folder dist] [--start|--ekrany] [--motyw=7]
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const TU = fileURLToPath(new URL('.', import.meta.url));
const wez = createRequire(process.env.PLAYWRIGHT || import.meta.url), { chromium } = wez('playwright');
const arg = process.argv.slice(2), opcja = (n, d) => { const a = arg.find((x) => x.startsWith('--' + n)); return a ? a.split('=')[1] ?? true : d; };
export const TYPY = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

export function serwer(dist) {
  return new Promise((q) => { const s = createServer((z, o) => { const p = join(dist, decodeURIComponent(z.url.split('?')[0])); if (!existsSync(p)) { o.writeHead(404); return o.end(); } o.writeHead(200, { 'content-type': TYPY[extname(p)] || 'application/octet-stream' }); o.end(readFileSync(p)); }).listen(0, '127.0.0.1', () => q({ adres: `http://127.0.0.1:${s.address().port}/`, stop: () => s.close() })); });
}
export const dane = (motyw = 0, inne = {}) => ({ ust: { thm: motyw, ...inne.ust }, start: { witany: true, od: 1 }, ...inne.dane });
export const przegladarka = () => chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] });
export async function otworz(b, adres, p = {}, plik = 'index.html', okno = { width: 1480, height: 972 }) {
  const k = await b.newContext({ viewport: okno }), s = await k.newPage();
  s.bledy = [];
  s.on('pageerror', (e) => s.bledy.push(String(e))); s.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && s.bledy.push(m.text()));
  await s.addInitScript('window.__POMIAR=' + JSON.stringify(p) + ';' + readFileSync(join(TU, 'udawany.js'), 'utf8'));
  const c = await k.newCDPSession(s);
  await c.send('Performance.enable');
  await s.goto(adres + plik);
  await s.waitForFunction(() => window.__gotowe);
  return { s, c, k };
}
const metryki = async (c) => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];

export const EKRANY = [['home'], ['dl'], ['con'], ['edi'], ['doc'], ['ekr'], ['res'], ['res', 1], ['int'], ['org'], ['wea'], ['too'], ['pro'], ['set'], ['abo']];
export const NAZWY = { home: 'Pulpit', dl: 'Pobieranie', con: 'Konwersja', edi: 'Edycja', doc: 'Dokumenty', ekr: 'Ekran', res: 'Komputer', int: 'Internet', org: 'Organizer', wea: 'Pogoda', too: 'Narzędzia', pro: 'Profil', set: 'Ustawienia', abo: 'O projekcie' };

async function start(b, adres, motyw, dlawienie) {
  const w = [];
  for (let i = 0; i < 7; i++) {
    const k = await b.newContext({ viewport: { width: 1480, height: 972 } }), s = await k.newPage(), c = await k.newCDPSession(s);
    await s.addInitScript('window.__POMIAR=' + JSON.stringify({ dane: dane(motyw) }) + ';' + readFileSync(join(TU, 'udawany.js'), 'utf8'));
    await c.send('Performance.enable'); await c.send('Emulation.setCPUThrottlingRate', { rate: dlawienie });
    await s.goto(adres + 'index.html'); await s.waitForFunction(() => window.__gotowe);
    const g = await s.evaluate(() => window.__gotowe), m = await metryki(c);
    await s.waitForTimeout(500); await c.send('HeapProfiler.collectGarbage');
    const p = await metryki(c);
    w.push({ gotowe: g, skrypt: m.ScriptDuration * 1e3, uklad: (m.LayoutDuration + m.RecalcStyleDuration) * 1e3, zadania: m.TaskDuration * 1e3, sterta: p.JSHeapUsedSize / 1048576, elementy: p.Nodes });
    await k.close();
  }
  return Object.fromEntries(Object.keys(w[0]).map((k) => [k, +med(w.map((x) => x[k])).toFixed(1)]));
}

if (resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const S = await serwer(resolve(arg.find((a) => !a.startsWith('--')) || join(TU, '../../dist'))), b = await przegladarka(), motyw = +opcja('motyw', 0), SEK = +opcja('sek', 4);
  if (!opcja('ekrany')) console.log('start', JSON.stringify(await start(b, S.adres, motyw, +opcja('dlawienie', 1))));
  if (!opcja('start')) {
    const { s, c } = await otworz(b, S.adres, { dane: dane(motyw), pogoda: +opcja('pogoda', 2) });
    // Tak jak w programie: pomiar co sekundę dociera tylko do ekranów, które go potrzebują.
    await s.evaluate(() => { setInterval(() => window.__probka(), 1000); });
const klik = async (e, rtb) => { await s.evaluate((e) => window.A.nav(e), e); if (rtb !== undefined) await s.evaluate((r) => window.A.rtUstaw(r), rtb); };
    // --czesc=1/2 mierzy tylko co drugi ekran, dzięki temu dwa pomiary mogą iść obok siebie.
    const [nr, ile] = String(opcja('czesc', '1/1')).split('/').map(Number);
    for (const [e, rtb] of EKRANY.filter((_, i) => i % ile === nr - 1)) {
      await klik(e, rtb); await s.waitForTimeout(1800);
      const a = await metryki(c); await s.waitForTimeout(SEK * 1000); const z = await metryki(c);
      const ms = (k) => ((z[k] - a[k]) * 1000 / SEK);
      await c.send('HeapProfiler.collectGarbage'); const p = await metryki(c);
      console.log((NAZWY[e] + (rtb ? ' wykresy' : '')).padEnd(18), JSON.stringify({ praca_ms_na_s: +ms('TaskDuration').toFixed(1), skrypt: +ms('ScriptDuration').toFixed(1), styl_uklad: +(ms('LayoutDuration') + ms('RecalcStyleDuration')).toFixed(1), sterta_MB: +(p.JSHeapUsedSize / 1048576).toFixed(1), elementy: p.Nodes }));
    }
    if (s.bledy.length) console.log('BŁĘDY', s.bledy.slice(0, 5));
  }
  await b.close(); S.stop();
}
