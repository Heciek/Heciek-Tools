//! Całe playlisty i kanały: jedno zadanie w kolejce i jeden proces yt-dlp na całą listę.
//! Tutaj jest też spis pobranych filmów, dzięki któremu lista pokazuje, czego jeszcze brakuje.
use crate::{pobieranie::{self, Opcje}, proces, zadania::Praca};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Instant;

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Wpis {
    pub url: String,
    pub t: String,
    /// Miejsce na liście w serwisie, liczone od 1.
    pub nr: usize,
}

/// Co już jest na dysku. Zostaje po wstrzymaniu i ponowieniu zadania.
#[derive(Debug, Default)]
pub struct Zrobione {
    ktore: HashSet<usize>,
    pub pliki: Vec<PathBuf>,
    mb: f64,
}
pub type Postep = Arc<Mutex<Zrobione>>;

/* ---------- spis pobranych ---------- */

const NAJ: usize = 20_000;

struct Spis {
    plik: PathBuf,
    jest: HashSet<String>,
}
static SPIS: OnceLock<Mutex<Spis>> = OnceLock::new();

pub fn start(plik: PathBuf) {
    let t = std::fs::read_to_string(&plik).unwrap_or_default();
    let mut l: Vec<&str> = t.lines().filter(|x| !x.is_empty()).collect();
    if l.len() > NAJ {
        l.drain(..l.len() - NAJ);
        let _ = std::fs::write(&plik, l.join("\n") + "\n");
    }
    let jest = l.iter().map(|x| x.to_string()).collect();
    let _ = SPIS.set(Mutex::new(Spis { plik, jest }));
}

/// Ten sam film na YouTube miewa kilka adresów, więc liczy się jego numer.
fn klucz(url: &str, rodzaj: &str) -> String {
    let yt = url.contains("youtube.com/") || url.contains("youtu.be/");
    let id = yt.then(|| ["watch?v=", "&v=", "/shorts/", "/live/", "youtu.be/"].iter().find_map(|p| url.split_once(p))).flatten();
    match id {
        Some((_, r)) => format!("{rodzaj} yt:{}", r.split(['&', '?', '/', '#']).next().unwrap_or(r)),
        None => format!("{rodzaj} {}", url.trim_end_matches('/')),
    }
}

pub fn zapamietaj(url: &str, rodzaj: &str) {
    let Some(s) = SPIS.get() else { return };
    let mut s = s.lock().unwrap();
    let k = klucz(url, rodzaj);
    if s.jest.insert(k.clone()) {
        let _ = std::fs::OpenOptions::new().create(true).append(true).open(&s.plik).and_then(|mut f| writeln!(f, "{k}"));
    }
}

pub fn zapomnij() {
    if let Some(s) = SPIS.get() {
        let mut s = s.lock().unwrap();
        s.jest.clear();
        let _ = std::fs::remove_file(&s.plik);
    }
}

fn pobrany(url: &str, rodzaj: &str) -> bool {
    SPIS.get().is_some_and(|s| s.lock().unwrap().jest.contains(&klucz(url, rodzaj)))
}

/* ---------- rozpoznanie ---------- */

fn to_lista(e: &Value, url: &str) -> bool {
    let k = e["ie_key"].as_str().unwrap_or("");
    url.contains("youtube.com/playlist?") || ["Tab", "Playlist", "Channel", "Album", "Set"].iter().any(|x| k.ends_with(x))
}

/// Kanał YouTube ma w środku osobne listy: filmy, Shorts i transmisje. Każda grupa zachowuje własną numerację.
pub fn wpisy(j: &Value) -> (Vec<Value>, Vec<Value>) {
    let pusty = vec![];
    let e = j["entries"].as_array().unwrap_or(&pusty);
    let (mut l, mut g) = (vec![], vec![]);
    let mut dodaj = |zrodlo: &Value, e: &[Value], nazwa: &str| {
        let ile = l.len();
        for (i, e) in e.iter().enumerate() {
            let Some(u) = e["webpage_url"].as_str().or(e["url"].as_str()) else { continue };
            let zywo = matches!(e["live_status"].as_str(), Some("is_live" | "is_upcoming"));
            l.push(json!({
                "url": u, "t": e["title"].as_str().unwrap_or("Bez tytułu"), "czas": e["duration"], "nr": i + 1, "g": g.len(),
                "lista": to_lista(e, u), "zywo": zywo, "mamw": pobrany(u, "wideo"), "mamd": pobrany(u, "dzwiek"),
            }));
        }
        if l.len() > ile {
            g.push(json!({"n": nazwa, "ile": l.len() - ile, "razem": zrodlo["playlist_count"]}));
        }
    };
    if e.iter().any(|x| x["_type"] == "playlist") {
        for x in e.iter().filter(|x| x["_type"] == "playlist") {
            let u = x["webpage_url"].as_str().unwrap_or("");
            let n = match u.rsplit('/').next().unwrap_or("") {
                "shorts" => "Shorts",
                "streams" => "Transmisje",
                _ if u.contains("youtube.com/") => "Filmy",
                _ => x["title"].as_str().unwrap_or("Bez tytułu"),
            };
            dodaj(x, x["entries"].as_array().unwrap_or(&pusty), n);
        }
    } else {
        dodaj(j, e, "");
    }
    (l, g)
}

/// Adres zakładki z playlistami kanału, gdy oglądamy kanał.
pub fn listy_kanalu(j: &Value, url: &str) -> Option<String> {
    let u = j["channel_url"].as_str().or(j["uploader_url"].as_str()).filter(|u| u.starts_with("https://www.youtube.com/"))?;
    let kanal = ["/@", "/channel/", "/c/", "/user/"].iter().any(|k| url.contains(k)) && !url.trim_end_matches('/').ends_with("/playlists");
    kanal.then(|| format!("{}/playlists", u.trim_end_matches('/')))
}

/* ---------- pobieranie ---------- */

/// Spis dla yt-dlp. Własne pola `ht_…` wracają potem w nazwie pliku i w postępie.
fn plik_listy(o: &Opcje, robi: &HashSet<usize>) -> Value {
    let szer = o.wpisy.iter().map(|w| w.nr).max().unwrap_or(1).to_string().len().max(2);
    let mut byly: HashMap<String, usize> = HashMap::new();
    let wpisy: Vec<Value> = o
        .wpisy
        .iter()
        .enumerate()
        .filter_map(|(i, w)| {
            let n = byly.entry(w.t.to_lowercase()).or_default();
            *n += 1;
            let (nr, d) = match o.nazwy.as_str() {
                "numer" => (format!("{:0szer$}. ", w.nr), String::new()),
                _ => (String::new(), if *n > 1 { format!(" ({n})") } else { String::new() }),
            };
            (!robi.contains(&i)).then(|| json!({"_type": "url_transparent", "url": w.url, "ht_i": i.to_string(), "ht_nr": nr, "ht_d": d}))
        })
        .collect();
    json!({"_type": "playlist", "id": "ht", "title": "ht", "extractor": "ht", "extractor_key": "HT", "entries": wpisy})
}

/// Po takim błędzie następne filmy też się nie pobiorą, więc nie ma po co pytać serwisu dalej.
fn koniec_proby(e: &str) -> bool {
    let m = e.to_lowercase();
    ["not a bot", "http error 429", "no space left", "getaddrinfo", "failed to resolve", "cookies database"].iter().any(|x| m.contains(x))
}

pub fn folder(o: &Opcje) -> PathBuf {
    o.podfolder.iter().filter(|x| !x.trim().is_empty()).fold(o.folder.clone(), |f, x| {
        let n: String = pobieranie::nazwa_pliku(x).chars().take(70).collect();
        f.join(n.trim_end_matches(['.', ' ']))
    })
}

pub fn wykonaj(p: &Praca, o: &Opcje) -> Result<Option<PathBuf>, String> {
    let ile = o.wpisy.len();
    let kat = folder(o);
    std::fs::create_dir_all(&kat).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    let spis = {
        let z = o.postep.lock().unwrap();
        p.lista(z.ktore.len(), ile, &z.pliki);
        plik_listy(o, &z.ktore)
    };
    let tymcz = std::env::temp_dir().join(format!("heciek-lista-{}-{}.json", std::process::id(), p.id));
    std::fs::write(&tymcz, spis.to_string()).map_err(|_| "Nie można zapisać pliku".to_string())?;
    let w = pobierz(p, o, &kat, &tymcz);
    let _ = std::fs::remove_file(&tymcz);
    let blad = w?;
    if let (Some(e), true) = (&blad, p.trwa()) {
        crate::dziennik::zapisz("yt-dlp, lista", e);
    }
    let z = o.postep.lock().unwrap();
    // Gdy część filmów jest prywatna albo usunięta, lista i tak jest gotowa. O brakach mówi licznik.
    match blad {
        Some(e) if z.ktore.is_empty() || koniec_proby(&e) => Err(pobieranie::blad_pl(&e)),
        None if z.ktore.is_empty() => Err("Nie udało się pobrać żadnego filmu z listy".into()),
        _ => Ok(Some(kat)),
    }
}

/// Zwraca ostatni błąd, jeśli jakiś był.
fn pobierz(p: &Praca, o: &Opcje, kat: &Path, spis: &Path) -> Result<Option<String>, String> {
    let ile = o.wpisy.len();
    let mut c = pobieranie::ytdlp(&o.ciastka);
    pobieranie::wspolne(&mut c);
    c.args(["--ignore-errors", "--no-simulate", "--match-filters", "!is_live & live_status!=?is_upcoming"]);
    c.args(["--print", "before_dl:HN|%(ht_i)s", "--print", "after_move:HF|%(ht_i)s|%(filepath)s"]);
    c.args(["--progress-template", "download:HT|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(info.format_id)s"]);
    // Przy długiej liście krótka przerwa między filmami, żeby serwis nie uznał nas za automat.
    if ile > 30 {
        c.args(["--sleep-interval", "1", "--max-sleep-interval", "4"]);
    }
    let data = if o.nazwy == "data" { "%(upload_date>%Y-%m-%d |)s" } else { "" };
    pobieranie::format(&mut c, o, &format!("%(ht_nr|)s{data}%(title).120B%(ht_d|)s"));
    c.arg("-P").arg(kat).arg("--no-clean-infojson").arg("--load-info-json").arg(spis);
    let mut pr = proces::uruchom(&mut c).map_err(|_| "Nie udało się uruchomić yt-dlp".to_string())?;
    let (wy, bl) = (pr.dziecko.stdout.take().unwrap(), pr.dziecko.stderr.take().unwrap());
    let uchwyt = pr.uchwyt();
    p.proces(Some(uchwyt));
    let bledy = std::thread::spawn(move || {
        let mut ost = None;
        for l in BufReader::new(bl).split(b'\n').map_while(Result::ok) {
            let l = String::from_utf8_lossy(&l).to_string();
            if l.starts_with("ERROR") {
                let stop = koniec_proby(&l);
                ost = Some(l);
                if stop {
                    uchwyt.zabij();
                    break;
                }
            }
        }
        ost
    });
    p.info("Łączę się z serwisem");
    let (t0, mut p0) = (Instant::now(), None);
    let (mut poz, mut fmt, mut strumien) = (0usize, String::new(), 0);
    for l in BufReader::new(wy).lines().map_while(Result::ok) {
        let procent = |poz: usize, f: f64| (poz as f64 + f) / ile as f64 * 99.0;
        if let Some(r) = l.strip_prefix("HN|") {
            poz = r.parse().unwrap_or(poz);
            fmt.clear();
            strumien = 0;
            p.info("");
            p.postep(procent(poz, 0.0), 0.0, None);
        } else if let Some(r) = l.strip_prefix("HT|") {
            let k: Vec<&str> = r.split('|').collect();
            let n = |i: usize| k.get(i).and_then(|v| v.parse::<f64>().ok());
            let id = k.get(4).copied().unwrap_or("");
            if id != fmt {
                fmt = id.into();
                strumien += 1;
            }
            let cz = n(0).unwrap_or(0.0) / n(1).or(n(2)).filter(|x| *x > 0.0).unwrap_or(f64::INFINITY);
            // Najpierw idzie obraz, który waży dużo więcej niż dźwięk.
            let cz = if o.rodzaj == "dzwiek" { cz } else if strumien < 2 { cz * 0.9 } else { 0.9 + cz * 0.1 };
            let teraz = procent(poz, cz.min(1.0));
            let od = *p0.get_or_insert(teraz);
            let s = t0.elapsed().as_secs_f64();
            p.postep(teraz, n(3).unwrap_or(0.0) / 1e6, (s > 15.0 && teraz - od > 1.0).then(|| (s * (100.0 - teraz) / (teraz - od)) as u64));
        } else if let Some((i, f)) = l.strip_prefix("HF|").and_then(|r| r.split_once('|')) {
            let (Ok(i), f) = (i.parse::<usize>(), PathBuf::from(f)) else { continue };
            let Some(w) = o.wpisy.get(i) else { continue };
            zapamietaj(&w.url, &o.rodzaj);
            let mut z = o.postep.lock().unwrap();
            if z.ktore.insert(i) {
                z.mb += std::fs::metadata(&f).map_or(0.0, |m| m.len() as f64 / 1e6);
                z.pliki.insert(0, f);
                z.pliki.truncate(3);
            }
            p.rozmiar(z.mb);
            p.lista(z.ktore.len(), ile, &z.pliki);
        }
    }
    let _ = pr.dziecko.wait();
    p.proces(None);
    Ok(bledy.join().unwrap_or_default())
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn klucze() {
        let k = |u| klucz(u, "wideo");
        assert_eq!(k("https://www.youtube.com/watch?v=abc&list=PL1"), "wideo yt:abc");
        assert_eq!(k("https://www.youtube.com/watch?list=PL1&v=abc"), "wideo yt:abc");
        assert_eq!(k("https://youtu.be/abc?t=5"), k("https://www.youtube.com/shorts/abc"));
        assert_eq!(k("https://a.pl/film/"), "wideo https://a.pl/film");
    }

    #[test]
    fn kanal() {
        let f = |id: &str| json!({"_type": "url", "url": format!("https://www.youtube.com/watch?v={id}"), "title": id, "ie_key": "Youtube", "duration": 60});
        let j = json!({"_type": "playlist", "title": "Kanał", "channel_url": "https://www.youtube.com/channel/UC1", "entries": [
            {"_type": "playlist", "title": "Kanał - Videos", "webpage_url": "https://www.youtube.com/@k/videos", "entries": [f("a"), f("b")]},
            {"_type": "playlist", "title": "Kanał - Shorts", "webpage_url": "https://www.youtube.com/@k/shorts", "entries": [f("c")]}]});
        let (l, g) = wpisy(&j);
        assert_eq!(l.len(), 3);
        assert_eq!((l[2]["g"].as_u64(), l[2]["nr"].as_u64()), (Some(1), Some(1)));
        assert_eq!((g[0]["n"].as_str(), g[1]["n"].as_str()), (Some("Filmy"), Some("Shorts")));
        assert_eq!(listy_kanalu(&j, "https://www.youtube.com/@k").unwrap(), "https://www.youtube.com/channel/UC1/playlists");
        assert!(listy_kanalu(&j, "https://www.youtube.com/playlist?list=PL1").is_none());
        // Zakładka z playlistami: każdy wpis to osobna lista do otwarcia.
        let (l, _) = wpisy(&json!({"entries": [{"_type": "url", "url": "https://www.youtube.com/playlist?list=PL1", "ie_key": "YoutubeTab", "title": "Seria"}]}));
        assert_eq!(l[0]["lista"], true);
    }

    #[test]
    fn nazwy_na_liscie() {
        let w = |t: &str, nr| Wpis { url: "u".into(), t: t.into(), nr };
        let mut o = Opcje { wpisy: vec![w("Odcinek", 7), w("odcinek", 120)], nazwy: "numer".into(), ..Default::default() };
        let j = plik_listy(&o, &HashSet::new());
        assert_eq!((j["entries"][0]["ht_nr"].as_str(), j["entries"][1]["ht_nr"].as_str()), (Some("007. "), Some("120. ")));
        o.nazwy = "tytul".into();
        // Po wznowieniu drugi film dalej ma ten sam dopisek, a pierwszego już nie ma w spisie.
        let j = plik_listy(&o, &HashSet::from([0]));
        assert_eq!(j["entries"].as_array().unwrap().len(), 1);
        assert_eq!((j["entries"][0]["ht_i"].as_str(), j["entries"][0]["ht_d"].as_str()), (Some("1"), Some(" (2)")));
        o.podfolder = vec!["Kanał: próba?".into(), "".into(), "Shorts".into()];
        assert_eq!(folder(&o), PathBuf::from("Kanał próba").join("Shorts"));
    }
}
