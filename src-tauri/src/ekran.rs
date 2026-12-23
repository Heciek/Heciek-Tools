//! Zaznaczanie fragmentu ekranu: tekst, nagranie, zrzut z edycją i pobieranie koloru.
//! Tekst rozpoznaje mechanizm wbudowany w Windows, więc obraz nie opuszcza komputera.
//! Zrzut i kolor pracują na zatrzymanym obrazie: jest zrobiony, zanim pojawi się nasze okno, więc łapie też otwarte menu.
use crate::{nagrywanie, okno, pobieranie, system};
use base64::Engine;
use serde::Serialize;
use serde_json::{json, Value};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Prostokąt w pikselach ekranu, liczony od rogu głównego monitora.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Obszar {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

#[derive(Clone)]
pub enum Cel {
    Tekst { jezyk: String },
    Nagranie(nagrywanie::Opcje),
    /// Zrzut z edycją, po tylu sekundach.
    Zrzut { po: u64 },
    Kolor,
}

impl Cel {
    fn kadr(&self) -> bool {
        matches!(self, Cel::Zrzut { .. } | Cel::Kolor)
    }
}

struct Wybor {
    cel: Cel,
    monitory: Vec<Obszar>,
    /// Zatrzymane obrazy monitorów, BGRA. Każdy znika stąd, gdy odbierze go okno.
    klatki: Vec<Option<Vec<u8>>>,
    /// Okno aplikacji było na ekranie, więc po wszystkim ma wrócić.
    wroc: bool,
}

static WYBOR: Mutex<Option<Wybor>> = Mutex::new(None);
/// Okna powstają w osobnym wątku. Nie zaczynamy drugiego zaznaczania, zanim skończy się pierwsze.
static TWORZE: AtomicBool = AtomicBool::new(false);

const NAZWA: &str = "zaznacz-";
/// Tyle milisekund okno aplikacji schodzi z ekranu.
const ZWIJANIE: u64 = 320;

pub fn obszar(m: &Monitor) -> Obszar {
    let (p, r) = (m.position(), m.size());
    Obszar { x: p.x, y: p.y, w: r.width, h: r.height }
}

/// Zwija okno aplikacji, jeśli je widać. Zwraca `true`, gdy ma potem wrócić.
pub fn zwin_okno(app: &AppHandle) -> bool {
    let Some(w) = okno::okno(app) else { return false };
    let widac = w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false);
    if widac {
        let _ = w.minimize();
    }
    widac
}

/// Przyciemnia wszystkie monitory i czeka, aż ktoś zaznaczy fragment. `zwin`: okno aplikacji schodzi z drogi.
pub fn zaznacz(app: &AppHandle, cel: Cel, zwin: bool) -> Result<(), String> {
    if TWORZE.swap(true, Ordering::Relaxed) {
        return Ok(());
    }
    // Drugi raz ten sam skrót nie może skasować rozpoczętej edycji zrzutu.
    if WYBOR.lock().unwrap().as_ref().is_some_and(|w| w.cel.kadr()) && app.webview_windows().keys().any(|n| n.starts_with(NAZWA)) {
        TWORZE.store(false, Ordering::Relaxed);
        return Ok(());
    }
    zamknij(app);
    let monitory: Vec<Obszar> = app.available_monitors().unwrap_or_default().iter().map(obszar).collect();
    if monitory.is_empty() {
        TWORZE.store(false, Ordering::Relaxed);
        return Err("Nie udało się odczytać ekranu".into());
    }
    let adres = match &cel {
        Cel::Tekst { .. } => "zaznacz.html?co=tekst",
        Cel::Nagranie(_) => "zaznacz.html?co=nagranie",
        Cel::Zrzut { .. } => "kadr.html?co=zrzut",
        Cel::Kolor => "kadr.html?co=kolor",
    };
    let wroc = zwin && zwin_okno(app);
    let kadr = cel.kadr();
    let czekaj = Duration::from_secs(if let Cel::Zrzut { po } = cel { po.min(10) } else { 0 }).max(Duration::from_millis(if wroc { ZWIJANIE } else { 0 }));
    *WYBOR.lock().unwrap() = Some(Wybor { cel, monitory: monitory.clone(), klatki: vec![], wroc });
    let a = app.clone();
    // Tworzenie okna w trakcie obsługi zdarzenia blokuje WebView2, dlatego robi to osobny wątek.
    std::thread::spawn(move || {
        if kadr {
            std::thread::sleep(czekaj);
            let k: Vec<_> = monitory.iter().map(|m| zrzut(*m).ok()).collect();
            if k.iter().all(Option::is_none) {
                TWORZE.store(false, Ordering::Relaxed);
                system::powiadom(&a, "Nie udało się zrobić zrzutu ekranu", "Spróbuj jeszcze raz");
                return anuluj(&a);
            }
            if let Some(w) = WYBOR.lock().unwrap().as_mut() {
                w.klatki = k;
            }
        }
        let mut ile = 0;
        for (i, m) in monitory.iter().enumerate() {
            let w = WebviewWindowBuilder::new(&a, format!("{NAZWA}{i}"), WebviewUrl::App(format!("{adres}&nr={i}").into()))
                .title(crate::jezyk::t("Zaznacz fragment ekranu"))
                .decorations(false)
                .transparent(true)
                .shadow(false)
                .resizable(false)
                .always_on_top(true)
                .skip_taskbar(true)
                .visible(false)
                .additional_browser_args(system::PRZEGLADARKA)
                .build();
            if let Ok(w) = w {
                ile += 1;
                let _ = w.set_position(PhysicalPosition::new(m.x, m.y));
                // Rozmiar dopiero na nowym miejscu, bo tam może obowiązywać inna skala.
                let _ = w.set_size(PhysicalSize::new(m.w, m.h));
            }
        }
        TWORZE.store(false, Ordering::Relaxed);
        if ile == 0 {
            anuluj(&a);
        }
    });
    Ok(())
}

/// Okno zaznaczania narysowało się i można je pokazać.
pub fn gotowe(app: &AppHandle, nr: usize) {
    let Some(w) = app.get_webview_window(&format!("{NAZWA}{nr}")) else { return };
    let _ = w.show();
    let m = WYBOR.lock().unwrap().as_ref().and_then(|x| x.monitory.get(nr).copied());
    // Klawisz Esc ma działać na tym ekranie, na którym jest mysz.
    if let (Some(m), Ok(k)) = (m, app.cursor_position()) {
        if (m.x as f64..(m.x + m.w as i32) as f64).contains(&k.x) && (m.y as f64..(m.y + m.h as i32) as f64).contains(&k.y) {
            let _ = w.set_focus();
        }
    }
}

fn zamknij(app: &AppHandle) {
    for (n, w) in app.webview_windows() {
        if n.starts_with(NAZWA) {
            let _ = w.destroy();
        }
    }
}

pub fn anuluj(app: &AppHandle) {
    zamknij(app);
    if WYBOR.lock().unwrap().take().is_some_and(|w| w.wroc) {
        okno::pokaz(app);
    }
}

/// Fragment w granicach monitora. Kliknięcie bez przeciągania oznacza cały ekran.
fn przytnij(m: Obszar, x: f64, y: f64, w: f64, h: f64) -> Obszar {
    if w < 8.0 || h < 8.0 {
        return m;
    }
    let (x0, y0) = (x.round().clamp(0.0, m.w as f64 - 1.0), y.round().clamp(0.0, m.h as f64 - 1.0));
    let (x1, y1) = ((x + w).round().clamp(x0 + 1.0, m.w as f64), (y + h).round().clamp(y0 + 1.0, m.h as f64));
    Obszar { x: m.x + x0 as i32, y: m.y + y0 as i32, w: (x1 - x0) as u32, h: (y1 - y0) as u32 }
}

pub fn zaznaczono(app: &AppHandle, nr: usize, x: f64, y: f64, w: f64, h: f64) {
    zamknij(app);
    let Some(wy) = WYBOR.lock().unwrap().take() else { return };
    let Some(m) = wy.monitory.get(nr).copied() else { return };
    let o = przytnij(m, x, y, w, h);
    match wy.cel {
        Cel::Zrzut { .. } | Cel::Kolor => {}
        Cel::Nagranie(op) => nagrywanie::przygotuj(app, op, o, m, wy.wroc),
        Cel::Tekst { jezyk } => {
            // Przyciemnienie znika z ekranu chwilę po zamknięciu okna.
            std::thread::sleep(Duration::from_millis(180));
            let t = zrzut(o).and_then(|b| rozpoznaj(b, o.w, o.h, &jezyk));
            oddaj_tekst(app, t, wy.wroc);
        }
    }
}

/// Odczytany tekst trafia do schowka i do okna aplikacji.
fn oddaj_tekst(app: &AppHandle, t: Result<String, String>, wroc: bool) {
    let t = t.and_then(|t| if t.is_empty() { Err("W tym miejscu nie widać tekstu".to_string()) } else { Ok(t) });
    let w = t.and_then(|t| arboard::Clipboard::new().and_then(|mut c| c.set_text(t.clone())).map(|_| t).map_err(|_| "Schowek jest zajęty".to_string()));
    if !wroc {
        match &w {
            Ok(t) => system::powiadom(app, "Skopiowano tekst z ekranu", &t.chars().take(160).collect::<String>()),
            Err(e) => system::powiadom(app, "Nie skopiowano tekstu", e),
        }
    }
    let v = match w {
        Ok(t) => json!({"typ": "tekst", "tekst": t, "blad": "", "pokaz": wroc}),
        Err(e) => json!({"typ": "tekst", "tekst": "", "blad": e, "pokaz": wroc}),
    };
    okno::polec(app, v, wroc);
    let _ = app.emit("tekst-koniec", ());
}

/// Tekst z obrazu zapisanego na dysku.
pub fn z_pliku(p: &Path, jezyk: &str) -> Result<String, String> {
    let o = image::open(p).map_err(|_| "Nie udało się odczytać tego obrazu".to_string())?.to_rgba8();
    let (w, h) = o.dimensions();
    let mut b = o.into_raw();
    b.chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
    let t = rozpoznaj(b, w, h, jezyk)?;
    if t.is_empty() { Err("Na tym obrazie nie widać tekstu".into()) } else { Ok(t) }
}

/// Mały druk z ekranu rozpoznaje się znacznie lepiej po powiększeniu.
fn powieksz(b: Vec<u8>, w: u32, h: u32, maks: u32) -> (Vec<u8>, u32, u32) {
    use image::{imageops, RgbaImage};
    let bok = w.max(h);
    let k = if bok > maks { maks as f64 / bok as f64 } else if bok <= 1300 && bok * 3 <= maks { 3.0 } else if bok <= 2600 && bok * 2 <= maks { 2.0 } else { 1.0 };
    if k == 1.0 {
        return (b, w, h);
    }
    let (nw, nh) = (((w as f64 * k) as u32).max(1), ((h as f64 * k) as u32).max(1));
    let o = RgbaImage::from_raw(w, h, b).expect("rozmiar zrzutu");
    (imageops::resize(&o, nw, nh, imageops::FilterType::CatmullRom).into_raw(), nw, nh)
}

pub fn jezyki() -> Vec<Value> {
    sys::jezyki().into_iter().map(|(k, n)| json!({"k": k, "n": n})).collect()
}

fn rozpoznaj(b: Vec<u8>, w: u32, h: u32, jezyk: &str) -> Result<String, String> {
    sys::rozpoznaj(b, w, h, jezyk)
}

fn zrzut(o: Obszar) -> Result<Vec<u8>, String> {
    sys::zrzut(o)
}

/* ---------- zrzut z edycją i kolor ---------- */

/// Obraz monitora dla okna: szerokość i wysokość (po 4 bajty), a za nimi piksele RGBA.
pub fn kadr(nr: usize) -> Result<Vec<u8>, String> {
    let (m, b) = {
        let mut w = WYBOR.lock().unwrap();
        let w = w.as_mut().ok_or("Nie udało się zrobić zrzutu ekranu")?;
        (w.monitory.get(nr).copied(), w.klatki.get_mut(nr).and_then(Option::take))
    };
    let (Some(m), Some(b)) = (m, b) else { return Err("Nie udało się zrobić zrzutu ekranu".into()) };
    let mut w = Vec::with_capacity(b.len() + 8);
    w.extend(m.w.to_le_bytes());
    w.extend(m.h.to_le_bytes());
    w.extend(b);
    w[8..].chunks_exact_mut(4).for_each(|p| p.swap(0, 2));
    Ok(w)
}

/// Ktoś zaczął pracę na jednym monitorze, więc pozostałe wracają do zwykłego widoku.
pub fn tylko(app: &AppHandle, nr: usize) {
    if let Some(w) = WYBOR.lock().unwrap().as_mut() {
        w.klatki.clear();
    }
    let moje = format!("{NAZWA}{nr}");
    for (n, w) in app.webview_windows() {
        if n.starts_with(NAZWA) && n != moje {
            let _ = w.destroy();
        }
    }
}

fn zakoncz_kadr(app: &AppHandle) -> bool {
    zamknij(app);
    WYBOR.lock().unwrap().take().is_some_and(|w| w.wroc)
}

pub fn folder_zrzutow(app: &AppHandle) -> PathBuf {
    app.path().picture_dir().unwrap_or_else(|_| system::folder_domyslny(app)).join("Heciek Tools")
}

/// Gotowy zrzut trafia do schowka, do folderu albo w oba miejsca. Okno znika dopiero, gdy się udało, żeby praca nie przepadła.
pub fn oddaj_zrzut(app: &AppHandle, w: u32, h: u32, b: Vec<u8>, kopiuj: bool, zapisz: bool, czas: &str) -> Result<(), String> {
    if w == 0 || h == 0 || b.len() != w as usize * h as usize * 4 {
        return Err("Nie udało się zrobić zrzutu ekranu".into());
    }
    if kopiuj {
        let o = arboard::ImageData { width: w as usize, height: h as usize, bytes: std::borrow::Cow::Borrowed(&b) };
        arboard::Clipboard::new().and_then(|mut c| c.set_image(o)).map_err(|_| "Schowek jest zajęty".to_string())?;
    }
    let plik = if zapisz { Some(zapisz_zrzut(&folder_zrzutow(app), w, h, b, czas)?) } else { None };
    let wroc = zakoncz_kadr(app);
    if !wroc {
        match &plik {
            Some(p) if !kopiuj => system::powiadom(app, "Zapisano zrzut ekranu", &p.file_name().unwrap_or_default().to_string_lossy()),
            _ => system::powiadom(app, "Skopiowano zrzut ekranu", "Wklejisz go skrótem Ctrl + V"),
        }
    }
    okno::polec(app, json!({"typ": "zrzut", "plik": plik, "kopia": kopiuj, "pokaz": wroc}), wroc);
    Ok(())
}

fn zapisz_zrzut(k: &Path, w: u32, h: u32, b: Vec<u8>, czas: &str) -> Result<PathBuf, String> {
    const NIE: &str = "Nie udało się zapisać zrzutu ekranu";
    std::fs::create_dir_all(k).map_err(|_| NIE)?;
    let p = pobieranie::wolna(k.join(pobieranie::nazwa_pliku(&format!("{} {czas}", crate::jezyk::t("Zrzut"))) + ".png"));
    let o = image::DynamicImage::ImageRgba8(image::RgbaImage::from_raw(w, h, b).ok_or(NIE)?).into_rgb8();
    if o.save(&p).is_err() {
        let _ = std::fs::remove_file(&p);
        return Err(NIE.into());
    }
    Ok(p)
}

/// Ostatnie zrzuty z folderu, od najnowszego, z miniaturami.
pub fn zrzuty(k: &Path, podreczna: &Path, ile: usize) -> Vec<Value> {
    let mut l: Vec<_> = std::fs::read_dir(k).into_iter().flatten().flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|r| r.eq_ignore_ascii_case("png"))).filter_map(|p| Some((p.metadata().ok()?.modified().ok()?, p))).collect();
    l.sort_by(|a, b| b.cmp(a));
    l.into_iter()
        .take(ile)
        .filter_map(|(_, p)| {
            let mut o = system::opis_pliku(&p)?;
            o["mini"] = miniatura(&p, podreczna).map_or(Value::Null, |b| format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(b)).into());
            Some(o)
        })
        .collect()
}

fn miniatura(p: &Path, k: &Path) -> Option<Vec<u8>> {
    let mut h = std::hash::DefaultHasher::new();
    (p, p.metadata().ok()?.modified().ok()).hash(&mut h);
    let cel = k.join(format!("klatki-zrzut-{:016x}.jpg", h.finish()));
    if let Ok(b) = std::fs::read(&cel) {
        return Some(b);
    }
    std::fs::create_dir_all(k).ok()?;
    image::open(p).ok()?.thumbnail(240, 160).into_rgb8().save(&cel).ok()?;
    std::fs::read(&cel).ok()
}

/// Zapisany zrzut jeszcze raz do schowka.
pub fn kopiuj_plik(p: &Path) -> Result<(), String> {
    let o = image::open(p).map_err(|_| "Nie udało się odczytać tego obrazu".to_string())?.into_rgba8();
    let o = arboard::ImageData { width: o.width() as usize, height: o.height() as usize, bytes: o.into_raw().into() };
    arboard::Clipboard::new().and_then(|mut c| c.set_image(o)).map_err(|_| "Schowek jest zajęty".into())
}

const KOLOROW: usize = 32;
const PALET: usize = 24;

/// Dopisuje kolory do zapamiętanych. Kilka naraz tworzy też paletę.
fn dopisz(stan: Value, nowe: &[String], teraz: u64) -> Value {
    let lista = |k: &str| stan[k].as_array().cloned().unwrap_or_default();
    let (mut kh, mut kp) = (lista("kh"), lista("kp"));
    for n in nowe {
        kh.retain(|x| x != n);
        kh.insert(0, json!(n));
    }
    kh.truncate(KOLOROW);
    if nowe.len() > 1 {
        kp.insert(0, json!({"t": teraz, "k": nowe}));
        kp.truncate(PALET);
    }
    json!({"kh": kh, "kp": kp, "kf": stan["kf"].as_u64().unwrap_or(0)})
}

fn kolor_ok(k: &str) -> bool {
    k.len() == 7 && k.starts_with('#') && k[1..].bytes().all(|b| b.is_ascii_hexdigit())
}

/// `tekst` to ostatni kolor w wybranym zapisie. Kolory zapisujemy tutaj, bo okna aplikacji może nie być.
pub fn oddaj_kolory(app: &AppHandle, kolory: Vec<String>, tekst: String) -> Result<(), String> {
    let kolory: Vec<String> = kolory.into_iter().filter(|k| kolor_ok(k)).collect();
    if kolory.is_empty() {
        anuluj(app);
        return Ok(());
    }
    arboard::Clipboard::new().and_then(|mut c| c.set_text(tekst.clone())).map_err(|_| "Schowek jest zajęty".to_string())?;
    let mut stan = Value::Null;
    if let Some(d) = app.try_state::<crate::dane::Dane>() {
        let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
        stan = dopisz(d.daj("kolory").unwrap_or_default(), &kolory, t);
        d.ustaw("kolory", stan.clone());
    }
    let wroc = zakoncz_kadr(app);
    if !wroc {
        system::powiadom(app, if kolory.len() > 1 { "Zapisano paletę kolorów" } else { "Skopiowano kolor" }, &tekst);
    }
    okno::polec(app, json!({"typ": "kolory", "stan": stan, "kolor": kolory.last(), "ile": kolory.len(), "tekst": tekst, "pokaz": wroc}), wroc);
    Ok(())
}

/* ---------- skróty ---------- */

/// Skróty zrzutu i koloru. Ctrl + Alt odpada, bo na polskiej klawiaturze to prawy Alt, którym pisze się ś i ć.
fn skroty() -> [(&'static str, Shortcut); 2] {
    let m = Some(Modifiers::ALT | Modifiers::SHIFT);
    [("sz", Shortcut::new(m, Code::KeyS)), ("sk", Shortcut::new(m, Code::KeyC))]
}

/// Włącza skróty według ustawień i mówi, które naprawdę działają. Zajęty przez inny program próbuje przejąć za każdym razem.
pub fn ustaw_skroty(app: &AppHandle, u: &Value) -> Value {
    let g = app.global_shortcut();
    let mut w = json!({});
    for (k, s) in skroty() {
        let (chce, jest) = (u["zr"][k].as_bool().unwrap_or(true), g.is_registered(s));
        if !chce && jest {
            let _ = g.unregister(s);
        }
        let ok = chce && (jest || g.on_shortcut(s, move |a, _, e| if e.state == ShortcutState::Pressed { let _ = zaznacz(a, if k == "sz" { Cel::Zrzut { po: 0 } } else { Cel::Kolor }, false); }).is_ok());
        w[k] = ok.into();
    }
    w
}

#[cfg(windows)]
mod sys {
    use super::{powieksz, Obszar};
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::Streams::DataWriter;
    use windows::Win32::Graphics::Gdi::*;

    pub fn jezyki() -> Vec<(String, String)> {
        let l = || -> windows::core::Result<Vec<(String, String)>> { OcrEngine::AvailableRecognizerLanguages()?.into_iter().map(|j| Ok((j.LanguageTag()?.to_string(), j.DisplayName()?.to_string()))).collect() };
        l().unwrap_or_default()
    }

    pub fn rozpoznaj(b: Vec<u8>, w: u32, h: u32, jezyk: &str) -> Result<String, String> {
        const BRAK: &str = "Windows nie ma jeszcze rozpoznawania tekstu dla Twojego języka. Dodasz je w ustawieniach Windows: Czas i język, Język i region";
        let silnik = Some(jezyk)
            .filter(|j| !j.is_empty())
            .and_then(|j| OcrEngine::TryCreateFromLanguage(&Language::CreateLanguage(&HSTRING::from(j)).ok()?).ok())
            .or_else(|| OcrEngine::TryCreateFromUserProfileLanguages().ok())
            .ok_or(BRAK)?;
        let maks = OcrEngine::MaxImageDimension().unwrap_or(2600);
        let (b, w, h) = powieksz(b, w, h, maks);
        let praca = || -> windows::core::Result<String> {
            let d = DataWriter::new()?;
            d.WriteBytes(&b)?;
            let o = SoftwareBitmap::CreateCopyFromBuffer(&d.DetachBuffer()?, BitmapPixelFormat::Bgra8, w as i32, h as i32)?;
            let w = silnik.RecognizeAsync(&o)?.join()?;
            let l: windows::core::Result<Vec<String>> = w.Lines()?.into_iter().map(|l| Ok(l.Text()?.to_string())).collect();
            Ok(l?.join("\n"))
        };
        praca().map(|t| t.trim().to_string()).map_err(|_| "Nie udało się odczytać tekstu".into())
    }

    /// Piksele ekranu w kolejności BGRA, od lewego górnego rogu.
    pub fn zrzut(o: Obszar) -> Result<Vec<u8>, String> {
        let (w, h) = (o.w as i32, o.h as i32);
        let mut b = vec![0u8; o.w as usize * o.h as usize * 4];
        let ok = unsafe {
            let e = GetDC(None);
            let p = CreateCompatibleDC(Some(e));
            let m = CreateCompatibleBitmap(e, w, h);
            let stara = SelectObject(p, m.into());
            let mut ok = BitBlt(p, 0, 0, w, h, Some(e), o.x, o.y, SRCCOPY | CAPTUREBLT).is_ok();
            SelectObject(p, stara);
            // Ujemna wysokość oznacza wiersze od góry.
            let mut i = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() }, ..Default::default() };
            ok &= GetDIBits(p, m, 0, o.h, Some(b.as_mut_ptr().cast()), &mut i, DIB_RGB_COLORS) == h;
            let _ = DeleteObject(m.into());
            let _ = DeleteDC(p);
            ReleaseDC(None, e);
            ok
        };
        if !ok {
            return Err("Nie udało się zrobić zrzutu ekranu".into());
        }
        b.chunks_exact_mut(4).for_each(|p| p[3] = 255);
        Ok(b)
    }
}

/// Wersja zastępcza do testów poza systemem Windows.
#[cfg(not(windows))]
mod sys {
    use super::{powieksz, Obszar};
    pub fn jezyki() -> Vec<(String, String)> {
        vec![]
    }
    pub fn rozpoznaj(b: Vec<u8>, w: u32, h: u32, _: &str) -> Result<String, String> {
        let _ = powieksz(b, w, h, 2600);
        Err("Rozpoznawanie tekstu działa tylko w Windows".into())
    }
    pub fn zrzut(_: Obszar) -> Result<Vec<u8>, String> {
        Err("Zrzut ekranu działa tylko w Windows".into())
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn zaznaczenie_miesci_sie_na_monitorze() {
        // Monitor po lewej stronie głównego ma ujemne położenie.
        let m = Obszar { x: -1920, y: 0, w: 1920, h: 1080 };
        assert_eq!(przytnij(m, 100.0, 50.0, 300.0, 200.0), Obszar { x: -1820, y: 50, w: 300, h: 200 });
        assert_eq!(przytnij(m, 1900.0, -20.0, 300.0, 90.0), Obszar { x: -20, y: 0, w: 20, h: 70 });
        assert_eq!(przytnij(m, 500.0, 500.0, 3.0, 2.0), m);
    }

    #[test]
    fn powiekszenie_nie_przekracza_granicy() {
        let r = |w: u32, h: u32, maks| { let (b, x, y) = powieksz(vec![9; (w * h * 4) as usize], w, h, maks); assert_eq!(b.len(), (x * y * 4) as usize); (x, y) };
        assert_eq!(r(300, 100, 2600), (900, 300));
        assert_eq!(r(1200, 40, 2600), (2400, 80));
        assert_eq!(r(1280, 40, 2500), (1280, 40));
        assert_eq!(r(4000, 100, 2000), (2000, 50));
    }

    #[test]
    fn kolory_bez_powtorzen_a_kilka_to_paleta() {
        let k = |l: &[&str]| l.iter().map(|x| x.to_string()).collect::<Vec<_>>();
        let a = dopisz(Value::Null, &k(&["#112233"]), 5);
        assert_eq!(a, json!({"kh": ["#112233"], "kp": [], "kf": 0}));
        let b = dopisz(json!({"kh": ["#000000", "#112233"], "kp": [], "kf": 2}), &k(&["#112233", "#ffffff"]), 7);
        assert_eq!(b, json!({"kh": ["#ffffff", "#112233", "#000000"], "kp": [{"t": 7, "k": ["#112233", "#ffffff"]}], "kf": 2}));
        let duzo: Vec<String> = (0..50).map(|i| format!("#0000{i:02}")).collect();
        assert_eq!(dopisz(b, &duzo, 9)["kh"].as_array().unwrap().len(), KOLOROW);
        assert!(kolor_ok("#a0B1c2") && !kolor_ok("#a0b1c") && !kolor_ok("a0b1c2#") && !kolor_ok("#ąb1c2"));
    }

    #[test]
    fn kadr_oddaje_rgba_z_wymiarami_i_tylko_raz() {
        let m = Obszar { x: 0, y: 0, w: 2, h: 1 };
        *WYBOR.lock().unwrap() = Some(Wybor { cel: Cel::Kolor, monitory: vec![m], klatki: vec![Some(vec![1, 2, 3, 255, 4, 5, 6, 255])], wroc: false });
        assert_eq!(kadr(0).unwrap(), [2, 0, 0, 0, 1, 0, 0, 0, 3, 2, 1, 255, 6, 5, 4, 255]);
        assert!(kadr(0).is_err() && kadr(3).is_err());
        *WYBOR.lock().unwrap() = None;
    }

    #[test]
    fn zrzut_zapisuje_sie_i_wraca_na_liste() {
        let k = std::env::temp_dir().join(format!("zrzuty-{}", std::process::id()));
        let b: Vec<u8> = (0..60 * 40).flat_map(|i| [i as u8, 40, 90, 255]).collect();
        let a = zapisz_zrzut(&k, 60, 40, b.clone(), "2026-12-22 22.36.10").unwrap();
        let c = zapisz_zrzut(&k, 60, 40, b.clone(), "2026-12-22 22.36.10").unwrap();
        assert_ne!(a, c);
        assert_eq!(image::open(&a).unwrap().into_rgba8().into_raw(), b);
        let l = zrzuty(&k, &k.join("mini"), 8);
        assert_eq!(l.len(), 2);
        assert!(l[0]["mini"].as_str().unwrap().starts_with("data:image/jpeg;base64,/9j/"));
        std::fs::remove_dir_all(&k).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn zrzut_ma_piksele() {
        let b = zrzut(Obszar { x: 0, y: 0, w: 64, h: 40 }).unwrap();
        assert_eq!(b.len(), 64 * 40 * 4);
        assert!(b.chunks(4).all(|p| p[3] == 255));
    }
}
