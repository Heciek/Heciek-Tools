//! yt-dlp, FFmpeg i Deno: pobranie z oficjalnych stron, sprawdzenie sum i aktualizacje.
use crate::{http, proces};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::OnceLock;

static KATALOG: OnceLock<PathBuf> = OnceLock::new();

pub fn ustaw_katalog(k: PathBuf) {
    let _ = std::fs::create_dir_all(&k);
    let _ = KATALOG.set(k);
}

fn katalog() -> &'static Path {
    KATALOG.get().expect("katalog narzędzi")
}

/// Folder na programy, których używa jedna część aplikacji.
pub fn podkatalog(n: &str) -> PathBuf {
    katalog().join(n)
}

const EXE: &str = std::env::consts::EXE_SUFFIX;

pub fn ytdlp() -> PathBuf {
    katalog().join(format!("yt-dlp{EXE}"))
}
pub fn deno() -> PathBuf {
    katalog().join(format!("deno{EXE}"))
}
pub fn ffmpeg_katalog() -> PathBuf {
    let k = katalog().join("ffmpeg");
    if cfg!(unix) && !k.exists() {
        return PathBuf::from("/usr/bin");
    }
    k
}
pub fn ffmpeg() -> PathBuf {
    ffmpeg_katalog().join(format!("ffmpeg{EXE}"))
}
pub fn ffprobe() -> PathBuf {
    ffmpeg_katalog().join(format!("ffprobe{EXE}"))
}

const YT: &str = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/";
const FF: &str = "https://github.com/yt-dlp/FFmpeg-Builds/releases/download/latest/";
const DE: &str = "https://github.com/denoland/deno/releases/latest/download/";
const YT_PLIK: &str = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp_linux" };
const FF_PLIK: &str = "ffmpeg-master-latest-win64-gpl-shared.zip";
const DE_PLIK: &str = if cfg!(windows) { "deno-x86_64-pc-windows-msvc.zip" } else { "deno-x86_64-unknown-linux-gnu.zip" };

pub struct Skladnik {
    pub nazwa: &'static str,
    adres: &'static str,
    plik: &'static str,
    sumy: &'static str,
    pub mb: f64,
}

const WSZYSTKIE: [Skladnik; 3] = [
    Skladnik { nazwa: "FFmpeg", adres: FF, plik: FF_PLIK, sumy: "checksums.sha256", mb: 93.0 },
    Skladnik { nazwa: "yt-dlp", adres: YT, plik: YT_PLIK, sumy: "SHA2-256SUMS", mb: 24.0 },
    Skladnik { nazwa: "Deno", adres: DE, plik: DE_PLIK, sumy: "", mb: 45.0 },
];

/// Czego brakuje do danego rodzaju pracy.
pub fn brakuje(pobieranie: bool) -> Vec<&'static Skladnik> {
    WSZYSTKIE
        .iter()
        .filter(|s| match s.nazwa {
            "FFmpeg" => !ffmpeg().exists() || !ffprobe().exists(),
            "yt-dlp" => pobieranie && !ytdlp().exists(),
            _ => pobieranie && !deno().exists(),
        })
        .collect()
}

pub fn instaluj(s: &Skladnik, mut krok: impl FnMut(u64) -> bool) -> Result<(), String> {
    let tmp = katalog().join(format!("pobrane-{}", s.plik));
    http::plik(&format!("{}{}", s.adres, s.plik), &tmp, None, |n, _| krok(n))?;
    if let Some(ocz) = suma_ze_strony(s) {
        if suma_pliku(&tmp)? != ocz {
            let _ = std::fs::remove_file(&tmp);
            return Err(format!("Pobrany plik {} jest uszkodzony. Spróbuj ponownie", s.nazwa));
        }
    } else {
        return Err(format!("Nie udało się potwierdzić, że plik {} jest prawdziwy", s.nazwa));
    }
    match s.nazwa {
        "yt-dlp" => {
            let _ = std::fs::remove_file(ytdlp());
            std::fs::rename(&tmp, ytdlp()).map_err(|_| "Nie można zapisać yt-dlp".to_string())?;
            wykonywalny(&ytdlp());
        }
        "Deno" => {
            rozpakuj(&tmp, katalog(), |n| n == format!("deno{EXE}"))?;
            wykonywalny(&deno());
            let _ = std::fs::remove_file(&tmp);
        }
        _ => {
            let k = katalog().join("ffmpeg");
            std::fs::create_dir_all(&k).map_err(|e| e.to_string())?;
            rozpakuj(&tmp, &k, |n| (n.ends_with(".exe") || n.ends_with(".dll")) && n != "ffplay.exe")?;
            let _ = std::fs::remove_file(&tmp);
        }
    }
    Ok(())
}

fn suma_ze_strony(s: &Skladnik) -> Option<String> {
    let adres = if s.sumy.is_empty() { format!("{}{}.sha256sum", s.adres, s.plik) } else { format!("{}{}", s.adres, s.sumy) };
    let t = http::agent().get(&adres).call().ok()?.into_string().ok()?;
    let hex = |w: &str| w.len() == 64 && w.bytes().all(|b| b.is_ascii_hexdigit());
    let linia = t.lines().find(|l| l.split_whitespace().any(|w| w.trim_start_matches('*') == s.plik)).map(str::to_string);
    let tekst = if s.sumy.is_empty() { t } else { linia? };
    tekst.split_whitespace().find(|w| hex(w)).map(|w| w.to_lowercase())
}

pub fn suma_pliku(p: &Path) -> Result<String, String> {
    let mut f = std::fs::File::open(p).map_err(|e| e.to_string())?;
    let mut h = Sha256::new();
    let mut b = vec![0u8; 1 << 18];
    loop {
        let n = f.read(&mut b).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        h.update(&b[..n]);
    }
    Ok(h.finalize().iter().map(|x| format!("{x:02x}")).collect())
}

fn rozpakuj(zip: &Path, cel: &Path, bierz: impl Fn(&str) -> bool) -> Result<(), String> {
    rozpakuj_sciezki(zip, cel, |s| bierz(s.rsplit('/').next().unwrap_or("")))
}

/// To samo, ale o wyborze pliku decyduje cała jego ścieżka w archiwum.
pub fn rozpakuj_sciezki(zip: &Path, cel: &Path, bierz: impl Fn(&str) -> bool) -> Result<(), String> {
    let z = |_| "Nie udało się rozpakować pobranego pliku".to_string();
    let mut a = zip::ZipArchive::new(std::fs::File::open(zip).map_err(|e| e.to_string())?).map_err(z)?;
    // Pliki dostają właściwe nazwy dopiero na końcu. Przerwane rozpakowanie nie zostawi połowy programu.
    let mut gotowe = vec![];
    for i in 0..a.len() {
        let mut f = a.by_index(i).map_err(z)?;
        // Bierzemy samą nazwę pliku, więc archiwum nie może zapisać niczego poza tym folderem.
        let s = f.name().replace('\\', "/");
        let n = s.rsplit('/').next().unwrap_or("").to_string();
        if f.is_dir() || !bierz(&s) {
            continue;
        }
        let nowy = cel.join(format!("{n}.nowy"));
        let mut o = std::fs::File::create(&nowy).map_err(|e| e.to_string())?;
        std::io::copy(&mut f, &mut o).map_err(|_| "Brak miejsca na dysku".to_string())?;
        o.flush().map_err(|e| e.to_string())?;
        gotowe.push((nowy, cel.join(&n)));
    }
    for (nowy, n) in gotowe {
        std::fs::rename(nowy, n).map_err(|_| "Nie można zapisać składników. Zamknij inne okna programu i spróbuj ponownie".to_string())?;
    }
    Ok(())
}

fn wykonywalny(_p: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(_p, std::fs::Permissions::from_mode(0o755));
    }
}

fn wersja(p: &Path, arg: &str) -> Option<String> {
    if !p.exists() {
        return None;
    }
    let o = proces::polecenie(p).arg(arg).stdin(Stdio::null()).output().ok()?;
    let t = String::from_utf8_lossy(&o.stdout).lines().next()?.trim().to_string();
    (!t.is_empty()).then_some(t)
}

fn waga(k: &Path) -> u64 {
    std::fs::read_dir(k).into_iter().flatten().flatten().map(|p| p.metadata().map_or(0, |m| if m.is_dir() { waga(&p.path()) } else { m.len() })).sum()
}

pub fn stan() -> Value {
    let ff = wersja(&ffmpeg(), "-version").map(|t| t.split_whitespace().nth(2).unwrap_or("").chars().take(18).collect::<String>());
    json!({
        "mb": (waga(katalog()) as f64 / 1e6).round(),
        "ytdlp": wersja(&ytdlp(), "--version"),
        "ffmpeg": ff,
        "deno": wersja(&deno(), "--version").map(|t| t.split_whitespace().nth(1).unwrap_or("").to_string()),
    })
}

/// yt-dlp umie zaktualizować się sam i sam sprawdza podpis nowej wersji.
pub fn aktualizuj_ytdlp() -> Result<String, String> {
    if !ytdlp().exists() {
        return Err("yt-dlp pobierze się przy pierwszym użyciu".into());
    }
    let o = proces::polecenie(ytdlp()).args(["--ignore-config", "-U"]).stdin(Stdio::null()).output().map_err(|e| e.to_string())?;
    if !o.status.success() {
        return Err("Nie udało się sprawdzić aktualizacji".into());
    }
    wersja(&ytdlp(), "--version").ok_or_else(|| "Nie udało się sprawdzić wersji".into())
}
