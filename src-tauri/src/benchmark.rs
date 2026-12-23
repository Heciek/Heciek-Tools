//! Benchmark podzespołów. Same testy to gotowe programy, które pobieramy z oficjalnych stron przy pierwszym użyciu:
//! 7-Zip mierzy procesor, clpeak pamięć i kartę graficzną, a DiskSpd Microsoftu dysk.
//! Wersje są stałe i mają zapisane sumy kontrolne, bo wyniki dwóch różnych wersji nie dałyby się porównać.
use crate::{budzik, dane::Dane, http, okno, proces, skladniki, system, zasoby};
use serde_json::{json, Value};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

/// Zmień razem z wersją któregokolwiek programu. Porównujemy tylko wyniki z tym samym numerem.
const WERSJA: u64 = 1;
const KLUCZ: &str = "benchmark";
const RESZTKI: &str = "benchmarkPlik";
const NAJWIECEJ: usize = 50;
const CZESCI: [&str; 4] = ["cpu", "ram", "gpu", "dysk"];

struct Paczka {
    plik: &'static str,
    adres: &'static str,
    suma: &'static str,
    mb: f64,
}

const SIEDEM: Paczka = Paczka {
    plik: "7z2606-extra.7z",
    adres: "https://github.com/ip7z/7zip/releases/download/26.06/7z2606-extra.7z",
    suma: "396c180f12d2247c24b0b1fcd482c6fc2a2700f61211ffede1061dd971f5e104",
    mb: 1.8,
};
/// Mały program 7-Zip, który potrafi tylko rozpakować powyższe archiwum.
const SIEDEM_R: Paczka = Paczka {
    plik: "7zr.exe",
    adres: "https://github.com/ip7z/7zip/releases/download/26.06/7zr.exe",
    suma: "e80db2dad715a6c5adabe292d31ed54e11f4e9b99ca349827b50573b175891bc",
    mb: 0.6,
};
const CLPEAK: Paczka = Paczka {
    plik: "clpeak-3.1.1-Windows-AMD64.zip",
    adres: "https://github.com/krrishnarraj/clpeak/releases/download/3.1.1/clpeak-3.1.1-Windows-AMD64.zip",
    suma: "30ab92526cd5b5605ad4dccfae7cdba856dcb40f5e3637f54e5054d4ebffbf90",
    mb: 14.7,
};
const DISKSPD: Paczka = Paczka {
    plik: "DiskSpd.ZIP",
    adres: "https://github.com/microsoft/diskspd/releases/download/v2.3/DiskSpd.ZIP",
    suma: "18609981e8b04b4f645f1fd182ad0541615fe71722de36a9a933c54f747218a3",
    mb: 3.6,
};

static TRWA: AtomicBool = AtomicBool::new(false);
static PRZERWIJ: AtomicBool = AtomicBool::new(false);
/// To, co pokazuje ekran w trakcie testu. Okno może w tym czasie zniknąć i wrócić, więc pamięta to program.
static STAN: Mutex<Value> = Mutex::new(Value::Null);

fn katalog() -> PathBuf {
    skladniki::podkatalog("benchmark")
}

fn przerwane() -> Result<(), String> {
    if PRZERWIJ.load(Relaxed) { Err("przerwane".into()) } else { Ok(()) }
}

/* ---------- programy testujące ---------- */

/// Program i paczki, z których powstaje.
fn program(czesc: &str) -> (&'static str, &'static [&'static Paczka]) {
    match czesc {
        "cpu" => ("7za.exe", &[&SIEDEM_R, &SIEDEM]),
        "dysk" => ("diskspd.exe", &[&DISKSPD]),
        _ => ("clpeak.exe", &[&CLPEAK]),
    }
}

/// Znacznik mówi, z jakiej paczki jest program. Po zmianie wersji pobierze się nowy.
fn jest(czesc: &str) -> bool {
    let (n, p) = program(czesc);
    katalog().join(n).exists() && std::fs::read_to_string(katalog().join(format!("{n}.suma"))).is_ok_and(|s| s == p[p.len() - 1].suma)
}

fn brakuje(czesci: &[&'static str]) -> Vec<&'static str> {
    let mut w: Vec<&'static str> = vec![];
    for c in czesci.iter().filter(|c| !jest(c)) {
        if !w.iter().any(|x| program(x).0 == program(c).0) {
            w.push(c);
        }
    }
    w
}

fn mb(czesci: &[&'static str]) -> f64 {
    brakuje(czesci).iter().flat_map(|c| program(c).1).map(|p| p.mb).sum()
}

fn zainstaluj(czesc: &str, krok: &mut dyn FnMut(f64)) -> Result<(), String> {
    let (n, paczki) = program(czesc);
    let k = katalog();
    let mut przed = 0.0;
    for p in paczki {
        let cel = k.join(p.plik);
        // Cała paczka mogła zostać po próbie przerwanej tuż przed rozpakowaniem.
        if !skladniki::suma_pliku(&cel).is_ok_and(|s| s == p.suma) {
            http::plik(p.adres, &cel, None, |b, _| {
                krok(przed + (b as f64 / 1e6).min(p.mb));
                !PRZERWIJ.load(Relaxed)
            })?;
        }
        przed += p.mb;
        if skladniki::suma_pliku(&cel)? != p.suma {
            let _ = std::fs::remove_file(&cel);
            return Err("Pobrany program testujący jest uszkodzony. Spróbuj ponownie".into());
        }
    }
    let ost = k.join(paczki[paczki.len() - 1].plik);
    if czesc == "cpu" {
        let zr = k.join(SIEDEM_R.plik);
        let o = proces::polecenie(&zr).current_dir(&k).args(["e", "-y", SIEDEM.plik, "x64/7za.exe"]).stdin(Stdio::null()).output();
        let _ = std::fs::remove_file(zr);
        if !o.is_ok_and(|o| o.status.success()) {
            return Err("Nie udało się rozpakować pobranego pliku".into());
        }
    } else {
        // W paczce DiskSpd są wersje dla dwóch rodzajów procesorów.
        skladniki::rozpakuj_sciezki(&ost, &k, |s| s.ends_with("bin/clpeak.exe") || s == "amd64/diskspd.exe")?;
    }
    let _ = std::fs::remove_file(ost);
    std::fs::write(k.join(format!("{n}.suma")), paczki[paczki.len() - 1].suma).map_err(|_| "Brak miejsca na dysku".to_string())
}

/// Windows spowalnia programy działające w tle, a na procesorach z dwoma rodzajami rdzeni przenosi je na te słabsze.
/// Test ma zmierzyć pełną moc, więc dostaje zwykły priorytet i zakaz oszczędzania.
fn polecenie(n: &str) -> Command {
    let mut c = proces::polecenie(katalog().join(n));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW | NORMAL_PRIORITY_CLASS
        c.creation_flags(0x0800_0000 | 0x0000_0020);
    }
    c.stdin(Stdio::null());
    c
}

#[cfg(windows)]
fn pelna_moc(d: &std::process::Child) {
    use std::os::windows::io::AsRawHandle;
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::Threading::*;
    let s = PROCESS_POWER_THROTTLING_STATE { Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION, ControlMask: PROCESS_POWER_THROTTLING_EXECUTION_SPEED, StateMask: 0 };
    let _ = unsafe { SetProcessInformation(HANDLE(d.as_raw_handle()), ProcessPowerThrottling, &s as *const _ as *const _, size_of_val(&s) as u32) };
}
#[cfg(not(windows))]
fn pelna_moc(_: &std::process::Child) {}

/// Komputer nie może zasnąć w połowie pomiaru.
#[cfg(windows)]
fn nie_spij(wl: bool) {
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_SYSTEM_REQUIRED};
    unsafe { SetThreadExecutionState(if wl { ES_CONTINUOUS | ES_SYSTEM_REQUIRED } else { ES_CONTINUOUS }) };
}
#[cfg(not(windows))]
fn nie_spij(_: bool) {}

/// Uruchamia program, w trakcie zgłasza upływ czasu i zwraca to, co wypisał.
fn uruchom(c: &mut Command, najdluzej: u64, krok: &dyn Fn(f64)) -> Result<String, String> {
    przerwane()?;
    let mut p = proces::uruchom(c.stdout(Stdio::piped()).stderr(Stdio::null())).map_err(|_| "Nie udało się uruchomić testu. Mógł go zablokować antywirus".to_string())?;
    pelna_moc(&p.dziecko);
    // Osobny wątek, bo pełny bufor zatrzymałby program.
    let mut wy = p.dziecko.stdout.take().unwrap();
    let czyta = std::thread::spawn(move || {
        let mut b = vec![];
        let _ = std::io::Read::read_to_end(&mut wy, &mut b);
        String::from_utf8_lossy(&b).to_string()
    });
    let t = Instant::now();
    let stan = loop {
        if let Ok(Some(s)) = p.dziecko.try_wait() {
            break Ok(s);
        }
        let s = t.elapsed().as_secs_f64();
        if PRZERWIJ.load(Relaxed) || s > najdluzej as f64 {
            p.uchwyt().zabij();
            let _ = p.dziecko.wait();
            break Err(if PRZERWIJ.load(Relaxed) { "przerwane" } else { "Test trwał zbyt długo" });
        }
        krok(s);
        std::thread::sleep(Duration::from_millis(500));
    };
    let tekst = czyta.join().unwrap_or_default();
    match stan?.code() {
        Some(0) => Ok(tekst),
        // STATUS_DLL_NOT_FOUND: Windows nie ma biblioteki, z której korzysta program.
        Some(k) if k as u32 == 0xC000_0135 => Err("Brakuje pakietu Microsoft Visual C++ albo sterownika karty graficznej".into()),
        _ => Err("Test zakończył się błędem".into()),
    }
}

/* ---------- testy ---------- */

/// Co widać w trakcie testu: kolejne kroki i ile sekund zwykle zajmują.
fn kroki(czesc: &str) -> &'static [(&'static str, f64)] {
    match czesc {
        "cpu" => &[("jeden", 25.0), ("wiele", 25.0)],
        "ram" => &[("ram", 18.0)],
        "gpu" => &[("gpu", 10.0)],
        _ => &[("plik", 4.0), ("so", 7.0), ("sz", 5.0), ("lo", 7.0), ("lz", 7.0)],
    }
}

/// Ocena 7-Zipa w MIPS: ostatnia liczba w wierszu „Tot:”.
fn ocena(t: &str) -> Option<f64> {
    t.lines().find_map(|l| l.trim().strip_prefix("Tot:"))?.split_whitespace().last()?.parse().ok().filter(|v| *v > 0.0)
}

fn procesor(krok: &dyn Fn(&str, f64)) -> Result<Value, String> {
    let bieg = |n: &str, watki: &[&str]| {
        let t = uruchom(polecenie("7za.exe").arg("b").args(watki), 300, &|s| krok(n, s))?;
        ocena(&t).ok_or_else(|| "Nie udało się odczytać wyniku testu".to_string())
    };
    let jeden = bieg("jeden", &["-mmt1"])?;
    let wiele = bieg("wiele", &[])?;
    let s = zasoby::sprzet();
    Ok(json!({"n": s["cpu"], "watki": s["watki"], "jeden": jeden, "wiele": wiele}))
}

/// clpeak wpisuje do wyniku ścieżkę, z której go uruchomiono, w zapisie używanym przez stare programy.
/// Gdy nazwa użytkownika ma polskie litery, plik nie jest poprawnym UTF-8.
fn wynik(b: &[u8]) -> Option<Value> {
    serde_json::from_str(&String::from_utf8_lossy(b)).ok()
}

/// Wynik clpeak. Pliki leżą w bieżącym folderze i mają proste nazwy, bo ścieżka z polskimi albo japońskimi literami bywa dla niego nieczytelna.
fn clpeak(arg: &[&str], krok: &dyn Fn(f64)) -> Result<Value, String> {
    let k = katalog().join("wynik");
    let _ = std::fs::remove_dir_all(&k);
    std::fs::create_dir_all(&k).map_err(|_| "Brak miejsca na dysku".to_string())?;
    let w = uruchom(polecenie("clpeak.exe").current_dir(&k).args(arg).args(["-o", "w.json"]), 180, krok);
    let j = std::fs::read(k.join("w.json")).ok().and_then(|b| wynik(&b));
    let _ = std::fs::remove_dir_all(&k);
    w?;
    j.ok_or_else(|| "Nie udało się odczytać wyniku testu".into())
}

/// Wartość jednego odczytu, a bez nazwy najlepsza z całego testu.
fn odczyt(urzadzenie: &Value, test: &str, nazwa: Option<&str>) -> Option<f64> {
    let t = urzadzenie["tests"].as_array()?.iter().find(|t| t["id"] == test)?;
    t["metrics"].as_array()?.iter().filter(|m| nazwa.is_none_or(|n| m["id"] == n)).filter_map(|m| m["value"].as_f64()).max_by(f64::total_cmp)
}

fn pamiec(krok: &dyn Fn(&str, f64)) -> Result<Value, String> {
    let j = clpeak(&["--cpu", "--global-memory-bandwidth", "--memory-latency", "--max-time-cpu", "1000"], &|s| krok("ram", s))?;
    let u = &j["devices"][0];
    let pasmo = |n| odczyt(u, "global_memory_bandwidth", Some(n)).map(|v| v / 1e9);
    let odcz = pasmo("read").ok_or("Nie udało się odczytać wyniku testu")?;
    let s = zasoby::sprzet();
    Ok(json!({"gb": s["ram_gb"], "mts": s["ram_mt"], "odczyt": odcz, "kopia": pasmo("copy"), "opoz": odczyt(u, "memory_latency", Some("DRAM")).map(|v| v * 1e9)}))
}

/// Karty z wyniku clpeak, od najszybszej. Pomija procesor, który udaje kartę, i karty widoczne drugi raz przez warstwę zgodności Microsoftu.
fn karty(j: &Value) -> Vec<Value> {
    let mut w: Vec<(f64, Value)> = vec![];
    for u in j["devices"].as_array().into_iter().flatten().filter(|u| u["type"] == "gpu") {
        let n = u["name"].as_str().unwrap_or("").trim();
        let Some(moc) = odczyt(u, "single_precision_compute", None).map(|v| v / 1e12) else { continue };
        if n.starts_with("Microsoft Direct3D12") || w.iter().any(|x| x.1["n"] == n) {
            continue;
        }
        w.push((moc, json!({"n": n, "moc": moc, "pasmo": odczyt(u, "global_memory_bandwidth", None).map(|v| v / 1e9)})));
    }
    w.sort_by(|a, b| b.0.total_cmp(&a.0));
    w.into_iter().map(|x| x.1).collect()
}

fn grafika(krok: &dyn Fn(&str, f64)) -> Result<Value, String> {
    let mut blad = None;
    // Vulkan ma prawie każda karta. Starsze zostają przy OpenCL.
    for api in ["--vulkan", "--opencl"] {
        match clpeak(&[api, "--single-precision-compute", "--global-memory-bandwidth"], &|s| krok("gpu", s)) {
            Ok(j) => {
                let k = karty(&j);
                if !k.is_empty() {
                    return Ok(json!({"karty": k, "api": if api == "--vulkan" { "Vulkan" } else { "OpenCL" }}));
                }
            }
            Err(e) if e == "przerwane" => return Err(e),
            Err(e) => blad = Some(e),
        }
    }
    Err(blad.unwrap_or_else(|| "Nie znaleziono karty graficznej, którą da się zmierzyć".into()))
}

const PLIK: &str = "heciek-benchmark.dat";

/// Gdzie na wybranym dysku położyć plik testowy. Na dysku systemowym nie każdy może pisać poza swoim folderem.
fn miejsce(dysk: &str) -> PathBuf {
    let k = katalog();
    if cfg!(not(windows)) || k.to_string_lossy().to_lowercase().starts_with(&dysk.to_lowercase()) { k.join("dysk") } else { PathBuf::from(format!("{dysk}\\Heciek Tools benchmark")) }
}

/// Usuwa plik testowy i jego folder, ale tylko pusty i tylko nasz.
fn posprzataj(plik: &Path) {
    if plik.file_name().is_some_and(|n| n == PLIK) {
        let _ = std::fs::remove_file(plik);
        if let Some(k) = plik.parent() {
            let _ = std::fs::remove_dir(k);
        }
    }
}

/// Bajty i liczba operacji ze wszystkich wątków, podzielone przez czas.
fn tempo(xml: &str) -> Option<(f64, f64)> {
    let pole = |t: &str, n: &str| -> f64 { t.split(&format!("<{n}>")).skip(1).filter_map(|c| c.split('<').next()?.trim().parse::<f64>().ok()).sum() };
    let czas = pole(xml, "TestTimeSeconds");
    let (b, n) = xml.split("<Thread>").skip(1).map(|w| w.split("</Thread>").next().unwrap_or("")).fold((0.0, 0.0), |a, w| (a.0 + pole(w, "BytesCount"), a.1 + pole(w, "IOCount")));
    (czas > 0.0 && b > 0.0).then(|| (b / czas / 1e6, n / czas))
}

fn dysk(app: &AppHandle, litera: &str, krok: &dyn Fn(&str, f64)) -> Result<Value, String> {
    let l = zasoby::dyski();
    let d = l.as_array().and_then(|l| l.iter().find(|d| d["m"] == litera)).ok_or("Tego dysku już nie ma")?;
    const GB: u64 = 1 << 30;
    if d["wolne"].as_u64().unwrap_or(0) < 3 * GB {
        return Err("Test dysku potrzebuje 3 GB wolnego miejsca".into());
    }
    let k = miejsce(litera);
    let p = k.join(PLIK);
    let dane = app.state::<Dane>();
    dane.ustaw(RESZTKI, json!(p));
    dane.zapisz_jesli_trzeba();
    let w = (|| {
        std::fs::create_dir_all(&k).map_err(|_| "Nie można zapisać pliku testowego na tym dysku".to_string())?;
        wypelnij(&p, GB, &|s| krok("plik", s))?;
        let bieg = |n: &str, arg: &[&str]| {
            // -Su omija pamięć podręczną Windows, a losowa treść nie daje się skompresować kontrolerowi dysku.
            let t = uruchom(polecenie("diskspd.exe").current_dir(&k).args(arg).args(["-t1", "-Su", "-W1", "-Z4M", "-Rxml", PLIK]), 60, &|s| krok(n, s))?;
            tempo(&t).ok_or_else(|| "Nie udało się odczytać wyniku testu".to_string())
        };
        let so = bieg("so", &["-b1M", "-o8", "-d5", "-w0"])?;
        let sz = bieg("sz", &["-b1M", "-o8", "-d3", "-w100"])?;
        let lo = bieg("lo", &["-b4K", "-o1", "-r", "-d5", "-w0"])?;
        let lz = bieg("lz", &["-b4K", "-o1", "-r", "-d5", "-w100"])?;
        Ok(json!({"m": litera, "n": d["n"], "zew": d["zew"], "so": so.0, "sz": sz.0, "lo": lo.0, "lz": lz.0, "loi": lo.1, "lzi": lz.1}))
    })();
    posprzataj(&p);
    dane.ustaw(RESZTKI, Value::Null);
    w
}

/// Plik pełen przypadkowych danych. Pusty dałby zawyżony wynik, bo dysk wie, że nic w nim nie ma.
fn wypelnij(p: &Path, ile: u64, krok: &dyn Fn(f64)) -> Result<(), String> {
    let blad = |_| "Nie można zapisać pliku testowego na tym dysku".to_string();
    let mut f = std::fs::File::create(p).map_err(blad)?;
    let (mut b, mut x, t) = (vec![0u8; 4 << 20], 0x9E37_79B9_7F4A_7C15u64, Instant::now());
    for _ in 0..ile / b.len() as u64 {
        przerwane()?;
        for c in b.chunks_exact_mut(8) {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            c.copy_from_slice(&x.to_le_bytes());
        }
        f.write_all(&b).map_err(blad)?;
        krok(t.elapsed().as_secs_f64());
    }
    f.sync_all().map_err(blad)
}

/* ---------- przebieg ---------- */

fn pokaz(app: &AppHandle, zmien: impl FnOnce(&mut Value)) {
    let s = {
        let mut s = STAN.lock().unwrap();
        zmien(&mut s);
        s.clone()
    };
    if okno::czuwa() {
        let _ = app.emit("benchmark", s);
    }
}

fn przebieg(app: &AppHandle, czesci: &[&'static str], litera: &str) -> Result<Value, String> {
    std::fs::create_dir_all(katalog()).map_err(|_| "Brak miejsca na dysku".to_string())?;
    let razem = mb(czesci);
    let mut przed = 0.0;
    for c in brakuje(czesci) {
        let ost = std::cell::Cell::new(None::<Instant>);
        zainstaluj(c, &mut |n| {
            if ost.get().is_none_or(|t| t.elapsed() > Duration::from_millis(200)) {
                ost.set(Some(Instant::now()));
                pokaz(app, |s| s["pobrano"] = json!((przed + n) / razem * 100.0));
            }
        })?;
        przed += program(c).1.iter().map(|p| p.mb).sum::<f64>();
    }
    pokaz(app, |s| s["pobrano"] = Value::Null);
    let calosc: f64 = czesci.iter().flat_map(|c| kroki(c)).map(|k| k.1).sum();
    let mut zrobione = 0.0;
    let mut w = json!({"id": budzik::teraz(), "wer": WERSJA, "bat": zasoby::na_baterii()});
    let mut udane = 0;
    for c in czesci {
        let moje = kroki(c);
        let krok = |n: &str, s: f64| {
            let i = moje.iter().position(|k| k.0 == n).unwrap_or(0);
            // Czas kroku jest przybliżony, więc pasek czeka tuż przed jego końcem.
            let p = zrobione + moje[..i].iter().map(|k| k.1).sum::<f64>() + s.min(moje[i].1 * 0.96);
            pokaz(app, |x| {
                x["czesc"] = json!(c);
                x["krok"] = json!(n);
                x["proc"] = json!(p / calosc * 100.0);
            });
        };
        krok(moje[0].0, 0.0);
        let r = match *c {
            "cpu" => procesor(&krok),
            "ram" => pamiec(&krok),
            "gpu" => grafika(&krok),
            _ => dysk(app, litera, &krok),
        };
        przerwane()?;
        // Jeden test, który się nie udał, nie zabiera wyników pozostałym.
        match r {
            Ok(v) => {
                udane += 1;
                w[*c] = v;
            }
            Err(e) => w["bl"][*c] = json!(e),
        }
        zrobione += moje.iter().map(|k| k.1).sum::<f64>();
        let teraz = w.clone();
        pokaz(app, |s| s["w"] = teraz);
        // Chwila na ostygnięcie, żeby poprzedni test nie zaniżał następnego.
        std::thread::sleep(Duration::from_secs(1));
    }
    if udane == 0 {
        let e = czesci.iter().find_map(|c| w["bl"][*c].as_str()).unwrap_or("Test zakończył się błędem");
        return Err(e.into());
    }
    Ok(w)
}

pub fn start(app: AppHandle, czesci: Vec<String>, dysk: String) -> Result<(), String> {
    let l: Vec<&'static str> = CZESCI.into_iter().filter(|c| czesci.iter().any(|x| x == c)).collect();
    if l.is_empty() {
        return Err("Wybierz co najmniej jeden podzespół".into());
    }
    if cfg!(not(windows)) {
        return Err("Benchmark działa tylko w Windows".into());
    }
    if TRWA.swap(true, Relaxed) {
        return Err("Test już trwa".into());
    }
    PRZERWIJ.store(false, Relaxed);
    pokaz(&app, |s| *s = json!({"trwa": true, "czesci": l, "proc": 0.0, "w": {}}));
    std::thread::spawn(move || {
        nie_spij(true);
        let w = przebieg(&app, &l, &dysk);
        nie_spij(false);
        let blad = w.as_ref().err().filter(|e| *e != "przerwane").cloned();
        if let Ok(w) = &w {
            zapisz(&app, w.clone());
        }
        TRWA.store(false, Relaxed);
        pokaz(&app, |s| *s = json!({"trwa": false, "id": w.as_ref().ok().map(|w| w["id"].clone()), "blad": blad}));
        // Powiadomienie jest dla kogoś, kto w trakcie testu zajął się czymś innym.
        if (w.is_ok() || blad.is_some()) && !okno::okno(&app).is_some_and(|o| o.is_focused().unwrap_or(false)) {
            system::powiadom(&app, if blad.is_some() { "Benchmark się nie udał" } else { "Benchmark zakończony" }, blad.as_deref().unwrap_or("Wyniki czekają w Menedżerze zadań"));
        }
    });
    Ok(())
}

pub fn przerwij() {
    PRZERWIJ.store(true, Relaxed);
}

/// Przed zamknięciem programu: kończy test i czeka chwilę, aż zniknie plik testowy.
pub fn na_koniec() {
    przerwij();
    let t = Instant::now();
    while TRWA.load(Relaxed) && t.elapsed() < Duration::from_secs(3) {
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// Po nagłym wyłączeniu komputera w trakcie testu mógł zostać plik testowy.
pub fn po_starcie(d: &Dane) {
    if let Some(p) = d.daj(RESZTKI).and_then(|p| p.as_str().map(PathBuf::from)) {
        posprzataj(&p);
        d.ustaw(RESZTKI, Value::Null);
    }
}

/* ---------- zapisane wyniki ---------- */

fn lista(d: &Dane) -> Vec<Value> {
    d.daj(KLUCZ).and_then(|l| l.as_array().cloned()).unwrap_or_default()
}

fn zapisz(app: &AppHandle, w: Value) {
    let d = app.state::<Dane>();
    let mut l = lista(&d);
    l.insert(0, w);
    l.truncate(NAJWIECEJ);
    d.ustaw(KLUCZ, json!(l));
}

pub fn usun(app: &AppHandle, id: u64) {
    let d = app.state::<Dane>();
    let mut l = lista(&d);
    l.retain(|w| w["id"] != id);
    d.ustaw(KLUCZ, json!(l));
}

pub fn stan(app: &AppHandle) -> Value {
    let mb: serde_json::Map<String, Value> = CZESCI.iter().map(|c| (c.to_string(), json!(if jest(c) { 0.0 } else { mb(&[*c]) }))).collect();
    json!({"stan": *STAN.lock().unwrap(), "lista": lista(&app.state::<Dane>()), "mb": mb, "bat": zasoby::na_baterii()})
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn ocena_7zipa() {
        let t = "25:       3411   100   3913   3895  |      52801   100   4713   4700\n----\nAvr:      3397   100   3589   3573  |      55090   100   4822   4801\nTot:             100   4206   4187\n";
        assert_eq!(ocena(t), Some(4187.0));
        assert_eq!(ocena("ERROR: Can't allocate required memory!"), None);
    }

    #[test]
    fn tempo_dysku() {
        let x = "<Profile><RequestCount>1</RequestCount></Profile><TimeSpan><TestTimeSeconds>2.00</TestTimeSeconds><Thread><Id>0</Id><Target><BytesCount>4000000</BytesCount><IOCount>100</IOCount></Target></Thread><Thread><Target><BytesCount>2000000</BytesCount><IOCount>50</IOCount></Target></Thread></TimeSpan>";
        assert_eq!(tempo(x), Some((3.0, 75.0)));
        assert_eq!(tempo("<Results></Results>"), None);
    }

    #[test]
    fn karty_od_najszybszej() {
        let u = |n: &str, t: &str, moc: f64| json!({"name": n, "type": t, "tests": [{"id": "single_precision_compute", "metrics": [{"id": "float", "value": moc / 2.0}, {"id": "float4", "value": moc}, {"id": "x", "status": "unsupported"}]}, {"id": "global_memory_bandwidth", "metrics": [{"id": "float", "value": 4e11}]}]});
        let k = karty(&json!({"devices": [u("Intel UHD", "gpu", 4e11), u("llvmpipe", "cpu", 1e11), u("RTX 5060", "gpu", 2e13), u("RTX 5060", "gpu", 1.9e13), u("Microsoft Direct3D12 (RTX 5060)", "gpu", 1e13)]}));
        assert_eq!(k.len(), 2);
        assert_eq!((k[0]["n"].as_str(), k[0]["moc"].as_f64(), k[0]["pasmo"].as_f64()), (Some("RTX 5060"), Some(20.0), Some(400.0)));
        assert_eq!(k[1]["n"], "Intel UHD");
    }

    #[test]
    fn wynik_z_polska_sciezka() {
        assert_eq!(wynik(b"{\"argv\": [\"C:\\\\Users\\\\Pawe\xb3\\\\clpeak.exe\"], \"a\": 1}").unwrap()["a"], 1);
    }

    #[test]
    fn sprzata_tylko_po_sobie() {
        let k = std::env::temp_dir().join(format!("heciek-bench-{}", std::process::id()));
        std::fs::create_dir_all(&k).unwrap();
        let (moj, obcy) = (k.join(PLIK), k.join("wazne.txt"));
        std::fs::write(&moj, b"x").unwrap();
        std::fs::write(&obcy, b"x").unwrap();
        posprzataj(&obcy);
        posprzataj(&moj);
        assert!(!moj.exists() && obcy.exists());
        std::fs::remove_dir_all(&k).unwrap();
    }

    /// Adresy i sumy kontrolne wszystkich paczek: `cargo test paczki_z_sieci -- --ignored`.
    #[test]
    #[ignore]
    fn paczki_z_sieci() {
        for p in [&SIEDEM, &SIEDEM_R, &CLPEAK, &DISKSPD] {
            let cel = std::env::temp_dir().join(p.plik);
            http::plik(p.adres, &cel, None, |_, _| true).unwrap();
            assert_eq!(skladniki::suma_pliku(&cel).unwrap(), p.suma, "{}", p.plik);
            let mb = cel.metadata().unwrap().len() as f64 / 1e6;
            assert!((mb - p.mb).abs() < 0.1, "{} {mb}", p.plik);
            std::fs::remove_file(cel).unwrap();
        }
    }

    /// Pobiera programy i mierzy naprawdę: `cargo test --target x86_64-pc-windows-gnu benchmark_naprawde -- --ignored --nocapture`.
    /// Bez okna aplikacji nie ma testu dysku, więc tu sprawdzamy jego części osobno.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn benchmark_naprawde() {
        skladniki::ustaw_katalog(std::env::temp_dir().join("heciek-żółć 日本"));
        std::fs::create_dir_all(katalog()).unwrap();
        for c in brakuje(&CZESCI) {
            zainstaluj(c, &mut |_| {}).unwrap();
        }
        assert!(brakuje(&CZESCI).is_empty());
        let nic = |_: &str, _: f64| {};
        println!("{}", pamiec(&nic).unwrap());
        println!("{:?}", grafika(&nic));
        let p = katalog().join(PLIK);
        wypelnij(&p, 256 << 20, &|_| {}).unwrap();
        for a in [&["-b1M", "-o8", "-d2", "-w0"][..], &["-b4K", "-o1", "-r", "-d2", "-w100"]] {
            let t = uruchom(polecenie("diskspd.exe").current_dir(katalog()).args(a).args(["-t1", "-Su", "-W1", "-Z4M", "-Rxml", PLIK]), 60, &|_| {}).unwrap();
            println!("{:?}", tempo(&t).unwrap());
        }
        let _ = std::fs::remove_file(p);
        println!("{}", procesor(&nic).unwrap());
    }
}
