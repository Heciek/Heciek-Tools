//! Pomiar obciążenia komputera: procesor, karta graficzna, pamięć, dyski i sieć.
//! Im mniej potrzebuje okno, tym rzadziej mierzymy. W tle wystarcza krótki odczyt co 15 sekund.
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Condvar, Mutex, OnceLock};
use std::time::{Duration, Instant};
use sysinfo::{CpuRefreshKind, Disks, MemoryRefreshKind, RefreshKind, System};
use tauri::{AppHandle, Emitter};

#[cfg_attr(windows, path = "liczniki_win.rs")]
#[cfg_attr(not(windows), path = "liczniki_inne.rs")]
mod liczniki;
#[path = "menedzer.rs"]
pub mod menedzer;
#[path = "autostart.rs"]
pub mod autostart;

#[derive(Serialize, Clone, Default)]
pub struct Karta {
    pub proc: f64,
    pub temp: Option<f64>,
    pub wat: Option<f64>,
    /// Pobór mocy w procentach limitu, gdy karta nie podaje watów.
    pub moc: Option<f64>,
    pub went: Option<f64>,
    pub obroty: Option<f64>,
    pub vram: Option<f64>,
    /// Taktowanie rdzenia i pamięci karty w MHz.
    pub rdzen: Option<f64>,
    pub pamiec: Option<f64>,
}

#[derive(Serialize, Clone, Default)]
pub struct Probka {
    pub cpu: f64,
    pub rdzenie: Vec<f64>,
    pub ghz: f64,
    /// Taktowanie każdego wątku. Puste, gdy ekran go nie pokazuje.
    pub takty: Vec<f64>,
    /// Czujnik temperatury na płycie głównej, o ile Windows go udostępnia.
    pub temp: Option<f64>,
    pub ram: f64,
    pub ram_gb: f64,
    pub podr_gb: f64,
    /// Pamięć obiecana programom razem z plikiem stronicowania i jej granica.
    pub obiec_gb: f64,
    pub obiec_max: f64,
    pub procesy: u32,
    pub nitki: u32,
    pub uchwyty: u32,
    pub gpu: Option<Karta>,
    pub dysk: f64,
    pub dysk_temp: Option<f64>,
    pub odczyt: f64,
    pub zapis: f64,
    pub pob: f64,
    pub wys: f64,
    pub dzis_pob: u64,
    pub dzis_wys: u64,
    pub czas: u64,
    /// Ile sekund obejmuje ten pomiar.
    pub sek: f64,
}

/// To, co zwracają czujniki systemu. Dyski i sieć podają bajty od poprzedniego odczytu.
#[derive(Default)]
struct Odczyt {
    cpu: f64,
    rdzenie: Vec<f64>,
    ghz: f64,
    takty: Vec<f64>,
    temp: Option<f64>,
    ram: u64,
    ram_razem: u64,
    podr: u64,
    obiecane: u64,
    obiecane_max: u64,
    procesy: u32,
    nitki: u32,
    uchwyty: u32,
    gpu: Option<Karta>,
    dysk: f64,
    dysk_temp: Option<f64>,
    odczyt: u64,
    zapis: u64,
    pob: u64,
    wys: u64,
}

/// Co o pamięci RAM zapisał producent płyty głównej.
#[derive(Default)]
struct PamiecPlyty {
    mts: Option<u32>,
    zajete: u32,
    gniazda: u32,
}

/* ---------- jak często mierzyć ---------- */

#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Potrzeby {
    /// 2: ktoś pracuje w oknie, 1: okno widać, ale używany jest inny program, 0: okna nie widać.
    pub okno: u8,
    /// 2: wykresy w Menedżerze zadań, 1: lista programów, widgety Pulpitu albo ekran Internet, 0: ekran bez pomiarów.
    pub ekran: u8,
    /// Na pulpicie Windows widać mini widget z procesorem.
    pub mini: bool,
}

impl Potrzeby {
    fn okres(self) -> f64 {
        match (self.okno, self.ekran) {
            (0, _) | (_, 0) if self.mini => 2.0,
            (0, _) => 15.0,
            (_, 0) => 5.0,
            (1, _) => 2.0,
            _ => 1.0,
        }
    }
    fn na_zywo(self) -> bool {
        self.okno > 0 && self.ekran > 0
    }
}

static POTRZEBY: (Mutex<Potrzeby>, Condvar) = (Mutex::new(Potrzeby { okno: 0, ekran: 1, mini: false }), Condvar::new());

pub fn ustaw(f: impl FnOnce(&mut Potrzeby)) {
    let mut p = POTRZEBY.0.lock().unwrap();
    let przed = *p;
    f(&mut p);
    if *p != przed {
        POTRZEBY.1.notify_all();
    }
}

/// Usypia wątek do następnego pomiaru. Gdy okno wraca na ekran, budzi go od razu.
fn czekaj(od: Instant) -> Potrzeby {
    let mut p = POTRZEBY.0.lock().unwrap();
    loop {
        let zost = p.okres() - od.elapsed().as_secs_f64();
        if zost <= 0.0 {
            return *p;
        }
        p = POTRZEBY.1.wait_timeout(p, Duration::from_secs_f64(zost)).unwrap().0;
    }
}

/* ---------- historia wykresów ---------- */

const DL: usize = 62;
/// Trzy zakresy wykresów: minuta co 1 s, pięć minut co 5 s i godzina co minutę.
const KROKI: [f64; 3] = [1.0, 5.0, 60.0];

#[derive(Default)]
struct Historia {
    /// zakres, seria, wartości; serie: procesor, pamięć, grafika, dysk, pobieranie, wysyłanie
    d: [[Vec<f64>; 6]; 3],
    suma: [[f64; 6]; 3],
    od: [f64; 3],
}

impl Historia {
    /// Dopisuje pomiar obejmujący `sek` sekund. Długi pomiar z tła zajmuje na wykresie tyle miejsca, ile trwał.
    fn dodaj(&mut self, v: [f64; 6], sek: f64) {
        for (z, krok) in KROKI.into_iter().enumerate() {
            let mut zost = sek.min(krok * DL as f64);
            while zost > 0.001 {
                let ile = zost.min(krok - self.od[z]);
                for (s, x) in self.suma[z].iter_mut().zip(v) {
                    *s += x * ile;
                }
                self.od[z] += ile;
                zost -= ile;
                if self.od[z] + 0.001 >= krok {
                    for (s, d) in self.suma[z].iter_mut().zip(self.d[z].iter_mut()) {
                        d.push((*s / self.od[z] * 100.0).round() / 100.0);
                        if d.len() > DL {
                            d.remove(0);
                        }
                        *s = 0.0;
                    }
                    self.od[z] = 0.0;
                }
            }
        }
    }
}

/* ---------- pomiar ---------- */

#[derive(Default)]
struct Stan {
    ost: Probka,
    hist: Historia,
    dzien: String,
}

fn stan() -> &'static Mutex<Stan> {
    static S: OnceLock<Mutex<Stan>> = OnceLock::new();
    S.get_or_init(Default::default)
}

/// Licznik danych z dzisiaj, żeby po ponownym uruchomieniu nie zaczynał od zera.
pub fn wczytaj_dzis(v: &Value) {
    let mut s = stan().lock().unwrap();
    s.dzien = v["d"].as_str().unwrap_or("").into();
    s.ost.dzis_pob = v["p"].as_u64().unwrap_or(0);
    s.ost.dzis_wys = v["w"].as_u64().unwrap_or(0);
}

pub fn dzis() -> Value {
    let s = stan().lock().unwrap();
    json!({"d": s.dzien, "p": s.ost.dzis_pob, "w": s.ost.dzis_wys})
}

/// Obciążenie w procentach z dwóch odczytów: (czas bezczynności, czas całkowity).
/// `None` oznacza odczyt bez sensu. Wtedy na ekranie zostaje poprzednia wartość, a nie fałszywe 100%.
fn obciazenie(przed: (i64, i64), po: (i64, i64)) -> Option<f64> {
    let (wolne, razem) = (po.0 - przed.0, po.1 - przed.1);
    (razem > 0 && wolne >= 0).then(|| (100.0 - wolne as f64 / razem as f64 * 100.0).clamp(0.0, 100.0))
}

fn zapisz(o: Odczyt, dt: f64) -> Probka {
    const GB: f64 = 1_073_741_824.0;
    let gb = |b: u64| (b as f64 / GB * 100.0).round() / 100.0;
    // Zegar systemu budzi nas o kilka milisekund za późno. Bez zaokrąglenia wykres co jakiś czas by przeskakiwał.
    let sek = if (dt - dt.round()).abs() < 0.12 && dt > 0.5 { dt.round() } else { dt };
    let mut s = stan().lock().unwrap();
    let dz = crate::system::dzien();
    if s.dzien != dz {
        s.dzien = dz;
        s.ost.dzis_pob = 0;
        s.ost.dzis_wys = 0;
    }
    let p = Probka {
        cpu: o.cpu,
        rdzenie: o.rdzenie,
        ghz: o.ghz,
        takty: o.takty,
        temp: o.temp,
        ram: o.ram as f64 / o.ram_razem.max(1) as f64 * 100.0,
        ram_gb: gb(o.ram),
        podr_gb: gb(o.podr),
        obiec_gb: gb(o.obiecane),
        obiec_max: gb(o.obiecane_max),
        procesy: o.procesy,
        nitki: o.nitki,
        uchwyty: o.uchwyty,
        gpu: o.gpu,
        dysk: o.dysk,
        dysk_temp: o.dysk_temp,
        odczyt: o.odczyt as f64 / dt / 1e6,
        zapis: o.zapis as f64 / dt / 1e6,
        pob: o.pob as f64 / dt / 1e6,
        wys: o.wys as f64 / dt / 1e6,
        dzis_pob: s.ost.dzis_pob + o.pob,
        dzis_wys: s.ost.dzis_wys + o.wys,
        czas: System::uptime(),
        sek,
    };
    s.hist.dodaj([p.cpu, p.ram, p.gpu.as_ref().map_or(0.0, |g| g.proc), p.dysk, p.pob, p.wys], sek);
    s.ost = p.clone();
    p
}

pub fn start(app: AppHandle) {
    std::thread::Builder::new()
        .name("zasoby".into())
        .spawn(move || {
            let mut cz = liczniki::Czujniki::nowe();
            let mut t = Instant::now();
            // Pierwszy pomiar robimy od razu, żeby okno otworzyło się z prawdziwymi liczbami.
            std::thread::sleep(Duration::from_millis(250));
            let mut p = Potrzeby { okno: 2, ekran: 1, mini: false };
            loop {
                let dt = t.elapsed().as_secs_f64().max(0.001);
                t = Instant::now();
                let x = zapisz(cz.odczyt(dt, p), dt);
                if p.na_zywo() {
                    let _ = app.emit("zasoby", &x);
                } else if p.mini {
                    let _ = app.emit_to(crate::mini::NAZWA, "zasoby", &x);
                }
                crate::ostrzezenia::sprawdz(&app, x.cpu, dt);
                p = czekaj(t);
            }
        })
        .expect("wątek zasobów");
}

/// Wykresy (`d`), zaczęte sumy (`s`), z ilu sekund one są (`o`), i ostatni pomiar (`p`). Dzięki sumom interfejs liczy dalej sam.
pub fn historia() -> Value {
    let s = stan().lock().unwrap();
    json!({"d": s.hist.d, "s": s.hist.suma, "o": s.hist.od, "p": s.ost})
}

static SPRZET: OnceLock<Value> = OnceLock::new();

/// Rzeczy, które się nie zmieniają: nazwy podzespołów i ilość pamięci.
pub fn sprzet() -> Value {
    SPRZET.get_or_init(|| {
        let s = System::new_with_specifics(RefreshKind::nothing().with_cpu(CpuRefreshKind::nothing()).with_memory(MemoryRefreshKind::nothing().with_ram()));
        let nazwa = s.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default();
        let p = liczniki::pamiec_plyty();
        json!({
            "baza_ghz": liczniki::baza(), "gniazda": [p.zajete, p.gniazda],
            "cpu": nazwa, "rdzenie": System::physical_core_count().unwrap_or(0), "watki": s.cpus().len(),
            "ram_gb": s.total_memory() as f64 / 1_073_741_824.0, "ram_mt": p.mts,
            "gpu": liczniki::karta(), "nazwa": System::host_name(), "system": System::long_os_version(),
        })
    })
    .clone()
}

pub fn na_baterii() -> bool {
    liczniki::na_baterii()
}

pub fn dyski() -> Value {
    let l = Disks::new_with_refreshed_list();
    let mut w: Vec<Value> = vec![];
    for d in l.iter() {
        let m = d.mount_point().to_string_lossy().to_string();
        let raz = d.total_space();
        if raz < 1_000_000_000 || (cfg!(unix) && m != "/") {
            continue;
        }
        let nazwa = d.name().to_string_lossy().to_string();
        w.push(json!({"m": m.trim_end_matches('\\'), "n": nazwa, "raz": raz, "wolne": d.available_space(), "ssd": matches!(d.kind(), sysinfo::DiskKind::SSD), "zew": d.is_removable()}));
    }
    w.sort_by_key(|d| d["m"].as_str().unwrap_or("").to_string());
    let w = json!(w);
    *DYSKI.0.lock().unwrap() = Some(w.clone());
    DYSKI.1.notify_all();
    w
}

static DYSKI: (Mutex<Option<Value>>, Condvar) = (Mutex::new(None), Condvar::new());

/// Podzespoły i dyski z poprzedniego uruchomienia. Odpytanie Windows o kartę graficzną i dyski trwa tyle, co narysowanie całego okna.
static ZNANE: OnceLock<Value> = OnceLock::new();

/// Wczytuje to, co było ostatnio, a w tle sprawdza, czy nadal się zgadza. Okno dostaje poprawkę tylko wtedy, gdy coś się zmieniło.
pub fn podzespoly(app: AppHandle, plik: PathBuf) {
    if let Some(v) = std::fs::read(&plik).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).filter(|v| v["sprzet"].is_object() && v["dyski"].is_array()) {
        let _ = ZNANE.set(v);
    }
    std::thread::spawn(move || {
        let d = std::thread::spawn(dyski);
        let nowe = json!({"sprzet": sprzet(), "dyski": d.join().unwrap_or_else(|_| json!([]))});
        if ZNANE.get() != Some(&nowe) {
            let _ = std::fs::write(&plik, nowe.to_string());
            if ZNANE.get().is_some() {
                let _ = app.emit_to("main", "podzespoly", &nowe);
            }
        }
    });
}

/// Nazwy podzespołów na start okna. Czeka na nie tylko pierwsze uruchomienie.
pub fn znany_sprzet() -> Value {
    match (SPRZET.get(), ZNANE.get()) {
        (None, Some(z)) => z["sprzet"].clone(),
        _ => sprzet(),
    }
}

/// Dyski z poprzedniego odczytu, żeby okno nie czekało, aż rozkręci się uśpiony. Ekran i tak zaraz pyta o świeże.
pub fn ostatnie_dyski() -> Value {
    if let (None, Some(z)) = (&*DYSKI.0.lock().unwrap(), ZNANE.get()) {
        return z["dyski"].clone();
    }
    let (d, _) = DYSKI.1.wait_timeout_while(DYSKI.0.lock().unwrap(), Duration::from_millis(150), |d| d.is_none()).unwrap();
    d.clone().unwrap_or_else(|| json!([]))
}

/* ---------- lista programów ---------- */

/// Jeden działający program. Czas procesora jest w setkach nanosekund, licznik dysku w bajtach.
#[derive(Clone, Default, Debug)]
struct Program {
    pid: u32,
    rodzic: u32,
    start: i64,
    nazwa: String,
    czas: i64,
    ram: u64,
    dysk: u64,
    nitki: u32,
}

/// Lista programów razem z tym, o ile urosły ich liczniki od poprzedniej.
struct Migawka {
    l: Vec<Program>,
    przed: Liczniki,
    dt: f64,
}

/// Czas procesora i bajty dysku każdego procesu. Numery są używane ponownie, więc liczy się też chwila startu.
type Liczniki = HashMap<(u32, i64), (i64, u64)>;

impl Migawka {
    /// Obciążenie to różnica dwóch odczytów. Gdy poprzedniego nie ma albo jest stary, a różnica jest potrzebna, robimy dwa po sobie.
    fn nowa(roznice: bool) -> Self {
        /// Dwa ostatnie odczyty. Starszy przydaje się, gdy ktoś pyta dwa razy z rzędu: z ułamka sekundy wyszłyby przypadkowe liczby.
        static OST: Mutex<Vec<(Instant, Liczniki)>> = Mutex::new(vec![]);
        const KROTKO: Duration = Duration::from_millis(400);
        let licz = |l: &[Program]| l.iter().map(|p| ((p.pid, p.start), (p.czas, p.dysk))).collect::<Liczniki>();
        let mut ost = OST.lock().unwrap();
        ost.retain(|o| o.0.elapsed() < Duration::from_secs(12));
        if roznice && ost.is_empty() {
            ost.push((Instant::now(), licz(&liczniki::programy())));
            std::thread::sleep(Duration::from_millis(500));
        }
        let (t, l) = (Instant::now(), liczniki::programy());
        let i = ost.iter().rposition(|o| t.duration_since(o.0) >= KROTKO).or_else(|| (!ost.is_empty()).then_some(0));
        let (przed, dt) = i.map_or((HashMap::new(), 1.0), |i| (ost[i].1.clone(), t.duration_since(ost[i].0).as_secs_f64().max(0.05)));
        if ost.last().is_none_or(|o| t.duration_since(o.0) >= KROTKO) {
            ost.push((t, licz(&l)));
            if ost.len() > 2 {
                ost.remove(0);
            }
        }
        Self { l, przed, dt }
    }

    /// Procent całego procesora.
    fn cpu(&self, p: &Program) -> f64 {
        static WATKI: OnceLock<f64> = OnceLock::new();
        let w = WATKI.get_or_init(|| std::thread::available_parallelism().map_or(1, |n| n.get()) as f64);
        self.przed.get(&(p.pid, p.start)).map_or(0.0, |o| ((p.czas - o.0).max(0) as f64 / (self.dt * 1e7 * w) * 100.0).min(100.0))
    }

    /// Odczyt i zapis w MB na sekundę.
    fn dysk(&self, p: &Program) -> f64 {
        self.przed.get(&(p.pid, p.start)).map_or(0.0, |o| p.dysk.saturating_sub(o.1) as f64 / self.dt / 1e6)
    }
}

const MY: &str = "heciek-tools.exe";

/// Części systemu Windows. Osobno każda z nich nic nikomu nie mówi, więc liczymy je razem.
const SYSTEM: [&str; 23] = [
    "svchost.exe", "system", "registry", "services.exe", "lsass.exe", "csrss.exe", "wininit.exe", "winlogon.exe", "smss.exe", "dwm.exe", "fontdrvhost.exe", "sihost.exe", "ctfmon.exe", "conhost.exe", "runtimebroker.exe",
    "wmiprvse.exe", "memcompression", "memory compression", "secure system", "taskhostw.exe", "audiodg.exe", "dllhost.exe", "applicationframehost.exe",
];
const WEBVIEW: &str = "msedgewebview2.exe";

/// Do kogo należy program: składniki uruchomione przez Heciek Tools liczą się jako Heciek Tools,
/// a WebView2 innej aplikacji jako ta aplikacja. Zwraca numer właściciela.
fn wlasciciel(p: &Program, wszystkie: &HashMap<u32, &Program>, ja: u32) -> u32 {
    let (mut x, mut gospodarz) = (p, None);
    for _ in 0..12 {
        if x.pid == ja {
            return ja;
        }
        if gospodarz.is_none() && x.nazwa.to_lowercase() != WEBVIEW {
            gospodarz = Some(x.pid);
        }
        // Numery są używane ponownie, więc prawdziwy rodzic musi być starszy od dziecka.
        match wszystkie.get(&x.rodzic) {
            Some(r) if r.start <= x.start && r.pid != x.pid => x = r,
            _ => break,
        }
    }
    if p.nazwa.to_lowercase() == WEBVIEW { gospodarz.unwrap_or(p.pid) } else { p.pid }
}

/// Układa procesy w programy: nazwa pliku, główny proces i wszystkie procesy.
fn grupuj(l: &[Program], ja: u32) -> HashMap<String, (u32, Vec<&Program>)> {
    let wszystkie: HashMap<u32, &Program> = l.iter().map(|p| (p.pid, p)).collect();
    let mut m: HashMap<String, (u32, Vec<&Program>)> = HashMap::new();
    for p in l {
        let w = wlasciciel(p, &wszystkie, ja);
        let n = if w == ja { MY.to_string() } else { wszystkie[&w].nazwa.to_lowercase() };
        let n = if SYSTEM.contains(&n.as_str()) { "system".to_string() } else { n };
        m.entry(n).or_insert((w, vec![])).1.push(p);
    }
    m
}

/// Sumuje wartości według programu i zwraca największe: (nazwa pliku, przykładowy proces, wartość).
fn podlicz(l: &[Program], ja: u32, v: impl Fn(&Program) -> f64, ile: usize) -> Vec<(String, u32, f64)> {
    let mut w: Vec<(String, u32, f64)> = grupuj(l, ja).into_iter().map(|(n, (p, x))| (n, p, x.into_iter().map(&v).sum())).collect();
    w.sort_by(|a, b| b.2.total_cmp(&a.2).then_with(|| a.0.cmp(&b.0)));
    w.truncate(ile);
    w
}

/// Nazwa dla ludzi: "chrome.exe" zamienia na "Google Chrome", czyli nazwę podaną przez producenta.
fn ladna_nazwa(plik: &str, pid: u32) -> String {
    static P: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    match plik {
        "system" => return "System Windows".into(),
        MY => return "Heciek Tools".into(),
        "explorer.exe" => return "Eksplorator plików".into(),
        WEBVIEW => return "Składnik WebView2".into(),
        _ => {}
    }
    let p = P.get_or_init(Default::default);
    if let Some(x) = p.lock().unwrap().get(plik) {
        return x.clone();
    }
    let n = liczniki::opis(pid).filter(|o| (2..=38).contains(&o.chars().count())).unwrap_or_else(|| {
        let s = plik.strip_suffix(".exe").unwrap_or(plik);
        let mut c = s.chars();
        c.next().map_or(String::new(), |a| a.to_uppercase().collect::<String>() + c.as_str())
    });
    p.lock().unwrap().insert(plik.into(), n.clone());
    n
}

/// Programy zużywające najwięcej: `co` to "cpu", "gpu", "ram", "dysk", "siec" albo "naj", czyli dwóch zwycięzców dla Pulpitu.
pub fn procesy(co: &str) -> Value {
    let ja = std::process::id();
    let m = Migawka::nowa(matches!(co, "cpu" | "dysk" | "naj"));
    let cpu = |p: &Program| m.cpu(p);
    let ram = |p: &Program| p.ram as f64 / 1e6;
    let nazwij = |x: (String, u32, f64)| (ladna_nazwa(&x.0, x.1), x.2);
    if co == "naj" {
        let naj = |v: Vec<(String, u32, f64)>| v.into_iter().next().map(nazwij);
        json!({"cpu": naj(podlicz(&m.l, ja, cpu, 1)), "ram": naj(podlicz(&m.l, ja, ram, 1))})
    } else {
        let mapa = match co {
            "gpu" => liczniki::gpu_programow(),
            "siec" => liczniki::polaczenia(),
            _ => HashMap::new(),
        };
        let v = |p: &Program| match co {
            "gpu" | "siec" => mapa.get(&p.pid).copied().unwrap_or(0.0),
            "ram" => ram(p),
            "dysk" => m.dysk(p),
            _ => cpu(p),
        };
        let mut r: Vec<(String, f64)> = vec![];
        for x in podlicz(&m.l, ja, v, 10).into_iter().map(nazwij) {
            // Ten sam program miewa kilka plików, na przykład osobny do odtwarzania w tle.
            match r.iter_mut().find(|y| y.0 == x.0) {
                Some(y) => y.1 += x.1,
                None => r.push(x),
            }
        }
        r.sort_by(|a, b| b.1.total_cmp(&a.1));
        r.truncate(8);
        json!(r)
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn historia_liczy_srednie() {
        let mut h = Historia::default();
        for i in 0..130 {
            h.dodaj([i as f64, 0.0, 0.0, 0.0, 0.0, 0.0], 1.0);
        }
        assert_eq!(h.d[0][0].len(), DL);
        assert_eq!(*h.d[0][0].last().unwrap(), 129.0);
        assert_eq!(h.d[1][0].len(), 26);
        assert_eq!(h.d[1][0][0], 2.0);
        assert_eq!(h.d[2][0], vec![29.5, 89.5]);
    }

    #[test]
    fn historia_z_tla_ma_prawdziwa_os_czasu() {
        let mut h = Historia::default();
        // Cztery pomiary co 15 sekund to minuta: 60 punktów co sekundę, 12 co pięć sekund i jeden co minutę.
        for v in [10.0, 20.0, 30.0, 40.0] {
            h.dodaj([v; 6], 15.0);
        }
        assert_eq!(h.d[0][0].len(), 60);
        assert_eq!((h.d[0][0][0], h.d[0][0][59]), (10.0, 40.0));
        assert_eq!(h.d[1][3].len(), 12);
        assert_eq!(h.d[2][5], vec![25.0]);
        // Pomiary co dwie sekundy trafiają na granicę pięciu sekund w połowie.
        let mut h = Historia::default();
        for v in [1.0, 2.0, 3.0, 4.0, 5.0] {
            h.dodaj([v; 6], 2.0);
        }
        assert_eq!(h.d[0][0].len(), 10);
        assert_eq!(h.d[1][0], vec![1.8, 4.2]);
        // Po uśpieniu komputera na dobę wykres się wypełnia i nic nie trwa wiecznie.
        h.dodaj([7.0; 6], 86_400.0);
        assert!(h.d.iter().all(|z| z.iter().all(|s| s.len() == DL)));
    }

    #[test]
    fn nieudany_odczyt_to_nie_sto_procent() {
        assert_eq!(obciazenie((0, 0), (75, 100)), Some(25.0));
        assert_eq!(obciazenie((0, 0), (0, 100)), Some(100.0));
        // Ten sam odczyt dwa razy, cofnięty licznik, zegar przestawiony wstecz.
        assert_eq!(obciazenie((50, 100), (50, 100)), None);
        assert_eq!(obciazenie((50, 100), (20, 200)), None);
        assert_eq!(obciazenie((50, 100), (60, 90)), None);
        // Bezczynność zaokrąglona w górę daje zero, a nie liczbę ujemną.
        assert_eq!(obciazenie((0, 0), (101, 100)), Some(0.0));
    }

    #[test]
    fn rzadziej_gdy_nikt_nie_patrzy() {
        let o = |okno, ekran| Potrzeby { okno, ekran, mini: false }.okres();
        assert_eq!([o(2, 2), o(2, 1), o(1, 2), o(2, 0), o(1, 0), o(0, 2)], [1.0, 1.0, 2.0, 5.0, 5.0, 15.0]);
        let m = |okno, ekran| Potrzeby { okno, ekran, mini: true }.okres();
        assert_eq!([m(2, 2), m(1, 1), m(2, 0), m(0, 2)], [1.0, 2.0, 2.0, 2.0]);
    }

    fn prog(pid: u32, rodzic: u32, start: i64, nazwa: &str, ram: u64) -> Program {
        Program { pid, rodzic, start, nazwa: nazwa.into(), ram, ..Default::default() }
    }

    #[test]
    fn programy_licza_sie_razem_ze_swoimi_skladnikami() {
        let l = [
            prog(1, 0, 0, "System", 50),
            prog(2, 1, 1, "svchost.exe", 70),
            prog(10, 1, 5, "heciek-tools.exe", 20),
            prog(11, 10, 6, "msedgewebview2.exe", 100),
            prog(12, 11, 7, "msedgewebview2.exe", 80),
            prog(13, 10, 8, "yt-dlp.exe", 40),
            prog(20, 1, 5, "Teams.exe", 30),
            prog(21, 20, 6, "msedgewebview2.exe", 90),
            // Rodzic młodszy od dziecka to przypadkowo ten sam numer, a nie prawdziwy rodzic.
            prog(30, 10, 2, "stary.exe", 5),
        ];
        let w = podlicz(&l, 10, |p| p.ram as f64, 9);
        let ma = |n: &str| w.iter().find(|x| x.0 == n).map(|x| x.2);
        assert_eq!(ma("heciek-tools.exe"), Some(240.0));
        assert_eq!(ma("teams.exe"), Some(120.0));
        assert_eq!(ma("system"), Some(120.0));
        assert_eq!(ma("stary.exe"), Some(5.0));
        assert_eq!(ma(WEBVIEW), None);
        assert_eq!(w[0].0, "heciek-tools.exe");
    }

    #[test]
    fn prawdziwe_czujniki() {
        let mut c = liczniki::Czujniki::nowe();
        std::thread::sleep(Duration::from_millis(600));
        let o = c.odczyt(0.6, Potrzeby { okno: 2, ekran: 2, mini: false });
        assert!((0.0..=100.0).contains(&o.cpu) && !o.rdzenie.is_empty() && o.rdzenie.iter().all(|v| (0.0..=100.0).contains(v)));
        assert!(o.ram > 0 && o.ram < o.ram_razem);
        let l = liczniki::programy();
        let ja = l.iter().find(|p| p.pid == std::process::id()).expect("własny proces na liście");
        assert!(ja.ram > 0 && !ja.nazwa.is_empty());
        let v = procesy("naj");
        assert!(v["ram"][0].as_str().is_some_and(|n| !n.is_empty()) && v["ram"][1].as_f64().unwrap() > 0.0);
        assert!(!procesy("cpu").as_array().unwrap().is_empty());
        eprintln!("procesor {:.1}%, pamięć {} MB, dysk {:.1}%, programów {}, {v}", o.cpu, o.ram / 1_000_000, o.dysk, l.len());
    }
}
