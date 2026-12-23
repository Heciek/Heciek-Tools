//! Zasobnik systemowy, powiadomienia, pliki i zapis danych.
use crate::{automat, benchmark, dane::Dane, ekran, jezyk, mini, nagrywanie, okienko, okno, skladniki, zadania, zasoby, zgloszenie};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager};
use tauri_plugin_notification::NotificationExt;

/// Ustawienia potrzebne poza oknem, na przykład gdy okno jest zamknięte.
pub struct Opcje {
    pub do_zasobnika: AtomicBool,
    pub powiadomienia: AtomicBool,
    /// Ostrzeżenia o dysku i procesorze.
    pub ostrzegaj: AtomicBool,
    pub oszczedzaj: AtomicBool,
}

pub static OPCJE: Opcje = Opcje { do_zasobnika: AtomicBool::new(true), powiadomienia: AtomicBool::new(true), ostrzegaj: AtomicBool::new(true), oszczedzaj: AtomicBool::new(true) };

/// Data w czasie lokalnym, w postaci liczby dni.
pub fn dzien() -> String {
    let s = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64);
    ((s + przesuniecie()) / 86_400).to_string()
}

/// O ile sekund czas lokalny wyprzedza uniwersalny.
#[cfg(windows)]
pub fn przesuniecie() -> i64 {
    use windows::Win32::System::SystemInformation::{GetLocalTime, GetSystemTime};
    let (l, u) = unsafe { (GetLocalTime(), GetSystemTime()) };
    let m = |t: &windows::Win32::Foundation::SYSTEMTIME| t.wHour as i64 * 60 + t.wMinute as i64;
    let d = (l.wDay as i64 - u.wDay as i64).signum() * if (l.wDay as i64 - u.wDay as i64).abs() > 1 { -1 } else { 1 };
    (d * 1440 + m(&l) - m(&u)) * 60
}
#[cfg(not(windows))]
pub fn przesuniecie() -> i64 {
    0
}

/// Ustawienia przeglądarki WebView2. Oba okna muszą mieć takie same, bo dzielą jeden proces.
/// Dźwięk alarmu ma zagrać także wtedy, gdy nikt nie kliknął w okno.
/// Aplikacja ma jeden ekran na stałe, więc zapasowy proces przygotowany na nową kartę tylko zajmowałby pamięć.
pub const PRZEGLADARKA: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,SpareRendererForSitePerProcess --autoplay-policy=no-user-gesture-required";

/// Po zamknięciu pomiaru obszaru okno aplikacji wraca na ekran.
pub static WROC: AtomicBool = AtomicBool::new(false);

/// Ile pikseli przypada na milimetr według danych, które monitor podaje systemowi.
#[cfg(windows)]
pub fn pikseli_na_mm() -> f64 {
    use windows::Win32::Graphics::Gdi::{GetDC, GetDeviceCaps, ReleaseDC, HORZRES, HORZSIZE, LOGPIXELSX};
    unsafe {
        let d = GetDC(None);
        let (px, mm, dpi) = (GetDeviceCaps(Some(d), HORZRES) as f64, GetDeviceCaps(Some(d), HORZSIZE) as f64, GetDeviceCaps(Some(d), LOGPIXELSX) as f64);
        ReleaseDC(None, d);
        let n = if mm > 0.0 { px / mm } else { 0.0 };
        if (2.0..20.0).contains(&n) { n } else { dpi.max(96.0) / 25.4 }
    }
}
#[cfg(not(windows))]
pub fn pikseli_na_mm() -> f64 {
    96.0 / 25.4
}

pub fn zakoncz(app: &AppHandle) {
    benchmark::na_koniec();
    automat::na_koniec();
    nagrywanie::na_koniec();
    zadania::kolejka().zakoncz_wszystko();
    if let Some(d) = app.try_state::<Dane>() {
        d.ustaw("siecDzis", zasoby::dzis());
        d.ustaw("skrzynka", json!(okno::oproznij_skrzynke()));
        d.zapisz_jesli_trzeba();
    }
    app.exit(0);
}

/* ---------- zasobnik ---------- */

pub fn menu_zasobnika(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let m = Menu::new(app)?;
    for (id, n) in [
        ("pokaz", "Otwórz Heciek Tools"),
        ("okienko", "Szybkie okienko"),
        ("schowek", "Historia schowka"),
        ("zrzut", "Zrzut ekranu"),
        ("kolor", "Kolor z ekranu"),
        ("tekst", "Tekst z ekranu"),
        ("mini", "Pokaż lub schowaj mini widget"),
        ("folder", "Otwórz folder z pobranymi"),
        ("zgloszenie", "Zapisz zgłoszenie błędu"),
        ("koniec", "Zakończ"),
    ] {
        m.append(&MenuItem::with_id(app, id, jezyk::t(n), true, None::<&str>)?)?;
    }
    Ok(m)
}

pub fn zasobnik(app: &AppHandle) -> tauri::Result<()> {
    let m = menu_zasobnika(app)?;
    let mut b = TrayIconBuilder::with_id("glowny").tooltip("Heciek Tools").menu(&m).show_menu_on_left_click(false);
    if let Some(i) = app.default_window_icon() {
        b = b.icon(i.clone());
    }
    b.on_menu_event(|a, e| match e.id().as_ref() {
        "pokaz" => okno::pokaz(a),
        "okienko" => okienko::pokaz(a, ""),
        "schowek" => okienko::pokaz(a, "schowek"),
        "tekst" => {
            let ocj = a.try_state::<Dane>().and_then(|d| d.daj("nagrywanie")).and_then(|n| n["ocj"].as_str().map(String::from)).unwrap_or_default();
            if let Err(e) = ekran::zaznacz(a, ekran::Cel::Tekst { jezyk: ocj }, false) {
                powiadom(a, "Nie skopiowano tekstu", &e);
            }
        }
        "zrzut" | "kolor" => {
            let cel = if e.id().as_ref() == "zrzut" { ekran::Cel::Zrzut { po: 0 } } else { ekran::Cel::Kolor };
            if let Err(e) = ekran::zaznacz(a, cel, false) {
                powiadom(a, "Nie udało się zrobić zrzutu ekranu", &e);
            }
        }
        "mini" => {
            let wl = a.try_state::<Dane>().is_some_and(|d| mini::stan(&d).wl);
            mini::zmien(a, json!({"wl": !wl}), None);
        }
        "folder" => {
            let k = a.try_state::<Dane>().and_then(|d| d.daj("ust")).and_then(|u| u["folder"].as_str().map(PathBuf::from)).filter(|p| p.exists()).or_else(|| a.path().download_dir().ok());
            if let Some(k) = k {
                let _ = tauri_plugin_opener::open_path(k, None::<&str>);
            }
        }
        "zgloszenie" => zgloszenie::bez_okna(a),
        _ => zakoncz(a),
    })
    .on_tray_icon_event(|t, e| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
            okno::pokaz(t.app_handle());
        }
    })
    .build(app)?;
    Ok(())
}

/* ---------- powiadomienia ---------- */

pub fn powiadom(app: &AppHandle, tytul: &str, tresc: &str) {
    if OPCJE.powiadomienia.load(Ordering::Relaxed) {
        let _ = app.notification().builder().title(jezyk::t(tytul)).body(jezyk::t(tresc)).show();
    }
}

/// Powiadomienie Windows tylko wtedy, gdy ktoś nie patrzy na okno aplikacji.
pub fn po_zadaniu(app: &AppHandle, z: &zadania::Zadanie) {
    if z.rodzaj == "skl" && z.stan == zadania::Stan::Gotowe {
        return;
    }
    if okno::okno(app).is_some_and(|w| w.is_focused().unwrap_or(false)) {
        return;
    }
    let ok = z.stan == zadania::Stan::Gotowe;
    let n = match (z.rodzaj, ok) {
        ("dl", true) => "Pobrano",
        ("con", true) => "Przekonwertowano",
        ("edi", true) => "Wyeksportowano",
        ("dl" | "skl", false) => "Nie udało się pobrać",
        (_, _) => "Nie udało się zapisać",
    };
    powiadom(app, n, &if let (true, Some((a, b))) = (ok, z.lz) { format!("{}\n{}", z.t, jezyk::t(&format!("Filmy z listy: {a} z {b}"))) } else if ok { z.t.clone() } else { format!("{}\n{}", jezyk::t(&z.t), jezyk::t(&z.info)) });
}

/* ---------- pliki ---------- */

pub fn opis_pliku(p: &Path) -> Option<Value> {
    let m = std::fs::metadata(p).ok()?;
    let zm = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    Some(json!({"p": p, "n": p.file_name()?.to_string_lossy(), "b": m.len(), "k": m.is_dir(), "zm": zm}))
}

pub fn folder_domyslny(app: &AppHandle) -> PathBuf {
    app.path().download_dir().or_else(|_| app.path().home_dir().map(|h| h.join("Downloads"))).unwrap_or_else(|_| PathBuf::from("."))
}

/// Plik trafia do Kosza, więc w razie pomyłki da się go przywrócić.
pub fn do_kosza(p: &Path) {
    kosz(p, false);
}

/// Tak samo, ale gdy plik nie zmieści się w Koszu, Windows najpierw zapyta, zamiast usunąć go na zawsze.
pub fn do_kosza_ostroznie(p: &Path) {
    kosz(p, true);
}

#[cfg(windows)]
fn kosz(p: &Path, pytaj: bool) {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHFileOperationW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FOF_WANTNUKEWARNING, FO_DELETE, SHFILEOPSTRUCTW};
    // Lista ścieżek kończy się dwoma zerami.
    let s: Vec<u16> = p.as_os_str().encode_wide().chain([0, 0]).collect();
    let mut f = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT;
    if pytaj {
        f |= FOF_WANTNUKEWARNING;
    }
    let mut o = SHFILEOPSTRUCTW { wFunc: FO_DELETE, pFrom: PCWSTR(s.as_ptr()), fFlags: f.0 as u16, ..Default::default() };
    unsafe { SHFileOperationW(&mut o) };
}
#[cfg(not(windows))]
fn kosz(_: &Path, _: bool) {}

/// Raz dziennie, w tle, odświeża yt-dlp.
pub fn codzienne(app: AppHandle) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(40));
        loop {
            if let Some(d) = app.try_state::<Dane>() {
                let wl = d.daj("ust").is_none_or(|u| u["upd"] != Value::Bool(false));
                if wl && d.daj("ytdlpDzien") != Some(json!(dzien())) && skladniki::ytdlp().exists() && zadania::kolejka().aktywne() == 0 && skladniki::aktualizuj_ytdlp().is_ok() {
                    d.ustaw("ytdlpDzien", json!(dzien()));
                }
            }
            std::thread::sleep(Duration::from_secs(3600));
        }
    });
}

/// Zapisuje dane sekundę po zmianie. Zwraca czas do następnego zapisu.
pub fn zapisz_dane(app: &AppHandle) -> Duration {
    static SIEC: Mutex<Option<Instant>> = Mutex::new(None);
    const CHWILA: Duration = Duration::from_secs(1);
    let Some(d) = app.try_state::<Dane>() else { return CHWILA };
    // Licznik sieci zmienia się cały czas, więc zapisujemy go rzadko, a w tle jeszcze rzadziej.
    let co = Duration::from_secs(if okno::czuwa() { 300 } else { 1800 });
    let mut s = SIEC.lock().unwrap();
    let t = s.get_or_insert_with(Instant::now);
    if t.elapsed() >= co {
        *t = Instant::now();
        d.ustaw("siecDzis", zasoby::dzis());
    }
    let do_sieci = co - t.elapsed().min(co);
    match d.czeka() {
        Some(c) if c >= CHWILA => {
            d.zapisz_jesli_trzeba();
            // Nieudany zapis, na przykład przy pełnym dysku, ponawiamy po chwili.
            if d.czeka().is_some() { Duration::from_secs(10) } else { do_sieci }
        }
        Some(c) => CHWILA - c,
        None => do_sieci,
    }
}
