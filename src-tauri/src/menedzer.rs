//! Lista programów Menedżera zadań: ile czego zużywają, ikony, szczegóły i kończenie pracy.
use super::*;
use base64::Engine;
use std::collections::hash_map::Entry;

/// Okno programu widoczne na pulpicie.
#[derive(Clone, Debug)]
pub struct Okno {
    pub tytul: String,
    pub wisi: bool,
}

/// Jak skończyła się próba zakończenia procesu.
#[derive(PartialEq, Debug)]
pub enum Koniec {
    Tak,
    /// Procesu już nie było albo jego numer dostał ktoś inny.
    #[cfg_attr(not(windows), allow(dead_code))]
    Zniknal,
    Odmowa,
}

/// Główny proces każdego programu z ostatniej listy. Z niego bierzemy ikonę i ścieżkę.
static GLOWNE: Mutex<Option<HashMap<String, u32>>> = Mutex::new(None);

fn glowny(klucz: &str) -> Option<u32> {
    GLOWNE.lock().unwrap().as_ref()?.get(klucz).copied()
}

/// Tych programów nie wolno zakończyć: bez części systemu komputer się wyłączy, a siebie zamykamy inaczej.
fn chroniony(klucz: &str) -> bool {
    klucz == "system" || klucz == MY
}

fn zaokr(v: f64) -> f64 {
    (v * 10.0).round() / 10.0
}

/// Wszystkie programy, a dla rozwiniętego także jego procesy.
pub fn lista(rozwiniety: Option<&str>) -> Value {
    let m = Migawka::nowa(true);
    let (gpu, okna) = (liczniki::gpu_programow(), liczniki::okna());
    let karta = |p: &Program| gpu.get(&p.pid).copied().unwrap_or(0.0);
    let grupy = grupuj(&m.l, std::process::id());
    *GLOWNE.lock().unwrap() = Some(grupy.iter().map(|(k, g)| (k.clone(), g.0)).collect());
    let mut procesy = vec![];
    let l: Vec<Value> = grupy
        .iter()
        .map(|(k, (glowny, l))| {
            let suma = |f: &dyn Fn(&Program) -> f64| zaokr(l.iter().map(|p| f(p)).sum());
            let okno: Vec<&Okno> = l.iter().filter_map(|p| okna.get(&p.pid)).collect();
            if rozwiniety == Some(k) {
                let mut w: Vec<&&Program> = l.iter().collect();
                w.sort_by(|a, b| b.ram.cmp(&a.ram));
                // Start jest tekstem, bo taka liczba nie mieści się dokładnie w JavaScripcie.
                procesy = w.iter().take(60).map(|p| json!({"pid": p.pid, "s": p.start.to_string(), "n": okna.get(&p.pid).map_or(&p.nazwa, |o| &o.tytul), "c": zaokr(m.cpu(p)), "r": zaokr(p.ram as f64 / 1e6)})).collect();
            }
            // Zero to program z oknem, jeden działa w tle, dwa to Windows.
            let typ = if k == "system" { 2 } else { okno.is_empty() as u8 };
            json!({
                "k": k, "n": ladna_nazwa(k, *glowny), "t": typ, "i": l.len(), "x": chroniony(k), "w": okno.iter().any(|o| o.wisi),
                "c": suma(&|p| m.cpu(p)), "r": suma(&|p| p.ram as f64 / 1e6), "d": suma(&|p| m.dysk(p)), "g": suma(&karta).min(100.0),
                "od": liczniki::poczatek(l.iter().map(|p| p.start).filter(|s| *s > 0).min().unwrap_or(0)),
                "nt": l.iter().map(|p| p.nitki).sum::<u32>(),
            })
        })
        .collect();
    json!({"l": l, "p": procesy})
}

/// Ikony programów jako gotowe adresy obrazków. Każdą wyciągamy z pliku tylko raz.
pub fn ikony(klucze: &[String]) -> Value {
    static I: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    let mut i = I.get_or_init(Default::default).lock().unwrap();
    klucze
        .iter()
        .filter(|k| k.as_str() != "system")
        .map(|k| {
            let w = match i.entry(k.clone()) {
                Entry::Occupied(w) => w.get().clone(),
                Entry::Vacant(w) => w.insert(glowny(k).and_then(liczniki::sciezka).and_then(|s| liczniki::ikona(&s)).and_then(|o| obrazek(&o))).clone(),
            };
            (k.clone(), json!(w))
        })
        .collect::<serde_json::Map<_, _>>()
        .into()
}

pub fn obrazek(o: &image::RgbaImage) -> Option<String> {
    let mut b = std::io::Cursor::new(vec![]);
    o.write_to(&mut b, image::ImageFormat::Png).ok()?;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(b.into_inner())))
}

/// Dyski zamontowane na stałe: litera, wolne i całe miejsce w bajtach.
pub fn miejsce() -> Vec<(String, u64, u64)> {
    liczniki::miejsce()
}

/// Skąd jest program i kto go zrobił.
pub fn szczegoly(klucz: &str) -> Value {
    let s = if klucz == "system" { None } else { glowny(klucz).and_then(liczniki::sciezka) };
    json!({"k": klucz, "s": s, "f": s.as_deref().and_then(liczniki::producent)})
}

/// Kończy cały program albo jeden jego proces, podany numerem i chwilą startu.
pub fn zakoncz(klucz: &str, proces: Option<(u32, i64)>) -> Result<(), String> {
    if chroniony(klucz) {
        return Err("Tego programu nie można zakończyć".into());
    }
    let l = liczniki::programy();
    let grupy = grupuj(&l, std::process::id());
    // Program mógł się zamknąć sam, gdy ktoś czytał pytanie.
    let Some((_, g)) = grupy.get(klucz) else { return Ok(()) };
    let cele: Vec<&&Program> = g.iter().filter(|p| proces.is_none_or(|x| x == (p.pid, p.start))).collect();
    let w: Vec<Koniec> = cele.iter().map(|p| liczniki::zakoncz(p.pid, p.start)).collect();
    let (nie, tak) = (w.iter().filter(|k| **k == Koniec::Odmowa).count(), w.iter().filter(|k| **k == Koniec::Tak).count());
    if klucz == "explorer.exe" && tak > 0 {
        liczniki::powloka();
    }
    match (nie, tak) {
        (0, _) => Ok(()),
        (_, 0) => Err("Windows nie pozwolił zakończyć tego programu. Jest chroniony albo działa jako administrator.".into()),
        _ => Err("Część procesów tego programu działa dalej, bo Windows nie pozwolił ich zakończyć".into()),
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    fn dlugi() -> std::process::Child {
        // Program, który nic nie robi, dopóki ktoś go nie zakończy.
        let mut c = if cfg!(windows) { let mut c = std::process::Command::new("ping"); c.args(["-n", "60", "127.0.0.1"]); c } else { let mut c = std::process::Command::new("sleep"); c.arg("60"); c };
        c.stdout(std::process::Stdio::null()).spawn().unwrap()
    }

    #[test]
    fn lista_ma_nas_i_nie_pozwala_nas_zakonczyc() {
        let w = lista(Some(MY));
        let my = w["l"].as_array().unwrap().iter().find(|x| x["k"] == MY).expect("własny program na liście");
        assert_eq!((my["x"].as_bool(), my["n"].as_str()), (Some(true), Some("Heciek Tools")));
        assert!(my["r"].as_f64().unwrap() > 0.0 && my["i"].as_u64().unwrap() >= 1);
        assert!(w["p"].as_array().unwrap().iter().any(|p| p["pid"] == std::process::id()));
        assert!(zakoncz(MY, None).is_err() && zakoncz("system", None).is_err());
        assert_eq!(zakoncz("nie-ma-takiego.exe", None), Ok(()));
    }

    #[test]
    fn konczy_tylko_wskazany_proces() {
        let mut c = dlugi();
        std::thread::sleep(Duration::from_millis(300));
        let start = liczniki::programy().iter().find(|p| p.pid == c.id()).expect("nowy proces na liście").start;
        // Ten sam numer, ale inna chwila startu, to już inny program.
        #[cfg(windows)]
        assert_eq!(liczniki::zakoncz(c.id(), start + 1), Koniec::Zniknal);
        assert!(c.try_wait().unwrap().is_none());
        assert_eq!(liczniki::zakoncz(c.id(), start), Koniec::Tak);
        assert!(!c.wait().unwrap().success());
    }

    #[test]
    fn obrazek_to_png() {
        assert!(obrazek(&image::RgbaImage::new(4, 4)).unwrap().starts_with("data:image/png;base64,iVBOR"));
    }
}
