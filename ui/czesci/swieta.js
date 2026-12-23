// Święta w kalendarzu Organizera. Każdy język pokazuje dni wolne swojego kraju, w tym samym języku, dlatego nie ma ich w słownikach.
// Klucze: „miesiąc-dzień”, „w+n” to n dni po Wielkanocy, „miesiąc:n” to n-ty poniedziałek miesiąca (0 ostatni), „k miesiąc-dzień” to kalendarz księżycowy.
import { jezyk } from './jezyk.js';

const SWIETA = {
  pl: { '1-1': 'Nowy Rok', '1-6': 'Trzech Króli', 'w+0': 'Wielkanoc', 'w+1': 'Poniedziałek Wielkanocny', '5-1': 'Święto Pracy', '5-3': 'Święto Konstytucji 3 Maja', 'w+49': 'Zielone Świątki', 'w+60': 'Boże Ciało', '8-15': 'Wniebowzięcie NMP', '11-1': 'Wszystkich Świętych', '11-11': 'Święto Niepodległości', '12-24': 'Wigilia', '12-25': 'Boże Narodzenie', '12-26': 'Drugi dzień świąt' },
  en: { '1-1': 'New Year’s Day', 'w+-2': 'Good Friday', 'w+0': 'Easter Sunday', 'w+1': 'Easter Monday', '5:1': 'Early May bank holiday', '5:0': 'Spring bank holiday', '8:0': 'Summer bank holiday', '12-25': 'Christmas Day', '12-26': 'Boxing Day' },
  de: { '1-1': 'Neujahr', 'w+-2': 'Karfreitag', 'w+0': 'Ostersonntag', 'w+1': 'Ostermontag', '5-1': 'Tag der Arbeit', 'w+39': 'Christi Himmelfahrt', 'w+49': 'Pfingstsonntag', 'w+50': 'Pfingstmontag', '10-3': 'Tag der Deutschen Einheit', '12-24': 'Heiligabend', '12-25': '1. Weihnachtstag', '12-26': '2. Weihnachtstag' },
  es: { '1-1': 'Año Nuevo', '1-6': 'Epifanía del Señor', 'w+-2': 'Viernes Santo', 'w+0': 'Domingo de Pascua', '5-1': 'Fiesta del Trabajo', '8-15': 'Asunción de la Virgen', '10-12': 'Fiesta Nacional de España', '11-1': 'Todos los Santos', '12-6': 'Día de la Constitución', '12-8': 'Inmaculada Concepción', '12-25': 'Navidad' },
  fr: { '1-1': 'Jour de l’an', 'w+0': 'Pâques', 'w+1': 'Lundi de Pâques', '5-1': 'Fête du Travail', '5-8': 'Victoire de 1945', 'w+39': 'Ascension', 'w+50': 'Lundi de Pentecôte', '7-14': 'Fête nationale', '8-15': 'Assomption', '11-1': 'Toussaint', '11-11': 'Armistice de 1918', '12-25': 'Noël' },
  ja: { '1-1': '元日', '1:2': '成人の日', '2-11': '建国記念の日', '2-23': '天皇誕生日', '3-r': '春分の日', '4-29': '昭和の日', '5-3': '憲法記念日', '5-4': 'みどりの日', '5-5': 'こどもの日', '7:3': '海の日', '8-11': '山の日', '9:3': '敬老の日', '9-r': '秋分の日', '10:2': 'スポーツの日', '11-3': '文化の日', '11-23': '勤労感謝の日' },
  zh: { '1-1': '元旦', 'k1-1': '春节', '4-r': '清明节', '5-1': '劳动节', 'k5-5': '端午节', 'k8-15': '中秋节', '10-1': '国庆节' },
  cs: { '1-1': 'Nový rok', 'w+-2': 'Velký pátek', 'w+0': 'Velikonoční neděle', 'w+1': 'Velikonoční pondělí', '5-1': 'Svátek práce', '5-8': 'Den vítězství', '7-5': 'Cyril a Metoděj', '7-6': 'Upálení mistra Jana Husa', '9-28': 'Den české státnosti', '10-28': 'Vznik Československa', '11-17': 'Den boje za svobodu a demokracii', '12-24': 'Štědrý den', '12-25': '1. svátek vánoční', '12-26': '2. svátek vánoční' },
};

function wielkanoc(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, q = Math.floor(b / 4), g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - q - g + 15) % 30, i = Math.floor(c / 4), l = (32 + 2 * (b % 4) + 2 * i - h - c % 4) % 7, m = Math.floor((a + 11 * h + 19 * l) / 433), mo = Math.floor((h + l - 7 * m + 90) / 25);
  return new Date(y, mo - 1, (h + l - 7 * m + 33 * mo + 19) % 32);
}
// Równonoce w Japonii i chińskie święto Qingming wypadają zależnie od roku.
const ruchome = (y, m) => { const n = y - 1980, p = 0.242194 * n - Math.floor(n / 4); return Math.floor((m === 3 ? 20.8431 : m === 9 ? 23.2488 : 5.1018) + p); };
let ksiezyc;

export function swieto(d) {
  const S = SWIETA[jezyk], y = d.getFullYear(), m = d.getMonth() + 1, n = d.getDate();
  let s = S[m + '-' + n];
  if (!s && S[m + '-r'] && ruchome(y, m) === n) s = S[m + '-r'];
  if (!s && d.getDay() === 1) s = S[m + ':' + Math.ceil(n / 7)] || (n + 7 > new Date(y, m, 0).getDate() ? S[m + ':0'] : '');
  if (!s && S['w+0']) s = S['w+' + Math.round((new Date(y, m - 1, n) - wielkanoc(y)) / 864e5)];
  if (!s && S['k1-1']) {
    ksiezyc ||= new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
    const p = Object.fromEntries(ksiezyc.formatToParts(d).map((x) => [x.type, x.value]));
    s = S['k' + p.month + '-' + p.day];
  }
  return s || '';
}
