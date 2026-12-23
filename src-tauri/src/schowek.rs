//! Historia schowka: ostatnio skopiowane teksty i obrazy. Zostaje w folderze aplikacji na tym komputerze.
//! Rzeczy oznaczone przez inne programy jako poufne, na przykład hasła z menedżera haseł, nigdy tu nie trafiają.
use crate::okienko;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::borrow::Cow;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const WPISOW: usize = 100;
const OBRAZOW: usize = 25;
const NAJDLUZSZY: usize = 200_000;
const NAJWIEKSZY: usize = 60_000_000;
/// Nieprzypięte znikają po trzydziestu dniach.
const ZAPOMNIJ_PO: u64 = 30 * 86_400_000;
/// Tyle tekstu dostaje lista. Cały wczytuje się dopiero przy wklejaniu.
const SKROT: usize = 300;

pub static WLACZONY: AtomicBool = AtomicBool::new(true);

#[derive(Serialize, Deserialize, Clone)]
struct Wpis {
    id: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    tekst: Option<String>,
    /// Szerokość i wysokość obrazu. Sam obraz leży obok jako `<id>.png`, a miniatura jako `<id>.jpg`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    obraz: Option<(usize, usize)>,
    odcisk: u64,
    kiedy: u64,
    #[serde(default)]
    przypiety: bool,
}

#[derive(Default)]
struct Historia {
    /// Od najnowszego.
    wpisy: Vec<Wpis>,
    katalog: PathBuf,
}

static H: Mutex<Option<Historia>> = Mutex::new(None);

fn z<T>(f: impl FnOnce(&mut Historia) -> T) -> T {
    f(H.lock().unwrap().get_or_insert_with(Historia::default))
}

fn odcisk(x: impl Hash) -> u64 {
    let mut h = DefaultHasher::new();
    x.hash(&mut h);
    h.finish()
}

impl Historia {
    fn wczytaj(katalog: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&katalog);
        let wpisy = std::fs::read(katalog.join("lista.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
        Self { wpisy, katalog }
    }

    fn zapisz(&self) {
        let (p, tmp) = (self.katalog.join("lista.json"), self.katalog.join("lista.tmp"));
        if serde_json::to_vec(&self.wpisy).is_ok_and(|b| std::fs::write(&tmp, b).is_ok()) {
            let _ = std::fs::rename(tmp, p);
        }
    }

    fn plik(&self, id: u64, roz: &str) -> PathBuf {
        self.katalog.join(format!("{id}.{roz}"))
    }

    /// To samo skopiowane drugi raz wraca na górę zamiast się powtarzać.
    fn na_gore(&mut self, odcisk: u64, teraz: u64) -> bool {
        let Some(i) = self.wpisy.iter().position(|w| w.odcisk == odcisk) else { return false };
        let mut w = self.wpisy.remove(i);
        w.kiedy = teraz;
        self.wpisy.insert(0, w);
        true
    }

    fn nowy_id(&self, teraz: u64) -> u64 {
        self.wpisy.iter().map(|w| w.id + 1).max().unwrap_or(0).max(teraz)
    }

    fn dodaj_tekst(&mut self, t: String, teraz: u64) -> bool {
        if t.trim().is_empty() || t.len() > NAJDLUZSZY {
            return false;
        }
        let o = odcisk(&t);
        if !self.na_gore(o, teraz) {
            self.wpisy.insert(0, Wpis { id: self.nowy_id(teraz), tekst: Some(t), obraz: None, odcisk: o, kiedy: teraz, przypiety: false });
        }
        self.przytnij(teraz);
        true
    }

    fn dodaj_obraz(&mut self, sz: usize, wy: usize, b: &[u8], teraz: u64) -> bool {
        if sz == 0 || wy == 0 || sz * wy > NAJWIEKSZY || b.len() != sz * wy * 4 {
            return false;
        }
        let o = odcisk((sz, wy, b));
        if !self.na_gore(o, teraz) {
            let id = self.nowy_id(teraz);
            let Some(m) = image::RgbaImage::from_raw(sz as u32, wy as u32, b.to_vec()).map(image::DynamicImage::ImageRgba8) else { return false };
            if m.save(self.plik(id, "png")).is_err() {
                let _ = std::fs::remove_file(self.plik(id, "png"));
                return false;
            }
            let _ = m.thumbnail(640, 240).to_rgb8().save(self.plik(id, "jpg"));
            self.wpisy.insert(0, Wpis { id, tekst: None, obraz: Some((sz, wy)), odcisk: o, kiedy: teraz, przypiety: false });
        }
        self.przytnij(teraz);
        true
    }

    /// Zostawia przypięte i najnowsze.
    fn przytnij(&mut self, teraz: u64) {
        let (mut n, mut obrazow) = (0, 0);
        self.zostaw(|w| {
            if w.przypiety {
                return true;
            }
            n += 1;
            obrazow += w.obraz.is_some() as usize;
            n <= WPISOW && (w.obraz.is_none() || obrazow <= OBRAZOW) && teraz.saturating_sub(w.kiedy) < ZAPOMNIJ_PO
        });
    }

    fn zostaw(&mut self, mut f: impl FnMut(&Wpis) -> bool) {
        let (zostaja, reszta) = std::mem::take(&mut self.wpisy).into_iter().partition(|w| f(w));
        self.wpisy = zostaja;
        for w in reszta.iter().filter(|w: &&Wpis| w.obraz.is_some()) {
            for r in ["png", "jpg"] {
                let _ = std::fs::remove_file(self.plik(w.id, r));
            }
        }
    }

    /// Przypięte na początku, potem od najnowszego. Szuka w całych tekstach, nie tylko w pokazanym początku.
    fn lista(&self, szukaj: &str) -> Vec<Value> {
        let s = szukaj.trim().to_lowercase();
        let pasuje = |w: &&Wpis| s.is_empty() || w.tekst.as_ref().is_some_and(|t| t.to_lowercase().contains(&s)) || (w.obraz.is_some() && "obraz".starts_with(&s));
        let (a, b): (Vec<_>, Vec<_>) = self.wpisy.iter().filter(pasuje).partition(|w| w.przypiety);
        a.into_iter()
            .chain(b)
            .map(|w| {
                let t = w.tekst.as_ref().map(|t| t.trim().chars().take(SKROT).collect::<String>());
                let znakow = w.tekst.as_ref().map(|t| t.chars().count());
                json!({"id": w.id, "t": t, "znakow": znakow, "obraz": w.obraz, "mini": w.obraz.map(|_| self.plik(w.id, "jpg")), "kiedy": w.kiedy, "przypiety": w.przypiety})
            })
            .collect()
    }
}

/* ---------- polecenia okienka ---------- */

pub fn lista(szukaj: &str) -> Vec<Value> {
    z(|h| {
        h.przytnij(crate::budzik::teraz());
        h.lista(szukaj)
    })
}

pub fn przypnij(id: u64) {
    z(|h| {
        if let Some(w) = h.wpisy.iter_mut().find(|w| w.id == id) {
            w.przypiety = !w.przypiety;
        }
        h.zapisz();
    });
}

pub fn usun(id: u64) {
    z(|h| {
        h.zostaw(|w| w.id != id);
        h.zapisz();
    });
}

/// Czyści historię. Przypięte zostają, chyba że ktoś usuwa wszystkie dane aplikacji.
pub fn wyczysc(takze_przypiete: bool) {
    z(|h| {
        h.zostaw(|w| w.przypiety && !takze_przypiete);
        h.zapisz();
    });
}

/// Wkłada wpis z powrotem do schowka.
pub fn kopiuj(id: u64) -> Result<(), String> {
    let (w, plik) = z(|h| h.wpisy.iter().find(|w| w.id == id).map(|w| (w.clone(), h.plik(id, "png")))).ok_or("Tego wpisu już nie ma")?;
    let mut c = arboard::Clipboard::new().map_err(|_| "Schowek jest zajęty")?;
    match (w.tekst, w.obraz) {
        (Some(t), _) => c.set_text(t).map_err(|_| "Schowek jest zajęty")?,
        _ => {
            let o = image::open(plik).map_err(|_| "Nie udało się odczytać obrazu")?.to_rgba8();
            let (width, height) = (o.width() as usize, o.height() as usize);
            c.set_image(arboard::ImageData { width, height, bytes: Cow::Owned(o.into_raw()) }).map_err(|_| "Schowek jest zajęty")?
        }
    }
    sys::to_nasze();
    z(|h| {
        h.na_gore(w.odcisk, crate::budzik::teraz());
        h.zapisz();
    });
    Ok(())
}

/* ---------- nasłuch ---------- */

pub fn start(app: AppHandle, katalog: &Path) {
    let _ = app.asset_protocol_scope().allow_directory(katalog, false);
    *H.lock().unwrap() = Some(Historia::wczytaj(katalog.to_path_buf()));
    std::thread::Builder::new()
        .name("schowek".into())
        .spawn(move || {
            sys::sluchaj(|| {
                if WLACZONY.load(Ordering::Relaxed) && zlap() && okienko::widoczne(&app) {
                    let _ = app.emit_to(okienko::NAZWA, "schowek", ());
                }
            })
        })
        .expect("wątek schowka");
}

/// Zapisuje to, co jest teraz w schowku. Zwraca, czy coś się zmieniło.
fn zlap() -> bool {
    if sys::poufne() {
        return false;
    }
    let teraz = crate::budzik::teraz();
    // Program, który kopiuje, potrafi jeszcze przez chwilę trzymać schowek.
    for _ in 0..5 {
        let Ok(mut c) = arboard::Clipboard::new() else { return false };
        let zajety = match c.get_text() {
            Ok(t) => return z(|h| h.dodaj_tekst(t, teraz) && { h.zapisz(); true }),
            Err(e) => matches!(e, arboard::Error::ClipboardOccupied),
        };
        if !zajety {
            match c.get_image() {
                Ok(o) => return z(|h| h.dodaj_obraz(o.width, o.height, &o.bytes, teraz) && { h.zapisz(); true }),
                Err(arboard::Error::ClipboardOccupied) => {}
                Err(_) => return false,
            }
        }
        std::thread::sleep(Duration::from_millis(60));
    }
    false
}

#[cfg(windows)]
mod sys {
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::time::Duration;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::HGLOBAL;
    use windows::Win32::System::DataExchange::*;
    use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
    use windows::Win32::UI::WindowsAndMessaging::*;

    /// Numer zmiany, którą zrobiliśmy sami, żeby nie zapisać jej drugi raz.
    static NASZA: AtomicU32 = AtomicU32::new(0);

    pub fn to_nasze() {
        NASZA.store(unsafe { GetClipboardSequenceNumber() }, Ordering::Relaxed);
    }

    /// Windows sam mówi o każdej zmianie, więc między nimi wątek śpi i nic nie zużywa.
    pub fn sluchaj(zmiana: impl Fn()) {
        unsafe {
            let Ok(h) = CreateWindowExW(WINDOW_EX_STYLE(0), w!("STATIC"), PCWSTR::null(), WINDOW_STYLE(0), 0, 0, 0, 0, Some(HWND_MESSAGE), None, None, None) else { return };
            if AddClipboardFormatListener(h).is_err() {
                return;
            }
            let (mut m, mut ost) = (MSG::default(), 0);
            while GetMessageW(&mut m, None, 0, 0).as_bool() {
                if m.message == WM_CLIPBOARDUPDATE {
                    // Jedno kopiowanie to często kilka zmian pod rząd.
                    std::thread::sleep(Duration::from_millis(70));
                    let n = GetClipboardSequenceNumber();
                    if n != ost && n != NASZA.load(Ordering::Relaxed) {
                        zmiana();
                    }
                    ost = n;
                }
                DispatchMessageW(&m);
            }
        }
    }

    /// Umowne znaczniki, którymi menedżery haseł proszą, żeby ich nie zapisywać.
    pub fn poufne() -> bool {
        unsafe {
            let jest = |n: PCWSTR| IsClipboardFormatAvailable(RegisterClipboardFormatW(n)).is_ok();
            if jest(w!("ExcludeClipboardContentFromMonitorProcessing")) || jest(w!("Clipboard Viewer Ignore")) {
                return true;
            }
            let f = w!("CanIncludeInClipboardHistory");
            jest(f) && liczba(RegisterClipboardFormatW(f)) == Some(0)
        }
    }

    unsafe fn liczba(format: u32) -> Option<u32> {
        OpenClipboard(None).ok()?;
        let w = GetClipboardData(format).ok().and_then(|h| {
            let g = HGLOBAL(h.0);
            let p = GlobalLock(g) as *const u32;
            let w = (!p.is_null() && GlobalSize(g) >= 4).then(|| p.read_unaligned());
            let _ = GlobalUnlock(g);
            w
        });
        let _ = CloseClipboard();
        w
    }
}

/// Wersja zastępcza do testów poza systemem Windows: zagląda do schowka co pół sekundy.
#[cfg(not(windows))]
mod sys {
    pub fn to_nasze() {}
    pub fn poufne() -> bool {
        false
    }
    pub fn sluchaj(zmiana: impl Fn()) {
        loop {
            std::thread::sleep(std::time::Duration::from_millis(500));
            zmiana();
        }
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    fn pusta(n: &str) -> Historia {
        let k = std::env::temp_dir().join(format!("heciek-schowek-{n}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&k);
        Historia::wczytaj(k)
    }
    fn teksty(h: &Historia, s: &str) -> Vec<String> {
        h.lista(s).iter().map(|w| w["t"].as_str().unwrap_or("obraz").to_string()).collect()
    }

    #[test]
    fn powtorka_wraca_na_gore_a_przypiete_zostaja() {
        let mut h = pusta("a");
        for (i, t) in ["jeden", "dwa", "trzy", "jeden"].iter().enumerate() {
            assert!(h.dodaj_tekst(t.to_string(), i as u64));
        }
        assert!(!h.dodaj_tekst("  \n".into(), 9));
        assert_eq!(teksty(&h, ""), ["jeden", "trzy", "dwa"]);
        h.wpisy[2].przypiety = true;
        assert_eq!(teksty(&h, ""), ["dwa", "jeden", "trzy"]);
        for i in 0..150 {
            h.dodaj_tekst(format!("nowy {i}"), 10 + i);
        }
        assert_eq!(h.wpisy.len(), WPISOW + 1);
        assert_eq!(teksty(&h, "")[..2], ["dwa", "nowy 149"]);
        // Po miesiącu zostaje tylko przypięte, także po ponownym uruchomieniu.
        h.przytnij(ZAPOMNIJ_PO * 2);
        h.zapisz();
        assert_eq!(teksty(&Historia::wczytaj(h.katalog.clone()), ""), ["dwa"]);
    }

    #[test]
    fn szuka_w_calym_tekscie() {
        let mut h = pusta("b");
        h.dodaj_tekst(format!("{} ŻÓŁW", "x".repeat(1000)), 1);
        h.dodaj_tekst("kot".into(), 2);
        assert_eq!(h.lista("żółw").len(), 1);
        assert_eq!(h.lista("żółw")[0]["t"].as_str().unwrap().len(), SKROT);
        assert_eq!(h.lista("żółw")[0]["znakow"], 1005);
    }

    #[test]
    fn obrazy_maja_pliki_i_limit() {
        let mut h = pusta("c");
        for i in 0..30u8 {
            assert!(h.dodaj_obraz(4, 3, &[i; 48], i as u64));
        }
        assert!(!h.dodaj_obraz(4, 3, &[0; 47], 99));
        assert_eq!(h.wpisy.len(), OBRAZOW);
        let plikow = || std::fs::read_dir(&h.katalog).unwrap().filter(|p| p.as_ref().unwrap().path().extension().is_some_and(|e| e == "png")).count();
        assert_eq!(plikow(), OBRAZOW);
        let o = image::open(h.plik(h.wpisy[0].id, "png")).unwrap().to_rgba8();
        assert_eq!(o.as_raw(), &[29u8; 48]);
    }

    /// Prawdziwy schowek Windows: nasłuch, obraz i znacznik poufności.
    #[cfg(windows)]
    #[test]
    fn nasluch_windows() {
        use std::sync::mpsc::channel;
        use windows::Win32::Foundation::HANDLE;
        use windows::Win32::System::{DataExchange::*, Memory::*};
        let (t, r) = channel();
        std::thread::spawn(move || sys::sluchaj(move || t.send(sys::poufne()).unwrap_or(())));
        std::thread::sleep(Duration::from_millis(400));
        let czekaj = || r.recv_timeout(Duration::from_secs(3)).expect("brak sygnału o zmianie schowka");
        *H.lock().unwrap() = Some(pusta("win"));
        arboard::Clipboard::new().unwrap().set_text("zażółć").unwrap();
        assert!(!czekaj());
        assert!(zlap());
        let b: Vec<u8> = (0..64).map(|i| if i % 4 == 3 { 255 } else { i }).collect();
        arboard::Clipboard::new().unwrap().set_image(arboard::ImageData { width: 4, height: 4, bytes: b.into() }).unwrap();
        assert!(!czekaj());
        assert!(zlap());
        assert_eq!(z(|h| teksty(h, "")), ["obraz", "zażółć"]);
        // Wyjęcie z historii nie dokłada nowego wpisu.
        let id = z(|h| h.wpisy[1].id);
        kopiuj(id).unwrap();
        assert!(r.recv_timeout(Duration::from_millis(500)).is_err());
        assert_eq!(arboard::Clipboard::new().unwrap().get_text().unwrap(), "zażółć");
        assert_eq!(z(|h| teksty(h, "")), ["zażółć", "obraz"]);
        unsafe {
            let poloz = |f: u32, b: &[u8]| {
                let g = GlobalAlloc(GMEM_MOVEABLE, b.len()).unwrap();
                std::ptr::copy_nonoverlapping(b.as_ptr(), GlobalLock(g) as *mut u8, b.len());
                let _ = GlobalUnlock(g);
                SetClipboardData(f, Some(HANDLE(g.0))).unwrap();
            };
            OpenClipboard(None).unwrap();
            EmptyClipboard().unwrap();
            poloz(13, &[b'h', 0, b'a', 0, 0, 0]);
            poloz(RegisterClipboardFormatW(windows::core::w!("CanIncludeInClipboardHistory")), &0u32.to_le_bytes());
            CloseClipboard().unwrap();
        }
        assert!(czekaj());
        assert!(!zlap());
    }
}
