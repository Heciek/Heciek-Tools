//! Mini widget: małe okno zawsze na wierzchu. Pokazuje jeden moduł albo kilka naraz.
//! Działa także wtedy, gdy główne okno śpi albo w ogóle go nie ma.
use crate::{dane::Dane, muzyka, okno, system, zadania, zasoby};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const NAZWA: &str = "mini";
/// Pole jednego modułu i brzeg dookoła wszystkich. Te same liczby są w `ui/mini.js`.
const POLE: (f64, f64) = (232.0, 108.0);
const BRZEG: f64 = 4.0;

pub const PROCESOR: u8 = 0;
pub const MUZYKA: u8 = 3;
pub const NOTATKA: u8 = 4;
pub const POBIERANIE: u8 = 5;
/// 0: procesor, 1: pogoda, 2: minutnik, 3: muzyka, 4: notatka, 5: pobieranie. Numery są w zapisanych danych, więc nowe dopisuj na końcu.
const ILE: u8 = 6;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(default)]
pub struct Mini {
    pub wl: bool,
    /// Widoczne moduły, zawsze w kolejności z `ko`.
    pub mo: Vec<u8>,
    /// Kolejność wszystkich modułów, także wyłączonych.
    pub ko: Vec<u8>,
    /// 0: jeden pod drugim, 1: obok siebie, 2: w dwóch kolumnach
    pub uk: u8,
    /// Krycie tła w procentach.
    pub kr: u8,
    /// Krycie całego widgetu, gdy nie ma na nim myszy.
    pub ca: u8,
    /// Wielkość w procentach.
    pub sk: u16,
    /// Numer notatki. Pusty: przypięta albo ostatnio otwarta.
    pub nt: String,
    /// Do wersji 0.18: jedyny widoczny moduł i jedna z trzech wielkości.
    #[serde(skip_serializing)]
    co: Option<u8>,
    #[serde(skip_serializing)]
    sz: Option<u8>,
}

impl Default for Mini {
    fn default() -> Self {
        Self { wl: false, mo: vec![], ko: vec![], uk: 0, kr: 92, ca: 100, sk: 0, nt: String::new(), co: None, sz: None }
    }
}

impl Mini {
    fn popraw(mut self) -> Self {
        let (co, sz) = (self.co.take(), self.sz.take());
        if self.mo.is_empty() {
            self.mo = vec![co.filter(|c| *c < ILE).unwrap_or(PROCESOR)];
        }
        if self.sk == 0 {
            self.sk = [100, 125, 155][sz.unwrap_or(0).min(2) as usize];
        }
        let mut ko: Vec<u8> = vec![];
        for x in self.ko.iter().copied().chain(0..ILE) {
            if x < ILE && !ko.contains(&x) {
                ko.push(x);
            }
        }
        self.mo = ko.iter().copied().filter(|x| self.mo.contains(x)).collect();
        if self.mo.is_empty() {
            self.mo.push(PROCESOR);
        }
        self.ko = ko;
        (self.uk, self.kr, self.ca, self.sk) = (self.uk.min(2), self.kr.min(100), self.ca.clamp(20, 100), self.sk.clamp(80, 200));
        self
    }

    pub fn ma(&self, modul: u8) -> bool {
        self.wl && self.mo.contains(&modul)
    }

    /// Rozmiar przy wielkości 100%.
    fn caly(&self) -> (f64, f64) {
        let n = self.mo.len();
        let kol = [1, n, n.min(2)][self.uk as usize];
        (POLE.0 * kol as f64 + BRZEG, POLE.1 * n.div_ceil(kol) as f64 + BRZEG)
    }

    /// Wszystkie moduły muszą się zmieścić na ekranie, więc na małym widget bywa mniejszy, niż ktoś wybrał.
    fn rozmiar(&self, ekran: Option<LogicalSize<f64>>) -> LogicalSize<f64> {
        let (w, h) = self.caly();
        let k = ekran.map_or(f64::MAX, |e| (e.width / w).min((e.height - 48.0) / h));
        let k = k.min(self.sk as f64 / 100.0);
        LogicalSize::new((w * k).round(), (h * k).round())
    }
}

pub fn stan(d: &Dane) -> Mini {
    d.daj("mini").and_then(|v| serde_json::from_value::<Mini>(v).ok()).unwrap_or_default().popraw()
}

fn okienko(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(NAZWA)
}

/// Zmienia tylko podane pola. Główne okno i sam widget dowiadują się o tym od razu.
/// `rog` mówi, który róg ma zostać na miejscu: czy prawy i czy dolny. Bez niego zostaje ten bliżej brzegu ekranu.
pub fn zmien(app: &AppHandle, zmiana: Value, rog: Option<Rog>) -> Mini {
    let d = app.state::<Dane>();
    let mut v = json!(stan(&d));
    if let (Some(v), Value::Object(z)) = (v.as_object_mut(), zmiana) {
        v.extend(z);
    }
    let m = serde_json::from_value::<Mini>(v).unwrap_or_else(|_| stan(&d)).popraw();
    d.ustaw("mini", json!(m));
    dopasuj(app, rog);
    m
}

/// Otwiera, zamyka albo dopasowuje okno do zapisanych ustawień.
pub fn zastosuj(app: &AppHandle) {
    dopasuj(app, None);
}

fn dopasuj(app: &AppHandle, rog: Option<Rog>) {
    let m = stan(&app.state::<Dane>());
    let _ = app.emit("mini", &m);
    match okienko(app) {
        Some(w) if !m.wl => {
            let _ = w.destroy();
        }
        Some(w) => zmien_rozmiar(&w, &m, rog),
        None if m.wl => utworz(app.clone(), m),
        None => {}
    }
    odswiez(app);
}

/// Czy na miejscu zostaje prawa krawędź i czy dolna.
pub type Rog = (bool, bool);
type Ekran = (i32, i32, i32, i32);

fn ekrany(w: &WebviewWindow) -> Vec<Ekran> {
    w.available_monitors().unwrap_or_default().iter().map(|m| (m.position().x, m.position().y, m.size().width as i32, m.size().height as i32)).collect()
}

/// Ekran pod środkiem okna, a gdy środek jest poza ekranami, pierwszy.
fn ekran_pod((x, y): (i32, i32), (w, h): (i32, i32), ekrany: &[Ekran]) -> Option<Ekran> {
    let (sx, sy) = (x + w / 2, y + h / 2);
    ekrany.iter().find(|e| (e.0..e.0 + e.2).contains(&sx) && (e.1..e.1 + e.3).contains(&sy)).or(ekrany.first()).copied()
}

fn blizszy_rog((x, y): (i32, i32), (w, h): (i32, i32), e: Ekran) -> Rog {
    (x + w / 2 > e.0 + e.2 / 2, y + h / 2 > e.1 + e.3 / 2)
}

/// Róg, od którego widget rośnie. Uchwyt do zmiany rozmiaru stoi naprzeciwko.
pub fn rog(app: &AppHandle) -> Rog {
    let Some(w) = okienko(app) else { return (false, false) };
    let (Ok(p), Ok(r)) = (w.outer_position(), w.outer_size()) else { return (false, false) };
    let (p, r) = ((p.x, p.y), (r.width as i32, r.height as i32));
    ekran_pod(p, r, &ekrany(&w)).map_or((false, false), |e| blizszy_rog(p, r, e))
}

fn zmien_rozmiar(w: &WebviewWindow, m: &Mini, rog: Option<Rog>) {
    let (Ok(p), Ok(r), Ok(s), Ok(k)) = (w.outer_position(), w.outer_size(), w.inner_size(), w.scale_factor()) else { return };
    let (p, r) = ((p.x, p.y), (r.width as i32, r.height as i32));
    let ek = ekrany(w);
    let Some(e) = ekran_pod(p, r, &ek) else { return };
    let c = m.rozmiar(Some(LogicalSize::new(e.2 as f64 / k, e.3 as f64 / k))).to_physical::<i32>(k);
    if (c.width - s.width as i32).abs() <= 1 && (c.height - s.height as i32).abs() <= 1 {
        return;
    }
    let n = (r.0 - s.width as i32 + c.width, r.1 - s.height as i32 + c.height);
    let g = rog.unwrap_or_else(|| blizszy_rog(p, r, e));
    let x = if g.0 { p.0 + r.0 - n.0 } else { p.0 };
    let y = if g.1 { p.1 + r.1 - n.1 } else { p.1 };
    if let Some(q) = dosun((x, y), n, &[e]) {
        przestaw(w, q, n, (c.width, c.height));
    }
}

/// Miejsce i rozmiar zmieniają się razem. Osobno okno skakałoby przy powiększaniu w lewo i w górę.
/// Czekamy, aż Windows to zrobi, bo następna zmiana liczy się od nowego miejsca.
#[cfg(windows)]
fn przestaw(w: &WebviewWindow, (x, y): (i32, i32), (sz, wy): (i32, i32), _: (i32, i32)) {
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowPos, SWP_NOACTIVATE, SWP_NOOWNERZORDER, SWP_NOZORDER};
    if let Ok(h) = w.hwnd() {
        let _ = unsafe { SetWindowPos(h, None, x, y, sz, wy, SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE) };
    }
}

#[cfg(not(windows))]
fn przestaw(w: &WebviewWindow, (x, y): (i32, i32), _: (i32, i32), (sz, wy): (i32, i32)) {
    let _ = w.set_size(tauri::PhysicalSize::new(sz, wy));
    let _ = w.set_position(PhysicalPosition::new(x, y));
}

fn utworz(app: AppHandle, m: Mini) {
    static TWORZE: AtomicBool = AtomicBool::new(false);
    if TWORZE.swap(true, Ordering::Relaxed) {
        return;
    }
    // Tworzenie okna w trakcie obsługi zdarzenia blokuje WebView2, dlatego robi to osobny wątek.
    std::thread::spawn(move || {
        let ekran = app.primary_monitor().ok().flatten().map(|e| e.size().to_logical::<f64>(e.scale_factor()));
        let r = m.rozmiar(ekran);
        let w = WebviewWindowBuilder::new(&app, NAZWA, WebviewUrl::App("mini.html".into()))
            .title(crate::jezyk::t("Heciek Tools: mini widget"))
            .inner_size(r.width, r.height)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .maximizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .visible(false)
            .additional_browser_args(system::PRZEGLADARKA)
            .build();
        TWORZE.store(false, Ordering::Relaxed);
        let Ok(w) = w else { return };
        okno::uchwyt_mini(Some(&w));
        ustaw_miejsce(&app, &w);
        // Ktoś mógł w tym czasie wyłączyć widget albo zmienić jego rozmiar.
        zastosuj(&app);
        std::thread::sleep(Duration::from_secs(4));
        gotowe(&app);
    });
}

/// Interfejs widgetu narysował się po raz pierwszy.
pub fn gotowe(app: &AppHandle) {
    if let Some(w) = okienko(app).filter(|w| !w.is_visible().unwrap_or(false)) {
        let _ = w.show();
        odswiez(app);
    }
}

/// Ostatnie miejsce, a za pierwszym razem prawy dolny róg nad paskiem zadań.
fn ustaw_miejsce(app: &AppHandle, w: &WebviewWindow) {
    let v = app.state::<Dane>().daj("miniMiejsce").unwrap_or_default();
    if let (Some(x), Some(y)) = (v[0].as_i64(), v[1].as_i64()) {
        let _ = w.set_position(PhysicalPosition::new(x as i32, y as i32));
    } else if let (Ok(Some(m)), Ok(r)) = (w.primary_monitor(), w.outer_size()) {
        let (p, d, s) = (m.position(), m.size(), m.scale_factor());
        let _ = w.set_position(PhysicalPosition::new(p.x + d.width as i32 - r.width as i32 - (20.0 * s) as i32, p.y + d.height as i32 - r.height as i32 - (68.0 * s) as i32));
    }
    na_ekran(w);
}

/// Pilnuje, żeby cały widget był widoczny, także po odłączeniu monitora.
fn na_ekran(w: &WebviewWindow) {
    let (Ok(p), Ok(r)) = (w.outer_position(), w.outer_size()) else { return };
    if let Some((x, y)) = dosun((p.x, p.y), (r.width as i32, r.height as i32), &ekrany(w)).filter(|n| *n != (p.x, p.y)) {
        let _ = w.set_position(PhysicalPosition::new(x, y));
    }
}

/// Najbliższe miejsce, w którym okno mieści się na monitorze pod swoim środkiem, a gdy go nie ma, na pierwszym.
fn dosun((x, y): (i32, i32), (w, h): (i32, i32), ekrany: &[Ekran]) -> Option<(i32, i32)> {
    let e = ekran_pod((x, y), (w, h), ekrany)?;
    Some((x.min(e.0 + e.2 - w).max(e.0), y.min(e.1 + e.3 - h).max(e.1)))
}

pub fn przesuniete(app: &AppHandle, p: &PhysicalPosition<i32>) {
    // Zanim okno się pokaże, Windows zgłasza też tymczasowe położenia.
    if okienko(app).is_some_and(|w| w.is_visible().unwrap_or(false)) {
        app.state::<Dane>().ustaw("miniMiejsce", json!([p.x, p.y]));
    }
}

/// Każdy moduł pracuje tylko wtedy, gdy jest włączony i ktoś może go zobaczyć.
pub fn odswiez(app: &AppHandle) {
    let Some(d) = app.try_state::<Dane>() else { return };
    let m = stan(&d);
    let jest = okienko(app).is_some();
    if !jest {
        okno::uchwyt_mini(None);
    }
    let widac = |modul| jest && m.ma(modul) && !okno::ekran_zgaszony();
    zasoby::ustaw(|p| p.mini = widac(PROCESOR));
    muzyka::ustaw(app, widac(MUZYKA));
    let pob = widac(POBIERANIE);
    if KOLEJKA.swap(pob, Ordering::Relaxed) != pob && pob {
        kolejka(app, true);
    }
}

/* ---------- pobieranie ---------- */

static KOLEJKA: AtomicBool = AtomicBool::new(false);

/// Postęp trafia do widgetu najwyżej raz na sekundę, a zmiana stanu od razu.
pub fn kolejka(app: &AppHandle, od_razu: bool) {
    static OST: Mutex<Option<Instant>> = Mutex::new(None);
    if !KOLEJKA.load(Ordering::Relaxed) {
        return;
    }
    {
        let mut o = OST.lock().unwrap();
        if !od_razu && o.is_some_and(|o| o.elapsed() < Duration::from_secs(1)) {
            return;
        }
        *o = Some(Instant::now());
    }
    let _ = app.emit_to(NAZWA, "mini-kolejka", zadania::kolejka().skrot());
}

/* ---------- notatka ---------- */

/// Notatki zmienione w widgecie, gdy główne okno spało. Odbierze je po przebudzeniu.
static ZMIENIONE: Mutex<Vec<Value>> = Mutex::new(Vec::new());

pub fn zmienione_notatki() -> Vec<Value> {
    std::mem::take(&mut ZMIENIONE.lock().unwrap())
}

/// Notatka do pokazania i numery wszystkich, w tej samej kolejności co w Notatniku.
fn notatka(o: &Value, nr: &str) -> Value {
    let mut l: Vec<&Value> = o["nts"].as_array().map(|l| l.iter().collect()).unwrap_or_default();
    let przypieta = |n: &Value| n["p"].as_i64().unwrap_or(0) > 0;
    l.sort_by_key(|n| !przypieta(n));
    let po = |id: &Value| l.iter().find(|n| n["id"] == *id).copied();
    let n = po(&json!(nr)).or_else(|| l.first().copied().filter(|n| przypieta(n))).or_else(|| po(&o["onc"])).or(l.first().copied());
    json!({"n": n, "l": l.iter().map(|n| n["id"].clone()).collect::<Vec<_>>()})
}

/// Wpisuje nową treść notatki. Gdy jeszcze żadnej nie ma, zakłada pierwszą, taką samą jak w Notatniku.
fn wpisz(o: &mut Value, nr: &str, tresc: &str, kiedy: u64) -> Option<Value> {
    if !o.is_object() {
        *o = json!({});
    }
    if o["nts"].as_array().is_none_or(|l| l.is_empty()) {
        o["nts"] = json!([{"id": "n1", "n": "", "b": "", "c": 0, "p": 0, "d": kiedy}]);
        o["onc"] = json!("n1");
    }
    let l = o["nts"].as_array_mut()?;
    let i = if nr.is_empty() { 0 } else { l.iter().position(|n| n["id"] == nr)? };
    l[i]["b"] = json!(tresc);
    l[i]["d"] = json!(kiedy);
    Some(l[i].clone())
}

pub fn zapisz_notatke(app: &AppHandle, nr: &str, tresc: &str) {
    let d = app.state::<Dane>();
    let mut o = d.daj("organizer").unwrap_or_default();
    let Some(n) = wpisz(&mut o, nr, tresc, crate::budzik::teraz()) else { return };
    d.ustaw("organizer", o);
    if okno::czuwa() {
        let _ = app.emit_to("main", "notatka", n);
    } else if okno::okno(app).is_some() {
        let mut z = ZMIENIONE.lock().unwrap();
        z.retain(|x| x["id"] != n["id"]);
        z.push(n);
    }
    if nr.is_empty() {
        let _ = app.emit_to(NAZWA, "mini-dane", ());
    }
}

/// Wszystko, czego widget potrzebuje na starcie i po zmianie ustawień.
pub fn dane(d: &Dane) -> Value {
    let m = stan(d);
    let not = m.ma(NOTATKA).then(|| notatka(&d.daj("organizer").unwrap_or_default(), &m.nt));
    json!({
        "mini": m, "ust": d.daj("ust"), "pogoda": d.daj("pogoda"), "minutnik": crate::budzik::minutnik(), "pomiar": zasoby::historia()["p"],
        "muzyka": muzyka::stan(), "kolejka": zadania::kolejka().skrot(), "notatka": not,
    })
}

#[cfg(test)]
mod testy {
    use super::*;

    fn z(v: Value) -> Mini {
        serde_json::from_value::<Mini>(v).unwrap().popraw()
    }

    #[test]
    fn widget_nie_ucieka_z_ekranu() {
        let e = [(0, 0, 1920, 1080), (1920, 0, 1280, 1024)];
        assert_eq!(dosun((100, 100), (236, 112), &e), Some((100, 100)));
        assert_eq!(dosun((1750, 1050), (236, 112), &e), Some((1684, 968)));
        // Monitor po lewej został odłączony.
        assert_eq!(dosun((-1500, 300), (236, 112), &e), Some((0, 300)));
        assert_eq!(dosun((0, 0), (236, 112), &[]), None);
    }

    #[test]
    fn zle_ustawienia_wracaja_do_granic() {
        let m = z(json!({"wl": true, "mo": [9, 3, 3], "ko": [3, 3, 77, 0], "kr": 200, "ca": 1, "sk": 900, "uk": 8}));
        assert_eq!((m.mo, m.ko, m.kr, m.ca, m.sk, m.uk), (vec![3], vec![3, 0, 1, 2, 4, 5], 100, 20, 200, 2));
        assert_eq!(z(json!({"mo": [9]})).mo, [PROCESOR]);
    }

    #[test]
    fn ustawienia_sprzed_019_zostaja() {
        let m = z(json!({"wl": true, "co": 2, "kr": 60, "sz": 1}));
        assert_eq!((m.wl, m.mo.clone(), m.kr, m.sk), (true, vec![2], 60, 125));
        // Po zapisaniu starych pól już nie ma, więc nie cofną nowszego wyboru.
        let v = json!(m);
        assert!(v.get("co").is_none() && v.get("sz").is_none());
        assert_eq!(z(v), m);
    }

    #[test]
    fn moduly_trzymaja_kolejnosc_i_rozmiar() {
        let m = |uk| z(json!({"wl": true, "mo": [0, 3, 5], "ko": [5, 0, 3], "uk": uk}));
        assert_eq!(m(0).mo, [5, 0, 3]);
        assert_eq!(z(json!({})).caly(), (236.0, 112.0));
        assert_eq!([m(0).caly(), m(1).caly(), m(2).caly()], [(236.0, 328.0), (700.0, 112.0), (468.0, 220.0)]);
        // Wszystko naraz w kolumnie nie wystaje poza mały ekran.
        let r = z(json!({"mo": [0, 1, 2, 3, 4, 5], "sk": 200})).rozmiar(Some(LogicalSize::new(1366.0, 768.0)));
        assert!(r.height <= 720.0 && r.width > 200.0, "{r:?}");
    }

    #[test]
    fn rosnie_od_brzegu_ekranu() {
        let e = (0, 0, 1920, 1080);
        assert_eq!(blizszy_rog((1660, 900), (236, 112), e), (true, true));
        assert_eq!(blizszy_rog((20, 20), (236, 112), e), (false, false));
    }

    #[test]
    fn notatka_z_widgetu_trafia_do_notatnika() {
        let mut o = json!({"evs": [1], "onc": "b", "nts": [{"id": "a", "b": "1", "p": 0}, {"id": "b", "b": "2", "p": 0}, {"id": "c", "b": "3", "p": 0}]});
        assert_eq!(notatka(&o, "")["n"]["id"], "b");
        assert_eq!(notatka(&o, "a")["n"]["id"], "a");
        assert_eq!(notatka(&o, "usunięta")["n"]["id"], "b");
        o["nts"][2]["p"] = json!(1);
        assert_eq!(notatka(&o, ""), json!({"n": {"id": "c", "b": "3", "p": 1}, "l": ["c", "a", "b"]}));
        assert_eq!(wpisz(&mut o, "a", "nowa", 7), Some(json!({"id": "a", "b": "nowa", "p": 0, "d": 7})));
        assert_eq!((&o["nts"][0]["b"], &o["evs"]), (&json!("nowa"), &json!([1])));
        // Notatki, której już nie ma, nie zakładamy od nowa.
        assert_eq!(wpisz(&mut o, "x", "nowa", 8), None);
        let mut pusty = Value::Null;
        assert_eq!(wpisz(&mut pusty, "", "pierwsza", 9).unwrap()["id"], "n1");
        assert_eq!(notatka(&pusty, "")["n"]["b"], "pierwsza");
        assert_eq!(notatka(&Value::Null, "")["n"], Value::Null);
    }
}
