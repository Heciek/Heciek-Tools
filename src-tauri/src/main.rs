#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod automat;
mod benchmark;
mod budzik;
mod dane;
mod dokumenty;
mod dziennik;
mod ekran;
mod http;
mod jezyk;
mod lacze;
mod listy;
mod media;
mod mini;
mod muzyka;
mod nagrywanie;
mod okienko;
mod okno;
mod ostrzezenia;
mod pdfy;
mod pobieranie;
mod porzadki;
mod prawy;
mod proces;
mod projekty;
mod schowek;
mod siec;
mod skladniki;
mod system;
#[cfg(test)]
mod testy_plikow;
mod zadania;
mod zasoby;
mod zgloszenie;

use base64::Engine;
use dane::Dane;
use zasoby::{autostart as start, menedzer};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

type Wynik<T> = Result<T, String>;

/// Dłuższa praca na osobnym wątku, żeby okno nigdy nie czekało.
async fn w_tle<T: Send + 'static>(f: impl FnOnce() -> Wynik<T> + Send + 'static) -> Wynik<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| "Coś poszło nie tak".to_string())?
}

/* ---------- dane i ustawienia ---------- */

/// Nazwy podzespołów i dyski bywają gotowe dopiero po chwili, więc czekamy na nie poza głównym wątkiem.
#[tauri::command]
async fn wczytaj(app: AppHandle) -> Wynik<Value> {
    w_tle(move || Ok(na_start(&app))).await
}

fn na_start(app: &AppHandle) -> Value {
    let d = app.state::<Dane>();
    // Nowe okno dostaje całe dane, więc zmian z widgetu nie trzeba mu powtarzać.
    mini::zmienione_notatki();
    json!({
        "dane": d.wszystko(),
        "wersja": env!("CARGO_PKG_VERSION"),
        "sprzet": zasoby::znany_sprzet(),
        "dyski": zasoby::ostatnie_dyski(),
        "historia": zasoby::historia(),
        "zadania": zadania::kolejka().lista(),
        "skonczone": okno::oproznij_skrzynke(),
        "zalegle": budzik::zalegle(),
        "minutnik": budzik::minutnik(),
        "mini": mini::stan(&d),
        "ostrzezenia": ostrzezenia::zalegle(),
        "powrot": okno::powrot(),
        "pobrane": system::folder_domyslny(app),
        "windows": cfg!(windows),
        "awaria": dziennik::byla_awaria(),
    })
}

#[tauri::command]
fn zapisz(app: AppHandle, d: State<Dane>, klucz: String, wartosc: Value) {
    if klucz == "ust" {
        zastosuj(&app, &wartosc);
        okno::obudz();
    }
    if klucz == "zrzuty" {
        ekran::ustaw_skroty(&app, &wartosc);
    }
    if klucz == "automatyzacje" {
        automat::ustaw(&wartosc);
    }
    // Treść wpisana w widgecie wraca tu z głównego okna, a wtedy nie ma o czym mówić.
    let notatki = klucz == "organizer" && mini::stan(&d).ma(mini::NOTATKA) && d.daj(&klucz).is_none_or(|o| o["nts"] != wartosc["nts"] || o["onc"] != wartosc["onc"]);
    d.ustaw(&klucz, wartosc);
    if notatki || ["ust", "pogoda"].contains(&klucz.as_str()) {
        let _ = app.emit_to(mini::NAZWA, "mini-dane", ());
    }
}

fn zastosuj(app: &AppHandle, u: &Value) {
    let b = |k: &str, dom: bool| u[k].as_bool().unwrap_or(dom);
    system::OPCJE.do_zasobnika.store(u["tr"].as_u64().unwrap_or(1) == 1, Ordering::Relaxed);
    system::OPCJE.powiadomienia.store(b("ntf", true), Ordering::Relaxed);
    system::OPCJE.ostrzegaj.store(b("osz", true), Ordering::Relaxed);
    system::OPCJE.oszczedzaj.store(b("bgs", true), Ordering::Relaxed);
    zadania::kolejka().ile_naraz(u["md"].as_u64().unwrap_or(2));
    schowek::WLACZONY.store(b("sch", true), Ordering::Relaxed);
    okienko::ustaw_skrot(app, b("skr", true).then(|| u["skn"].as_u64().unwrap_or(0) as u8), false);
    prawy::ustaw(b("pmw", true));
}

#[tauri::command]
fn przywroc_dane(app: AppHandle, d: State<Dane>, dane: Map<String, Value>) {
    for (k, v) in dane {
        d.ustaw(&k, v);
    }
    mini::zastosuj(&app);
    ekran::ustaw_skroty(&app, &d.daj("zrzuty").unwrap_or_default());
    automat::ustaw(&d.daj("automatyzacje").unwrap_or_default());
    d.zapisz_jesli_trzeba();
}

#[tauri::command]
fn usun_dane(app: AppHandle, d: State<Dane>) {
    d.wyczysc();
    mini::zastosuj(&app);
    ekran::ustaw_skroty(&app, &Value::Null);
    automat::ustaw(&Value::Null);
    schowek::wyczysc(true);
    listy::zapomnij();
    dziennik::wyczysc();
    d.zapisz_jesli_trzeba();
}

#[tauri::command]
fn gotowe(app: AppHandle) {
    okno::gotowe(&app);
}

/* ---------- sen okna ---------- */

/// Interfejs ma spokój po przejściu przez ekrany, więc przeglądarka może oddać to, co po nich zostało.
#[tauri::command]
async fn odetchnij(app: AppHandle) {
    okno::odetchnij(&app);
}

/// Sprawdza okno jeszcze raz, na przykład po pierwszym ruchu myszy, i mówi, ile wolno się ruszać.
#[tauri::command]
fn tryb(app: AppHandle) -> u8 {
    okno::odswiez(&app);
    okno::numer()
}

#[tauri::command]
fn usypiam(zwolnij: bool) {
    okno::usypiam(zwolnij);
}

#[tauri::command]
fn pobudka() -> Value {
    okno::pobudka()
}

#[tauri::command]
fn autostart(app: AppHandle, wlacz: Option<bool>) -> Wynik<bool> {
    use tauri_plugin_autostart::ManagerExt;
    let a = app.autolaunch();
    match wlacz {
        Some(true) => a.enable().map_err(|_| "Windows nie pozwolił dodać aplikacji do autostartu".to_string())?,
        Some(false) => {
            let _ = a.disable();
        }
        None => {}
    }
    Ok(a.is_enabled().unwrap_or(false))
}

#[tauri::command]
fn powiadom(app: AppHandle, tytul: String, tresc: String) {
    system::powiadom(&app, &tytul, &tresc);
}

/* ---------- szybkie okienko i historia schowka ---------- */

/// Ustawienia i kursy, których potrzebuje okienko. Niczego nie odbiera ze skrzynki głównego okna.
#[tauri::command]
fn okienko_dane(app: AppHandle, d: State<Dane>) -> Value {
    json!({"ust": d.daj("ust"), "kur": d.daj("narzedzia").map(|n| n["kur"].clone()), "pobrane": system::folder_domyslny(&app), "ocj": d.daj("nagrywanie").map(|n| n["ocj"].clone())})
}

#[tauri::command]
fn okienko_gotowe(app: AppHandle) {
    okienko::gotowe(&app);
}

#[tauri::command]
fn okienko_ukryj(app: AppHandle) {
    okienko::ukryj(&app, true);
}

#[tauri::command]
fn okienko_zwolnij(app: AppHandle) {
    okienko::zwolnij(&app);
}

/// Przekazuje coś głównemu oknu. Z `pokaz` otwiera je i chowa okienko.
#[tauri::command]
fn okienko_polec(app: AppHandle, polecenie: Value, pokaz: bool) {
    if pokaz {
        okienko::ukryj(&app, false);
    }
    okno::polec(&app, polecenie, pokaz);
}

#[tauri::command]
fn polecenia() -> Vec<Value> {
    okno::polecenia()
}

/// Mówi, który skrót działa. Przy okazji sprawdza, czy wybrany nie jest już wolny.
#[tauri::command]
fn skrot(app: AppHandle, d: State<Dane>) -> Value {
    let u = d.daj("ust").unwrap_or_default();
    okienko::ustaw_skrot(&app, u["skr"].as_bool().unwrap_or(true).then(|| u["skn"].as_u64().unwrap_or(0) as u8), true);
    okienko::stan_skrotu()
}

#[tauri::command]
async fn schowek_lista(szukaj: String) -> Wynik<Vec<Value>> {
    w_tle(move || Ok(schowek::lista(&szukaj))).await
}

#[tauri::command]
async fn schowek_wez(app: AppHandle, id: u64, wklej: bool) -> Wynik<()> {
    w_tle(move || {
        schowek::kopiuj(id)?;
        if wklej {
            okienko::wklej(&app);
        }
        Ok(())
    })
    .await
}

#[tauri::command]
fn schowek_zmien(id: u64, co: String) {
    match co.as_str() {
        "przypnij" => schowek::przypnij(id),
        "usun" => schowek::usun(id),
        _ => schowek::wyczysc(false),
    }
}

/* ---------- zgłaszanie błędów ---------- */

/// Usterka z któregoś okna. Prywatne dane znikają, zanim wpis trafi na dysk.
#[tauri::command]
async fn dziennik_wpis(skad: String, tresc: String) {
    let _ = w_tle(move || {
        dziennik::zapisz(&skad, &tresc);
        Ok(())
    })
    .await;
}

#[tauri::command]
async fn zgloszenie_zrzut(app: AppHandle) -> Wynik<tauri::ipc::Response> {
    w_tle(move || zgloszenie::zrzut(&app).map(tauri::ipc::Response::new)).await
}

/// Dokładnie ten tekst, który znajdzie się w pliku: dane o programie i osobno dziennik.
#[tauri::command]
async fn zgloszenie_dane(app: AppHandle, okno: Value) -> Wynik<Value> {
    w_tle(move || Ok(json!({"dane": zgloszenie::dane(&app, &okno), "dziennik": zgloszenie::dziennik()}))).await
}

#[tauri::command]
async fn zgloszenie_zapisz(app: AppHandle, opis: String, tekst: String, obraz: Option<String>) -> Wynik<PathBuf> {
    w_tle(move || zgloszenie::zapisz(&app, &opis, &tekst, obraz.as_deref())).await
}

/* ---------- komputer ---------- */

#[tauri::command]
async fn procesy(co: String) -> Wynik<Value> {
    w_tle(move || Ok(zasoby::procesy(&co))).await
}

/// Lista programów do Menedżera zadań, a dla rozwiniętego także jego procesy.
#[tauri::command]
async fn programy(rozwiniety: Option<String>) -> Wynik<Value> {
    w_tle(move || Ok(menedzer::lista(rozwiniety.as_deref()))).await
}

#[tauri::command]
async fn ikony_programow(klucze: Vec<String>) -> Wynik<Value> {
    w_tle(move || Ok(menedzer::ikony(&klucze))).await
}

#[tauri::command]
async fn szczegoly_programu(klucz: String) -> Wynik<Value> {
    w_tle(move || Ok(menedzer::szczegoly(&klucz))).await
}

/// Kończy program albo jeden jego proces. Start przychodzi jako tekst, bo tak wysyła go lista.
#[tauri::command]
async fn zakoncz_program(klucz: String, pid: Option<u32>, start: Option<String>) -> Wynik<()> {
    let proces = match (pid, start.map(|s| s.parse::<i64>())) {
        (None, _) => None,
        (Some(p), Some(Ok(s))) => Some((p, s)),
        _ => return Err("Nieprawidłowy proces".into()),
    };
    w_tle(move || menedzer::zakoncz(&klucz, proces)).await
}

/// Programy, które uruchamiają się razem z Windows.
#[tauri::command]
async fn programy_startu() -> Wynik<Value> {
    w_tle(|| Ok(start::lista())).await
}

#[tauri::command]
async fn zmien_start(app: AppHandle, id: String, wlacz: bool) -> Wynik<()> {
    // Pytanie o zgodę administratora ma stanąć nad naszym oknem.
    #[cfg(windows)]
    let nad = okno::okno(&app).and_then(|w| w.hwnd().ok()).map_or(0, |h| h.0 as isize);
    #[cfg(not(windows))]
    let nad = okno::okno(&app).map_or(0, |_| 0);
    w_tle(move || start::zmien(&id, wlacz, nad)).await
}

#[tauri::command]
async fn dyski() -> Wynik<Value> {
    w_tle(|| Ok(zasoby::dyski())).await
}

/// Interfejs mówi, jakich pomiarów potrzebuje ekran: 0 żadnych, 1 podstawowe, 2 wszystkie.
#[tauri::command]
fn pomiar(ekran: u8) -> Option<Value> {
    zasoby::ustaw(|p| p.ekran = ekran);
    (ekran > 0).then(zasoby::historia)
}

/* ---------- pobieranie, konwersja, montaż ---------- */

#[tauri::command]
async fn sprawdz_adres(url: String, ciastka: String, ile: Option<u32>, lista: Option<bool>) -> Wynik<Value> {
    w_tle(move || pobieranie::sprawdz(&url, &ciastka, ile.unwrap_or(300), lista.unwrap_or(false))).await
}

#[tauri::command]
fn dodaj_zadanie(przepis: zadania::Przepis, t: String, f: String, mb: f64) -> u64 {
    zadania::kolejka().dodaj(przepis, t, f, mb)
}

#[tauri::command]
fn zadanie(id: u64, co: String) {
    let k = zadania::kolejka();
    match co.as_str() {
        "pauza" => k.pauza(id),
        "wznow" => k.wznow(id),
        "usun" => k.usun(id),
        _ => k.wyczysc(),
    }
}

#[tauri::command]
async fn skladniki(aktualizuj: bool) -> Wynik<Value> {
    w_tle(move || {
        if aktualizuj {
            skladniki::aktualizuj_ytdlp()?;
        }
        Ok(skladniki::stan())
    })
    .await
}

#[tauri::command]
fn przygotuj_skladniki() -> bool {
    let brak = skladniki::brakuje(true);
    if !brak.is_empty() {
        zadania::kolejka().dodaj(zadania::Przepis::Skladniki { pobieranie: true }, "Składniki do pobierania i konwersji".into(), "tylko raz".into(), brak.iter().map(|s| s.mb).sum());
    }
    !brak.is_empty()
}

#[tauri::command]
async fn info_media(app: AppHandle, plik: PathBuf) -> Wynik<media::Info> {
    let _ = app.asset_protocol_scope().allow_file(&plik);
    w_tle(move || media::info(&plik)).await
}

#[tauri::command]
async fn fala(plik: PathBuf, nr: Option<usize>) -> Wynik<String> {
    w_tle(move || Ok(base64::engine::general_purpose::STANDARD.encode(media::fala(&plik, nr.unwrap_or(0))?))).await
}

/// Kopia fragmentu do podglądu w montażu, na przykład klip od tyłu.
#[tauri::command]
async fn zastepnik(app: AppHandle, klip: media::Klip, wideo: bool) -> Wynik<PathBuf> {
    let k = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("podglady");
    let a = app.clone();
    w_tle(move || {
        let p = media::zastepnik(&klip, wideo, &k)?;
        let _ = a.asset_protocol_scope().allow_file(&p);
        Ok(p)
    })
    .await
}

#[tauri::command]
async fn zapisz_klatke(klip: media::Klip, czas: f64, folder: PathBuf, nazwa: String) -> Wynik<PathBuf> {
    w_tle(move || media::klatka(&klip, czas, &folder, &nazwa)).await
}

#[tauri::command]
async fn klatki(app: AppHandle, plik: PathBuf, czas: f64) -> Wynik<PathBuf> {
    let k = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("podglady");
    let a = app.clone();
    w_tle(move || {
        let p = media::klatki(&plik, &k, czas)?;
        let _ = a.asset_protocol_scope().allow_file(&p);
        Ok(p)
    })
    .await
}

/// Okładka pliku jako gotowy adres obrazka. `None`, gdy pliku nie ma albo nie da się z niego nic pokazać.
#[tauri::command]
async fn okladka(app: AppHandle, plik: PathBuf) -> Wynik<Option<String>> {
    let k = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("podglady");
    w_tle(move || Ok(media::okladka(&plik, &k).map(|b| format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(b))))).await
}

#[tauri::command]
fn pamiec_podreczna(app: AppHandle, wyczysc: bool) -> f64 {
    let Ok(k) = app.path().app_cache_dir().map(|k| k.join("podglady")) else { return 0.0 };
    let mut b = 0;
    for p in std::fs::read_dir(k).into_iter().flatten().flatten() {
        // Kasujemy tylko podglądy, które aplikacja sama zapisała w swoim folderze.
        let nasz = p.file_name().to_string_lossy().starts_with("klatki-");
        if wyczysc && nasz {
            let _ = std::fs::remove_file(p.path());
        } else if nasz {
            b += p.metadata().map_or(0, |m| m.len());
        }
    }
    b as f64 / 1e6
}

/* ---------- pliki ---------- */

#[tauri::command]
fn pliki(sciezki: Vec<PathBuf>) -> Vec<Value> {
    sciezki.iter().filter_map(|p| system::opis_pliku(p)).collect()
}

#[tauri::command]
fn otworz(sciezka: PathBuf, w_folderze: bool) -> Wynik<()> {
    if !sciezka.exists() {
        return Err("Tego pliku już tu nie ma".into());
    }
    if w_folderze { tauri_plugin_opener::reveal_item_in_dir(&sciezka) } else { tauri_plugin_opener::open_path(&sciezka, None::<&str>) }.map_err(|_| "Nie udało się otworzyć".into())
}

#[tauri::command]
fn otworz_strone(url: String) -> Wynik<()> {
    if !url.starts_with("https://") {
        return Err("Nieprawidłowy adres".into());
    }
    tauri_plugin_opener::open_url(&url, None::<&str>).map_err(|_| "Nie udało się otworzyć strony".into())
}

#[tauri::command]
async fn dokument(app: AppHandle, plik: PathBuf) -> Wynik<dokumenty::Dokument> {
    let _ = app.asset_protocol_scope().allow_file(&plik);
    w_tle(move || dokumenty::czytaj(&plik)).await
}

/// Pozwala oknu wczytać wskazany plik. Zwraca `false`, gdy pliku już nie ma.
#[tauri::command]
fn plik_do_podgladu(app: AppHandle, plik: PathBuf) -> bool {
    plik.is_file() && app.asset_protocol_scope().allow_file(&plik).is_ok()
}

/// Zapisuje plik tylko w miejscu, które ktoś przed chwilą wskazał w oknie zapisu.
#[tauri::command]
async fn zapisz_jako(app: AppHandle, nazwa: String, tresc: String, binarnie: bool) -> Wynik<Option<PathBuf>> {
    use tauri_plugin_dialog::DialogExt;
    w_tle(move || {
        let e = Path::new(&nazwa).extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default();
        let mut d = app.dialog().file().set_file_name(&nazwa).add_filter(e.to_uppercase(), &[e.as_str()]);
        if let Some(w) = okno::okno(&app) {
            d = d.set_parent(&w);
        }
        let Some(p) = d.blocking_save_file().and_then(|p| p.into_path().ok()) else { return Ok(None) };
        let b = if binarnie { base64::engine::general_purpose::STANDARD.decode(tresc).map_err(|_| "Nieprawidłowe dane".to_string())? } else { tresc.into_bytes() };
        std::fs::write(&p, b).map_err(|_| "Nie można zapisać pliku w tym miejscu".to_string())?;
        Ok(Some(p))
    })
    .await
}

/// Bez `plik` pyta, gdzie zapisać projekt. Z nim zapisuje od razu, tak działa zapis automatyczny.
#[tauri::command]
async fn projekt_zapisz(app: AppHandle, plik: Option<PathBuf>, nazwa: String, tresc: Value) -> Wynik<Option<PathBuf>> {
    use tauri_plugin_dialog::DialogExt;
    w_tle(move || {
        let p = match plik {
            Some(p) => p,
            None => {
                let mut d = app.dialog().file().set_file_name(format!("{nazwa}.{}", projekty::ROZ)).add_filter(jezyk::t("Projekt Heciek Tools"), &[projekty::ROZ]);
                if let Some(w) = okno::okno(&app) {
                    d = d.set_parent(&w);
                }
                let Some(p) = d.blocking_save_file().and_then(|p| p.into_path().ok()) else { return Ok(None) };
                if p.extension().is_some_and(|e| e.eq_ignore_ascii_case(projekty::ROZ)) { p } else { PathBuf::from(format!("{}.{}", p.display(), projekty::ROZ)) }
            }
        };
        projekty::zapisz(&p, tresc)?;
        Ok(Some(p))
    })
    .await
}

#[tauri::command]
async fn projekt_otworz(plik: PathBuf) -> Wynik<Value> {
    w_tle(move || projekty::otworz(&plik)).await
}

#[tauri::command]
async fn wybierz(app: AppHandle, co: String, rozszerzenia: Vec<String>) -> Wynik<Vec<Value>> {
    use tauri_plugin_dialog::DialogExt;
    w_tle(move || {
        let mut d = app.dialog().file();
        if let Some(w) = okno::okno(&app) {
            d = d.set_parent(&w);
        }
        if co == "folder" {
            return Ok(d.blocking_pick_folder().and_then(|p| p.into_path().ok()).into_iter().map(|p| json!({"p": p})).collect());
        }
        if !rozszerzenia.is_empty() {
            let r: Vec<&str> = rozszerzenia.iter().map(|s| s.as_str()).collect();
            d = d.add_filter(jezyk::t("Obsługiwane pliki"), &r);
        }
        let l = if co == "pliki" { d.blocking_pick_files().unwrap_or_default() } else { d.blocking_pick_file().into_iter().collect() };
        Ok(l.into_iter().filter_map(|p| system::opis_pliku(&p.into_path().ok()?)).collect())
    })
    .await
}

#[tauri::command]
async fn czytaj_tekst(plik: PathBuf) -> Wynik<String> {
    w_tle(move || {
        if std::fs::metadata(&plik).map_or(0, |m| m.len()) > 60_000_000 {
            return Err("Ten plik jest za duży".into());
        }
        std::fs::read(&plik).map(|b| dokumenty::tekst(&b)).map_err(|_| "Nie udało się odczytać pliku".to_string())
    })
    .await
}

#[tauri::command]
fn schowek(tekst: Option<String>) -> Wynik<String> {
    let mut c = arboard::Clipboard::new().map_err(|_| "Schowek jest zajęty".to_string())?;
    match tekst {
        Some(t) => c.set_text(t).map(|_| String::new()),
        None => c.get_text(),
    }
    .map_err(|_| "W schowku nie ma tekstu".into())
}

#[tauri::command]
async fn czytaj_qr(plik: Option<PathBuf>, dane: Option<String>) -> Wynik<String> {
    w_tle(move || {
        let b = match (plik, dane) {
            (Some(p), _) => std::fs::read(p).map_err(|_| "Nie udało się odczytać pliku".to_string())?,
            (_, Some(d)) => base64::engine::general_purpose::STANDARD.decode(d).map_err(|_| "Nieprawidłowy obraz".to_string())?,
            _ => return Err("Brak obrazu".into()),
        };
        qr(&b)
    })
    .await
}

fn qr(b: &[u8]) -> Wynik<String> {
    let o = image::load_from_memory(b).map_err(|_| "Nie udało się odczytać tego obrazu".to_string())?;
    // Bardzo duże zdjęcia zmniejszamy, a gdy to nie pomoże, próbujemy w pełnym rozmiarze.
    for maks in [1400u32, 4000] {
        let m = if o.width().max(o.height()) > maks { o.resize(maks, maks, image::imageops::FilterType::Triangle) } else { o.clone() }.to_luma8();
        let mut p = rqrr::PreparedImage::prepare_from_greyscale(m.width() as usize, m.height() as usize, |x, y| m.get_pixel(x as u32, y as u32).0[0]);
        if let Some(t) = p.detect_grids().into_iter().find_map(|g| g.decode().ok()) {
            return Ok(t.1);
        }
    }
    Err("Nie widać kodu QR na tym obrazie".into())
}

/* ---------- internet ---------- */

#[tauri::command]
async fn pobierz_tekst(url: String) -> Wynik<String> {
    w_tle(move || http::tekst(&url)).await
}
#[tauri::command]
async fn ping(host: String) -> Wynik<Option<f64>> {
    w_tle(move || siec::ping(&host)).await
}
#[tauri::command]
async fn krok_trasy(host: String, ttl: u8) -> Wynik<Value> {
    w_tle(move || siec::krok(&host, ttl)).await
}
#[tauri::command]
async fn karta_sieciowa() -> Wynik<Value> {
    w_tle(|| Ok(siec::karta())).await
}
#[tauri::command]
async fn adres_publiczny() -> Wynik<String> {
    w_tle(siec::publiczny).await
}
#[tauri::command]
async fn skanuj_siec(app: AppHandle) -> Wynik<Value> {
    w_tle(move || siec::skanuj(app)).await
}
#[tauri::command]
async fn speedtest(app: AppHandle) -> Wynik<Value> {
    w_tle(move || lacze::test(app)).await
}
#[tauri::command]
fn przerwij_test() {
    lacze::przerwij();
}

/* ---------- benchmark ---------- */

#[tauri::command]
fn benchmark_start(app: AppHandle, czesci: Vec<String>, dysk: String) -> Wynik<()> {
    benchmark::start(app, czesci, dysk)
}
#[tauri::command]
fn benchmark_przerwij() {
    benchmark::przerwij();
}
#[tauri::command]
fn benchmark_stan(app: AppHandle) -> Value {
    benchmark::stan(&app)
}
#[tauri::command]
fn benchmark_usun(app: AppHandle, id: u64) {
    benchmark::usun(&app, id);
}

/* ---------- automatyzacje ---------- */

#[tauri::command]
fn automat_stan() -> Value {
    automat::stan()
}

/// Ile pasujących plików już leży w folderze. Z `uruchom` automatyzacja weźmie się też za nie.
#[tauri::command]
async fn automat_obecne(id: String, uruchom: bool) -> Wynik<usize> {
    w_tle(move || Ok(automat::obecne(&id, uruchom))).await
}

/* ---------- linijka ---------- */

/// Pokazuje linijkę albo, przy `obszar`, przezroczyste okno na cały ekran do mierzenia prostokątów.
#[tauri::command]
async fn linijka(app: AppHandle, krycie: f64, obszar: bool) -> Wynik<()> {
    if let Some(w) = app.get_webview_window("linijka") {
        let _ = w.close();
        return Ok(());
    }
    let namm = system::pikseli_na_mm();
    let adres = format!("linijka.html?krycie={krycie:.2}&namm={namm:.4}{}", if obszar { "&obszar=1" } else { "" });
    let mut b = tauri::WebviewWindowBuilder::new(&app, "linijka", tauri::WebviewUrl::App(adres.into()))
        .title(jezyk::t("Linijka"))
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .additional_browser_args(system::PRZEGLADARKA);
    let ekran = okno::okno(&app).and_then(|w| w.current_monitor().ok().flatten());
    if let (true, Some(e)) = (obszar, &ekran) {
        let (s, p, r) = (e.scale_factor(), e.position(), e.size());
        b = b.position(p.x as f64 / s, p.y as f64 / s).inner_size(r.width as f64 / s, r.height as f64 / s).resizable(false);
        // Okno aplikacji zasłaniałoby to, co ma być zmierzone. Wraca po zamknięciu pomiaru.
        if let Some(w) = okno::okno(&app) {
            system::WROC.store(true, Ordering::Relaxed);
            let _ = w.minimize();
        }
    } else {
        b = b.inner_size(760.0, 86.0).min_inner_size(86.0, 86.0).center();
    }
    b.build().map(|_| ()).map_err(|_| "Nie udało się otworzyć linijki".into())
}

/* ---------- alarmy ---------- */

/// Lista wszystkiego, co ma się odezwać. Program pilnuje jej także przy schowanym oknie.
#[tauri::command]
fn dzwonki(d: State<Dane>, lista: Vec<budzik::Dzwonek>) {
    budzik::ustaw(&d, lista);
}

#[tauri::command]
fn minutnik_ustaw(app: AppHandle, stan: budzik::Minutnik) {
    budzik::ustaw_minutnik(&app, stan);
}

/* ---------- mini widget ---------- */

#[tauri::command]
fn mini_dane(d: State<Dane>) -> Value {
    mini::dane(&d)
}

#[tauri::command]
async fn mini_zmien(app: AppHandle, zmiana: Value, rog: Option<mini::Rog>) -> mini::Mini {
    mini::zmien(&app, zmiana, rog)
}

#[tauri::command]
fn mini_rog(app: AppHandle) -> mini::Rog {
    mini::rog(&app)
}

#[tauri::command]
fn mini_notatka(app: AppHandle, id: String, tresc: String) {
    mini::zapisz_notatke(&app, &id, &tresc);
}

/// `co`: "graj", "nast" albo "pop".
#[tauri::command]
fn muzyka_steruj(co: String) {
    muzyka::steruj(&co);
}

#[tauri::command]
fn mini_gotowe(app: AppHandle) {
    mini::gotowe(&app);
}

/* ---------- PDF ---------- */

#[tauri::command]
async fn pdf_strony(pliki: Vec<PathBuf>) -> Wynik<Vec<Value>> {
    // Każdy plik ma własny wynik, żeby jeden uszkodzony nie zablokował reszty.
    w_tle(move || Ok(pliki.iter().map(|p| match pdfy::ile_stron(p) { Ok(n) => json!({"p": p, "n": n}), Err(e) => json!({"p": p, "blad": e}) }).collect())).await
}

#[tauri::command]
async fn pdf_polacz(pliki: Vec<PathBuf>, folder: Option<PathBuf>) -> Wynik<pdfy::Zapisane> {
    w_tle(move || pdfy::polacz(&pliki, folder.as_deref())).await
}

/// Każda grupa numerów stron to jeden nowy plik.
#[tauri::command]
async fn pdf_podziel(plik: PathBuf, grupy: Vec<Vec<u32>>, folder: Option<PathBuf>) -> Wynik<pdfy::Zapisane> {
    w_tle(move || pdfy::podziel(&plik, &grupy, folder.as_deref())).await
}

static PDF_STOP: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
async fn pdf_zmniejsz(app: AppHandle, plik: PathBuf, poziom: usize, folder: Option<PathBuf>) -> Wynik<pdfy::Zapisane> {
    PDF_STOP.store(false, Ordering::Relaxed);
    w_tle(move || {
        pdfy::zmniejsz(&plik, poziom, folder.as_deref(), |p| {
            let _ = app.emit_to("main", "pdf", p);
            !PDF_STOP.load(Ordering::Relaxed)
        })
    })
    .await
}

#[tauri::command]
fn pdf_przerwij() {
    PDF_STOP.store(true, Ordering::Relaxed);
}

/* ---------- tekst z ekranu i nagrywanie ---------- */

#[tauri::command]
async fn zaznacz_tekst(app: AppHandle, jezyk: String, zwin: bool) -> Wynik<()> {
    ekran::zaznacz(&app, ekran::Cel::Tekst { jezyk }, zwin)
}

#[tauri::command]
fn zaznacz_gotowe(app: AppHandle, nr: usize) {
    ekran::gotowe(&app, nr);
}

#[tauri::command]
async fn zaznaczono(app: AppHandle, nr: usize, x: f64, y: f64, w: f64, h: f64) -> Wynik<()> {
    w_tle(move || {
        ekran::zaznaczono(&app, nr, x, y, w, h);
        Ok(())
    })
    .await
}

#[tauri::command]
async fn zaznacz_anuluj(app: AppHandle) {
    ekran::anuluj(&app);
}

#[tauri::command]
async fn tekst_z_pliku(plik: PathBuf, jezyk: String) -> Wynik<String> {
    w_tle(move || ekran::z_pliku(&plik, &jezyk)).await
}

#[tauri::command]
async fn zrzut_ekranu(app: AppHandle, po: u64, zwin: bool) -> Wynik<()> {
    ekran::zaznacz(&app, ekran::Cel::Zrzut { po }, zwin)
}

#[tauri::command]
async fn pobierz_kolor(app: AppHandle, zwin: bool) -> Wynik<()> {
    ekran::zaznacz(&app, ekran::Cel::Kolor, zwin)
}

/// Zapis koloru i to, czy skopiowany zrzut ma też trafić do folderu.
#[tauri::command]
fn kadr_dane(d: State<Dane>) -> Value {
    json!({"kf": d.daj("kolory").map(|k| k["kf"].clone()), "za": d.daj("zrzuty").map(|z| z["zr"]["za"].clone())})
}

#[tauri::command]
async fn kadr_obraz(nr: usize) -> Wynik<tauri::ipc::Response> {
    w_tle(move || ekran::kadr(nr).map(tauri::ipc::Response::new)).await
}

#[tauri::command]
async fn kadr_wybrano(app: AppHandle, nr: usize) {
    ekran::tylko(&app, nr);
}

/// Piksele przychodzą wprost w treści, bez zamiany na tekst, a rozmiar w nagłówkach.
#[tauri::command]
async fn zrzut_gotowy(app: AppHandle, request: tauri::ipc::Request<'_>) -> Wynik<()> {
    let n = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    let (w, h, co, czas) = (n("x-w").parse().unwrap_or(0), n("x-h").parse().unwrap_or(0), n("x-co"), n("x-czas"));
    let tauri::ipc::InvokeBody::Raw(b) = request.body() else { return Err("Nie udało się zrobić zrzutu ekranu".into()) };
    let b = b.clone();
    w_tle(move || ekran::oddaj_zrzut(&app, w, h, b, co != "zapisz", co != "kopiuj", &czas)).await
}

#[tauri::command]
async fn kolory_gotowe(app: AppHandle, kolory: Vec<String>, tekst: String) -> Wynik<()> {
    w_tle(move || ekran::oddaj_kolory(&app, kolory, tekst)).await
}

#[tauri::command]
async fn zrzuty(app: AppHandle) -> Wynik<Vec<Value>> {
    let k = app.path().app_cache_dir().map_err(|e| e.to_string())?.join("podglady");
    w_tle(move || Ok(ekran::zrzuty(&ekran::folder_zrzutow(&app), &k, 6))).await
}

#[tauri::command]
async fn zrzut_kopiuj(plik: PathBuf) -> Wynik<()> {
    w_tle(move || ekran::kopiuj_plik(&plik)).await
}

/// Które skróty ekranowe działają. Zajęte próbuje włączyć jeszcze raz.
#[tauri::command]
fn skroty_ekranu(app: AppHandle, d: State<Dane>) -> Value {
    ekran::ustaw_skroty(&app, &d.daj("zrzuty").unwrap_or_default())
}

#[tauri::command]
async fn jezyki_tekstu() -> Wynik<Vec<Value>> {
    w_tle(|| Ok(ekran::jezyki())).await
}

/// Jeden monitor nagrywamy od razu. Przy kilku trzeba wskazać, który, więc pojawia się to samo przyciemnienie co dla fragmentu.
#[tauri::command]
async fn nagraj(app: AppHandle, mut opcje: nagrywanie::Opcje) -> Wynik<()> {
    if opcje.folder.as_os_str().is_empty() {
        opcje.folder = app.path().video_dir().unwrap_or_else(|_| system::folder_domyslny(&app)).join(jezyk::t("Nagrania ekranu"));
    }
    if nagrywanie::zajete() {
        return Err("Nagrywanie już trwa".into());
    }
    let m = app.available_monitors().unwrap_or_default();
    if let (false, [jeden]) = (opcje.obszar, m.as_slice()) {
        let o = ekran::obszar(jeden);
        let wroc = ekran::zwin_okno(&app);
        nagrywanie::przygotuj(&app, opcje, o, o, wroc);
        return Ok(());
    }
    ekran::zaznacz(&app, ekran::Cel::Nagranie(opcje), true)
}

#[tauri::command]
fn nagranie_gotowe(app: AppHandle) {
    nagrywanie::pokaz_panel(&app);
}

#[tauri::command]
async fn nagranie_start(app: AppHandle) -> Wynik<()> {
    w_tle(move || nagrywanie::zacznij(&app)).await
}

#[tauri::command]
async fn nagranie_stop(app: AppHandle) -> Wynik<()> {
    w_tle(move || {
        nagrywanie::zatrzymaj(&app);
        Ok(())
    })
    .await
}

#[tauri::command]
fn nagranie_stan() -> Value {
    nagrywanie::stan()
}

/* ---------- porządki na dysku ---------- */

/// `co`: "miejsce" albo "duplikaty".
#[tauri::command]
async fn porzadki(app: AppHandle, co: String, folder: PathBuf) -> Wynik<Value> {
    w_tle(move || {
        let glos = |n: u64, b: u64, k: &str| {
            let _ = app.emit_to("main", "porzadki", json!({"n": n, "b": b, "k": k}));
        };
        if co == "duplikaty" {
            porzadki::duplikaty(&folder, &glos, &|p| {
                let _ = app.emit_to("main", "porzadki", json!({"proc": p}));
            })
        } else {
            porzadki::miejsce(&folder, &glos)
        }
    })
    .await
}

#[tauri::command]
async fn porzadki_folder(nr: usize) -> Wynik<Value> {
    w_tle(move || porzadki::folder(nr)).await
}

#[tauri::command]
async fn stare_pobrania(app: AppHandle, dni: u64) -> Wynik<Value> {
    let mut l = vec![system::folder_domyslny(&app)];
    // Ktoś mógł wybrać w Ustawieniach inny folder zapisu.
    if let Some(p) = app.state::<Dane>().daj("ust").and_then(|u| u["folder"].as_str().filter(|s| !s.is_empty()).map(PathBuf::from)) {
        l.push(p);
    }
    w_tle(move || porzadki::stare(&l, dni)).await
}

#[tauri::command]
fn porzadki_przerwij() {
    porzadki::przerwij();
}

/// Przenosi do Kosza pliki zaznaczone i potwierdzone w oknie. Nic innego w tym module nie usuwa plików.
#[tauri::command]
async fn porzadki_kosz(pliki: Vec<PathBuf>, zostaw: Vec<Vec<PathBuf>>) -> Wynik<Value> {
    w_tle(move || porzadki::do_kosza(&pliki, &zostaw)).await
}

/// Foldery, od których zwykle warto zacząć, i folder domowy.
#[tauri::command]
fn moje_foldery(app: AppHandle) -> Vec<Value> {
    let p = app.path();
    [("Mój folder", p.home_dir()), ("Pobrane", p.download_dir()), ("Dokumenty", p.document_dir()), ("Obrazy", p.picture_dir()), ("Filmy", p.video_dir()), ("Pulpit", p.desktop_dir())]
        .into_iter()
        .filter_map(|(n, k)| k.ok().filter(|k| k.is_dir()).map(|k| json!({"n": n, "p": k})))
        .collect()
}

/// Alarm pokazuje schowane okno. Widocznego nie wyciąga na wierzch, tylko miga na pasku zadań.
#[tauri::command]
fn pokaz_okno(app: AppHandle) {
    let Some(w) = okno::okno(&app) else { return };
    if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
        let _ = w.request_user_attention(Some(tauri::UserAttentionType::Critical));
    } else {
        okno::pokaz(&app);
    }
}

fn main() {
    // Tak woła nas deinstalator.
    if std::env::args().any(|a| a == "--sprzataj") {
        return prawy::usun();
    }
    // A tak wołamy sami siebie, gdy zmiana wymaga zgody administratora.
    if start::z_argumentow(std::env::args()) {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, a, _| match prawy::z_argumentow(a) {
            l if l.is_empty() => okno::pokaz(app),
            l => okno::polec(app, json!({"typ": "konwertuj", "pliki": l}), true),
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, Some(vec!["--ukryte"])))
        .invoke_handler(tauri::generate_handler![
            jezyk::jezyk, jezyk::zmien_jezyk,
            wczytaj, zapisz, przywroc_dane, usun_dane, gotowe, odetchnij, tryb, usypiam, pobudka, autostart, powiadom, procesy, programy, ikony_programow, szczegoly_programu, zakoncz_program, programy_startu, zmien_start, dyski, pomiar, sprawdz_adres, dodaj_zadanie, zadanie, skladniki, przygotuj_skladniki, info_media, fala, klatki, zastepnik, zapisz_klatke, okladka,
            pamiec_podreczna, pliki, otworz, otworz_strone, dokument, plik_do_podgladu, zapisz_jako, projekt_zapisz, projekt_otworz, wybierz, czytaj_tekst, schowek, czytaj_qr, pobierz_tekst, ping, krok_trasy, karta_sieciowa, adres_publiczny, skanuj_siec,
            benchmark_start, benchmark_przerwij, benchmark_stan, benchmark_usun,
            automat_stan, automat_obecne,
            speedtest, przerwij_test, linijka, dzwonki, pokaz_okno,
            okienko_dane, okienko_gotowe, okienko_ukryj, okienko_zwolnij, okienko_polec, polecenia, skrot, schowek_lista, schowek_wez, schowek_zmien,
            minutnik_ustaw, mini_dane, mini_zmien, mini_gotowe, mini_rog, mini_notatka, muzyka_steruj, pdf_strony, pdf_polacz, pdf_podziel, pdf_zmniejsz, pdf_przerwij,
            zaznacz_tekst, zaznacz_gotowe, zaznaczono, zaznacz_anuluj, tekst_z_pliku, jezyki_tekstu, zrzut_ekranu, pobierz_kolor, kadr_dane, kadr_obraz, kadr_wybrano, zrzut_gotowy, kolory_gotowe, zrzuty, zrzut_kopiuj, skroty_ekranu, nagraj, nagranie_gotowe, nagranie_start, nagranie_stop, nagranie_stan,
            porzadki, porzadki_folder, stare_pobrania, porzadki_przerwij, porzadki_kosz, moje_foldery,
            dziennik_wpis, zgloszenie_zrzut, zgloszenie_dane, zgloszenie_zapisz
        ])
        .setup(|app| {
            let h = app.handle().clone();
            let k = app.path().app_data_dir()?;
            std::fs::create_dir_all(&k)?;
            dziennik::start(&app.path().app_local_data_dir()?);
            let d = Dane::otworz(k.join("dane.json"));
            jezyk::start(&d);
            listy::start(k.join("pobrane.txt"));
            zastosuj(&h, &d.daj("ust").unwrap_or_default());
            ekran::ustaw_skroty(&h, &d.daj("zrzuty").unwrap_or_default());
            schowek::start(h.clone(), &app.path().app_local_data_dir()?.join("schowek"));
            zasoby::wczytaj_dzis(&d.daj("siecDzis").unwrap_or_default());
            budzik::wczytaj(&d);
            // Zadania skończone, gdy okna nie było, a potem ktoś zamknął program.
            if let Some(Value::Array(l)) = d.daj("skrzynka") {
                l.into_iter().for_each(okno::do_skrzynki);
                d.ustaw("skrzynka", Value::Null);
            }
            benchmark::po_starcie(&d);
            app.manage(d);
            crate::skladniki::ustaw_katalog(app.path().app_local_data_dir()?.join("narzedzia"));
            zadania::kolejka().podlacz(h.clone());
            automat::start(h.clone(), k.join("automatyzacje.json"));
            zasoby::start(h.clone());
            zasoby::podzespoly(h.clone(), app.path().app_local_data_dir()?.join("podzespoly.json"));
            system::codzienne(h.clone());
            system::zasobnik(&h)?;
            let pliki = prawy::z_argumentow(std::env::args());
            if !pliki.is_empty() {
                okno::polec(&h, json!({"typ": "konwertuj", "pliki": pliki}), false);
            }
            // Po starcie razem z Windows wystarcza ikona w zasobniku. Okno powstaje przy pierwszym otwarciu.
            if !std::env::args().any(|a| a == "--ukryte") {
                okno::utworz(&h)?;
            }
            mini::zastosuj(&h);
            okno::opiekun(h);
            Ok(())
        })
        .on_window_event(|w, e| {
            let app = w.app_handle();
            if w.label() == okienko::NAZWA {
                match e {
                    WindowEvent::Focused(false) => okienko::stracone(app),
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        okienko::ukryj(app, true);
                    }
                    _ => {}
                }
                return;
            }
            if w.label() == mini::NAZWA {
                match e {
                    WindowEvent::Moved(p) => mini::przesuniete(app, p),
                    // Alt + F4 wyłącza widget tak samo jak jego krzyżyk.
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        mini::zmien(app, json!({"wl": false}), None);
                    }
                    WindowEvent::Destroyed => mini::odswiez(app),
                    _ => {}
                }
                return;
            }
            if w.label() != "main" {
                if w.label() == "linijka" && matches!(e, WindowEvent::Destroyed) && system::WROC.swap(false, Ordering::Relaxed) {
                    okno::pokaz(app);
                }
                return;
            }
            match e {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    if system::OPCJE.do_zasobnika.load(Ordering::Relaxed) { okno::ukryj(app) } else { system::zakoncz(app) }
                }
                WindowEvent::Resized(_) => {
                    okno::odswiez(app);
                    if let Some(o) = okno::okno(app).filter(|o| !o.is_minimized().unwrap_or(false)) {
                        okno::dopasuj(&o);
                    }
                }
                WindowEvent::ScaleFactorChanged { .. } => {
                    if let Some(o) = okno::okno(app) {
                        okno::dopasuj(&o);
                    }
                }
                WindowEvent::Focused(_) | WindowEvent::Destroyed => okno::odswiez(app),
                _ => {}
            }
        })
        .build(tauri::generate_context!())
        .expect("nie udało się uruchomić Heciek Tools")
        .run(|_, e| {
            // Program bez okna działa dalej w zasobniku. Kończy go dopiero wyraźne polecenie.
            if let tauri::RunEvent::ExitRequested { code: None, api, .. } = e {
                api.prevent_exit();
            }
        });
}

#[cfg(test)]
mod testy {
    #[test]
    fn data_lokalna() {
        assert!(crate::system::dzien().parse::<i64>().unwrap() > 20_000);
    }
}
