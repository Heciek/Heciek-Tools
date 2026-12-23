//! Pobieranie z serwisów: rozpoznanie adresu, lista jakości i samo pobranie przez yt-dlp.
use crate::{dziennik, http, listy, proces, skladniki, zadania::Praca};
use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::Stdio;

#[derive(Deserialize, Clone, Debug, Default)]
#[serde(default)]
pub struct Opcje {
    pub url: String,
    /// "wideo", "dzwiek" albo "grafika"
    pub rodzaj: String,
    pub selektor: String,
    pub kontener: String,
    pub jakosc: String,
    pub napisy: Option<String>,
    pub miniatura: bool,
    pub folder: PathBuf,
    pub adresy: Vec<String>,
    pub nazwa: String,
    pub ciastka: String,
    /// Przewidywany rozmiar w MB, żeby pasek postępu liczył obraz i dźwięk razem.
    pub mb: f64,
    /// Fragment filmu w sekundach.
    pub od: Option<f64>,
    #[serde(rename = "do")]
    pub do_: Option<f64>,
    /// Filmy z playlisty albo kanału. Gdy lista jest pusta, pobieramy sam `url`.
    pub wpisy: Vec<listy::Wpis>,
    pub podfolder: Vec<String>,
    /// "tytul", "numer" albo "data"
    pub nazwy: String,
    #[serde(skip)]
    pub postep: listy::Postep,
}

pub fn ytdlp(ciastka: &str) -> std::process::Command {
    let mut c = proces::polecenie(skladniki::ytdlp());
    c.args(["--ignore-config", "--no-color", "--encoding", "utf-8", "--no-playlist", "--socket-timeout", "20"]);
    c.arg("--js-runtimes").arg(format!("deno:{}", skladniki::deno().display()));
    c.arg("--ffmpeg-location").arg(skladniki::ffmpeg_katalog());
    c.env("PYTHONIOENCODING", "utf-8").env("PYTHONUTF8", "1");
    if ciastka == "firefox" {
        c.args(["--cookies-from-browser", "firefox"]);
    } else if !ciastka.is_empty() {
        c.arg("--cookies").arg(ciastka);
    }
    c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    c
}

/// Zamienia angielski komunikat yt-dlp na krótkie wyjaśnienie po polsku.
pub fn blad_pl(e: &str) -> String {
    let m = e.to_lowercase();
    let jest = |w: &[&str]| w.iter().any(|x| m.contains(x));
    if jest(&["not a bot"]) {
        "YouTube prosi o zalogowanie. Wskaż konto w Ustawieniach, w części Pobieranie"
    } else if jest(&["confirm your age", "age-restricted", "age restricted", "inappropriate for some users"]) {
        "Materiał ma ograniczenie wiekowe. Wskaż konto w Ustawieniach, w części Pobieranie"
    } else if jest(&["private video", "video is private", "is private"]) {
        "Materiał jest prywatny"
    } else if jest(&["members-only", "join this channel", "available to this channel's members"]) {
        "Materiał jest tylko dla wspierających kanał"
    } else if jest(&["login required", "log in", "logged-in", "sign in", "authentication", "empty media response", "nsfw tweet", "requires authentication"]) {
        "Serwis wymaga zalogowania. Wskaż konto w Ustawieniach, w części Pobieranie"
    } else if jest(&["not available in your country", "geo restrict", "geo-restrict", "blocked it in your country"]) {
        "Materiał nie jest dostępny w tym kraju"
    } else if jest(&["live event will begin", "premieres in"]) {
        "Transmisja jeszcze się nie zaczęła"
    } else if jest(&["drm"]) {
        "Materiał jest zabezpieczony przed kopiowaniem"
    } else if jest(&["getaddrinfo", "failed to resolve", "name resolution", "timed out", "network is unreachable", "connection refused", "connection reset"]) {
        "Brak połączenia z internetem"
    } else if jest(&["could not copy", "could not find firefox cookies", "cookies database"]) {
        "Nie znaleziono zalogowanej przeglądarki Firefox"
    } else if jest(&["unsupported url", "is not a valid url", "no video", "no media", "there's no video", "no formats"]) {
        "Nie znaleziono tu materiału do pobrania"
    } else if jest(&["video unavailable", "has been removed", "no longer available", "does not exist", "http error 404", "account has been terminated"]) {
        "Materiał jest niedostępny lub został usunięty"
    } else if jest(&["requested format is not available"]) {
        "Ta jakość nie jest już dostępna. Wklej adres ponownie"
    } else if jest(&["http error 429"]) {
        "Serwis prosi o przerwę. Spróbuj za kilka minut"
    } else if jest(&["http error 403"]) {
        "Serwis odrzucił pobieranie. Zaktualizuj yt-dlp w Ustawieniach i spróbuj ponownie"
    } else if jest(&["no space left", "not enough space"]) {
        "Brak miejsca na dysku"
    } else if jest(&["permission denied", "unable to open for writing"]) {
        "Nie można zapisać pliku w tym folderze"
    } else {
        let t = e.trim().trim_start_matches("ERROR:").trim();
        let t = t.rsplit_once("] ").map_or(t, |x| x.1);
        let t: String = t.chars().take(140).collect();
        return if t.is_empty() { "Nie udało się pobrać materiału".into() } else { format!("Nie udało się: {t}") };
    }
    .into()
}

fn ostatni_blad(e: &str) -> String {
    e.lines().rev().find(|l| l.starts_with("ERROR")).or_else(|| e.lines().last()).unwrap_or("").to_string()
}

/* ---------- rozpoznanie adresu ---------- */

/// `ile`: do którego miejsca czytać listę, 0 oznacza całą. `lista`: gdy film jest częścią playlisty, chodzi o nią.
pub fn sprawdz(url: &str, ciastka: &str, ile: u32, lista: bool) -> Result<Value, String> {
    let url = url.trim();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("To nie wygląda na adres strony".into());
    }
    if !skladniki::ytdlp().exists() || !skladniki::deno().exists() {
        return Err("Składniki jeszcze się pobierają".into());
    }
    let mut c = ytdlp(ciastka);
    if lista {
        c.arg("--yes-playlist");
    }
    // Składanka YouTube nie ma końca, więc nawet cała lista ma granicę.
    c.args(["-I", &format!("1:{}", if ile == 0 { 10_000 } else { ile })]);
    c.args(["-J", "--flat-playlist", "--no-warnings", "--"]).arg(url);
    let o = c.output().map_err(|_| "Nie udało się uruchomić yt-dlp".to_string())?;
    if !o.status.success() {
        let e = ostatni_blad(&String::from_utf8_lossy(&o.stderr));
        dziennik::zapisz("yt-dlp, adres", &e);
        let pl = blad_pl(&e);
        if pl.starts_with("Nie znaleziono tu") || pl.starts_with("Serwis wymaga") || pl.starts_with("Nie udało się:") {
            if let Some(v) = grafiki(url) {
                return Ok(v);
            }
        }
        return Err(pl);
    }
    let j: Value = serde_json::from_slice(&o.stdout).map_err(|_| "yt-dlp zwrócił nieczytelną odpowiedź".to_string())?;
    Ok(opis(&j, url))
}

fn txt(v: &Value, k: &str) -> String {
    v[k].as_str().unwrap_or("").to_string()
}

pub fn opis(j: &Value, url: &str) -> Value {
    if j["_type"] == "playlist" {
        let (wpisy, grupy) = listy::wpisy(j);
        let film = |h: u32| json!({"t": format!("{h}p, {}", if h > 1080 { "WebM" } else { "MP4" }), "mb": 0, "sel": selektor(h, h <= 1080), "kon": if h > 1080 { "webm" } else { "mp4" }, "f": format!("{h}p")});
        return json!({
            "url": url, "tytul": txt(j, "title"), "autor": j["uploader"].as_str().or(j["channel"].as_str()).unwrap_or(""), "serwis": serwis(j),
            "miniatura": Value::Null, "wpisy": wpisy, "grupy": grupy, "listy": listy::listy_kanalu(j, url), "napisy": Value::Null,
            "wideo": [film(2160), film(1440), film(1080), film(720), film(480)], "dzwiek": dzwieki(0.0, None), "grafika": [],
        });
    }
    let czas = j["duration"].as_f64().unwrap_or(0.0);
    let pusty = vec![];
    // Gdy strona ma tylko jeden plik, yt-dlp opisuje go wprost, bez listy formatów.
    let sam = [j.clone()];
    let formaty: &[Value] = match j["formats"].as_array() {
        Some(l) if !l.is_empty() => l,
        _ if j["url"].is_string() => &sam,
        _ => &[],
    };
    let koniec = j["ext"].as_str().unwrap_or("").to_lowercase();
    if formaty.len() == 1 && matches!(koniec.as_str(), "jpg" | "jpeg" | "png" | "gif" | "webp") {
        let u = formaty[0]["url"].as_str().unwrap_or(url);
        return json!({"url": url, "tytul": txt(j, "title"), "autor": "", "serwis": serwis(j), "czas": 0, "miniatura": obraz_data(u), "napisy": null, "wideo": [], "dzwiek": [], "grafika": [{"t": format!("Oryginał, {}", koniec.to_uppercase()), "mb": 0, "adresy": [u], "f": "obraz"}]});
    }
    let ma = |f: &Value, k: &str| f[k].as_str().is_some_and(|c| c != "none") || (f[k].is_null() && k == "vcodec" && f["height"].is_number());
    let mb = |f: &Value| f["filesize"].as_f64().or(f["filesize_approx"].as_f64()).or_else(|| f["tbr"].as_f64().filter(|_| czas > 0.0).map(|t| t * 125.0 * czas)).unwrap_or(0.0) / 1e6;
    // yt-dlp podaje formaty od najgorszego do najlepszego i bierze ostatni pasujący, więc rozmiar liczymy z tego samego.
    let audio = |ext: &str| formaty.iter().rfind(|f| ma(f, "acodec") && !ma(f, "vcodec") && (ext.is_empty() || f["ext"] == ext));
    let audio_mb = |ext: &str| audio(ext).or_else(|| audio("")).map_or(0.0, mb);

    // Krótszy bok daje znaną nazwę jakości także dla filmów pionowych.
    let bok = |f: &Value| {
        let (w, h) = (f["width"].as_u64().unwrap_or(0), f["height"].as_u64().unwrap_or(0));
        (if w > 0 && w < h { w } else { h }) as u32
    };
    let mut progi: Vec<u32> = formaty.iter().filter(|f| ma(f, "vcodec")).map(bok).filter(|h| *h >= 144).collect();
    progi.sort_unstable_by(|a, b| b.cmp(a));
    progi.dedup();
    let nazwij = |h: u32| [4320u32, 2160, 1440, 1080, 720, 480, 360, 240, 144].into_iter().find(|n| h as f64 >= *n as f64 * 0.93).unwrap_or(h);
    let mut wideo: Vec<Value> = vec![];
    let mut nazwy: Vec<u32> = vec![];
    for h in progi {
        let n = nazwij(h);
        if nazwy.contains(&n) || nazwy.len() >= 6 {
            continue;
        }
        nazwy.push(n);
        let mp4 = n <= 1080 || !formaty.iter().any(|f| bok(f) == h && f["ext"] == "webm");
        let pion = formaty.iter().any(|f| bok(f) == h && f["width"].as_u64().unwrap_or(0) < f["height"].as_u64().unwrap_or(0));
        let kand = formaty.iter().filter(|f| ma(f, "vcodec") && bok(f) == h);
        let h264 = |f: &&Value| f["vcodec"].as_str().is_some_and(|c| c.starts_with("avc") || c.starts_with("h264"));
        let wyb = kand.clone().filter(|f| if mp4 { h264(f) } else { f["ext"] == "webm" }).last().or_else(|| kand.clone().last());
        // Strumień HLS podaje najwyższą chwilową przepływność, nieraz kilka razy większą od średniej.
        // Ten sam obraz jest zwykle także jako plik o znanym rozmiarze.
        let hls = |f: &Value| f["filesize"].is_null() && f["protocol"].as_str().is_some_and(|p| p.starts_with("m3u8"));
        let kodek = |f: &Value| f["vcodec"].as_str().map(|c| c.chars().take(2).collect::<String>());
        let plik = wyb.filter(|f| hls(f)).and_then(|w| kand.clone().rfind(|f| f["filesize"].is_number() && kodek(f) == kodek(w)));
        let ile = plik.or(wyb).map_or(0.0, |f| mb(f) + if ma(f, "acodec") { 0.0 } else { audio_mb(if mp4 { "m4a" } else { "webm" }) });
        let sel = if pion { selektor(h, mp4).replace("height", "width") } else { selektor(h, mp4) };
        let fps = wyb.and_then(|f| f["fps"].as_f64()).filter(|f| *f > 40.0).map_or(String::new(), |f| format!(" {f:.0} kl./s"));
        wideo.push(json!({"t": format!("{n}p, {}", if mp4 { "MP4" } else { "WebM" }), "mb": ile, "sel": sel, "kon": if mp4 { "mp4" } else { "webm" }, "f": format!("{n}p"), "opis": fps}));
    }
    let sam_dzwiek = matches!(koniec.as_str(), "mp3" | "m4a" | "aac" | "ogg" | "opus" | "oga" | "wav" | "flac" | "weba" | "aiff");
    if wideo.is_empty() && !sam_dzwiek && formaty.iter().any(|f| ma(f, "vcodec") || f["video_ext"].as_str().is_some_and(|e| e != "none")) {
        let ile = formaty.iter().map(mb).fold(0.0, f64::max);
        wideo.push(json!({"t": "Najlepsza, MP4", "mb": ile, "sel": "bv*+ba/b", "kon": "mp4", "f": "MP4"}));
    }
    let ma_dzwiek = formaty.iter().any(|f| f["acodec"].as_str() != Some("none"));
    let mut mini: Vec<(u64, u64, String)> = j["thumbnails"].as_array().unwrap_or(&pusty).iter().filter_map(|t| Some((t["width"].as_u64().unwrap_or(0), t["height"].as_u64().unwrap_or(0), t["url"].as_str()?.to_string()))).collect();
    mini.sort_by(|a, b| (b.0 * b.1).cmp(&(a.0 * a.1)));
    let mut grafika: Vec<Value> = vec![];
    let mut szer: Vec<u64> = vec![];
    for (w, h, u) in &mini {
        let webp = u.split('?').next().unwrap_or("").ends_with(".webp");
        if (*w > 0 && szer.contains(w)) || (*w == 0 && !grafika.is_empty()) || webp && mini.iter().any(|m| m.0 == *w && !m.2.contains(".webp")) || grafika.len() >= 4 {
            continue;
        }
        szer.push(*w);
        let n = ["Pełna", "Średnia", "Mała", "Najmniejsza"][grafika.len()];
        grafika.push(json!({"t": if *w > 0 { format!("{n}, {w}×{h}") } else { "Miniatura".into() }, "mb": (*w * *h) as f64 * 1.3e-7, "adresy": [u], "f": "obraz"}));
    }
    json!({
        "url": j["webpage_url"].as_str().unwrap_or(url), "tytul": txt(j, "title"),
        "autor": j["channel"].as_str().or(j["uploader"].as_str()).unwrap_or(""), "serwis": serwis(j), "czas": czas,
        "miniatura": miniatura(j), "napisy": napisy(j), "trwa": j["is_live"],
        "wideo": wideo, "dzwiek": if ma_dzwiek { dzwieki(czas, Some(audio_mb("m4a"))) } else { json!([]) }, "grafika": grafika,
    })
}

fn selektor(h: u32, mp4: bool) -> String {
    let g = h + 2;
    if mp4 {
        format!("bv*[height<={g}][vcodec^=avc]+ba[ext=m4a]/b[height<={g}][ext=mp4]/bv*[height<={g}]+ba/b[height<={g}]/bv*+ba/b")
    } else {
        format!("bv*[height<={g}][ext=webm]+ba[ext=webm]/bv*[height<={g}]+ba/b[height<={g}]/b")
    }
}

fn dzwieki(czas: f64, najl: Option<f64>) -> Value {
    let kb = |k: f64| czas * k / 8000.0;
    let n = najl.filter(|n| *n > 0.0).unwrap_or(kb(128.0));
    json!([
        {"t": "Najlepsza, M4A", "mb": n, "sel": "ba[ext=m4a]/ba/b", "kon": "m4a", "jak": "0", "f": "M4A"},
        {"t": "Wysoka, MP3", "mb": kb(320.0), "sel": "ba/b", "kon": "mp3", "jak": "320K", "f": "MP3"},
        {"t": "Dobra, MP3", "mb": kb(192.0), "sel": "ba/b", "kon": "mp3", "jak": "192K", "f": "MP3"},
        {"t": "Mała, MP3", "mb": kb(128.0), "sel": "ba/b", "kon": "mp3", "jak": "128K", "f": "MP3"},
    ])
}

fn serwis(j: &Value) -> String {
    let k = txt(j, "extractor_key");
    let k = k.trim_end_matches("Tab").trim_end_matches("Playlist");
    match k {
        "Youtube" => "YouTube".into(),
        "Generic" => txt(j, "webpage_url_domain"),
        "TwitterSpaces" => "Twitter".into(),
        _ => k.into(),
    }
}

/// Napisy: najpierw polskie, potem angielskie, na końcu automatyczne w języku filmu.
fn napisy(j: &Value) -> Value {
    if let Some(m) = j["subtitles"].as_object() {
        let kl: Vec<&String> = m.keys().filter(|k| *k != "live_chat").collect();
        for p in ["pl", "en"] {
            if let Some(k) = kl.iter().find(|k| k.as_str() == p || k.starts_with(&format!("{p}-"))) {
                return json!(k);
            }
        }
        if let Some(k) = kl.first() {
            return json!(k);
        }
    }
    j["automatic_captions"].as_object().and_then(|m| m.keys().find(|k| k.ends_with("-orig"))).map_or(Value::Null, |k| json!(format!("auto:{k}")))
}

/// Podgląd trafia do okna jako gotowy obraz, dzięki temu okno nie łączy się z obcymi serwerami.
fn miniatura(j: &Value) -> Value {
    let mut l: Vec<(u64, &str)> = j["thumbnails"].as_array().map(|a| a.iter().filter_map(|t| Some((t["width"].as_u64().unwrap_or(0), t["url"].as_str()?))).collect()).unwrap_or_default();
    l.sort_by_key(|x| if x.0 >= 480 && x.0 <= 1400 { x.0 } else { 100_000 + x.0 });
    let u = l.first().map(|x| x.1).or(j["thumbnail"].as_str());
    u.and_then(obraz_data).map_or(Value::Null, |d| json!(d))
}

fn obraz_data(u: &str) -> Option<String> {
    let r = http::agent().get(u).set("User-Agent", http::UA_PRZEGLADARKA).call().ok()?;
    let typ = r.content_type().to_string();
    if !typ.starts_with("image/") {
        return None;
    }
    let mut b = vec![];
    r.into_reader().take(4_000_000).read_to_end(&mut b).ok()?;
    Some(format!("data:{typ};base64,{}", base64::engine::general_purpose::STANDARD.encode(b)))
}

/* ---------- grafiki ze stron, na których nie ma filmu ---------- */

fn grafiki(url: &str) -> Option<Value> {
    let (tytul, serwis, adresy) = wpis_x(url).or_else(|| obrazy_strony(url))?;
    let mut l = vec![];
    if adresy.len() > 1 {
        l.push(json!({"t": format!("Wszystkie, {}", adresy.len()), "mb": 0, "adresy": adresy, "f": "obraz"}));
    }
    for (i, a) in adresy.iter().take(5).enumerate() {
        l.push(json!({"t": if adresy.len() > 1 { format!("Zdjęcie {}", i + 1) } else { "Pełny rozmiar".into() }, "mb": 0, "adresy": [a], "f": "obraz"}));
    }
    Some(json!({"url": url, "tytul": tytul, "autor": "", "serwis": serwis, "czas": 0, "miniatura": obraz_data(&adresy[0]), "napisy": null, "wideo": [], "dzwiek": [], "grafika": l}))
}

fn wpis_x(url: &str) -> Option<(String, String, Vec<String>)> {
    if !["twitter.com/", "x.com/"].iter().any(|d| url.contains(d)) {
        return None;
    }
    let id: String = url.split("/status/").nth(1)?.chars().take_while(|c| c.is_ascii_digit()).collect();
    let t = http::tekst(&format!("https://cdn.syndication.twimg.com/tweet-result?id={id}&lang=pl&token=a")).ok()?;
    let j: Value = serde_json::from_str(&t).ok()?;
    let l: Vec<String> = j["mediaDetails"].as_array()?.iter().filter_map(|m| Some(format!("{}?name=orig", m["media_url_https"].as_str()?))).collect();
    let n: String = j["text"].as_str().unwrap_or("Wpis").chars().take(80).collect();
    (!l.is_empty()).then_some((n, "Twitter".into(), l))
}

fn obrazy_strony(url: &str) -> Option<(String, String, Vec<String>)> {
    let r = http::agent().get(url).set("User-Agent", http::UA_PRZEGLADARKA).call().ok()?;
    let dom = url.split('/').nth(2)?.trim_start_matches("www.").to_string();
    if r.content_type().starts_with("image/") {
        let n = url.split('?').next()?.rsplit('/').next()?.to_string();
        return Some((if n.is_empty() { "Obraz".into() } else { n }, dom, vec![url.to_string()]));
    }
    let mut b = vec![];
    r.into_reader().take(3_000_000).read_to_end(&mut b).ok()?;
    let h = String::from_utf8_lossy(&b);
    let meta = |n: &str| {
        h.split("<meta").skip(1).filter_map(|m| m.split('>').next()).find(|m| m.contains(&format!("\"{n}\"")) || m.contains(&format!("'{n}'"))).and_then(|m| {
            let c = m.split("content=").nth(1)?;
            let q = c.chars().next()?;
            Some(c[1..].split(q).next()?.replace("&amp;", "&").replace("&quot;", "\"").replace("&#39;", "'"))
        })
    };
    let o = meta("og:image").or_else(|| meta("twitter:image")).filter(|o| o.starts_with("http"))?;
    Some((meta("og:title").unwrap_or_else(|| dom.clone()).chars().take(90).collect(), dom, vec![o]))
}

/* ---------- pobieranie ---------- */

/// Usuwa znaki, których Windows nie przyjmuje w nazwach plików.
pub fn nazwa_pliku(t: &str) -> String {
    let s: String = t.chars().map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c }).collect();
    let s = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let s: String = s.chars().take(120).collect();
    let s = s.trim_matches(['.', ' ']).to_string();
    let zakazane = ["con", "prn", "aux", "nul", "com1", "lpt1"];
    if s.is_empty() || zakazane.contains(&s.to_lowercase().as_str()) { format!("plik {s}").trim().to_string() } else { s }
}

/// Dopisuje numer, gdy plik o tej nazwie już istnieje.
pub fn wolna(p: PathBuf) -> PathBuf {
    if !p.exists() {
        return p;
    }
    let (n, e) = (p.file_stem().unwrap_or_default().to_string_lossy().to_string(), p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default());
    (1..).map(|i| p.with_file_name(format!("{n} ({i}){e}"))).find(|q| !q.exists()).unwrap()
}

/// Do tylu sekund fragment jest cięty dokładnie.
const DOKLADNIE: f64 = 600.0;

/// 1.05 albo 1.02.05, bo dwukropka nie może być w nazwie pliku.
fn zegar(s: f64) -> String {
    let s = s.round() as u64;
    if s >= 3600 { format!("{}.{:02}.{:02}", s / 3600, s / 60 % 60, s % 60) } else { format!("{}.{:02}", s / 60, s % 60) }
}

/// Ile sekund filmu FFmpeg już zapisał.
fn czas_ffmpeg(l: &str) -> Option<f64> {
    let t = l.rsplit_once("time=")?.1.split_whitespace().next()?;
    t.split(':').try_fold(0.0, |s, x| Some(s * 60.0 + x.parse::<f64>().ok()?))
}

/// To, co mają wspólnego pojedynczy film i cała lista.
pub fn wspolne(c: &mut std::process::Command) {
    c.args(["--newline", "--progress", "--continue", "--no-mtime", "--windows-filenames", "--retries", "5", "--fragment-retries", "10", "--concurrent-fragments", "3"]);
    c.args(["--progress-template", "postprocess:HP|%(progress.postprocessor)s|%(progress.status)s"]);
}

/// Format, jakość, napisy, miniatura i nazwa pliku bez rozszerzenia.
pub fn format(c: &mut std::process::Command, o: &Opcje, nazwa: &str) {
    c.args(["-f", &o.selektor, "-o", &format!("{nazwa}.%(ext)s")]);
    if o.rodzaj == "dzwiek" {
        c.args(["-x", "--audio-format", &o.kontener, "--audio-quality", if o.jakosc.is_empty() { "0" } else { &o.jakosc }, "--embed-metadata"]);
        if o.miniatura {
            c.args(["--embed-thumbnail", "--convert-thumbnails", "jpg"]);
        }
        return;
    }
    // Fragment jest kodowany do H.264, więc zawsze pasuje do MP4.
    c.args(["--merge-output-format", if o.kontener == "webm" && o.do_.is_none() { "webm/mkv" } else { "mp4/mkv" }]);
    if let Some(n) = &o.napisy {
        match n.strip_prefix("auto:") {
            Some(a) => c.args(["--write-auto-subs", "--sub-langs", a]),
            None => c.args(["--write-subs", "--sub-langs", n]),
        };
        c.arg("--embed-subs");
    }
    if o.miniatura {
        c.args(["--write-thumbnail", "--convert-thumbnails", "jpg"]);
    }
}

pub fn wykonaj(p: &Praca, o: &Opcje) -> Result<Option<PathBuf>, String> {
    std::fs::create_dir_all(&o.folder).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    if o.rodzaj == "grafika" {
        return obrazy(p, o);
    }
    if !o.wpisy.is_empty() {
        return listy::wykonaj(p, o);
    }
    let mut c = ytdlp(&o.ciastka);
    wspolne(&mut c);
    c.args(["--progress-template", "download:HT|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(info.format_id)s"]);
    c.args(["--print", "after_move:HF|%(filepath)s"]);
    c.arg("-P").arg(&o.folder);
    let fragment = o.od.zip(o.do_).filter(|(a, b)| b > a);
    let jak = if o.nazwa.is_empty() || o.rodzaj == "dzwiek" { String::new() } else { format!(" [{}]", nazwa_pliku(&o.nazwa).replace('%', "")) };
    let kawalek = fragment.map_or(String::new(), |(a, b)| format!(" ({}-{})", zegar(a), zegar(b)));
    format(&mut c, o, &format!("%(title).130B{kawalek}{jak}"));
    if let Some((a, b)) = fragment {
        c.arg("--download-sections").arg(format!("*{a}-{b}"));
        // Krótki fragment zaczyna się dokładnie tam, gdzie trzeba, ale trzeba go zakodować od nowa. Długi za bardzo obciążyłby procesor.
        if b - a <= DOKLADNIE {
            c.args(["--force-keyframes-at-cuts", "--downloader-args", if o.rodzaj == "dzwiek" { "ffmpeg_o:-vn" } else { "ffmpeg_o:-c:v libx264 -preset veryfast -crf 19 -pix_fmt yuv420p -c:a aac -b:a 192k" }]);
        }
    }
    c.arg("--").arg(&o.url);
    let mut pr = proces::uruchom(&mut c).map_err(|_| "Nie udało się uruchomić yt-dlp".to_string())?;
    let (wy, bl) = (pr.dziecko.stdout.take().unwrap(), pr.dziecko.stderr.take().unwrap());
    p.proces(Some(pr.uchwyt()));
    let q = p.clone();
    let bledy = std::thread::spawn(move || {
        let mut s = String::new();
        // Fragment pobiera FFmpeg, a on o postępie pisze w jednej linii, którą ciągle nadpisuje.
        for l in BufReader::new(bl).split(b'\r').map_while(Result::ok) {
            let l = String::from_utf8_lossy(&l);
            match (fragment, czas_ffmpeg(&l)) {
                (Some((a, b)), Some(t)) => q.postep(t / (b - a) * 99.0, 0.0, None),
                _ => s.push_str("\n"),
            }
            s.push_str(&l);
        }
        s
    });
    let razem = (o.mb > 0.0).then_some(o.mb * 1e6);
    let (mut fmt, mut przed, mut ost, mut plik) = (String::new(), 0.0, 0.0, None);
    p.info(if fragment.is_some() { "Pobieram fragment" } else { "Łączę się z serwisem" });
    let mut poczatek = fragment.is_none();
    for l in BufReader::new(wy).lines().map_while(Result::ok) {
        if let Some(r) = l.strip_prefix("HT|") {
            let k: Vec<&str> = r.split('|').collect();
            let n = |i: usize| k.get(i).and_then(|v| v.parse::<f64>().ok());
            let (Some(jest), id) = (n(0), k.get(4).copied().unwrap_or("")) else { continue };
            if poczatek {
                p.info("");
                poczatek = false;
            }
            if id != fmt {
                przed += ost;
                fmt = id.to_string();
            }
            ost = jest;
            let ten = n(1).or(n(2)).unwrap_or(0.0);
            let cel = razem.unwrap_or(0.0).max(przed + ten);
            let v = n(3).unwrap_or(0.0);
            if cel > 0.0 {
                p.rozmiar(cel / 1e6);
                p.postep((przed + jest) / cel * 99.0, v / 1e6, (v > 0.0).then(|| ((cel - przed - jest).max(0.0) / v) as u64));
            }
        } else if let Some(r) = l.strip_prefix("HP|") {
            p.info(match r.split('|').next().unwrap_or("") {
                "Merger" => "Łączę obraz z dźwiękiem",
                "ExtractAudio" => "Zapisuję dźwięk",
                "EmbedSubtitle" => "Dodaję napisy",
                _ => "Kończę zapis",
            });
        } else if let Some(r) = l.strip_prefix("HF|") {
            plik = Some(PathBuf::from(r));
        }
    }
    let ok = pr.dziecko.wait().map(|s| s.success()).unwrap_or(false);
    let e = bledy.join().unwrap_or_default();
    p.proces(None);
    if let (Some(_), None) = (&plik, fragment) {
        listy::zapamietaj(&o.url, &o.rodzaj);
    }
    match (ok, plik) {
        (true, Some(f)) if f.exists() => Ok(Some(f)),
        (_, Some(f)) if f.exists() => Ok(Some(f)),
        _ => {
            let e = ostatni_blad(&e);
            // Po wstrzymaniu albo usunięciu z kolejki to nie jest błąd.
            if p.trwa() {
                dziennik::zapisz("yt-dlp", &e);
            }
            Err(blad_pl(&e))
        }
    }
}

fn obrazy(p: &Praca, o: &Opcje) -> Result<Option<PathBuf>, String> {
    let ile = o.adresy.len().max(1) as f64;
    let mut pierwszy = None;
    for (i, a) in o.adresy.iter().enumerate() {
        let baza = nazwa_pliku(&o.nazwa);
        let n = if o.adresy.len() > 1 { format!("{baza} {}", i + 1) } else { baza };
        let tmp = o.folder.join(format!("{n}.pobierany"));
        http::plik(a, &tmp, Some(http::UA_PRZEGLADARKA), |jest, raz| {
            p.postep((i as f64 + raz.map_or(0.5, |r| jest as f64 / r as f64)) / ile * 100.0, 0.0, None);
            p.trwa()
        })?;
        let cel = wolna(o.folder.join(format!("{n}.{}", rozszerzenie(&tmp))));
        std::fs::rename(&tmp, &cel).map_err(|_| "Nie można zapisać pliku".to_string())?;
        pierwszy.get_or_insert(cel);
    }
    Ok(pierwszy)
}

fn rozszerzenie(p: &Path) -> &'static str {
    let mut b = [0u8; 16];
    let _ = std::fs::File::open(p).and_then(|mut f| f.read(&mut b));
    match &b {
        [0x89, b'P', b'N', b'G', ..] => "png",
        [b'G', b'I', b'F', ..] => "gif",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => "webp",
        [_, _, _, _, b'f', b't', b'y', b'p', b'a', b'v', ..] => "avif",
        _ => "jpg",
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn nazwy() {
        assert_eq!(nazwa_pliku("Zorza: nad / Bałtykiem?"), "Zorza nad Bałtykiem");
        assert_eq!(nazwa_pliku("nul"), "plik nul");
        assert_eq!(nazwa_pliku("..."), "plik");
    }

    #[test]
    fn fragmenty() {
        assert_eq!((zegar(65.0), zegar(3725.0)), ("1.05".into(), "1.02.05".into()));
        assert_eq!(czas_ffmpeg("frame=  121 q=-1.0 size= 649kB time=00:01:04.50 bitrate=1111kbits/s"), Some(64.5));
        assert_eq!(czas_ffmpeg("time=N/A bitrate"), None);
    }

    #[test]
    fn bledy() {
        assert!(blad_pl("ERROR: [youtube] abc: Sign in to confirm your age").contains("wiekowe"));
        assert!(blad_pl("ERROR: Unsupported URL: https://a.b").starts_with("Nie znaleziono tu"));
        assert!(blad_pl("ERROR: [x] 1: Coś dziwnego").starts_with("Nie udało się: "));
    }

    #[test]
    fn jakosci() {
        let j = json!({"title": "T", "extractor_key": "Youtube", "duration": 100, "formats": [
            {"format_id": "a", "vcodec": "none", "acodec": "mp4a.40.2", "ext": "m4a", "filesize": 1_600_000},
            {"format_id": "b", "vcodec": "avc1.64", "acodec": "none", "ext": "mp4", "width": 1920, "height": 1080, "filesize": 20_000_000},
            {"format_id": "c", "vcodec": "vp9", "acodec": "none", "ext": "webm", "width": 2560, "height": 1440, "filesize": 50_000_000},
            {"format_id": "d", "vcodec": "avc1.4d", "acodec": "mp4a", "ext": "mp4", "width": 1280, "height": 720, "tbr": 800}],
            "subtitles": {"en": [], "pl": []}});
        let o = opis(&j, "u");
        assert_eq!(o["wideo"][0]["t"], "1440p, WebM");
        assert_eq!(o["wideo"][1]["t"], "1080p, MP4");
        assert!((o["wideo"][1]["mb"].as_f64().unwrap() - 21.6).abs() < 0.01);
        assert!((o["wideo"][2]["mb"].as_f64().unwrap() - 10.0).abs() < 0.01);
        assert_eq!(o["napisy"], "pl");
        assert_eq!(o["serwis"], "YouTube");
    }

    #[test]
    fn rozmiar_jak_wybor_ytdlp() {
        // Prawdziwe formaty jednego filmu z YouTube. Dawniej 360p miało tu 96 MB, a plik ma 30 MB.
        let hls = |id: &str, h: u32, tbr: f64| json!({"format_id": id, "vcodec": "avc1.4D401E", "acodec": "none", "ext": "mp4", "protocol": "m3u8_native", "width": h * 16 / 9, "height": h, "tbr": tbr});
        let plik = |id: &str, h: u32, b: u64| json!({"format_id": id, "vcodec": "avc1.4D401E", "acodec": "none", "ext": "mp4", "protocol": "https", "width": h * 16 / 9, "height": h, "filesize": b});
        let dzwiek = |id: &str, ext: &str, b: u64| json!({"format_id": id, "vcodec": "none", "acodec": "x", "ext": ext, "protocol": "https", "filesize": b});
        let osiem = json!({"format_id": "18", "vcodec": "avc1.42001E", "acodec": "mp4a.40.2", "ext": "mp4", "protocol": "https", "width": 640, "height": 360, "filesize_approx": 30_076_497});
        let mb = |f: Vec<Value>| opis(&json!({"title": "T", "extractor_key": "Youtube", "duration": 635, "formats": f}), "u")["wideo"].as_array().unwrap().iter().map(|w| w["mb"].as_f64().unwrap().round()).collect::<Vec<_>>();
        let (a, b) = (dzwiek("140", "m4a", 10_271_496), dzwiek("258", "m4a", 30_767_611));
        assert_eq!(mb(vec![a.clone(), b, hls("230", 360, 818.057), plik("134", 360, 19_844_234), osiem, hls("231", 480, 1323.351), plik("135", 480, 32_178_329)]), [63.0, 30.0]);
        // Gdy ostatni jest strumień HLS, liczy się plik z tym samym obrazem, a bez niego to, co podaje serwis.
        assert_eq!(mb(vec![a.clone(), plik("134", 360, 19_844_234), hls("230", 360, 818.057)]), [30.0]);
        assert_eq!(mb(vec![a, hls("230", 360, 818.057)]), [75.0]);
    }

    #[test]
    fn jeden_plik() {
        let o = opis(&json!({"title": "krolik", "url": "https://a.pl/k.mp4", "ext": "mp4", "video_ext": "mp4", "audio_ext": "none", "extractor_key": "Generic"}), "u");
        assert_eq!(o["wideo"][0]["sel"], "bv*+ba/b");
        assert_eq!(o["dzwiek"].as_array().unwrap().len(), 4);
        let o = opis(&json!({"title": "audycja", "url": "https://a.pl/k.mp3", "ext": "mp3", "vcodec": "none", "video_ext": "none", "extractor_key": "Generic"}), "u");
        assert!(o["wideo"].as_array().unwrap().is_empty());
        assert_eq!(o["dzwiek"].as_array().unwrap().len(), 4);
    }

    #[test]
    fn pionowe() {
        let j = json!({"title": "T", "extractor_key": "TikTok", "formats": [{"format_id": "h", "vcodec": "h264", "acodec": "aac", "ext": "mp4", "width": 1080, "height": 1920, "filesize": 9_000_000}]});
        let o = opis(&j, "u");
        assert_eq!(o["wideo"][0]["t"], "1080p, MP4");
        assert!(o["wideo"][0]["sel"].as_str().unwrap().contains("width<=1082"));
    }
}
