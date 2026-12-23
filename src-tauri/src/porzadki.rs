//! Porządki na dysku: co zajmuje miejsce, powtórzone pliki i stare pobrania.
//! Ten moduł sam niczego nie usuwa. Do Kosza trafiają tylko pliki, które ktoś zaznaczył i potwierdził.
use crate::system;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs::{File, Metadata};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant, UNIX_EPOCH};

/// Mniejsze pliki liczą się do rozmiaru folderów, ale nie pokazujemy ich osobno.
const DUZY: u64 = 1_000_000;
const NAJWIECEJ: usize = 200;

#[derive(Debug)]
struct Folder {
    nazwa: String,
    rodzic: Option<usize>,
    b: u64,
    plikow: u64,
}

#[derive(Clone, Debug)]
struct Plik {
    nazwa: String,
    folder: usize,
    b: u64,
    zm: u64,
    /// Windows, programy i pliki ukryte. Można je obejrzeć, ale nie da się ich zaznaczyć.
    chroniony: bool,
    /// Treść leży tylko w chmurze. Odczyt zacząłby ją pobierać.
    w_chmurze: bool,
}

#[derive(Default)]
struct Drzewo {
    korzen: PathBuf,
    f: Vec<Folder>,
    p: Vec<Plik>,
    bez_dostepu: u64,
}

static WYNIK: Mutex<Option<Arc<Drzewo>>> = Mutex::new(None);
/// Ścieżki, które pokazaliśmy na liście jako możliwe do usunięcia, razem z rozmiarem i datą.
static WOLNO: Mutex<Option<HashMap<PathBuf, (u64, u64)>>> = Mutex::new(None);
/// Zwiększenie numeru przerywa trwające szukanie.
static NUMER: AtomicU64 = AtomicU64::new(0);

pub fn przerwij() {
    NUMER.fetch_add(1, Relaxed);
}

fn zmieniony(m: &Metadata) -> u64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64)
}

/// Pobrany plik często ma datę z serwera, więc liczy się też chwila, w której pojawił się na dysku.
fn pojawil_sie(m: &Metadata) -> u64 {
    let c = m.created().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
    c.max(zmieniony(m))
}

/// (skrót do innego miejsca, ukryty lub systemowy, tylko w chmurze)
#[cfg(windows)]
fn cechy(m: &Metadata) -> (bool, bool, bool) {
    use std::os::windows::fs::MetadataExt;
    let a = m.file_attributes();
    // Folder w OneDrive też ma znacznik 0x400, więc za skrót uważamy tylko to, co za skrót uważa system.
    (m.file_type().is_symlink(), a & 0x6 != 0, a & (0x1000 | 0x0004_0000 | 0x0040_0000) != 0)
}
#[cfg(not(windows))]
fn cechy(m: &Metadata) -> (bool, bool, bool) {
    (m.file_type().is_symlink(), false, false)
}

/// Foldery Windows i programów. Usunięcie czegokolwiek z nich mogłoby zepsuć komputer.
fn chronione() -> Vec<PathBuf> {
    ["SystemRoot", "ProgramFiles", "ProgramFiles(x86)", "ProgramW6432", "ProgramData", "APPDATA", "LOCALAPPDATA"].iter().filter_map(|z| std::env::var_os(z)).map(PathBuf::from).filter(|p| p.is_absolute()).collect()
}

fn ta_sama(a: &Path, b: &Path) -> bool {
    if cfg!(windows) { a.to_string_lossy().eq_ignore_ascii_case(&b.to_string_lossy()) } else { a == b }
}

/// Foldery na samej górze dysku, które należą do systemu: Kosz, punkty przywracania, odzyskiwanie.
fn systemowy(n: &str) -> bool {
    n.starts_with('$') || ["system volume information", "recovery", "perflogs", "config.msi", "windowsapps", "windows", "program files", "program files (x86)", "programdata"].contains(&n.to_lowercase().as_str())
}

/// Foldery pełne plików, które muszą się powtarzać, bo tak działają narzędzia programistów i gry.
fn roboczy(n: &str) -> bool {
    n.starts_with('.') || ["node_modules", "steamapps", "__pycache__", "venv", "epic games", "riot games"].contains(&n.to_lowercase().as_str())
}

/* ---------- przegląd dysku ---------- */

struct Praca {
    stos: Vec<(PathBuf, usize, bool)>,
    /// Ile wątków właśnie czyta folder. Koniec jest wtedy, gdy stos jest pusty i nikt nie pracuje.
    zajete: usize,
}

fn przejrzyj(korzen: &Path, numer: u64, glos: &(dyn Fn(u64, u64, &str) + Sync)) -> Result<Drzewo, String> {
    if !korzen.is_dir() {
        return Err("Nie ma już tego folderu".into());
    }
    let chr = chronione();
    let czy_chr = |p: &Path| chr.iter().any(|c| ta_sama(c, p) || p.ancestors().any(|a| ta_sama(a, c)));
    let glowny = korzen.parent().is_none();
    let d = Mutex::new(Drzewo { korzen: korzen.into(), f: vec![Folder { nazwa: String::new(), rodzic: None, b: 0, plikow: 0 }], ..Default::default() });
    let pr = (Mutex::new(Praca { stos: vec![(korzen.to_path_buf(), 0, czy_chr(korzen))], zajete: 0 }), Condvar::new());
    let (razem, ile) = (AtomicU64::new(0), AtomicU64::new(0));
    let ost = Mutex::new(Instant::now());
    let watkow = std::thread::available_parallelism().map_or(2, |n| n.get() / 2).clamp(1, 4);
    std::thread::scope(|s| {
        for _ in 0..watkow {
            s.spawn(|| loop {
                let (k, nr, ch) = {
                    let mut g = pr.0.lock().unwrap();
                    loop {
                        if NUMER.load(Relaxed) != numer {
                            g.stos.clear();
                        }
                        if let Some(x) = g.stos.pop() {
                            g.zajete += 1;
                            break x;
                        }
                        if g.zajete == 0 {
                            pr.1.notify_all();
                            return;
                        }
                        g = pr.1.wait_timeout(g, Duration::from_millis(100)).unwrap().0;
                    }
                };
                let (mut podf, mut pl, mut b, mut n, mut zle) = (vec![], vec![], 0u64, 0u64, 0u64);
                match std::fs::read_dir(&k) {
                    Err(_) => zle = 1,
                    Ok(l) => {
                        for e in l.flatten() {
                            // W Windows te dane przychodzą razem z listą plików, więc nic dodatkowo nie kosztują.
                            let Ok(m) = e.metadata() else { continue };
                            let (skrot, ukryty, w_chmurze) = cechy(&m);
                            if skrot {
                                continue;
                            }
                            let nazwa = e.file_name().to_string_lossy().into_owned();
                            if m.is_dir() {
                                let p = e.path();
                                let ch = ch || ukryty || (glowny && nr == 0 && systemowy(&nazwa)) || czy_chr(&p);
                                podf.push((p, nazwa, ch));
                            } else {
                                n += 1;
                                if w_chmurze {
                                    continue;
                                }
                                b += m.len();
                                if m.len() >= DUZY {
                                    pl.push(Plik { nazwa, folder: nr, b: m.len(), zm: zmieniony(&m), chroniony: ch || ukryty, w_chmurze });
                                }
                            }
                        }
                    }
                }
                let nowe: Vec<(PathBuf, usize, bool)> = {
                    let mut d = d.lock().unwrap();
                    d.f[nr].b = b;
                    d.f[nr].plikow = n;
                    d.bez_dostepu += zle;
                    d.p.append(&mut pl);
                    podf.into_iter().map(|(p, nazwa, ch)| { d.f.push(Folder { nazwa, rodzic: Some(nr), b: 0, plikow: 0 }); (p, d.f.len() - 1, ch) }).collect()
                };
                razem.fetch_add(b, Relaxed);
                ile.fetch_add(n, Relaxed);
                {
                    let mut g = pr.0.lock().unwrap();
                    g.stos.extend(nowe);
                    g.zajete -= 1;
                }
                pr.1.notify_all();
                if let Ok(mut o) = ost.try_lock() {
                    if o.elapsed() > Duration::from_millis(250) {
                        *o = Instant::now();
                        glos(ile.load(Relaxed), razem.load(Relaxed), &k.to_string_lossy());
                    }
                }
            });
        }
    });
    if NUMER.load(Relaxed) != numer {
        return Err("przerwane".into());
    }
    let mut d = d.into_inner().unwrap();
    // Podfolder zawsze stoi na liście po swoim folderze, więc wystarczy dodawać od końca.
    for i in (1..d.f.len()).rev() {
        let (b, n) = (d.f[i].b, d.f[i].plikow);
        let r = d.f[i].rodzic.unwrap();
        d.f[r].b += b;
        d.f[r].plikow += n;
    }
    d.p.sort_by_key(|p| std::cmp::Reverse(p.b));
    Ok(d)
}

impl Drzewo {
    fn sciezka(&self, mut i: usize) -> PathBuf {
        let mut l = vec![];
        while let Some(r) = self.f[i].rodzic {
            l.push(self.f[i].nazwa.as_str());
            i = r;
        }
        let mut p = self.korzen.clone();
        p.extend(l.into_iter().rev());
        p
    }
    fn wiersz(&self, p: &Plik) -> Value {
        json!({"p": self.sciezka(p.folder).join(&p.nazwa), "n": p.nazwa, "b": p.b, "zm": p.zm, "ch": p.chroniony})
    }
}

fn pozwol(l: impl IntoIterator<Item = (PathBuf, u64, u64)>, od_nowa: bool) {
    let mut w = WOLNO.lock().unwrap();
    if od_nowa || w.is_none() {
        *w = Some(HashMap::new());
    }
    w.as_mut().unwrap().extend(l.into_iter().map(|(p, b, z)| (p, (b, z))));
}

pub fn miejsce(korzen: &Path, glos: &(dyn Fn(u64, u64, &str) + Sync)) -> Result<Value, String> {
    let numer = NUMER.fetch_add(1, Relaxed) + 1;
    let d = Arc::new(przejrzyj(korzen, numer, glos)?);
    *WYNIK.lock().unwrap() = Some(d);
    WOLNO.lock().unwrap().take();
    folder(0)
}

/// Zawartość jednego folderu z ostatniego przeglądu: największe podfoldery i pliki z całego jego wnętrza.
pub fn folder(nr: usize) -> Result<Value, String> {
    let d = WYNIK.lock().unwrap().clone().ok_or("Najpierw sprawdź dysk")?;
    if nr >= d.f.len() {
        return Err("Nie ma takiego folderu".into());
    }
    let mut pod: Vec<usize> = (nr + 1..d.f.len()).filter(|&i| d.f[i].rodzic == Some(nr)).collect();
    pod.sort_by_key(|&i| std::cmp::Reverse(d.f[i].b));
    // Podfoldery mają większe numery, więc jedno przejście wystarcza, żeby znaleźć całe wnętrze.
    let mut wewn = vec![false; d.f.len()];
    wewn[nr] = true;
    for i in nr + 1..d.f.len() {
        wewn[i] = d.f[i].rodzic.is_some_and(|r| wewn[r]);
    }
    let pl: Vec<&Plik> = d.p.iter().filter(|p| wewn[p.folder]).take(NAJWIECEJ).collect();
    pozwol(pl.iter().filter(|p| !p.chroniony).map(|p| (d.sciezka(p.folder).join(&p.nazwa), p.b, p.zm)), false);
    let mut droga = vec![];
    let mut i = Some(nr);
    while let Some(k) = i {
        droga.push(json!({"i": k, "n": d.f[k].nazwa}));
        i = d.f[k].rodzic;
    }
    droga.reverse();
    Ok(json!({
        "i": nr, "p": d.sciezka(nr), "b": d.f[nr].b, "plikow": d.f[nr].plikow, "korzen": d.korzen, "droga": droga, "bezDostepu": d.bez_dostepu,
        "foldery": pod.iter().filter(|&&i| d.f[i].b > 0).take(60).map(|&i| json!({"i": i, "n": d.f[i].nazwa, "b": d.f[i].b, "plikow": d.f[i].plikow})).collect::<Vec<_>>(),
        "pliki": pl.iter().map(|p| d.wiersz(p)).collect::<Vec<_>>(),
    }))
}

/* ---------- powtórzone pliki ---------- */

/// Skrót początku i końca pliku. Wystarcza, żeby odrzucić prawie wszystkie różne pliki bez czytania ich w całości.
fn skrot_krotki(p: &Path, b: u64) -> Option<[u8; 32]> {
    const ILE: u64 = 64 * 1024;
    let mut f = File::open(p).ok()?;
    let mut h = Sha256::new();
    let mut bufor = vec![];
    f.by_ref().take(ILE).read_to_end(&mut bufor).ok()?;
    if b > ILE {
        f.seek(SeekFrom::Start(b.saturating_sub(ILE).max(ILE))).ok()?;
        f.take(ILE).read_to_end(&mut bufor).ok()?;
    }
    h.update(&bufor);
    Some(h.finalize().into())
}

fn skrot_caly(p: &Path, numer: u64, mut krok: impl FnMut(u64)) -> Option<[u8; 32]> {
    let mut f = File::open(p).ok()?;
    let (mut h, mut b) = (Sha256::new(), vec![0u8; 1 << 20]);
    loop {
        let n = f.read(&mut b).ok()?;
        if n == 0 {
            return Some(h.finalize().into());
        }
        if NUMER.load(Relaxed) != numer {
            return None;
        }
        h.update(&b[..n]);
        krok(n as u64);
    }
}

pub fn duplikaty(korzen: &Path, glos: &(dyn Fn(u64, u64, &str) + Sync), postep: &dyn Fn(f64)) -> Result<Value, String> {
    let numer = NUMER.fetch_add(1, Relaxed) + 1;
    let d = przejrzyj(korzen, numer, glos)?;
    let mut rob = vec![false; d.f.len()];
    for i in 1..d.f.len() {
        rob[i] = roboczy(&d.f[i].nazwa) || rob[d.f[i].rodzic.unwrap()];
    }
    let mut wg: HashMap<u64, Vec<&Plik>> = HashMap::new();
    for p in d.p.iter().filter(|p| !p.chroniony && !p.w_chmurze && !rob[p.folder]) {
        wg.entry(p.b).or_default().push(p);
    }
    let mut kand: Vec<(u64, Vec<&Plik>)> = vec![];
    for (b, l) in wg.into_iter().filter(|x| x.1.len() > 1) {
        let mut g: HashMap<[u8; 32], Vec<&Plik>> = HashMap::new();
        for p in l {
            if NUMER.load(Relaxed) != numer {
                return Err("przerwane".into());
            }
            if let Some(s) = skrot_krotki(&d.sciezka(p.folder).join(&p.nazwa), b) {
                g.entry(s).or_default().push(p);
            }
        }
        kand.extend(g.into_values().filter(|l| l.len() > 1).map(|l| (b, l)));
    }
    let razem = kand.iter().map(|(b, l)| b * l.len() as u64).sum::<u64>().max(1);
    let (mut jest, mut ost, mut grupy) = (0u64, Instant::now(), vec![]);
    for (b, l) in kand {
        let mut g: HashMap<[u8; 32], Vec<&Plik>> = HashMap::new();
        for p in l {
            let s = skrot_caly(&d.sciezka(p.folder).join(&p.nazwa), numer, |n| {
                jest += n;
                if ost.elapsed() > Duration::from_millis(250) {
                    ost = Instant::now();
                    postep(jest as f64 / razem as f64 * 100.0);
                }
            });
            if NUMER.load(Relaxed) != numer {
                return Err("przerwane".into());
            }
            if let Some(s) = s {
                g.entry(s).or_default().push(p);
            }
        }
        grupy.extend(g.into_values().filter(|l| l.len() > 1).map(|l| (b, l)));
    }
    grupy.sort_by_key(|(b, l)| std::cmp::Reverse(b * (l.len() as u64 - 1)));
    let odzysk: u64 = grupy.iter().map(|(b, l)| b * (l.len() as u64 - 1)).sum();
    let ile = grupy.len();
    grupy.truncate(NAJWIECEJ);
    pozwol(grupy.iter().flat_map(|(b, l)| l.iter().map(|p| (d.sciezka(p.folder).join(&p.nazwa), *b, p.zm))), true);
    let w: Vec<Value> = grupy
        .iter_mut()
        .map(|(b, l)| {
            // Najstarszy plik to najpewniej oryginał, więc stoi pierwszy.
            l.sort_by(|x, y| x.zm.cmp(&y.zm).then(x.nazwa.len().cmp(&y.nazwa.len())));
            json!({"b": b, "l": l.iter().map(|p| d.wiersz(p)).collect::<Vec<_>>()})
        })
        .collect();
    Ok(json!({"grupy": w, "ile": ile, "odzysk": odzysk}))
}

/* ---------- stare pobrania ---------- */

fn waga_folderu(p: &Path, ost: &mut u64, gleb: u32) -> u64 {
    let mut b = 0;
    for e in std::fs::read_dir(p).into_iter().flatten().flatten() {
        let Ok(m) = e.metadata() else { continue };
        let (skrot, _, chmura) = cechy(&m);
        if skrot {
            continue;
        }
        if m.is_dir() {
            if gleb < 40 {
                b += waga_folderu(&e.path(), ost, gleb + 1);
            }
        } else {
            *ost = (*ost).max(pojawil_sie(&m));
            b += if chmura { 0 } else { m.len() };
        }
    }
    b
}

pub fn stare(foldery: &[PathBuf], dni: u64) -> Result<Value, String> {
    let granica = crate::budzik::teraz().saturating_sub(dni * 86_400_000);
    let (mut l, mut byly) = (vec![], HashSet::new());
    for k in foldery.iter().filter(|k| byly.insert(k.to_string_lossy().to_lowercase())) {
        for e in std::fs::read_dir(k).into_iter().flatten().flatten() {
            let Ok(m) = e.metadata() else { continue };
            let (skrot, ukryty, chmura) = cechy(&m);
            let n = e.file_name().to_string_lossy().into_owned();
            // Folder pobierania ustawiony na przykład na Pulpit nie może wciągnąć na listę innych folderów z listy.
            if skrot || ukryty || chmura || n.starts_with('.') || foldery.iter().any(|f| ta_sama(f, &e.path())) {
                continue;
            }
            let mut t = pojawil_sie(&m);
            let b = if m.is_dir() { waga_folderu(&e.path(), &mut t, 0) } else { m.len() };
            if t < granica {
                l.push((e.path(), n, b, t, m.is_dir(), zmieniony(&m)));
            }
        }
    }
    l.sort_by_key(|x| std::cmp::Reverse(x.2));
    let (ile, razem) = (l.len(), l.iter().map(|x| x.2).sum::<u64>());
    l.truncate(NAJWIECEJ * 2);
    pozwol(l.iter().map(|x| (x.0.clone(), if x.4 { u64::MAX } else { x.2 }, x.5)), true);
    Ok(json!({"pliki": l.iter().map(|(p, n, b, t, k, _)| json!({"p": p, "n": n, "b": b, "zm": t, "k": k, "ch": false})).collect::<Vec<_>>(), "ile": ile, "razem": razem}))
}

/* ---------- do Kosza ---------- */

/// `zostaw`: przy powtórzonych plikach co najmniej jeden z każdej grupy musi zostać na dysku.
pub fn do_kosza(pliki: &[PathBuf], zostaw: &[Vec<PathBuf>]) -> Result<Value, String> {
    let usun: HashSet<&PathBuf> = pliki.iter().collect();
    for g in zostaw {
        if g.iter().any(|p| usun.contains(p)) && !g.iter().any(|p| !usun.contains(p) && p.is_file()) {
            return Err("Z każdej grupy musi zostać co najmniej jeden plik".into());
        }
    }
    let wolno = WOLNO.lock().unwrap().clone().unwrap_or_default();
    let (mut ok, mut b, mut zle) = (vec![], 0u64, vec![]);
    for p in pliki {
        let Some(&(roz, zm)) = wolno.get(p) else {
            zle.push(p);
            continue;
        };
        // Plik zmieniony od czasu przeglądu może być już czymś innym, niż widać na liście.
        let ten_sam = std::fs::symlink_metadata(p).is_ok_and(|m| zmieniony(&m) == zm && (m.is_dir() == (roz == u64::MAX)) && (m.is_dir() || m.len() == roz));
        if !ten_sam {
            zle.push(p);
            continue;
        }
        let waga = if roz == u64::MAX { waga_folderu(p, &mut 0, 0) } else { roz };
        system::do_kosza_ostroznie(p);
        if p.exists() {
            zle.push(p);
        } else {
            b += waga;
            ok.push(p);
        }
    }
    Ok(json!({"usuniete": ok, "b": b, "zle": zle}))
}

#[cfg(test)]
mod testy {
    use super::*;

    /// Wyniki przeglądu są wspólne dla całego programu, więc te testy nie mogą iść jednocześnie.
    static PO_KOLEI: Mutex<()> = Mutex::new(());

    fn kat(n: &str) -> PathBuf {
        let k = std::env::temp_dir().join(format!("heciek-porz-{n}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&k);
        std::fs::create_dir_all(&k).unwrap();
        k
    }
    fn plik(p: PathBuf, b: usize, znak: u8) -> PathBuf {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(&p, vec![znak; b]).unwrap();
        p
    }

    #[test]
    fn liczy_foldery_razem_z_wnetrzem() {
        let _g = PO_KOLEI.lock().unwrap_or_else(|e| e.into_inner());
        let k = kat("miejsce");
        plik(k.join("a/b/duzy.bin"), 3_000_000, 1);
        plik(k.join("a/maly.txt"), 500, 1);
        plik(k.join("c/sredni.bin"), 1_500_000, 2);
        let w = miejsce(&k, &|_, _, _| {}).unwrap();
        assert_eq!((w["b"].as_u64(), w["plikow"].as_u64()), (Some(4_500_500), Some(3)));
        assert_eq!((w["foldery"][0]["n"].as_str(), w["foldery"][0]["b"].as_u64()), (Some("a"), Some(3_000_500)));
        assert_eq!(w["pliki"].as_array().unwrap().len(), 2);
        let w = folder(w["foldery"][0]["i"].as_u64().unwrap() as usize).unwrap();
        assert_eq!(w["pliki"][0]["p"].as_str().unwrap(), k.join("a").join("b").join("duzy.bin").to_string_lossy());
        assert_eq!(w["droga"].as_array().unwrap().len(), 2);
        let _ = std::fs::remove_dir_all(k);
    }

    #[test]
    fn znajduje_tylko_prawdziwe_powtorzenia() {
        let _g = PO_KOLEI.lock().unwrap_or_else(|e| e.into_inner());
        let k = kat("dupl");
        let a = plik(k.join("a.bin"), 2_000_000, 7);
        let b = plik(k.join("kopia/a (1).bin"), 2_000_000, 7);
        // Ten sam rozmiar, początek i koniec, ale inny środek.
        let mut t = vec![7u8; 2_000_000];
        t[1_000_000] = 8;
        std::fs::write(k.join("inny.bin"), t).unwrap();
        plik(k.join("node_modules/a.bin"), 2_000_000, 7);
        let w = duplikaty(&k, &|_, _, _| {}, &|_| {}).unwrap();
        assert_eq!((w["ile"].as_u64(), w["odzysk"].as_u64()), (Some(1), Some(2_000_000)));
        assert_eq!(w["grupy"][0]["l"].as_array().unwrap().len(), 2);
        // Nie da się usunąć wszystkich kopii naraz.
        let g = vec![vec![a.clone(), b.clone()]];
        assert!(do_kosza(&[a.clone(), b.clone()], &g).is_err());
        assert!(a.exists() && b.exists());
        let _ = std::fs::remove_dir_all(k);
    }

    #[test]
    fn nie_rusza_tego_czego_nie_bylo_na_liscie() {
        let _g = PO_KOLEI.lock().unwrap_or_else(|e| e.into_inner());
        let k = kat("kosz");
        let a = plik(k.join("a.bin"), 2_000_000, 7);
        let obcy = plik(k.join("obcy.txt"), 10, 7);
        miejsce(&k, &|_, _, _| {}).unwrap();
        std::fs::write(&a, b"zmieniony").unwrap();
        let w = do_kosza(&[a.clone(), obcy.clone()], &[]).unwrap();
        assert_eq!((w["usuniete"].as_array().unwrap().len(), w["zle"].as_array().unwrap().len()), (0, 2));
        assert!(a.exists() && obcy.exists());
        let _ = std::fs::remove_dir_all(k);
    }

    #[test]
    fn stare_to_te_ktore_dawno_sie_pojawily() {
        let _g = PO_KOLEI.lock().unwrap_or_else(|e| e.into_inner());
        let k = kat("stare");
        plik(k.join("nowy.zip"), 1000, 1);
        assert_eq!(stare(&[k.clone(), k.clone()], 30).unwrap()["ile"], 0);
        std::thread::sleep(Duration::from_millis(30));
        let w = stare(&[k.clone()], 0).unwrap();
        assert_eq!((w["ile"].as_u64(), w["razem"].as_u64()), (Some(1), Some(1000)));
        let _ = std::fs::remove_dir_all(k);
    }

    #[cfg(windows)]
    #[test]
    fn plik_trafia_do_kosza() {
        let _g = PO_KOLEI.lock().unwrap_or_else(|e| e.into_inner());
        let k = kat("kosz2");
        let a = plik(k.join("a.bin"), 2_000_000, 7);
        miejsce(&k, &|_, _, _| {}).unwrap();
        let w = do_kosza(&[a.clone()], &[]).unwrap();
        assert_eq!(w["b"].as_u64(), Some(2_000_000));
        assert!(!a.exists());
        let _ = std::fs::remove_dir_all(k);
    }
}
