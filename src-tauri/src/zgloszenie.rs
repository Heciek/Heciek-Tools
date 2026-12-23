//! Zgłoszenie błędu: jeden plik HTML, który każdy może otworzyć i sprawdzić, zanim go komuś wyśle. Program sam niczego nie wysyła.
use crate::{dane::Dane, dziennik, jezyk, okno, pobieranie, skladniki, system, zadania, zasoby};
use base64::Engine;
use serde_json::Value;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const NIE: &str = "Nie udało się zapisać zgłoszenia";

/// Zrzut samego okna aplikacji w PNG. Robi go WebView2, więc nie widać na nim innych programów.
pub fn zrzut(app: &AppHandle) -> Result<Vec<u8>, String> {
    okno::zdjecie(app)
}

/// Dane do zgłoszenia jako zwykły tekst. `z_okna` to pary [nazwa, wartość], które zna tylko interfejs, i lista ostatnich kroków.
pub fn dane(app: &AppHandle, z_okna: &Value) -> String {
    let (d, s, skl) = (app.try_state::<Dane>(), zasoby::sprzet(), skladniki::stan());
    let t = |v: &Value| v.as_str().unwrap_or("").trim().to_string();
    let mut komputer = vec![("System", t(&s["system"])), ("Procesor", format!("{}, {}/{}", t(&s["cpu"]), s["rdzenie"], s["watki"])), ("Karta graficzna", karta(&s["gpu"])), ("Pamięć", format!("{:.0} GB", s["ram_gb"].as_f64().unwrap_or(0.0)))];
    let ekrany: Vec<String> = app.available_monitors().unwrap_or_default().iter().map(|m| format!("{}×{}, {:.0}%", m.size().width, m.size().height, m.scale_factor() * 100.0)).collect();
    komputer.push(("Monitory", ekrany.join("; ")));
    // Tak samo liczą interfejs i Eksplorator Windows.
    let dyski: Vec<String> = zasoby::dyski().as_array().into_iter().flatten().map(|x| format!("{} {:.0} GB", t(&x["m"]), x["wolne"].as_f64().unwrap_or(0.0) / 1_073_741_824.0)).collect();
    komputer.push(("Wolne miejsce", dyski.join("; ")));

    let mut program: Vec<(&str, String)> = vec![("Wersja", env!("CARGO_PKG_VERSION").into()), ("Język", jezyk::kod().into())];
    let wersje: Vec<String> = [("yt-dlp", "ytdlp"), ("FFmpeg", "ffmpeg"), ("Deno", "deno")].iter().filter_map(|(n, k)| Some(format!("{n} {}", skl[k].as_str()?.trim()))).collect();
    program.push(("Składniki", wersje.join(", ")));
    let pary = z_okna["pary"].as_array().cloned().unwrap_or_default();
    program.extend(pary.iter().map(|p| (p[0].as_str().unwrap_or(""), t(&p[1]))));
    program.push(("Ustawienia", ustawienia(&d.and_then(|d| d.daj("ust")).unwrap_or_default())));

    let zadania: Vec<String> = zadania::kolejka().lista().iter().take(12).map(|z| format!("{} {} {:?} {}", z.rodzaj, z.f, z.stan, dziennik::oczysc(&z.info)).trim().to_string()).collect();
    let kroki = z_okna["kroki"].as_array().into_iter().flatten().filter_map(|k| k.as_str()).collect::<Vec<_>>().join("\n");
    uloz(&[
        ("Komputer", wiersze(&komputer)),
        ("Program", wiersze(&program)),
        ("Kolejka", zadania.join("\n")),
        ("Ostatnie kroki", kroki),
    ])
}

/// Dziennik jest osobno, bo można go do zgłoszenia nie dołączać.
pub fn dziennik() -> String {
    uloz(&[("Dziennik błędów", dziennik::czytaj())])
}

fn karta(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Object(m) => m.get("nazwa").or(m.get("n")).and_then(|x| x.as_str()).unwrap_or("").into(),
        _ => String::new(),
    }
}

/// Same przełączniki i numery opcji. Teksty, na przykład folder zapisu, zostają na komputerze.
fn ustawienia(u: &Value) -> String {
    let l: Vec<String> = u.as_object().into_iter().flatten().filter_map(|(k, v)| match v {
        Value::Bool(b) => Some(format!("{k}={}", u8::from(*b))),
        Value::Number(n) => Some(format!("{k}={n}")),
        _ => None,
    }).collect();
    l.join(" ")
}

fn wiersze(l: &[(&str, String)]) -> String {
    l.iter().filter(|x| !x.1.is_empty()).map(|(n, w)| format!("{}: {w}", jezyk::t(n))).collect::<Vec<_>>().join("\n")
}

/// Puste części znikają, a reszta jeszcze raz przechodzi przez czyszczenie.
fn uloz(l: &[(&str, String)]) -> String {
    l.iter().filter(|x| !x.1.trim().is_empty()).map(|(n, w)| format!("== {} ==\n{}", jezyk::t(n), dziennik::oczysc(w))).collect::<Vec<_>>().join("\n\n")
}

fn html(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

/// Obraz przychodzi z okna jako gotowy adres `data:`. Nic innego nie może znaleźć się w pliku.
fn obraz_ok(o: &str) -> bool {
    let Some(b) = ["data:image/webp;base64,", "data:image/png;base64,", "data:image/jpeg;base64,"].iter().find_map(|p| o.strip_prefix(p)) else { return false };
    base64::engine::general_purpose::STANDARD.decode(b).is_ok_and(|b| !b.is_empty())
}

fn strona(opis: &str, tekst: &str, obraz: Option<&str>) -> String {
    let tytul = html(&format!("{} {}", jezyk::t("Zgłoszenie błędu"), env!("CARGO_PKG_VERSION")));
    let mut s = format!("<!doctype html>\n<html lang=\"{}\"><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'\"><meta name=\"viewport\" content=\"width=device-width\"><title>{tytul}</title>\n<style>:root{{color-scheme:light dark}}body{{font:15px/1.5 'Segoe UI',system-ui,sans-serif;max-width:1000px;margin:32px auto;padding:0 20px}}h1{{font-size:24px}}h2{{font-size:17px;margin:28px 0 8px}}pre{{font:13px/1.55 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}}img{{max-width:100%;border:1px solid #8886;border-radius:8px}}</style>\n<h1>Heciek Tools: {tytul}</h1>\n", jezyk::kod());
    if !opis.trim().is_empty() {
        s += &format!("<h2>{}</h2>\n<pre>{}</pre>\n", html(&jezyk::t("Co się stało")), html(opis.trim()));
    }
    s += &format!("<h2>{}</h2>\n<pre>{}</pre>\n", html(&jezyk::t("Dane techniczne")), html(tekst));
    // Obraz jest długi, więc stoi na końcu, żeby resztę dało się czytać także w zwykłym edytorze.
    if let Some(o) = obraz {
        s += &format!("<h2>{}</h2>\n<img alt=\"\" src=\"{o}\">\n", html(&jezyk::t("Zrzut okna")));
    }
    s + "</html>\n"
}

fn zapisz_w(k: &Path, opis: &str, tekst: &str, obraz: Option<&str>) -> Result<PathBuf, String> {
    if obraz.is_some_and(|o| !obraz_ok(o)) {
        return Err(NIE.into());
    }
    let czas = dziennik::kiedy();
    let n = pobieranie::nazwa_pliku(&format!("Heciek Tools {} {}", jezyk::t("Zgłoszenie błędu"), czas[..16].replace(':', ".")));
    let p = pobieranie::wolna(k.join(n + ".html"));
    std::fs::write(&p, strona(opis, tekst, obraz)).map_err(|_| NIE)?;
    Ok(p)
}

pub fn zapisz(app: &AppHandle, opis: &str, tekst: &str, obraz: Option<&str>) -> Result<PathBuf, String> {
    zapisz_w(&system::folder_domyslny(app), opis, tekst, obraz)
}

/// Z zasobnika, na wypadek gdyby okno się nie otwierało albo przestało odpowiadać. Bez zrzutu, bo nikt go tu nie obejrzy.
pub fn bez_okna(app: &AppHandle) {
    let a = app.clone();
    std::thread::spawn(move || {
        let t = [dane(&a, &Value::Null), dziennik()].into_iter().filter(|x| !x.is_empty()).collect::<Vec<_>>().join("\n\n");
        match zapisz(&a, "", &t, None) {
            Ok(p) => {
                system::powiadom(&a, "Zapisano zgłoszenie błędu", &p.file_name().unwrap_or_default().to_string_lossy());
                let _ = tauri_plugin_opener::reveal_item_in_dir(&p);
            }
            Err(e) => system::powiadom(&a, "Zgłoszenie błędu", &e),
        }
    });
}

#[cfg(test)]
mod testy {
    use super::*;
    use serde_json::json;

    #[test]
    fn do_pliku_nie_trafia_obcy_kod() {
        let s = strona("<script>alert(1)</script>", "a & b <img src=x>", Some("data:image/webp;base64,AAAA"));
        assert!(!s.contains("<script") && !s.contains("<img src=x"));
        assert!(s.contains("a &amp; b &lt;img") && s.contains("src=\"data:image/webp;base64,AAAA\""));
        assert!(obraz_ok("data:image/png;base64,AAAA"));
        for z in ["data:image/webp;base64,AA\"onerror=x", "https://a.pl/x.png", "data:text/html;base64,AAAA", "data:image/png;base64,"] {
            assert!(!obraz_ok(z), "{z}");
        }
    }

    #[test]
    fn z_ustawien_tylko_liczby_i_przelaczniki() {
        let u = json!({"aut": true, "thm": 3, "folder": "D:\\Prywatne", "cia": "C:\\ciastka.txt", "pdark": null, "l": ["x"]});
        assert_eq!(ustawienia(&u), "aut=1 thm=3");
    }

    #[test]
    fn plik_powstaje_i_nie_nadpisuje_poprzedniego() {
        let k = std::env::temp_dir().join(format!("heciek-zgloszenie-{}", std::process::id()));
        std::fs::create_dir_all(&k).unwrap();
        let t = uloz(&[("Komputer", "System: Windows 11".into()), ("Kolejka", " ".into()), ("Ostatnie kroki", r"C:\Users\jan\film.mp4".into())]);
        assert!(t.contains("== Komputer ==\nSystem: Windows 11\n\n==") && !t.contains("Kolejka") && !t.contains("jan"));
        let (a, b) = (zapisz_w(&k, "opis", &t, None).unwrap(), zapisz_w(&k, "opis", &t, None).unwrap());
        assert_ne!(a, b);
        assert!(std::fs::read_to_string(&a).unwrap().contains("<pre>opis</pre>"));
        assert!(zapisz_w(&k, "", &t, Some("javascript:x")).is_err());
        std::fs::remove_dir_all(&k).unwrap();
    }
}
