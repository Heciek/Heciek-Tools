//! Alarmy, minutnik i przypomnienia. Program pilnuje ich także wtedy, gdy okno śpi albo w ogóle go nie ma.
use crate::{dane::Dane, okno, system};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Dzwonek {
    /// Kiedy, w milisekundach od 1970 roku.
    pub t: u64,
    pub tytul: String,
    pub tresc: String,
    /// Alarm i minutnik otwierają okno i dzwonią. Przypomnienie to samo powiadomienie.
    pub glosny: bool,
    /// Minutnik i drzemka znikają po zamknięciu programu, alarmy i wydarzenia zostają.
    pub trwaly: bool,
}

/// Tyle może się spóźnić dzwonek, żeby jeszcze miał sens.
const SPOZNIONY: u64 = 15 * 60_000;
/// Po dobie nie ma już o czym przypominać.
const DAWNY: u64 = 24 * 3_600_000;

static LISTA: Mutex<Vec<Dzwonek>> = Mutex::new(Vec::new());
/// Dzwonki, które minęły, gdy interfejs spał: kiedy i czy było już powiadomienie.
static ZALEGLE: Mutex<Vec<(u64, bool)>> = Mutex::new(Vec::new());

/// Milisekundy od 1970 roku, tak samo jak Date.now() w interfejsie.
pub fn teraz() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// Minutnik wspólny dla głównego okna i mini widgetu.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Minutnik {
    /// Kiedy zadzwoni. `None`, gdy stoi.
    pub koniec: Option<u64>,
    /// Ustawiony czas w sekundach.
    pub dlugosc: u64,
    /// Ile sekund zostało, gdy minutnik stoi.
    pub zostalo: u64,
}

/// Minutnik i to, czy już zadzwonił. Koniec zostaje, dopóki główne okno go nie obsłuży.
static MINUTNIK: Mutex<(Option<Minutnik>, bool)> = Mutex::new((None, false));

/// `None`: od uruchomienia programu nikt go jeszcze nie ruszył.
pub fn minutnik() -> Option<Minutnik> {
    MINUTNIK.lock().unwrap().0.clone()
}

pub fn ustaw_minutnik(app: &AppHandle, m: Minutnik) {
    {
        let mut x = MINUTNIK.lock().unwrap();
        if x.0.as_ref() == Some(&m) {
            return;
        }
        *x = (Some(m.clone()), false);
    }
    let _ = app.emit("minutnik", m);
    okno::obudz();
}

/// Zwraca dzwonek, na który przyszła pora, i chwilę następnego.
fn krok_minutnika(x: &mut (Option<Minutnik>, bool), t: u64) -> (Option<Dzwonek>, Option<u64>) {
    let Some(m) = &x.0 else { return (None, None) };
    match m.koniec {
        Some(k) if !x.1 && k <= t => {
            x.1 = true;
            (Some(Dzwonek { t: k, tytul: "Czas minął".into(), tresc: format!("Minutnik {} min", (m.dlugosc + 30) / 60), glosny: true, trwaly: false }), None)
        }
        Some(k) if !x.1 => (None, Some(k)),
        _ => (None, None),
    }
}

pub fn wczytaj(d: &Dane) {
    *LISTA.lock().unwrap() = d.daj("budzik").and_then(|v| serde_json::from_value(v).ok()).unwrap_or_default();
}

pub fn ustaw(d: &Dane, mut l: Vec<Dzwonek>) {
    l.sort_by_key(|x| x.t);
    d.ustaw("budzik", json!(l.iter().filter(|x| x.trwaly).collect::<Vec<_>>()));
    *LISTA.lock().unwrap() = l;
    okno::obudz();
}

pub fn zalegle() -> Vec<(u64, bool)> {
    std::mem::take(&mut ZALEGLE.lock().unwrap())
}

/// Co zrobić z dzwonkami, na które przyszła pora, gdy interfejs śpi.
/// Zwraca powiadomienia do pokazania, listę zaległych i to, czy otworzyć okno.
fn rozdziel(l: Vec<Dzwonek>, teraz: u64) -> (Vec<Dzwonek>, Vec<(u64, bool)>, bool) {
    let na_czas = |x: &Dzwonek| teraz.saturating_sub(x.t) < SPOZNIONY;
    let otworz = l.iter().any(|x| x.glosny && na_czas(x));
    let zal = l.iter().filter(|x| teraz.saturating_sub(x.t) < DAWNY).map(|x| (x.t, !otworz && !x.glosny && na_czas(x))).collect();
    let pow = l.into_iter().filter(|x| !otworz && !x.glosny && na_czas(x)).collect();
    (pow, zal, otworz)
}

/// Sprawdza, czy coś ma się odezwać. Zwraca czas do następnego sprawdzenia.
pub fn krok(app: &AppHandle) -> Duration {
    let t = teraz();
    let (min, min_nast) = krok_minutnika(&mut MINUTNIK.lock().unwrap(), t);
    let (nalezne, nast) = {
        let mut l = LISTA.lock().unwrap();
        let i = l.partition_point(|x| x.t <= t);
        let n: Vec<Dzwonek> = l.drain(..i).chain(min).collect();
        (n, l.first().map(|x| x.t).into_iter().chain(min_nast).min())
    };
    if !nalezne.is_empty() {
        if okno::slucha() {
            let _ = app.emit("budzik", ());
        } else {
            let (pow, zal, otworz) = rozdziel(nalezne, t);
            ZALEGLE.lock().unwrap().extend(zal);
            for x in pow {
                system::powiadom(app, &x.tytul, &x.tresc);
            }
            if otworz {
                okno::pokaz(app);
            }
        }
    }
    // Uśpiony komputer wstrzymuje nasze odliczanie, więc co 20 sekund porównujemy się z zegarem.
    nast.map_or(Duration::from_secs(3600), |x| Duration::from_millis(x.saturating_sub(t).clamp(1, 20_000)))
}

#[cfg(test)]
mod testy {
    use super::*;

    fn d(t: u64, glosny: bool) -> Dzwonek {
        Dzwonek { t, tytul: "a".into(), tresc: "b".into(), glosny, trwaly: true }
    }

    #[test]
    fn minutnik_dzwoni_raz() {
        let m = |koniec| Some(Minutnik { koniec, dlugosc: 600, zostalo: 600 });
        let mut x = (m(Some(5000)), false);
        assert_eq!(krok_minutnika(&mut x, 1000), (None, Some(5000)));
        assert_eq!(krok_minutnika(&mut x, 5001).0.unwrap().tresc, "Minutnik 10 min");
        assert_eq!(krok_minutnika(&mut x, 5002), (None, None));
        assert_eq!(krok_minutnika(&mut (m(None), false), 9000), (None, None));
    }

    #[test]
    fn przypomnienie_nie_otwiera_okna_a_alarm_tak() {
        let t = 100 * 3_600_000;
        let (pow, zal, otworz) = rozdziel(vec![d(t - 1000, false)], t);
        assert_eq!((pow.len(), zal, otworz), (1, vec![(t - 1000, true)], false));
        // Alarm otwiera okno, a interfejs sam pokaże wszystko, co minęło.
        let (pow, zal, otworz) = rozdziel(vec![d(t - 1000, false), d(t, true)], t);
        assert_eq!((pow.len(), zal, otworz), (0, vec![(t - 1000, false), (t, false)], true));
        // Komputer był wyłączony: spóźniony alarm nie dzwoni, tylko trafia na listę przegapionych.
        let (pow, zal, otworz) = rozdziel(vec![d(t - DAWNY - 1, true), d(t - SPOZNIONY, true), d(t - SPOZNIONY, false)], t);
        assert_eq!((pow.len(), zal, otworz), (0, vec![(t - SPOZNIONY, false), (t - SPOZNIONY, false)], false));
    }
}
