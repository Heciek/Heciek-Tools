//! Automatyzacje: nowe pliki w wybranych folderach same się konwertują, zmniejszają, kopiują albo układają.
//! O nowym pliku mówi Windows, więc między plikami ten kod śpi i nie zużywa procesora. Bez włączonych automatyzacji nie ma nawet wątku.
use crate::{dane::Dane, dziennik, jezyk, media, ostrzezenia, pdfy, pobieranie::wolna, system, zadania};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const FILMY: &str = "mp4 mov mkv webm avi wmv m4v mpg mpeg ts mts m2ts flv 3gp ogv gif";
const MUZYKA: &str = "mp3 wav flac m4a ogg aac wma opus aif aiff amr";
const OBRAZY: &str = "png jpg jpeg webp bmp tif tiff avif heic ico tga";
/// Podfoldery, do których trafiają pliki przy układaniu. Plik innego rodzaju zostaje na miejscu.
const RODZAJE: [(&str, &str); 6] = [
    ("Filmy", "mp4 mov mkv webm avi wmv m4v mpg mpeg mts m2ts flv 3gp ogv"),
    ("Muzyka", MUZYKA),
    ("Obrazy", "png jpg jpeg webp bmp tif tiff avif heic ico tga gif svg psd raw cr2 nef arw dng"),
    ("Dokumenty", "pdf doc docx odt rtf txt md xls xlsx ods csv ppt pptx odp epub mobi"),
    ("Archiwa", "zip rar 7z tar gz bz2 xz iso"),
    ("Programy", "exe msi msix msixbundle appx appinstaller"),
];

/// Tylu folderów pilnujemy najwyżej. Windows pozwala jednemu wątkowi czekać na 64 rzeczy naraz.
const NAJWIECEJ: usize = 40;
/// Zmiany w folderze zbierają się przez chwilę, żeby rozpakowanie tysiąca plików nie znaczyło tysiąca przeglądów.
#[cfg(windows)]
const ZBIERAJ: Duration = Duration::from_secs(1);
/// Plik jest gotowy, gdy przez ten czas się nie zmienił i nikt już do niego nie pisze.
const SPOKOJ: Duration = Duration::from_secs(2);
/// Długo zapisywany plik sprawdzamy coraz rzadziej.
const NAJRZADZIEJ: Duration = Duration::from_secs(60);
/// Niedostępnego folderu szukamy co tyle.
const SZUKAJ_CO: Duration = Duration::from_secs(60);
/// Dysków wymiennych i sieciowych nie trzymamy otwartych, bo nie dałoby się ich bezpiecznie odłączyć. Zaglądamy do nich.
#[cfg(windows)]
const ZAGLADAJ_CO: Duration = Duration::from_secs(30);
const DOCELOWY_CO: Duration = Duration::from_secs(300);
const ZAPISUJ_CO: Duration = Duration::from_secs(5);
/// Tyle plików najwyżej oddajemy naraz do pracy. Reszta czeka tutaj, bo kolejka z tysiącami zadań spowolniłaby okno.
const NARAZ: usize = 20;
/// Po takiej ciszy mówimy, ile plików jest gotowych. Raz, a nie przy każdym pliku.
const CISZA: Duration = Duration::from_secs(4);

fn ma(lista: &str, r: &str) -> bool {
    lista.split(' ').any(|x| x == r)
}

fn rozszerzenie(n: &str) -> String {
    Path::new(n).extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default()
}

/// Jedna automatyzacja, tak jak zapisuje ją okno.
#[derive(Deserialize, Clone, Debug, PartialEq, Default)]
#[serde(default)]
pub struct Regula {
    pub id: String,
    pub wl: bool,
    /// Folder, którego pilnujemy. Bez podfolderów.
    pub f: PathBuf,
    /// "konwersja", "pdf", "kopia" albo "porzadek"
    pub co: String,
    pub fmt: String,
    pub q: usize,
    /// Gdzie zapisać wynik. Pusty: podfolder obok, kropka: ten sam folder.
    pub cel: String,
    /// Oryginał do Kosza po udanej pracy.
    pub kosz: bool,
}

impl Regula {
    fn dziala(&self) -> bool {
        self.wl && !self.f.as_os_str().is_empty() && (self.co != "kopia" || (!self.cel.is_empty() && self.cel != "." && !ten_sam(Path::new(&self.cel), &self.f)))
    }

    fn pasuje(&self, nazwa: &str) -> bool {
        let r = rozszerzenie(nazwa);
        match self.co.as_str() {
            "konwersja" => {
                let f = self.fmt.to_lowercase();
                if r == f || (f == "jpg" && r == "jpeg") {
                    return false;
                }
                match f.as_str() {
                    "mp4" | "mkv" | "webm" => ma(FILMY, &r),
                    "gif" => ma(FILMY, &r),
                    "mp3" | "m4a" | "flac" | "wav" => r != "gif" && (ma(FILMY, &r) || ma(MUZYKA, &r)),
                    "jpg" | "png" | "webp" | "avif" => ma(OBRAZY, &r),
                    _ => false,
                }
            }
            "pdf" => r == "pdf",
            "kopia" => true,
            "porzadek" => podfolder(&r).is_some(),
            _ => false,
        }
    }

    fn folder_wyniku(&self) -> PathBuf {
        match self.cel.as_str() {
            _ if self.co == "porzadek" => self.f.clone(),
            "" if self.co == "pdf" => self.f.join(jezyk::t("Zmniejszone")),
            "" => self.f.join(self.fmt.to_uppercase()),
            "." => self.f.clone(),
            c => PathBuf::from(c),
        }
    }
}

fn podfolder(roz: &str) -> Option<&'static str> {
    RODZAJE.iter().find(|(_, l)| ma(l, roz)).map(|(n, _)| *n)
}

/// Pliki, które ktoś dopiero tworzy, i te, których nie widać w Eksploratorze.
fn roboczy(n: &str) -> bool {
    let m = n.to_lowercase();
    if m.starts_with('.') || m.starts_with("~$") || m.contains(".tworzony.") || ["desktop.ini", "thumbs.db"].contains(&m.as_str()) {
        return true;
    }
    if ma("crdownload part partial tmp temp download opdownload ytdl aria2 !ut lnk", &rozszerzenie(&m)) {
        return true;
    }
    // yt-dlp trzyma obraz i dźwięk osobno (film.f137.mp4), zanim je połączy (film.temp.mp4).
    let Some(srodek) = Path::new(&m).file_stem().and_then(|s| Path::new(s).extension()).map(|s| s.to_string_lossy().to_string()) else { return false };
    srodek == "temp" || srodek.strip_prefix('f').is_some_and(|x| x.starts_with(|c: char| c.is_ascii_digit()) && x.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') && x.len() >= 2)
}

/// Windows nie rozróżnia wielkości liter w nazwach.
fn klucz(p: &Path) -> String {
    let s = p.to_string_lossy();
    let s = s.trim_end_matches(['/', '\\']);
    if cfg!(windows) { s.replace('/', "\\").to_lowercase() } else { s.to_string() }
}

fn ten_sam(a: &Path, b: &Path) -> bool {
    klucz(a) == klucz(b)
}

/// Skrót nazwy (FNV-1a). Sama nazwa zajmowałaby w pamięci i na dysku kilka razy więcej.
fn skrot(n: &str) -> u64 {
    let n = if cfg!(windows) { n.to_lowercase() } else { n.to_string() };
    n.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ b as u64).wrapping_mul(0x0100_0000_01b3))
}

fn nazwa(p: &Path) -> String {
    p.file_name().unwrap_or_default().to_string_lossy().to_string()
}

#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
struct Wpis {
    /// Która automatyzacja, kiedy, jaki plik i co z niego powstało.
    id: String,
    t: u64,
    n: String,
    p: Option<PathBuf>,
    /// Pusty, gdy się udało.
    blad: String,
}

/// To, co trzeba pamiętać o automatyzacji także po zamknięciu programu.
#[derive(Serialize, Deserialize, Clone, Debug, Default)]
#[serde(default)]
struct Pamiec {
    f: PathBuf,
    /// Nazwy, które już widzieliśmy. `None`: przy najbliższym przeglądzie uznamy za znane wszystko, co jest w folderze.
    z: Option<HashSet<u64>>,
    ile: u64,
}

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
struct Zapis {
    reguly: HashMap<String, Pamiec>,
    dziennik: VecDeque<Wpis>,
}

#[derive(Clone, Copy, PartialEq, Debug)]
struct Odcisk {
    b: u64,
    zm: Option<std::time::SystemTime>,
}

fn odcisk(p: &Path) -> Option<Odcisk> {
    let m = std::fs::metadata(p).ok().filter(|m| m.is_file())?;
    Some(Odcisk { b: m.len(), zm: m.modified().ok() })
}

/// Plik, który czeka na swoją kolej albo jest właśnie w pracy.
struct Kandydat {
    /// Automatyzacje, które jeszcze się nim nie zajęły.
    reguly: Vec<String>,
    odcisk: Option<Odcisk>,
    gotowy: bool,
    nast: Instant,
    przerwa: Duration,
    w_pracy: bool,
    do_kosza: bool,
}

#[derive(Debug, Clone)]
struct Zlecenie {
    regula: Regula,
    plik: PathBuf,
    mb: f64,
}

#[derive(Default)]
struct Silnik {
    reguly: Vec<Regula>,
    zapis: Zapis,
    czeka: BTreeMap<PathBuf, Kandydat>,
    /// Foldery, których teraz nie ma, na przykład na odłączonym dysku.
    brak: HashSet<PathBuf>,
    /// Automatyzacje, które nie mają gdzie zapisać wyniku.
    bez_celu: HashSet<String>,
    zmienione: bool,
    udane: usize,
    nieudane: usize,
    ostatnio: Option<Instant>,
}

impl Silnik {
    fn dzialajace(&self) -> impl Iterator<Item = &Regula> {
        self.reguly.iter().filter(|r| r.dziala())
    }

    fn regula(&self, id: &str) -> Option<&Regula> {
        self.reguly.iter().find(|r| r.id == id)
    }

    fn foldery(&self) -> Vec<PathBuf> {
        let mut l: Vec<PathBuf> = vec![];
        for r in self.dzialajace() {
            if !l.iter().any(|f| ten_sam(f, &r.f)) {
                l.push(r.f.clone());
            }
        }
        l.truncate(NAJWIECEJ);
        l
    }

    /// Nowa lista automatyzacji. Włączona dopiero teraz albo z innym folderem zaczyna od plików, które przyjdą później.
    fn ustaw(&mut self, l: Vec<Regula>) {
        self.reguly = l;
        let Self { reguly, zapis, czeka, .. } = self;
        zapis.reguly.retain(|id, _| reguly.iter().any(|r| r.id == *id));
        for r in reguly.iter() {
            let m = zapis.reguly.entry(r.id.clone()).or_default();
            if !r.dziala() || !ten_sam(&m.f, &r.f) {
                m.z = None;
                m.f = r.f.clone();
            }
        }
        czeka.retain(|p, k| {
            k.reguly.retain(|id| reguly.iter().any(|r| r.id == *id && r.dziala() && p.parent().is_some_and(|f| ten_sam(f, &r.f)) && r.pasuje(&nazwa(p))));
            k.w_pracy || !k.reguly.is_empty()
        });
        self.bez_celu.clear();
        self.zmienione = true;
    }

    /// Porównuje folder z tym, co już znamy. Zwraca `false`, gdy folderu nie ma.
    fn przejrzyj(&mut self, folder: &Path, teraz: Instant) -> bool {
        let nazwy = std::fs::read_dir(folder).and_then(|l| {
            let mut w = vec![];
            for p in l {
                let p = p?;
                if p.file_type().is_ok_and(|t| t.is_file()) {
                    w.push(p.file_name().to_string_lossy().to_string());
                }
            }
            Ok(w)
        });
        // Folder odczytany tylko w części wyglądałby tak, jakby pliki z niego zniknęły, a potem wróciły jako nowe.
        let Ok(nazwy) = nazwy else {
            self.brak.insert(folder.into());
            return false;
        };
        self.brak.remove(folder);
        let skroty: Vec<u64> = nazwy.iter().map(|n| skrot(n)).collect();
        let sa: HashSet<u64> = skroty.iter().copied().collect();
        let Self { reguly, zapis, czeka, zmienione, .. } = self;
        for r in reguly.iter().filter(|r| r.dziala() && ten_sam(&r.f, folder)) {
            let m = zapis.reguly.entry(r.id.clone()).or_default();
            let Some(z) = &mut m.z else {
                m.z = Some(sa.clone());
                *zmienione = true;
                continue;
            };
            let przed = z.len();
            z.retain(|s| sa.contains(s));
            *zmienione |= z.len() != przed;
            for (n, s) in nazwy.iter().zip(&skroty) {
                if z.contains(s) || roboczy(n) {
                    continue;
                }
                // Inne pliki też zapamiętujemy, żeby zmiana formatu nie ruszyła nagle tych, które leżą tu od dawna.
                if !r.pasuje(n) {
                    z.insert(*s);
                    *zmienione = true;
                    continue;
                }
                let p = folder.join(n);
                let k = czeka.entry(p.clone()).or_insert_with(|| Kandydat { reguly: vec![], odcisk: odcisk(&p), gotowy: false, nast: teraz + SPOKOJ, przerwa: SPOKOJ, w_pracy: false, do_kosza: false });
                if !k.reguly.contains(&r.id) {
                    k.reguly.push(r.id.clone());
                }
            }
        }
        true
    }

    /// Jeden krok: sprawdza czekające pliki i mówi, co zacząć oraz kiedy zajrzeć tu znowu.
    fn krok(&mut self, teraz: Instant, wolny: &dyn Fn(&Path) -> bool) -> (Vec<Zlecenie>, Option<Instant>) {
        let (mut l, mut nast): (Vec<Zlecenie>, Option<Instant>) = (vec![], None);
        let Self { reguly, czeka, bez_celu, .. } = self;
        let mut w_pracy = czeka.values().filter(|k| k.w_pracy).count();
        czeka.retain(|p, k| {
            if k.w_pracy {
                return true;
            }
            if k.nast <= teraz && !k.gotowy {
                let o = odcisk(p);
                if o.is_none() {
                    return false;
                }
                // Pusty plik to zwykle miejsce zajęte przez przeglądarkę na dopiero pobierany.
                k.gotowy = o == k.odcisk && o.is_some_and(|o| o.b > 0) && wolny(p);
                if !k.gotowy {
                    k.przerwa = if o == k.odcisk { (k.przerwa * 3 / 2).min(NAJRZADZIEJ) } else { SPOKOJ.max(k.przerwa.min(SPOKOJ * 5)) };
                    k.odcisk = o;
                    k.nast = teraz + k.przerwa;
                }
            }
            if k.gotowy && w_pracy >= NARAZ {
                // Obudzi nas koniec któregoś z tamtych.
                return true;
            }
            if k.gotowy && odcisk(p) != k.odcisk {
                (k.gotowy, k.nast) = (false, teraz + SPOKOJ);
            }
            if k.gotowy {
                // Układanie przenosi plik, więc idzie na końcu, gdy inni już z niego skorzystali.
                let r = reguly.iter().filter(|r| k.reguly.contains(&r.id)).min_by_key(|r| r.co == "porzadek");
                let Some(r) = r else { return false };
                let cel = r.folder_wyniku();
                if std::fs::create_dir_all(&cel).is_err() {
                    bez_celu.insert(r.id.clone());
                    k.gotowy = false;
                    k.nast = teraz + DOCELOWY_CO;
                } else {
                    bez_celu.remove(&r.id);
                    k.w_pracy = true;
                    w_pracy += 1;
                    l.push(Zlecenie { regula: r.clone(), plik: p.clone(), mb: k.odcisk.map_or(0.0, |o| o.b as f64 / 1e6) });
                    return true;
                }
            }
            nast = Some(nast.map_or(k.nast, |n: Instant| n.min(k.nast)));
            true
        });
        (l, nast)
    }

    /// Koniec pracy nad plikiem. Zwraca plik, który trzeba przenieść do Kosza.
    fn koniec(&mut self, id: &str, plik: &Path, w: &Result<Option<PathBuf>, String>, kiedy: u64) -> Option<PathBuf> {
        if let Ok(Some(wynik)) = w {
            self.wlasny(wynik);
        }
        if let Some(m) = self.zapis.reguly.get_mut(id) {
            m.ile += w.is_ok() as u64;
        }
        self.znany(id, plik);
        match w {
            Ok(_) => self.udane += 1,
            Err(_) => self.nieudane += 1,
        }
        self.ostatnio = Some(Instant::now());
        let (p, blad) = match w {
            Ok(p) => (p.clone(), String::new()),
            Err(e) => (None, e.clone()),
        };
        self.zapis.dziennik.push_front(Wpis { id: id.into(), t: kiedy, n: nazwa(plik), p, blad });
        self.zapis.dziennik.truncate(30);
        // Kosz tylko wtedy, gdy wynik naprawdę powstał, a oryginał jest wciąż tym samym plikiem.
        let kosz = self.regula(id).is_some_and(|r| r.kosz && r.co != "porzadek") && matches!(w, Ok(Some(q)) if q.is_file() && !ten_sam(q, plik));
        self.dalej(id, plik, kosz)
    }

    /// Ktoś usunął zadanie z kolejki, więc tego pliku już nie ruszamy.
    fn porzucone(&mut self, id: &str, plik: &Path) {
        self.znany(id, plik);
        self.dalej(id, plik, false);
    }

    fn dalej(&mut self, id: &str, plik: &Path, kosz: bool) -> Option<PathBuf> {
        let k = self.czeka.get_mut(plik)?;
        k.w_pracy = false;
        k.do_kosza |= kosz;
        k.reguly.retain(|x| x != id);
        if k.do_kosza {
            // Do Kosza idzie zamiast układania w podfolderach, ale dopiero po wszystkich innych.
            let reguly = &self.reguly;
            k.reguly.retain(|x| reguly.iter().any(|r| r.id == *x && r.co != "porzadek"));
        }
        if !k.reguly.is_empty() {
            return None;
        }
        let k = self.czeka.remove(plik)?;
        (k.do_kosza && k.odcisk.is_some() && odcisk(plik) == k.odcisk).then(|| plik.to_path_buf())
    }

    fn znany(&mut self, id: &str, plik: &Path) {
        if let Some(z) = self.zapis.reguly.get_mut(id).and_then(|m| m.z.as_mut()) {
            z.insert(skrot(&nazwa(plik)));
        }
        self.zmienione = true;
    }

    /// Plik zrobiony przez automatyzację nie jest nowy dla żadnej innej. Bez tego dwa foldery mogłyby bez końca podawać sobie pliki.
    fn wlasny(&mut self, plik: &Path) {
        let (Some(f), s) = (plik.parent(), skrot(&nazwa(plik))) else { return };
        for m in self.zapis.reguly.values_mut().filter(|m| ten_sam(&m.f, f)) {
            if let Some(z) = &mut m.z {
                z.insert(s);
            }
        }
        if self.czeka.get(plik).is_some_and(|k| !k.w_pracy) {
            self.czeka.remove(plik);
        }
        self.zmienione = true;
    }

    /// Ile pasujących plików leżało w folderze, zanim automatyzacja ruszyła. Z `uruchom` nią też je obejmuje.
    fn obecne(&mut self, id: &str, uruchom: bool) -> usize {
        let Some(r) = self.regula(id).filter(|r| r.dziala()).cloned() else { return 0 };
        let l: HashSet<u64> = std::fs::read_dir(&r.f).into_iter().flatten().flatten().filter(|p| p.file_type().is_ok_and(|t| t.is_file())).map(|p| p.file_name().to_string_lossy().to_string()).filter(|n| !roboczy(n) && r.pasuje(n)).map(|n| skrot(&n)).collect();
        if let (true, Some(z)) = (uruchom, self.zapis.reguly.get_mut(id).and_then(|m| m.z.as_mut())) {
            z.retain(|s| !l.contains(s));
        }
        l.len()
    }

    /// Podsumowanie po serii plików: ile się udało, a ile nie.
    fn podsumuj(&mut self, teraz: Instant) -> (Option<(usize, usize)>, Option<Instant>) {
        let Some(o) = self.ostatnio else { return (None, None) };
        if self.czeka.values().any(|k| k.w_pracy || k.gotowy) {
            return (None, None);
        }
        if teraz < o + CISZA {
            return (None, Some(o + CISZA));
        }
        self.ostatnio = None;
        (Some((std::mem::take(&mut self.udane), std::mem::take(&mut self.nieudane))), None)
    }

    fn stan(&self) -> Value {
        let r: HashMap<&str, Value> = self
            .reguly
            .iter()
            .map(|r| {
                let czeka = self.czeka.values().filter(|k| k.reguly.contains(&r.id)).count();
                let stan = if !r.dziala() { "wyl" } else if self.brak.iter().any(|f| ten_sam(f, &r.f)) { "brak" } else if self.bez_celu.contains(&r.id) { "cel" } else if czeka > 0 { "praca" } else { "czuwa" };
                (r.id.as_str(), json!({"stan": stan, "czeka": czeka, "ile": self.zapis.reguly.get(&r.id).map_or(0, |m| m.ile)}))
            })
            .collect();
        json!({"reguly": r, "dziennik": self.zapis.dziennik})
    }
}

/* ---------- połączenie z resztą programu ---------- */

struct Wspolne {
    app: AppHandle,
    plik: PathBuf,
    silnik: Mutex<Silnik>,
    /// Zadania w kolejce: numer, automatyzacja i plik.
    zadania: Mutex<HashMap<u64, (String, PathBuf)>>,
    /// Prace bez FFmpega. Robi je po kolei jeden wątek, który potem znika.
    prace: Mutex<(VecDeque<Zlecenie>, bool)>,
    budzik: czuwanie::Budzik,
    watek: AtomicBool,
    odswiez: AtomicBool,
}

static W: OnceLock<Wspolne> = OnceLock::new();

pub fn start(app: AppHandle, plik: PathBuf) {
    let zapis = std::fs::read(&plik).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    let _ = W.set(Wspolne { app: app.clone(), plik, silnik: Mutex::new(Silnik { zapis, ..Default::default() }), zadania: Mutex::default(), prace: Mutex::default(), budzik: czuwanie::Budzik::nowy(), watek: AtomicBool::new(false), odswiez: AtomicBool::new(false) });
    ustaw(&app.state::<Dane>().daj("automatyzacje").unwrap_or_default());
}

/// Woła to okno po każdej zmianie na ekranie, a także wczytanie kopii danych.
pub fn ustaw(v: &Value) {
    let Some(w) = W.get() else { return };
    let l: Vec<Regula> = v["atr"].as_array().map(|l| l.iter().filter_map(|r| serde_json::from_value(r.clone()).ok()).collect()).unwrap_or_default();
    let (dziala, porzucone) = {
        let mut s = w.silnik.lock().unwrap();
        if s.reguly == l {
            return;
        }
        s.ustaw(l);
        // To, co czeka w kolejce dla wyłączonej automatyzacji, nie ma już po co ruszać.
        let porzucone: Vec<u64> = w.zadania.lock().unwrap().iter().filter(|(_, (id, _))| !s.regula(id).is_some_and(Regula::dziala)).map(|(n, _)| *n).collect();
        let dziala = s.dzialajace().next().is_some();
        (dziala, porzucone)
    };
    zadania::kolejka().porzuc_czekajace(&porzucone);
    if dziala && !w.watek.swap(true, Ordering::SeqCst) {
        let _ = std::thread::Builder::new().name("automat".into()).stack_size(512 << 10).spawn(petla);
    }
    w.budzik.obudz();
    zapisz(w);
    zmiana(w);
}

pub fn na_koniec() {
    if let Some(w) = W.get() {
        zapisz(w);
    }
}

fn zapisz(w: &Wspolne) {
    let b = {
        let mut s = w.silnik.lock().unwrap();
        if !std::mem::take(&mut s.zmienione) {
            return;
        }
        serde_json::to_vec(&s.zapis).unwrap_or_default()
    };
    let tmp = w.plik.with_extension("json.tmp");
    if std::fs::write(&tmp, b).is_err() || std::fs::rename(&tmp, &w.plik).is_err() {
        w.silnik.lock().unwrap().zmienione = true;
    }
}

/// Mówi oknu, że jest coś nowego. Śpiącego nie budzi, bo po przebudzeniu samo zapyta.
fn zmiana(w: &Wspolne) {
    if crate::okno::czuwa() {
        let _ = w.app.emit_to("main", "automat", ());
    }
}

fn petla() {
    let Some(w) = W.get() else { return };
    let mut foldery: Vec<czuwanie::Folder> = vec![];
    let mut zapisane = Instant::now();
    loop {
        let teraz = Instant::now();
        let wszystkie = w.odswiez.swap(false, Ordering::SeqCst);
        let (zlecenia, mut nast, podsumowanie, zmienione, zyje) = {
            let mut s = w.silnik.lock().unwrap();
            let chce = s.foldery();
            foldery.retain(|f| chce.iter().any(|c| ten_sam(c, &f.sciezka)));
            for c in &chce {
                if !foldery.iter().any(|f| ten_sam(c, &f.sciezka)) {
                    foldery.push(czuwanie::Folder::nowy(c.clone(), teraz));
                }
            }
            for f in foldery.iter_mut() {
                // Druga automatyzacja w tym samym folderze musi od razu poznać pliki, które już w nim są.
                let nowa = s.reguly.iter().any(|r| r.dziala() && ten_sam(&r.f, &f.sciezka) && s.zapis.reguly.get(&r.id).is_some_and(|m| m.z.is_none()));
                if wszystkie || nowa || f.przeglad.is_some_and(|p| p <= teraz) {
                    // Najpierw nasłuch, potem przegląd. W odwrotnej kolejności plik z tej chwili przepadłby.
                    f.nasluchuj();
                    let jest = s.przejrzyj(&f.sciezka, teraz);
                    f.po_przegladzie(jest, teraz);
                }
            }
            let (zlecenia, nast) = s.krok(teraz, &wolny);
            let (podsumowanie, cisza) = s.podsumuj(teraz);
            let nast = [nast, cisza].into_iter().flatten().chain(foldery.iter().filter_map(|f| f.przeglad)).min();
            // Pod tą samą blokadą, żeby automatyzacja włączona w tej chwili nie została bez wątku.
            let zyje = !chce.is_empty() || !s.czeka.is_empty() || s.ostatnio.is_some();
            if !zyje {
                w.watek.store(false, Ordering::SeqCst);
            }
            (zlecenia, nast, podsumowanie, s.zmienione, zyje)
        };
        let ruszylo = !zlecenia.is_empty();
        for z in zlecenia {
            zlec(w, z);
        }
        if let Some((ok, zle)) = podsumowanie {
            let t = if zle == 0 { format!("Gotowe pliki: {ok}") } else { format!("Gotowe pliki: {ok}, nieudane: {zle}") };
            ostrzezenia::zglos(&w.app, "aut", "Automatyzacje skończyły pracę", &t);
        }
        if zmienione {
            if zapisane.elapsed() >= ZAPISUJ_CO || !zyje {
                zapisz(w);
                zapisane = Instant::now();
            } else {
                let z = zapisane + ZAPISUJ_CO;
                nast = Some(nast.map_or(z, |n| n.min(z)));
            }
        }
        if ruszylo || zmienione {
            zmiana(w);
        }
        if !zyje {
            return;
        }
        czuwanie::czekaj(&w.budzik, &mut foldery, nast.map(|n| n.saturating_duration_since(Instant::now())));
    }
}

/// Czy nikt już do pliku nie pisze.
fn wolny(p: &Path) -> bool {
    !p.parent().is_some_and(|f| zadania::kolejka().pobiera_do(f)) && czuwanie::nikt_nie_pisze(p)
}

fn zlec(w: &'static Wspolne, z: Zlecenie) {
    if z.regula.co == "konwersja" {
        let gpu = w.app.state::<Dane>().daj("ust").is_none_or(|u| u["hwa"] != Value::Bool(false));
        let r = &z.regula;
        let p = zadania::Przepis::Konwersja(media::Konwersja { plik: z.plik.clone(), format: r.fmt.clone(), jakosc: r.q, folder: Some(r.folder_wyniku()), gpu, usun: false });
        // Zadanie może skończyć się, zanim zapiszemy jego numer, więc koniec czeka na tę blokadę.
        let mut l = w.zadania.lock().unwrap();
        let nr = zadania::kolejka().dodaj_auto(p, nazwa(&z.plik), r.fmt.clone(), z.mb);
        l.insert(nr, (z.regula.id, z.plik));
        return;
    }
    let mut p = w.prace.lock().unwrap();
    p.0.push_back(z);
    if !std::mem::replace(&mut p.1, true) {
        std::thread::spawn(move || loop {
            let z = {
                let mut p = w.prace.lock().unwrap();
                let Some(z) = p.0.pop_front() else {
                    p.1 = false;
                    return;
                };
                z
            };
            // Automatyzacja mogła zostać wyłączona, gdy plik czekał.
            if w.silnik.lock().unwrap().regula(&z.regula.id).is_some_and(Regula::dziala) {
                let r = wykonaj(&z);
                if let Err(e) = &r {
                    dziennik::zapisz(&format!("automatyzacja, {}", z.regula.co), e);
                }
                zakoncz(w, &z.regula.id, &z.plik, r);
            } else {
                w.silnik.lock().unwrap().porzucone(&z.regula.id, &z.plik);
                w.budzik.obudz();
            }
        });
    }
}

fn wykonaj(z: &Zlecenie) -> Result<Option<PathBuf>, String> {
    let (r, n) = (&z.regula, nazwa(&z.plik));
    let cel = r.folder_wyniku();
    let blad = |e: std::io::Error| {
        // Okno dostaje proste zdanie, a dokładny powód zostaje w dzienniku.
        dziennik::zapisz("automatyzacja, plik", &e.to_string());
        if e.kind() == std::io::ErrorKind::StorageFull { "Brak miejsca na dysku".to_string() } else { "Nie można zapisać pliku w tym folderze".to_string() }
    };
    match r.co.as_str() {
        "pdf" => Ok(pdfy::zmniejsz(&z.plik, r.q, Some(&cel), |_| true)?.pliki.pop()),
        "kopia" => {
            let cel = wolna(cel.join(&n));
            // Połowa kopii nie może wyglądać jak gotowy plik, na przykład dla programu, który wysyła folder do chmury.
            let tmp = cel.with_file_name(format!("{}.tworzony.tmp", nazwa(&cel)));
            let w = std::fs::copy(&z.plik, &tmp).and_then(|_| std::fs::rename(&tmp, &cel));
            if w.is_err() {
                let _ = std::fs::remove_file(&tmp);
            }
            w.map(|_| Some(cel)).map_err(blad)
        }
        _ => {
            let Some(p) = podfolder(&rozszerzenie(&n)) else { return Ok(None) };
            let k = cel.join(jezyk::t(p));
            std::fs::create_dir_all(&k).map_err(blad)?;
            let cel = wolna(k.join(&n));
            std::fs::rename(&z.plik, &cel).map(|_| Some(cel)).map_err(|_| "Nie udało się przenieść pliku. Może używać go inny program".to_string())
        }
    }
}

fn zakoncz(w: &Wspolne, id: &str, plik: &Path, r: Result<Option<PathBuf>, String>) {
    let kosz = w.silnik.lock().unwrap().koniec(id, plik, &r, crate::budzik::teraz());
    if let Some(p) = kosz {
        system::do_kosza_ostroznie(&p);
    }
    w.budzik.obudz();
    zmiana(w);
}

/// Kolejka skończyła zadanie, które zleciła automatyzacja. Nieudane zostaje na liście, bo można je tam ponowić.
pub fn po_zadaniu(nr: u64, r: Result<Option<PathBuf>, String>) {
    let Some(w) = W.get() else { return };
    let z = { let mut l = w.zadania.lock().unwrap(); if r.is_ok() { l.remove(&nr) } else { l.get(&nr).cloned() } };
    if let Some((id, plik)) = z {
        zakoncz(w, &id, &plik, r);
    }
}

/// Ktoś usunął zadanie z kolejki.
pub fn usuniete(nr: u64) {
    let Some(w) = W.get() else { return };
    let z = w.zadania.lock().unwrap().remove(&nr);
    if let Some((id, plik)) = z {
        w.silnik.lock().unwrap().porzucone(&id, &plik);
        w.budzik.obudz();
        zmiana(w);
    }
}

pub fn stan() -> Value {
    W.get().map_or(Value::Null, |w| w.silnik.lock().unwrap().stan())
}

pub fn obecne(id: &str, uruchom: bool) -> usize {
    let Some(w) = W.get() else { return 0 };
    let n = w.silnik.lock().unwrap().obecne(id, uruchom);
    if uruchom && n > 0 {
        w.odswiez.store(true, Ordering::SeqCst);
        w.budzik.obudz();
    }
    n
}

/* ---------- czekanie na zmiany ---------- */

#[cfg(windows)]
mod czuwanie {
    use super::{Duration, Instant, Path, PathBuf, SZUKAJ_CO, ZAGLADAJ_CO, ZBIERAJ};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::fs::OpenOptionsExt;
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{HANDLE, WAIT_FAILED, WAIT_OBJECT_0};
    use windows::Win32::Storage::FileSystem::{FindCloseChangeNotification, FindFirstChangeNotificationW, FindNextChangeNotification, GetDriveTypeW, GetVolumePathNameW, FILE_NOTIFY_CHANGE_FILE_NAME, FILE_SHARE_READ};
    use windows::Win32::System::Threading::{CreateEventW, SetEvent, WaitForMultipleObjects, INFINITE};

    const DYSK_STALY: u32 = 3;

    pub struct Budzik(isize);
    impl Budzik {
        pub fn nowy() -> Self {
            Self(unsafe { CreateEventW(None, false, false, None) }.map_or(0, |h| h.0 as isize))
        }
        pub fn obudz(&self) {
            unsafe {
                let _ = SetEvent(HANDLE(self.0 as *mut _));
            }
        }
    }

    pub struct Folder {
        pub sciezka: PathBuf,
        /// Kiedy przejrzeć folder. `None`: dopiero gdy Windows powie, że coś się zmieniło.
        pub przeglad: Option<Instant>,
        uchwyt: Option<HANDLE>,
        /// Windows już zgłosił zmianę i na następną trzeba się umówić.
        zgloszony: bool,
    }

    fn szeroka(p: &Path) -> Vec<u16> {
        p.as_os_str().encode_wide().chain([0]).collect()
    }

    fn staly(p: &Path) -> bool {
        let (s, mut b) = (szeroka(p), [0u16; 300]);
        unsafe { GetVolumePathNameW(PCWSTR(s.as_ptr()), &mut b).is_ok() && GetDriveTypeW(PCWSTR(b.as_ptr())) == DYSK_STALY }
    }

    impl Folder {
        pub fn nowy(sciezka: PathBuf, teraz: Instant) -> Self {
            Self { sciezka, przeglad: Some(teraz), uchwyt: None, zgloszony: false }
        }
        pub fn nasluchuj(&mut self) {
            unsafe {
                if let (Some(h), true) = (self.uchwyt, self.zgloszony) {
                    if FindNextChangeNotification(h).is_err() {
                        self.zamknij();
                    }
                }
                self.zgloszony = false;
                if self.uchwyt.is_none() && staly(&self.sciezka) {
                    // Same nazwy: zapisywanie dużego pliku nie budzi nas ani razu.
                    self.uchwyt = FindFirstChangeNotificationW(PCWSTR(szeroka(&self.sciezka).as_ptr()), false, FILE_NOTIFY_CHANGE_FILE_NAME).ok();
                }
            }
        }
        pub fn po_przegladzie(&mut self, jest: bool, teraz: Instant) {
            if !jest {
                self.zamknij();
            }
            self.przeglad = if !jest { Some(teraz + SZUKAJ_CO) } else if self.uchwyt.is_none() { Some(teraz + ZAGLADAJ_CO) } else { None };
        }
        fn zamknij(&mut self) {
            if let Some(h) = self.uchwyt.take() {
                unsafe {
                    let _ = FindCloseChangeNotification(h);
                }
            }
        }
    }

    impl Drop for Folder {
        fn drop(&mut self) {
            self.zamknij();
        }
    }

    /// Śpi do zmiany w którymś folderze, sygnału z programu albo podanego czasu.
    pub fn czekaj(b: &Budzik, foldery: &mut [Folder], ile: Option<Duration>) {
        // Folder, którego zmiana już czeka na przegląd, nie budzi nas drugi raz.
        let nr: Vec<usize> = (0..foldery.len()).filter(|i| foldery[*i].uchwyt.is_some() && !foldery[*i].zgloszony).collect();
        let h: Vec<HANDLE> = std::iter::once(HANDLE(b.0 as *mut _)).chain(nr.iter().filter_map(|i| foldery[*i].uchwyt)).collect();
        // Zaokrąglenie w górę, żeby nie obudzić się ułamek milisekundy za wcześnie i nie kręcić w kółko.
        let ms = ile.map_or(INFINITE, |d| (d.as_millis() as u64 + 1).min(INFINITE as u64 - 1) as u32);
        let w = unsafe { WaitForMultipleObjects(&h, false, ms) };
        if w == WAIT_FAILED {
            std::thread::sleep(Duration::from_secs(1));
            for f in foldery {
                f.zamknij();
                f.przeglad = Some(Instant::now());
            }
            return;
        }
        let i = w.0.wrapping_sub(WAIT_OBJECT_0.0) as usize;
        if (1..h.len()).contains(&i) {
            let f = &mut foldery[nr[i - 1]];
            f.zgloszony = true;
            f.przeglad = Some(Instant::now() + ZBIERAJ);
        }
    }

    /// Plik da się otworzyć tak, żeby nikt inny nie mógł do niego pisać.
    pub fn nikt_nie_pisze(p: &Path) -> bool {
        std::fs::OpenOptions::new().read(true).share_mode(FILE_SHARE_READ.0).open(p).is_ok()
    }

    // Uchwytów używa tylko wątek automatyzacji.
    unsafe impl Send for Folder {}

    #[cfg(test)]
    mod testy {
        use super::*;

        #[test]
        fn windows_budzi_po_nowym_pliku() {
            let k = std::env::temp_dir().join(format!("heciek-czuwanie-{}", std::process::id()));
            std::fs::create_dir_all(&k).unwrap();
            let b = Budzik::nowy();
            let mut f = [Folder::nowy(k.clone(), Instant::now())];
            f[0].nasluchuj();
            f[0].po_przegladzie(true, Instant::now());
            assert!(f[0].uchwyt.is_some() && f[0].przeglad.is_none());
            // Bez zmian śpi do końca podanego czasu.
            let t = Instant::now();
            czekaj(&b, &mut f, Some(Duration::from_millis(300)));
            assert!(t.elapsed() >= Duration::from_millis(290) && f[0].przeglad.is_none());
            std::fs::write(k.join("a.txt"), b"x").unwrap();
            czekaj(&b, &mut f, Some(Duration::from_secs(5)));
            assert!(f[0].zgloszony && f[0].przeglad.is_some());
            // Do przeglądu zgłoszony folder już nie budzi, a po nim znowu tak.
            let t = Instant::now();
            czekaj(&b, &mut f, Some(Duration::from_millis(300)));
            assert!(t.elapsed() >= Duration::from_millis(290));
            f[0].nasluchuj();
            f[0].po_przegladzie(true, Instant::now());
            std::fs::write(k.join("b.txt"), b"x").unwrap();
            czekaj(&b, &mut f, Some(Duration::from_secs(5)));
            assert!(f[0].zgloszony);
            b.obudz();
            let t = Instant::now();
            czekaj(&b, &mut f, None);
            assert!(t.elapsed() < Duration::from_secs(1));
            // Otwarty do zapisu plik jeszcze nie jest gotowy.
            let p = k.join("c.txt");
            let z = std::fs::File::create(&p).unwrap();
            assert!(!nikt_nie_pisze(&p));
            drop(z);
            assert!(nikt_nie_pisze(&p));
            drop(f);
            let _ = std::fs::remove_dir_all(&k);
        }
    }
}

/// Wersja zastępcza do testów poza systemem Windows: zagląda do folderów co dwie sekundy.
#[cfg(not(windows))]
mod czuwanie {
    use super::{Duration, Instant, Path, PathBuf, SPOKOJ, SZUKAJ_CO};
    use std::sync::{Condvar, Mutex};

    pub struct Budzik(Mutex<bool>, Condvar);
    impl Budzik {
        pub fn nowy() -> Self {
            Self(Mutex::new(false), Condvar::new())
        }
        pub fn obudz(&self) {
            *self.0.lock().unwrap() = true;
            self.1.notify_all();
        }
    }
    pub struct Folder {
        pub sciezka: PathBuf,
        pub przeglad: Option<Instant>,
    }
    impl Folder {
        pub fn nowy(sciezka: PathBuf, teraz: Instant) -> Self {
            Self { sciezka, przeglad: Some(teraz) }
        }
        pub fn nasluchuj(&mut self) {}
        pub fn po_przegladzie(&mut self, jest: bool, teraz: Instant) {
            self.przeglad = Some(teraz + if jest { SPOKOJ } else { SZUKAJ_CO });
        }
    }
    pub fn czekaj(b: &Budzik, _: &mut [Folder], ile: Option<Duration>) {
        let mut g = b.0.lock().unwrap();
        if !*g {
            g = b.1.wait_timeout(g, ile.unwrap_or(SZUKAJ_CO)).unwrap().0;
        }
        *g = false;
    }
    pub fn nikt_nie_pisze(_: &Path) -> bool {
        true
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    struct Kat(PathBuf);
    impl Kat {
        fn nowy(n: &str) -> Self {
            let k = std::env::temp_dir().join(format!("heciek-automat-{n}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&k);
            std::fs::create_dir_all(&k).unwrap();
            Self(k)
        }
        fn plik(&self, n: &str) -> PathBuf {
            let p = self.0.join(n);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, n).unwrap();
            p
        }
    }
    impl Drop for Kat {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn r(id: &str, f: &Path, co: &str, fmt: &str) -> Regula {
        Regula { id: id.into(), wl: true, f: f.into(), co: co.into(), fmt: fmt.into(), q: 1, ..Default::default() }
    }
    fn silnik(l: Vec<Regula>) -> Silnik {
        let mut s = Silnik::default();
        s.ustaw(l);
        for f in s.foldery() {
            s.przejrzyj(&f, Instant::now());
        }
        s
    }
    /// Przegląda foldery i zwraca, co zaczęłoby się po chwili spokoju.
    fn po_chwili(s: &mut Silnik) -> Vec<(String, String)> {
        let t = Instant::now();
        for f in s.foldery() {
            s.przejrzyj(&f, t);
        }
        s.krok(t + SPOKOJ, &|_| true).0.into_iter().map(|z| (z.regula.id, nazwa(&z.plik))).collect()
    }
    fn p(id: &str, n: &str) -> (String, String) {
        (id.into(), n.into())
    }

    #[test]
    fn tylko_nowe_i_pasujace_pliki() {
        let k = Kat::nowy("nowe");
        k.plik("stary.mp4");
        let mut s = silnik(vec![r("a", &k.0, "konwersja", "MP3")]);
        assert!(po_chwili(&mut s).is_empty());
        for n in ["nowy.mp4", "gotowy.mp3", "list.pdf", "film.mp4.crdownload", "film.f137.mp4", "film.temp.mp4", "x.tworzony.wav", "w środku/inny.mp4"] {
            k.plik(n);
        }
        assert_eq!(po_chwili(&mut s), [p("a", "nowy.mp4")]);
        // W pracy nie zaczyna się drugi raz, a po niej jest już znany.
        assert!(po_chwili(&mut s).is_empty());
        let w = k.plik("MP3/nowy.mp3");
        s.koniec("a", &k.0.join("nowy.mp4"), &Ok(Some(w)), 1);
        assert!(po_chwili(&mut s).is_empty() && s.czeka.is_empty());
        assert!(k.0.join("nowy.mp4").exists());
        assert_eq!(s.stan()["reguly"]["a"]["ile"], 1);
        // Usunięty i wrzucony jeszcze raz znowu jest nowy.
        std::fs::remove_file(k.0.join("nowy.mp4")).unwrap();
        po_chwili(&mut s);
        k.plik("nowy.mp4");
        assert_eq!(po_chwili(&mut s), [p("a", "nowy.mp4")]);
    }

    #[test]
    fn zmiana_formatu_nie_rusza_starych() {
        let k = Kat::nowy("format");
        let mut s = silnik(vec![r("a", &k.0, "konwersja", "MP3")]);
        k.plik("obraz.png");
        assert!(po_chwili(&mut s).is_empty());
        s.ustaw(vec![r("a", &k.0, "konwersja", "JPG")]);
        assert!(po_chwili(&mut s).is_empty());
        assert_eq!(s.obecne("a", false), 1);
        assert!(po_chwili(&mut s).is_empty());
        // Dopiero wyraźna prośba obejmuje to, co już leży.
        s.obecne("a", true);
        assert_eq!(po_chwili(&mut s), [p("a", "obraz.png")]);
    }

    #[test]
    fn czeka_na_koniec_zapisu() {
        let k = Kat::nowy("zapis");
        let mut s = silnik(vec![r("a", &k.0, "kopia", "")]);
        s.ustaw(vec![Regula { cel: k.0.join("kopie").to_string_lossy().into(), ..r("a", &k.0, "kopia", "") }]);
        let t = Instant::now();
        s.przejrzyj(&k.0, t);
        let f = k.plik("duzy.bin");
        s.przejrzyj(&k.0, t);
        std::fs::write(&f, "coraz więcej danych").unwrap();
        assert!(s.krok(t + SPOKOJ, &|_| true).0.is_empty());
        // Rozmiar stoi, ale ktoś wciąż trzyma plik otwarty.
        assert!(s.krok(t + SPOKOJ * 2, &|_| false).0.is_empty());
        let (l, nast) = s.krok(t + SPOKOJ * 2, &|_| true);
        assert!(l.is_empty() && nast.unwrap() > t + SPOKOJ * 2);
        assert_eq!(s.krok(nast.unwrap(), &|_| true).0.len(), 1);
        // Pusty plik to jeszcze nie plik.
        std::fs::write(k.0.join("pusty.bin"), "").unwrap();
        assert!(po_chwili(&mut s).is_empty());
    }

    #[test]
    fn wlasne_pliki_nie_kraza_w_kolko() {
        let (a, b) = (Kat::nowy("kolo-a"), Kat::nowy("kolo-b"));
        let cel = |k: &Kat| k.0.to_string_lossy().to_string();
        let mut s = silnik(vec![Regula { cel: cel(&b), ..r("a", &a.0, "kopia", "") }, Regula { cel: cel(&a), ..r("b", &b.0, "kopia", "") }]);
        let f = a.plik("x.txt");
        s.przejrzyj(&a.0, Instant::now());
        let z = s.krok(Instant::now() + SPOKOJ, &|_| true).0;
        let w = wykonaj(&z[0]).unwrap();
        assert_eq!(w, Some(b.0.join("x.txt")));
        // Drugi folder mógł zauważyć kopię, zanim powiedzieliśmy, że jest nasza.
        s.przejrzyj(&b.0, Instant::now());
        s.koniec("a", &f, &Ok(w), 1);
        assert!(po_chwili(&mut s).is_empty() && s.czeka.is_empty());
        // Kopia do tego samego folderu w ogóle nie działa.
        assert!(!Regula { cel: cel(&a) + "/", ..r("c", &a.0, "kopia", "") }.dziala());
    }

    #[test]
    fn kilka_automatyzacji_po_kolei_i_kosz_na_koncu() {
        let k = Kat::nowy("kolej");
        let mut s = silnik(vec![r("u", &k.0, "porzadek", ""), Regula { kosz: true, ..r("a", &k.0, "konwersja", "MP3") }, r("b", &k.0, "konwersja", "M4A")]);
        let f = k.plik("film.mp4");
        assert_eq!(po_chwili(&mut s), [p("a", "film.mp4")]);
        let w = |n: &str| Ok(Some(k.plik(n)));
        // Do Kosza dopiero wtedy, gdy skończą wszyscy.
        assert_eq!(s.koniec("a", &f, &w("MP3/film.mp3"), 1), None);
        assert_eq!(po_chwili(&mut s), [p("b", "film.mp4")]);
        assert_eq!(s.koniec("b", &f, &w("M4A/film.m4a"), 1), Some(f.clone()));
        // Po błędzie oryginał zostaje, więc układanie ma co przenieść.
        std::fs::remove_file(&f).unwrap();
        po_chwili(&mut s);
        k.plik("film.mp4");
        po_chwili(&mut s);
        assert_eq!(s.koniec("a", &f, &Err("błąd".into()), 1), None);
        po_chwili(&mut s);
        assert_eq!(s.koniec("b", &f, &w("M4A/film.m4a"), 1), None);
        s.przejrzyj(&k.0, Instant::now());
        let z = s.krok(Instant::now() + SPOKOJ, &|_| true).0;
        assert_eq!(wykonaj(&z[0]).unwrap(), Some(k.0.join("Filmy/film.mp4")));
        assert!(!f.exists());
    }

    #[test]
    fn zmieniony_oryginal_nie_idzie_do_kosza() {
        let k = Kat::nowy("kosz");
        let mut s = silnik(vec![Regula { kosz: true, ..r("a", &k.0, "konwersja", "MP3") }]);
        let f = k.plik("a.wav");
        po_chwili(&mut s);
        std::fs::write(&f, "ktoś go w tym czasie zmienił").unwrap();
        assert_eq!(s.koniec("a", &f, &Ok(Some(k.plik("MP3/a.mp3"))), 1), None);
        // Bez wyniku też nie, na przykład gdy PDF nie dał się zmniejszyć.
        let f = k.plik("b.wav");
        po_chwili(&mut s);
        assert_eq!(s.koniec("a", &f, &Ok(None), 1), None);
    }

    #[test]
    fn znikajacy_folder_i_wylaczanie() {
        let k = Kat::nowy("znika");
        let (f, obok) = (k.0.join("praca"), k.0.join("obok"));
        k.plik("praca/stary.wav");
        let mut s = silnik(vec![r("a", &f, "konwersja", "MP3")]);
        std::fs::rename(&f, &obok).unwrap();
        assert!(!s.przejrzyj(&f, Instant::now()));
        assert_eq!(s.stan()["reguly"]["a"]["stan"], "brak");
        std::fs::rename(&obok, &f).unwrap();
        // Wrócił ten sam dysk, a nie nowe pliki. To, co doszło, gdy go nie było, już jest nowe.
        k.plik("praca/nowy.wav");
        assert_eq!(po_chwili(&mut s), [p("a", "nowy.wav")]);
        s.porzucone("a", &f.join("nowy.wav"));
        // Pliki z czasu, gdy automatyzacja była wyłączona, zostają w spokoju.
        s.ustaw(vec![Regula { wl: false, ..r("a", &f, "konwersja", "MP3") }]);
        k.plik("praca/w przerwie.wav");
        s.ustaw(vec![r("a", &f, "konwersja", "MP3")]);
        assert!(po_chwili(&mut s).is_empty());
        k.plik("praca/potem.wav");
        assert_eq!(po_chwili(&mut s), [p("a", "potem.wav")]);
    }

    #[test]
    fn pamiec_po_zamknieciu_programu() {
        let k = Kat::nowy("pamiec");
        let mut s = silnik(vec![r("a", &k.0, "konwersja", "MP3")]);
        k.plik("zaczety.wav");
        po_chwili(&mut s);
        let b = serde_json::to_vec(&s.zapis).unwrap();
        k.plik("bez programu.wav");
        let mut s = Silnik { zapis: serde_json::from_slice(&b).unwrap(), ..Default::default() };
        s.ustaw(vec![r("a", &k.0, "konwersja", "MP3")]);
        // Przerwana praca i pliki wrzucone, gdy program nie działał, czekają na następny start.
        assert_eq!(po_chwili(&mut s), [p("a", "bez programu.wav"), p("a", "zaczety.wav")]);
    }

    #[test]
    fn podsumowanie_raz_na_serie() {
        let k = Kat::nowy("seria");
        let mut s = silnik(vec![r("a", &k.0, "konwersja", "MP3")]);
        let l = ["1.wav", "2.wav", "3.wav"].map(|n| k.plik(n));
        assert_eq!(po_chwili(&mut s).len(), 3);
        let pozniej = Instant::now() + CISZA * 2;
        for (i, f) in l.iter().enumerate() {
            assert_eq!(s.podsumuj(pozniej).0, None);
            s.koniec("a", f, &if i == 1 { Err("błąd".into()) } else { Ok(None) }, 1);
        }
        assert_eq!(s.podsumuj(Instant::now()).0, None);
        assert_eq!(s.podsumuj(pozniej).0, Some((2, 1)));
        assert_eq!(s.podsumuj(pozniej), (None, None));
    }

    #[test]
    fn duza_porcja_idzie_po_kawalku() {
        let k = Kat::nowy("porcja");
        let mut s = silnik(vec![r("a", &k.0, "konwersja", "MP3")]);
        for i in 0..NARAZ + 5 {
            k.plik(&format!("{i}.wav"));
        }
        let l = po_chwili(&mut s);
        assert_eq!(l.len(), NARAZ);
        // Reszta jest gotowa i nie każe nam się budzić, dopóki któryś plik się nie skończy.
        assert_eq!(s.krok(Instant::now() + SPOKOJ, &|_| true).1, None);
        for (_, n) in &l[..3] {
            s.koniec("a", &k.0.join(n), &Ok(None), 1);
        }
        assert_eq!(po_chwili(&mut s).len(), 3);
    }

    /// Ile kosztuje przegląd dużego folderu, na przykład Pobranych: `cargo test --release automat_koszt -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn automat_koszt() {
        let k = Kat::nowy("koszt");
        for i in 0..10_000 {
            k.plik(&format!("plik numer {i}.wav"));
        }
        let mut s = silnik(vec![r("a", &k.0, "konwersja", "MP3")]);
        let t = Instant::now();
        for _ in 0..20 {
            s.przejrzyj(&k.0, Instant::now());
        }
        println!("przegląd 10 000 plików: {:?}, zapis: {} KB", t.elapsed() / 20, serde_json::to_vec(&s.zapis).unwrap().len() / 1024);
    }

    #[test]
    fn te_same_formaty_co_w_konwersji() {
        let js = include_str!("../../ui/czesci/konwersja.js");
        let l: Vec<&str> = js.lines().filter(|l| l.contains("ROZ_MEDIA =") || l.contains("const ROZ =")).flat_map(|l| l.split('\'').nth(1).unwrap().split(' ')).collect();
        assert_eq!(l.join(" "), [FILMY, MUZYKA, OBRAZY].join(" "));
    }
}
