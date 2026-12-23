//! Połączenia z internetem: krótkie zapytania i pobieranie dużych plików.
use std::fs::OpenOptions;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

const UA: &str = concat!("HeciekTools/", env!("CARGO_PKG_VERSION"));
pub const UA_PRZEGLADARKA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

fn zbuduj(polaczenie: u64, cisza: u64, w_zapasie: usize, posrednik: bool) -> ureq::Agent {
    let mut b = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(polaczenie))
        .timeout_read(Duration::from_secs(cisza))
        .timeout_write(Duration::from_secs(cisza))
        .max_idle_connections_per_host(w_zapasie)
        .user_agent(UA)
        .try_proxy_from_env(posrednik);
    if let Ok(t) = native_tls::TlsConnector::new() {
        b = b.tls_connector(Arc::new(t));
    }
    b.build()
}

pub fn agent() -> &'static ureq::Agent {
    static A: OnceLock<ureq::Agent> = OnceLock::new();
    A.get_or_init(|| zbuduj(12, 30, 1, true))
}

/// Test łącza szybko porzuca serwer, który milczy. Próby z serwerem na tym samym komputerze omijają serwer pośredniczący.
pub fn agent_testu() -> &'static ureq::Agent {
    static A: OnceLock<ureq::Agent> = OnceLock::new();
    A.get_or_init(|| zbuduj(4, 3, 0, !cfg!(test)))
}

pub fn blad_pl(e: &ureq::Error) -> String {
    crate::dziennik::zapisz("internet", &e.to_string());
    match e {
        ureq::Error::Status(404, _) => "Nie znaleziono strony pod tym adresem".into(),
        ureq::Error::Status(401 | 403, _) => "Serwis odmówił dostępu".into(),
        ureq::Error::Status(429, _) => "Serwis prosi o przerwę. Spróbuj za kilka minut".into(),
        ureq::Error::Status(k, _) => format!("Serwis zwrócił błąd {k}"),
        ureq::Error::Transport(_) => "Brak połączenia z internetem".into(),
    }
}

/// Serwisy, z których interfejs może czytać dane przez aplikację.
const DOZWOLONE: [&str; 6] = [
    "https://api.open-meteo.com/",
    "https://geocoding-api.open-meteo.com/",
    "https://air-quality-api.open-meteo.com/",
    "https://api.nbp.pl/",
    "https://cdn.syndication.twimg.com/",
    "https://www.cloudflare.com/cdn-cgi/trace",
];

pub fn tekst(url: &str) -> Result<String, String> {
    if !DOZWOLONE.iter().any(|d| url.starts_with(d)) {
        return Err("Ten adres nie jest na liście dozwolonych".into());
    }
    agent().get(url).call().map_err(|e| blad_pl(&e))?.into_string().map_err(|_| "Przerwane połączenie".into())
}

/// Pobiera plik i potrafi dokończyć przerwane pobieranie.
/// `krok(pobrane, razem)` zwraca `false`, gdy trzeba przerwać.
pub fn plik(url: &str, cel: &Path, ua: Option<&str>, mut krok: impl FnMut(u64, Option<u64>) -> bool) -> Result<(), String> {
    let czesc = cel.with_extension(match cel.extension() {
        Some(e) => format!("{}.czesc", e.to_string_lossy()),
        None => "czesc".into(),
    });
    let mut proby = 0;
    loop {
        let mut jest = std::fs::metadata(&czesc).map(|m| m.len()).unwrap_or(0);
        let mut q = agent().get(url);
        if let Some(u) = ua {
            q = q.set("User-Agent", u);
        }
        if jest > 0 {
            q = q.set("Range", &format!("bytes={jest}-"));
        }
        let wynik = (|| -> Result<bool, String> {
            let r = match q.call() {
                Ok(r) => r,
                Err(ureq::Error::Status(416, _)) => return Ok(true),
                Err(e) => return Err(blad_pl(&e)),
            };
            if r.status() != 206 {
                jest = 0;
            }
            let razem = r.header("Content-Length").and_then(|v| v.parse::<u64>().ok()).map(|v| v + jest);
            let mut f = OpenOptions::new().create(true).write(true).append(jest > 0).truncate(jest == 0).open(&czesc).map_err(|_| "Nie można zapisać pliku w tym folderze".to_string())?;
            let mut rd = r.into_reader();
            let mut buf = vec![0u8; 256 * 1024];
            loop {
                let n = rd.read(&mut buf).map_err(|_| "Przerwane połączenie".to_string())?;
                if n == 0 {
                    break;
                }
                f.write_all(&buf[..n]).map_err(|_| "Brak miejsca na dysku".to_string())?;
                jest += n as u64;
                if !krok(jest, razem) {
                    return Ok(false);
                }
            }
            if razem.is_some_and(|r| jest < r) {
                return Err("Przerwane połączenie".into());
            }
            Ok(true)
        })();
        match wynik {
            Ok(true) => break,
            Ok(false) => return Err("przerwane".into()),
            Err(e) if proby < 3 && (e.starts_with("Przerwane") || e.starts_with("Brak połączenia")) => {
                proby += 1;
                std::thread::sleep(Duration::from_secs(2 * proby));
            }
            Err(e) => return Err(e),
        }
    }
    std::fs::rename(&czesc, cel).map_err(|_| "Nie można zapisać pliku".to_string())
}
