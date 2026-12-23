//! Test szybkości łącza: opóźnienie, pobieranie i wysyłanie.
//! Zaczynamy od Cloudflare. Po kilku testach z jednego adresu Cloudflare odmawia nawet na godzinę, dlatego
//! każde połączenie umie w trakcie pomiaru przejść na publiczny serwer LibreSpeed. Chwile bez danych
//! z powodu odmowy nie są pomiarem łącza, więc nie trafiają ani na wskazówkę, ani do wyniku.
use crate::http;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Read;
use std::net::{SocketAddr, TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// Publiczne serwery z listy LibreSpeed, najbliższe Polsce.
const LIBRE: [(&str, &str); 6] = [
    ("Poznań", "https://speedtest.kamilszczepanski.com"),
    ("Praga, CESNET", "https://speedtest.cesnet.cz/backend"),
    ("Praga, Turris", "https://librespeed.turris.cz/backend"),
    ("Frankfurt, fs-it", "https://speed.fs-it.systems/backend"),
    ("Frankfurt, Clouvider", "https://fra.speedtest.clouvider.net/backend"),
    ("Amsterdam, Clouvider", "https://ams.speedtest.clouvider.net/backend"),
];

const ODMOWA: Duration = Duration::from_secs(600);
const AWARIA: Duration = Duration::from_secs(60);

#[derive(Clone)]
struct Serwer {
    nazwa: String,
    pobierz: String,
    wyslij: String,
    /// Największa paczka, którą serwer przyjmie w jednym zapytaniu.
    paczka: u64,
}

impl Serwer {
    /// Cloudflare odrzuca zapytania od 100 MB, stąd liczba o jeden mniejsza.
    fn cloudflare(baza: &str) -> Self {
        Self { nazwa: "Cloudflare".into(), pobierz: format!("{baza}/__down?bytes=99999999"), wyslij: format!("{baza}/__up"), paczka: 50_000_000 }
    }
    fn libre(nazwa: &str, baza: &str) -> Self {
        Self { nazwa: nazwa.into(), pobierz: format!("{baza}/garbage.php?ckSize=100"), wyslij: format!("{baza}/empty.php"), paczka: 20_000_000 }
    }
    fn adresy(&self) -> Vec<SocketAddr> {
        let (bez, port) = match self.pobierz.strip_prefix("https://") {
            Some(x) => (x, 443),
            None => (self.pobierz.trim_start_matches("http://"), 80),
        };
        let host = bez.split('/').next().unwrap_or("");
        let host = if host.contains(':') { host.to_string() } else { format!("{host}:{port}") };
        host.to_socket_addrs().map(|a| a.collect()).unwrap_or_default()
    }
}

/// Do kiedy nie pytać serwera, który odmówił. Pamiętamy to także między testami.
fn odmowy() -> &'static Mutex<HashMap<String, Instant>> {
    static O: OnceLock<Mutex<HashMap<String, Instant>>> = OnceLock::new();
    O.get_or_init(Default::default)
}

struct Pomiar {
    serwery: Vec<Serwer>,
    zapasowe: OnceLock<Vec<usize>>,
    /// Ile danych przyszło z każdego serwera.
    udzial: Vec<AtomicU64>,
    /// Któryś serwer odpowiedział odmową, więc internet działa.
    odmowil: AtomicBool,
    przerwij: &'static AtomicBool,
    okno: Duration,
}

/// Jeden kierunek testu, wspólny dla wszystkich połączeń.
#[derive(Default)]
struct Bieg {
    bajty: AtomicU64,
    koniec: AtomicBool,
    /// Ile połączeń właśnie przesyła dane, a ile jeszcze szuka serwera.
    czynne: AtomicUsize,
    szukaja: AtomicUsize,
}

enum Wynik {
    Dalej,
    /// Tego serwera nie pytać przez podany czas. Druga wartość mówi, czy odmówił on sam, czy zawiodło połączenie.
    Stop(Duration, bool),
}

/// Zestawienie połączenia TCP to dokładnie jedna podróż do serwera i z powrotem.
fn podroz(a: &SocketAddr) -> Option<f64> {
    let t = Instant::now();
    TcpStream::connect_timeout(a, Duration::from_millis(1500)).ok().map(|_| t.elapsed().as_secs_f64() * 1000.0)
}

impl Pomiar {
    fn nowy(serwery: Vec<Serwer>, przerwij: &'static AtomicBool, okno: Duration) -> Self {
        Self { udzial: serwery.iter().map(|_| AtomicU64::new(0)).collect(), serwery, zapasowe: OnceLock::new(), odmowil: AtomicBool::new(false), przerwij, okno }
    }

    fn dostepny(&self, i: usize) -> bool {
        odmowy().lock().unwrap().get(&self.serwery[i].nazwa).is_none_or(|t| *t < Instant::now())
    }

    fn zablokuj(&self, i: usize, na: Duration) {
        odmowy().lock().unwrap().insert(self.serwery[i].nazwa.clone(), Instant::now() + na);
    }

    /// Serwery zapasowe od najbliższego. Pytamy je dopiero wtedy, gdy są potrzebne.
    fn zapasowe(&self) -> &[usize] {
        self.zapasowe.get_or_init(|| {
            let mut l: Vec<(usize, f64)> = std::thread::scope(|s| {
                let w: Vec<_> = (1..self.serwery.len()).map(|i| s.spawn(move || Some((i, self.serwery[i].adresy().iter().find_map(podroz)?)))).collect();
                w.into_iter().filter_map(|x| x.join().ok().flatten()).collect()
            });
            l.sort_by(|a, b| a.1.total_cmp(&b.1));
            l.into_iter().map(|x| x.0).collect()
        })
    }

    fn wybierz(&self, nr: usize) -> Option<usize> {
        if self.dostepny(0) {
            return Some(0);
        }
        let l: Vec<usize> = self.zapasowe().iter().copied().filter(|i| self.dostepny(*i)).collect();
        // Połączenia dzielimy między dwa najbliższe serwery, żeby jeden zajęty nie zaniżył wyniku.
        (!l.is_empty()).then(|| l[nr % l.len().min(2)])
    }

    fn opoznienie(&self, glos: &dyn Fn(u8, f64)) -> Result<(f64, f64), String> {
        let kolejne = std::iter::once(0).filter(|_| self.dostepny(0)).chain(std::iter::once(()).flat_map(|_| self.zapasowe().iter().copied()));
        for i in kolejne {
            let Some(a) = self.serwery[i].adresy().into_iter().find(|a| podroz(a).is_some()) else { continue };
            let (mut op, mut bledy) = (vec![], 0);
            while op.len() < 10 && bledy < 3 {
                if self.przerwij.load(Relaxed) {
                    return Err("przerwane".into());
                }
                match podroz(&a) {
                    Some(ms) => {
                        op.push(ms);
                        glos(0, ms);
                    }
                    None => bledy += 1,
                }
                std::thread::sleep(self.okno / 6);
            }
            if op.len() >= 5 {
                let wah = op.windows(2).map(|x| (x[0] - x[1]).abs()).sum::<f64>() / (op.len() - 1) as f64;
                op.sort_by(f64::total_cmp);
                return Ok((op[op.len() / 2], wah));
            }
        }
        Err("Brak połączenia z internetem".into())
    }

    fn strumien(&self, b: &Arc<Bieg>, wysylanie: bool, nr: usize) {
        while !b.koniec.load(Relaxed) {
            let Some(i) = self.wybierz(nr) else { break };
            let w = if wysylanie { wyslij(&self.serwery[i], b, &self.udzial[i]) } else { pobierz(&self.serwery[i], b, &self.udzial[i]) };
            match w {
                Wynik::Dalej => {}
                Wynik::Stop(..) if b.koniec.load(Relaxed) => break,
                Wynik::Stop(na, odmowil) => {
                    self.zablokuj(i, na);
                    self.odmowil.fetch_or(odmowil, Relaxed);
                }
            }
        }
        b.szukaja.fetch_sub(1, Relaxed);
    }

    fn kierunek(self: &Arc<Self>, wysylanie: bool, polaczen: usize, glos: &dyn Fn(u8, f64)) -> Result<f64, String> {
        const NAJWIECEJ: usize = 32;
        let b = Arc::new(Bieg { szukaja: AtomicUsize::new(polaczen), ..Default::default() });
        for nr in 0..polaczen {
            let (p, b) = (self.clone(), b.clone());
            std::thread::spawn(move || p.strumien(&b, wysylanie, nr));
        }
        let (start, mut t, mut n, mut okna) = (Instant::now(), Instant::now(), 0u64, Vec::<f64>::new());
        let w = loop {
            std::thread::sleep(self.okno);
            if self.przerwij.load(Relaxed) {
                break Err("przerwane".to_string());
            }
            let (dt, ile) = (t.elapsed().as_secs_f64(), b.bajty.load(Relaxed));
            let nowe = ile.saturating_sub(n);
            (t, n) = (Instant::now(), ile);
            if nowe == 0 && (okna.is_empty() || b.czynne.load(Relaxed) == 0) {
                // Żadne połączenie nie przesyła danych, bo wszystkie szukają serwera. To nie jest zero na łączu.
                if b.szukaja.load(Relaxed) == 0 || start.elapsed() > self.okno * 80 {
                    break Ok(());
                }
                continue;
            }
            okna.push(nowe as f64 * 8.0 / dt / 1e6);
            glos(1 + wysylanie as u8, wskazowka(&okna));
            if okna.len() >= NAJWIECEJ || ustalone(&okna) {
                break Ok(());
            }
        };
        b.koniec.store(true, Relaxed);
        w?;
        // Za mało danych, żeby uczciwie podać wynik.
        let wynik = if okna.len() < 6 { 0.0 } else { srednia(&okna, wysylanie) };
        if wynik <= 0.0 {
            return Err(if self.odmowil.load(Relaxed) { "Serwery testu chwilowo odmawiają. Spróbuj za kilkanaście minut" } else { "Brak połączenia z internetem" }.into());
        }
        Ok(wynik)
    }

    fn calosc(self: &Arc<Self>, glos: &dyn Fn(u8, f64)) -> Result<Value, String> {
        let (ping, wah) = self.opoznienie(glos)?;
        let pob = self.kierunek(false, 6, glos)?;
        let serwer = (0..self.serwery.len()).max_by_key(|i| self.udzial[*i].load(Relaxed)).map(|i| self.serwery[i].nazwa.clone());
        let wys = self.kierunek(true, 4, glos)?;
        Ok(json!({"pob": pob, "wys": wys, "ping": ping, "wah": wah, "serwer": serwer}))
    }
}

/// Średnia z ostatniej sekundy. Wysyłane dane trafiają najpierw do bufora systemu i ruszają z niego porcjami,
/// więc po cichej sekundzie sięgamy dalej wstecz, do ostatniej porcji.
fn wskazowka(okna: &[f64]) -> f64 {
    let ostatnie = okna.iter().rposition(|v| *v > 0.0).unwrap_or(0);
    let o = &okna[okna.len().saturating_sub(4).min(ostatnie)..];
    o.iter().sum::<f64>() / o.len() as f64
}

/// Po pięciu sekundach równej pracy dalsze pobieranie nic już nie mówi, a tylko zużywa dane.
fn ustalone(okna: &[f64]) -> bool {
    if okna.len() < 20 {
        return false;
    }
    let sr = |l: &[f64]| l.iter().sum::<f64>() / l.len() as f64;
    let (a, b) = (sr(&okna[okna.len() - 16..okna.len() - 8]), sr(&okna[okna.len() - 8..]));
    a > 0.0 && (a - b).abs() / a < 0.03
}

/// Pomijamy rozpędzanie łącza, a z reszty najwolniejsze 30% i najszybsze 10% pomiarów.
/// Przy wysyłaniu liczy się cała reszta. Dane ruszają z bufora systemu porcjami, więc cicha chwila
/// i duża porcja tuż po niej to razem jeden prawdziwy pomiar.
fn srednia(okna: &[f64], wysylanie: bool) -> f64 {
    let mut r = okna[(okna.len() / 4).min(okna.len().saturating_sub(1))..].to_vec();
    if !wysylanie {
        r.sort_by(f64::total_cmp);
        r = r[r.len() * 3 / 10..(r.len() - r.len() / 10).max(1)].to_vec();
    }
    r.iter().sum::<f64>() / r.len().max(1) as f64
}

fn blad(e: &ureq::Error) -> Wynik {
    match e {
        ureq::Error::Status(k, r) => {
            let na = r.header("Retry-After").and_then(|v| v.parse().ok()).map(Duration::from_secs).unwrap_or(if matches!(k, 403 | 429) { ODMOWA } else { AWARIA });
            Wynik::Stop(na.min(Duration::from_secs(7200)), true)
        }
        _ => Wynik::Stop(AWARIA, false),
    }
}

fn pobierz(s: &Serwer, b: &Bieg, udzial: &AtomicU64) -> Wynik {
    let r = match http::agent_testu().get(&s.pobierz).call() {
        Ok(r) => r,
        Err(e) => return blad(&e),
    };
    b.czynne.fetch_add(1, Relaxed);
    let (mut r, mut buf, mut razem) = (r.into_reader(), vec![0u8; 128 * 1024], 0u64);
    let w = loop {
        match r.read(&mut buf) {
            // Mało danych zamiast wielkiego pliku to strona z błędem, a nie test.
            Ok(0) if razem < 1_000_000 => break Wynik::Stop(AWARIA, true),
            Ok(0) => break Wynik::Dalej,
            Ok(n) => {
                razem += n as u64;
                b.bajty.fetch_add(n as u64, Relaxed);
                udzial.fetch_add(n as u64, Relaxed);
                if b.koniec.load(Relaxed) {
                    break Wynik::Dalej;
                }
            }
            Err(_) => break Wynik::Stop(AWARIA, false),
        }
    };
    b.czynne.fetch_sub(1, Relaxed);
    w
}

fn wyslij(s: &Serwer, b: &Arc<Bieg>, udzial: &AtomicU64) -> Wynik {
    let moje = Arc::new(AtomicU64::new(0));
    let z = Zrodlo { zost: s.paczka, moje: moje.clone(), b: b.clone() };
    let r = http::agent_testu().post(&s.wyslij).set("Content-Type", "application/octet-stream").set("Content-Length", &s.paczka.to_string()).send(z);
    if moje.load(Relaxed) > 0 {
        b.czynne.fetch_sub(1, Relaxed);
    }
    udzial.fetch_add(moje.load(Relaxed), Relaxed);
    match r {
        Ok(_) => Wynik::Dalej,
        Err(e) => {
            // Dane przyjęte tylko do bufora systemu nie dotarły do serwera, który odmówił.
            if moje.load(Relaxed) < 6_000_000 && !b.koniec.load(Relaxed) {
                b.bajty.fetch_sub(moje.load(Relaxed), Relaxed);
            }
            blad(&e)
        }
    }
}

struct Zrodlo {
    zost: u64,
    moje: Arc<AtomicU64>,
    b: Arc<Bieg>,
}

impl Read for Zrodlo {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        if self.b.koniec.load(Relaxed) {
            return Err(std::io::Error::other("koniec"));
        }
        let n = buf.len().min(self.zost as usize).min(32 * 1024);
        buf[..n].fill(0x5A);
        self.zost -= n as u64;
        // Połączenie liczy się jako czynne dopiero wtedy, gdy serwer zaczął przyjmować dane.
        if n > 0 && self.moje.fetch_add(n as u64, Relaxed) == 0 {
            self.b.czynne.fetch_add(1, Relaxed);
        }
        self.b.bajty.fetch_add(n as u64, Relaxed);
        Ok(n)
    }
}

/* ---------- wejście z okna ---------- */

static TRWA: AtomicBool = AtomicBool::new(false);
static PRZERWIJ: AtomicBool = AtomicBool::new(false);

pub fn przerwij() {
    PRZERWIJ.store(true, Relaxed);
}

pub fn test(app: AppHandle) -> Result<Value, String> {
    if TRWA.swap(true, Relaxed) {
        return Err("Test już trwa".into());
    }
    PRZERWIJ.store(false, Relaxed);
    let l = std::iter::once(Serwer::cloudflare("https://speed.cloudflare.com")).chain(LIBRE.iter().map(|(n, a)| Serwer::libre(n, a))).collect();
    let w = Arc::new(Pomiar::nowy(l, &PRZERWIJ, Duration::from_millis(250))).calosc(&|ph, v| {
        let _ = app.emit("speedtest", json!({"ph": ph, "v": v}));
    });
    TRWA.store(false, Relaxed);
    w
}

#[cfg(test)]
mod testy {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;

    static NIE: AtomicBool = AtomicBool::new(false);

    /// Co serwer robi z zapytaniem o podanym numerze.
    #[derive(Clone, Copy)]
    enum Zachowanie {
        /// Przesyła dane z podaną szybkością w MB/s.
        Dziala(f64),
        /// Działa dla pierwszych zapytań, a potem odmawia i zrywa trwające połączenia po podanym czasie.
        Odmawia(usize, u64),
        /// Wysyła początek i milknie.
        Milknie,
        /// Udaje, że wszystko dobrze, ale zamiast pliku daje krótką stronę.
        Strona,
    }

    struct Atrapa {
        baza: String,
        zapytan: Arc<AtomicUsize>,
    }

    fn serwer(z: Zachowanie) -> Atrapa {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let baza = format!("http://{}", l.local_addr().unwrap());
        let zapytan = Arc::new(AtomicUsize::new(0));
        let ile = zapytan.clone();
        std::thread::spawn(move || {
            for p in l.incoming().flatten() {
                let ile = ile.clone();
                std::thread::spawn(move || obsluz(p, z, &ile));
            }
        });
        Atrapa { baza, zapytan }
    }

    fn obsluz(mut p: TcpStream, z: Zachowanie, ile: &AtomicUsize) -> Option<()> {
        let mut r = BufReader::new(p.try_clone().ok()?);
        let (mut pierwsza, mut w) = (String::new(), String::new());
        r.read_line(&mut pierwsza).ok().filter(|n| *n > 0)?;
        let nr = ile.fetch_add(1, Relaxed);
        let mut dl = 0usize;
        loop {
            w.clear();
            r.read_line(&mut w).ok()?;
            if let Some(v) = w.to_lowercase().strip_prefix("content-length:") {
                dl = v.trim().parse().ok()?;
            }
            if w.trim().is_empty() {
                break;
            }
        }
        let (tempo, koniec) = match z {
            Zachowanie::Dziala(v) => (v, None),
            Zachowanie::Odmawia(n, _) if nr >= n => {
                let _ = p.write_all(b"HTTP/1.1 429 Too Many Requests\r\nRetry-After: 3000\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                return None;
            }
            Zachowanie::Odmawia(_, ms) => (2.0, Some(Duration::from_millis(ms))),
            Zachowanie::Milknie => (0.0, None),
            Zachowanie::Strona => {
                let _ = p.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 12\r\nConnection: close\r\n\r\nNie ma pliku");
                return None;
            }
        };
        let (t, kawalek) = (Instant::now(), vec![1u8; 16 * 1024]);
        let mut n = 0u64;
        let wysylanie = pierwsza.starts_with("POST");
        if !wysylanie {
            let razem: u64 = if pierwsza.contains("bytes=") { 99_999_999 } else { 100 << 20 };
            p.write_all(format!("HTTP/1.1 200 OK\r\nContent-Length: {razem}\r\n\r\n").as_bytes()).ok()?;
        }
        let mut b = vec![0u8; 16 * 1024];
        loop {
            if koniec.is_some_and(|k| t.elapsed() > k) {
                return None;
            }
            if tempo == 0.0 {
                let _ = p.write_all(&kawalek);
                std::thread::sleep(Duration::from_secs(20));
                return None;
            }
            // Dotrzymuje zadanego tempa.
            let cel = Duration::from_secs_f64(n as f64 / (tempo * 1e6));
            if let Some(d) = cel.checked_sub(t.elapsed()) {
                std::thread::sleep(d);
            }
            if wysylanie {
                let k = r.read(&mut b).ok().filter(|k| *k > 0)?;
                n += k as u64;
                if n as usize >= dl {
                    p.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n").ok()?;
                    return None;
                }
            } else {
                p.write_all(&kawalek).ok()?;
                n += kawalek.len() as u64;
            }
        }
    }

    /// Nazwy są wspólne dla całego programu, więc każda próba ma własne.
    fn pomiar(kto: &str, cf: &Atrapa, zapas: &[&Atrapa]) -> Arc<Pomiar> {
        let mut l = vec![Serwer { nazwa: format!("{kto} główny"), ..Serwer::cloudflare(&cf.baza) }];
        l.extend(zapas.iter().enumerate().map(|(i, a)| Serwer::libre(&format!("{kto} zapas {i}"), &a.baza)));
        Arc::new(Pomiar::nowy(l, &NIE, Duration::from_millis(80)))
    }

    /// Uruchamia pomiar i zbiera wszystko, co zobaczyłaby wskazówka.
    fn zbierz(p: &Arc<Pomiar>) -> (Result<Value, String>, Vec<(u8, f64)>) {
        let g = Mutex::new(vec![]);
        let w = p.calosc(&|ph, v| g.lock().unwrap().push((ph, v)));
        (w, g.into_inner().unwrap())
    }

    #[test]
    fn rowne_lacze_daje_prawdziwy_wynik() {
        let a = serwer(Zachowanie::Dziala(10.0));
        let (w, g) = zbierz(&pomiar("rowne", &a, &[]));
        let w = w.unwrap();
        // Sześć połączeń po 10 MB/s to 480 Mb/s, cztery to 320 Mb/s.
        assert!((w["pob"].as_f64().unwrap() - 480.0).abs() < 60.0, "{w}");
        assert!((w["wys"].as_f64().unwrap() - 320.0).abs() < 50.0, "{w}");
        assert!(w["ping"].as_f64().unwrap() < 20.0);
        assert_eq!(w["serwer"], "rowne główny");
        assert!(g.iter().all(|x| x.1 > 0.0));
        // Jedno długie zapytanie na połączenie zamiast dziesiątek krótkich.
        assert_eq!(a.zapytan.load(Relaxed), 10);
    }

    #[test]
    fn odmowa_od_razu_przechodzi_na_zapasowy() {
        let (a, b, c) = (serwer(Zachowanie::Odmawia(0, 0)), serwer(Zachowanie::Dziala(2.0)), serwer(Zachowanie::Dziala(2.0)));
        let (w, g) = zbierz(&pomiar("odmowa", &a, &[&b, &c]));
        let w = w.unwrap();
        assert!((w["pob"].as_f64().unwrap() - 96.0).abs() < 14.0, "{w}");
        assert!(w["serwer"].as_str().unwrap().starts_with("odmowa zapas"));
        assert!(g.iter().all(|x| x.1 > 0.0), "wskazówka nie spada do zera");
        // Następny test w ogóle nie pyta serwera, który prosił o przerwę.
        let ile = a.zapytan.load(Relaxed);
        assert!(ile <= 6);
        assert!(zbierz(&pomiar("odmowa", &a, &[&b, &c])).0.is_ok());
        assert_eq!(a.zapytan.load(Relaxed), ile);
    }

    #[test]
    fn odmowa_w_polowie_nie_daje_zera() {
        let (a, b) = (serwer(Zachowanie::Odmawia(6, 700)), serwer(Zachowanie::Dziala(2.0)));
        let (w, g) = zbierz(&pomiar("polowa", &a, &[&b]));
        let w = w.unwrap();
        assert!((w["pob"].as_f64().unwrap() - 96.0).abs() < 16.0, "{w}");
        assert!(g.iter().all(|x| x.1 > 0.0));
    }

    #[test]
    fn milczacy_serwer_i_strona_z_bledem_sa_pomijane() {
        let (a, b, c) = (serwer(Zachowanie::Strona), serwer(Zachowanie::Milknie), serwer(Zachowanie::Dziala(2.0)));
        let w = zbierz(&pomiar("cisza", &a, &[&b, &c])).0.unwrap();
        assert!(w["pob"].as_f64().unwrap() > 40.0, "{w}");
    }

    #[test]
    fn gdy_wszyscy_odmowia_jest_blad_a_nie_zero() {
        let (a, b) = (serwer(Zachowanie::Odmawia(0, 0)), serwer(Zachowanie::Odmawia(0, 0)));
        let (w, g) = zbierz(&pomiar("nikt", &a, &[&b]));
        assert!(w.unwrap_err().starts_with("Serwery testu"));
        assert!(g.iter().all(|x| x.0 == 0));
        // Brak internetu to inny komunikat.
        let nikt = Atrapa { baza: "http://127.0.0.1:9".into(), zapytan: Default::default() };
        assert_eq!(zbierz(&pomiar("offline", &nikt, &[&nikt])).0.unwrap_err(), "Brak połączenia z internetem");
    }

    #[test]
    fn srednia_pomija_rozped_i_skrajne_pomiary() {
        let mut o = vec![10.0, 30.0, 60.0, 90.0, 95.0];
        o.extend([100.0; 15]);
        o[9] = 0.0;
        o[12] = 400.0;
        assert_eq!(srednia(&o, false), 100.0);
        // Wysyłanie porcjami: trzy ciche pomiary i jeden duży to stałe 50 Mb/s.
        let porcje: Vec<f64> = (0..32).map(|i| if i % 4 == 3 { 200.0 } else { 0.0 }).collect();
        assert_eq!(srednia(&porcje, true), 50.0);
        assert_eq!(wskazowka(&[80.0, 40.0, 60.0, 50.0, 50.0]), 50.0);
        assert_eq!(wskazowka(&[90.0, 0.0, 0.0, 0.0, 0.0, 0.0]), 15.0);
        assert!(ustalone(&[100.0; 20]) && !ustalone(&[100.0; 19]));
        let rosnie: Vec<f64> = (0..24).map(|i| i as f64 * 10.0).collect();
        assert!(!ustalone(&rosnie));
    }
}
