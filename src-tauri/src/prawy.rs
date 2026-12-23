//! „Konwertuj w Heciek Tools” w menu pod prawym przyciskiem myszy.
//! Wpisy są tylko dla bieżącego użytkownika, więc nie potrzebują uprawnień administratora. Usuwa je wyłącznik
//! w Ustawieniach i odinstalowanie (`windows/instalator.nsh`).
use std::path::PathBuf;

/// Te same rozszerzenia co `ROZ` w `ui/czesci/konwersja.js`.
#[cfg_attr(not(any(windows, test)), allow(dead_code))]
const ROZSZERZENIA: &str = "mp4 mov mkv webm avi wmv m4v mpg mpeg ts mts m2ts flv 3gp ogv gif mp3 wav flac m4a ogg aac wma opus aif aiff amr png jpg jpeg webp bmp tif tiff avif heic ico tga";
const POLECENIE: &str = "--konwertuj";

/// Pliki z polecenia, które uruchomił Eksplorator. Przy wielu zaznaczonych każdy przychodzi osobno.
pub fn z_argumentow(a: impl IntoIterator<Item = String>) -> Vec<PathBuf> {
    let mut a = a.into_iter().skip_while(|x| x != POLECENIE);
    a.next();
    a.map(PathBuf::from).filter(|p| p.is_file()).collect()
}

#[cfg(windows)]
pub fn ustaw(wlacz: bool) {
    use crate::jezyk;
    use std::sync::Mutex;
    static JEST: Mutex<Option<(bool, &str)>> = Mutex::new(None);
    let mut j = JEST.lock().unwrap();
    let stan = (wlacz, jezyk::kod());
    if *j != Some(stan) {
        *j = Some(stan);
        std::thread::spawn(move || if wlacz { rejestr::dodaj() } else { rejestr::usun() });
    }
}
#[cfg(not(windows))]
pub fn ustaw(_: bool) {}

pub fn usun() {
    #[cfg(windows)]
    rejestr::usun();
}

#[cfg(windows)]
mod rejestr {
    use super::{POLECENIE, ROZSZERZENIA};
    use crate::jezyk;
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::System::Registry::*;
    use windows::Win32::UI::Shell::{SHChangeNotify, SHCNE_ASSOCCHANGED, SHCNF_IDLIST};

    fn klucz(roz: &str) -> String {
        format!(r"Software\Classes\SystemFileAssociations\.{roz}\shell\HeciekTools")
    }

    fn zapisz(k: &str, nazwa: Option<&str>, v: &str) {
        let (k, n, b) = (HSTRING::from(k), nazwa.map(HSTRING::from), v.encode_utf16().chain([0]).collect::<Vec<u16>>());
        let n = n.as_ref().map_or(PCWSTR::null(), |n| PCWSTR(n.as_ptr()));
        unsafe {
            let _ = RegSetKeyValueW(HKEY_CURRENT_USER, &k, n, REG_SZ.0, Some(b.as_ptr() as *const _), b.len() as u32 * 2);
        }
    }

    pub fn czytaj(k: &str) -> Option<String> {
        czytaj_z(k, None)
    }

    fn czytaj_z(k: &str, nazwa: Option<&str>) -> Option<String> {
        let w = nazwa.map(HSTRING::from);
        let w = w.as_ref().map_or(PCWSTR::null(), |w| PCWSTR(w.as_ptr()));
        let mut b = [0u16; 1024];
        let mut n = std::mem::size_of_val(&b) as u32;
        let w = unsafe { RegGetValueW(HKEY_CURRENT_USER, &HSTRING::from(k), w, RRF_RT_REG_SZ, None, Some(b.as_mut_ptr() as *mut _), Some(&mut n)) };
        w.is_ok().then(|| String::from_utf16_lossy(&b[..(n as usize / 2).saturating_sub(1)]))
    }

    fn odswiez() {
        unsafe { SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None) };
    }

    pub fn polecenie(exe: &str) -> String {
        format!("\"{exe}\" {POLECENIE} \"%1\"")
    }

    pub fn dodaj() {
        let Ok(exe) = std::env::current_exe().map(|p| p.to_string_lossy().to_string()) else { return };
        let (p, n) = (polecenie(&exe), jezyk::t("Konwertuj w Heciek Tools"));
        // Przy zwykłym starcie wszystko już jest, więc niczego nie zapisujemy.
        if ROZSZERZENIA.split(' ').all(|r| czytaj(&format!(r"{}\command", klucz(r))).as_deref() == Some(&p) && czytaj_z(&klucz(r), Some("MUIVerb")).as_deref() == Some(&n)) {
            return;
        }
        for r in ROZSZERZENIA.split(' ') {
            let k = klucz(r);
            zapisz(&k, Some("MUIVerb"), &n);
            zapisz(&k, Some("Icon"), &format!("\"{exe}\",0"));
            // Bez tego polecenie znika przy więcej niż 15 zaznaczonych plikach. Tak działa do stu.
            zapisz(&k, Some("MultiSelectModel"), "Player");
            zapisz(&format!(r"{k}\command"), None, &p);
        }
        odswiez();
    }

    pub fn usun() {
        let mut bylo = false;
        for r in ROZSZERZENIA.split(' ') {
            bylo |= unsafe { RegDeleteTreeW(HKEY_CURRENT_USER, &HSTRING::from(klucz(r))) }.is_ok();
        }
        if bylo {
            odswiez();
        }
    }

    #[cfg(test)]
    mod testy {
        #[test]
        fn wpisy_w_rejestrze() {
            let k = format!(r"{}\command", super::klucz("mp4"));
            super::dodaj();
            assert_eq!(super::czytaj(&k), Some(super::polecenie(&std::env::current_exe().unwrap().to_string_lossy())));
            super::usun();
            assert_eq!(super::czytaj(&k), None);
        }
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn te_same_formaty_co_na_ekranie() {
        let js = include_str!("../../ui/czesci/konwersja.js");
        let z_js: Vec<&str> = js.lines().filter(|l| l.contains("ROZ_MEDIA =") || l.contains("const ROZ =")).flat_map(|l| l.split('\'').nth(1).unwrap().split(' ')).collect();
        assert_eq!(z_js.join(" "), ROZSZERZENIA);
    }

    #[test]
    fn pliki_z_polecenia() {
        let ja = std::env::current_exe().unwrap().to_string_lossy().to_string();
        let a = |l: &[&str]| z_argumentow(l.iter().map(|s| s.to_string()));
        assert_eq!(a(&["heciek", POLECENIE, &ja]), [PathBuf::from(&ja)]);
        assert!(a(&["heciek", "--ukryte"]).is_empty());
        assert!(a(&["heciek", &ja]).is_empty());
        assert!(a(&["heciek", POLECENIE, "/nie/ma/takiego"]).is_empty());
    }
}
