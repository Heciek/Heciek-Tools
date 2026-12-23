//! Konwersja i montaż przez FFmpeg.
use crate::{pobieranie::wolna, proces, skladniki, zadania::Praca};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

#[derive(Deserialize, Clone, Debug)]
pub struct Konwersja {
    pub plik: PathBuf,
    pub format: String,
    /// 0 mały plik, 1 zalecana, 2 najwyższa
    pub jakosc: usize,
    pub folder: Option<PathBuf>,
    pub gpu: bool,
    pub usun: bool,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Klip {
    pub plik: PathBuf,
    pub a: f64,
    pub b: f64,
    pub v: f64,
    /// Tempo: 2 to dwa razy szybciej.
    pub sp: f64,
    /// Od tyłu.
    pub rv: bool,
    /// Ćwierćobroty w prawo, a po nich odbicia.
    pub ob: u8,
    pub fh: bool,
    pub fv: bool,
    /// Dźwięk klipu został oddzielony i leży na osobnej ścieżce.
    pub od: bool,
    /// Która ścieżka dźwięku z pliku.
    pub st: usize,
    /// Tylko ścieżki dźwięku: miejsce na osi czasu.
    pub t: f64,
}

impl Default for Klip {
    fn default() -> Self {
        Self { plik: PathBuf::new(), a: 0.0, b: 0.0, v: 100.0, sp: 1.0, rv: false, ob: 0, fh: false, fv: false, od: false, st: 0, t: 0.0 }
    }
}

impl Klip {
    fn tempo(&self) -> f64 {
        if self.sp.is_finite() { self.sp.clamp(0.25, 4.0) } else { 1.0 }
    }
    /// Długość na osi czasu.
    fn dl(&self) -> f64 {
        (self.b - self.a) / self.tempo()
    }
    /// Klip, w którym zmieniło się najwyżej przycięcie i głośność.
    fn prosty(&self) -> bool {
        self.tempo() == 1.0 && !self.rv && self.ob % 4 == 0 && !self.fh && !self.fv && !self.od
    }
}

#[derive(Deserialize, Clone, Debug)]
pub struct Eksport {
    pub klipy: Vec<Klip>,
    /// Osobne ścieżki dźwięku, które grają razem z klipami.
    #[serde(default)]
    pub sciezki: Vec<Klip>,
    pub format: String,
    pub szybki: bool,
    pub plynnie: bool,
    pub folder: PathBuf,
    pub nazwa: String,
    pub gpu: bool,
    /// Gotowe ustawienia, na przykład dla TikToka. Bez nich wynik ma wymiary największego klipu.
    #[serde(default)]
    pub kadr: Option<Kadr>,
}

#[derive(Deserialize, Clone, Debug, Default)]
pub struct Kadr {
    /// Proporcje, na przykład 9 i 16. Zera zostawiają kształt nagrania.
    pub x: u32,
    pub y: u32,
    /// Granice krótszego boku w pikselach.
    pub min: u32,
    pub maks: u32,
    /// Co zrobić z nagraniem o innym kształcie: 0 przyciąć, 1 rozmyte tło, 2 czarne pasy.
    pub tryb: u8,
    /// Największy rozmiar pliku w MB. Zero to brak limitu.
    pub limit: f64,
    /// Jakość jak w konwersji, od 0 do 2.
    pub jakosc: usize,
}

impl Kadr {
    /// Wymiary wyniku dla największego klipu o wymiarach `w` × `h`.
    fn wymiary(&self, w: u32, h: u32) -> (u32, u32) {
        let r = |v: f64| ((v / 2.0).round() as u32 * 2).max(2);
        if self.x == 0 || self.y == 0 {
            let m = (self.maks.max(2) as f64 / w.min(h).max(1) as f64).min(1.0);
            return (r(w as f64 * m), r(h as f64 * m));
        }
        let k = [720, 1080, 1440, 2160].into_iter().find(|k| *k >= w.min(h)).unwrap_or(2160).clamp(self.min, self.maks.max(self.min)) as f64;
        let (x, y) = (self.x as f64, self.y as f64);
        (r(k * (x / y).max(1.0)), r(k * (y / x).max(1.0)))
    }

    /// Ile kb/s zostaje na obraz i na dźwięk, żeby plik zmieścił się w limicie. Zapas idzie na nagłówki pliku.
    fn przeplyw(&self, czas: f64) -> Option<(u32, u32)> {
        let razem = self.limit * 8000.0 * 0.95 / czas.max(0.5);
        let dzwiek = if razem >= 1500.0 { 160.0 } else if razem >= 600.0 { 96.0 } else { 64.0 };
        (razem - dzwiek >= 100.0).then_some(((razem - dzwiek).min(60_000.0) as u32, dzwiek as u32))
    }
}

#[derive(Serialize, Clone, Debug, Default, PartialEq)]
pub struct Info {
    pub czas: f64,
    pub szer: u32,
    pub wys: u32,
    pub kl: f64,
    pub wideo: Option<String>,
    pub dzwiek: Option<String>,
    /// Nazwy wszystkich ścieżek dźwięku. Pusta, gdy plik jej nie podaje.
    pub sciezki: Vec<String>,
}

pub fn info(p: &Path) -> Result<Info, String> {
    let o = proces::polecenie(skladniki::ffprobe())
        .args(["-v", "error", "-print_format", "json", "-show_format", "-show_streams"])
        .arg(p)
        .stdin(Stdio::null())
        .output()
        .map_err(|_| "Nie udało się uruchomić FFmpeg".to_string())?;
    let j: Value = serde_json::from_slice(&o.stdout).map_err(|_| "Nie udało się odczytać pliku".to_string())?;
    let mut i = Info { czas: j["format"]["duration"].as_str().and_then(|v| v.parse().ok()).unwrap_or(0.0), ..Default::default() };
    for s in j["streams"].as_array().unwrap_or(&vec![]) {
        let k = s["codec_name"].as_str().unwrap_or("").to_string();
        match s["codec_type"].as_str() {
            // Okładka płyty w pliku MP3 też jest strumieniem wideo, ale to nie film.
            Some("video") if i.wideo.is_none() && s["disposition"]["attached_pic"] != 1 => {
                i.szer = s["width"].as_u64().unwrap_or(0) as u32;
                i.wys = s["height"].as_u64().unwrap_or(0) as u32;
                let obr = s["side_data_list"].as_array().and_then(|a| a.iter().find_map(|x| x["rotation"].as_i64())).unwrap_or(0);
                if obr.abs() % 180 == 90 {
                    std::mem::swap(&mut i.szer, &mut i.wys);
                }
                i.kl = s["avg_frame_rate"].as_str().and_then(|r| r.split_once('/')).map_or(0.0, |(a, b)| a.parse::<f64>().unwrap_or(0.0) / b.parse::<f64>().unwrap_or(1.0).max(1.0));
                i.wideo = Some(k);
            }
            Some("audio") => {
                i.sciezki.push(s["tags"]["title"].as_str().unwrap_or("").trim().chars().take(40).collect());
                i.dzwiek.get_or_insert(k);
            }
            _ => {}
        }
    }
    if i.wideo.is_none() && i.dzwiek.is_none() {
        return Err("W tym pliku nie ma obrazu ani dźwięku".into());
    }
    Ok(i)
}

fn ff() -> Command {
    let mut c = proces::polecenie(skladniki::ffmpeg());
    c.args(["-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-nostats", "-progress", "pipe:1"]);
    c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    c
}

/// Uruchamia FFmpeg i przelicza jego komunikaty na postęp zadania.
fn biegnij(p: &Praca, mut c: Command, czas: f64, od: f64, ile: f64) -> Result<(), String> {
    let mut pr = proces::uruchom(&mut c).map_err(|_| "Nie udało się uruchomić FFmpeg".to_string())?;
    let (wy, bl) = (pr.dziecko.stdout.take().unwrap(), pr.dziecko.stderr.take().unwrap());
    p.proces(Some(pr.uchwyt()));
    let bledy = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = BufReader::new(bl).take(200_000).read_to_string(&mut s);
        s
    });
    let (mut jest, mut v) = (0.0f64, 0.0f64);
    for l in BufReader::new(wy).lines().map_while(Result::ok) {
        if let Some(t) = l.strip_prefix("out_time_us=") {
            jest = t.parse::<f64>().unwrap_or(0.0) / 1e6;
        } else if let Some(t) = l.strip_prefix("speed=") {
            v = t.trim().trim_end_matches('x').parse().unwrap_or(v);
        } else if l.starts_with("progress=") && czas > 0.0 {
            let u = (jest / czas).clamp(0.0, 1.0);
            p.postep(od + u * ile, v, (v > 0.0).then(|| ((czas - jest).max(0.0) / v) as u64));
        }
    }
    let ok = pr.dziecko.wait().map(|s| s.success()).unwrap_or(false);
    let e = bledy.join().unwrap_or_default();
    p.proces(None);
    if ok {
        return Ok(());
    }
    if !p.trwa() {
        return Err("przerwane".into());
    }
    crate::dziennik::zapisz("ffmpeg", &crate::dziennik::koniec_komunikatu(&e));
    let m = e.to_lowercase();
    Err(if m.contains("no space left") {
        "Brak miejsca na dysku".into()
    } else if m.contains("invalid data found") || m.contains("moov atom not found") {
        "Plik jest uszkodzony albo ma nieznany format".into()
    } else if m.contains("no such file") {
        "Nie znaleziono pliku źródłowego".into()
    } else if m.contains("permission denied") {
        "Nie można zapisać pliku w tym folderze".into()
    } else if m.contains("does not contain any stream") || m.contains("matches no streams") {
        "W tym pliku nie ma dźwięku".into()
    } else {
        format!("Nie udało się: {}", e.lines().last().unwrap_or("nieznany błąd").chars().take(120).collect::<String>())
    })
}

/// Sprawdza raz, czy karta graficzna umie zapisywać wideo, i zapamiętuje odpowiedź.
pub fn koder_gpu() -> Option<&'static str> {
    static K: OnceLock<Option<&'static str>> = OnceLock::new();
    *K.get_or_init(|| {
        ["h264_nvenc", "h264_qsv", "h264_amf"].into_iter().find(|k| {
            proces::polecenie(skladniki::ffmpeg())
                .args(["-hide_banner", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i", "color=black:s=320x240:d=0.2", "-c:v", k, "-f", "null", "-"])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status()
                .is_ok_and(|s| s.success())
        })
    })
}

fn wideo_h264(q: usize, gpu: bool) -> Vec<String> {
    let s = |l: &[&str]| l.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    let mut a = match gpu.then(koder_gpu).flatten() {
        Some("h264_nvenc") => s(&["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-b:v", "0", "-cq", ["31", "25", "19"][q]]),
        Some("h264_qsv") => s(&["-c:v", "h264_qsv", "-global_quality", ["30", "25", "20"][q]]),
        Some("h264_amf") => s(&["-c:v", "h264_amf", "-rc", "cqp", "-qp_i", ["29", "24", "19"][q], "-qp_p", ["31", "26", "21"][q]]),
        _ => s(&["-c:v", "libx264", "-preset", ["fast", "medium", "medium"][q], "-crf", ["28", "22", "17"][q]]),
    };
    a.extend(s(&["-pix_fmt", "yuv420p"]));
    a
}

/// Obraz, który nie przekroczy podanej średniej. Krótki film i tak bierze tylko tyle, ile potrzebuje do dobrej jakości.
fn wideo_z_limitem(kbs: u32, gpu: bool) -> Vec<String> {
    let k = |m: f64| format!("{}k", (kbs as f64 * m) as u32);
    let mut a: Vec<String> = match gpu.then(koder_gpu).flatten() {
        Some("h264_nvenc") => ["-c:v", "h264_nvenc", "-preset", "p5", "-rc", "vbr", "-cq", "22", "-b:v"].iter().map(|x| x.to_string()).chain([k(1.0), "-maxrate".into(), k(1.0)]).collect(),
        Some("h264_qsv") => ["-c:v", "h264_qsv", "-b:v"].iter().map(|x| x.to_string()).chain([k(0.95), "-maxrate".into(), k(1.2)]).collect(),
        Some("h264_amf") => ["-c:v", "h264_amf", "-rc", "vbr_peak", "-b:v"].iter().map(|x| x.to_string()).chain([k(0.95), "-maxrate".into(), k(1.2)]).collect(),
        _ => ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-maxrate"].iter().map(|x| x.to_string()).chain([k(1.0)]).collect(),
    };
    a.extend(["-bufsize".into(), k(2.0), "-pix_fmt".into(), "yuv420p".into()]);
    a
}

/// Argumenty dźwięku dla formatu i jakości.
fn dzwiek(f: &str, q: usize) -> Vec<String> {
    let l: &[&str] = match f {
        "mp3" => &["-c:a", "libmp3lame", "-b:a", ["128k", "192k", "320k"][q]],
        "flac" => &["-c:a", "flac"],
        "wav" => &["-c:a", "pcm_s16le"],
        "webm" => &["-c:a", "libopus", "-b:a", ["96k", "128k", "192k"][q]],
        _ => &["-c:a", "aac", "-b:a", ["96k", "160k", "256k"][q]],
    };
    l.iter().map(|x| x.to_string()).collect()
}

fn vp9(q: usize) -> Vec<String> {
    ["-c:v", "libvpx-vp9", "-b:v", "0", "-crf", ["38", "32", "25"][q], "-row-mt", "1", "-deadline", "good", "-cpu-used", ["5", "4", "3"][q], "-pix_fmt", "yuv420p"].iter().map(|x| x.to_string()).collect()
}

pub fn konwertuj(p: &Praca, o: &Konwersja) -> Result<Option<PathBuf>, String> {
    if !o.plik.exists() {
        return Err("Nie znaleziono pliku źródłowego".into());
    }
    let q = o.jakosc.min(2);
    let f = o.format.to_lowercase();
    let folder = o.folder.clone().unwrap_or_else(|| o.plik.parent().unwrap_or(Path::new(".")).to_path_buf());
    std::fs::create_dir_all(&folder).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    let cel = wolna(folder.join(format!("{}.{f}", o.plik.file_stem().unwrap_or_default().to_string_lossy())));
    let tmp = cel.with_extension(format!("tworzony.{f}"));
    let r = if matches!(f.as_str(), "webp" | "jpg" | "png" | "avif") { obraz(p, o, &f, q, &tmp) } else { media(p, o, &f, q, &tmp) };
    if let Err(e) = r {
        let _ = std::fs::remove_file(&tmp);
        return Err(e);
    }
    std::fs::rename(&tmp, &cel).map_err(|_| "Nie można zapisać pliku".to_string())?;
    if o.usun && cel != o.plik {
        crate::system::do_kosza(&o.plik);
    }
    Ok(Some(cel))
}

fn media(p: &Praca, o: &Konwersja, f: &str, q: usize, tmp: &Path) -> Result<(), String> {
    let i = info(&o.plik)?;
    let mut c = ff();
    if f == "gif" {
        let (kl, sz) = [(10, 420), (15, 600), (20, 800)][q];
        c.arg("-i").arg(&o.plik).args(["-filter_complex", &format!("[0:v]fps={kl},scale='min({sz},iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4"), "-an", "-loop", "0"]);
        c.arg(tmp);
        return biegnij(p, c, i.czas, 0.0, 100.0);
    }
    if matches!(f, "mp3" | "m4a" | "flac" | "wav") {
        if i.dzwiek.is_none() {
            return Err("W tym pliku nie ma dźwięku".into());
        }
        c.arg("-i").arg(&o.plik).args(["-vn", "-map", "0:a:0", "-map_metadata", "0"]).args(dzwiek(f, q));
        // Stratne nagranie nie zyska na 24 bitach, a plik byłby ponad dwa razy większy.
        if f == "flac" && matches!(i.dzwiek.as_deref(), Some("mp3" | "aac" | "opus" | "vorbis" | "ac3" | "eac3" | "wmav2")) {
            c.args(["-sample_fmt", "s16"]);
        }
        c.arg(tmp);
        return biegnij(p, c, i.czas, 0.0, 100.0);
    }
    if i.wideo.is_none() {
        return Err("W tym pliku nie ma obrazu".into());
    }
    c.arg("-i").arg(&o.plik).args(["-map", "0:v:0", "-map", "0:a:0?", "-map_metadata", "0"]);
    if f == "webm" {
        c.args(vp9(q)).args(dzwiek("webm", q));
    } else {
        // Przy najwyższej jakości ten sam obraz trafia do nowego pliku bez straty i w kilka sekund.
        let bez_zmian = q == 2 && i.wideo.as_deref() == Some("h264");
        if bez_zmian {
            c.args(["-c:v", "copy"]);
        } else {
            c.args(["-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2"]).args(wideo_h264(q, o.gpu));
        }
        if bez_zmian && i.dzwiek.as_deref() == Some("aac") {
            c.args(["-c:a", "copy"]);
        } else {
            c.args(dzwiek("m4a", q));
        }
        if f == "mp4" {
            c.args(["-movflags", "+faststart"]);
        }
    }
    c.arg(tmp);
    biegnij(p, c, i.czas, 0.0, 100.0)
}

fn obraz(p: &Praca, o: &Konwersja, f: &str, q: usize, tmp: &Path) -> Result<(), String> {
    // JPG nie zna przezroczystości, więc puste miejsca dostają białe tło.
    if f == "jpg" || f == "png" {
        if let Ok(i) = image::open(&o.plik) {
            p.postep(40.0, 0.0, None);
            let w = if f == "png" {
                i.save_with_format(tmp, image::ImageFormat::Png)
            } else {
                let mut r = i.to_rgba8();
                for x in r.pixels_mut() {
                    let a = x.0[3] as u32;
                    for k in 0..3 {
                        x.0[k] = ((x.0[k] as u32 * a + 255 * (255 - a)) / 255) as u8;
                    }
                    x.0[3] = 255;
                }
                let g = std::fs::File::create(tmp).map_err(|_| "Nie można zapisać pliku w tym folderze".to_string())?;
                image::DynamicImage::ImageRgba8(r).to_rgb8().write_with_encoder(image::codecs::jpeg::JpegEncoder::new_with_quality(std::io::BufWriter::new(g), [60, 84, 95][q]))
            };
            return w.map_err(|_| "Nie udało się zapisać obrazu".to_string());
        }
    }
    let mut c = ff();
    c.arg("-i").arg(&o.plik).args(["-map", "0:v:0", "-frames:v", "1", "-map_metadata", "0"]);
    match f {
        "webp" => c.args(["-c:v", "libwebp", "-quality", ["60", "82", "95"][q]]),
        "avif" => c.args(["-c:v", "libaom-av1", "-still-picture", "1", "-cpu-used", "6", "-crf", ["40", "28", "18"][q], "-pix_fmt", "yuv420p"]),
        "jpg" => c.args(["-q:v", ["8", "4", "2"][q], "-update", "1"]),
        _ => c.args(["-update", "1"]),
    };
    c.arg(tmp);
    biegnij(p, c, 0.0, 0.0, 100.0)
}

/* ---------- montaż ---------- */

pub fn eksportuj(p: &Praca, o: &Eksport) -> Result<Option<PathBuf>, String> {
    let f = o.format.to_lowercase();
    let audio = matches!(f.as_str(), "mp3" | "m4a" | "wav");
    std::fs::create_dir_all(&o.folder).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    let czytaj = |k: &Klip| info(&k.plik).map_err(|e| format!("{}: {e}", k.plik.file_name().unwrap_or_default().to_string_lossy()));
    let infa = o.klipy.iter().map(czytaj).collect::<Result<Vec<_>, _>>()?;
    for k in &o.sciezki {
        if czytaj(k)?.sciezki.len() <= k.st {
            return Err("W tym pliku nie ma dźwięku".into());
        }
    }
    if audio && o.sciezki.is_empty() && infa.iter().all(|i| i.dzwiek.is_none()) {
        return Err("W tych klipach nie ma dźwięku".into());
    }
    if !audio && o.klipy.is_empty() {
        return Err("W tym montażu nie ma obrazu".into());
    }
    let cel = wolna(o.folder.join(format!("{}.{f}", o.nazwa)));
    let tmp = cel.with_extension(format!("tworzony.{f}"));
    let te_same = infa.windows(2).all(|w| (w[0].szer, w[0].wys, &w[0].wideo, &w[0].dzwiek) == (w[1].szer, w[1].wys, &w[1].wideo, &w[1].dzwiek));
    let kodek_ok = infa.iter().all(|i| match f.as_str() {
        "webm" => matches!(i.wideo.as_deref(), Some("vp8" | "vp9" | "av1")),
        "mp4" => matches!(i.wideo.as_deref(), Some("h264" | "hevc" | "av1" | "mpeg4")),
        _ => true,
    });
    let proste = o.sciezki.is_empty() && o.klipy.iter().all(Klip::prosty);
    let r = if o.szybki && o.kadr.is_none() && !audio && te_same && kodek_ok && proste { szybko(p, o, &infa, &f, &tmp) } else { dokladnie(p, o, &infa, &f, audio, &tmp) };
    if let Err(e) = r {
        let _ = std::fs::remove_file(&tmp);
        return Err(e);
    }
    std::fs::rename(&tmp, &cel).map_err(|_| "Nie można zapisać pliku".to_string())?;
    Ok(Some(cel))
}

fn razem(o: &Eksport) -> f64 {
    o.sciezki.iter().map(|k| k.t + k.dl()).fold(o.klipy.iter().map(Klip::dl).sum(), f64::max)
}

/// Bez ponownego kodowania obrazu: części wycięte osobno i sklejone.
fn szybko(p: &Praca, o: &Eksport, infa: &[Info], f: &str, tmp: &Path) -> Result<(), String> {
    let kat = std::env::temp_dir().join(format!("heciek-montaz-{}-{}", std::process::id(), p.id));
    std::fs::create_dir_all(&kat).map_err(|e| e.to_string())?;
    let w = (|| {
        let (r, mut od, mut lista) = (razem(o), 0.0, String::new());
        for (n, k) in o.klipy.iter().enumerate() {
            let d = k.b - k.a;
            let cz = kat.join(format!("{n}.mkv"));
            let mut c = ff();
            c.args(["-ss", &format!("{:.3}", k.a), "-t", &format!("{d:.3}"), "-i"]).arg(&k.plik).args(["-map", "0:v:0", "-map", "0:a:0?", "-c:v", "copy"]);
            let fl = filtr_dzwieku(k, o.plynnie && n == 0, o.plynnie && n + 1 == o.klipy.len());
            if fl.is_empty() || infa[n].dzwiek.is_none() {
                c.args(["-c:a", "copy"]);
            } else {
                c.args(["-af", &fl]).args(dzwiek(f, 1));
            }
            c.args(["-avoid_negative_ts", "make_zero"]).arg(&cz);
            biegnij(p, c, d, od, d / r * 80.0)?;
            od += d / r * 80.0;
            lista += &format!("file '{}'\n", cz.to_string_lossy().replace('\\', "/").replace('\'', r"'\''"));
        }
        let l = kat.join("lista.txt");
        std::fs::write(&l, lista).map_err(|e| e.to_string())?;
        let mut c = ff();
        c.args(["-f", "concat", "-safe", "0", "-i"]).arg(l).args(["-c", "copy"]);
        if f == "mp4" {
            c.args(["-movflags", "+faststart"]);
        }
        c.arg(tmp);
        biegnij(p, c, r, 80.0, 20.0)
    })();
    // Folder tymczasowy tworzy wyłącznie ta funkcja, więc kasujemy tylko własne pliki.
    for n in 0..o.klipy.len() {
        let _ = std::fs::remove_file(kat.join(format!("{n}.mkv")));
    }
    let _ = std::fs::remove_file(kat.join("lista.txt"));
    let _ = std::fs::remove_dir(&kat);
    w
}

fn filtr_dzwieku(k: &Klip, wejscie: bool, zejscie: bool) -> String {
    let (d, mut l) = (k.b - k.a, vec![]);
    if (k.v - 100.0).abs() > 0.5 {
        l.push(format!("volume={:.3}", k.v / 100.0));
    }
    let t = (d / 3.0).min(0.8);
    if wejscie {
        l.push(format!("afade=t=in:d={t:.2}"));
    }
    if zejscie {
        l.push(format!("afade=t=out:st={:.3}:d={t:.2}", d - t));
    }
    l.join(",")
}

/// Folder na pliki robocze. Znika razem z zawartością, także po błędzie.
struct Robocze(PathBuf);

impl Robocze {
    fn nowe() -> Result<Self, String> {
        static NR: AtomicU64 = AtomicU64::new(0);
        let k = std::env::temp_dir().join(format!("heciek-odtylu-{}-{}", std::process::id(), NR.fetch_add(1, Ordering::Relaxed)));
        std::fs::create_dir_all(&k).map_err(|_| "Nie można zapisać plików roboczych".to_string())?;
        Ok(Self(k))
    }
}

impl Drop for Robocze {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// Uruchamia FFmpeg. Kolejne liczby: czas materiału, początek i udział tego kroku w całości, od 0 do 1.
type Bieg<'a> = dyn FnMut(Command, f64, f64, f64) -> Result<(), String> + 'a;

struct OdTylu<'a> {
    plik: &'a Path,
    a: f64,
    d: f64,
    szer: u32,
    wys: u32,
    kl: f64,
    /// Jakość wyniku w skali x264.
    crf: &'a str,
    watki: &'a str,
}

/// Obraz od tyłu. Filtr `reverse` trzyma wszystkie klatki w pamięci, więc film idzie kawałkami, które mają najwyżej 250 MB,
/// a potem kawałki układają się w odwrotnej kolejności. Zwraca listę dla `-f concat`.
fn obraz_od_tylu(o: &OdTylu, kat: &Path, znak: &str, bieg: &mut Bieg) -> Result<PathBuf, String> {
    let klatka = (o.szer * o.wys) as f64 * 1.5;
    let n = (250e6 / klatka).clamp(8.0, 600.0) as u32;
    let koder = |c: &mut Command, crf: &str| {
        c.args(["-an", "-c:v", "libx264", "-preset", "ultrafast", "-crf", crf, "-bf", "0", "-pix_fmt", "yuv420p", "-threads", o.watki]);
    };
    let mut c = ff();
    c.args(["-threads", o.watki, "-ss", &format!("{:.3}", o.a), "-t", &format!("{:.3}", o.d), "-i"]).arg(o.plik);
    c.args(["-map", "0:v:0", "-vf", &format!("setpts=PTS-STARTPTS,scale={}:{},setsar=1,fps={:.3}", o.szer, o.wys, o.kl)]);
    koder(&mut c, "12");
    // Klatka kluczowa co n klatek i cięcie na każdej z nich daje kawałki równe co do klatki.
    c.args(["-g", &n.to_string(), "-keyint_min", &n.to_string(), "-sc_threshold", "0", "-f", "segment", "-segment_time", "0.001", "-segment_format", "mp4", "-reset_timestamps", "1"]);
    c.arg(kat.join(format!("{znak}-p%06d.mp4")));
    bieg(c, o.d, 0.0, 0.5)?;
    let ile = (0..).take_while(|i| kat.join(format!("{znak}-p{i:06}.mp4")).exists()).count();
    if ile == 0 {
        return Err("W tym fragmencie nie ma obrazu".into());
    }
    let mut lista = String::new();
    for (nr, i) in (0..ile).rev().enumerate() {
        let (z, w) = (kat.join(format!("{znak}-p{i:06}.mp4")), format!("{znak}-w{nr:06}.mp4"));
        let d = info(&z)?.czas;
        let mut c = ff();
        c.args(["-threads", o.watki, "-i"]).arg(&z).args(["-vf", &format!("reverse,setpts=N/({:.3}*TB)", o.kl)]);
        koder(&mut c, o.crf);
        c.args(["-g", "30"]).arg(kat.join(&w));
        bieg(c, d, 0.5 + 0.5 * nr as f64 / ile as f64, 0.5 / ile as f64)?;
        let _ = std::fs::remove_file(&z);
        lista += &format!("file '{w}'\nduration {d:.6}\n");
    }
    let l = kat.join(format!("{znak}.txt"));
    std::fs::write(&l, lista).map_err(|_| "Brak miejsca na dysku".to_string())?;
    Ok(l)
}

/// Surowe próbki, na których pracuje odwracanie dźwięku: 48 kHz, stereo, 16 bitów.
const PCM: [&str; 6] = ["-f", "s16le", "-ar", "48000", "-ac", "2"];

/// Dźwięk od tyłu, dokładnie tak długi jak fragment, żeby zgadzał się z obrazem. Pamięci zużywa 1 MB bez względu na długość.
fn dzwiek_od_tylu(plik: &Path, st: usize, a: f64, d: f64, kat: &Path, znak: &str, bieg: &mut Bieg) -> Result<PathBuf, String> {
    let (prosto, tyl) = (kat.join(format!("{znak}-prosto.pcm")), kat.join(format!("{znak}.pcm")));
    let mut c = ff();
    c.args(["-ss", &format!("{a:.3}"), "-t", &format!("{d:.3}"), "-i"]).arg(plik);
    c.args(["-map", &format!("0:a:{st}"), "-af", &format!("aresample=48000:async=1:first_pts=0,apad,atrim=0:{d:.3}")]).args(PCM).arg(&prosto);
    bieg(c, d, 0.0, 1.0)?;
    let z = |_| "Brak miejsca na dysku".to_string();
    let mut we = std::fs::File::open(&prosto).map_err(z)?;
    let mut wy = std::io::BufWriter::new(std::fs::File::create(&tyl).map_err(z)?);
    let mut zostalo = we.metadata().map_err(z)?.len() / 4 * 4;
    let mut b = vec![0u8; 1 << 20];
    while zostalo > 0 {
        let n = zostalo.min(b.len() as u64);
        zostalo -= n;
        we.seek(SeekFrom::Start(zostalo)).map_err(z)?;
        we.read_exact(&mut b[..n as usize]).map_err(z)?;
        for x in b[..n as usize].rchunks_exact(4) {
            wy.write_all(x).map_err(z)?;
        }
    }
    wy.flush().map_err(z)?;
    let _ = std::fs::remove_file(&prosto);
    Ok(tyl)
}

/// Tempo bez zmiany wysokości głosu. Jeden filtr zwalnia najwyżej dwa razy.
fn filtr_tempa(sp: f64) -> String {
    if sp == 1.0 {
        String::new()
    } else if sp < 0.5 {
        format!(",atempo=0.5,atempo={:.4}", sp / 0.5)
    } else {
        format!(",atempo={sp:.4}")
    }
}

fn filtr_obrotu(ob: u8, fh: bool, fv: bool) -> String {
    let mut f = ["", "transpose=1,", "hflip,vflip,", "transpose=2,"][ob as usize % 4].to_string();
    if fh {
        f += "hflip,";
    }
    if fv {
        f += "vflip,";
    }
    f
}

fn dokladnie(p: &Praca, o: &Eksport, infa: &[Info], f: &str, audio: bool, tmp: &Path) -> Result<(), String> {
    let wymiar = |i: &Info, k: &Klip| if k.ob % 2 == 1 { (i.wys, i.szer) } else { (i.szer, i.wys) };
    let (w, h) = infa.iter().zip(&o.klipy).filter(|(i, _)| i.wideo.is_some()).map(|(i, k)| wymiar(i, k)).max_by_key(|(w, h)| w * h).map_or((1280, 720), |(w, h)| ((w.max(2) / 2) * 2, (h.max(2) / 2) * 2));
    let kl = infa.iter().map(|i| i.kl).fold(0.0, f64::max);
    let kl = if (10.0..=61.0).contains(&kl) { kl } else { 30.0 };
    let (n, calosc) = (o.klipy.len(), razem(o));
    let kadr = o.kadr.as_ref().filter(|_| !audio);
    let (w, h) = kadr.map_or((w, h), |k| k.wymiary(w, h));
    let limit = kadr.filter(|k| k.limit > 0.0);
    let mut przeplyw = match limit {
        Some(k) => Some(k.przeplyw(calosc).ok_or("Ten montaż jest za długi na ten limit rozmiaru")?),
        None => None,
    };
    // Mały plik lepiej wygląda z połową klatek niż z plamami na każdej.
    let kl = if limit.is_some() && w.min(h) <= 540 && kl > 31.0 { kl / 2.0 } else { kl };

    // Najpierw to, co ma iść od tyłu, a na końcu całość. Przygotowanie zajmuje połowę paska postępu.
    let kat = Robocze::nowe()?;
    let tyl: f64 = o.klipy.iter().zip(infa).filter(|(k, i)| k.rv && !audio && i.wideo.is_some()).map(|(k, _)| k.b - k.a).sum();
    let (przyg, mut zrobione) = (if tyl > 0.0 { 50.0 } else { 0.0 }, 0.0);
    let (mut c, mut wejsc) = (ff(), 0usize);
    let mut numer = || {
        wejsc += 1;
        wejsc - 1
    };
    let wytnij = |c: &mut Command, k: &Klip| {
        c.args(["-ss", &format!("{:.3}", k.a), "-t", &format!("{:.3}", k.b - k.a), "-i"]).arg(&k.plik);
    };
    // Numer wejścia i jego ścieżki dźwięku.
    let glos = |c: &mut Command, k: &Klip, znak: &str, gotowe: Option<usize>, numer: &mut dyn FnMut() -> usize| -> Result<String, String> {
        if k.rv {
            let q = dzwiek_od_tylu(&k.plik, k.st, k.a, k.b - k.a, &kat.0, znak, &mut |c, _, _, _| biegnij(p, c, 0.0, 0.0, 0.0))?;
            c.args(PCM).arg("-i").arg(q);
            return Ok(format!("{}:a:0", numer()));
        }
        let i = gotowe.unwrap_or_else(|| {
            wytnij(c, k);
            numer()
        });
        Ok(format!("{i}:a:{}", k.st))
    };

    let (mut fc, mut lacz) = (String::new(), String::new());
    for (i, k) in o.klipy.iter().enumerate() {
        let (d, sp) = (k.dl(), k.tempo());
        let mut wspolne = None;
        if !audio {
            if infa[i].wideo.is_some() {
                let (nr, czas) = if k.rv {
                    let (od, ile) = (zrobione, (k.b - k.a) / tyl * przyg);
                    let t = OdTylu { plik: &k.plik, a: k.a, d: k.b - k.a, szer: (infa[i].szer.max(2) / 2) * 2, wys: (infa[i].wys.max(2) / 2) * 2, kl, crf: "12", watki: "0" };
                    let l = obraz_od_tylu(&t, &kat.0, &format!("k{i}"), &mut |c, d, x, u| biegnij(p, c, d, od + x * ile, u * ile))?;
                    zrobione += ile;
                    c.args(["-f", "concat", "-safe", "0", "-i"]).arg(l);
                    (numer(), format!("N/({kl:.3}*TB)"))
                } else {
                    wytnij(&mut c, k);
                    let nr = numer();
                    wspolne = Some(nr);
                    (nr, "(PTS-STARTPTS)".to_string())
                };
                let tempo = if sp == 1.0 { String::new() } else { format!("/{sp:.4}") };
                // Ostatnia klatka trzyma się do końca klipu, bo przy zmianie tempa obraz bywa o ułamek sekundy krótszy od dźwięku.
                let dopelnij = if k.prosty() { String::new() } else { format!(",tpad=stop_mode=clone:stop_duration=1,trim=0:{d:.3}") };
                let obrot = filtr_obrotu(k.ob, k.fh, k.fv);
                let (kw, kh) = wymiar(&infa[i], k);
                // Różnicy kształtu poniżej 1% nie widać, więc nie warto dla niej liczyć tła.
                let inny = (kw as f64 / kh.max(1) as f64 / (w as f64 / h as f64) - 1.0).abs() > 0.01;
                let koniec = format!("setsar=1,fps={kl:.3},format=yuv420p{dopelnij}[v{i}];");
                let srodek = format!("scale={w}:{h}:force_original_aspect_ratio=decrease");
                fc += &match kadr.filter(|k| inny && k.x > 0).map(|k| k.tryb) {
                    Some(0) => format!("[{nr}:v:0]setpts={czas}{tempo},{obrot}scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},{koniec}"),
                    // Tło rozmywa się w ósmej części rozmiaru, bo szczegółów i tak nie widać, a liczy się wielokrotnie szybciej.
                    Some(1) => {
                        let (mw, mh) = ((w / 16 * 2).max(2), (h / 16 * 2).max(2));
                        format!("[{nr}:v:0]setpts={czas}{tempo},{obrot}fps={kl:.3},split[p{i}][q{i}];[p{i}]scale={mw}:{mh}:force_original_aspect_ratio=increase,crop={mw}:{mh},gblur=sigma=5,eq=brightness=-0.08,scale={w}:{h},setsar=1[t{i}];[q{i}]{srodek},setsar=1[o{i}];[t{i}][o{i}]overlay=(W-w)/2:(H-h)/2,{koniec}")
                    }
                    _ => format!("[{nr}:v:0]setpts={czas}{tempo},{obrot}{srodek},pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,{koniec}"),
                };
            } else {
                fc += &format!("color=black:s={w}x{h}:r={kl:.3}:d={d:.3},format=yuv420p,setsar=1[v{i}];");
            }
            lacz += &format!("[v{i}]");
        }
        if infa[i].dzwiek.is_some() && !k.od {
            let z = glos(&mut c, k, &format!("k{i}"), wspolne, &mut numer)?;
            fc += &format!("[{z}]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo{}{},apad,atrim=0:{d:.3}[a{i}];", filtr_tempa(sp), glosnosc(k));
        } else {
            fc += &format!("anullsrc=r=48000:cl=stereo,atrim=0:{d:.3},aformat=sample_fmts=fltp[a{i}];");
        }
        lacz += &format!("[a{i}]");
    }
    if n > 0 {
        fc += &if audio { format!("{lacz}concat=n={n}:v=0:a=1[ak];") } else { format!("{lacz}concat=n={n}:v=1:a=1[vk][ak];") };
    }
    if !audio {
        // Dźwięk dłuższy od obrazu gra dalej na czarnym tle.
        let brak = calosc - o.klipy.iter().map(Klip::dl).sum::<f64>();
        fc += &if brak > 0.01 { format!("[vk]tpad=stop_mode=add:stop_duration={brak:.3}:color=black[v];") } else { "[vk]null[v];".into() };
    }

    let mut mix = if n > 0 { "[ak]".to_string() } else { String::new() };
    for (i, k) in o.sciezki.iter().enumerate() {
        let z = glos(&mut c, k, &format!("s{i}"), None, &mut numer)?;
        fc += &format!("[{z}]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo{}{},apad,atrim=0:{:.3},adelay={:.0}:all=1[s{i}];", filtr_tempa(k.tempo()), glosnosc(k), k.dl(), k.t.max(0.0) * 1000.0);
        mix += &format!("[s{i}]");
    }
    let ile = o.sciezki.len() + usize::from(n > 0);
    fc += &mix;
    if ile > 1 {
        // Kilka głośnych ścieżek naraz przekroczyłoby skalę, więc ogranicznik ścina same szczyty.
        fc += &format!("amix=inputs={ile}:duration=longest:normalize=0,alimiter=limit=0.97:level=0:latency=1,");
    }
    fc += &format!("apad,atrim=0:{calosc:.3}");
    if o.plynnie {
        let t = (calosc / 3.0).min(0.8);
        fc += &format!(",afade=t=in:d={t:.2},afade=t=out:st={:.3}:d={t:.2}", calosc - t);
    }
    fc += "[a]";
    c.args(["-filter_complex", &fc]);
    if !audio {
        c.args(["-map", "[v]"]);
    }
    c.args(["-map", "[a]"]);
    let tor = 100.0 - przyg;
    for proba in 0..4 {
        let mut d = proces::polecenie(skladniki::ffmpeg());
        d.args(c.get_args()).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        if let Some((obraz, dzw)) = przeplyw {
            d.args(wideo_z_limitem(obraz, o.gpu)).args(["-c:a", "aac", "-b:a", &format!("{dzw}k")]);
        } else {
            let q = kadr.map_or(1, |k| k.jakosc.min(2));
            if !audio {
                d.args(if f == "webm" { vp9(q) } else { wideo_h264(q, o.gpu) });
            }
            d.args(dzwiek(f, if audio { 2 } else { q }));
        }
        if f == "mp4" {
            d.args(["-movflags", "+faststart"]);
        }
        d.arg(tmp);
        // Kolejna próba zdarza się rzadko, więc pasek zostawia na nią tylko końcówkę.
        let (od, ile) = if limit.is_none() { (0.0, 1.0) } else { ([0.0, 0.9, 0.95, 0.97][proba], [0.9, 0.05, 0.02, 0.02][proba]) };
        biegnij(p, d, calosc, przyg + od * tor, ile * tor)?;
        let (Some(k), Some((obraz, dzw))) = (limit, przeplyw) else { return Ok(()) };
        let mb = std::fs::metadata(tmp).map_or(0.0, |m| m.len() as f64 / 1e6);
        if mb <= k.limit {
            return Ok(());
        }
        // Koder przekroczył średnią, więc dostaje o tyle mniej.
        przeplyw = Some((((obraz as f64 * k.limit / mb * 0.93) as u32).max(40), dzw));
    }
    Err("Nie udało się zmieścić filmu w limicie rozmiaru".into())
}

fn glosnosc(k: &Klip) -> String {
    if (k.v - 100.0).abs() > 0.5 { format!(",volume={:.3}", k.v / 100.0) } else { String::new() }
}

/// Jedna klatka filmu w pełnej wielkości, zapisana jako PNG.
pub fn klatka(k: &Klip, czas: f64, folder: &Path, nazwa: &str) -> Result<PathBuf, String> {
    std::fs::create_dir_all(folder).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    let cel = wolna(folder.join(format!("{nazwa}.png")));
    // Za ostatnią klatką nie ma już obrazu, więc przy końcu pliku cofamy się o chwilę.
    for t in [czas, czas - 0.1, czas - 0.5] {
        let mut c = proces::polecenie(skladniki::ffmpeg());
        c.args(["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-ss", &format!("{:.3}", t.max(0.0)), "-i"]).arg(&k.plik);
        c.args(["-map", "0:v:0", "-frames:v", "1", "-vf", &format!("{}scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1", filtr_obrotu(k.ob, k.fh, k.fv)), "-update", "1"]).arg(&cel);
        let ok = c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|s| s.success());
        if ok && cel.exists() {
            return Ok(cel);
        }
    }
    Err("Nie udało się zapisać klatki".into())
}

/* ---------- podgląd w montażu ---------- */

/// Głośność pliku jako dwadzieścia słupków na sekundę, każdy od 0 do 255.
pub fn fala(p: &Path, nr: usize) -> Result<Vec<u8>, String> {
    let mut c = proces::polecenie(skladniki::ffmpeg());
    c.args(["-hide_banner", "-nostdin", "-loglevel", "error", "-i"]).arg(p).args(["-map", &format!("0:a:{nr}"), "-ac", "1", "-ar", "4000", "-f", "s16le", "-"]);
    c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    let mut pr = proces::uruchom(&mut c).map_err(|_| "Nie udało się uruchomić FFmpeg".to_string())?;
    let mut r = BufReader::with_capacity(64 * 1024, pr.dziecko.stdout.take().unwrap());
    let (mut out, mut b) = (vec![], [0u8; 400]);
    loop {
        let mut n = 0;
        while n < b.len() {
            match r.read(&mut b[n..]) {
                Ok(0) | Err(_) => break,
                Ok(k) => n += k,
            }
        }
        if n < 2 {
            break;
        }
        let m = b[..n].chunks_exact(2).map(|x| i16::from_le_bytes([x[0], x[1]]).unsigned_abs() as u32).max().unwrap_or(0);
        out.push((m * 255 / 32768) as u8);
    }
    let _ = pr.dziecko.wait();
    Ok(out)
}

/// Mała okładka pliku na karcie w folderze: klatka filmu, zmniejszony obraz albo okładka albumu.
pub fn okladka(p: &Path, kat: &Path) -> Option<Vec<u8>> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (p, std::fs::metadata(p).ok()?.modified().ok()).hash(&mut h);
    let cel = kat.join(format!("klatki-okl-{:016x}.jpg", h.finish()));
    if !cel.exists() {
        std::fs::create_dir_all(kat).ok()?;
        let mut c = proces::polecenie(skladniki::ffmpeg());
        c.args(["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-threads", "2", "-i"]).arg(p);
        // Filmy często zaczynają się od czerni, więc z pierwszych klatek bierzemy najbardziej typową.
        c.args(["-an", "-frames:v", "1", "-vf", "thumbnail=40,scale=320:220:force_original_aspect_ratio=increase,crop=320:220", "-q:v", "4"]).arg(&cel);
        let _ = c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status();
    }
    std::fs::read(&cel).ok().filter(|b| !b.is_empty())
}

/// Pasek dwudziestu klatek w jednym obrazie, zapisany w pamięci podręcznej.
pub fn klatki(p: &Path, kat: &Path, czas: f64) -> Result<PathBuf, String> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (p, std::fs::metadata(p).ok().and_then(|m| m.modified().ok())).hash(&mut h);
    let cel = kat.join(format!("klatki-{:016x}.jpg", h.finish()));
    if cel.exists() {
        return Ok(cel);
    }
    std::fs::create_dir_all(kat).map_err(|e| e.to_string())?;
    let mut c = proces::polecenie(skladniki::ffmpeg());
    c.args(["-hide_banner", "-nostdin", "-loglevel", "error", "-y"]);
    if czas > 90.0 {
        c.args(["-skip_frame", "nokey"]);
    }
    c.arg("-i").arg(p).args(["-an", "-frames:v", "1", "-vf", &format!("fps=20/{:.3}:round=up,scale=160:90:force_original_aspect_ratio=increase,crop=160:90,tile=20x1", czas.max(0.5)), "-q:v", "5"]).arg(&cel);
    let ok = c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).status().is_ok_and(|s| s.success());
    if ok && cel.exists() { Ok(cel) } else { Err("Nie udało się przygotować podglądu".into()) }
}

/// Lekka kopia fragmentu do podglądu tego, czego okno samo nie odtworzy: klipu od tyłu, dalszej ścieżki dźwięku
/// albo dźwięku w nieznanym formacie. Eksport zawsze bierze oryginał.
pub fn zastepnik(k: &Klip, wideo: bool, kat: &Path) -> Result<PathBuf, String> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    (&k.plik, std::fs::metadata(&k.plik).ok().and_then(|m| m.modified().ok()), (k.a * 100.0) as i64, (k.b * 100.0) as i64, k.st, k.rv, wideo).hash(&mut h);
    let cel = kat.join(format!("klatki-kopia-{:016x}.{}", h.finish(), if wideo { "mp4" } else { "m4a" }));
    // Jedna kopia naraz, żeby kilka klipów nie zajęło całego procesora.
    static KOLEJ: Mutex<()> = Mutex::new(());
    let _kolej = KOLEJ.lock().unwrap_or_else(|e| e.into_inner());
    if cel.exists() {
        return Ok(cel);
    }
    std::fs::create_dir_all(kat).map_err(|e| e.to_string())?;
    let mut bieg = |mut c: Command, _: f64, _: f64, _: f64| {
        c.stdout(Stdio::null()).stderr(Stdio::null());
        let mut pr = proces::uruchom(&mut c).map_err(|_| "Nie udało się uruchomić FFmpeg".to_string())?;
        if pr.dziecko.wait().is_ok_and(|s| s.success()) { Ok(()) } else { Err("Nie udało się przygotować podglądu".to_string()) }
    };
    let (i, rob, d) = (info(&k.plik)?, Robocze::nowe()?, k.b - k.a);
    let mut c = ff();
    if k.rv {
        let glos = if i.sciezki.len() > k.st { Some(dzwiek_od_tylu(&k.plik, k.st, k.a, d, &rob.0, "a", &mut bieg)?) } else { None };
        if wideo {
            let m = (480.0 / i.wys.min(i.szer).max(2) as f64).min(1.0);
            let r = |x: u32| ((x as f64 * m / 2.0).round() as u32 * 2).max(2);
            let t = OdTylu { plik: &k.plik, a: k.a, d, szer: r(i.szer), wys: r(i.wys), kl: if i.kl >= 5.0 { i.kl.min(30.0) } else { 30.0 }, crf: "24", watki: "2" };
            c.args(["-f", "concat", "-safe", "0", "-i"]).arg(obraz_od_tylu(&t, &rob.0, "v", &mut bieg)?);
        }
        if let Some(g) = &glos {
            c.args(PCM).arg("-i").arg(g);
        } else if !wideo {
            return Err("W tym pliku nie ma dźwięku".into());
        }
        c.args(["-c:v", "copy"]);
    } else {
        c.args(["-ss", &format!("{:.3}", k.a), "-t", &format!("{d:.3}"), "-i"]).arg(&k.plik).args(["-vn", "-map", &format!("0:a:{}", k.st)]);
    }
    let tmp = rob.0.join(if wideo { "gotowe.mp4" } else { "gotowe.m4a" });
    c.args(["-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart"]).arg(&tmp);
    bieg(c, d, 0.0, 1.0)?;
    // Folder tymczasowy może leżeć na innym dysku, więc kopiujemy zamiast przenosić.
    let nowy = cel.with_extension("nowy");
    std::fs::copy(&tmp, &nowy).and_then(|_| std::fs::rename(&nowy, &cel)).map_err(|_| "Brak miejsca na dysku".to_string())?;
    Ok(cel)
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn eksport_czyta_stary_i_nowy_zapis() {
        let e: Eksport = serde_json::from_str(r#"{"klipy":[{"plik":"a.mp4","a":1,"b":5,"v":100}],"format":"MP4","szybki":true,"plynnie":false,"folder":"/","nazwa":"n","gpu":true}"#).unwrap();
        assert!(e.klipy[0].prosty() && e.sciezki.is_empty());
        let e: Eksport = serde_json::from_str(r#"{"klipy":[{"plik":"a.mp4","a":0,"b":12,"v":100,"sp":2,"rv":true,"ob":3,"fh":false,"fv":false,"od":false,"st":0,"t":0}],"sciezki":[{"plik":"b.mp3","a":0,"b":4,"v":50,"sp":0.5,"st":1,"t":6}],"format":"MP4","szybki":true,"plynnie":false,"folder":"/","nazwa":"n","gpu":true}"#).unwrap();
        assert!(!e.klipy[0].prosty());
        assert_eq!((e.klipy[0].dl(), razem(&e)), (6.0, 14.0));
        assert_eq!(filtr_tempa(0.25), ",atempo=0.5,atempo=0.5000");
    }

    #[test]
    fn wymiary_gotowych_ustawien() {
        let yt = Kadr { x: 16, y: 9, min: 720, maks: 2160, ..Default::default() };
        assert_eq!((yt.wymiary(1920, 1080), yt.wymiary(3440, 1440), yt.wymiary(640, 360), yt.wymiary(1080, 1920), yt.wymiary(7680, 4320)), ((1920, 1080), (2560, 1440), (1280, 720), (1920, 1080), (3840, 2160)));
        let tt = Kadr { x: 9, y: 16, min: 1080, maks: 1080, ..Default::default() };
        assert_eq!((tt.wymiary(3840, 2160), tt.wymiary(640, 360)), ((1080, 1920), (1080, 1920)));
        let dc = Kadr { maks: 480, limit: 20.0, ..Default::default() };
        assert_eq!((dc.wymiary(1920, 1080), dc.wymiary(1080, 1920), dc.wymiary(320, 240)), ((854, 480), (480, 854), (320, 240)));
        assert_eq!(dc.przeplyw(100.0), Some((1360, 160)));
        assert!(dc.przeplyw(3600.0).is_none());
    }
}
