// Zapisuje nieruchome obrazy teł do ui/obrazy/: podgląd motywu na liście i zapas, gdy nie działa karta graficzna. Robi też ziarno.
// Potrzebne: npm i playwright. Uruchom: node narzedzia/tla.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const ui = fileURLToPath(new URL('../ui/', import.meta.url));
const r = await build({
  stdin: { resolveDir: ui, contents: `import { tlo, TLA } from './czesci/tlo.js';
    window.obrazy = async () => {
      const w = {};
      for (const k in TLA) {
        const c = document.createElement('canvas'); c.style.cssText = 'display:block;width:1600px;height:900px'; document.body.replaceChildren(c);
        const a = { ...tlo, thk: () => k, tryb: 2, state: {}, spokoj: () => true, budz() {} };
        a.tlRef(c); a.tlDraw(0, true); w['tlo-' + k] = c.toDataURL('image/webp', .92); a.tlRef(null);
      }
      const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128;
      const d = g.createImageData(128, 128);
      for (let i = 0; i < d.data.length; i += 4) { const n = Math.random() * 2 - 1; d.data.fill(n > 0 ? 255 : 0, i, i + 3); d.data[i + 3] = Math.abs(n) ** 1.5 * (n > 0 ? 24 : 60); }
      g.putImageData(d, 0, 0); w.ziarno = c.toDataURL('image/webp', .9);
      return w;
    };` },
  bundle: true, write: false, format: 'iife',
});
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--enable-unsafe-swiftshader'] });
const s = await b.newPage({ viewport: { width: 1600, height: 900 } });
s.on('console', (m) => console.log(m.text()));
await s.setContent('<body style="margin:0"></body>');
await s.addScriptTag({ content: r.outputFiles[0].text });
for (const [n, u] of Object.entries(await s.evaluate(() => window.obrazy()))) { const x = Buffer.from(u.split(',')[1], 'base64'); writeFileSync(`${ui}obrazy/${n}.webp`, x); console.log(n, (x.length / 1024).toFixed(1) + ' KB'); }
await b.close();
