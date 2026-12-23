//! Nagrywanie ekranu. Obraz przechwytuje i koduje FFmpeg, a dźwięk komputera i mikrofon odczytuje sam program
//! i podaje mu przez połączenie wewnątrz komputera, bo FFmpeg nie umie nagrać tego, co słychać w głośnikach.
use crate::ekran::Obszar;
use crate::pobieranie::wolna;
use crate::{media, okno, proces, skladniki, system};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{ChildStdin, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};

#[derive(Deserialize, Clone, Debug)]
pub struct Opcje {
    /// `true`: ktoś zaznaczy fragment, `false`: cały ekran.
    pub obszar: bool,
    pub dzwiek: bool,
    pub mikrofon: bool,
    pub kursor: bool,
    pub kl: u32,
    pub gpu: bool,
    pub folder: PathBuf,
    pub nazwa: String,
    /// Po zakończeniu otwórz nagranie w Edycji.
    pub edycja: bool,
}

#[derive(Clone)]
struct Plan {
    op: Opcje,
    obszar: Obszar,
    monitor: Obszar,
    wroc: bool,
}

struct Trwa {
    stdin: ChildStdin,
    uchwyt: proces::Uchwyt,
    /// Odzywa się, gdy FFmpeg skończy: czy się udało i co napisał o błędzie.
    koniec: Receiver<(bool, String)>,
    tmp: PathBuf,
    od: Instant,
    plan: Plan,
}

static PLAN: Mutex<Option<Plan>> = Mutex::new(None);
static TRWA: Mutex<Option<Trwa>> = Mutex::new(None);
/// Trwa zapisywanie, więc nie można jeszcze zacząć następnego nagrania.
static ZAPIS: AtomicBool = AtomicBool::new(false);
/// Numer nagrania. Wątki poprzedniego poznają po nim, że już się skończyło.
static NUMER: AtomicU64 = AtomicU64::new(0);

const PANEL: &str = "nagranie";

pub fn trwa() -> bool {
    ZAPIS.load(Ordering::Relaxed) || TRWA.lock().unwrap().is_some()
}

/// Zajęte jest też odliczanie przed startem.
pub fn zajete() -> bool {
    trwa() || PLAN.lock().unwrap().is_some()
}

pub fn stan() -> Value {
    let od = TRWA.lock().unwrap().as_ref().map(|t| t.od.elapsed().as_millis() as u64);
    json!({"trwa": od.is_some(), "od": od.map(|m| crate::budzik::teraz() - m), "zapis": ZAPIS.load(Ordering::Relaxed)})
}

fn oglos(app: &AppHandle) {
    let _ = app.emit("nagrywanie", stan());
}

/* ---------- przebieg ---------- */

/// Pokazuje mały panel z odliczaniem. Sam panel nie trafia na nagranie.
pub fn przygotuj(app: &AppHandle, op: Opcje, obszar: Obszar, monitor: Obszar, wroc: bool) {
    *PLAN.lock().unwrap() = Some(Plan { op, obszar, monitor, wroc });
    let a = app.clone();
    std::thread::spawn(move || {
        if let Some(w) = a.get_webview_window(PANEL) {
            let _ = w.destroy();
            std::thread::sleep(Duration::from_millis(120));
        }
        let w = WebviewWindowBuilder::new(&a, PANEL, WebviewUrl::App("nagranie.html".into()))
            .title(crate::jezyk::t("Nagrywanie ekranu"))
            .inner_size(268.0, 76.0)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .content_protected(true)
            .visible(false)
            .additional_browser_args(system::PRZEGLADARKA)
            .build();
        match w {
            Ok(w) => {
                let _ = w.set_position(PhysicalPosition::new(monitor.x + monitor.w as i32 / 2, monitor.y + 24));
                let s = w.outer_size().map_or(268, |r| r.width as i32);
                let _ = w.set_position(PhysicalPosition::new(monitor.x + (monitor.w as i32 - s) / 2, monitor.y + 24));
            }
            Err(_) => {
                PLAN.lock().unwrap().take();
                zglos(&a, wroc, Err("Nie udało się otworzyć panelu nagrywania".into()), false);
            }
        }
    });
}

pub fn anuluj(app: &AppHandle) {
    let p = PLAN.lock().unwrap().take();
    zamknij_panel(app);
    if p.is_some_and(|p| p.wroc) {
        okno::pokaz(app);
    }
}

/// Panel narysował się i może zacząć odliczać.
pub fn pokaz_panel(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(PANEL) {
        let _ = w.show();
    }
}

fn zamknij_panel(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(PANEL) {
        let _ = w.destroy();
    }
}

/// Wołane przez panel po odliczeniu. Wraca, gdy pierwsze klatki są już nagrane.
pub fn zacznij(app: &AppHandle) -> Result<(), String> {
    let Some(plan) = PLAN.lock().unwrap().clone() else { return Err("Nagrywanie zostało anulowane".into()) };
    let w = nagraj(app, &plan);
    PLAN.lock().unwrap().take();
    match w {
        Ok(t) => {
            *TRWA.lock().unwrap() = Some(t);
            oglos(app);
            pilnuj(app.clone(), NUMER.load(Ordering::Relaxed));
            Ok(())
        }
        Err(e) => {
            zamknij_panel(app);
            zglos(app, plan.wroc, Err(e.clone()), false);
            Err(e)
        }
    }
}

fn nagraj(app: &AppHandle, plan: &Plan) -> Result<Trwa, String> {
    std::fs::create_dir_all(&plan.op.folder).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    let _ = app;
    let tmp = wolna(plan.op.folder.join(format!("{} w trakcie.mkv", plan.op.nazwa)));
    let mut blad = String::new();
    for z in zrodla() {
        match proba(plan, *z, &tmp) {
            Ok(t) => return Ok(t),
            Err(e) => blad = e,
        }
        let _ = std::fs::remove_file(&tmp);
    }
    let m = blad.to_lowercase();
    Err(if m.contains("no space left") { "Brak miejsca na dysku".into() } else if m.contains("permission denied") { "Nie można zapisać pliku w tym folderze".into() } else { "Windows nie pozwolił nagrać ekranu".into() })
}

/// Kończy nagranie i zapisuje je jako MP4. Zwraca gotowy plik.
fn zamknij(mut t: Trwa) -> Result<PathBuf, String> {
    let _ = t.stdin.write_all(b"q\n").and_then(|_| t.stdin.flush());
    if let Err(RecvTimeoutError::Timeout) = t.koniec.recv_timeout(Duration::from_secs(12)) {
        t.uchwyt.zabij();
        let _ = t.koniec.recv_timeout(Duration::from_secs(3));
    }
    NUMER.fetch_add(1, Ordering::Relaxed);
    na_mp4(&t.tmp, &t.plan.op)
}

/// Nagrywamy do MKV, bo taki plik da się odczytać także po nagłym wyłączeniu komputera. MP4 powstaje bez ponownego kodowania.
fn na_mp4(tmp: &Path, op: &Opcje) -> Result<PathBuf, String> {
    let cel = wolna(op.folder.join(format!("{}.mp4", op.nazwa)));
    let ok = proces::polecenie(skladniki::ffmpeg())
        .args(["-hide_banner", "-nostdin", "-y", "-loglevel", "error", "-i"])
        .arg(tmp)
        .args(["-map", "0", "-c", "copy", "-movflags", "+faststart"])
        .arg(&cel)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success());
    if ok && std::fs::metadata(&cel).is_ok_and(|m| m.len() > 0) {
        let _ = std::fs::remove_file(tmp);
        return Ok(cel);
    }
    let _ = std::fs::remove_file(&cel);
    // Bez zamiany na MP4 nagranie i tak jest całe, tylko w innym formacie.
    if std::fs::metadata(tmp).is_ok_and(|m| m.len() > 1000) { Ok(tmp.to_path_buf()) } else { Err("Nagranie jest puste".into()) }
}

pub fn zatrzymaj(app: &AppHandle) {
    let Some(t) = TRWA.lock().unwrap().take() else { return anuluj(app) };
    ZAPIS.store(true, Ordering::Relaxed);
    oglos(app);
    let (wroc, edycja) = (t.plan.wroc, t.plan.op.edycja);
    let w = zamknij(t);
    ZAPIS.store(false, Ordering::Relaxed);
    zamknij_panel(app);
    zglos(app, wroc, w, edycja);
    oglos(app);
    okno::obudz();
}

/// Program się zamyka, więc nagranie musi zostać zapisane od razu.
pub fn na_koniec() {
    if let Some(t) = TRWA.lock().unwrap().take() {
        let _ = zamknij(t);
    }
}

/// Po nagraniu okno wraca, jeśli było na ekranie albo ma otworzyć montaż.
fn zglos(app: &AppHandle, wroc: bool, w: Result<PathBuf, String>, edycja: bool) {
    let v = match &w {
        Ok(p) => json!({"typ": "nagranie", "plik": system::opis_pliku(p), "blad": "", "edycja": edycja}),
        Err(e) => json!({"typ": "nagranie", "plik": null, "blad": e, "edycja": false}),
    };
    let pokaz = wroc || edycja;
    if !pokaz {
        match &w {
            Ok(p) => system::powiadom(app, "Zapisano nagranie", &p.file_name().unwrap_or_default().to_string_lossy()),
            Err(e) => system::powiadom(app, "Nagranie się nie udało", e),
        }
    }
    okno::polec(app, v, pokaz);
}

/// Gdy FFmpeg skończy sam, na przykład po odłączeniu monitora, zapisujemy to, co zdążył nagrać.
fn pilnuj(app: AppHandle, numer: u64) {
    std::thread::spawn(move || {
        let _ekran = sys::nie_gas_ekranu();
        loop {
            std::thread::sleep(Duration::from_millis(700));
            if NUMER.load(Ordering::Relaxed) != numer {
                return;
            }
            let sam = TRWA.lock().unwrap().as_ref().is_some_and(|t| t.koniec.try_recv().is_ok());
            if sam {
                return zatrzymaj(&app);
            }
        }
    });
}

/* ---------- FFmpeg ---------- */

#[derive(Clone, Copy, Debug, PartialEq)]
enum Zrodlo {
    /// Windows.Graphics.Capture: przechwytuje karta graficzna, więc prawie nie obciąża procesora.
    #[cfg_attr(not(windows), allow(dead_code))]
    Karta,
    /// Starszy sposób, działa zawsze.
    #[cfg_attr(not(windows), allow(dead_code))]
    Gdi,
    #[cfg_attr(windows, allow(dead_code))]
    X11,
}

fn zrodla() -> &'static [Zrodlo] {
    if cfg!(windows) { &[Zrodlo::Karta, Zrodlo::Gdi] } else { &[Zrodlo::X11] }
}

/// Format próbek, które oddaje karta dźwiękowa.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Format {
    kod: &'static str,
    hz: u32,
    kanaly: u32,
    /// Bajtów na jedną próbkę wszystkich kanałów.
    ramka: usize,
}

/// `start`: chwila zerowa nagrania w mikrosekundach od 1970 roku. Od niej liczą się i obraz, i dźwięk, więc są równo.
fn argumenty(op: &Opcje, o: Obszar, m: Obszar, uchwyt: u64, z: Zrodlo, start: u64, dzwieki: &[(Format, u16)], koder: Option<&str>, tmp: &Path) -> Vec<String> {
    // Kodery wideo przyjmują tylko parzyste wymiary.
    let (w, h) = ((o.w / 2 * 2).max(16), (o.h / 2 * 2).max(16));
    let kl = op.kl.clamp(10, 60);
    let kursor = op.kursor as u8;
    let mut a: Vec<String> = ["-hide_banner", "-y", "-loglevel", "error", "-nostats", "-stats_period", "0.25", "-progress", "pipe:1"].map(String::from).to_vec();
    let mut dodaj = |l: &[&str]| a.extend(l.iter().map(|x| x.to_string()));
    let (mut nr, mut fc) = (0, String::new());
    match z {
        Zrodlo::Karta => {
            let (l, g) = ((o.x - m.x).max(0) as u32, (o.y - m.y).max(0) as u32);
            let (p, d) = (m.w.saturating_sub(l + w), m.h.saturating_sub(g + h));
            fc += &format!("gfxcapture=hmonitor={uchwyt}:max_framerate={kl}:capture_cursor={kursor}:crop_left={l}:crop_top={g}:crop_right={p}:crop_bottom={d}:width={w}:height={h}");
        }
        Zrodlo::Gdi => {
            dodaj(&["-f", "gdigrab", "-framerate", &kl.to_string(), "-draw_mouse", &kursor.to_string(), "-offset_x", &o.x.to_string(), "-offset_y", &o.y.to_string(), "-video_size", &format!("{w}x{h}"), "-i", "desktop"]);
            nr = 1;
            fc += "[0:v]null";
        }
        Zrodlo::X11 => {
            dodaj(&["-f", "x11grab", "-framerate", &kl.to_string(), "-draw_mouse", &kursor.to_string(), "-video_size", &format!("{w}x{h}"), "-i", &format!("+{},{}", o.x, o.y)]);
            nr = 1;
            fc += "[0:v]null";
        }
    }
    // Każda klatka dostaje czas z zegara. Na statycznym obrazie klatki się powtarzają, żeby film szedł równo.
    fc += &format!(",setpts=(RTCTIME-{start})/(TB*1000000),fps={kl}:start_time=0");
    if z == Zrodlo::Karta {
        fc += ",hwdownload,format=bgra";
    }
    fc += ",scale=out_color_matrix=bt709:out_range=tv,format=yuv420p[v]";
    for (i, (f, port)) in dzwieki.iter().enumerate() {
        dodaj(&["-probesize", "32", "-analyzeduration", "0", "-f", f.kod, "-ar", &f.hz.to_string(), "-ac", &f.kanaly.to_string(), "-i", &format!("tcp://127.0.0.1:{port}")]);
        fc += &format!(";[{}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}]", nr + i);
    }
    if dzwieki.len() > 1 {
        fc += ";[a0][a1]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95[a]";
    }
    dodaj(&["-filter_complex", &fc, "-map", "[v]"]);
    if !dzwieki.is_empty() {
        dodaj(&["-map", if dzwieki.len() > 1 { "[a]" } else { "[a0]" }, "-c:a", "aac", "-b:a", "192k"]);
    }
    match koder {
        Some("h264_nvenc") => dodaj(&["-c:v", "h264_nvenc", "-preset", "p4", "-rc", "vbr", "-b:v", "0", "-cq", "23"]),
        Some("h264_qsv") => dodaj(&["-c:v", "h264_qsv", "-preset", "veryfast", "-global_quality", "23"]),
        Some("h264_amf") => dodaj(&["-c:v", "h264_amf", "-quality", "balanced", "-rc", "cqp", "-qp_i", "21", "-qp_p", "23"]),
        _ => dodaj(&["-c:v", "libx264", "-preset", "veryfast", "-crf", "21"]),
    }
    // Klatka kluczowa co dwie sekundy, żeby przewijanie i cięcie w Edycji działało szybko.
    dodaj(&["-g", &(kl * 2).to_string(), "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-flush_packets", "1", "-f", "matroska"]);
    a.push(tmp.to_string_lossy().into_owned());
    a
}

fn mikro() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_micros() as u64)
}

/// Uruchamia FFmpeg i czeka, aż nagra pierwsze klatki.
fn proba(plan: &Plan, z: Zrodlo, tmp: &Path) -> Result<Trwa, String> {
    let numer = NUMER.fetch_add(1, Ordering::Relaxed) + 1;
    let koder = if plan.op.gpu { media::koder_gpu() } else { None };
    let start = mikro();
    let mut dzwieki = vec![];
    for (chce, mikrofon) in [(plan.op.dzwiek, false), (plan.op.mikrofon, true)] {
        if chce {
            // Bez głośników albo mikrofonu nagrywamy dalej, tylko bez tej ścieżki.
            if let Ok(d) = podlacz_dzwiek(mikrofon, start, numer) {
                dzwieki.push(d);
            }
        }
    }
    let mut c = proces::polecenie(skladniki::ffmpeg());
    // Nagrywanie musi nadążyć, więc ma zwykły priorytet, a nie obniżony jak konwersja.
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(&mut c, 0x0800_0000);
    c.args(argumenty(&plan.op, plan.obszar, plan.monitor, sys::monitor(plan.monitor), z, start, &dzwieki, koder, tmp));
    c.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut pr = proces::uruchom(&mut c).map_err(|_| "Nie udało się uruchomić FFmpeg".to_string())?;
    let (stdin, wy, bl) = (pr.dziecko.stdin.take().unwrap(), pr.dziecko.stdout.take().unwrap(), pr.dziecko.stderr.take().unwrap());
    let uchwyt = pr.uchwyt();
    let (ruszyl, czekaj) = channel();
    let (wyslij, koniec) = channel();
    let bledy = std::thread::spawn(move || {
        let mut s = String::new();
        let mut r = BufReader::new(bl);
        let _ = r.by_ref().take(100_000).read_to_string(&mut s);
        // Dalsze komunikaty czytamy do końca, bo pełne łącze zatrzymałoby nagrywanie.
        let _ = std::io::copy(&mut r, &mut std::io::sink());
        s
    });
    std::thread::spawn(move || {
        // Cały `pr` musi żyć w tym wątku. Zamknięcie jego grupy procesów od razu zakończyłoby FFmpeg.
        let mut pr = pr;
        for l in BufReader::new(wy).lines().map_while(Result::ok) {
            if l.strip_prefix("frame=").and_then(|x| x.trim().parse::<u64>().ok()).is_some_and(|n| n > 0) {
                let _ = ruszyl.send(());
            }
        }
        let ok = pr.dziecko.wait().map(|s| s.success()).unwrap_or(false);
        drop(ruszyl);
        let _ = wyslij.send((ok, bledy.join().unwrap_or_default()));
    });
    match czekaj.recv_timeout(Duration::from_secs(8)) {
        Ok(()) => Ok(Trwa { stdin, uchwyt, koniec, tmp: tmp.to_path_buf(), od: Instant::now(), plan: plan.clone() }),
        Err(_) => {
            NUMER.fetch_add(1, Ordering::Relaxed);
            uchwyt.zabij();
            Err(koniec.recv_timeout(Duration::from_secs(3)).map(|k| k.1).unwrap_or_default())
        }
    }
}

/* ---------- dźwięk ---------- */

/// Uruchamia wątek czytający kartę dźwiękową. Zwraca format próbek i port, pod którym FFmpeg je odbierze.
fn podlacz_dzwiek(mikrofon: bool, start: u64, numer: u64) -> Result<(Format, u16), String> {
    let l = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| e.to_string())?;
    let port = l.local_addr().map_err(|e| e.to_string())?.port();
    let (tx, rx) = channel();
    std::thread::spawn(move || {
        let trwa = move || NUMER.load(Ordering::Relaxed) == numer;
        sys::dzwiek(mikrofon, |f| {
            let _ = tx.send(Ok(f));
            let mut p = Strumien::nowy(f, start, polacz(&l, &trwa)?);
            Some(move |probki: &[u8]| trwa() && p.podaj(probki, mikro()))
        })
        .unwrap_or_else(|e| {
            let _ = tx.send(Err(e));
        });
    });
    rx.recv_timeout(Duration::from_secs(4)).map_err(|_| "Karta dźwiękowa nie odpowiada".to_string())?.map(|f| (f, port))
}

fn polacz(l: &TcpListener, trwa: &impl Fn() -> bool) -> Option<TcpStream> {
    l.set_nonblocking(true).ok()?;
    let t = Instant::now();
    while trwa() && t.elapsed() < Duration::from_secs(10) {
        if let Ok((s, _)) = l.accept() {
            s.set_nonblocking(false).ok()?;
            let _ = s.set_write_timeout(Some(Duration::from_secs(10)));
            let _ = s.set_nodelay(true);
            return Some(s);
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    None
}

/// Pilnuje, żeby dźwięk szedł równo z zegarem. Gdy nic nie gra, Windows nie podaje próbek, więc wstawiamy ciszę.
struct Strumien<W: Write> {
    f: Format,
    start: u64,
    wyslane: u64,
    wy: W,
}

impl<W: Write> Strumien<W> {
    fn nowy(f: Format, start: u64, wy: W) -> Self {
        Self { f, start, wyslane: 0, wy }
    }

    /// `probki`: to, co właśnie przyszło, także nic. Zwraca `false`, gdy nie ma już komu wysyłać.
    fn podaj(&mut self, probki: &[u8], teraz: u64) -> bool {
        let hz = self.f.hz as u64;
        let powinno = (teraz.saturating_sub(self.start) as u128 * hz as u128 / 1_000_000) as u64;
        let n = (probki.len() / self.f.ramka) as u64;
        let luka = powinno.saturating_sub(self.wyslane + n);
        // Spóźnienie do 1/8 sekundy jest normalne, bo dźwięk przychodzi paczkami.
        if luka > hz / 8 {
            // Bez próbek zostawiamy trochę miejsca na paczkę, która może być w drodze.
            let cisza = if n == 0 { luka - hz / 20 } else { luka };
            if !self.cisza(cisza) {
                return false;
            }
        }
        // Zegar karty dźwiękowej bywa trochę szybszy. Nadmiar pomijamy, żeby dźwięk nie wyprzedził obrazu.
        if n == 0 || self.wyslane > powinno + hz / 5 {
            return true;
        }
        self.wyslane += n;
        self.wy.write_all(&probki[..n as usize * self.f.ramka]).is_ok()
    }

    fn cisza(&mut self, mut ile: u64) -> bool {
        self.wyslane += ile;
        let zera = [0u8; 16 * 1024];
        let naraz = (zera.len() / self.f.ramka) as u64;
        while ile > 0 {
            let k = ile.min(naraz);
            if self.wy.write_all(&zera[..k as usize * self.f.ramka]).is_err() {
                return false;
            }
            ile -= k;
        }
        true
    }
}

#[cfg(windows)]
mod sys {
    use super::Format;
    use crate::ekran::Obszar;
    use std::time::Duration;
    use windows::Win32::Foundation::POINT;
    use windows::Win32::Graphics::Gdi::{MonitorFromPoint, MONITOR_DEFAULTTONEAREST};
    use windows::Win32::Media::Audio::*;
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::System::Power::{SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED};

    pub fn monitor(m: Obszar) -> u64 {
        unsafe { MonitorFromPoint(POINT { x: m.x + m.w as i32 / 2, y: m.y + m.h as i32 / 2 }, MONITOR_DEFAULTTONEAREST).0 as u64 }
    }

    pub struct Ekran;
    impl Drop for Ekran {
        fn drop(&mut self) {
            unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
        }
    }
    /// W czasie nagrywania komputer nie usypia i nie gasi ekranu.
    pub fn nie_gas_ekranu() -> Ekran {
        unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED) };
        Ekran
    }

    unsafe fn format(f: *const WAVEFORMATEX) -> Option<Format> {
        const PCM: u32 = 1;
        const FLOAT: u32 = 3;
        let w = std::ptr::read_unaligned(f);
        let (bity, kanaly, hz) = (w.wBitsPerSample, w.nChannels as u32, w.nSamplesPerSec);
        // W formacie rozszerzonym właściwy rodzaj próbek stoi na początku identyfikatora.
        let rodzaj = if w.wFormatTag == 0xFFFE { std::ptr::read_unaligned(f as *const WAVEFORMATEXTENSIBLE).SubFormat.data1 } else { w.wFormatTag as u32 };
        let kod = match (rodzaj, bity) {
            (FLOAT, 32) => "f32le",
            (PCM, 16) => "s16le",
            (PCM, 24) => "s24le",
            (PCM, 32) => "s32le",
            _ => return None,
        };
        Some(Format { kod, hz, kanaly, ramka: w.nBlockAlign as usize })
    }

    /// Czyta dźwięk, dopóki odbiorca zwraca `true`. `start` dostaje format i oddaje odbiorcę.
    pub fn dzwiek<F: FnMut(&[u8]) -> bool>(mikrofon: bool, start: impl FnOnce(Format) -> Option<F>) -> Result<(), String> {
        let zle = |_: windows::core::Error| if mikrofon { "Nie znaleziono mikrofonu".to_string() } else { "Nie znaleziono głośników".to_string() };
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
            let w: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).map_err(zle)?;
            let u = w.GetDefaultAudioEndpoint(if mikrofon { eCapture } else { eRender }, eConsole).map_err(zle)?;
            let k: IAudioClient = u.Activate(CLSCTX_ALL, None).map_err(zle)?;
            let p = k.GetMixFormat().map_err(zle)?;
            let f = format(p);
            let ok = k.Initialize(AUDCLNT_SHAREMODE_SHARED, if mikrofon { 0 } else { AUDCLNT_STREAMFLAGS_LOOPBACK }, 10_000_000, 0, p, None);
            CoTaskMemFree(Some(p as *const _));
            ok.map_err(zle)?;
            let f = f.ok_or("Nieznany format dźwięku")?;
            let c: IAudioCaptureClient = k.GetService().map_err(zle)?;
            let Some(mut odbierz) = start(f) else { return Ok(()) };
            k.Start().map_err(zle)?;
            let mut cisza = vec![];
            loop {
                std::thread::sleep(Duration::from_millis(15));
                let mut bylo = false;
                while c.GetNextPacketSize().unwrap_or(0) > 0 {
                    let (mut d, mut n, mut fl) = (std::ptr::null_mut(), 0u32, 0u32);
                    if c.GetBuffer(&mut d, &mut n, &mut fl, None, None).is_err() {
                        break;
                    }
                    let ile = n as usize * f.ramka;
                    let dalej = if fl & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || d.is_null() {
                        cisza.resize(ile, 0u8);
                        odbierz(&cisza)
                    } else {
                        odbierz(std::slice::from_raw_parts(d, ile))
                    };
                    let _ = c.ReleaseBuffer(n);
                    bylo = true;
                    if !dalej {
                        let _ = k.Stop();
                        return Ok(());
                    }
                }
                // Odłączone głośniki przestają podawać próbki. Wtedy do końca nagrania idzie cisza.
                if !bylo && !odbierz(&[]) {
                    let _ = k.Stop();
                    return Ok(());
                }
            }
        }
    }
}

/// Wersja zastępcza do testów poza systemem Windows: zamiast karty dźwiękowej krótki ton na początku każdej sekundy.
#[cfg(not(windows))]
mod sys {
    use super::{mikro, Format};
    use crate::ekran::Obszar;
    use std::time::Duration;

    pub fn monitor(_: Obszar) -> u64 {
        0
    }
    pub fn nie_gas_ekranu() {}
    pub fn dzwiek<F: FnMut(&[u8]) -> bool>(_: bool, start: impl FnOnce(Format) -> Option<F>) -> Result<(), String> {
        let f = Format { kod: "f32le", hz: 48000, kanaly: 2, ramka: 8 };
        let Some(mut odbierz) = start(f) else { return Ok(()) };
        let mut nr = mikro() * 48 / 1000;
        loop {
            std::thread::sleep(Duration::from_millis(10));
            let cel = mikro() * 48 / 1000;
            let ton: Vec<u8> = (nr..cel).filter(|i| i % 48000 < 4800).flat_map(|i| { let v = ((i % 48) as f32 / 48.0 * std::f32::consts::TAU).sin() * 0.5; [v.to_le_bytes(), v.to_le_bytes()].concat() }).collect();
            nr = cel;
            if !odbierz(&ton) {
                return Ok(());
            }
        }
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    fn op(k: &Path) -> Opcje {
        Opcje { obszar: true, dzwiek: true, mikrofon: false, kursor: true, kl: 30, gpu: false, folder: k.into(), nazwa: "Nagranie próbne".into(), edycja: false }
    }

    #[test]
    fn fragment_na_drugim_monitorze() {
        let m = Obszar { x: -1920, y: 0, w: 1920, h: 1080 };
        let o = Obszar { x: -1820, y: 50, w: 301, h: 200 };
        let f = Format { kod: "f32le", hz: 44100, kanaly: 6, ramka: 24 };
        let a = argumenty(&op(Path::new("x")), o, m, 65537, Zrodlo::Karta, 5, &[(f, 5000), (f, 5001)], None, Path::new("a.mkv"));
        let g = &a[a.iter().position(|x| x == "-filter_complex").unwrap() + 1];
        assert!(g.starts_with("gfxcapture=hmonitor=65537:max_framerate=30:capture_cursor=1:crop_left=100:crop_top=50:crop_right=1520:crop_bottom=830:width=300:height=200,setpts="), "{g}");
        assert!(g.contains("[0:a]") && g.contains("[1:a]") && g.contains("amix"));
        let a = argumenty(&op(Path::new("x")), o, m, 0, Zrodlo::Gdi, 5, &[(f, 5000)], None, Path::new("a.mkv"));
        assert!(a.windows(2).any(|x| x == ["-offset_x", "-1820"]));
        assert!(a.iter().any(|x| x.contains("[1:a]")));
    }

    #[test]
    fn cisza_wypelnia_luki_a_nadmiar_znika() {
        let f = Format { kod: "s16le", hz: 1000, kanaly: 1, ramka: 2 };
        let mut s = Strumien::nowy(f, 0, vec![]);
        // Po sekundzie bez dźwięku jest prawie sekunda ciszy.
        assert!(s.podaj(&[], 1_000_000));
        assert_eq!(s.wyslane, 950);
        // Paczka w drodze nie dodaje ciszy.
        s.podaj(&[1; 100], 1_010_000);
        assert_eq!(s.wyslane, 1000);
        // Dźwięk po przerwie trafia dokładnie we właściwe miejsce.
        s.podaj(&[1; 200], 3_000_000);
        assert_eq!((s.wyslane, s.wy.len()), (3000, 6000));
        // Za szybka karta dźwiękowa nie ucieka obrazowi dalej niż o 1/5 sekundy.
        for _ in 0..50 {
            s.podaj(&[1; 40], 3_000_000);
        }
        assert!(s.wyslane <= 3220);
    }

    /// Nagrywa prawdziwy ekran przez pięć sekund. Potrzebuje FFmpeg i ekranu: PLIKI=/katalog cargo test pliki_ -- --ignored
    #[test]
    #[ignore]
    fn pliki_nagranie_ekranu() {
        let k = PathBuf::from(std::env::var("PLIKI").expect("ustaw PLIKI"));
        skladniki::ustaw_katalog(k.join("skladniki"));
        let m = Obszar { x: 0, y: 0, w: 1280, h: 800 };
        let plan = Plan { op: op(&k), obszar: Obszar { x: 10, y: 10, w: 641, h: 480 }, monitor: m, wroc: false };
        let tmp = k.join("nagranie w trakcie.mkv");
        let t = zrodla().iter().find_map(|z| proba(&plan, *z, &tmp).map_err(|e| eprintln!("{z:?}: {e}")).ok()).expect("nagrywanie");
        std::thread::sleep(Duration::from_secs(5));
        let p = zamknij(t).unwrap();
        let i = media::info(&p).unwrap();
        eprintln!("{p:?} {i:?}");
        assert_eq!((i.szer, i.wys), (640, 480));
        assert!((4.5..8.0).contains(&i.czas), "{}", i.czas);
        assert!(!tmp.exists());
    }
}
