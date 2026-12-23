//! Ostrzeżenia o komputerze: kończące się miejsce na dysku i procesor, który długo pracuje na maksimum.
//! Korzystają z pomiarów robionych i tak do wykresów, więc działają też przy zamkniętym oknie.
use crate::{budzik::teraz, dane::Dane, okno, system, zadania, zasoby};
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

/// Od takiego obciążenia mówimy o maksimum. Pełne 100% zdarza się rzadko nawet przy najcięższej pracy.
const MAKSIMUM: f64 = 90.0;
const DLUGO: f64 = 300.0;
/// Krótszy spadek nie przerywa odliczania.
const CHWILA: f64 = 20.0;
/// Po tylu spokojnych sekundach następne przeciążenie to nowa sprawa.
const ODPOCZYNEK: f64 = 120.0;
const GODZINA: u64 = 3_600_000;
const TYDZIEN: u64 = 7 * 24 * GODZINA;
const DYSKI_CO: Duration = Duration::from_secs(1800);
/// Po starcie okno musi najpierw zacząć słuchać.
const PIERWSZE_PO: Duration = Duration::from_secs(60);

#[derive(Default)]
struct Procesor {
    goraco: f64,
    spokoj: f64,
    zgloszone: bool,
}

impl Procesor {
    /// Zwraca `true` raz na każde długie przeciążenie.
    fn krok(&mut self, cpu: f64, dt: f64) -> bool {
        // Bardzo długi odstęp to komputer wybudzony z uśpienia, a nie praca.
        if dt > 60.0 {
            *self = Self::default();
            return false;
        }
        if cpu >= MAKSIMUM {
            self.goraco += dt;
            self.spokoj = 0.0;
        } else {
            self.spokoj += dt;
            if self.spokoj > CHWILA {
                self.goraco = 0.0;
            }
            if self.spokoj >= ODPOCZYNEK {
                self.zgloszone = false;
            }
        }
        let teraz = self.goraco >= DLUGO && !self.zgloszone;
        self.zgloszone |= teraz;
        teraz
    }
}

/// Mało miejsca to mniej niż dziesiąta część dysku, ale na dużych dyskach najwyżej 50 GB.
fn prog(razem: u64) -> u64 {
    (razem / 10).min(50 << 30)
}

/// Które dyski zgłosić. `byly` pamięta, kiedy o którym była mowa: przypominamy raz w tygodniu, a po zwolnieniu miejsca liczymy od nowa.
fn pelne(l: &[(String, u64, u64)], byly: &mut serde_json::Map<String, Value>, teraz: u64) -> Vec<(String, u64)> {
    let mut w = vec![];
    for (d, wolne, razem) in l {
        if *wolne >= prog(*razem) {
            if *wolne > prog(*razem) / 10 * 13 {
                byly.remove(d);
            }
        } else if byly.get(d).and_then(Value::as_u64).is_none_or(|t| t + TYDZIEN < teraz) {
            byly.insert(d.clone(), json!(teraz));
            w.push((d.clone(), *wolne));
        }
    }
    w
}

struct Stan {
    procesor: Procesor,
    /// Kiedy następnym razem spojrzeć na dyski.
    dyski: Option<Instant>,
}

static STAN: Mutex<Stan> = Mutex::new(Stan { procesor: Procesor { goraco: 0.0, spokoj: 0.0, zgloszone: false }, dyski: None });
/// Ostrzeżenia, które pojawiły się, gdy interfejs spał.
static ZALEGLE: Mutex<Vec<Value>> = Mutex::new(vec![]);

pub fn zalegle() -> Vec<Value> {
    std::mem::take(&mut ZALEGLE.lock().unwrap())
}

/// Wołane po każdym pomiarze.
pub fn sprawdz(app: &AppHandle, cpu: f64, dt: f64) {
    let mut s = STAN.lock().unwrap();
    // Konwersję włączył ktoś świadomie, więc nie ma o czym ostrzegać.
    let cpu = if zadania::kolejka().aktywne() > 0 { 0.0 } else { cpu };
    let (goraco, t) = (s.procesor.krok(cpu, dt), Instant::now());
    let dyski = *s.dyski.get_or_insert(t + PIERWSZE_PO) <= t;
    if dyski {
        s.dyski = Some(t + DYSKI_CO);
    }
    drop(s);
    if (!goraco && !dyski) || !system::OPCJE.ostrzegaj.load(Ordering::Relaxed) {
        return;
    }
    // Szukanie winnego trwa pół sekundy, a następny pomiar nie może na to czekać.
    let app = app.clone();
    std::thread::spawn(move || {
        let Some(d) = app.try_state::<Dane>() else { return };
        // Przed pierwszym powitaniem nikt nas jeszcze nie zna.
        if d.daj("start").is_none_or(|s| s["witany"] != true) {
            return;
        }
        // Wersje do 0.5 zapisywały zgłoszone dyski razem z powiadomieniami.
        let byly = d.daj("ostrzezenia").or_else(|| d.daj("powiadomienia").map(|p| p["dskP"].clone()));
        let mut byly = byly.and_then(|b| b.as_object().cloned()).unwrap_or_default();
        let t = teraz();
        if dyski {
            for (n, wolne) in pelne(&zasoby::menedzer::miejsce(), &mut byly, t) {
                zglos(&app, "dsk", &format!("Kończy się miejsce na dysku {n}"), &format!("Zostało {}", ile(wolne)));
            }
        }
        if goraco && byly.get("cpu").and_then(Value::as_u64).is_none_or(|x| x + GODZINA < t) {
            byly.insert("cpu".into(), json!(t));
            let naj = zasoby::procesy("naj");
            let kto = naj["cpu"][0].as_str().map(|n| format!("{n} zajmuje {:.0}%", naj["cpu"][1].as_f64().unwrap_or(0.0)));
            zglos(&app, "cpu", "Procesor od 5 min na maksimum", &kto.unwrap_or_default());
        }
        d.ustaw("ostrzezenia", Value::Object(byly));
    });
}

fn ile(b: u64) -> String {
    let g = b as f64 / 1_073_741_824.0;
    if g < 10.0 { format!("{g:.1} GB").replace('.', ",") } else { format!("{g:.0} GB") }
}

pub fn zglos(app: &AppHandle, rodzaj: &str, tytul: &str, tresc: &str) {
    if !okno::okno(app).is_some_and(|w| w.is_focused().unwrap_or(false)) {
        system::powiadom(app, tytul, tresc);
    }
    let v = json!({"k": rodzaj, "n": tytul, "s": tresc, "t": teraz()});
    if okno::slucha() {
        let _ = app.emit("ostrzezenie", v);
    } else {
        ZALEGLE.lock().unwrap().push(v);
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn procesor_zglasza_dlugie_przeciazenie_raz() {
        let mut p = Procesor::default();
        let mut ile = |cpu: f64, sek: usize| (0..sek).filter(|_| p.krok(cpu, 1.0)).count();
        assert_eq!(ile(99.0, 299), 0);
        assert_eq!(ile(40.0, 10), 0);
        // Dziesięć sekund oddechu nie zeruje licznika, a zgłoszenie jest tylko jedno.
        assert_eq!(ile(95.0, 900), 1);
        assert_eq!(ile(30.0, 60) + ile(99.0, 400), 0);
        assert_eq!(ile(30.0, 121) + ile(99.0, 400), 1);
    }

    #[test]
    fn w_tle_i_po_uspieniu() {
        let mut p = Procesor::default();
        assert_eq!((0..30).filter(|_| p.krok(100.0, 15.0)).count(), 1);
        let mut p = Procesor::default();
        assert!(!p.krok(100.0, 40_000.0) && !p.krok(100.0, 15.0));
    }

    #[test]
    fn dysk_zglaszany_raz_w_tygodniu() {
        const G: u64 = 1 << 30;
        let mut b = serde_json::Map::new();
        let d = |wolne: u64, razem: u64| vec![("C:".to_string(), wolne * G, razem * G)];
        assert!(pelne(&d(20, 128), &mut b, 1).is_empty());
        assert!(pelne(&d(60, 2000), &mut b, 1).is_empty());
        assert_eq!(pelne(&d(12, 128), &mut b, 1).len(), 1);
        assert!(pelne(&d(5, 128), &mut b, TYDZIEN).is_empty());
        assert_eq!(pelne(&d(5, 128), &mut b, TYDZIEN + 2).len(), 1);
        // Odrobina wolnego miejsca nie wystarczy, żeby zaraz ostrzec ponownie, ale duże porządki tak.
        assert!(pelne(&d(14, 128), &mut b, TYDZIEN + 3).is_empty() && pelne(&d(12, 128), &mut b, TYDZIEN + 4).is_empty());
        assert!(pelne(&d(40, 128), &mut b, TYDZIEN + 5).is_empty());
        assert_eq!(pelne(&d(12, 128), &mut b, TYDZIEN + 6).len(), 1);
        assert_eq!((ile(3 * G + G / 2), ile(12 * G)), ("3,5 GB".into(), "12 GB".into()));
    }
}
