//! Kolejka: pobierania, konwersje i eksport. Działa w tle, także gdy okno jest ukryte.
use crate::{automat, media, okno, pobieranie, proces::Uchwyt, skladniki};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Stan {
    Czeka,
    Trwa,
    Pauza,
    Gotowe,
    Blad,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(tag = "typ", rename_all = "lowercase")]
pub enum Przepis {
    Pobieranie(pobieranie::Opcje),
    Konwersja(media::Konwersja),
    Eksport(media::Eksport),
    Skladniki { pobieranie: bool },
}

#[derive(Serialize, Clone)]
pub struct Zadanie {
    pub id: u64,
    pub rodzaj: &'static str,
    pub t: String,
    pub f: String,
    pub mb: f64,
    pub stan: Stan,
    pub p: f64,
    /// Pobieranie: MB/s. Konwersja: ile razy szybciej niż odtwarzanie.
    pub v: f64,
    pub zost: Option<u64>,
    pub info: String,
    pub plik: Option<PathBuf>,
    /// Lista filmów: ile już jest i ile ma być.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lz: Option<(usize, usize)>,
    /// Trzy ostatnie pliki z listy, na okładki folderów.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub pliki: Vec<PathBuf>,
    /// Zleciła je automatyzacja, a nie człowiek.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub auto: bool,
    #[serde(skip)]
    przepis: Przepis,
    #[serde(skip)]
    uchwyt: Option<Uchwyt>,
    #[serde(skip)]
    przebieg: u64,
}

pub struct Kolejka {
    app: OnceLock<AppHandle>,
    lista: Mutex<Vec<Zadanie>>,
    nr: AtomicU64,
    naraz: AtomicU64,
    ost: Mutex<Instant>,
}

/// To, co zadanie dostaje do ręki, żeby zgłaszać postęp i reagować na pauzę.
#[derive(Clone)]
pub struct Praca {
    pub id: u64,
    przebieg: u64,
    k: Arc<Kolejka>,
}

pub fn kolejka() -> &'static Arc<Kolejka> {
    static K: OnceLock<Arc<Kolejka>> = OnceLock::new();
    K.get_or_init(|| {
        Arc::new(Kolejka { app: OnceLock::new(), lista: Mutex::new(vec![]), nr: AtomicU64::new(1), naraz: AtomicU64::new(2), ost: Mutex::new(Instant::now()) })
    })
}

impl Praca {
    fn zmien(&self, f: impl FnOnce(&mut Zadanie)) {
        let mut l = self.k.lista.lock().unwrap();
        if let Some(z) = l.iter_mut().find(|z| z.id == self.id && z.przebieg == self.przebieg) {
            f(z);
        }
    }
    pub fn postep(&self, p: f64, v: f64, zost: Option<u64>) {
        self.zmien(|z| {
            z.p = p.clamp(z.p, 99.9);
            z.v = v;
            z.zost = zost;
        });
        self.k.glos(false);
    }
    pub fn info(&self, t: &str) {
        self.zmien(|z| z.info = t.to_string());
        self.k.glos(true);
    }
    pub fn rozmiar(&self, mb: f64) {
        self.zmien(|z| z.mb = mb);
    }
    pub fn lista(&self, jest: usize, ile: usize, pliki: &[PathBuf]) {
        self.zmien(|z| {
            z.lz = Some((jest, ile));
            z.pliki = pliki.to_vec();
        });
        self.k.glos(true);
    }
    pub fn proces(&self, u: Option<Uchwyt>) {
        self.zmien(|z| z.uchwyt = u);
        // Zadanie zatrzymane, zanim program zdążył wystartować.
        if let (Some(u), false) = (u, self.trwa()) {
            u.zabij();
        }
    }
    pub fn trwa(&self) -> bool {
        self.k.lista.lock().unwrap().iter().any(|z| z.id == self.id && z.przebieg == self.przebieg && matches!(z.stan, Stan::Trwa | Stan::Pauza))
    }
}

impl Kolejka {
    pub fn podlacz(&self, a: AppHandle) {
        let _ = self.app.set(a);
    }

    pub fn ile_naraz(&self, n: u64) {
        self.naraz.store(n.clamp(1, 4), Ordering::Relaxed);
    }

    pub fn lista(&self) -> Vec<Zadanie> {
        self.lista.lock().unwrap().clone()
    }

    pub fn aktywne(&self) -> usize {
        self.lista.lock().unwrap().iter().filter(|z| matches!(z.stan, Stan::Czeka | Stan::Trwa)).count()
    }

    /// Jedno zadanie do mini widgetu: to, które trwa, a gdy żadne, najbliższe albo ostatnie. `ile`: ile jeszcze zostało, razem z nim.
    pub fn skrot(&self) -> Value {
        let l = self.lista.lock().unwrap();
        let po = |s: Stan| l.iter().find(|z| z.stan == s);
        let ost = l.iter().filter(|z| matches!(z.stan, Stan::Gotowe | Stan::Blad)).max_by_key(|z| z.id);
        let Some(z) = po(Stan::Trwa).or_else(|| po(Stan::Pauza)).or_else(|| po(Stan::Czeka)).or(ost) else { return Value::Null };
        let ile = l.iter().filter(|z| matches!(z.stan, Stan::Czeka | Stan::Trwa | Stan::Pauza)).count();
        json!({"id": z.id, "rodzaj": z.rodzaj, "t": z.t, "stan": z.stan, "p": z.p, "v": z.v, "zost": z.zost, "info": z.info, "lz": z.lz, "ile": ile})
    }

    /// Wysyła stan do okna, najwyżej cztery razy na sekundę. Śpiące okno dostanie całą listę po przebudzeniu.
    fn glos(&self, od_razu: bool) {
        if let Some(a) = self.app.get() {
            crate::mini::kolejka(a, od_razu);
        }
        if !okno::czuwa() {
            return;
        }
        {
            let mut o = self.ost.lock().unwrap();
            if !od_razu && o.elapsed() < Duration::from_millis(250) {
                return;
            }
            *o = Instant::now();
        }
        if let Some(a) = self.app.get() {
            let _ = a.emit("zadania", self.lista());
        }
    }

    pub fn dodaj(self: &Arc<Self>, przepis: Przepis, t: String, f: String, mb: f64) -> u64 {
        self.wstaw(przepis, t, f, mb, false)
    }

    pub fn dodaj_auto(self: &Arc<Self>, przepis: Przepis, t: String, f: String, mb: f64) -> u64 {
        self.wstaw(przepis, t, f, mb, true)
    }

    /// Usuwa z kolejki te z podanych zadań, które jeszcze nie ruszyły.
    pub fn porzuc_czekajace(self: &Arc<Self>, nr: &[u64]) {
        let l: Vec<u64> = self.lista.lock().unwrap().iter().filter(|z| z.stan == Stan::Czeka && nr.contains(&z.id)).map(|z| z.id).collect();
        l.into_iter().for_each(|id| self.usun(id));
    }

    /// Czy właśnie coś się pobiera do tego folderu. Playlista może mieć w folderze zapisu jeszcze własne podfoldery.
    pub fn pobiera_do(&self, f: &std::path::Path) -> bool {
        self.lista.lock().unwrap().iter().any(|z| z.stan == Stan::Trwa && matches!(&z.przepis, Przepis::Pobieranie(o) if f.starts_with(&o.folder)))
    }

    fn wstaw(self: &Arc<Self>, przepis: Przepis, t: String, f: String, mb: f64, auto: bool) -> u64 {
        let id = self.nr.fetch_add(1, Ordering::Relaxed);
        let rodzaj = match &przepis {
            Przepis::Pobieranie(_) => "dl",
            Przepis::Konwersja(_) => "con",
            Przepis::Eksport(_) => "edi",
            Przepis::Skladniki { .. } => "skl",
        };
        {
            let mut l = self.lista.lock().unwrap();
            if rodzaj == "skl" {
                if let Some(trwa) = Self::miejsce_na_skladniki(&mut l) {
                    return trwa;
                }
            }
            let z = Zadanie { id, rodzaj, t, f, mb, stan: Stan::Czeka, p: 0.0, v: 0.0, zost: None, info: String::new(), plik: None, lz: None, pliki: vec![], auto, przepis, uchwyt: None, przebieg: 0 };
            // To, o co ktoś prosi sam, nie czeka za plikami z automatyzacji.
            let gdzie = l.iter().rposition(|x| !matches!(x.stan, Stan::Gotowe | Stan::Blad) && (auto || !x.auto || x.stan == Stan::Trwa)).map_or(0, |i| i + 1);
            if rodzaj == "skl" {
                l.insert(0, z);
            } else {
                l.insert(gdzie, z);
            }
            // Najstarsze zakończone znikają same, żeby lista nie rosła bez końca.
            while l.len() > 60 {
                match l.iter().rposition(|x| x.stan == Stan::Gotowe) {
                    Some(i) => drop(l.remove(i)),
                    None => break,
                }
            }
        }
        self.pchnij();
        id
    }

    /// Składniki pobiera najwyżej jedno zadanie naraz i oddajemy jego numer, gdy już jest.
    /// Zakończone nie liczy się i znika, bo mogło pobrać sam FFmpeg.
    fn miejsce_na_skladniki(l: &mut Vec<Zadanie>) -> Option<u64> {
        let trwa = l.iter().find(|z| z.rodzaj == "skl" && matches!(z.stan, Stan::Czeka | Stan::Trwa | Stan::Pauza)).map(|z| z.id);
        if trwa.is_none() {
            l.retain(|z| z.rodzaj != "skl");
        }
        trwa
    }

    /// Uruchamia tyle zadań, ile wolno naraz.
    fn pchnij(self: &Arc<Self>) {
        let mut start = vec![];
        let mut skladniki_dla = None;
        {
            let mut l = self.lista.lock().unwrap();
            let trwa = |l: &[Zadanie], r: &[&str]| l.iter().filter(|z| z.stan == Stan::Trwa && r.contains(&z.rodzaj)).count();
            let sklad = l.iter().any(|z| z.rodzaj == "skl" && matches!(z.stan, Stan::Czeka | Stan::Trwa | Stan::Pauza));
            let naraz = self.naraz.load(Ordering::Relaxed) as usize;
            for i in 0..l.len() {
                if l[i].stan != Stan::Czeka {
                    continue;
                }
                let r = l[i].rodzaj;
                if r != "skl" {
                    let dl = r == "dl";
                    if !skladniki::brakuje(dl && l[i].f != "obraz").is_empty() {
                        if !sklad && skladniki_dla.is_none() {
                            skladniki_dla = Some(dl);
                        } else if dl && skladniki_dla.is_some() {
                            skladniki_dla = Some(true);
                        }
                        l[i].info = "Czeka na składniki".into();
                        continue;
                    }
                    if (dl && trwa(&l, &["dl"]) >= naraz) || (!dl && trwa(&l, &["con", "edi"]) >= 1) {
                        continue;
                    }
                }
                let z = &mut l[i];
                z.stan = Stan::Trwa;
                z.info.clear();
                z.przebieg += 1;
                start.push((Praca { id: z.id, przebieg: z.przebieg, k: self.clone() }, z.przepis.clone()));
            }
        }
        for (p, prz) in start {
            let k = self.clone();
            std::thread::spawn(move || {
                let w = match &prz {
                    Przepis::Pobieranie(o) => pobieranie::wykonaj(&p, o),
                    Przepis::Konwersja(o) => media::konwertuj(&p, o),
                    Przepis::Eksport(o) => media::eksportuj(&p, o),
                    Przepis::Skladniki { pobieranie } => pobierz_skladniki(&p, *pobieranie),
                };
                k.koniec(&p, w);
            });
        }
        if let Some(dl) = skladniki_dla {
            let mb = skladniki::brakuje(dl).iter().map(|s| s.mb).sum();
            self.dodaj(Przepis::Skladniki { pobieranie: dl }, "Składniki do pobierania i konwersji".into(), "tylko raz".into(), mb);
        }
        self.glos(true);
    }

    fn koniec(self: &Arc<Self>, p: &Praca, w: Result<Option<PathBuf>, String>) {
        let mut skonczone = None;
        p.zmien(|z| {
            z.uchwyt = None;
            z.v = 0.0;
            z.zost = None;
            if z.stan == Stan::Pauza {
                return;
            }
            z.info.clear();
            match w {
                Ok(plik) => {
                    if let Some(m) = plik.as_ref().and_then(|q| std::fs::metadata(q).ok()).filter(|m| m.is_file()) {
                        z.mb = m.len() as f64 / 1e6;
                    }
                    z.stan = Stan::Gotowe;
                    z.p = 100.0;
                    z.plik = plik;
                }
                Err(e) => {
                    crate::dziennik::zapisz(&format!("kolejka, {} {}", z.rodzaj, z.f), &e);
                    z.stan = Stan::Blad;
                    z.info = e;
                }
            }
            skonczone = Some(z.clone());
        });
        if let (Some(z), Some(a)) = (skonczone, self.app.get()) {
            // Bez składników żadne z czekających zadań nie ruszy, więc mówimy o tym wprost.
            let mut bez_skladnikow = vec![];
            if z.rodzaj == "skl" && z.stan == Stan::Blad {
                for x in self.lista.lock().unwrap().iter_mut().filter(|x| x.stan == Stan::Czeka) {
                    x.stan = Stan::Blad;
                    x.info = "Nie udało się pobrać składników".into();
                    if x.auto {
                        bez_skladnikow.push((x.id, x.info.clone()));
                    }
                }
            }
            for (id, e) in bez_skladnikow {
                automat::po_zadaniu(id, Err(e));
            }
            if z.auto {
                automat::po_zadaniu(z.id, if z.stan == Stan::Gotowe { Ok(z.plik.clone()) } else { Err(z.info.clone()) });
            }
            let mut wiesc = serde_json::json!(z);
            wiesc["kiedy"] = crate::budzik::teraz().into();
            // Szybkie okienko czeka ze swoim pobieraniem na składniki także wtedy, gdy głównego okna nie ma.
            if z.rodzaj == "skl" {
                let _ = a.emit_to(crate::okienko::NAZWA, "skladniki-koniec", &wiesc);
            }
            if okno::czuwa() {
                let _ = a.emit("zadanie-koniec", wiesc);
            } else {
                okno::do_skrzynki(wiesc);
            }
            // O automatyzacjach mówi jedno powiadomienie na całą serię plików.
            if !z.auto {
                crate::system::po_zadaniu(a, &z);
            }
        }
        self.pchnij();
        // Po ostatnim zadaniu schowany program może przejść na oszczędne rdzenie.
        okno::obudz();
    }

    pub fn pauza(self: &Arc<Self>, id: u64) {
        let mut l = self.lista.lock().unwrap();
        if let Some(z) = l.iter_mut().find(|z| z.id == id) {
            match z.stan {
                Stan::Trwa => {
                    z.stan = Stan::Pauza;
                    z.v = 0.0;
                    if let Some(u) = z.uchwyt {
                        // Konwersję można zamrozić, a pobieranie dokończy się od miejsca przerwania.
                        if matches!(z.rodzaj, "con" | "edi") {
                            u.wstrzymaj();
                        } else {
                            z.przebieg += 1;
                            z.uchwyt = None;
                            u.zabij();
                        }
                    } else {
                        z.przebieg += 1;
                    }
                }
                Stan::Czeka => z.stan = Stan::Pauza,
                _ => {}
            }
        }
        drop(l);
        self.pchnij();
    }

    pub fn wznow(self: &Arc<Self>, id: u64) {
        let mut l = self.lista.lock().unwrap();
        if let Some(z) = l.iter_mut().find(|z| z.id == id) {
            match (z.stan, z.uchwyt) {
                (Stan::Pauza, Some(u)) => {
                    z.stan = Stan::Trwa;
                    u.wznow();
                }
                (Stan::Pauza | Stan::Blad, None) => {
                    z.stan = Stan::Czeka;
                    z.info.clear();
                    if z.rodzaj != "dl" {
                        z.p = 0.0;
                    }
                }
                _ => {}
            }
        }
        drop(l);
        self.pchnij();
    }

    pub fn usun(self: &Arc<Self>, id: u64) {
        let u = {
            let mut l = self.lista.lock().unwrap();
            let i = l.iter().position(|z| z.id == id);
            i.and_then(|i| l.remove(i).uchwyt)
        };
        if let Some(u) = u {
            u.zabij();
        }
        automat::usuniete(id);
        self.pchnij();
    }

    pub fn wyczysc(self: &Arc<Self>) {
        self.lista.lock().unwrap().retain(|z| !matches!(z.stan, Stan::Gotowe | Stan::Blad));
        self.glos(true);
    }

    pub fn zakoncz_wszystko(&self) {
        for z in self.lista.lock().unwrap().drain(..) {
            if let Some(u) = z.uchwyt {
                u.zabij();
            }
        }
    }
}

fn pobierz_skladniki(p: &Praca, dl: bool) -> Result<Option<PathBuf>, String> {
    let l = skladniki::brakuje(dl);
    let razem: f64 = l.iter().map(|s| s.mb).sum();
    let (mut przed, t0) = (0.0, Instant::now());
    for s in l {
        p.info(&format!("Pobieram {}", s.nazwa));
        skladniki::instaluj(s, |n| {
            let mb = przed + (n as f64 / 1e6).min(s.mb);
            let v = mb / t0.elapsed().as_secs_f64().max(0.5);
            p.postep(mb / razem * 100.0, v, Some(((razem - mb) / v.max(0.01)) as u64));
            p.trwa()
        })?;
        przed += s.mb;
    }
    Ok(None)
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn zakonczone_skladniki_nie_blokuja_nastepnych() {
        let k = Arc::new(Kolejka { app: OnceLock::new(), lista: Mutex::new(vec![]), nr: AtomicU64::new(1), naraz: AtomicU64::new(2), ost: Mutex::new(Instant::now()) });
        let skl = |stan| Zadanie { id: 1000, rodzaj: "skl", t: String::new(), f: String::new(), mb: 93.0, stan, p: 100.0, v: 0.0, zost: None, info: String::new(), plik: None, lz: None, pliki: vec![], auto: false, przepis: Przepis::Skladniki { pobieranie: false }, uchwyt: None, przebieg: 1 };
        let dodaj = || Kolejka::miejsce_na_skladniki(&mut k.lista.lock().unwrap());
        for s in [Stan::Czeka, Stan::Trwa, Stan::Pauza] {
            *k.lista.lock().unwrap() = vec![skl(s)];
            assert_eq!(dodaj(), Some(1000));
            assert_eq!(k.lista().len(), 1);
        }
        for s in [Stan::Gotowe, Stan::Blad] {
            *k.lista.lock().unwrap() = vec![skl(s)];
            assert_eq!(dodaj(), None);
            assert!(k.lista().is_empty());
        }
    }
}
