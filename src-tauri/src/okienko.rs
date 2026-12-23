//! Szybkie okienko: skrót z każdego miejsca w Windows. Powstaje przy pierwszym użyciu, a nieużywane znika z pamięci
//! (`zwolnij`, o czasie decyduje `ui/okienko.js`, bo tylko ono wie, czy nie trwa w nim jeszcze praca).
use crate::{okno, system};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

pub const NAZWA: &str = "okienko";
/// Rozmiar razem z przezroczystym marginesem na cień.
const ROZMIAR: (f64, f64) = (760.0, 600.0);

/// Karta, od której okienko ma zacząć: zwykła albo historia schowka.
static KARTA: Mutex<&'static str> = Mutex::new("");
/// Okno powstało, ale czeka na pierwszy rysunek.
static CZEKA: AtomicBool = AtomicBool::new(false);

fn jest(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(NAZWA)
}

pub fn widoczne(app: &AppHandle) -> bool {
    jest(app).is_some_and(|w| w.is_visible().unwrap_or(false))
}

/// Skrót działa jak przełącznik: drugi raz chowa okienko.
pub fn przelacz(app: &AppHandle) {
    if widoczne(app) { ukryj(app, true) } else { pokaz(app, "") }
}

pub fn pokaz(app: &AppHandle, karta: &'static str) {
    *KARTA.lock().unwrap() = karta;
    sys::zapamietaj_poprzednie(jest(app));
    if let Some(w) = jest(app) {
        if !CZEKA.load(Ordering::Relaxed) {
            wejdz(app, &w);
        }
        return;
    }
    if CZEKA.swap(true, Ordering::Relaxed) {
        return;
    }
    // Tworzenie okna w trakcie obsługi zdarzenia blokuje WebView2, dlatego robi to osobny wątek.
    let a = app.clone();
    std::thread::spawn(move || {
        if utworz(&a).is_err() {
            CZEKA.store(false, Ordering::Relaxed);
            return;
        }
        // Gdyby interfejs nie zgłosił gotowości, okienko pokaże się i tak.
        std::thread::sleep(Duration::from_secs(4));
        gotowe(&a);
    });
}

fn utworz(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, NAZWA, WebviewUrl::App("okienko.html".into()))
        .title(crate::jezyk::t("Heciek Tools: szybkie okienko"))
        .inner_size(ROZMIAR.0, ROZMIAR.1)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible(false)
        .additional_browser_args(system::PRZEGLADARKA)
        .build()?;
    Ok(())
}

/// Interfejs narysował się po raz pierwszy.
pub fn gotowe(app: &AppHandle) {
    if let Some(w) = jest(app).filter(|_| CZEKA.swap(false, Ordering::Relaxed)) {
        wejdz(app, &w);
    }
}

fn wejdz(app: &AppHandle, w: &WebviewWindow) {
    ustaw(app, w);
    let _ = app.emit_to(NAZWA, "okienko-pokaz", *KARTA.lock().unwrap());
    let _ = w.show();
    let _ = w.set_focus();
    sys::klawiatura(w);
}

/// Na środku ekranu, na którym jest mysz, trochę powyżej połowy.
fn ustaw(app: &AppHandle, w: &WebviewWindow) {
    let e = app.cursor_position().ok().and_then(|p| app.monitor_from_point(p.x, p.y).ok().flatten()).or_else(|| w.primary_monitor().ok().flatten());
    let Some(e) = e else { return };
    let (s, p, r) = (e.scale_factor(), e.position(), e.size());
    let (sz, wy) = (ROZMIAR.0.min(r.width as f64 / s), ROZMIAR.1.min(r.height as f64 / s));
    let y = (r.height as f64 * 0.16).min(r.height as f64 - wy * s).max(0.0);
    let _ = w.set_position(PhysicalPosition::new(p.x + ((r.width as f64 - sz * s) / 2.0) as i32, p.y + y as i32));
    // Rozmiar dopiero na nowym miejscu, bo tam może obowiązywać inna skala.
    let _ = w.set_size(LogicalSize::new(sz, wy));
}

/// `wroc`: oddaje klawiaturę programowi, w którym ktoś pracował przed otwarciem okienka.
pub fn ukryj(app: &AppHandle, wroc: bool) {
    let Some(w) = jest(app).filter(|w| w.is_visible().unwrap_or(false)) else { return };
    let _ = w.hide();
    let _ = app.emit_to(NAZWA, "okienko-ukryte", ());
    if wroc {
        sys::wroc_do_poprzedniego();
    }
}

/// Kliknięcie obok chowa okienko. Klawiatura wędruje też między oknem a jego zawartością,
/// więc dopiero po chwili wiadomo, czy ktoś naprawdę przeszedł gdzie indziej.
pub fn stracone(app: &AppHandle) {
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(80));
        if let Some(w) = jest(&a).filter(|w| !sys::na_wierzchu(w)) {
            let _ = w;
            ukryj(&a, false);
        }
    });
}

pub fn zwolnij(app: &AppHandle) {
    if let Some(w) = jest(app).filter(|w| !w.is_visible().unwrap_or(false)) {
        let _ = w.destroy();
        okno::obudz();
    }
}

/// Chowa okienko i wkleja zawartość schowka tam, gdzie przed chwilą był kursor.
pub fn wklej(app: &AppHandle) {
    ukryj(app, true);
    sys::ctrl_v();
}

/* ---------- skrót ---------- */

/// Skróty do wyboru, w kolejności z Ustawień.
fn skroty() -> [Shortcut; 3] {
    [
        Shortcut::new(Some(Modifiers::ALT), Code::Space),
        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space),
        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space),
    ]
}

const ZADEN: u8 = 255;
const NIEZNANY: u8 = 254;
static CHCE: AtomicU8 = AtomicU8::new(NIEZNANY);
static DZIALA: AtomicU8 = AtomicU8::new(ZADEN);

/// Kolejność prób: wybrany skrót, a gdy trzyma go inny program (na przykład Copilot), pierwszy wolny z pozostałych.
fn kolejnosc(chce: u8) -> Vec<u8> {
    if chce > 2 {
        return vec![];
    }
    std::iter::once(chce).chain((0..3).filter(|&i| i != chce)).collect()
}

/// `numer`: `None` wyłącza skrót. `ponow` próbuje jeszcze raz, bo tamten program mógł już oddać skrót.
pub fn ustaw_skrot(app: &AppHandle, numer: Option<u8>, ponow: bool) {
    let chce = numer.map_or(ZADEN, |n| n.min(2));
    let bylo = CHCE.swap(chce, Ordering::Relaxed);
    if bylo == chce && (!ponow || DZIALA.load(Ordering::Relaxed) == chce) {
        return;
    }
    let g = app.global_shortcut();
    let s = skroty();
    // Tylko własne, bo zrzut ekranu i kolor mają osobne skróty.
    for x in s.into_iter().filter(|x| g.is_registered(*x)) {
        let _ = g.unregister(x);
    }
    let ok = kolejnosc(chce).into_iter().find(|&i| {
        g.on_shortcut(s[i as usize], |a, _, e| {
            if e.state == ShortcutState::Pressed {
                przelacz(a);
            }
        })
        .is_ok()
    });
    DZIALA.store(ok.unwrap_or(ZADEN), Ordering::Relaxed);
}

/// Numer skrótu, który naprawdę działa.
pub fn stan_skrotu() -> Value {
    match DZIALA.load(Ordering::Relaxed) {
        ZADEN => Value::Null,
        n => json!(n),
    }
}

/* ---------- system ---------- */

#[cfg(windows)]
mod sys {
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicIsize, Ordering};
    use std::time::Duration;
    use tauri::WebviewWindow;
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, IsWindow, SetForegroundWindow};

    static POPRZEDNIE: AtomicIsize = AtomicIsize::new(0);

    fn poprzednie() -> Option<HWND> {
        let h = HWND(POPRZEDNIE.load(Ordering::Relaxed) as *mut c_void);
        (!h.is_invalid() && unsafe { IsWindow(Some(h)).as_bool() }).then_some(h)
    }

    pub fn zapamietaj_poprzednie(nasze: Option<WebviewWindow>) {
        let g = unsafe { GetForegroundWindow() };
        if nasze.and_then(|w| w.hwnd().ok()) != Some(g) {
            POPRZEDNIE.store(g.0 as isize, Ordering::Relaxed);
        }
    }

    pub fn wroc_do_poprzedniego() {
        if let Some(h) = poprzednie() {
            let _ = unsafe { SetForegroundWindow(h) };
        }
    }

    pub fn na_wierzchu(w: &WebviewWindow) -> bool {
        w.hwnd().is_ok_and(|h| h == unsafe { GetForegroundWindow() })
    }

    /// Od razu po pokazaniu można pisać, bez klikania w pole.
    pub fn klawiatura(w: &WebviewWindow) {
        let _ = w.with_webview(|w| unsafe {
            let _ = w.controller().MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        });
    }

    pub fn ctrl_v() {
        let Some(h) = poprzednie() else { return };
        // Windows przełącza okna z opóźnieniem. Klawisze wysłane za wcześnie trafiłyby w próżnię.
        for _ in 0..25 {
            if unsafe { GetForegroundWindow() } == h {
                break;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        if unsafe { GetForegroundWindow() } != h {
            return;
        }
        std::thread::sleep(Duration::from_millis(40));
        let k = |vk, gora: bool| INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: vk, dwFlags: if gora { KEYEVENTF_KEYUP } else { KEYBD_EVENT_FLAGS(0) }, ..Default::default() } } };
        let l = [k(VK_CONTROL, false), k(VK_V, false), k(VK_V, true), k(VK_CONTROL, true)];
        unsafe { SendInput(&l, std::mem::size_of::<INPUT>() as i32) };
    }
}

/// Wersja zastępcza do testów poza systemem Windows.
#[cfg(not(windows))]
mod sys {
    use tauri::WebviewWindow;
    pub fn zapamietaj_poprzednie(_: Option<WebviewWindow>) {}
    pub fn wroc_do_poprzedniego() {}
    pub fn na_wierzchu(w: &WebviewWindow) -> bool {
        w.is_focused().unwrap_or(true)
    }
    pub fn klawiatura(_: &WebviewWindow) {}
    pub fn ctrl_v() {}
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn zajety_skrot_ma_zastepce() {
        assert_eq!(kolejnosc(0), [0, 1, 2]);
        assert_eq!(kolejnosc(2), [2, 0, 1]);
        assert!(kolejnosc(ZADEN).is_empty());
    }

    /// Wkleja do prawdziwego pola tekstowego. Zabiera klawiaturę, więc uruchamiaj go osobno.
    #[cfg(windows)]
    #[test]
    #[ignore]
    fn wkleja_tam_gdzie_byl_kursor() {
        use windows::core::w;
        use windows::Win32::UI::Input::KeyboardAndMouse::SetFocus;
        use windows::Win32::UI::WindowsAndMessaging::*;
        arboard::Clipboard::new().unwrap().set_text("zażółć").unwrap();
        unsafe {
            let h = CreateWindowExW(WINDOW_EX_STYLE(0), w!("EDIT"), w!(""), WS_OVERLAPPEDWINDOW | WS_VISIBLE, 50, 50, 300, 100, None, None, None, None).unwrap();
            let _ = SetForegroundWindow(h);
            let _ = SetFocus(Some(h));
            sys::zapamietaj_poprzednie(None);
            let k = std::thread::spawn(sys::ctrl_v);
            let (mut m, od) = (MSG::default(), std::time::Instant::now());
            while od.elapsed() < Duration::from_secs(2) {
                while PeekMessageW(&mut m, None, 0, 0, PM_REMOVE).as_bool() {
                    let _ = TranslateMessage(&m);
                    DispatchMessageW(&m);
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            k.join().unwrap();
            let mut b = [0u16; 32];
            let n = GetWindowTextW(h, &mut b) as usize;
            assert_eq!(String::from_utf16_lossy(&b[..n]), "zażółć");
        }
    }
}
