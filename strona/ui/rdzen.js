// To, co w programie robi Rust, tutaj robi przeglądarka. Nazwy poleceń i kształt odpowiedzi są te same, więc ekrany nie widzą różnicy.
// Pliki nigdzie nie wychodzą: zapytania do sieci to tylko pogoda i kursy walut (pobierz_tekst).
import { zasob, modul } from './zasob.js';

const WERSJA = '0.27.0', MAGAZYN = 'heciek:', JEZYKI = ['pl', 'en', 'de', 'es', 'fr', 'ja', 'zh', 'cs'];
const sluchacze = {};
export const listen = (n, f) => { (sluchacze[n] ||= new Set()).add(f); return Promise.resolve(() => sluchacze[n].delete(f)); };
const nadaj = (n, payload) => { for (const f of sluchacze[n] || []) f({ payload }); };

/* ---------- dane na tym urządzeniu ---------- */
const czytaj = (k) => { try { return JSON.parse(localStorage.getItem(MAGAZYN + k)); } catch { return null; } };
// Bez miejsca albo w trybie prywatnym strona działa dalej, tylko nie zapamiętuje ustawień.
const pisz = (k, v) => { try { localStorage.setItem(MAGAZYN + k, JSON.stringify(v)); } catch { /* nic */ } };
const klucze = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(MAGAZYN)); } catch { return []; } };
const wybranyJezyk = () => czytaj('jezyk') || navigator.languages.map((x) => x.slice(0, 2)).find((x) => JEZYKI.includes(x)) || 'en';

/* ---------- pliki ---------- */
// Ekrany posługują się ścieżkami, a przeglądarka obiektami File. Tu jedno zamienia się w drugie.
const pliki = new Map(), adresy = new Map();
let nrPliku = 0;
export function dodajPlik(f, nazwa = f.name) {
  for (const [p, g] of pliki) if (g === f) return { p, n: nazwa, b: f.size };
  const p = 'plik' + ++nrPliku + '/' + nazwa.replace(/[\\/]/g, '-');
  pliki.set(p, f);
  return { p, n: nazwa, b: f.size };
}
const plik = (p) => { const f = pliki.get(p); if (!f) throw 'Nie ma już pliku ' + nazwa(p); return f; };
const nazwa = (p) => p.split('/').pop();
export function convertFileSrc(p) {
  if (!pliki.has(p)) return p;
  if (!adresy.has(p)) adresy.set(p, URL.createObjectURL(pliki.get(p)));
  return adresy.get(p);
}
function pobierz(f, n) {
  const a = document.createElement('a'), u = URL.createObjectURL(f);
  a.href = u; a.download = n; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
// Jeden wynik pobiera się wprost, a kilka jako ZIP, bo przeglądarki blokują serię pobrań.
async function wydaj(sciezki, zip) {
  if (sciezki.length === 1) { pobierz(plik(sciezki[0]), nazwa(sciezki[0])); return sciezki; }
  const b = await praca('zip', { pliki: sciezki.map((p) => ({ n: nazwa(p), f: plik(p) })) });
  const w = dodajPlik(b, zip);
  pobierz(b, w.n);
  return [w.p];
}
function wybierz({ co, rozszerzenia }) {
  return new Promise((ok) => {
    const i = document.createElement('input');
    i.type = 'file'; i.multiple = co === 'pliki'; i.accept = (rozszerzenia || []).map((x) => '.' + x).join(',');
    i.style.display = 'none';
    // Safari potrafi zgubić zdarzenie z pola, którego nie ma w dokumencie.
    document.body.append(i);
    i.onchange = () => { ok([...i.files].map((f) => dodajPlik(f))); i.remove(); };
    i.oncancel = () => { ok([]); i.remove(); };
    i.click();
  });
}

/* ---------- ciężka praca poza ekranem ---------- */
let robotnik = null, nrPracy = 0;
const czekaja = new Map();
function praca(co, dane, postep) {
  if (!robotnik) {
    // Bez type: 'module', bo takiego robotnika nie da się uruchomić ze strony otwartej z dysku.
    robotnik = new Worker(zasob('praca.js'));
    robotnik.onmessage = ({ data: d }) => {
      const x = czekaja.get(d.nr);
      if (!x) return;
      if (d.p !== undefined) return x.postep && x.postep(d.p);
      czekaja.delete(d.nr);
      'zle' in d ? x.zle(d.zle) : x.ok(d.ok);
    };
    robotnik.onerror = (e) => { console.error(e.message || e); zamknijRobotnika('Ta przeglądarka jest za stara. Zaktualizuj ją i spróbuj ponownie'); };
  }
  return new Promise((ok, zle) => { const nr = ++nrPracy; czekaja.set(nr, { ok, zle, postep }); robotnik.postMessage({ nr, co, dane, heif: modul('heif.js') }); });
}
function zamknijRobotnika(powod) {
  if (robotnik) robotnik.terminate();
  robotnik = null;
  const l = [...czekaja.values()];
  czekaja.clear();
  for (const x of l) x.zle(powod);
}

/* ---------- kolejka konwersji ---------- */
let zadania = [], nrZadania = 0, pracuje = false, seria = [];
const pokazZadania = () => nadaj('zadania', zadania.map(({ przepis, ...z }) => z));
async function kolejka() {
  if (pracuje) return;
  pracuje = true;
  for (let z; (z = zadania.find((x) => x.stan === 'czeka')); ) {
    Object.assign(z, { stan: 'trwa', p: 15 });
    pokazZadania();
    try {
      const { plik: p, format, jakosc } = z.przepis, b = await praca('obraz', { f: plik(p), n: nazwa(p), format, jakosc });
      if (!zadania.includes(z)) continue;
      const w = dodajPlik(b, nazwa(p).replace(/\.\w+$/, '') + '.' + format.toLowerCase());
      Object.assign(z, { stan: 'gotowe', p: 100, plik: w.p, mb: b.size / 1e6, kiedy: Date.now() });
      seria.push(w.p);
    } catch (e) {
      if (!zadania.includes(z)) continue;
      Object.assign(z, { stan: 'blad', info: typeof e === 'string' ? e : 'Nie udało się zapisać obrazu', kiedy: Date.now() });
      if (typeof e !== 'string') console.error(e);
    }
    pokazZadania();
    const { przepis, ...kopia } = z;
    nadaj('zadanie-koniec', kopia);
  }
  pracuje = false;
  const gotowe = seria;
  seria = [];
  if (gotowe.length) await wydaj(gotowe, 'heciek-tools.zip').catch((e) => console.error(e));
}

/* ---------- minutnik ---------- */
// Karta w tle ma spowolnione zegary, a robotnik nie, więc minutnik zadzwoni o czasie także wtedy, gdy ktoś patrzy gdzie indziej.
let zegar = null;
function minutnik({ stan }) {
  if (zegar) zegar.terminate();
  zegar = null;
  if (!stan || !stan.koniec || stan.koniec < Date.now()) return;
  const u = URL.createObjectURL(new Blob(['onmessage=(e)=>setTimeout(()=>postMessage(0),e.data)'], { type: 'text/javascript' }));
  zegar = new Worker(u);
  zegar.onmessage = () => { minutnik({}); nadaj('budzik'); };
  zegar.postMessage(Math.max(0, stan.koniec - Date.now()) + 30);
}

/* ---------- polecenia ---------- */
const PUSTY_POMIAR = { cpu: 0, rdzenie: [0], ghz: 0, takty: [0], temp: null, ram: 0, ram_gb: 0, podr_gb: 0, obiec_gb: 0, obiec_max: 1, procesy: 0, nitki: 0, uchwyty: 0, gpu: null, dysk: 0, dysk_temp: null, odczyt: 0, zapis: 0, pob: 0, wys: 0, dzis_pob: 0, dzis_wys: 0, czas: 0, sek: 1 };
const historia = () => ({ d: [0, 0, 0].map(() => Array.from({ length: 6 }, () => [0, 0])), s: [0, 0, 0].map(() => Array(6).fill(0)), o: [0, 0, 0], p: PUSTY_POMIAR });
const SPRZET = { baza_ghz: 0, gniazda: [0, 0], cpu: '', rdzenie: 1, watki: 1, ram_gb: 1, ram_mt: 0, gpu: { n: '', vram: 1 }, nazwa: '', system: '' };
const START = { sprzet: SPRZET, dyski: [], zadania: [], skonczone: [], zalegle: [], minutnik: null, mini: null, ostrzezenia: [], powrot: false, pobrane: '', windows: false };

const POLECENIA = {
  jezyk: wybranyJezyk,
  zmien_jezyk: ({ jez }) => { pisz('jezyk', jez); nadaj('jezyk', jez); },
  wczytaj: () => {
    const dane = Object.fromEntries(klucze().map((k) => [k.slice(MAGAZYN.length), czytaj(k.slice(MAGAZYN.length))]).filter(([k, v]) => k !== 'jezyk' && v));
    // Strona nie wita się kilkoma krokami. Od razu widać narzędzia.
    dane.start = { od: Date.now(), ...dane.start, witany: true };
    if (innerWidth < 1100) dane.ust = { ...dane.ust, col: true };
    return { ...START, dane, wersja: WERSJA, historia: historia() };
  },
  zapisz: ({ klucz, wartosc }) => pisz(klucz, wartosc),
  usun_dane: () => { for (const k of klucze()) localStorage.removeItem(k); },
  przywroc_dane: ({ dane }) => { for (const k in dane) pisz(k, dane[k]); },
  pobudka: () => ({ historia: historia(), zadania: [], skonczone: [], zalegle: [], minutnik: null, notatki: null, ostrzezenia: [] }),
  tryb: () => (document.hidden ? 1 : 2),
  polecenia: () => [], dyski: () => [], benchmark_stan: () => ({ lista: [], wyniki: [], trwa: null }), pamiec_podreczna: () => 0, autostart: () => false,
  pokaz_okno: () => {
    if (!document.hidden) return;
    const t = document.title;
    document.title = '● ' + t;
    addEventListener('visibilitychange', () => { document.title = t; }, { once: true });
  },
  minutnik_ustaw: minutnik,

  wybierz,
  pliki: ({ sciezki }) => sciezki.filter((p) => pliki.has(p)).map((p) => ({ p, n: nazwa(p), b: pliki.get(p).size })),
  plik_do_podgladu: ({ plik: p }) => pliki.has(p),
  czytaj_tekst: ({ plik: p }) => plik(p).text(),
  otworz: ({ sciezka, wFolderze }) => { if (wFolderze) pobierz(plik(sciezka), nazwa(sciezka)); else window.open(convertFileSrc(sciezka), '_blank'); },
  otworz_strone: ({ adres, url }) => { window.open(adres || url, '_blank', 'noopener'); },
  zapisz_jako: ({ nazwa: n, tresc, binarnie }) => { pobierz(new Blob([binarnie ? Uint8Array.from(atob(tresc), (c) => c.charCodeAt(0)) : tresc]), n); return n; },
  schowek: ({ tekst }) => navigator.clipboard.writeText(tekst).catch(() => { throw 'Przeglądarka nie pozwoliła skopiować. Zaznacz tekst i skopiuj go ręcznie'; }),
  wydaj: ({ pliki: l, zip }) => wydaj(l, zip),

  pobierz_tekst: async ({ url }) => {
    let r;
    try { r = await fetch(url); } catch { throw 'Brak połączenia z internetem'; }
    if (!r.ok) throw 'Serwis chwilowo nie odpowiada';
    return r.text();
  },
  pobierz_kolor: async () => { try { return (await new EyeDropper().open()).sRGBHex; } catch { return null; } },
  czytaj_qr: ({ plik: p, dane }) => praca('qr', { f: p ? plik(p) : new Blob([Uint8Array.from(atob(dane), (c) => c.charCodeAt(0))]) }),

  dodaj_zadanie: ({ przepis, t, f, mb }) => { zadania.push({ id: ++nrZadania, rodzaj: 'con', stan: 'czeka', p: 0, t, f, mb, info: '', plik: null, v: 0, zost: null, przepis }); pokazZadania(); kolejka(); },
  zadanie: ({ id, co }) => {
    if (co === 'wyczysc') zadania = zadania.filter((z) => !['gotowe', 'blad'].includes(z.stan));
    const z = zadania.find((x) => x.id === id);
    if (z && co === 'usun') zadania = zadania.filter((x) => x !== z);
    // Obrazu w trakcie zapisu nie da się wstrzymać, trwa to ułamek sekundy.
    if (z && co === 'pauza' && z.stan === 'czeka') z.stan = 'pauza';
    if (z && co === 'wznow') { Object.assign(z, { stan: 'czeka', p: 0, info: '' }); kolejka(); }
    pokazZadania();
  },

  pdf_strony: ({ pliki: l }) => praca('pdf_strony', { pliki: l.map((p) => ({ n: nazwa(p), f: plik(p) })) }),
  pdf_polacz: async ({ pliki: l }) => wynikPdf(await praca('pdf_polacz', { pliki: l.map((p) => ({ n: nazwa(p), f: plik(p) })) }), true),
  pdf_podziel: async ({ plik: p, grupy }) => wynikPdf(await praca('pdf_podziel', { n: nazwa(p), f: plik(p), grupy }), true, nazwa(p).replace(/\.pdf$/i, '') + '.zip'),
  // Wynik zmniejszania wydaje ekran, gdy skończy całą listę.
  pdf_zmniejsz: async ({ plik: p, poziom }) => wynikPdf(await praca('pdf_zmniejsz', { n: nazwa(p), f: plik(p), poziom }, (x) => nadaj('pdf', x))),
  pdf_przerwij: () => zamknijRobotnika('przerwane'),
};
async function wynikPdf(w, od_razu, zip) {
  let l = w.pliki.map((x) => dodajPlik(new File([x.b], x.n, { type: 'application/pdf' })).p);
  if (od_razu) l = await wydaj(l, zip);
  return { ...w, pliki: l };
}

export const invoke = async (n, dane = {}) => (POLECENIA[n] ? POLECENIA[n](dane) : null);

// Pliki upuszczone na stronę. Bez tego przeglądarka otworzyłaby je zamiast strony.
export function upuszczanie(nad, poza, puszczone) {
  let n = 0;
  const maPliki = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragenter', (e) => { if (maPliki(e)) { e.preventDefault(); if (!n++) nad(); } });
  addEventListener('dragover', (e) => { if (maPliki(e)) e.preventDefault(); });
  addEventListener('dragleave', (e) => { if (maPliki(e) && !--n) poza(); });
  addEventListener('drop', (e) => { if (!maPliki(e)) return; e.preventDefault(); n = 0; const l = [...e.dataTransfer.files].map((f) => dodajPlik(f).p); l.length ? puszczone(l, e.clientX, e.clientY) : poza(); });
}
