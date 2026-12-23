// Udaje program w Rust, żeby interfejs dało się uruchomić i zmierzyć w zwykłej przeglądarce. Dane są zawsze takie same.
(() => {
  const P = window.__POMIAR || {};
  let ziarno = 77;
  if (P.stale) Math.random = () => (ziarno = (ziarno * 16807) % 2147483647) / 2147483647;
  const r = ((q) => () => (q = (q * 16807) % 2147483647) / 2147483647)(5);
  const fala = (i, k) => 30 + 20 * Math.sin(i / 5 + k) + r() * 12;
  let nr = 0;
  const probka = () => {
    const i = nr++;
    return { cpu: fala(i, 0), rdzenie: Array.from({ length: 16 }, (_, k) => Math.round(fala(i, k))), ghz: 4.2, takty: Array.from({ length: 16 }, (_, k) => 3.8 + r()), temp: 41, ram: 52 + r(), ram_gb: 16.6, podr_gb: 8.1, obiec_gb: 21, obiec_max: 36, procesy: 241, nitki: 3412, uchwyty: 120000,
      gpu: { proc: fala(i, 2), temp: 52, wat: 61, moc: null, went: 31, obroty: null, vram: 2.3, rdzen: 1800, pamiec: 7000 }, dysk: fala(i, 4) / 4, dysk_temp: 38, odczyt: r() * 9, zapis: r() * 5, pob: r() * 6, wys: r(), dzis_pob: 4.2e9 + i * 1e6, dzis_wys: 3e8, czas: 86400 + i, sek: 1 };
  };
  const seria = (n) => Array.from({ length: 6 }, (_, k) => Array.from({ length: n }, (_, i) => (k > 3 ? fala(i, k) / 10 : fala(i, k))));
  const historia = () => ({ d: [seria(62), seria(62), seria(40)], s: [0, 0, 0].map(() => Array(6).fill(0)), o: [0, 0, 0], p: probka() });
  const programy = Array.from({ length: 90 }, (_, i) => ({ k: 'p' + i + '.exe', n: 'Program ' + (i + 1), t: i < 8 ? 0 : 1, i: 1 + (i % 7), x: false, w: false, od: 1.7e12, nt: 20 }));
  const dz = (i) => new Date(Date.now() + i * 864e5).toISOString().slice(0, 10), h = (f) => Array.from({ length: 168 }, (_, i) => f(i));
  const kod = P.pogoda ?? 2;
  const prognoza = () => JSON.stringify({ utc_offset_seconds: 3600, current: { temperature_2m: 14, apparent_temperature: 12, weather_code: kod, wind_speed_10m: 12 },
    hourly: { temperature_2m: h((i) => 12 + 6 * Math.sin(i / 4)), apparent_temperature: h((i) => 11 + 6 * Math.sin(i / 4)), precipitation_probability: h((i) => (i * 7) % 90), weather_code: h(() => kod), wind_speed_10m: h(() => 12), is_day: h((i) => +(i % 24 > 6 && i % 24 < 19)), relative_humidity_2m: h(() => 60), pressure_msl: h(() => 1013) },
    daily: { time: h(dz).slice(0, 7), weather_code: h(() => kod).slice(0, 7), temperature_2m_max: h((i) => 16 + i).slice(0, 7), temperature_2m_min: h((i) => 7 + i).slice(0, 7), sunrise: h((i) => dz(i) + 'T06:30').slice(0, 7), sunset: h((i) => dz(i) + 'T19:10').slice(0, 7), precipitation_probability_max: h(() => 40).slice(0, 7), wind_speed_10m_max: h(() => 20).slice(0, 7), wind_direction_10m_dominant: h(() => 230).slice(0, 7) } });
  const GB = 1073741824, minutnik = { stan: 0, zostalo: 0, razem: 300 };
  const dyski = [{ m: 'C:', n: '', raz: 931 * GB, wolne: 312 * GB, ssd: true, zew: false }, { m: 'D:', n: 'Dane', raz: 1863 * GB, wolne: 900 * GB, ssd: false, zew: false }];
  const odp = {
    jezyk: () => P.jezyk || 'pl',
    wczytaj: () => ({ dane: P.dane || {}, wersja: '0', sprzet: { baza_ghz: 3.6, gniazda: [2, 4], cpu: 'AMD Ryzen 7 5800X 8-Core Processor', rdzenie: 8, watki: 16, ram_gb: 32, ram_mt: 3600, gpu: { n: 'NVIDIA GeForce RTX 3060', vram: 12 }, nazwa: 'PC', system: 'Windows 11' }, dyski, historia: historia(), zadania: [], skonczone: [], zalegle: [], minutnik: null, mini: { wl: false }, ostrzezenia: [], powrot: false, pobrane: 'C:\\Users\\x\\Downloads', windows: true }),
    pobudka: () => ({ historia: historia(), zadania: [], skonczone: [], zalegle: [], minutnik: null, notatki: null, ostrzezenia: [] }),
    dyski: () => dyski, pomiar: ({ ekran }) => (ekran ? historia() : null), tryb: () => 2, polecenia: () => [], pobierz_tekst: ({ url }) => (/air-quality/.test(url) ? '{"current":{"european_aqi":32}}' : /open-meteo/.test(url) ? prognoza() : Promise.reject('Brak internetu')),
    procesy: ({ co }) => (co === 'naj' ? { cpu: ['Google Chrome', 6.2], ram: ['Google Chrome', 2100] } : Array.from({ length: 8 }, (_, i) => ['Program ' + (i + 1), 20 / (i + 1)])),
    programy: () => ({ l: programy.map((p, i) => ({ ...p, c: Math.round(r() * 90) / 10, r: 2000 / (i + 1), d: r(), g: r() })), p: [] }),
    ikony_programow: () => ({}), odetchnij: () => null, schowek_lista: () => [], zrzuty: () => [], moje_foldery: () => [], dzwonki: () => [], jezyki_tekstu: () => [], programy_startu: () => [], gotowe: () => { window.__gotowe ||= performance.now(); },
    skrot: () => ({}), skroty_ekranu: () => ({}), benchmark_stan: () => ({ wyniki: [], trwa: null }), okienko_dane: () => ({ ust: (P.dane || {}).ust || {}, kur: null, pobrane: 'C:\\', ocj: '' }), okienko_gotowe: () => { window.__gotowe ||= performance.now(); }, mini_gotowe: () => { window.__gotowe ||= performance.now(); },
    skladniki: () => [], pamiec_podreczna: () => 0, autostart: () => false, karta_sieciowa: () => null, okladka: () => null,
  };
  void minutnik;
  const F = {}, S = {};
  let id = 1;
  window.__wolania = {};
  window.__nadaj = (n, x) => (S[n] || []).forEach((k) => F[k] && F[k]({ event: n, id: k, payload: x }));
  window.__probka = () => window.__nadaj('zasoby', probka());
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: P.okno || 'main' }, currentWebview: { label: P.okno || 'main', windowLabel: P.okno || 'main' } },
    transformCallback: (f) => { F[id] = f; return id++; }, unregisterCallback: () => {}, convertFileSrc: (p) => p,
    invoke: async (n, a = {}) => {
      window.__wolania[n] = (window.__wolania[n] || 0) + 1;
      if (n === 'plugin:event|listen') { (S[a.event] ||= []).push(a.handler); return a.handler; }
      return odp[n] ? odp[n](a) : null;
    },
  };
})();
