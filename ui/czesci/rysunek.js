// Rysowanie po zrzucie: strzałki, ramki, linie, tekst i zamazywanie. Wszystkie miary są w pikselach obrazu.
export const CZCIONKA = "'Inter Variable', 'Segoe UI', sans-serif";
export const pudlo = (r) => ({ x: Math.min(r.x, r.x + r.w), y: Math.min(r.y, r.y + r.h), w: Math.abs(r.w), h: Math.abs(r.h) });
const nowe = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export function strzalka(g, e) {
  const { x, y, w, h, s } = e, dl = Math.hypot(w, h);
  if (dl < 1) return;
  const gl = Math.min(dl, s * 4.6), a = Math.atan2(h, w), sz = gl * .46, kx = x + w, ky = y + h, c = Math.cos(a), n = Math.sin(a), p = (u, v) => [kx - u * c - v * n, ky - u * n + v * c];
  // Trzon zwęża się ku początkowi, a grot jest częścią tego samego kształtu.
  g.beginPath();
  g.moveTo(x - n * s * .22, y + c * s * .22);
  g.lineTo(...p(gl * .82, s * .5)); g.lineTo(...p(gl, sz)); g.lineTo(kx, ky); g.lineTo(...p(gl, -sz)); g.lineTo(...p(gl * .82, -s * .5));
  g.lineTo(x + n * s * .22, y - c * s * .22);
  g.closePath();
  g.fill();
}

// Fragment pod spodem zamienia się w kilka dużych plam z domieszką przypadku, a dopiero one się rozmywają.
// Szczegółów nie ma więc w wyniku, zamiast tylko nie być widocznych.
export function plamy(w, h) { const b = Math.max(12, Math.min(64, Math.min(w, h) / 2.5)); return [Math.max(1, Math.round(w / b)), Math.max(1, Math.round(h / b))]; }
function plama(g, e, tlo, x, y, w, h) {
  const [n, m] = plamy(w, h);
  // Mała kopia powstaje w kilku krokach, żeby każda plama była średnią całego swojego kawałka.
  let z = nowe(Math.min(w, n * 16), Math.min(h, m * 16)), q = z.getContext('2d');
  q.imageSmoothingQuality = 'high';
  for (const c of [tlo, g.canvas]) q.drawImage(c, x, y, w, h, 0, 0, z.width, z.height);
  while (z.width > n || z.height > m) {
    const d = nowe(Math.max(n, z.width >> 1), Math.max(m, z.height >> 1)), k = d.getContext('2d');
    k.imageSmoothingQuality = 'high';
    k.drawImage(z, 0, 0, d.width, d.height);
    z = d; q = k;
  }
  const o = q.getImageData(0, 0, n, m);
  let l = e.los;
  for (let i = 0; i < o.data.length; i += 4) {
    l = Math.imul(l ^ l >>> 15, 0x2c1b3c6d) + 0x6d2b79f5 | 0;
    const los = ((l >>> 8) % 31) - 15;
    for (let j = 0; j < 3; j++) o.data[i + j] = Math.round((o.data[i + j] + los) / 12) * 12;
    o.data[i + 3] = 255;
  }
  q.putImageData(o, 0, 0);
  return z;
}
// Plama liczy się od nowa tylko wtedy, gdy zmieniło się coś pod nią.
const gotowe = new WeakMap();
export function zamaz(g, e, tlo, pod = []) {
  const r = pudlo(e), x = Math.max(0, Math.round(r.x)), y = Math.max(0, Math.round(r.y)), w = Math.min(g.canvas.width, Math.round(r.x + r.w)) - x, h = Math.min(g.canvas.height, Math.round(r.y + r.h)) - y;
  if (w < 2 || h < 2) return;
  let c = gotowe.get(e);
  if (!c || c.pod.length !== pod.length || c.pod.some((q, i) => q !== pod[i])) gotowe.set(e, c = { pod, z: plama(g, e, tlo, x, y, w, h) });
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(c.z, x, y, w, h);
}

export const wys = (e) => e.s * 5.2; // wielkość liter
const wiersz = (e) => wys(e) * 1.25;
export function wymiarTekstu(g, e) {
  g.font = `600 ${wys(e)}px ${CZCIONKA}`;
  const l = e.t.split('\n');
  return { w: Math.max(...l.map((t) => g.measureText(t).width)), h: l.length * wiersz(e) };
}
function tekst(g, e, jasny) {
  g.font = `600 ${wys(e)}px ${CZCIONKA}`;
  g.textBaseline = 'middle';
  // Obwódka w przeciwnym odcieniu, żeby napis było widać na każdym tle.
  g.strokeStyle = jasny(e.c) ? 'rgba(0,0,0,.72)' : 'rgba(255,255,255,.92)';
  g.lineWidth = wys(e) * .2;
  e.t.split('\n').forEach((t, i) => { const y = e.y + wiersz(e) * (i + .5); g.strokeText(t, e.x, y); g.fillText(t, e.x, y); });
}

export function rysuj(g, lista, tlo, jasny) {
  lista.forEach((e, i) => {
    g.save();
    g.fillStyle = g.strokeStyle = e.c;
    g.lineWidth = e.s;
    g.lineCap = g.lineJoin = 'round';
    if (e.r === 'strz') { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = e.s * .8; strzalka(g, e); }
    if (e.r === 'ram') { const r = pudlo(e); g.beginPath(); g.roundRect(r.x, r.y, r.w, r.h, Math.min(e.s * 1.2, r.w / 2, r.h / 2)); g.stroke(); }
    if (e.r === 'olo') {
      const p = e.p;
      g.beginPath(); g.moveTo(...p[0]);
      for (let i = 1; i < p.length - 1; i++) g.quadraticCurveTo(...p[i], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2);
      g.lineTo(...p.at(-1)); g.stroke();
    }
    if (e.r === 'tek') tekst(g, e, jasny);
    if (e.r === 'zam') zamaz(g, e, tlo, lista.slice(0, i));
    g.restore();
  });
}

/* ---------- trafianie i przesuwanie ---------- */
const odOdcinka = (px, py, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], d = dx * dx + dy * dy, t = d ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / d)) : 0; return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); };
export function granice(g, e) {
  if (e.r === 'tek') return { x: e.x, y: e.y, ...wymiarTekstu(g, e) };
  if (e.r === 'olo') { const x = e.p.map((q) => q[0]), y = e.p.map((q) => q[1]), a = Math.min(...x), b = Math.min(...y); return { x: a, y: b, w: Math.max(...x) - a, h: Math.max(...y) - b }; }
  return pudlo(e);
}
export function trafiony(g, lista, x, y, luz) {
  for (let i = lista.length - 1; i >= 0; i--) {
    const e = lista[i], l = luz + e.s / 2, r = granice(g, e), w = x > r.x - l && x < r.x + r.w + l && y > r.y - l && y < r.y + r.h + l;
    if (!w) continue;
    if (e.r === 'tek' || e.r === 'zam') return i;
    if (e.r === 'strz' && odOdcinka(x, y, [e.x, e.y], [e.x + e.w, e.y + e.h]) < l + e.s) return i;
    if (e.r === 'olo' && e.p.some((q, j) => odOdcinka(x, y, q, e.p[Math.max(0, j - 1)]) < l)) return i;
    if (e.r === 'ram' && !(x > r.x + l && x < r.x + r.w - l && y > r.y + l && y < r.y + r.h - l)) return i;
  }
  return -1;
}
export const przesun = (e, x, y) => (e.r === 'olo' ? { ...e, p: e.p.map((q) => [q[0] + x, q[1] + y]) } : { ...e, x: e.x + x, y: e.y + y });
