//! Życie okna. Im mniej ktoś na nie patrzy, tym mniej pracuje: najpierw zwalnia ruch na ekranie,
//! potem przestaje rysować, potem usypia, a schowane na dłużej w zasobniku znika z pamięci.
use crate::system::{OPCJE, PRZEGLADARKA, WROC};
use crate::{budzik, mini, nagrywanie, zadania, zasoby};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// Najmniejszy rozmiar, dla którego powstał układ ekranów.
const UKLAD: (f64, f64) = (1520.0, 1000.0);
/// Tyle czekamy po schowaniu okna, zanim je uśpimy. Szybkie zminimalizowanie i powrót nic nie kosztuje.
const USPIJ_PO: Duration = Duration::from_secs(8);
/// Po takim czasie okno schowane w zasobniku oddaje całą pamięć i następnym razem otwiera się od nowa.
const ZWOLNIJ_PO: Duration = Duration::from_secs(180);
const SPRZATAJ_PO: Duration = Duration::from_secs(3);
/// Po takim czasie bez myszy i klawiatury animacje zwalniają, nawet gdy okno jest na wierzchu.
const BEZ_RUCHU: Duration = Duration::from_secs(120);
/// Co ile sprawdzamy, czy inne okno nie zasłoniło naszego.
const SPRAWDZAJ_CO: Duration = Duration::from_secs(2);
const DLUGO: Duration = Duration::from_secs(3600);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Tryb {
    /// Okna nie ma, w zasobniku działa tylko mały program.
    Brak,
    /// Zminimalizowane albo schowane.
    Spi,
    /// Całe zakryte innymi oknami albo ekran jest zgaszony.
    Zasloniete,
    /// Widać je, ale nikt w nim teraz nie pracuje.
    Spokojne,
    Aktywne,
}

impl Tryb {
    /// Tyle wie interfejs: 2 to pełny ruch, 1 spokojne odświeżanie, 0 żadnego rysowania.
    pub fn numer(self) -> u8 {
        match self {
            Tryb::Aktywne => 2,
            Tryb::Spokojne => 1,
            _ => 0,
        }
    }
}

#[derive(Clone, Copy)]
struct Stan {
    tryb: Tryb,
    od: Instant,
    /// Schowane w zasobniku, a nie tylko zminimalizowane do paska zadań.
    schowane: bool,
    uspione: bool,
    /// Interfejs potwierdził, że wszystko ma zapisane i po zamknięciu okna nic nie przepadnie.
    do_zwolnienia: bool,
}

static STAN: Mutex<Option<Stan>> = Mutex::new(None);

fn stan<T>(f: impl FnOnce(&mut Stan) -> T) -> T {
    f(STAN.lock().unwrap().get_or_insert(Stan { tryb: Tryb::Brak, od: Instant::now(), schowane: false, uspione: false, do_zwolnienia: false }))
}

/// Czy ktoś widzi okno. Jeśli nie, wiadomości dla interfejsu czekają na jego przebudzenie.
pub fn czuwa() -> bool {
    stan(|s| s.tryb.numer() > 0)
}

/// Czy interfejs działa, choćby pod innym oknem, i może sam zadzwonić.
pub fn slucha() -> bool {
    stan(|s| !matches!(s.tryb, Tryb::Brak | Tryb::Spi))
}

pub fn numer() -> u8 {
    stan(|s| s.tryb.numer())
}

pub fn okno(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/* ---------- wybór trybu ---------- */

/// To, co widać w systemie w chwili sprawdzania.
#[derive(Clone, Copy, Debug)]
struct Obraz {
    jest: bool,
    widoczne: bool,
    zminimalizowane: bool,
    na_wierzchu: bool,
    zakryte: bool,
    ekran_zgaszony: bool,
    bez_ruchu: Duration,
}

fn wybierz(o: Obraz, oszczedzaj: bool) -> Tryb {
    if !o.jest {
        Tryb::Brak
    } else if !oszczedzaj {
        Tryb::Aktywne
    } else if !o.widoczne || o.zminimalizowane {
        Tryb::Spi
    } else if o.ekran_zgaszony || (o.zakryte && !o.na_wierzchu) {
        Tryb::Zasloniete
    } else if o.na_wierzchu && o.bez_ruchu < BEZ_RUCHU {
        Tryb::Aktywne
    } else {
        Tryb::Spokojne
    }
}

pub fn ekran_zgaszony() -> bool {
    sys::ekran_zgaszony()
}

/// Mini widget leży na wierzchu cały czas, więc nie może udawać, że ktoś patrzy na główne okno.
pub fn uchwyt_mini(w: Option<&WebviewWindow>) {
    sys::uchwyt_mini(w);
}

/// Sprawdza, co dzieje się z oknem, i dostosowuje do tego całą aplikację.
pub fn odswiez(app: &AppHandle) {
    mini::odswiez(app);
    let nowy = wybierz(sys::obraz(app), OPCJE.oszczedzaj.load(Ordering::Relaxed));
    let zmiana = stan(|s| {
        if s.tryb == nowy {
            return None;
        }
        let (przed, uspione) = (s.tryb, s.uspione);
        (s.tryb, s.od) = (nowy, Instant::now());
        if nowy != Tryb::Spi {
            (s.uspione, s.do_zwolnienia) = (false, false);
        }
        // Chowanie trwa chwilę, w której okno jest jeszcze widoczne. Dopiero praca w nim znaczy, że wróciło.
        if nowy == Tryb::Aktywne {
            s.schowane = false;
        }
        Some((przed, uspione))
    });
    let Some((przed, uspione)) = zmiana else { return };
    zasoby::ustaw(|p| p.okno = nowy.numer());
    if let Some(w) = okno(app) {
        if uspione && nowy != Tryb::Spi {
            sys::widok(&w, true);
        }
        // Przed snem interfejs musi jeszcze powiedzieć, czy okno można zamknąć, nawet jeśli już stał w miejscu.
        if nowy.numer() != przed.numer() || nowy == Tryb::Spi {
            let _ = app.emit("tryb", nowy.numer());
        }
    }
    obudz();
}

/// Kolejny krok usypiania. Zwraca, po jakim czasie trzeba spojrzeć na okno ponownie.
pub fn krok(app: &AppHandle) -> Duration {
    odswiez(app);
    let s = stan(|s| *s);
    let t = s.od.elapsed();
    sys::oszczednie(matches!(s.tryb, Tryb::Brak | Tryb::Spi) && zadania::kolejka().aktywne() == 0 && !nagrywanie::zajete());
    match s.tryb {
        // Procesy WebView2 kończą się chwilę po oknie, dopiero wtedy warto oddać resztę pamięci.
        Tryb::Brak if !s.uspione && t < SPRZATAJ_PO => SPRZATAJ_PO - t,
        Tryb::Brak => {
            if !s.uspione {
                stan(|s| s.uspione = s.tryb == Tryb::Brak);
                sys::oddaj_pamiec();
            }
            DLUGO
        }
        Tryb::Aktywne if !OPCJE.oszczedzaj.load(Ordering::Relaxed) => DLUGO,
        Tryb::Aktywne => BEZ_RUCHU.saturating_sub(sys::bez_ruchu()).max(SPRAWDZAJ_CO),
        Tryb::Zasloniete if sys::ekran_zgaszony() => DLUGO,
        Tryb::Spokojne | Tryb::Zasloniete => SPRAWDZAJ_CO,
        Tryb::Spi if !s.uspione && t < USPIJ_PO => USPIJ_PO - t,
        Tryb::Spi => {
            if !s.uspione {
                if let Some(w) = okno(app) {
                    sys::widok(&w, false);
                    sys::oddaj_pamiec();
                }
            }
            if !s.schowane || !s.do_zwolnienia || WROC.load(Ordering::Relaxed) || app.get_webview_window("linijka").is_some() {
                DLUGO
            } else if t < ZWOLNIJ_PO {
                ZWOLNIJ_PO - t
            } else {
                zwolnij(app);
                SPRZATAJ_PO
            }
        }
    }
}

/// Wołane w głównym wątku tuż przed wstrzymaniem, bo okno mogło w ostatniej chwili wrócić na ekran.
fn zasnij() -> bool {
    stan(|s| {
        s.uspione = s.tryb == Tryb::Spi;
        s.uspione
    })
}

/// Interfejs kończy pracę przed snem i mówi, czy okno można zamknąć bez straty.
pub fn usypiam(do_zwolnienia: bool) {
    stan(|s| s.do_zwolnienia = do_zwolnienia && s.tryb == Tryb::Spi);
    obudz();
}

/* ---------- pokazywanie i chowanie ---------- */

/// Rozmiar i położenie zamkniętego okna, żeby wróciło w to samo miejsce.
static MIEJSCE: Mutex<Option<(PhysicalPosition<i32>, PhysicalSize<u32>, bool)>> = Mutex::new(None);
static GOTOWE: AtomicBool = AtomicBool::new(false);
/// Okno wraca po zwolnieniu pamięci, więc interfejs ma pokazać ten sam ekran co wcześniej.
static POWROT: AtomicBool = AtomicBool::new(false);

pub fn powrot() -> bool {
    POWROT.load(Ordering::Relaxed)
}

pub fn pokaz(app: &AppHandle) {
    if let Some(w) = okno(app) {
        // Najpierw budzimy zawartość, żeby okno nie pokazało się puste.
        if stan(|s| {
            s.schowane = false;
            std::mem::take(&mut s.uspione)
        }) {
            sys::widok(&w, true);
        }
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        odswiez(app);
        return;
    }
    // Tworzenie okna w trakcie obsługi zdarzenia blokuje WebView2, dlatego robi to osobny wątek.
    static TWORZE: AtomicBool = AtomicBool::new(false);
    if TWORZE.swap(true, Ordering::Relaxed) {
        return;
    }
    let a = app.clone();
    std::thread::spawn(move || {
        for _ in 0..3 {
            if utworz(&a).is_ok() {
                break;
            }
            std::thread::sleep(Duration::from_secs(1));
        }
        TWORZE.store(false, Ordering::Relaxed);
    });
}

pub fn ukryj(app: &AppHandle) {
    if let Some(w) = okno(app) {
        stan(|s| s.schowane = true);
        let _ = w.hide();
        odswiez(app);
        obudz();
    }
}

/// Sprząta po ekranach, przez które ktoś przeszedł. Okno zostaje na ekranie i działa dalej.
pub fn odetchnij(app: &AppHandle) {
    static TRWA: AtomicBool = AtomicBool::new(false);
    let Some(w) = okno(app) else { return };
    if !slucha() || TRWA.swap(true, Ordering::Relaxed) {
        return;
    }
    sys::sprzataj(&w);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(1500));
        sys::poziom(&w, true);
        std::thread::sleep(Duration::from_millis(1500));
        // Okno mogło w tym czasie zasnąć, a śpiące ma zostać na niskim poziomie.
        if slucha() {
            sys::poziom(&w, false);
        }
        TRWA.store(false, Ordering::Relaxed);
    });
}

fn zwolnij(app: &AppHandle) {
    let Some(w) = okno(app) else { return };
    if let (Ok(p), Ok(r)) = (w.outer_position(), w.inner_size()) {
        *MIEJSCE.lock().unwrap() = Some((p, r, w.is_maximized().unwrap_or(false)));
    }
    sys::zapomnij_okno();
    POWROT.store(true, Ordering::Relaxed);
    let _ = w.destroy();
}

/// Dopasowuje powiększenie do okna, żeby układ mieścił się na każdym ekranie.
pub fn dopasuj(w: &WebviewWindow) {
    static OST: Mutex<f64> = Mutex::new(0.0);
    let (Ok(r), Ok(s)) = (w.inner_size(), w.scale_factor()) else { return };
    if r.width < 200 || r.height < 200 {
        return;
    }
    let z = (r.width as f64 / s / UKLAD.0).min(r.height as f64 / s / UKLAD.1).clamp(0.55, 1.6);
    // Skala Windows razy powiększenie to wielokrotność 0,05, więc krawędzie i odstępy po 20 wypadają w całych pikselach.
    let z = (z * s * 20.0 + 0.001).floor() / 20.0 / s;
    let mut o = OST.lock().unwrap();
    if (*o - z).abs() > 0.004 || !GOTOWE.load(Ordering::Relaxed) {
        *o = z;
        let _ = w.set_zoom(z);
    }
}

pub fn utworz(app: &AppHandle) -> tauri::Result<()> {
    GOTOWE.store(false, Ordering::Relaxed);
    let (mut sz, mut wy) = (1560.0f64, 980.0f64);
    if let Some(m) = app.primary_monitor()? {
        let s = m.scale_factor();
        sz = sz.min(m.size().width as f64 / s * 0.94);
        wy = wy.min(m.size().height as f64 / s * 0.88);
    }
    let w = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Heciek Tools")
        .inner_size(sz, wy)
        .min_inner_size(980.0, 600.0)
        .decorations(false)
        .shadow(true)
        .center()
        .visible(false)
        .background_color(tauri::webview::Color(13, 13, 13, 255))
        .additional_browser_args(PRZEGLADARKA)
        .build()?;
    sys::zapamietaj_okno(&w);
    if let Some((p, r, cale)) = *MIEJSCE.lock().unwrap() {
        // Monitor, na którym było okno, mógł zostać odłączony.
        let srodek = (p.x + r.width as i32 / 2, p.y + 40);
        let widac = w.available_monitors().unwrap_or_default().iter().any(|m| {
            let (o, d) = (m.position(), m.size());
            (o.x..o.x + d.width as i32).contains(&srodek.0) && (o.y..o.y + d.height as i32).contains(&srodek.1)
        });
        if widac {
            let _ = w.set_position(p);
            if !cale {
                let _ = w.set_size(r);
            }
        }
        if cale {
            let _ = w.maximize();
        }
    }
    dopasuj(&w);
    // Okno pokazuje się dopiero z gotowym ekranem. Gdyby interfejs nie zgłosił gotowości, pokaże się i tak.
    let a = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(4));
        gotowe(&a);
    });
    Ok(())
}

/// Interfejs wywołuje to, gdy narysuje pierwszy ekran.
pub fn gotowe(app: &AppHandle) {
    if !GOTOWE.swap(true, Ordering::Relaxed) {
        if let Some(w) = okno(app) {
            let _ = w.show();
            let _ = w.set_focus();
        }
        odswiez(app);
    }
}

/* ---------- co przeszło koło nosa ---------- */

/// Zadania skończone, gdy interfejs spał. Odbierze je po przebudzeniu.
static SKRZYNKA: Mutex<Vec<Value>> = Mutex::new(Vec::new());

pub fn do_skrzynki(z: Value) {
    let mut s = SKRZYNKA.lock().unwrap();
    s.push(z);
    if s.len() > 60 {
        s.remove(0);
    }
}

pub fn oproznij_skrzynke() -> Vec<Value> {
    std::mem::take(&mut SKRZYNKA.lock().unwrap())
}

/// Wszystko, co interfejs musi wiedzieć po przebudzeniu.
pub fn pobudka() -> Value {
    json!({"historia": zasoby::historia(), "zadania": zadania::kolejka().lista(), "skonczone": oproznij_skrzynke(), "zalegle": budzik::zalegle(), "minutnik": budzik::minutnik(), "notatki": mini::zmienione_notatki(), "ostrzezenia": crate::ostrzezenia::zalegle()})
}

/// To, o co ktoś poprosił poza oknem: pliki z menu Windows, ekran wybrany w szybkim okienku.
static POLECENIA: Mutex<Vec<Value>> = Mutex::new(Vec::new());

pub fn polecenia() -> Vec<Value> {
    std::mem::take(&mut POLECENIA.lock().unwrap())
}

/// Przekazuje polecenie oknu. Gdy go nie ma albo śpi, odbierze je po starcie lub przebudzeniu.
pub fn polec(app: &AppHandle, p: Value, pokazac: bool) {
    POLECENIA.lock().unwrap().push(p);
    if pokazac {
        pokaz(app);
    }
    // Okno, które właśnie powstaje, jeszcze nie czuwa, ale mogło już zapytać o polecenia.
    if pokazac || czuwa() {
        let _ = app.emit_to("main", "polecenia", ());
    }
}

/// Obraz całego okna w PNG, bez innych programów, nawet gdy na nim leżą.
pub fn zdjecie(app: &AppHandle) -> Result<Vec<u8>, String> {
    let w = okno(app).ok_or("Nie udało się zrobić zrzutu ekranu")?;
    sys::zdjecie(&w).map_err(|e| {
        crate::dziennik::zapisz("zrzut okna", &e);
        "Nie udało się zrobić zrzutu ekranu".into()
    })
}

/* ---------- opiekun ---------- */

static SYGNAL: (Mutex<bool>, Condvar) = (Mutex::new(false), Condvar::new());

/// Budzi opiekuna, gdy coś się zmieniło.
pub fn obudz() {
    *SYGNAL.0.lock().unwrap() = true;
    SYGNAL.1.notify_all();
}

/// Jeden wątek pilnuje okna, alarmów i zapisu danych. Śpi dokładnie do chwili, w której ma coś do zrobienia.
pub fn opiekun(app: AppHandle) {
    sys::sluchaj_ekranu();
    std::thread::Builder::new()
        .name("opiekun".into())
        .spawn(move || loop {
            let czas = krok(&app).min(budzik::krok(&app)).min(crate::system::zapisz_dane(&app));
            let mut g = SYGNAL.0.lock().unwrap();
            if !*g {
                g = SYGNAL.1.wait_timeout(g, czas.max(Duration::from_millis(20))).unwrap().0;
            }
            *g = false;
        })
        .expect("wątek opiekuna");
}

/* ---------- system ---------- */

#[cfg(windows)]
mod sys {
    use super::Obraz;
    use std::ffi::c_void;
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
    use std::time::Duration;
    use tauri::{AppHandle, WebviewWindow};
    use webview2_com::{Microsoft::Web::WebView2::Win32::*, CallDevToolsProtocolMethodCompletedHandler, CapturePreviewCompletedHandler, TrySuspendCompletedHandler};
    use windows::Win32::System::Com::{IStream, STREAM_SEEK_SET};
    use windows::Win32::System::Com::StructuredStorage::CreateStreamOnHGlobal;
    use windows::core::{Interface, HSTRING};
    use windows::Win32::Foundation::{HANDLE, HWND, POINT, RECT};
    use windows::Win32::Graphics::Gdi::{MonitorFromPoint, MONITOR_DEFAULTTONULL};
    use windows::Win32::System::Power::{PowerSettingRegisterNotification, DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS, POWERBROADCAST_SETTING};
    use windows::Win32::System::StationsAndDesktops::{CloseDesktop, OpenInputDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_READOBJECTS};
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::System::SystemServices::GUID_CONSOLE_DISPLAY_STATE;
    use windows::Win32::System::Threading::*;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows::Win32::UI::WindowsAndMessaging::*;

    static ZGASZONY: AtomicBool = AtomicBool::new(false);
    /// Uchwyt okna. Dzięki niemu sprawdzanie nie budzi za każdym razem głównego wątku.
    static UCHWYT: AtomicIsize = AtomicIsize::new(0);

    pub fn zapamietaj_okno(w: &WebviewWindow) {
        UCHWYT.store(w.hwnd().map_or(0, |h| h.0 as isize), Ordering::Relaxed);
    }
    pub fn zapomnij_okno() {
        UCHWYT.store(0, Ordering::Relaxed);
    }

    static MINI: AtomicIsize = AtomicIsize::new(0);
    pub fn uchwyt_mini(w: Option<&WebviewWindow>) {
        MINI.store(w.and_then(|w| w.hwnd().ok()).map_or(0, |h| h.0 as isize), Ordering::Relaxed);
    }
    /// Nasze okno, ale nie mini widget.
    fn nasze(g: HWND) -> bool {
        proces(g) == std::process::id() && g.0 as isize != MINI.load(Ordering::Relaxed)
    }

    pub fn ekran_zgaszony() -> bool {
        ZGASZONY.load(Ordering::Relaxed)
    }

    pub fn bez_ruchu() -> Duration {
        let mut l = LASTINPUTINFO { cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32, dwTime: 0 };
        unsafe {
            if !GetLastInputInfo(&mut l).as_bool() {
                return Duration::ZERO;
            }
            Duration::from_millis(GetTickCount().wrapping_sub(l.dwTime) as u64)
        }
    }

    fn proces(h: HWND) -> u32 {
        let mut p = 0;
        unsafe { GetWindowThreadProcessId(h, Some(&mut p)) };
        p
    }

    pub fn obraz(_: &AppHandle) -> Obraz {
        let mut o = Obraz { jest: false, widoczne: false, zminimalizowane: false, na_wierzchu: false, zakryte: false, ekran_zgaszony: ekran_zgaszony(), bez_ruchu: bez_ruchu() };
        let h = HWND(UCHWYT.load(Ordering::Relaxed) as *mut c_void);
        unsafe {
            if h.is_invalid() || !IsWindow(Some(h)).as_bool() {
                return o;
            }
            o.jest = true;
            o.widoczne = IsWindowVisible(h).as_bool();
            o.zminimalizowane = IsIconic(h).as_bool();
            let g = GetForegroundWindow();
            // Okno wyboru pliku też jest nasze.
            o.na_wierzchu = !g.is_invalid() && nasze(g);
            o.zakryte = o.widoczne && !o.zminimalizowane && !o.na_wierzchu && zakryte(h);
        }
        o
    }

    /// Sprawdza siatkę punktów. Okno jest zakryte, gdy w żadnym z nich nie ma nic naszego.
    unsafe fn zakryte(h: HWND) -> bool {
        // Przy zablokowanym komputerze pulpit należy do systemu.
        match OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) {
            Ok(d) => drop(CloseDesktop(d)),
            Err(_) => return true,
        }
        let mut r = RECT::default();
        if GetWindowRect(h, &mut r).is_err() || r.right - r.left < 40 || r.bottom - r.top < 40 {
            return false;
        }
        let (sz, wy) = (r.right - r.left - 24, r.bottom - r.top - 24);
        for i in 0..=8 {
            for j in 0..=6 {
                let p = POINT { x: r.left + 12 + sz * i / 8, y: r.top + 12 + wy * j / 6 };
                if MonitorFromPoint(p, MONITOR_DEFAULTTONULL).is_invalid() {
                    continue;
                }
                let g = GetAncestor(WindowFromPoint(p), GA_ROOT);
                // Pod małym widgetem nie widać okna, więc ten punkt nic nie mówi.
                if g.0 as isize != 0 && g.0 as isize == MINI.load(Ordering::Relaxed) {
                    continue;
                }
                // Przez półprzezroczyste okno może być widać nasze.
                if g.is_invalid() || nasze(g) || GetWindowLongPtrW(g, GWL_EXSTYLE) as u32 & WS_EX_LAYERED.0 != 0 {
                    return false;
                }
            }
        }
        true
    }

    /// Wstrzymuje albo wznawia WebView2. Uśpiony nie liczy, nie rysuje i oddaje pamięć.
    pub fn widok(o: &WebviewWindow, budz: bool) {
        let _ = o.with_webview(move |w| unsafe {
            if !budz && !super::zasnij() {
                return;
            }
            let c = w.controller();
            let Ok(v) = c.CoreWebView2() else { return };
            let pamiec = |p| {
                if let Ok(x) = v.cast::<ICoreWebView2_19>() {
                    let _ = x.SetMemoryUsageTargetLevel(p);
                }
            };
            if budz {
                // Widoczny WebView2 sam się wznawia.
                let _ = c.SetIsVisible(true);
                pamiec(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
                let _ = c.MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
            } else {
                let _ = c.SetIsVisible(false);
                pamiec(COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW);
                if let Ok(x) = v.cast::<ICoreWebView2_3>() {
                    let _ = x.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))));
                }
            }
        });
    }

    /// Sprzątanie JavaScript i sygnał, że pamięci brakuje. Sam niski poziom tylko odkłada ją na bok, a to ją naprawdę zwalnia.
    pub fn sprzataj(o: &WebviewWindow) {
        let _ = o.with_webview(|w| unsafe {
            let Ok(v) = w.controller().CoreWebView2() else { return };
            for (m, p) in [("HeapProfiler.collectGarbage", "{}"), ("Memory.simulatePressureNotification", r#"{"level":"moderate"}"#)] {
                let _ = v.CallDevToolsProtocolMethod(&HSTRING::from(m), &HSTRING::from(p), &CallDevToolsProtocolMethodCompletedHandler::create(Box::new(|_, _| Ok(()))));
            }
        });
    }

    /// Ile pamięci ma trzymać widoczne okno. Niski poziom działa też na okno, którego ktoś używa, tylko odrobinę wolniej.
    pub fn poziom(o: &WebviewWindow, niski: bool) {
        let _ = o.with_webview(move |w| unsafe {
            // Uśpione w międzyczasie zostaje w spokoju, `widok` ustawi mu poziom sam.
            if !super::slucha() {
                return;
            }
            if let Ok(x) = w.controller().CoreWebView2().and_then(|v| v.cast::<ICoreWebView2_19>()) {
                let _ = x.SetMemoryUsageTargetLevel(if niski { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
            }
        });
    }

    /// Prosi WebView2 o obraz okna i czeka na niego chwilę. Nie wolno wołać z głównego wątku, bo to on ten obraz odbiera.
    pub fn zdjecie(o: &WebviewWindow) -> Result<Vec<u8>, String> {
        let (daj, wez) = std::sync::mpsc::channel::<Result<Vec<u8>, String>>();
        o.with_webview(move |w| unsafe {
            let zle = daj.clone();
            let praca = || -> windows::core::Result<()> {
                let v = w.controller().CoreWebView2()?;
                let s: IStream = CreateStreamOnHGlobal(Default::default(), true)?;
                let z = s.clone();
                v.CapturePreview(
                    COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG,
                    &s,
                    &CapturePreviewCompletedHandler::create(Box::new(move |k| {
                        let _ = daj.send(k.and_then(|_| odczytaj(&z)).map_err(|e| e.to_string()));
                        Ok(())
                    })),
                )
            };
            if let Err(e) = praca() {
                let _ = zle.send(Err(e.to_string()));
            }
        })
        .map_err(|e| e.to_string())?;
        wez.recv_timeout(Duration::from_secs(3)).map_err(|_| "WebView2 nie odpowiada".to_string())?
    }

    unsafe fn odczytaj(s: &IStream) -> windows::core::Result<Vec<u8>> {
        s.Seek(0, STREAM_SEEK_SET, None)?;
        let (mut w, mut b) = (vec![], vec![0u8; 256 * 1024]);
        loop {
            let mut n = 0u32;
            s.Read(b.as_mut_ptr().cast(), b.len() as u32, Some(&mut n)).ok()?;
            if n == 0 {
                return Ok(w);
            }
            w.extend_from_slice(&b[..n as usize]);
        }
    }

    /// Pozwala systemowi wykonywać naszą pracę na oszczędnych rdzeniach.
    pub fn oszczednie(tak: bool) {
        static JEST: AtomicBool = AtomicBool::new(false);
        if JEST.swap(tak, Ordering::Relaxed) == tak {
            return;
        }
        let s = PROCESS_POWER_THROTTLING_STATE { Version: PROCESS_POWER_THROTTLING_CURRENT_VERSION, ControlMask: if tak { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 }, StateMask: if tak { PROCESS_POWER_THROTTLING_EXECUTION_SPEED } else { 0 } };
        unsafe {
            let _ = SetProcessInformation(GetCurrentProcess(), ProcessPowerThrottling, &s as *const _ as *const c_void, std::mem::size_of_val(&s) as u32);
        }
    }

    pub fn oddaj_pamiec() {
        unsafe {
            let _ = SetProcessWorkingSetSize(GetCurrentProcess(), usize::MAX, usize::MAX);
        }
    }

    /// Windows mówi nam, kiedy gasi i zapala ekran.
    pub fn sluchaj_ekranu() {
        unsafe extern "system" fn zmiana(_: *const c_void, _: u32, u: *const c_void) -> u32 {
            if let Some(u) = (u as *const POWERBROADCAST_SETTING).as_ref() {
                if u.PowerSetting == GUID_CONSOLE_DISPLAY_STATE {
                    ZGASZONY.store(u.Data[0] == 0, Ordering::Relaxed);
                    super::obudz();
                }
            }
            0
        }
        // Rejestracja obowiązuje do końca działania programu, więc jej dane też muszą tyle żyć.
        let p = Box::leak(Box::new(DEVICE_NOTIFY_SUBSCRIBE_PARAMETERS { Callback: Some(zmiana), Context: std::ptr::null_mut() }));
        let mut h = std::ptr::null_mut();
        unsafe {
            let _ = PowerSettingRegisterNotification(&GUID_CONSOLE_DISPLAY_STATE, DEVICE_NOTIFY_CALLBACK, HANDLE(p as *mut _ as *mut c_void), &mut h);
        }
    }
}

/// Wersja zastępcza do testów poza systemem Windows.
#[cfg(not(windows))]
mod sys {
    use super::{okno, Obraz};
    use std::time::Duration;
    use tauri::{AppHandle, WebviewWindow};

    pub fn zapamietaj_okno(_: &WebviewWindow) {}
    pub fn zdjecie(_: &WebviewWindow) -> Result<Vec<u8>, String> {
        Err("tylko w Windows".into())
    }
    pub fn zapomnij_okno() {}
    pub fn uchwyt_mini(_: Option<&WebviewWindow>) {}
    pub fn ekran_zgaszony() -> bool {
        false
    }
    pub fn bez_ruchu() -> Duration {
        Duration::ZERO
    }
    pub fn obraz(app: &AppHandle) -> Obraz {
        let o = okno(app);
        let jest = |f: fn(&WebviewWindow) -> tauri::Result<bool>, d| o.as_ref().map_or(false, |w| f(w).unwrap_or(d));
        Obraz { jest: o.is_some(), widoczne: jest(|w| w.is_visible(), true), zminimalizowane: jest(|w| w.is_minimized(), false), na_wierzchu: jest(|w| w.is_focused(), true), zakryte: false, ekran_zgaszony: false, bez_ruchu: Duration::ZERO }
    }
    pub fn widok(_: &WebviewWindow, budz: bool) {
        if !budz {
            super::zasnij();
        }
    }
    pub fn sprzataj(_: &WebviewWindow) {}
    pub fn poziom(_: &WebviewWindow, _: bool) {}
    pub fn oszczednie(_: bool) {}
    pub fn oddaj_pamiec() {}
    pub fn sluchaj_ekranu() {}
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn tryb_zalezy_od_tego_co_widac() {
        let o = Obraz { jest: true, widoczne: true, zminimalizowane: false, na_wierzchu: true, zakryte: false, ekran_zgaszony: false, bez_ruchu: Duration::ZERO };
        assert_eq!(wybierz(o, true), Tryb::Aktywne);
        assert_eq!(wybierz(Obraz { na_wierzchu: false, ..o }, true), Tryb::Spokojne);
        assert_eq!(wybierz(Obraz { bez_ruchu: BEZ_RUCHU, ..o }, true), Tryb::Spokojne);
        assert_eq!(wybierz(Obraz { na_wierzchu: false, zakryte: true, ..o }, true), Tryb::Zasloniete);
        assert_eq!(wybierz(Obraz { ekran_zgaszony: true, ..o }, true), Tryb::Zasloniete);
        assert_eq!(wybierz(Obraz { zminimalizowane: true, ..o }, true), Tryb::Spi);
        assert_eq!(wybierz(Obraz { widoczne: false, ..o }, true), Tryb::Spi);
        assert_eq!(wybierz(Obraz { jest: false, ..o }, true), Tryb::Brak);
        // Wyłączone oszczędzanie: okno pracuje zawsze tak samo.
        assert_eq!(wybierz(Obraz { zminimalizowane: true, ..o }, false), Tryb::Aktywne);
        assert_eq!([Tryb::Brak, Tryb::Spi, Tryb::Zasloniete, Tryb::Spokojne, Tryb::Aktywne].map(Tryb::numer), [0, 0, 0, 1, 2]);
    }
}
