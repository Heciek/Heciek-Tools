// Czym strona różni się od programu. Kod w ui/ zostaje jeden: strona bierze jego kopię i zmienia tylko to, co tu stoi.
// Gdy w programie zniknie fragment, na którym opiera się zmiana, budowanie staje z błędem, zamiast po cichu wypuścić zepsutą stronę.
const GDZIE = (t, x, od = 0) => { const i = t.indexOf(x, od); if (i < 0) throw new Error('Nie ma już fragmentu: ' + x.slice(0, 120)); return i; };
const zam = (a, b) => (t) => { const i = GDZIE(t, a); return t.slice(0, i) + b + t.slice(i + a.length); };
const zamWsz = (a, b) => (t) => { GDZIE(t, a); return t.replaceAll(a, b); };
const przed = (a, b) => zam(a, b + a);
const po = (a, b) => zam(a, a + b);
// Koniec znacznika otwartego w miejscu i, razem ze wszystkim, co ma w środku.
function koniec(t, i) {
  const tag = /^<([\w-]+)/.exec(t.slice(i))[1], r = new RegExp(`<(/?)${tag}(?=[\\s>])`, 'g');
  r.lastIndex = i;
  for (let g = 0, m; (m = r.exec(t)); ) { g += m[1] ? -1 : 1; if (!g) return t.indexOf('>', m.index) + 1; }
  throw new Error('Niezamknięty znacznik ' + tag);
}
// Usuwa cały element, który zawiera podany tekst i zaczyna się od podanego początku.
const usun = (poczatek, tekst) => (t) => { const i = t.lastIndexOf(poczatek, GDZIE(t, tekst)); if (i < 0) throw new Error('Nie ma początku: ' + poczatek); return t.slice(0, i) + t.slice(koniec(t, i)); };
const przycisk = (tekst) => usun('<button', tekst);
const WIERSZ = '<div style="display: flex; align-items: center; gap: 24px; min-height: 78px';
const wiersz = (tekst) => usun(WIERSZ, tekst);
const warunek = (v) => usun('<sc-if', `value="{{ ${v} }}"`);

const B = 'font: inherit; cursor: pointer; border: 0; display: flex; align-items: center; justify-content: center; gap: 8px; white-space: nowrap; ';
const ik = (d, r = 20) => `<svg aria-hidden="true" width="${r}" height="${r}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${r < 18 ? 2 : 1.75}" stroke-linecap="round" stroke-linejoin="round" style="flex: none; display: block"><path d="${d}"/></svg>`;
const POBIERZ = 'M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5';
const FOLDER = 'M6 14l1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2';
const ZEBATKA = (t) => /<path d="([^"]+)"\/><\/svg>Ustawienia</.exec(t)[1];
const opisany = (n, o, prawa = '') => `${WIERSZ}; box-sizing: border-box; padding: 12px 0; border-top: 1px solid var(--g26)"><div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px"><span style="margin: 0; font-size: 15px; color: var(--gf5); font-weight: 500; line-height: 1.35">${n}</span><span style="margin: 0; font-size: 13.5px; color: var(--ga0); line-height: 1.35">${o}</span></div>${prawa}</div>`;
const odnosnik = (t, adres) => `<a class="b odn" href="${adres}" target="_blank" rel="noopener">${t}</a>`;

export const ZMIANY = {
  'szablon.html': [
    // Pasek okna: przyciski systemowe są zbędne, na telefonie dochodzą Ustawienia i pobieranie.
    przycisk('{{ okMin }}'), przycisk('{{ okMax }}'), przycisk('{{ okX }}'),
    (t) => { const i = GDZIE(t, '<button type="button" class="szp szg"'); return t.slice(0, i) + `<span class="tel znt">Heciek Tools</span><button type="button" class="szp tel" aria-label="Pobierz na Windows" onClick="{{ n.win.go }}">${ik(POBIERZ, 18)}</button><button type="button" class="szp tel" aria-label="Ustawienia" onClick="{{ n.set.go }}">${ik(ZEBATKA(t), 18)}</button>` + t.slice(i); },
    // Menu użytkownika zastępują dwa przyciski.
    (t) => {
      const i = GDZIE(t, '<div data-um class="tw"');
      const P = (k, i2, n, kl) => `<div class="tw" style="position: relative; height: 44px; margin-top: 4px"><button type="button" class="nb ${kl}" aria-label="${n}" aria-current="{{ n.${k}.cur }}" onClick="{{ n.${k}.go }}" style="${B}width: 100%; height: 44px; padding: 0 0 0 18px; justify-content: flex-start; gap: 16px; overflow: hidden; background: transparent; border-radius: 12px; color: {{ n.${k}.c }}; font-size: 14.5px; font-weight: 500">${ik(i2)}<span class="lb" style="opacity: {{ lo }}; transform: translateX({{ lx }}px); white-space: nowrap">${n}</span></button><span class="tip" aria-hidden="true">${n}</span></div>`;
      return t.slice(0, i) + P('win', POBIERZ, 'Pobierz na Windows', 'nwin') + P('set', ZEBATKA(t), 'Ustawienia', '') + t.slice(koniec(t, i));
    },
    zamWsz('>Dokumenty<', '>PDF<'), zam('aria-label="Dokumenty"', 'aria-label="PDF"'),
    zam('<!-- ekran: pobieranie -->', '<!-- ekran: win -->'),
    ...['edycja', 'zasoby', 'internet', 'ekran', 'profil', 'o-projekcie', 'powitanie'].map((e) => zam(`<!-- ekran: ${e} -->`, '')),
  ],
  'ekrany/pulpit.html': [
    przed('<div ref="{{ hgRef }}"', `<section class="p win-b" data-glow style="position: relative"><span class="win-t"><b>Codzienne narzędzia prosto w przeglądarce</b><span>Pliki zostają na Twoim urządzeniu, niczego nie wysyłasz. Bez konta i bez reklam.</span></span><button type="button" class="b win-g" onClick="{{ n.win.go }}">${ik(POBIERZ, 18)}Pobierz na Windows</button></section>`),
    zamWsz('Jeden plik bez otwierania konwertera', 'Jeden obraz bez otwierania konwertera'),
  ],
  'ekrany/konwersja.html': [
    zam('>Wideo, dźwięk i grafika<', '>Obrazy: JPG, PNG, WebP, HEIC i inne<'),
    // Został tylko jeden rodzaj plików, więc nie ma czego przełączać.
    (t) => { const i = t.lastIndexOf('<div style="margin-top: 16px"', GDZIE(t, '{{ ckinds }}')); return t.slice(0, i) + '<button type="button" class="nb kowin" onClick="{{ n.win.go }}">Wideo i dźwięk przekonwertujesz w programie na Windows</button>' + t.slice(koniec(t, i)); },
    zam('Możesz dodać wiele plików naraz', 'Kilka wyników dostaniesz w jednym pliku ZIP'),
  ],
  'ekrany/_wiersz-kolejki.html': [zam(FOLDER, POBIERZ)],
  'ekrany/_wiersz-panelu.html': [zam(FOLDER, POBIERZ)],
  'ekrany/dokumenty.html': [
    zam('>Dokumenty<', '>PDF<'), usun('<div role="group" aria-label="Widok"', '{{ dtbl }}'), warunek('dczy'),
  ],
  'ekrany/_pdf.html': [
    zamWsz('Pokaż w folderze', 'Pobierz ponownie'), (t) => (t.includes(FOLDER) ? t.replaceAll(FOLDER, POBIERZ) : t),
  ],
  'ekrany/narzedzia.html': [
    (t, inne) => { const e = inne('ekrany/ekran.html'), i = e.lastIndexOf('<button', GDZIE(e, 'zn13.go')), j = t.lastIndexOf('<button', GDZIE(t, 'zn14.go')); return t.slice(0, j) + e.slice(i, koniec(e, i)) + t.slice(koniec(t, j)); },
    zam('<!-- ekran: _automat -->', '<!-- ekran: _kolory -->'),
  ],
  'ekrany/_kolory.html': [
    (t) => { const i = t.lastIndexOf('<button', GDZIE(t, 'Pobierz z ekranu')), k = koniec(t, i); return t.slice(0, i) + '<sc-if value="{{ KW.kro }}">' + t.slice(i, k) + '</sc-if>' + t.slice(k); },
    (t) => { const a = 'background: {{ KW.k }}; box-shadow: inset 0 0 0 1px rgba(128,128,128,.28); flex: none">'; return zam(a, a.replace('flex: none"', 'flex: none; position: relative; overflow: hidden"') + '<input type="color" class="kolp" aria-label="Wybierz kolor" title="Wybierz kolor" value="{{ KW.k }}" onInput="{{ KW.wez }}">')(t); },
    usun('<div style="min-height: 62px', '{{ KW.sk.n }}'),
  ],
  'ekrany/ustawienia.html': [
    przycisk('{{ sn6.go }}'), przycisk('{{ sn7.go }}'), przycisk('{{ sn2.go }}'), przycisk('{{ sn3.go }}'),
    warunek('se6'), warunek('se7'), warunek('se2'), warunek('se3'),
    zam('Uruchamianie i zachowanie okna.', 'Język i ekran, od którego zaczynasz.'),
    wiersz('Uruchamiaj razem z Windows'), wiersz('>Po zamknięciu okna<'), wiersz('>Oszczędzaj w tle<'), wiersz('Krótka informacja po zakończeniu'), wiersz('>Ostrzeżenia o komputerze<'),
    zam('Wyłączony moduł znika z menu, wyszukiwarki i Pulpitu. Jego dane zostają, a alarmy działają dalej.', 'Wyłączony moduł znika z menu, wyszukiwarki i Pulpitu. Jego dane zostają.'),
    zam('Zgodnie z systemem Windows', 'Zgodnie z systemem'),
    zam('Wszystko zostaje na tym komputerze. Kopię wczytasz też na innym.', 'Wszystko zostaje na tym urządzeniu. Kopię wczytasz też na innym.'),
    zam('Kasuje ustawienia, kalendarz, zadania i notatki z tego komputera.', 'Kasuje ustawienia, notatki i kolory z tego urządzenia.'),
    zam('Wersje i dane aplikacji.', 'Prywatność, licencja i zgłaszanie błędów.'),
    wiersz('>Składniki do pobierania i konwersji<'), wiersz('>Ekran powitalny<'), wiersz('>Historia i miniatury<'),
    zam('Zapisuje plik ze zrzutem okna, wersją i dziennikiem błędów. Skrót Ctrl + Shift + B.', 'Otwiera stronę zgłoszeń na GitHubie.'),
    (t) => {
      const i = t.lastIndexOf(WIERSZ, GDZIE(t, '>Zgłoś błąd<')), nowe = opisany('Prywatność', 'Pliki przetwarza Twoja przeglądarka i nigdzie ich nie wysyła. Z internetu przychodzą tylko pogoda i kursy walut.')
        + opisany('Kod źródłowy', 'Otwarty, na licencji GPL-3.0.', odnosnik('GitHub', 'https://github.com/Heciek/Heciek-Tools'))
        + opisany('Skąd dane', 'Pogoda: Open-Meteo, licencja CC BY 4.0. Kursy walut: Narodowy Bank Polski.', odnosnik('Open-Meteo', 'https://open-meteo.com'));
      return t.slice(0, i) + nowe + t.slice(i);
    },
  ],

  'app.js': [
    zam("addEventListener('contextmenu', (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName)) e.preventDefault(); });", "addEventListener('pagehide', () => this.zapiszTeraz());"),
    // Skróty przeglądarki zostają przeglądarce.
    (t) => { const i = GDZIE(t, "addEventListener('keydown', (e) => { if (['F5'"); return t.slice(0, i) + t.slice(t.indexOf('\n', i)); },
    zam("'too', 'pro', 'set', 'abo']", "'too', 'win', 'set']"),
    zam("rodzaj(p[0].n) >= 0) return this.koSzybki", "rodzaj(p[0].n) === 2) return this.koSzybki"),
    zam("if (e === 'too') this.kursy();", "if (e === 'too' || e === 'home') this.kursy();\n    scrollTo(0, 0);"),
  ],
  'czesci/jezyk.js': [
    zam("import { invoke } from '@tauri-apps/api/core';", "import { invoke } from '../rdzen.js';\nimport { zasob } from '../zasob.js';"),
    zam("fetch('jezyki/' + k + '.json')", "fetch(zasob('jezyki/' + k + '.json'))"),
  ],
  'czesci/jezyki.js': [
    zam("import { STOLICE } from './pogoda.js';", "import { STOLICE } from './pogoda.js';\nimport { zasob } from '../zasob.js';"),
    zam("=> 'jez-' + k + '-' + n + '.webp'", "=> zasob('jez-' + k + '-' + n + '.webp')"),
  ],
  'pdf.js': [
    po("import { $t } from './czesci/jezyk.js';", "\nimport { zasob } from './zasob.js';"),
    zam("new URL('./', import.meta.url).href", "new URL('./', document.baseURI).href"),
    zam("BAZA + 'pdf.worker.js'", "zasob('pdf.worker.js')"),
  ],
  'czesci/uklad.js': [
    zam("doc: [$t('Dokumenty')", "win: [$t('Pobierz na Windows'), 'var(--blu)'], doc: [$t('PDF')"),
    zam("doc: 'isDoc'", "win: 'isWin', doc: 'isDoc'"),
    zam('Math.max(700, this.state.W - (this.state.col ? 80 : 240) - 40)', 'this.waski() ? this.state.W - 32 : Math.max(560, this.state.W - (this.state.col ? 80 : 240) - 40)'),
    przed('  homW()', '  // Telefon i wąskie okno: jedna kolumna, menu na dole.\n  waski() { return this.state.W < 760; },\n'),
    zam("w.n.pro.go = () => this.idzDo('pro', { prt: 0 });", ''),
    zam('sw: s.col ? 80 : 240, lo: s.col ? 0 : 1', 'sw: s.col ? 80 : 240, lo: s.col && !this.waski() ? 0 : 1'),
    zam("if (e === 'pro') Object.assign(w, this.prVals());", "if (e === 'win') Object.assign(w, this.winVals());"),
    zam("if (e === 'abo') Object.assign(w, this.abVals());", ''),
  ],
  'czesci/moduly.js': [
    zam("[['home'], ['dl', 'con', 'edi', 'doc'], ['ekr', 'res', 'int'], ['org', 'wea', 'too']]", "[['home'], ['con', 'doc'], [], ['org', 'wea', 'too']]"),
    zam("$t('Zmiana formatu plików')]", "$t('Obrazy: JPG, PNG, WebP, HEIC i inne')]"),
    zam("$t('Dokumenty'), $t('DOCX, PDF, TXT i inne')", "$t('PDF'), $t('Połącz, podziel albo zmniejsz pliki')"),
    zam("$t('Kalendarz, zadania i alarmy')", "$t('Notatnik, minutnik i stoper')"),
    ...['dl', 'edi', 'ekr', 'res', 'int'].map((k) => (t) => { const i = t.indexOf(`  ['${k}', $t(`); if (i < 0) throw new Error('Moduł ' + k); return t.slice(0, i) + t.slice(t.indexOf('\n', i) + 1); }),
    zam("const Z_EKRANU = ['linijka', 'tekst', 'zrzut', 'kolor'];", "const Z_EKRANU = ['linijka', 'tekst', 'zrzut'];\n// Tego przeglądarka nie potrafi. Opisuje to ekran „Pobierz na Windows”.\nconst BRAK = ['dl', 'edi', 'ekr', 'res', 'int', 'pro', 'abo'];\nconst brak = (e) => BRAK.includes(e) || (e === 'kolor' && !window.EyeDropper);"),
    zam("(ekran, ukm) => !ukm || !ukm.includes(Z_EKRANU.includes(ekran) ? 'ekr' : ekran)", "(ekran, ukm) => !brak(Z_EKRANU.includes(ekran) ? 'ekr' : ekran) && (!ukm || !ukm.includes(ekran))"),
    zam("doc: ['doc'], tsk: ['org'], evt: ['org'], fol: ['dl', 'con', 'doc', 'edi'] };", "doc: ['dl'], tsk: ['dl'], evt: ['dl'], act: ['dl'], fol: ['dl'] };"),
    zam("que: ['dl', 'con', 'edi']", "que: ['con']"),
  ],
  'czesci/miejsca.js': [
    zam('EKRAN = [12, 9, 8, 13, 6], NARZEDZIA = [0, 1, 3, 4, 5, 14]', 'EKRAN = [12], NARZEDZIA = [0, 1, 3, 4, 5, 13]'),
  ],
  'czesci/szukaj.js': [
    zam("'kro', 'ekr', 'ekr', { ei: 13 }", "'kro', 'lim', 'too', { zi: 13 }"),
    zam("$t('Ekran'), $t('kolor hex rgb hsl odcienie')", "$t('Narzędzia'), $t('kolor hex rgb hsl odcienie')"),
    zam("$t('Zrzut okna i dziennik błędów w jednym pliku')", "$t('Otwiera stronę zgłoszeń na GitHubie.')"),
    zam("export const wszystkie = (ukm) => MIEJSCA.filter((m) => ", "const UKRYTE = ['too.14', 'org.3.2', 'org.0', 'org.1', 'doc.0', 'set.6', 'set.7'];\nexport const wszystkie = (ukm) => MIEJSCA.filter((m) => !UKRYTE.includes(m.id) && "),
    zam("[$t('Pulpit'), $t('Ekran główny aplikacji')", "[$t('Pobierz na Windows'), $t('Pobieranie filmów, montaż, zrzuty ekranu i reszta'), $t('program instalator pełna wersja'), 'pob', 'blu', 'win'],\n  [$t('Pulpit'), $t('Ekran główny aplikacji')"),
  ],
  'czesci/paleta.js': [
    zam("['zrzut', 'too.0', 'too.1', 'org.3.0', 'doc.1', 'ekr.9']", "['doc.1', 'con', 'too.5', 'too.1', 'too.0', 'org.3.0']"),
    zam("return f('pobierz_kolor', { zwin: true });", 'return this.kwEkran();'),
    zam('return w.length ? w : a;', 'return w;'),
    zam('if (jeden && CZYTANE.includes(konc(l[0])))', 'if (false)'),
    zam('l.filter((x) => rodzaj(x.n) >= 0)', 'l.filter((x) => rodzaj(x.n) === 2)'),
  ],
  'czesci/pulpit.js': [
    zam("wor: ['perf', 'wea', 'fol', 'net', 'dsk', 'qc', 'qd', 'fav']", "wor: ['fav', 'wea', 'qc']"),
    zam('wsz: { fav: 2, fol: 6, tsk: 2, evt: 2, act: 3, perf: 4, wea: 2,', 'wsz: { fav: 6, fol: 6, tsk: 2, evt: 2, act: 3, perf: 4, wea: 3,'),
    zam('qc: 2, qd: 2', 'qc: 3, qd: 2'),
    // Na telefonie każdy widget ma całą szerokość.
    zam('const sz = this.state.wsz,', 'const sz = this.waski() ? Object.fromEntries(Object.keys(WIDGETY).map((k) => [k, 6])) : this.state.wsz,'),
    zam('if (e.button || e.target', "if (e.pointerType === 'touch' && !this.state.wed) return; if (e.button || e.target"),
  ],
  'czesci/konwersja.js': [
    zam('avif|heic|ico', 'avif|heic|heif|ico'),
    zam("[...ROZ_MEDIA, ...'png jpg jpeg webp bmp tif tiff avif heic ico tga'.split(' ')]", "'png jpg jpeg webp bmp avif heic heif ico gif'.split(' ')"),
    zam(", ['AVIF', 0.22]", ''),
    // GIF jest w programie filmem, a tutaj obrazem: zapisujemy jego pierwszą klatkę.
    zam('export const rodzaj = (n) => WZOR.findIndex((w) => w.test(n));', 'export const rodzaj = (n) => (/\\.gif$/i.test(n) ? 2 : WZOR.findIndex((w) => w.test(n)));'),
    zam('fm: [0, 0, 0], ck: 0', 'fm: [0, 0, 0], ck: 2'), zam("cf: 'MP4'", "cf: 'WebP'"),
    zam('l.filter((f) => rodzaj(f.n) >= 0)', 'l.filter((f) => rodzaj(f.n) === 2)'),
    zam("$t('Pominięto pliki w nieobsługiwanym formacie')", "l.some((f) => [0, 1].includes(rodzaj(f.n))) ? $t('Wideo i dźwięk przekonwertujesz w programie na Windows') : $t('Pominięto pliki w nieobsługiwanym formacie')"),
    zam('if (rodzaj(f.n) < 0) return', 'if (rodzaj(f.n) !== 2) return'),
    zam('[...new Set(FORMATY.flat().map((x) => x[0]))]', 'this.koLista(2)'),
  ],
  'czesci/kolejka.js': [
    zam("$t('Pokaż w folderze')", "$t('Pobierz')"),
    zam("const w = (r === 0 || r === 1) && this.widac('edi'), x = w || (r >= 0 && this.widac('con'));", 'const w = false, x = false;'),
  ],
  'czesci/pliki-pdf.js': [
    po("import { $t, naJezyk } from './jezyk.js';", "\nimport { zasob } from '../zasob.js';"),
    zam("new URL('./pdf.js', import.meta.url).href", "zasob('pdf.js')"),
    zam('$t`${plikow(grupy.length)} w nowym folderze`', '$t`${plikow(grupy.length)} w jednym ZIP`'),
    zam("return { ...w, o: $t`Było", "w.pliki = await wolaj('wydaj', { pliki: w.pliki, zip: 'heciek-tools-pdf.zip' });\n      return { ...w, o: $t`Było"),
    zam('$t`Zapisano ${nazwa(w.pliki[0])}`', '$t`Pobrano ${nazwa(w.pliki[0])}`'),
    zam('w1: !!w && w.pliki.length === 1', "w1: !!w && /\\.pdf$/.test(w.pliki[0])"),
  ],
  'czesci/dokumenty.js': [zam('dtb: 0', 'dtb: 1'), zam('import(new URL', 'import(/* tu się nie wczytuje */ new URL')],
  'czesci/organizer.js': [
    zam('return { oct: 0', 'return { oct: 2'),
    zam("pick([$t('Kalendarz'), $t('Zadania'), $t('Notatnik'), $t('Czas')], s.oct, (i) => { if", "pick([$t('Notatnik'), $t('Czas')], s.oct - 2, (i) => { i += 2; if"),
    zam('ogtbX: s.oct * 116', 'ogtbX: (s.oct - 2) * 116'),
  ],
  'czesci/narzedzia.js': [
    zam("[$t('Minutnik'), $t('Stoper'), $t('Alarmy')], 116", "[$t('Minutnik'), $t('Stoper')], 116"),
    zam("$t('Kolor z dowolnego miejsca na ekranie')", "$t('Zapisy, odcienie i palety')"),
    zam("OBRAZY = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif']", "OBRAZY = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'heic', 'heif']"),
  ],
  'czesci/zrzuty.js': [
    przed('  kwDodaj(k)', "  kwEkran() { return wolaj('pobierz_kolor').then((k) => { if (!k) return; if (!this.narz(13)) this.doNarz(13); this.kwDodaj(k); const t = zapis(k, this.state.kf); this.skopiuj(t, $t`Skopiowano ${t}`); }); },\n"),
    zam("go: () => wolaj('pobierz_kolor', { zwin: true }).catch((e) => this.sayZle(blad(e))),", 'kro: !!window.EyeDropper, go: () => this.kwEkran(), wez: (e) => this.setState({ kw: e.target.value, kwt: \'\' }),'),
  ],
  'czesci/zgloszenie.js': [
    zam('  async zgOtworz() {', "  zgOtworz() { this.setState({ pal: null }); window.open('https://github.com/Heciek/Heciek-Tools/issues/new/choose', '_blank', 'noopener'); },\n  async zgStare() {"),
  ],
  'czesci/ustawienia.js': [
    zam('const DZIALY = [0, 9, 6, 1, 7, 2, 3, 4, 8, 5];', 'const DZIALY = [0, 9, 1, 4, 8, 5];'),
    zam('for (let i = 0; i < DZIALY.length; i++) {', 'for (const i of DZIALY) {'),
    zam("$t('Jak w Windows')", "$t('Jak w systemie')"),
    zam("$t('Animacje są wyłączone w Windows.')", "$t('Animacje są wyłączone w systemie.')"),
  ],
  'czesci/profil.js': [
    zam('pxo: [true, true, true, true, true, true, true]', 'pxo: [true, false, true, false, false, true, false]'),
    (t) => { const i = GDZIE(t, 'pxs: PX.map('), k = GDZIE(t, '})), pxgo', i); return t.slice(0, k) + '})).filter((_, i) => [0, 2, 5].includes(i)), pxgo' + t.slice(k + '})), pxgo'.length); },
  ],
  'czesci/o-projekcie.js': [
    zam('export const oProjekcie = {', "// Ekran „Pobierz na Windows”: co jeszcze umie program.\nimport { L } from './lucide.js';\nexport const oProjekcie = {\n  winVals() { return { winL: [['download', 'blu', $t('Pobieranie'), $t('Filmy, dźwięk i playlisty z ponad tysiąca stron')], ['scissors', 'cor', $t('Edycja'), $t('Montaż wideo z osią czasu, ścieżkami dźwięku i eksportem')], ['refresh-cw', 'tea', $t('Wideo i dźwięk'), $t('Konwersja całych folderów, szybka dzięki karcie graficznej')], ['monitor', 'ekr', $t('Ekran'), $t('Zrzuty ze strzałkami, nagrywanie i tekst z obrazu')], ['cpu', 'vio', $t('Komputer'), $t('Programy, wykresy, autostart, benchmark i porządki')], ['globe', 'cya', $t('Internet'), $t('Speedtest, ping i urządzenia w sieci')], ['calendar-days', 'pin', $t('Kalendarz i alarmy'), $t('Dzwonią także przy zamkniętym oknie')], ['folder-cog', 'lim', $t('Automatyzacje'), $t('Nowe pliki w folderze przerabiają się same')]].map(([i, c, n, o]) => ({ i: L[i], c: 'var(--' + c + ')', n, o })) }; },"),
  ],
  'zbuduj.mjs': [
    zam("['index.html', 'linijka.html', 'okienko.html', 'zaznacz.html', 'nagranie.html', 'mini.html', 'kadr.html', 'licencja-lucide.txt']", "['index.html', 'ikona.png', 'licencje.txt']"),
    zam("{ styl: join(TU, 'styl.css'), 'okienko-styl': join(TU, 'okienko-styl.css'), 'mini-styl': join(TU, 'mini-styl.css') }", "{ styl: join(TU, 'styl.css') }"),
    zam("['app', 'pdf', 'linijka', 'okienko', 'zaznacz', 'nagranie', 'mini', 'kadr']", "['app', 'pdf', 'praca', 'heif']"),
    zam("'.webp': 'file' }", "'.webp': process.argv.includes('--jeden') ? 'dataurl' : 'file', ...(process.argv.includes('--jeden') ? { '.woff2': 'dataurl' } : {}) }"),
    zam("target: 'chrome120'", "target: ['chrome120', 'firefox125', 'safari17']"),
  ],
};
