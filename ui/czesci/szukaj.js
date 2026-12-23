// Co potrafi zrozumieć szybkie okienko: działania, przeliczenia i nazwy narzędzi.
import { pl } from './liczby.js';
import { $t, naJezyk, ulamek } from './jezyk.js';
import { widac } from './moduly.js';

export const zwykly = (t) => t.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const adres = (t) => /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(t.trim()) && (/^https?:\/\//i.test(t.trim()) || /^(www\.|\S+\/)/i.test(t.trim())) ? (/^https?:/i.test(t.trim()) ? t.trim() : 'https://' + t.trim()) : '';

/* ---------- działania ---------- */
// Zamienia to, co da się wpisać z klawiatury, na zapis kalkulatora. Pusty tekst znaczy, że to nie jest działanie.
export function dzialanie(t) {
  const x = zwykly(t).trim().replace(/=$/, '').replace(/(\d|\))\s*%\s*(z|of|od)\s+/g, '$1%×').replace(/\b(pierwiastek|sqrt)\s*(z\s+)?/g, '√').replace(/\bpi\b/g, 'π')
    .replace(/\*\*/g, '^').replace(/[*·]/g, '×').replace(/(\d|\))\s*x\s*(?=[\d(])/g, '$1×').replace(/[/:]/g, '÷').replace(/[-–]/g, '−').replace(/\./g, ',').replace(/\s/g, '');
  if (!/^[\d,+−×÷^%²!()πe√a-z]+$/.test(x) || /[a-z]/.test(x.replace(/sin|cos|tan|log|ln|e/g, ''))) return '';
  // Sama liczba, numer telefonu albo data to jeszcze nie działanie.
  if (!/\d/.test(x) || !/[+×÷^%²!√]|\d−|\)−|sin|cos|tan|log|ln/.test(x) || /^\d+(−\d+){2,}$/.test(x)) return '';
  return x;
}

/* ---------- jednostki ---------- */
// Dział i numer jednostki w uSet() z narzedzia.js, a za nimi nazwy. Gwiazdka zastępuje końcówkę.
// Nazwy w innych językach dopisuje słownik, w jednym wpisie: „0.3 kilomet*|1.5 pound* lbs”.
let JEDN;
naJezyk(() => {
  const inne = Object.fromEntries($t('nazwy jednostek').split('|').map((x) => [x.split(' ')[0], zwykly(x).split(' ').slice(1)]));
  JEDN = [
  [0, 0, 'mm milimetr*'], [0, 1, 'cm centymetr*'], [0, 2, 'm metr*'], [0, 3, 'km kilometr*'], [0, 4, 'cal cale cali calach in inch*'], [0, 5, 'ft stop*'], [0, 6, 'yd jard*'], [0, 7, 'mi mila mile mil milach'], [0, 8, 'nmi'],
  [1, 0, 'g gram*'], [1, 1, 'dag deko dekagram*'], [1, 2, 'kg kilo kilogram*'], [1, 3, 't ton*'], [1, 4, 'oz uncj*'], [1, 5, 'lb lbs funt*'],
  [2, 0, '°c c celsjusz* stopnic'], [2, 1, '°f f fahrenheit*'], [2, 2, 'k kelwin*'],
  [3, 0, 'cm² cm2'], [3, 1, 'm² m2'], [3, 2, 'ar ary arow'], [3, 3, 'ha hektar*'], [3, 4, 'km² km2'], [3, 5, 'ac akr*'], [3, 6, 'ft² ft2'],
  [4, 0, 'ml mililitr*'], [4, 1, 'l litr*'], [4, 2, 'm³ m3'], [4, 3, 'lyzk*'], [4, 4, 'szklan*'], [4, 5, 'gal galon*'], [4, 6, 'pt pint*'],
  [5, 0, 'km/h kmh'], [5, 1, 'm/s'], [5, 2, 'mph'], [5, 3, 'wezl* wezel'],
  [6, 0, 'kb'], [6, 1, 'mb'], [6, 2, 'gb'], [6, 3, 'tb'], [6, 4, 'mib'], [6, 5, 'gib'],
  [7, 0, 's sek sekund*'], [7, 1, 'min minut*'], [7, 2, 'h godz godzin*'], [7, 3, 'd dni dzien dniach'], [7, 4, 'tyg tydzien tygodni*'], [7, 5, 'rok lat lata latach'],
  [8, 'PLN', 'pln zl zlot*'], [8, 'EUR', 'eur euro €'], [8, 'USD', 'usd dolar* $'], [8, 'GBP', 'gbp £'], [8, 'CHF', 'chf frank*'], [8, 'CZK', 'czk'], [8, 'NOK', 'nok'], [8, 'SEK', 'sek'], [8, 'DKK', 'dkk'], [8, 'UAH', 'uah hrywn*'], [8, 'JPY', 'jpy jen*'], [8, 'HUF', 'huf forint*'], [8, 'CAD', 'cad'],
].map(([d, n, a]) => [d, n, [...a.split(' '), ...(inne[d + '.' + n] || [])]]);
});
// Na co przeliczyć, gdy ktoś poda samą wartość.
const DOMYSLNE = { '0:4': 1, '0:5': 2, '0:6': 2, '0:7': 3, '0:8': 3, '1:4': 0, '1:5': 2, '2:1': 0, '4:5': 1, '4:6': 1, '5:2': 0, '5:3': 0 };

const jednostki = (t) => JEDN.filter(([, , l]) => l.some((n) => (n.endsWith('*') ? t.startsWith(n.slice(0, -1)) : t === n)));
// A: obiekt z uSet, uCon i uFmt. Zwraca { x, t, o } albo null.
export function przelicz(t, A) {
  const m = zwykly(t).trim().replace(/^([€$£])\s*([\d.,\s]+)/, '$2$1').match(/^(-?\d[\d\s]*(?:[.,]\d+)?)\s*([^\d\s-][^\s]*)(?:\s+(?:na|w|do|to|in|ile to|nach|zu|en|a|v|=)?\s*([^\d\s]\S*))?$/);
  if (!m) return null;
  const v = Number(m[1].replace(/\s/g, '').replace(',', '.'));
  for (const [d, a] of jednostki(m[2])) {
    const U = A.uSet()[d], nr = (n) => (d === 8 ? U[1].findIndex((x) => x[0] === n) : n), i = nr(a);
    let b;
    if (m[3]) { const z = jednostki(m[3]).find((x) => x[0] === d); if (!z) continue; b = nr(z[1]); }
    else if (d === 8) b = nr(a === 'PLN' ? 'EUR' : 'PLN');
    else b = DOMYSLNE[d + ':' + a];
    if (b === undefined || b < 0 || i < 0 || i === b) continue;
    const w = A.uFmt(A.uCon(d, v, i, b), d);
    if (w) return { t: ulamek(w) + ' ' + U[1][b][0], o: pl(v) + ' ' + U[1][i][0] + (d === 8 ? $t(', średni kurs NBP') : ''), k: ulamek(w).replace(/\u00a0/g, '') };
  }
  return null;
}

/* ---------- narzędzia i ekrany ---------- */
// Nazwa, opis, słowa pomocnicze, ikona, kolor, ekran, stan ekranu i krótsza nazwa na kafelek.
let MIEJSCA;
naJezyk(() => { MIEJSCA = [
  [$t('Kalkulator'), $t('Narzędzia'), $t('liczenie licz oblicz naukowy'), 'kal', 'lim', 'too', { zi: 0 }],
  [$t('Przelicznik jednostek i walut'), $t('Narzędzia'), $t('waluty kurs euro dolar mile cale temperatura'), 'zam', 'lim', 'too', { zi: 1 }, $t('Przelicznik')],
  [$t('Minutnik'), $t('Organizer'), $t('timer odliczanie czas'), 'zeg', 'pin', 'org', { oct: 3, ct: 0 }],
  [$t('Stoper'), $t('Organizer'), $t('czas okrążenia'), 'zeg', 'pin', 'org', { oct: 3, ct: 1 }],
  [$t('Alarmy'), $t('Organizer'), $t('budzik przypomnienie'), 'zeg', 'pin', 'org', { oct: 3, ct: 2 }],
  [$t('Licznik tekstu'), $t('Narzędzia'), $t('znaki słowa sms'), 'txt', 'lim', 'too', { zi: 3 }],
  [$t('Losowanie'), $t('Narzędzia'), $t('los liczby kostka'), 'los', 'lim', 'too', { zi: 4 }],
  [$t('Kody QR'), $t('Narzędzia'), $t('qr wifi skan'), 'qr', 'lim', 'too', { zi: 5 }],
  [$t('Automatyzacje'), $t('Nowe pliki w folderze przerabiają się same'), $t('automatycznie folder obserwuj konwertuj porządkuj reguły'), 'aut', 'lim', 'too', { zi: 14 }],
  [$t('Linijka ekranowa'), $t('Pokaże się od razu'), $t('miara mierzenie piksele'), 'lin', 'ekr', 'linijka'],
  [$t('PDF'), $t('Połącz, podziel albo zmniejsz pliki'), $t('łączenie dzielenie kompresja strony scal'), 'dok', 'org', 'doc', { dtb: 1 }],
  [$t('Tekst z ekranu'), $t('Zaznacz fragment, a tekst trafi do schowka'), $t('ocr zrzut kopiuj odczytaj napis'), 'txt', 'ekr', 'tekst'],
  [$t('Zrzut ekranu'), $t('Strzałki, tekst i zamazywanie danych'), $t('screenshot zdjęcie ekranu wycinek printscreen adnotacje'), 'zrz', 'ekr', 'zrzut', undefined, $t('Zrzut')],
  [$t('Kolor z ekranu'), $t('Zakraplacz z lupą'), $t('kolor pipeta hex rgb paleta barwa'), 'kro', 'ekr', 'kolor'],
  [$t('Zapisane kolory i palety'), $t('Ekran'), $t('kolor hex rgb hsl odcienie'), 'kro', 'ekr', 'ekr', { ei: 13 }, $t('Kolory')],
  [$t('Nagrywanie ekranu'), $t('Ekran'), $t('nagraj film wideo pulpit rec'), 'nag', 'ekr', 'ekr', { ei: 9 }, $t('Nagrywanie')],
  [$t('Zapisane zrzuty'), $t('Ekran'), $t('screenshot obrazy galeria'), 'zrz', 'ekr', 'ekr', { ei: 12 }],
  [$t('Porządki na dysku'), $t('Co zajmuje miejsce, duplikaty, stare pliki'), $t('wolne miejsce kosz sprzątanie pobrane czyszczenie'), 'kos', 'vio', 'res', { rtb: 4 }, $t('Porządki')],
  [$t('Mini widget'), $t('Pogoda, muzyka, notatka i inne na pulpicie'), $t('okienko wierzch'), 'dom', 'ga0', 'set', { se: 7 }],
  [$t('Pobieranie'), $t('Filmy, dźwięk i grafika z internetu'), $t('youtube tiktok pobierz download'), 'pob', 'blu', 'dl'],
  [$t('Konwersja'), $t('Zmiana formatu plików'), $t('konwertuj mp4 mp3 jpg png'), 'kon', 'tea', 'con'],
  [$t('Edycja'), $t('Przycinanie i łączenie'), $t('montaż wideo film przytnij od tyłu odwróć tempo obróć ścieżki dźwięk'), 'edy', 'cor', 'edi'],
  [$t('Dokumenty'), $t('DOCX, PDF, TXT i inne'), $t('word pdf czytaj'), 'dok', 'org', 'doc', { dtb: 0 }],
  [$t('Programy i procesy'), $t('Komputer'), $t('menedżer zadań task manager zakończ zamknij'), 'kom', 'vio', 'res', { rtb: 0 }, $t('Programy')],
  [$t('Wykresy podzespołów'), $t('Komputer'), $t('procesor pamięć karta dysk zasoby temperatura'), 'wyk', 'vio', 'res', { rtb: 1 }, $t('Wykresy')],
  [$t('Autostart'), $t('Co uruchamia się razem z Windows'), $t('start systemu uruchamianie programy wyłącz startup'), 'kom', 'vio', 'res', { rtb: 2 }],
  [$t('Benchmark'), $t('Test szybkości podzespołów'), $t('wydajność procesor pamięć karta dysk ssd wynik porównanie'), 'wyk', 'vio', 'res', { rtb: 3 }],
  [$t('Speedtest'), $t('Internet'), $t('prędkość łącze test'), 'net', 'cya', 'int', { ntab: 0 }],
  [$t('Ping'), $t('Internet'), $t('opóźnienie'), 'net', 'cya', 'int', { ntab: 1 }],
  [$t('Trasa pakietów'), $t('Internet'), $t('traceroute'), 'net', 'cya', 'int', { ntab: 2 }],
  [$t('Urządzenia w sieci'), $t('Internet'), $t('skan wifi router'), 'net', 'cya', 'int', { ntab: 3 }, $t('Urządzenia')],
  [$t('Pogoda'), $t('Prognoza dla Twoich miast'), $t('deszcz temperatura'), 'pog', 'sky', 'wea'],
  [$t('Kalendarz'), $t('Organizer'), $t('wydarzenia'), 'cal', 'pin', 'org', { oct: 0 }],
  [$t('Zadania'), $t('Organizer'), $t('lista todo'), 'cal', 'pin', 'org', { oct: 1 }],
  [$t('Notatnik'), $t('Organizer'), $t('notatki'), 'txt', 'pin', 'org', { oct: 2 }],
  [$t('Kopia danych'), $t('Ustawienia'), $t('eksport import przenieś komputer ustawienia notatki backup'), 'pob', 'ga0', 'set', { se: 8 }],
  [$t('Statystyki'), $t('Ile korzystasz z aplikacji'), '', 'wyk', 'ga0', 'pro', { prt: 1 }],
  [$t('Profil'), $t('Karta, nazwa i avatar'), $t('konto użytkownik zdjęcie'), 'prf', 'ga0', 'pro', { prt: 0 }],
  [$t('Ustawienia'), $t('Motyw, skróty i reszta'), $t('opcje konfiguracja'), 'ust', 'ga0', 'set'],
  [$t('Skróty i schowek'), $t('Ustawienia'), $t('klawisze skrót'), 'ust', 'ga0', 'set', { se: 6 }],
  [$t('Wygląd i motywy'), $t('Ustawienia'), $t('skin kolor ciemny jasny'), 'ust', 'ga0', 'set', { se: 1 }, $t('Wygląd')],
  [$t('Zgłoś błąd'), $t('Zrzut okna i dziennik błędów w jednym pliku'), $t('problem usterka awaria pomoc nie działa'), 'ble', 'org', 'zglos'],
  [$t('Wybór modułów'), $t('Co widać w menu'), $t('ukryj pokaż ekrany moduły menu schowaj'), 'ust', 'ga0', 'set', { se: 9 }, $t('Moduły')],
  [$t('Pulpit'), $t('Ekran główny aplikacji'), $t('heciek tools otwórz start'), 'dom', 'gf5', 'home'],
].map(([t, o, s, ik, c, ekran, stan, kr], nr) => ({ nr, kr: kr || t, id: [ekran, ...Object.values(stan || {})].join('.'), t, o, ik, c, ekran, stan, a: zwykly(t).split(' '), b: zwykly(o + ' ' + s).split(/[ ,]+/) })); });

// Numery i nazwy zmieniają się z wersją i językiem, a id zostaje, więc to ono jest zapisane w Szybkim dostępie.
// ukm: schowane moduły. Ich narzędzi nie pokazujemy na żadnej liście.
export const wszystkie = (ukm) => MIEJSCA.filter((m) => widac(m.ekran, ukm));
export const popularne = (ukm) => { const W = wszystkie(ukm); return ['kal', 'kon', 'wyk', 'zrz', 'pob', 'cal', 'net', 'pog', 'dok', 'edy'].map((i) => W.find((m) => m.ik === i && !['set', 'pro'].includes(m.ekran))).filter(Boolean).slice(0, 3); };
// Każde wpisane słowo musi zaczynać któreś słowo z nazwy albo z opisu. Trafienia w nazwę idą pierwsze.
export function miejsca(t, ukm) {
  const l = zwykly(t).trim().split(/\s+/).filter(Boolean);
  if (!l.length) return [];
  const p = (m) => l.reduce((s, x) => { const w = m.a.findIndex((a) => a.startsWith(x)); return s + (w === 0 ? 0 : w > 0 ? 1 : m.b.some((b) => b.startsWith(x)) ? 4 : 1e3); }, 0);
  return wszystkie(ukm).map((m) => [p(m), m]).filter((x) => x[0] < 1e3).sort((a, b) => a[0] - b[0] || a[1].nr - b[1].nr).map((x) => x[1]).slice(0, 6);
}
