//! Autostart: co uruchamia się razem z Windows i czy ma się uruchamiać.
//! Niczego nie usuwamy. Wyłączony wpis zostaje na miejscu, a obok niego zapisujemy ten sam znacznik, którego używa
//! Menedżer zadań Windows, więc oba programy pokazują to samo i każdą zmianę można cofnąć.
use super::*;

/// Skąd Windows wie o programie.
#[derive(Clone, Copy, PartialEq, Debug)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum Skad {
    Rejestr,
    Folder,
    Sklep,
}

/// Jeden wpis, taki jak stoi w systemie.
#[derive(Clone, Debug)]
pub struct Wpis {
    pub id: String,
    /// Nazwa wpisu. Dla ludzi lepsza jest zwykle ta z pliku programu.
    pub nazwa: String,
    pub polecenie: String,
    pub plik: Option<String>,
    pub skad: Skad,
    /// Dotyczy wszystkich kont, więc zmiana wymaga zgody administratora.
    pub wspolny: bool,
    /// Decyduje o nim administrator albo zasady organizacji.
    pub staly: bool,
    pub wlaczony: bool,
    /// Kiedy go wyłączono, w milisekundach od 1970 roku. Zero: nie wiadomo.
    pub od: i64,
    pub sklep: Option<Sklep>,
}

#[derive(Clone, Debug, Default)]
pub struct Sklep {
    pub producent: Option<String>,
    pub folder: Option<String>,
    pub ikona: Option<String>,
}

/// Programy, które tylko uruchamiają coś innego. Ich własna nazwa i ikona nic nie mówią.
const POSREDNICY: [&str; 9] = ["rundll32.exe", "cmd.exe", "powershell.exe", "pwsh.exe", "wscript.exe", "cscript.exe", "mshta.exe", "conhost.exe", "update.exe"];

/* ---------- czytanie poleceń ---------- */

/// Sam plik, bez sprawdzania, dokąd prowadzi. Skróty do aplikacji ze sklepu wyglądają inaczej jak zepsute dowiązania.
fn jest(p: &str) -> bool {
    std::fs::symlink_metadata(p).is_ok_and(|m| !m.is_dir())
}

/// Wstawia zmienne środowiskowe, na przykład `%windir%`. Nieznane zostawia.
fn rozwin(s: &str, zmienna: &dyn Fn(&str) -> Option<String>) -> String {
    let (mut w, mut r) = (String::new(), s);
    while let Some(a) = r.find('%') {
        w += &r[..a];
        r = &r[a..];
        match r[1..].find('%').and_then(|b| Some((b, zmienna(&r[1..b + 1])?))) {
            Some((b, v)) => {
                w += &v;
                r = &r[b + 2..];
            }
            None => {
                w.push('%');
                r = &r[1..];
            }
        }
    }
    w + r
}

/// Dzieli polecenie na plik i resztę. Ścieżki ze spacjami bywają bez cudzysłowu, więc sprawdzamy kolejne miejsca, tak jak Windows.
fn podziel(polecenie: &str, jest: &dyn Fn(&str) -> bool) -> (String, String) {
    let p = polecenie.trim();
    if let Some(r) = p.strip_prefix('"') {
        let (a, b) = r.split_once('"').unwrap_or((r, ""));
        return (a.trim().into(), b.trim().into());
    }
    for (i, _) in p.char_indices().filter(|x| x.1 == ' ').chain([(p.len(), ' ')]) {
        for k in ["", ".exe"] {
            let s = format!("{}{k}", &p[..i]);
            if jest(&s) {
                return (s, p[i..].trim().into());
            }
        }
    }
    // Pliku nie ma. Zgadujemy, gdzie kończy się jego nazwa.
    let i = p.to_ascii_lowercase().find(".exe").map(|i| i + 4).or_else(|| p.find(' ')).unwrap_or(p.len());
    (p[..i].into(), p[i..].trim().into())
}

fn nazwa_pliku(p: &str) -> &str {
    p.rsplit(['\\', '/']).next().unwrap_or(p)
}

/// Plik programu, który naprawdę wystartuje.
fn cel(polecenie: &str) -> Option<String> {
    let (plik, reszta) = podziel(&rozwin(polecenie, &|z| std::env::var(z).ok()), &jest);
    if plik.is_empty() {
        return None;
    }
    // Sama nazwa bez folderu to zwykle część Windows.
    if !plik.contains(['\\', '/']) {
        let w = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
        return [format!("{w}\\System32\\{plik}"), format!("{w}\\{plik}")].into_iter().find(|p| jest(p)).or(Some(plik));
    }
    Some(z_aktualizatora(&plik, &reszta).unwrap_or(plik))
}

/// Discord i podobne startują przez `Update.exe --processStart Discord.exe`, a właściwy plik leży w folderze z numerem wersji.
fn z_aktualizatora(plik: &str, reszta: &str) -> Option<String> {
    if !nazwa_pliku(plik).eq_ignore_ascii_case("update.exe") {
        return None;
    }
    let (_, r) = reszta.split_once("--processStart")?;
    let n = podziel(r.trim_start_matches(['=', ' ']), &|_| false).0;
    if n.is_empty() || n.contains(['\\', '/']) {
        return None;
    }
    let k = std::path::Path::new(plik).parent()?;
    let mut l: Vec<_> = std::fs::read_dir(k).ok()?.flatten().filter(|e| e.file_name().to_string_lossy().starts_with("app-")).map(|e| e.path().join(&n)).filter(|p| p.is_file()).collect();
    l.sort_by_key(|p| p.metadata().and_then(|m| m.modified()).ok());
    l.pop().or_else(|| Some(k.join(&n)).filter(|p| p.is_file())).map(|p| p.to_string_lossy().into())
}

/* ---------- znacznik Menedżera zadań ---------- */

/// Znacznik ma 12 bajtów: nieparzysty pierwszy znaczy „wyłączony”, a ostatnie osiem mówi, od kiedy. Bez znacznika program startuje.
fn odczytaj(z: Option<&[u8]>) -> (bool, i64) {
    match z {
        Some(b) if b.first().is_some_and(|b| b & 1 == 1) => {
            let t = b.get(4..12).map_or(0, |t| i64::from_le_bytes(t.try_into().unwrap()));
            (false, if t > 0 { (t / 10_000 - 11_644_473_600_000).max(0) } else { 0 })
        }
        _ => (true, 0),
    }
}

#[cfg_attr(not(any(windows, test)), allow(dead_code))]
fn znacznik(wlacz: bool, teraz: i64) -> [u8; 12] {
    let mut b = [0; 12];
    b[0] = if wlacz { 2 } else { 3 };
    if !wlacz {
        b[4..].copy_from_slice(&teraz.to_le_bytes());
    }
    b
}

/* ---------- lista dla okna ---------- */

fn nazwa(w: &Wpis) -> String {
    let p = w.plik.as_deref().map(nazwa_pliku).unwrap_or_default().to_lowercase();
    if p == MY {
        return "Heciek Tools".into();
    }
    if w.sklep.is_some() || POSREDNICY.contains(&p.as_str()) {
        return w.nazwa.clone();
    }
    w.plik.as_deref().and_then(liczniki::opis_pliku).filter(|o| (2..=48).contains(&o.chars().count())).unwrap_or_else(|| w.nazwa.clone())
}

/// Ikony wyciągamy z plików tylko raz.
fn ikona(plik: &str) -> Option<String> {
    static I: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    I.get_or_init(Default::default).lock().unwrap().entry(plik.into()).or_insert_with(|| liczniki::ikona(plik).and_then(|o| menedzer::obrazek(&o))).clone()
}

/// Wszystko, co startuje z Windows. Liczymy to raz, przy wejściu na ekran, a nie w tle.
pub fn lista() -> Value {
    let wpisy = system::wpisy();
    let l = liczniki::programy();
    let grupy = grupuj(&l, std::process::id());
    let pamiec = |k: &str| grupy.get(k).map(|g| g.1.iter().map(|p| p.ram as f64 / 1e6).sum::<f64>());
    // Aplikacje ze sklepu poznajemy po folderze, bo ich wpis nie mówi, który plik wystartuje.
    let foldery: Vec<(String, &String)> = if wpisy.iter().any(|w| w.sklep.is_some()) { grupy.iter().filter(|g| g.0 != "system").filter_map(|(k, g)| Some((liczniki::sciezka(g.0)?.to_lowercase(), k))).collect() } else { vec![] };
    wpisy
        .iter()
        .map(|w| {
            let p = w.plik.as_deref();
            let posrednik = p.is_some_and(|p| POSREDNICY.contains(&nazwa_pliku(p).to_lowercase().as_str()));
            let ram = match w.sklep.as_ref().and_then(|s| s.folder.as_ref()) {
                Some(f) => {
                    let f = format!("{}\\", f.to_lowercase());
                    foldery.iter().filter(|x| x.0.starts_with(&f)).filter_map(|x| pamiec(x.1)).reduce(|a, b| a + b)
                }
                None => p.filter(|_| !posrednik).and_then(|p| pamiec(&nazwa_pliku(p).to_lowercase())),
            };
            json!({
                "id": w.id, "n": nazwa(w), "z": w.skad as u8, "ws": w.wspolny, "st": w.staly, "on": w.wlaczony, "od": w.od, "r": ram,
                "f": w.sklep.as_ref().map_or_else(|| p.filter(|_| !posrednik).and_then(liczniki::producent), |s| s.producent.clone()),
                "i": w.sklep.as_ref().map_or_else(|| p.filter(|_| !posrednik).and_then(ikona), |s| s.ikona.clone()),
                "s": p, "p": w.polecenie, "my": p.is_some_and(|p| nazwa_pliku(p).eq_ignore_ascii_case(MY)),
                // Po odinstalowaniu programu wpis czasem zostaje.
                "br": p.is_some_and(|p| p.contains(['\\', '/']) && !jest(p)),
            })
        })
        .collect::<Vec<_>>()
        .into()
}

/* ---------- zmiana ---------- */

const ODMOWA: &str = "Windows nie pozwolił zmienić autostartu tego programu";

/// Włącza albo wyłącza jeden wpis. `okno` to okno, nad którym ma się pokazać pytanie o zgodę administratora.
pub fn zmien(id: &str, wlacz: bool, okno: isize) -> Result<(), String> {
    let znajdz = || system::wpisy().into_iter().find(|w| w.id == id);
    let w = znajdz().ok_or("Tego programu nie ma już w autostarcie")?;
    if w.staly {
        return Err("O tym programie decyduje administrator komputera".into());
    }
    if w.wlaczony == wlacz {
        return Ok(());
    }
    if !system::ustaw(id, wlacz) {
        if !w.wspolny {
            return Err(ODMOWA.into());
        }
        if !system::jako_administrator(&[POLECENIE, if wlacz { "1" } else { "0" }, &szesnastkowo(id)], okno) {
            return Err("Ten program startuje na wszystkich kontach, więc zmiana wymaga zgody administratora".into());
        }
    }
    // Wierzymy temu, co jest w systemie, a nie temu, że zapis się nie poskarżył.
    znajdz().filter(|w| w.wlaczony == wlacz).map(|_| ()).ok_or_else(|| ODMOWA.into())
}

const POLECENIE: &str = "--autostart";

fn szesnastkowo(s: &str) -> String {
    s.bytes().map(|b| format!("{b:02x}")).collect()
}

fn z_szesnastkowego(s: &str) -> Option<String> {
    let b: Option<Vec<u8>> = (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect();
    String::from_utf8(b?).ok()
}

/// Druga kopia programu, uruchomiona za zgodą administratora, zmienia jeden wspólny wpis i kończy pracę.
/// Zwraca `false`, gdy to zwykłe uruchomienie.
pub fn z_argumentow(a: impl IntoIterator<Item = String>) -> bool {
    let mut a = a.into_iter().skip_while(|x| x != POLECENIE);
    if a.next().is_none() {
        return false;
    }
    // Niepełne polecenie też kończy pracę, żeby cała aplikacja nigdy nie wystartowała z uprawnieniami administratora.
    let (Some(wl), Some(id)) = (a.next(), a.next().and_then(|x| z_szesnastkowego(&x))) else { return true };
    if system::wpisy().iter().any(|w| w.id == id && w.wspolny && !w.staly) {
        system::ustaw(&id, wl == "1");
    }
    true
}

#[cfg(not(windows))]
mod system {
    use super::Wpis;
    pub fn wpisy() -> Vec<Wpis> {
        vec![]
    }
    pub fn ustaw(_: &str, _: bool) -> bool {
        false
    }
    pub fn jako_administrator(_: &[&str], _: isize) -> bool {
        false
    }
}

#[cfg(windows)]
mod system {
    use super::{cel, jest, menedzer, nazwa_pliku, odczytaj, znacznik, Skad, Sklep, Wpis};
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::path::PathBuf;
    use windows::core::{Interface, GUID, HSTRING, PCWSTR, PWSTR};
    use windows::Management::Deployment::PackageManager;
    use windows::Win32::Foundation::{CloseHandle, ERROR_MORE_DATA, ERROR_SUCCESS, HWND};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, STGM_READ};
    use windows::Win32::System::Registry::*;
    use windows::Win32::System::SystemInformation::GetSystemTimeAsFileTime;
    use windows::Win32::System::Threading::WaitForSingleObject;
    use windows::Win32::UI::Shell::*;

    const URUCHOM: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const URUCHOM32: &str = r"Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run";
    const ZNACZNIKI: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved";
    const SKLEP: &str = r"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData";

    /// Litera na początku numeru wpisu, gałąź rejestru, klucz znaczników.
    const REJESTR: [(char, HKEY, &str, &str); 3] = [('u', HKEY_CURRENT_USER, URUCHOM, "Run"), ('m', HKEY_LOCAL_MACHINE, URUCHOM, "Run"), ('w', HKEY_LOCAL_MACHINE, URUCHOM32, "Run32")];
    const FOLDERY: [(char, HKEY, GUID); 2] = [('f', HKEY_CURRENT_USER, FOLDERID_Startup), ('g', HKEY_LOCAL_MACHINE, FOLDERID_CommonStartup)];

    /* ---------- rejestr ---------- */

    struct Klucz(HKEY);

    impl Klucz {
        fn otworz(galaz: HKEY, k: &str) -> Option<Self> {
            let mut h = HKEY::default();
            (unsafe { RegOpenKeyExW(galaz, &HSTRING::from(k), None, KEY_READ, &mut h) } == ERROR_SUCCESS).then_some(Self(h))
        }

        /// Nazwa, typ i bajty każdej wartości.
        fn wartosci(&self) -> Vec<(String, u32, Vec<u8>)> {
            let (mut w, mut n, mut d) = (vec![], vec![0u16; 16384], vec![0u8; 8192]);
            for i in 0.. {
                loop {
                    let (mut ln, mut ld, mut typ) = (n.len() as u32, d.len() as u32, 0u32);
                    let r = unsafe { RegEnumValueW(self.0, i, Some(PWSTR(n.as_mut_ptr())), &mut ln, None, Some(&mut typ), Some(d.as_mut_ptr()), Some(&mut ld)) };
                    if r == ERROR_MORE_DATA && d.len() < 1 << 20 {
                        d.resize(d.len() * 4, 0);
                        continue;
                    }
                    if r != ERROR_SUCCESS {
                        return w;
                    }
                    w.push((String::from_utf16_lossy(&n[..ln as usize]), typ, d[..ld as usize].to_vec()));
                    break;
                }
            }
            w
        }

        fn podklucze(&self) -> Vec<String> {
            let mut w = vec![];
            for i in 0.. {
                let mut n = [0u16; 256];
                let mut l = 256;
                if unsafe { RegEnumKeyExW(self.0, i, Some(PWSTR(n.as_mut_ptr())), &mut l, None, None, None, None) } != ERROR_SUCCESS {
                    break;
                }
                w.push(String::from_utf16_lossy(&n[..l as usize]));
            }
            w
        }
    }

    impl Drop for Klucz {
        fn drop(&mut self) {
            let _ = unsafe { RegCloseKey(self.0) };
        }
    }

    fn zapisz(galaz: HKEY, k: &str, n: &str, typ: REG_VALUE_TYPE, b: &[u8]) -> bool {
        unsafe { RegSetKeyValueW(galaz, &HSTRING::from(k), &HSTRING::from(n), typ.0, Some(b.as_ptr() as *const c_void), b.len() as u32) == ERROR_SUCCESS }
    }

    fn tekst(b: &[u8]) -> String {
        let u: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|c| *c != 0).collect();
        String::from_utf16_lossy(&u)
    }

    fn znaczniki(galaz: HKEY, k: &str) -> Vec<(String, Vec<u8>)> {
        Klucz::otworz(galaz, &format!(r"{ZNACZNIKI}\{k}")).map_or(vec![], |k| k.wartosci().into_iter().map(|w| (w.0, w.2)).collect())
    }

    fn stan(z: &[(String, Vec<u8>)], n: &str) -> (bool, i64) {
        // Rejestr nie rozróżnia wielkości liter.
        odczytaj(z.iter().find(|x| x.0.to_lowercase() == n.to_lowercase()).map(|x| &x.1[..]))
    }

    /* ---------- wpisy ---------- */

    pub fn wpisy() -> Vec<Wpis> {
        // Skróty i pakiety czyta się przez COM.
        let com = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) }.is_ok();
        let mut w = vec![];
        for (l, galaz, k, zn) in REJESTR {
            let z = znaczniki(galaz, zn);
            for (n, typ, b) in Klucz::otworz(galaz, k).map_or(vec![], |k| k.wartosci()) {
                let p = tekst(&b);
                // Pusty wpis niczego nie uruchamia.
                if n.is_empty() || p.trim().is_empty() || (typ != REG_SZ.0 && typ != REG_EXPAND_SZ.0) {
                    continue;
                }
                let (wlaczony, od) = stan(&z, &n);
                w.push(Wpis { id: format!("{l}:{n}"), plik: cel(&p), nazwa: n, polecenie: p, skad: Skad::Rejestr, wspolny: l != 'u', staly: false, wlaczony, od, sklep: None });
            }
        }
        for (l, galaz, id) in FOLDERY {
            let z = znaczniki(galaz, "StartupFolder");
            for p in folder(&id).and_then(|k| std::fs::read_dir(k).ok()).into_iter().flatten().flatten() {
                let n = p.file_name().to_string_lossy().to_string();
                if n.eq_ignore_ascii_case("desktop.ini") || !p.path().is_file() {
                    continue;
                }
                let s = p.path().to_string_lossy().to_string();
                let (wlaczony, od) = stan(&z, &n);
                let c = if n.to_lowercase().ends_with(".lnk") { skrot(&s) } else { Some(s.clone()) };
                let nazwa = n.rsplit_once('.').map_or(n.clone(), |x| x.0.into());
                w.push(Wpis { id: format!("{l}:{n}"), nazwa, plik: c.or(Some(s.clone())), polecenie: s, skad: Skad::Folder, wspolny: l == 'g', staly: false, wlaczony, od, sklep: None });
            }
        }
        w.extend(ze_sklepu());
        if com {
            unsafe { CoUninitialize() };
        }
        w
    }

    fn folder(id: &GUID) -> Option<PathBuf> {
        unsafe {
            let p = SHGetKnownFolderPath(id, KF_FLAG_DEFAULT, None).ok()?;
            let s = p.to_string().ok();
            CoTaskMemFree(Some(p.0 as *const c_void));
            s.map(PathBuf::from)
        }
    }

    /// Dokąd prowadzi skrót. Tylko czyta plik, niczego nie szuka ani nie naprawia.
    fn skrot(p: &str) -> Option<String> {
        unsafe {
            let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
            l.cast::<IPersistFile>().ok()?.Load(&HSTRING::from(p), STGM_READ).ok()?;
            let (mut b, mut a) = ([0u16; 1024], [0u16; 1024]);
            l.GetPath(&mut b, std::ptr::null_mut(), 0).ok()?;
            let t = |b: &[u16]| String::from_utf16_lossy(b.split(|c| *c == 0).next().unwrap_or_default());
            let c = Some(t(&b)).filter(|s| !s.is_empty())?;
            let _ = l.GetArguments(&mut a);
            cel(&format!("\"{c}\" {}", t(&a)))
        }
    }

    /// Aplikacje ze sklepu mają własny przełącznik: 0 i 1 wyłączona, 2 włączona, 3 i 4 decyduje administrator.
    fn ze_sklepu() -> Vec<Wpis> {
        let mut w = vec![];
        let Some(k) = Klucz::otworz(HKEY_CURRENT_USER, SKLEP) else { return w };
        let mut pakiety: Option<PackageManager> = None;
        for rodzina in k.podklucze() {
            for zadanie in Klucz::otworz(k.0, &rodzina).map_or(vec![], |k| k.podklucze()) {
                let Some(s) = Klucz::otworz(k.0, &format!(r"{rodzina}\{zadanie}")).and_then(|k| k.wartosci().into_iter().find(|v| v.0 == "State" && v.1 == REG_DWORD.0)) else { continue };
                let s = s.2.first().copied().unwrap_or(0);
                if pakiety.is_none() {
                    pakiety = PackageManager::new().ok();
                }
                // Wpisy po odinstalowanych aplikacjach pomijamy.
                let Some((nazwa, sklep)) = pakiety.as_ref().and_then(|p| pakiet(p, &rodzina)) else { continue };
                w.push(Wpis { id: format!(r"s:{rodzina}\{zadanie}"), nazwa, polecenie: String::new(), plik: None, skad: Skad::Sklep, wspolny: false, staly: s > 2, wlaczony: s == 2 || s == 4, od: 0, sklep: Some(sklep) });
            }
        }
        w
    }

    fn pakiet(m: &PackageManager, rodzina: &str) -> Option<(String, Sklep)> {
        let p = m.FindPackagesByUserSecurityIdPackageFamilyName(&HSTRING::new(), &HSTRING::from(rodzina)).ok()?.into_iter().next()?;
        let t = |x: windows::core::Result<HSTRING>| x.ok().map(|s| s.to_string()).filter(|s| !s.is_empty() && !s.starts_with("ms-resource:"));
        let nazwa = t(p.DisplayName()).unwrap_or_else(|| rodzina.split('_').next().unwrap_or(rodzina).into());
        let logo = p.Logo().ok().and_then(|u| t(u.RawUri())).map(|s| s.trim_start_matches("file:///").replace('/', "\\").replace("%20", " "));
        Some((nazwa, Sklep { producent: t(p.PublisherDisplayName()), folder: t(p.InstalledPath()), ikona: logo.and_then(|l| logo_z(&l)) }))
    }

    /// Obrazek z pakietu. Zwykle leży pod nazwą z dopiskiem o skali, na przykład `Logo.scale-200.png`.
    fn logo_z(p: &str) -> Option<String> {
        let plik = if jest(p) {
            PathBuf::from(p)
        } else {
            let (k, n) = p.rsplit_once('\\')?;
            let poczatek = format!("{}.scale-", n.rsplit_once('.')?.0).to_lowercase();
            let l = std::fs::read_dir(k).ok()?.flatten().map(|e| e.path()).filter(|e| nazwa_pliku(&e.to_string_lossy()).to_lowercase().starts_with(&poczatek));
            l.min_by_key(|p| p.metadata().map_or(u64::MAX, |m| m.len()))?
        };
        menedzer::obrazek(&image::open(plik).ok()?.thumbnail(48, 48).to_rgba8())
    }

    /* ---------- zmiana ---------- */

    pub fn ustaw(id: &str, wlacz: bool) -> bool {
        let Some((l, n)) = id.split_once(':') else { return false };
        if l == "s" {
            let k = format!(r"{SKLEP}\{n}");
            let dword = |n: &str, v: u32| zapisz(HKEY_CURRENT_USER, &k, n, REG_DWORD, &v.to_le_bytes());
            return dword("State", if wlacz { 2 } else { 1 }) && (!wlacz || dword("UserEnabledStartupOnce", 1));
        }
        let c = l.chars().next();
        let Some((galaz, k)) = REJESTR.iter().find(|x| Some(x.0) == c).map(|x| (x.1, x.3)).or_else(|| FOLDERY.iter().find(|x| Some(x.0) == c).map(|x| (x.1, "StartupFolder"))) else { return false };
        let t = unsafe { GetSystemTimeAsFileTime() };
        zapisz(galaz, &format!(r"{ZNACZNIKI}\{k}"), n, REG_BINARY, &znacznik(wlacz, (t.dwHighDateTime as i64) << 32 | t.dwLowDateTime as i64))
    }

    /// Uruchamia drugą kopię programu za zgodą administratora i czeka, aż skończy. Zwraca `false`, gdy ktoś odmówił.
    pub fn jako_administrator(a: &[&str], okno: isize) -> bool {
        let Ok(exe) = std::env::current_exe() else { return false };
        let (exe, a, runas) = (HSTRING::from(exe.as_os_str()), HSTRING::from(a.join(" ")), HSTRING::from("runas"));
        unsafe {
            let com = CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE).is_ok();
            let mut i = SHELLEXECUTEINFOW {
                cbSize: size_of::<SHELLEXECUTEINFOW>() as u32,
                fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI,
                hwnd: HWND(okno as *mut c_void),
                lpVerb: PCWSTR(runas.as_ptr()),
                lpFile: PCWSTR(exe.as_ptr()),
                lpParameters: PCWSTR(a.as_ptr()),
                ..Default::default()
            };
            let ok = ShellExecuteExW(&mut i).is_ok();
            if ok && !i.hProcess.is_invalid() {
                WaitForSingleObject(i.hProcess, 20_000);
                let _ = CloseHandle(i.hProcess);
            }
            if com {
                CoUninitialize();
            }
            ok
        }
    }

    #[cfg(test)]
    pub mod do_testow {
        use super::*;
        pub fn wpisz(galaz: HKEY, n: &str, p: Option<&str>) {
            match p {
                Some(p) => {
                    let b: Vec<u8> = p.encode_utf16().chain([0]).flat_map(|c| c.to_le_bytes()).collect();
                    assert!(zapisz(galaz, URUCHOM, n, REG_SZ, &b));
                }
                None => {
                    for k in [URUCHOM.to_string(), format!(r"{ZNACZNIKI}\Run")] {
                        let _ = unsafe { RegDeleteKeyValueW(galaz, &HSTRING::from(k), &HSTRING::from(n)) };
                    }
                }
            }
        }
        pub fn folder_startu() -> PathBuf {
            folder(&FOLDERID_Startup).unwrap()
        }
        pub fn zrob_skrot(cel: &str, p: &std::path::Path) {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
                let l: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
                l.SetPath(&HSTRING::from(cel)).unwrap();
                l.cast::<IPersistFile>().unwrap().Save(&HSTRING::from(p.as_os_str()), true).unwrap();
            }
        }
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn plik_z_polecenia() {
        let ma = |l: &'static [&'static str]| move |p: &str| l.contains(&p);
        let p = |a: &str, b: &str| (a.to_string(), b.to_string());
        assert_eq!(podziel(r#""C:\Program Files\A B\a.exe" --tray"#, &ma(&[])), p(r"C:\Program Files\A B\a.exe", "--tray"));
        assert_eq!(podziel(r"C:\Program Files\A B\a.exe -x y", &ma(&[r"C:\Program Files\A B\a.exe"])), p(r"C:\Program Files\A B\a.exe", "-x y"));
        assert_eq!(podziel(r"C:\A B\a -x", &ma(&[r"C:\A B\a.exe"])), p(r"C:\A B\a.exe", "-x"));
        // Pliku już nie ma, ale nazwa i tak ma być cała.
        assert_eq!(podziel(r"C:\Nie ma\a.EXE /s", &ma(&[])), p(r"C:\Nie ma\a.EXE", "/s"));
        assert_eq!(podziel("żółw", &ma(&[])), p("żółw", ""));
        assert_eq!(podziel("  ", &ma(&[])), p("", ""));
    }

    #[test]
    fn zmienne_srodowiskowe() {
        let z = |n: &str| (n.eq_ignore_ascii_case("windir")).then(|| r"C:\Windows".to_string());
        assert_eq!(rozwin(r"%windir%\a.exe %1", &z), r"C:\Windows\a.exe %1");
        assert_eq!(rozwin(r"50% %nie ma% %WINDIR%", &z), r"50% %nie ma% C:\Windows");
        assert_eq!(rozwin("%", &z), "%");
    }

    #[test]
    fn znacznik_jak_w_menedzerze_zadan() {
        assert_eq!(odczytaj(None), (true, 0));
        assert_eq!(odczytaj(Some(&[2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), (true, 0));
        assert_eq!(odczytaj(Some(&[6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])), (true, 0));
        assert_eq!(odczytaj(Some(&[3])), (false, 0));
        // 1 stycznia 2025, 00:00 UTC.
        let t = (1_735_689_600_000 + 11_644_473_600_000) * 10_000;
        assert_eq!(odczytaj(Some(&znacznik(false, t))), (false, 1_735_689_600_000));
        assert_eq!(znacznik(true, t), [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    }

    #[test]
    fn numer_wpisu_przechodzi_przez_polecenie() {
        for s in ["m:Zażółć \"gęślą\" %x% & |", r"s:A_b\c", ""] {
            assert_eq!(z_szesnastkowego(&szesnastkowo(s)).as_deref(), Some(s));
        }
        assert_eq!((z_szesnastkowego("abc"), z_szesnastkowego("żó"), z_szesnastkowego("zz")), (None, None, None));
        assert!(!z_argumentow(["a", "--ukryte"].map(String::from)));
        assert!(z_argumentow(["a", POLECENIE, "1"].map(String::from)));
        assert!(z_argumentow(["a", POLECENIE, "1", "6162"].map(String::from)));
    }

    #[test]
    fn discord_przez_aktualizator() {
        let k = std::env::temp_dir().join(format!("autostart-{}", std::process::id()));
        std::fs::create_dir_all(k.join("app-1.0.9")).unwrap();
        for p in ["Update.exe", "app-1.0.9/Discord.exe"] {
            std::fs::write(k.join(p), "x").unwrap();
        }
        let u = k.join("Update.exe").to_string_lossy().to_string();
        assert!(cel(&format!("\"{u}\" --processStart Discord.exe --process-start-args x")).unwrap().replace('\\', "/").ends_with("app-1.0.9/Discord.exe"));
        assert_eq!(cel(&format!("\"{u}\" --processStart \"Inny.exe\"")), Some(u.clone()));
        assert_eq!(cel(&format!("\"{u}\"")), Some(u));
        std::fs::remove_dir_all(k).unwrap();
    }

    #[test]
    fn nieznany_wpis() {
        assert_eq!(zmien("u:nie ma takiego", false, 0), Err("Tego programu nie ma już w autostarcie".into()));
    }

    /// Zakłada własne wpisy, przełącza je i po sobie sprząta. Cudzych nie dotyka.
    #[cfg(windows)]
    #[test]
    fn wlacza_i_wylacza_w_windows() {
        use system::do_testow::*;
        use windows::Win32::System::Registry::HKEY_CURRENT_USER;
        let (n, ja) = (format!("Test Heciek {}", std::process::id()), std::env::current_exe().unwrap().to_string_lossy().to_string());
        wpisz(HKEY_CURRENT_USER, &n, Some(&format!("\"{ja}\" --x")));
        let skrot = folder_startu().join(format!("{n}.lnk"));
        std::fs::create_dir_all(folder_startu()).unwrap();
        zrob_skrot(&ja, &skrot);
        for id in [format!("u:{n}"), format!("f:{n}.lnk")] {
            let w = || system::wpisy().into_iter().find(|w| w.id == id).unwrap();
            assert!(w().wlaczony && !w().wspolny);
            assert_eq!(w().plik.unwrap().to_lowercase(), ja.to_lowercase());
            assert_eq!(zmien(&id, false, 0), Ok(()));
            assert!(!w().wlaczony && w().od > 1_700_000_000_000);
            assert_eq!(zmien(&id, true, 0), Ok(()));
            assert!(w().wlaczony && w().od == 0);
            assert!(lista().as_array().unwrap().iter().any(|x| x["id"] == id && x["on"] == true && x["br"] == false));
        }
        wpisz(HKEY_CURRENT_USER, &n, None);
        std::fs::remove_file(skrot).unwrap();
        assert!(!system::wpisy().iter().any(|w| w.nazwa == n));
    }
}
