// Robotnik: PDF, obrazy, kody QR i ZIP. Liczy poza ekranem, więc strona się nie zacina.
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRawStream, PDFNumber, PDFRef, PDFBool, decodePDFRawStream } from '@cantoo/pdf-lib';
import jsQR from 'jsqr';
import { zipSync } from 'fflate';

const bajty = async (f) => new Uint8Array(await f.arrayBuffer());
const Nz = (x) => PDFName.of(x);

/* ---------- PDF ---------- */
async function otworz({ n, f }) {
  let d;
  try { d = await PDFDocument.load(await bajty(f), { updateMetadata: false }); } catch (e) {
    throw /encrypt|password/i.test(e.name + e.message) ? `Plik ${n} jest chroniony hasłem` : `Nie udało się odczytać pliku ${n}`;
  }
  let stron = 0;
  try { stron = d.getPageCount(); } catch { throw `Nie udało się odczytać pliku ${n}`; }
  if (!stron) throw `W pliku ${n} nie ma stron`;
  return d;
}
const bez = (n) => n.replace(/\.pdf$/i, '');
async function strony(d, numery) {
  const w = await PDFDocument.create({ updateMetadata: false });
  for (const s of await w.copyPages(d, numery)) w.addPage(s);
  return w.save();
}
const PDF = {
  async pdf_strony({ pliki }) {
    const w = [];
    for (const x of pliki) try { w.push({ n: (await otworz(x)).getPageCount() }); } catch (e) { if (typeof e !== 'string') throw e; w.push({ n: 0, blad: e }); }
    return w;
  },
  async pdf_polacz({ pliki }) {
    const w = await PDFDocument.create({ updateMetadata: false });
    let przed = 0;
    for (const x of pliki) {
      const d = await otworz(x);
      przed += x.f.size;
      for (const s of await w.copyPages(d, d.getPageIndices())) w.addPage(s);
    }
    const b = await w.save();
    return { pliki: [{ n: bez(pliki[0].n) + '-1.pdf', b }], przed, po: b.length };
  },
  async pdf_podziel({ n, f, grupy }) {
    const d = await otworz({ n, f }), pliki = [];
    for (const g of grupy) {
      const ciag = g.every((x, i) => !i || x === g[i - 1] + 1);
      pliki.push({ n: bez(n) + ' ' + (ciag ? (g.length > 1 ? g[0] + '-' + g.at(-1) : g[0]) : g.slice(0, 8).join(',')) + '.pdf', b: await strony(d, g.map((x) => x - 1)) });
    }
    return { pliki, przed: f.size, po: pliki.reduce((a, x) => a + x.b.length, 0) };
  },
  async pdf_zmniejsz({ n, f, poziom }, postep) {
    const d = await otworz({ n, f }), [dpi, jakosc] = [[220, .85], [150, .74], [96, .58]][poziom] || [150, .74], obrazy = [...obrazyPdf(d)];
    for (const [i, [ref, cale]] of obrazy.entries()) {
      postep(i / obrazy.length * .9);
      const nowy = await lzejszy(d, ref, cale * dpi, jakosc).catch(() => null);
      if (nowy) d.context.assign(ref, nowy);
    }
    for (const s of d.getPages()) { s.node.delete(Nz('Thumb')); s.node.delete(Nz('PieceInfo')); }
    postep(.94);
    // Przepisanie stron do nowego dokumentu zostawia za sobą to, z czego nic nie korzysta. Formularz i zakładki by przy tym zginęły, więc wtedy zostaje oryginalny układ.
    const kat = d.catalog, prosty = !['AcroForm', 'Outlines', 'StructTreeRoot', 'Names', 'Dests', 'PageLabels', 'OCProperties'].some((k) => kat.has(Nz(k)));
    const b = prosty ? await strony(d, d.getPageIndices()) : await d.save();
    if (b.length > f.size * .97) return { pliki: [], przed: f.size, po: f.size, bez_zmian: true };
    return { pliki: [{ n: bez(n) + ' mniejszy.pdf', b }], przed: f.size, po: b.length, bez_zmian: false };
  },
};

// Obrazy i dłuższy bok największej strony, na której leżą, w calach. Tak samo liczy pdfy.rs.
function obrazyPdf(d) {
  const w = new Map(), wez = (x) => d.context.lookup(x);
  const idz = (zas, cale, byly, gleb) => {
    const xo = zas instanceof PDFDict && wez(zas.get(Nz('XObject')));
    if (!(xo instanceof PDFDict)) return;
    for (const [, ref] of xo.entries()) {
      if (!(ref instanceof PDFRef) || gleb > 8 || byly.has(ref)) continue;
      byly.add(ref);
      const s = wez(ref);
      if (!(s instanceof PDFRawStream)) continue;
      const typ = wez(s.dict.get(Nz('Subtype')));
      if (typ === Nz('Image')) w.set(ref, Math.max(w.get(ref) || 0, cale));
      else if (typ === Nz('Form')) idz(wez(s.dict.get(Nz('Resources'))), cale, byly, gleb + 1);
    }
  };
  for (const s of d.getPages()) { const { width, height } = s.getMediaBox(); idz(s.node.Resources(), Math.min(200, Math.max(1, Math.max(Math.abs(width), Math.abs(height)) / 72)), new Set(), 0); }
  return w;
}
function skladowe(d, o) {
  const c = d.context.lookup(o);
  if (c instanceof PDFName) return c === Nz('DeviceRGB') ? 3 : c === Nz('DeviceGray') ? 1 : 0;
  if (!(c instanceof PDFArray)) return 0;
  const t = c.lookup(0);
  if (t === Nz('CalRGB')) return 3;
  if (t === Nz('CalGray')) return 1;
  if (t !== Nz('ICCBased')) return 0;
  const n = c.lookup(1).dict.lookup(Nz('N')).asNumber();
  return n === 3 || n === 1 ? n : 0;
}
// Ile kolorów zapisano w samym JPG. Czterobarwnego (CMYK) nie ruszamy.
function barwJpg(b) {
  for (let i = 2; i < b.length - 9; ) {
    if (b[i] !== 255) return 0;
    const m = b[i + 1];
    if (m === 255) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return b[i + 9];
    i += 2 + (b[i + 2] << 8 | b[i + 3]);
  }
  return 0;
}
async function lzejszy(d, ref, bok, jakosc) {
  const s = d.context.lookup(ref), D = s.dict, wez = (k) => D.lookup(Nz(k)), liczba = (k) => { const x = wez(k); return x instanceof PDFNumber ? x.asNumber() : 0; };
  // Maska koloru i odwrócone wartości działają tylko na dokładnych liczbach, a JPG je zmienia.
  if (wez('ImageMask') === PDFBool.True || wez('Mask') instanceof PDFArray || D.has(Nz('Decode')) || liczba('BitsPerComponent') !== 8 || s.contents.length < 12000) return null;
  const sz = liczba('Width'), wy = liczba('Height'), n = skladowe(d, D.get(Nz('ColorSpace')));
  if (!n || sz < 16 || wy < 16 || sz * wy > 1.2e8) return null;
  let fl = wez('Filter');
  if (fl instanceof PDFArray) fl = fl.size() === 1 ? fl.lookup(0) : null;
  let obraz;
  if (fl === Nz('DCTDecode')) {
    if (barwJpg(s.contents) !== n) return null;
    // Obrót i profil z samego JPG w PDF nie obowiązują.
    obraz = await createImageBitmap(new Blob([s.contents], { type: 'image/jpeg' }), { imageOrientation: 'none', colorSpaceConversion: 'none' });
    if (obraz.width !== sz || obraz.height !== wy) return null;
  } else if (fl === Nz('FlateDecode') || fl === Nz('LZWDecode')) {
    const b = decodePDFRawStream(s).decode();
    if (b.length < sz * wy * n) return null;
    const p = new Uint8ClampedArray(sz * wy * 4);
    for (let i = 0, j = 0; i < p.length; i += 4, j += n) { p[i] = b[j]; p[i + 1] = b[n === 3 ? j + 1 : j]; p[i + 2] = b[n === 3 ? j + 2 : j]; p[i + 3] = 255; }
    obraz = await createImageBitmap(new ImageData(p, sz, wy));
  } else return null;
  const k = bok / Math.max(sz, wy), m = k < .9 ? k : 1, w = Math.max(8, Math.round(sz * m)), h = Math.max(8, Math.round(wy * m));
  const b = await bajty(await zapisz(obraz, w, h, 'image/jpeg', jakosc, true));
  if (b.length > s.contents.length * .9) return null;
  const nowy = D.clone(d.context);
  for (const [a, x] of [['Filter', Nz('DCTDecode')], ['Width', PDFNumber.of(w)], ['Height', PDFNumber.of(h)], ['ColorSpace', Nz('DeviceRGB')], ['Length', PDFNumber.of(b.length)]]) nowy.set(Nz(a), x);
  nowy.delete(Nz('DecodeParms'));
  return PDFRawStream.of(nowy, b);
}

/* ---------- obrazy ---------- */
async function zapisz(o, w, h, typ, jakosc, tlo) {
  let z = o, zw = o.width, zh = o.height;
  // Duże pomniejszenie robimy połówkami, inaczej drobne szczegóły zaczynają migotać.
  while (zw > w * 2 && zh > h * 2) { const c = new OffscreenCanvas(zw >> 1, zh >> 1); c.getContext('2d').drawImage(z, 0, 0, c.width, c.height); z = c; zw = c.width; zh = c.height; }
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  if (tlo) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
  g.imageSmoothingQuality = 'high';
  g.drawImage(z, 0, 0, w, h);
  if (o.close) o.close();
  return c.convertToBlob({ type: typ, quality: jakosc });
}
let heif = null;
async function zHeic(f, adres) {
  heif ||= import(adres).then((m) => m.default());
  const l = new (await heif).HeifDecoder().decode(await bajty(f));
  if (!l.length) throw 0;
  const o = l[0], w = o.get_width(), h = o.get_height();
  return createImageBitmap(await new Promise((ok, zle) => o.display(new ImageData(w, h), (x) => (x ? ok(x) : zle(0)))));
}
async function wczytaj(f, adres) {
  const b = await bajty(f.slice(0, 16)), heic = String.fromCharCode(...b.slice(4, 8)) === 'ftyp' && /^(hei|hev|mif|msf)/.test(String.fromCharCode(...b.slice(8, 12)));
  try { return await createImageBitmap(f); } catch { if (heic) try { return await zHeic(f, adres); } catch { /* niżej */ } }
  throw 'Nie udało się odczytać tego obrazu';
}
const TYPY = { JPG: 'image/jpeg', PNG: 'image/png', WebP: 'image/webp' };
async function obraz({ f, format, jakosc }, _, adres) {
  const o = await wczytaj(f, adres), typ = TYPY[format], b = await zapisz(o, o.width, o.height, typ, (format === 'WebP' ? [.6, .82, .95] : [.6, .84, .95])[jakosc], format === 'JPG');
  if (b.type !== typ) throw 'Ta przeglądarka nie umie zapisać WebP. Wybierz JPG albo PNG';
  return b;
}
async function qr({ f }, _, adres) {
  const o = await wczytaj(f, adres);
  // Zdjęcia z telefonu są ogromne, a kod łatwiej znaleźć na mniejszym obrazie.
  for (const bok of [1000, 2000, 500]) {
    const k = Math.min(1, bok / Math.max(o.width, o.height)), w = Math.max(1, Math.round(o.width * k)), h = Math.max(1, Math.round(o.height * k)), g = new OffscreenCanvas(w, h).getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(o, 0, 0, w, h);
    const x = jsQR(g.getImageData(0, 0, w, h).data, w, h);
    if (x && x.data) return x.data;
  }
  throw 'Nie widać kodu QR na tym obrazie';
}
async function zip({ pliki }) {
  const w = {};
  for (const { n, f } of pliki) { let m = n; for (let i = 2; w[m]; i++) m = n.replace(/(\.\w+)?$/, ` (${i})$1`); w[m] = [await bajty(f), { level: 0 }]; }
  return new Blob([zipSync(w)], { type: 'application/zip' });
}

const PRACE = { ...PDF, obraz, qr, zip };
onmessage = async ({ data: { nr, co, dane, heif: adres } }) => {
  try { postMessage({ nr, ok: await PRACE[co](dane, (p) => postMessage({ nr, p }), adres) }); }
  catch (e) { if (typeof e !== 'string') console.error(e); postMessage({ nr, zle: typeof e === 'string' ? e : 'Nie udało się przetworzyć tego pliku' }); }
};
