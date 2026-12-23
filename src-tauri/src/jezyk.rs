//! Język programu. Napisy w kodzie są po polsku, a tłumaczy je dopiero to, co je pokazuje: interfejs (`ui/czesci/jezyk.js`)
//! albo ten plik, gdy chodzi o powiadomienia, zasobnik, tytuły okien i menu pod prawym przyciskiem.
use crate::{dane::Dane, prawy, system};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

const JEZYKI: [&str; 8] = ["pl", "en", "de", "es", "fr", "ja", "zh", "cs"];
/// Wycinek słowników z `ui/jezyki/`, składa go `ui/zbuduj.mjs`.
const SLOWNIKI: &str = include_str!("../jezyki.gen.json");

struct Stan {
    kod: &'static str,
    slownik: Option<HashMap<String, String>>,
}

static STAN: Mutex<Stan> = Mutex::new(Stan { kod: "pl", slownik: None });

pub fn kod() -> &'static str {
    STAN.lock().unwrap().kod
}

fn ustaw(k: &str) {
    let kod = JEZYKI.into_iter().find(|j| *j == k).unwrap_or("en");
    let slownik = (kod != "pl").then(|| serde_json::from_str::<HashMap<String, HashMap<String, String>>>(SLOWNIKI).ok()?.remove(kod)).flatten();
    *STAN.lock().unwrap() = Stan { kod, slownik };
}

/// Tłumaczy gotowe zdanie, także takie ze wstawioną nazwą albo liczbą. Nieznane zostawia bez zmian.
pub fn t(s: &str) -> String {
    match &STAN.lock().unwrap().slownik {
        Some(l) => przeloz(l, s),
        None => s.into(),
    }
}

fn przeloz(l: &HashMap<String, String>, s: &str) -> String {
    if let Some(w) = l.get(s) {
        return w.clone();
    }
    // Najpierw wzory z najdłuższą stałą częścią, czyli najdokładniejsze.
    l.iter()
        .filter(|(k, _)| k.contains("{0}"))
        .filter_map(|(k, w)| Some((k, w, dopasuj(k, s)?)))
        .max_by_key(|(k, ..)| k.len())
        .map_or_else(|| s.into(), |(_, w, z)| z.iter().enumerate().fold(w.clone(), |w, (i, x)| w.replace(&format!("{{{i}}}"), x)))
}

/// Wzór, według którego powstało zdanie programu, i to, co w nie wstawiono. Dziennik błędów usuwa dzięki temu nazwy plików.
pub fn wzor(s: &str) -> Option<(&'static String, Vec<&str>)> {
    static WZORY: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
    let l = WZORY.get_or_init(|| serde_json::from_str::<HashMap<String, HashMap<String, String>>>(SLOWNIKI).ok().and_then(|mut m| m.remove("en")).into_iter().flatten().map(|x| x.0).filter(|k| k.contains("{0}")).collect());
    l.iter().filter_map(|k| Some((k, dopasuj(k, s)?))).max_by_key(|(k, _)| k.len())
}

/// Czy to całe zdanie programu, bez wstawek.
pub fn znane(s: &str) -> bool {
    static ZDANIA: std::sync::OnceLock<std::collections::HashSet<String>> = std::sync::OnceLock::new();
    ZDANIA.get_or_init(|| serde_json::from_str::<HashMap<String, HashMap<String, String>>>(SLOWNIKI).ok().and_then(|mut m| m.remove("en")).into_iter().flatten().map(|x| x.0).collect()).contains(s)
}

/// Co stoi w zdaniu w miejscu `{0}`, `{1}` i kolejnych.
fn dopasuj<'a>(wzor: &str, s: &'a str) -> Option<Vec<&'a str>> {
    let mut cz = wzor.split('{');
    let mut reszta = s.strip_prefix(cz.next()?)?;
    let mut w = vec![];
    let mut cz = cz.map(|c| &c[2..]).peekable();
    while let Some(c) = cz.next() {
        let k = if cz.peek().is_none() { reszta.strip_suffix(c)?.len() } else { reszta.find(c)? };
        w.push(&reszta[..k]);
        reszta = &reszta[k + c.len()..];
    }
    w.iter().all(|x| !x.is_empty()).then_some(w)
}

/// Bez wyboru w ustawieniach: kto już używał programu, zostaje przy polskim, a nowa osoba dostaje język Windows.
pub fn start(d: &Dane) {
    let zapisany = d.daj("jezyk").and_then(|j| j["jez"].as_str().map(String::from));
    ustaw(&zapisany.unwrap_or_else(|| if d.daj("start").is_some_and(|s| s["witany"] == true) { "pl".into() } else { systemu().into() }));
}

#[cfg(windows)]
fn systemu() -> &'static str {
    match unsafe { windows::Win32::Globalization::GetUserDefaultUILanguage() } & 0x3ff {
        0x15 => "pl",
        0x07 => "de",
        0x0a => "es",
        0x0c => "fr",
        0x11 => "ja",
        0x04 => "zh",
        0x05 => "cs",
        _ => "en",
    }
}
#[cfg(not(windows))]
fn systemu() -> &'static str {
    "pl"
}

#[tauri::command]
pub fn jezyk() -> &'static str {
    kod()
}

/// Zmienia język od razu we wszystkich oknach, w zasobniku i w menu pod prawym przyciskiem.
#[tauri::command]
pub fn zmien_jezyk(app: AppHandle, jez: String) {
    ustaw(&jez);
    if let Some(d) = app.try_state::<Dane>() {
        d.ustaw("jezyk", json!({"jez": kod()}));
        prawy::ustaw(d.daj("ust").is_none_or(|u| u["pmw"] != Value::Bool(false)));
    }
    if let (Some(z), Ok(m)) = (app.tray_by_id("glowny"), system::menu_zasobnika(&app)) {
        let _ = z.set_menu(Some(m));
    }
    let _ = app.emit("jezyk", kod());
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn zdania_ze_zmiennymi() {
        let l: HashMap<String, String> = [("Nie udało się: {0}", "Failed: {0}"), ("Zostało {0}", "{0} left"), ("{0} z {1} MB", "{1} MB, {0}"), ("Zakończ", "Quit")].map(|(a, b)| (a.into(), b.into())).into();
        assert_eq!(przeloz(&l, "Zakończ"), "Quit");
        assert_eq!(przeloz(&l, "Zostało 3 GB"), "3 GB left");
        assert_eq!(przeloz(&l, "Nie udało się: Zostało"), "Failed: Zostało");
        assert_eq!(przeloz(&l, "3 z 20 MB"), "20 MB, 3");
        assert_eq!(przeloz(&l, "film.mp4"), "film.mp4");
        assert_eq!(przeloz(&l, "Zostało "), "Zostało ");
    }

    #[test]
    fn kazdy_jezyk_ma_swoj_slownik() {
        let s: HashMap<String, HashMap<String, String>> = serde_json::from_str(SLOWNIKI).unwrap();
        for j in JEZYKI.into_iter().filter(|j| *j != "pl") {
            assert!(s[j].contains_key("Zakończ"), "{j}");
        }
    }
}
