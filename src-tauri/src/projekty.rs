//! Projekty montażu: jeden plik JSON z listą klipów i ustawieniami eksportu. Same nagrania zostają tam, gdzie były.
use serde_json::Value;
use std::path::{Path, PathBuf};

pub const ROZ: &str = "heciek";

fn klipy(j: &mut Value) -> impl Iterator<Item = &mut Value> {
    j.as_object_mut().into_iter().flatten().filter(|(k, _)| *k == "cl" || *k == "sc").filter_map(|(_, l)| l.as_array_mut()).flatten()
}

/// Zapisuje najpierw obok, a potem podmienia plik, żeby nagłe wyłączenie nie zostawiło połowy projektu.
pub fn zapisz(p: &Path, mut j: Value) -> Result<(), String> {
    if p.extension().is_none_or(|e| !e.eq_ignore_ascii_case(ROZ)) {
        return Err("Nieprawidłowe dane".into());
    }
    let kat = p.parent().unwrap_or(Path::new("."));
    // Nagranie leżące przy projekcie odnajdzie się także po przeniesieniu całego folderu na inny dysk.
    for k in klipy(&mut j) {
        let obok = k["p"].as_str().and_then(|s| Path::new(s).strip_prefix(kat).ok()).map(|w| w.to_string_lossy().replace('\\', "/"));
        if let (Some(w), Some(o)) = (obok, k.as_object_mut()) {
            o.insert("obok".into(), w.into());
        }
    }
    let tmp = p.with_extension("heciek.tmp");
    let w = std::fs::write(&tmp, serde_json::to_vec(&j).unwrap_or_default()).and_then(|_| std::fs::rename(&tmp, p));
    w.map_err(|_| {
        let _ = std::fs::remove_file(&tmp);
        "Nie można zapisać pliku w tym miejscu".to_string()
    })
}

pub fn otworz(p: &Path) -> Result<Value, String> {
    let zly = || "To nie jest projekt z Heciek Tools".to_string();
    let m = std::fs::metadata(p).map_err(|_| "Tego pliku już tu nie ma".to_string())?;
    if m.len() > 50_000_000 {
        return Err(zly());
    }
    let mut j: Value = serde_json::from_slice(&std::fs::read(p).map_err(|_| "Nie udało się odczytać pliku".to_string())?).map_err(|_| zly())?;
    if j["rodzaj"] != "projekt" || !j["cl"].is_array() || !j["sc"].is_array() {
        return Err(zly());
    }
    if j["wersja"].as_u64() != Some(1) {
        return Err("Ten projekt zapisała nowsza wersja programu".into());
    }
    let kat = p.parent().unwrap_or(Path::new("."));
    for k in klipy(&mut j) {
        let Some(o) = k.as_object_mut() else { return Err(zly()) };
        let obok = o.remove("obok");
        let Some(stary) = o.get("p").and_then(|s| s.as_str()).map(PathBuf::from) else { return Err(zly()) };
        if stary.is_file() {
            continue;
        }
        // Nazwę bierzemy sami, bo ścieżka z Windows ma inne ukośniki niż ta zapisana względnie.
        let nazwa = stary.to_string_lossy().rsplit(['\\', '/']).next().unwrap_or_default().to_string();
        let kandydaci = [obok.as_ref().and_then(|w| w.as_str()).map(|w| w.split('/').fold(kat.to_path_buf(), |k, c| k.join(c))), Some(kat.join(nazwa))];
        if let Some(q) = kandydaci.into_iter().flatten().find(|q| q.is_file()) {
            o.insert("p".into(), q.to_string_lossy().into());
        }
    }
    Ok(j)
}

#[cfg(test)]
mod testy {
    use super::*;
    use serde_json::json;

    #[test]
    fn projekt_wedruje_razem_z_nagraniami() {
        let k = std::env::temp_dir().join(format!("heciek-projekt-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&k);
        let (a, b) = (k.join("a"), k.join("b"));
        std::fs::create_dir_all(a.join("filmy")).unwrap();
        std::fs::write(a.join("filmy/x.mp4"), "x").unwrap();
        std::fs::write(k.join("daleko.mp3"), "x").unwrap();
        let p = a.join("Mój film.heciek");
        let j = json!({"rodzaj": "projekt", "wersja": 1, "cl": [{"p": a.join("filmy/x.mp4"), "a": 1}], "sc": [{"p": k.join("daleko.mp3")}, {"p": "D:\\nie\\ma.wav"}]});
        zapisz(&p, j.clone()).unwrap();
        assert_eq!(otworz(&p).unwrap(), j);
        assert_eq!(std::fs::read_dir(&a).unwrap().count(), 2, "został plik tymczasowy");

        std::fs::rename(&a, &b).unwrap();
        std::fs::write(b.join("ma.wav"), "x").unwrap();
        let o = otworz(&b.join("Mój film.heciek")).unwrap();
        assert_eq!(o["cl"][0]["p"], json!(b.join("filmy/x.mp4")));
        assert_eq!(o["sc"][0]["p"], json!(k.join("daleko.mp3")));
        assert_eq!(o["sc"][1]["p"], json!(b.join("ma.wav")), "plik o tej samej nazwie leży przy projekcie");

        assert!(zapisz(&b.join("x.txt"), j).is_err());
        std::fs::write(b.join("zly.heciek"), "{}").unwrap();
        assert!(otworz(&b.join("zly.heciek")).is_err());
        std::fs::write(b.join("nowy.heciek"), r#"{"rodzaj":"projekt","wersja":2,"cl":[],"sc":[]}"#).unwrap();
        assert!(otworz(&b.join("nowy.heciek")).unwrap_err().contains("nowsza"));
        let _ = std::fs::remove_dir_all(&k);
    }
}
