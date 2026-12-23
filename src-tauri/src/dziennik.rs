//! Dziennik błędów. Leży tylko na tym komputerze i pisze się wyłącznie wtedy, gdy coś się nie uda.
//! Każdy wpis traci prywatne dane, zanim trafi na dysk: ścieżki i nazwy plików, adresy stron, nazwę użytkownika i komputera.
use crate::jezyk;
use std::collections::hash_map::{DefaultHasher, HashMap};
use std::hash::{Hash, Hasher};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

/// Większy dziennik traci przy starcie programu starszą połowę.
const DUZY: u64 = 96 * 1024;
const ZOSTAJE: usize = 48 * 1024;
/// Tyle z końca dziennika trafia do zgłoszenia.
const DO_ZGLOSZENIA: usize = 40 * 1024;
/// Usterka powtarzana bez końca nie może zapełnić dysku.
const NA_RAZ: u32 = 400;

static PLIK: OnceLock<PathBuf> = OnceLock::new();
/// Ile wpisów powstało od startu i ile razy wrócił każdy z nich.
static BYLY: Mutex<Option<(u32, HashMap<u64, u32>)>> = Mutex::new(None);

/// `kat` to folder danych programu.
pub fn start(kat: &Path) {
    let p = kat.join("dziennik.txt");
    let _ = std::fs::create_dir_all(kat);
    if std::fs::metadata(&p).is_ok_and(|m| m.len() > DUZY) {
        if let Ok(t) = std::fs::read_to_string(&p) {
            let _ = std::fs::write(&p, koncowka(&t, ZOSTAJE));
        }
    }
    let _ = PLIK.set(p);
    let zwykle = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |i| {
        let co = i.payload().downcast_ref::<&str>().map(|s| s.to_string()).or_else(|| i.payload().downcast_ref::<String>().cloned()).unwrap_or_default();
        let gdzie = i.location().map_or(String::new(), |l| format!(" ({}:{})", zrodlo(l.file()), l.line()));
        // Program zaraz się zamknie. Blokady mogą być zajęte, więc wpis omija licznik powtórek.
        dopisz("awaria", &format!("{co}{gdzie}, wątek {}", std::thread::current().name().unwrap_or("bez nazwy")));
        if let Some(p) = PLIK.get() {
            let _ = std::fs::write(p.with_file_name("awaria"), b"1");
        }
        zwykle(i);
    }));
}

/// Czy poprzednio program zamknął się przez błąd. Odpowiada tylko raz.
pub fn byla_awaria() -> bool {
    PLIK.get().is_some_and(|p| std::fs::remove_file(p.with_file_name("awaria")).is_ok())
}

/// `skad` to część programu, na przykład "ffmpeg". Powtórki zapisuje dopiero za 10., 100. i 1000. razem.
pub fn zapisz(skad: &str, tresc: &str) {
    // Montaż poprzedza powód nazwą pliku, a ta nie musi mieć końcówki.
    let bez_nazwy = tresc.rsplit_once(": ").filter(|(_, p)| jezyk::znane(p)).map(|(_, p)| format!("<…>: {p}"));
    let tresc = bez_nazwy.as_deref().unwrap_or(tresc).trim();
    if tresc.is_empty() || PLIK.get().is_none() {
        return;
    }
    let mut h = DefaultHasher::new();
    (skad, tresc).hash(&mut h);
    let ile = {
        let mut b = BYLY.lock().unwrap_or_else(|e| e.into_inner());
        let (razem, mapa) = b.get_or_insert_with(Default::default);
        let n = mapa.entry(h.finish()).or_insert(0);
        *n += 1;
        if ![1, 10, 100, 1000].contains(n) || *razem >= NA_RAZ {
            return;
        }
        *razem += 1;
        *n
    };
    dopisz(skad, &if ile > 1 { format!("{tresc} (już {ile} razy)") } else { tresc.into() });
}

fn dopisz(skad: &str, tresc: &str) {
    let Some(p) = PLIK.get() else { return };
    let t: Vec<String> = oczysc(tresc).lines().filter(|l| !l.trim().is_empty()).take(14).map(|l| l.chars().take(400).collect()).collect();
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(p) {
        let _ = f.write_all(format!("{} [{}] {skad}: {}\n", kiedy(), env!("CARGO_PKG_VERSION"), t.join("\n    ")).as_bytes());
    }
}

/// Ostatnie linie z komunikatów programu pomocniczego, bo na końcu stoi przyczyna.
pub fn koniec_komunikatu(e: &str) -> String {
    let l: Vec<&str> = e.lines().map(str::trim_end).filter(|l| !l.trim().is_empty()).collect();
    l[l.len().saturating_sub(8)..].join("\n")
}

pub fn czytaj() -> String {
    let t = PLIK.get().and_then(|p| std::fs::read(p).ok()).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
    oczysc(koncowka(&t, DO_ZGLOSZENIA).trim_end())
}

pub fn wyczysc() {
    if let Some(p) = PLIK.get() {
        let _ = std::fs::remove_file(p);
    }
    *BYLY.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

/// Koniec tekstu, od początku pełnego wpisu.
fn koncowka(t: &str, ile: usize) -> &str {
    if t.len() <= ile {
        return t;
    }
    let mut od = t.len() - ile;
    while !t.is_char_boundary(od) {
        od += 1;
    }
    let t = &t[od..];
    // Dalsze linie wpisu są wcięte.
    t.match_indices('\n').map(|(i, _)| &t[i + 1..]).find(|r| r.starts_with(|c: char| c.is_ascii_digit())).unwrap_or("")
}

/// Miejsce w kodzie bez folderów komputera, na którym powstał program.
fn zrodlo(p: &str) -> String {
    let p = p.replace('\\', "/");
    p.rsplit_once("/registry/src/").and_then(|x| x.1.split_once('/')).map_or(p.clone(), |x| x.1.into())
}

/// Czas lokalny: 2026-12-23 02:10:05.
pub fn kiedy() -> String {
    let s = crate::budzik::teraz() as i64 / 1000 + crate::system::przesuniecie();
    let ((r, m, d), g) = (data(s.div_euclid(86_400)), s.rem_euclid(86_400));
    format!("{r}-{m:02}-{d:02} {:02}:{:02}:{:02}", g / 3600, g / 60 % 60, g % 60)
}

/// Rok, miesiąc i dzień z liczby dni od 1 stycznia 1970.
fn data(dni: i64) -> (i64, i64, i64) {
    let z = dni + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (yoe + era * 400 + i64::from(m <= 2), m, doy - (153 * mp + 2) / 5 + 1)
}

/* ---------- prywatne dane ---------- */

/// Usuwa z tekstu to, co mówi o człowieku, a nie o usterce. Drugi raz niczego już nie zmienia.
pub fn oczysc(t: &str) -> String {
    let osoby = osoby();
    t.lines().map(|l| linia(l, osoby)).collect::<Vec<_>>().join("\n")
}

fn linia(l: &str, osoby: &[(String, &'static str)]) -> String {
    let l = nasze_zdanie(l).unwrap_or_else(|| l.into());
    // Przeglądarka cytuje w tym błędzie kawałek czytanej treści.
    let l = if l.contains("JSON") { bez_cytatow(&l) } else { l };
    let l = slowa(&nazwy_plikow(&adresy(&sciezki(&l))));
    osoby.iter().fold(l, |l, (n, na)| zamien_nazwe(&l, n, na))
}

/// Zdania programu mają znany wzór, więc wiadomo, co w nich wstawiono: nazwę pliku, numer strony albo powód.
fn nasze_zdanie(l: &str) -> Option<String> {
    let (wzor, cz) = jezyk::wzor(l)?;
    let mut w = wzor.clone();
    for (i, x) in cz.iter().enumerate() {
        let na = if x.starts_with('<') || x.len() < 14 && x.chars().all(|c| c.is_ascii_digit() || ".,: %".contains(c)) || ["FFmpeg", "yt-dlp", "Deno"].contains(x) {
            x.to_string()
        } else if wzor.starts_with("Nie udało się: ") {
            slowa(&nazwy_plikow(&adresy(&sciezki(x))))
        } else {
            koncowka_nazwy(x).map_or("<…>".into(), |e| format!("<plik .{e}>"))
        };
        w = w.replace(&format!("{{{i}}}"), &na);
    }
    Some(w)
}

fn koncowka_nazwy(p: &str) -> Option<String> {
    let n = p.rsplit(['\\', '/']).next()?;
    let (a, e) = n.rsplit_once('.')?;
    (!a.is_empty() && (1..=6).contains(&e.len()) && e.bytes().all(|b| b.is_ascii_alphanumeric())).then(|| e.to_lowercase())
}

fn bez_cytatow(l: &str) -> String {
    l.split('"').enumerate().map(|(i, c)| if i % 2 == 1 { "\"…\"" } else { c }).collect()
}

/// Pełne ścieżki: C:\…, \\serwer\… i foldery użytkownika w innych systemach.
fn sciezki(l: &str) -> String {
    let z: Vec<char> = l.chars().collect();
    let ma = |i: usize, s: &str| s.chars().enumerate().all(|(k, c)| z.get(i + k) == Some(&c));
    let (mut w, mut i) = (String::new(), 0);
    while i < z.len() {
        let przed = if i > 0 { z[i - 1] } else { ' ' };
        let dysk = z[i].is_ascii_alphabetic() && !przed.is_alphanumeric() && z.get(i + 1) == Some(&':') && matches!(z.get(i + 2), Some('\\' | '/')) && !ma(i + 1, "://");
        let siec = ma(i, "\\\\") && przed != '\\' && z.get(i + 2).is_some_and(|c| c.is_alphanumeric() || "?.".contains(*c));
        let unix = !przed.is_alphanumeric() && !"/.:".contains(przed) && ["/home/", "/Users/", "/root/", "/tmp/", "/mnt/", "/media/"].iter().any(|s| ma(i, s));
        if !(dysk || siec || unix) {
            w.push(z[i]);
            i += 1;
            continue;
        }
        let cytat = (przed == '\'' || przed == '"').then_some(przed);
        let mut k = i + 2;
        while k < z.len() {
            let c = z[k];
            let po = z.get(k + 1).copied().unwrap_or(' ');
            let koniec = match cytat {
                // Apostrof może być częścią nazwy.
                Some(q) => c == q && !po.is_alphanumeric(),
                None => "\"<>|*".contains(c) || (c == ':' && (po.is_whitespace() || po.is_ascii_digit())) || ma(k, " (os error"),
            };
            if koniec {
                break;
            }
            k += 1;
        }
        let p: String = z[i..k].iter().collect();
        w += &koncowka_nazwy(p.trim_end()).map_or("<ścieżka>".into(), |e| format!("<plik .{e}>"));
        i = k;
    }
    w
}

/// Z adresu strony zostaje sam serwis. Własne pliki programu zostają całe, bo mówią, gdzie w kodzie jest usterka.
fn adresy(l: &str) -> String {
    let (mut w, mut r) = (String::new(), l);
    while let Some(i) = r.find("://") {
        let od = r[..i].rfind(|c: char| !c.is_ascii_alphanumeric()).map_or(0, |k| k + r[k..].chars().next().map_or(1, char::len_utf8));
        let reszta = &r[i + 3..];
        let ile = reszta.find(|c: char| c.is_whitespace() || "\"'<>".contains(c)).unwrap_or(reszta.len());
        // Przecinek i nawias mogą być częścią adresu, ale na końcu należą już do zdania.
        let a = reszta[..ile].trim_end_matches([',', ';', ')', ':', '.']);
        let ile = a.len();
        let h = &a[..a.find(['/', '?', '#']).unwrap_or(a.len())];
        let (host, dalej) = (h.rsplit('@').next().unwrap_or(h), &a[h.len()..]);
        w += &r[..od];
        let wlasne = host.ends_with("localhost") && !dalej.contains('%') && !dalej.contains('?');
        w += &format!("{}://{host}{}", &r[od..i], if wlasne || dalej.len() < 2 { dalej } else { "/<…>" });
        r = &reszta[ile..];
    }
    w + r
}

const PLIKI: &str = " mp4 mkv webm mov avi m4v wmv flv mpg mpeg gif mp3 m4a wav flac ogg opus aac wma jpg jpeg png webp bmp tif tiff heic svg pdf docx doc odt rtf txt md csv xlsx pptx epub heciek json zip rar 7z srt vtt part lnk url exe bat cmd msi ";

/// Nazwy plików bez ścieżki. Początku nazwy ze spacjami nie widać, więc znika wszystko od ostatniego dwukropka, nawiasu albo cudzysłowu.
fn nazwy_plikow(l: &str) -> String {
    let (mut w, mut r) = (String::new(), l);
    let mut szukaj = 0;
    while let Some(i) = r[szukaj..].find('.').map(|i| i + szukaj) {
        let e: String = r[i + 1..].chars().take_while(|c| c.is_alphanumeric()).collect();
        let mut po = i + 1 + e.len();
        // Niedokończone pobieranie ma dwie końcówki: film.mp4.part.
        if r[po..].starts_with(".part") {
            po += 5;
        }
        // Spacja przed kropką to nasze „<plik .mp4>”.
        if e.is_empty() || r[..i].ends_with([' ', '/']) || i == 0 || !PLIKI.contains(&format!(" {} ", e.to_lowercase())) {
            szukaj = i + 1;
            continue;
        }
        let g = &r[..i];
        let mut od = [": ", "] ", "> ", "://"].iter().filter_map(|s| g.rfind(s).map(|k| k + s.len())).max().unwrap_or(0);
        let min = od;
        for (k, c) in g.char_indices().filter(|(k, c)| *k >= min && "'\"(".contains(*c)) {
            if g[..k].chars().next_back().is_none_or(|p| !p.is_alphanumeric()) {
                od = k + c.len_utf8();
            }
        }
        w += &format!("{}<plik .{}>", &r[..od], e.to_lowercase());
        r = &r[po..];
        szukaj = 0;
    }
    w + r
}

fn slowa(l: &str) -> String {
    let mut przed = String::new();
    let mut w = String::new();
    for t in l.split_inclusive(char::is_whitespace) {
        let s = t.trim_end();
        let brzeg = |c: char| "()[]{},;\"'".contains(c);
        let r = s.trim_matches(brzeg).trim_end_matches(['.', ':']);
        // „[youtube] dQw4w9WgXcQ: …”: po nazwie serwisu stoi numer filmu.
        let serwis = przed.ends_with(']') && przed.strip_prefix('[').is_some_and(|p| p.starts_with(|c: char| c.is_alphabetic()));
        let na = if serwis && s.ends_with(':') && !s.starts_with('<') { Some("<id>") } else { slowo(r) };
        match na {
            Some(n) if !r.is_empty() => w += &t.replacen(r, n, 1),
            _ => match skrocony_adres(r) {
                Some(n) => w += &t.replacen(r, &n, 1),
                None => w += t,
            },
        }
        przed = s.into();
    }
    w
}

fn slowo(s: &str) -> Option<&'static str> {
    if let Some((a, b)) = s.split_once('@') {
        return if a.is_empty() && b.len() > 2 { Some("<konto>") } else if b.contains('.') { Some("<e-mail>") } else { None };
    }
    let ip = s.split(':').next().unwrap_or("").split('.').collect::<Vec<_>>();
    if ip.len() == 4 && ip.iter().all(|x| x.parse::<u8>().is_ok()) {
        return Some("<ip>");
    }
    let hex = |z: char| s.contains(z) && s.chars().all(|c| c == z || c.is_ascii_hexdigit());
    let mac = |z: char| hex(z) && s.split(z).count() == 6 && s.split(z).all(|x| x.len() == 2);
    if mac('-') || mac(':') || (hex(':') && (s.contains("::") && s.len() > 2 || s.matches(':').count() == 7)) {
        return Some("<adres>");
    }
    None
}

/// Adres wpisany bez „https://”.
fn skrocony_adres(s: &str) -> Option<String> {
    let (h, d) = s.split_once('/')?;
    let znany = h.starts_with("www.") || [".com", ".be", ".tv", ".net", ".org", ".pl", ".de", ".fr", ".es", ".cz", ".jp", ".cn"].iter().any(|k| h.ends_with(k));
    (znany && !d.is_empty() && d != "<…>").then(|| format!("{h}/<…>"))
}

/// Nazwa użytkownika Windows i nazwa komputera.
fn osoby() -> &'static [(String, &'static str)] {
    static O: OnceLock<Vec<(String, &'static str)>> = OnceLock::new();
    O.get_or_init(|| {
        let e = |k: &str| std::env::var(k).unwrap_or_default();
        let dom = if cfg!(windows) { e("USERPROFILE") } else { e("HOME") };
        let dom = dom.rsplit(['\\', '/']).next().unwrap_or("").to_string();
        lista_osob(&[e("USERNAME"), e("USER"), dom], &[e("COMPUTERNAME"), sysinfo::System::host_name().unwrap_or_default()])
    })
}

fn lista_osob(kto: &[String], gdzie: &[String]) -> Vec<(String, &'static str)> {
    // Takie nazwy ma wiele kont, więc nic nie mówią, a mogą trafić się w zwykłym zdaniu.
    let zwykle = |n: &str| n.chars().count() < 3 || ["user", "users", "admin", "administrator", "root", "app", "test", "windows", "desktop"].contains(&n.to_lowercase().as_str());
    let mut l: Vec<_> = kto.iter().map(|n| (n.clone(), "<użytkownik>")).chain(gdzie.iter().map(|n| (n.clone(), "<komputer>"))).filter(|x| !zwykle(&x.0)).collect();
    l.sort_by_key(|x| std::cmp::Reverse(x.0.len()));
    l.dedup();
    l
}

/// Zamienia całe słowo, bez względu na wielkość liter.
fn zamien_nazwe(l: &str, n: &str, na: &str) -> String {
    let male = |c: char| c.to_lowercase().next().unwrap_or(c);
    let (z, n): (Vec<char>, Vec<char>) = (l.chars().collect(), n.chars().map(male).collect());
    let (mut w, mut i) = (String::new(), 0);
    while i < z.len() {
        let pasuje = z.len() - i >= n.len() && (0..n.len()).all(|k| male(z[i + k]) == n[k]);
        if pasuje && (i == 0 || !z[i - 1].is_alphanumeric()) && z.get(i + n.len()).is_none_or(|c| !c.is_alphanumeric()) {
            w += na;
            i += n.len();
        } else {
            w.push(z[i]);
            i += 1;
        }
    }
    w
}

#[cfg(test)]
mod testy {
    use super::*;

    /// Ani razem z nazwą, ani po kawałku.
    fn znika(t: &str, tajne: &[&str]) -> String {
        let w = oczysc(t);
        for s in tajne {
            assert!(!w.contains(s), "{s} zostało w: {w}");
        }
        assert_eq!(oczysc(&w), w, "drugie czyszczenie coś zmieniło");
        w
    }

    #[test]
    fn sciezki_znikaja_a_zostaje_rozszerzenie() {
        assert_eq!(znika(r"C:\Users\Jan Kowalski\Wideo\Ślub Ani.mp4: Invalid data found", &["Jan", "Kowalski", "Ani"]), "<plik .mp4>: Invalid data found");
        assert_eq!(znika(r"[in#0 @ 000001c] Error opening input 'D:\It's my film.mkv': Permission denied", &["film", "my"]), "[in#0 @ 000001c] Error opening input '<plik .mkv>': Permission denied");
        assert_eq!(znika(r#"os: "C:\\Users\\jan\\umowa.pdf" (os error 5)"#, &["jan", "umowa"]), r#"os: "<plik .pdf>" (os error 5)"#);
        assert_eq!(znika(r"\\nas-domowy\zdjecia\wakacje w Grecji", &["nas-domowy", "wakacje", "Grecji"]), "<ścieżka>");
        assert_eq!(znika(r"\\?\C:\Users\jan\a b.txt (os error 2)", &["jan", "a b"]), "<plik .txt> (os error 2)");
        znika("ERROR: unable to open for writing: [Errno 13] Permission denied: 'Tajny film [x1].mp4.part'", &["Tajny", "x1"]);
        znika("Moja piosenka o Ani.mp3: Invalid argument", &["piosenka", "Ani"]);
    }

    #[test]
    fn adresy_i_konta_znikaja() {
        assert_eq!(znika("GET https://jan:haslo@www.youtube.com/watch?v=dQw4w9WgXcQ&t=5 failed", &["jan", "haslo", "dQw4"]), "GET https://www.youtube.com/<…> failed");
        assert_eq!(znika("ERROR: [youtube] dQw4w9WgXcQ: Video unavailable", &["dQw4"]), "ERROR: [youtube] <id>: Video unavailable");
        assert_eq!(znika("https://a.pl/v1?q=52.23,21.01&miasto=Gdynia&x=a;b): Proxy failed (http://b.pl/tajne), dalej", &["52.23", "21.01", "Gdynia", "tajne", "a;b"]), "https://a.pl/<…>): Proxy failed (http://b.pl/<…>), dalej");
        znika("youtu.be/dQw4w9WgXcQ i @jankowalski, jan@poczta.pl", &["dQw4", "jan", "poczta"]);
        znika("host 192.168.1.17:8080 (fe80::1c2b:3d4e) aa:bb:cc:dd:ee:ff AA-BB-CC-DD-EE-FF 10.0.0.5.", &["192", "fe80", "aa:bb", "AA-BB", "10.0"]);
        znika(r#"SyntaxError: Unexpected token 'm', "moje hasło" is not valid JSON"#, &["hasło"]);
        znika("http://asset.localhost/C%3A%5CUsers%5Cjan%5Cfilm.mp4", &["jan", "film"]);
    }

    #[test]
    fn miejsce_usterki_zostaje() {
        for t in ["TypeError: Cannot read properties of undefined (reading 'map')", "    at App.render (http://tauri.localhost/app.js:12:3456)", "at 00:01:04.50 speed=1.2x", "index out of bounds: the len is 3 (src/listy.rs:120), wątek opiekun", "Serwis zwrócił błąd 503"] {
            assert_eq!(oczysc(t), t);
        }
        assert_eq!(zrodlo("/root/.cargo/registry/src/index.crates.io-19/ureq-2.1/src/a.rs"), "ureq-2.1/src/a.rs");
        assert_eq!(zrodlo(r"src\main.rs"), "src/main.rs");
    }

    #[test]
    fn nasze_zdania_traca_wstawki() {
        assert_eq!(znika("Plik Wyniki badań Jana jest chroniony hasłem", &["badań", "Jana"]), "Plik <…> jest chroniony hasłem");
        assert_eq!(znika("Nie ma już pliku umowa najmu.pdf", &["umowa"]), "Nie ma już pliku <plik .pdf>");
        assert_eq!(oczysc("W tym pliku nie ma strony 12"), "W tym pliku nie ma strony 12");
        znika(r"Nie udało się: C:\Users\jan\film.mp4: Unknown error", &["jan", "film"]);
    }

    #[test]
    fn nazwa_uzytkownika_tylko_jako_cale_slowo() {
        let o = lista_osob(&["Marek".into(), "admin".into(), "ab".into()], &["DESKTOP-9X".into()]);
        assert_eq!(o.len(), 2);
        assert_eq!(linia("konto MAREK na desktop-9x, Mareka, admin", &o), "konto <użytkownik> na <komputer>, Mareka, admin");
    }

    #[test]
    fn daty_i_koncowka() {
        assert_eq!((data(0), data(20_810), data(19_782)), ((1970, 1, 1), (2026, 12, 23), (2024, 2, 29)));
        let t = "2026-01-01 a: b\n    dalej\n2026-01-02 c: d\n";
        assert_eq!(koncowka(t, 30), "2026-01-02 c: d\n");
        assert_eq!(koncowka(t, 500), t);
        assert_eq!(koniec_komunikatu("a\n\nb\r\n"), "a\nb");
    }

    #[test]
    fn zapis_powtorki_i_awaria() {
        let k = std::env::temp_dir().join(format!("heciek-dziennik-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&k);
        start(&k);
        assert!(!byla_awaria());
        for _ in 0..25 {
            zapisz("montaż", "Wesele Ani: Brak miejsca na dysku");
            zapisz("ffmpeg", "C:\\Users\\jan\\a.mp4: Invalid data\ndruga linia");
        }
        let t = czytaj();
        assert_eq!(t.matches("ffmpeg: <plik .mp4>: Invalid data").count(), 2, "{t}");
        assert!(t.contains("montaż: <…>: Brak miejsca na dysku") && !t.contains("Ani"), "{t}");
        assert!(t.contains("\n    druga linia") && t.contains("(już 10 razy)"));
        let _ = std::thread::Builder::new().name("próba".into()).spawn(|| panic!("umyślny błąd")).unwrap().join();
        assert!(czytaj().contains("awaria: umyślny błąd (src/dziennik.rs:"));
        assert!(byla_awaria() && !byla_awaria());
        wyczysc();
        assert_eq!(czytaj(), "");
        std::fs::remove_dir_all(&k).unwrap();
    }
}
