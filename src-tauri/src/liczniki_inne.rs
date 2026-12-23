//! Wersja zastępcza do testów poza systemem Windows.
use super::menedzer::{Koniec, Okno};
use super::{Odczyt, PamiecPlyty, Potrzeby, Program};
use serde_json::Value;
use std::collections::HashMap;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, Networks, ProcessRefreshKind, ProcessesToUpdate, RefreshKind, System};

pub struct Czujniki {
    s: System,
    sieci: Networks,
}

impl Czujniki {
    pub fn nowe() -> Self {
        Self { s: System::new_with_specifics(RefreshKind::nothing().with_cpu(CpuRefreshKind::everything()).with_memory(MemoryRefreshKind::everything())), sieci: Networks::new_with_refreshed_list() }
    }
    pub fn odczyt(&mut self, _dt: f64, _p: Potrzeby) -> Odczyt {
        self.s.refresh_cpu_usage();
        self.s.refresh_memory();
        self.sieci.refresh(true);
        let (pob, wys) = self.sieci.iter().filter(|(n, _)| n.as_str() != "lo").fold((0, 0), |a, (_, s)| (a.0 + s.received(), a.1 + s.transmitted()));
        Odczyt {
            cpu: self.s.global_cpu_usage() as f64,
            rdzenie: self.s.cpus().iter().map(|c| c.cpu_usage().round() as f64).collect(),
            ghz: self.s.cpus().iter().map(|c| c.frequency()).max().unwrap_or(0) as f64 / 1000.0,
            procesy: std::fs::read_dir("/proc").map_or(0, |d| d.flatten().filter(|e| e.file_name().to_string_lossy().starts_with(|c: char| c.is_ascii_digit())).count() as u32),
            ram: self.s.used_memory(),
            ram_razem: self.s.total_memory(),
            pob,
            wys,
            ..Default::default()
        }
    }
}

pub fn programy() -> Vec<Program> {
    let mut s = System::new();
    s.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cpu().with_memory().with_disk_usage().without_tasks());
    s.processes()
        .iter()
        .map(|(pid, p)| Program {
            pid: pid.as_u32(),
            rodzic: p.parent().map_or(0, |r| r.as_u32()),
            start: p.start_time() as i64,
            nazwa: p.name().to_string_lossy().into(),
            czas: p.accumulated_cpu_time() as i64 * 10_000,
            ram: p.memory(),
            dysk: p.disk_usage().total_read_bytes + p.disk_usage().total_written_bytes,
            ..Default::default()
        })
        .collect()
}

pub fn pamiec_plyty() -> PamiecPlyty {
    PamiecPlyty::default()
}
pub fn baza() -> f64 {
    0.0
}
/// Chwila startu procesu w milisekundach od 1970 roku.
pub fn poczatek(start: i64) -> i64 {
    start * 1000
}
pub fn okna() -> HashMap<u32, Okno> {
    HashMap::new()
}
pub fn karta() -> Value {
    Value::Null
}
pub fn gpu_programow() -> HashMap<u32, f64> {
    HashMap::new()
}
pub fn polaczenia() -> HashMap<u32, f64> {
    HashMap::new()
}
pub fn opis(_pid: u32) -> Option<String> {
    None
}
pub fn opis_pliku(_sciezka: &str) -> Option<String> {
    None
}
pub fn sciezka(pid: u32) -> Option<String> {
    std::fs::read_link(format!("/proc/{pid}/exe")).ok().map(|p| p.to_string_lossy().into())
}
pub fn producent(_sciezka: &str) -> Option<String> {
    None
}
pub fn ikona(_sciezka: &str) -> Option<image::RgbaImage> {
    None
}
/// (wolne, całe) dla każdego dysku na stałe.
pub fn miejsce() -> Vec<(String, u64, u64)> {
    vec![]
}
pub fn zakoncz(pid: u32, _start: i64) -> Koniec {
    if unsafe { libc::kill(pid as i32, libc::SIGKILL) } == 0 { Koniec::Tak } else { Koniec::Odmowa }
}
pub fn powloka() {}
pub fn na_baterii() -> bool {
    false
}
