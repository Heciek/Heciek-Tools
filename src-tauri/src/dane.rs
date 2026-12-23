//! Zapis ustawień i danych użytkownika w jednym pliku JSON.
use serde_json::{Map, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub struct Dane {
    plik: PathBuf,
    mapa: Mutex<Map<String, Value>>,
    /// Od kiedy czeka najstarsza niezapisana zmiana.
    zmiana: Mutex<Option<Instant>>,
    /// Czy plik na dysku da się odczytać. Uszkodzony nie może zastąpić dobrej kopii.
    dobry: AtomicBool,
}

impl Dane {
    pub fn otworz(plik: PathBuf) -> Self {
        let mapa = wczytaj(&plik);
        let dobry = AtomicBool::new(mapa.is_some());
        let mapa = mapa.or_else(|| wczytaj(&plik.with_extension("json.bak"))).unwrap_or_default();
        Self { plik, mapa: Mutex::new(mapa), zmiana: Mutex::new(None), dobry }
    }

    fn zmienione(&self) {
        self.zmiana.lock().unwrap().get_or_insert_with(Instant::now);
        crate::okno::obudz();
    }

    /// Jak długo czeka na zapis najstarsza zmiana.
    pub fn czeka(&self) -> Option<Duration> {
        self.zmiana.lock().unwrap().map(|t| t.elapsed())
    }

    pub fn wszystko(&self) -> Map<String, Value> {
        self.mapa.lock().unwrap().clone()
    }

    pub fn daj(&self, klucz: &str) -> Option<Value> {
        self.mapa.lock().unwrap().get(klucz).cloned()
    }

    pub fn ustaw(&self, klucz: &str, wartosc: Value) {
        let mut m = self.mapa.lock().unwrap();
        if m.get(klucz) != Some(&wartosc) {
            m.insert(klucz.to_string(), wartosc);
            drop(m);
            self.zmienione();
        }
    }

    pub fn wyczysc(&self) {
        self.mapa.lock().unwrap().clear();
        self.zmienione();
    }

    /// Zapisuje najpierw obok, potem podmienia plik, żeby nagłe wyłączenie nie uszkodziło danych.
    pub fn zapisz_jesli_trzeba(&self) {
        if self.zmiana.lock().unwrap().take().is_none() {
            return;
        }
        let tresc = serde_json::to_vec(&*self.mapa.lock().unwrap()).unwrap_or_default();
        let tmp = self.plik.with_extension("json.tmp");
        let ok = std::fs::write(&tmp, &tresc).is_ok() && {
            if self.dobry.load(Relaxed) {
                let _ = std::fs::copy(&self.plik, self.plik.with_extension("json.bak"));
            }
            std::fs::rename(&tmp, &self.plik).is_ok()
        };
        if ok {
            self.dobry.store(true, Relaxed);
        } else {
            self.zmienione();
        }
    }
}

fn wczytaj(p: &Path) -> Option<Map<String, Value>> {
    match serde_json::from_slice(&std::fs::read(p).ok()?).ok()? {
        Value::Object(m) => Some(m),
        _ => None,
    }
}

#[cfg(test)]
mod testy {
    use super::*;
    use serde_json::json;

    #[test]
    fn zapis_i_odczyt() {
        let d = std::env::temp_dir().join(format!("heciek-dane-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let p = d.join("dane.json");
        // Numer procesu bywa używany ponownie, więc w katalogu mogą leżeć pliki z poprzedniej próby.
        for f in ["json", "json.bak"] {
            let _ = std::fs::remove_file(p.with_extension(f));
        }
        let a = Dane::otworz(p.clone());
        a.ustaw("ust", json!({"thm": 3}));
        a.zapisz_jesli_trzeba();
        a.ustaw("ust", json!({"thm": 4}));
        a.zapisz_jesli_trzeba();
        assert_eq!(Dane::otworz(p.clone()).daj("ust"), Some(json!({"thm": 4})));
        // uszkodzony plik: wraca poprzednia kopia
        std::fs::write(&p, b"{popsute").unwrap();
        let a = Dane::otworz(p.clone());
        assert_eq!(a.daj("ust"), Some(json!({"thm": 3})));
        // zapis po odzyskaniu danych nie niszczy tej kopii
        a.ustaw("ust", json!({"thm": 5}));
        a.zapisz_jesli_trzeba();
        std::fs::write(&p, b"{popsute").unwrap();
        assert_eq!(Dane::otworz(p).daj("ust"), Some(json!({"thm": 3})));
    }
}
