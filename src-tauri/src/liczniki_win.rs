//! Pomiary w systemie Windows. Pytamy jądro systemu wprost, bo gotowe liczniki wydajności potrafią
//! zająć więcej procesora niż to, co mierzą, a nieudany odczyt pokazywały jako obciążenie 100%.
//! Każdy czujnik po nieudanym odczycie zostawia poprzednią wartość.
use super::menedzer::{Koniec, Okno};
use super::{obciazenie, Karta, Odczyt, PamiecPlyty, Potrzeby, Program};
use nvml_wrapper::{enum_wrappers::device::{Clock, TemperatureSensor}, Nvml};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::ffi::c_void;
use std::mem::{size_of, size_of_val};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use windows::core::{w, BOOL, PCWSTR, PWSTR};
use windows::Wdk::Graphics::Direct3D::*;
use windows::Wdk::System::SystemInformation::{NtQuerySystemInformation, SystemProcessInformation, SystemProcessorPerformanceInformation};
use windows::Wdk::System::Threading::{NtQueryInformationProcess, ProcessBreakOnTermination};
use windows::Win32::Foundation::{CloseHandle, FILETIME, HWND, LPARAM, LUID, NO_ERROR, STATUS_INFO_LENGTH_MISMATCH, STATUS_INVALID_INFO_CLASS, STATUS_NOT_IMPLEMENTED};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Graphics::Gdi::{DeleteObject, GetDC, GetDIBits, ReleaseDC, BITMAPINFO, BITMAPINFOHEADER, DIB_RGB_COLORS, HBITMAP};
use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE};
use windows::Win32::NetworkManagement::IpHelper::*;
use windows::Win32::NetworkManagement::Ndis::{IfOperStatusUp, NET_LUID_LH};
use windows::Win32::Storage::FileSystem::*;
use windows::Win32::System::Ioctl::{PropertyStandardQuery, StorageDeviceTemperatureProperty, DISK_PERFORMANCE, IOCTL_DISK_PERFORMANCE, IOCTL_STORAGE_QUERY_PROPERTY, STORAGE_PROPERTY_QUERY, STORAGE_TEMPERATURE_DATA_DESCRIPTOR};
use windows::Win32::System::Performance::*;
use windows::Win32::System::Power::{CallNtPowerInformation, GetSystemPowerStatus, ProcessorInformation, PROCESSOR_POWER_INFORMATION, SYSTEM_POWER_STATUS};
use windows::Win32::System::ProcessStatus::{GetPerformanceInfo, PERFORMANCE_INFORMATION};
use windows::Win32::System::SystemInformation::{GetSystemFirmwareTable, RSMB};
use windows::Win32::System::Threading::*;
use windows::Win32::System::IO::DeviceIoControl;
use windows::Win32::UI::WindowsAndMessaging::*;

/// Co ile sekund szukamy nowych dysków, kart sieciowych i graficznych.
const SZUKAJ: Duration = Duration::from_secs(30);

pub struct Czujniki {
    procesor: Procesor,
    pamiec: Pamiec,
    dyski: Dyski,
    siec: Siec,
    grafika: Grafika,
}

impl Czujniki {
    pub fn nowe() -> Self {
        Self { procesor: Procesor::nowy(), pamiec: pamiec().unwrap_or_default(), dyski: Dyski::nowe(), siec: Siec::nowa(), grafika: Grafika::nowa() }
    }

    pub fn odczyt(&mut self, dt: f64, p: Potrzeby) -> Odczyt {
        self.procesor.odczyt(p);
        self.pamiec = pamiec().unwrap_or(self.pamiec);
        let (odczyt, zapis) = self.dyski.odczyt(dt);
        let (pob, wys) = self.siec.odczyt();
        Odczyt {
            cpu: self.procesor.razem,
            rdzenie: self.procesor.rdzenie.iter().map(|v| v.round()).collect(),
            ghz: self.procesor.ghz,
            takty: self.procesor.takty.clone(),
            temp: self.procesor.cieplo.temp,
            ram: self.pamiec.zajete,
            ram_razem: self.pamiec.razem,
            podr: self.pamiec.podreczne,
            obiecane: self.pamiec.obiecane,
            obiecane_max: self.pamiec.obiecane_max,
            procesy: self.pamiec.procesy,
            nitki: self.pamiec.nitki,
            uchwyty: self.pamiec.uchwyty,
            gpu: self.grafika.odczyt(p),
            dysk: self.dyski.zajete,
            dysk_temp: self.dyski.temperatura(p),
            odczyt,
            zapis,
            pob,
            wys,
        }
    }
}

/* ---------- procesor ---------- */

/// Czas pracy jednego wątku procesora w setkach nanosekund. Czas jądra zawiera w sobie bezczynność.
#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Czasy {
    wolne: i64,
    jadro: i64,
    programy: i64,
    _reszta: [i64; 3],
}

impl Czasy {
    fn para(&self) -> (i64, i64) {
        (self.wolne, self.jadro + self.programy)
    }
}

struct Procesor {
    ost: Vec<Czasy>,
    razem: f64,
    rdzenie: Vec<f64>,
    takt: Option<Pdh>,
    baza: f64,
    ghz: f64,
    /// Taktowanie podstawowe każdego wątku w MHz. Rdzenie oszczędne mają inne niż wydajne.
    bazy: Vec<f64>,
    takty: Vec<f64>,
    takt_watkow: Option<Pdh>,
    cieplo: Cieplo,
}

impl Procesor {
    fn nowy() -> Self {
        let ost = Self::czasy().unwrap_or_default();
        let bazy: Vec<f64> = Self::megaherce().iter().map(|m| m.0).collect();
        let baza = bazy.first().copied().unwrap_or(0.0);
        Self { rdzenie: vec![0.0; ost.len()], ost, razem: 0.0, takt: Pdh::nowe(&[w!("\\Processor Information(_Total)\\% Processor Performance")]), baza, ghz: baza / 1000.0, bazy, takty: vec![], takt_watkow: None, cieplo: Cieplo::default() }
    }

    fn czasy() -> Option<Vec<Czasy>> {
        let mut b = vec![Czasy::default(); 64];
        let mut n = 0u32;
        let r = unsafe { NtQuerySystemInformation(SystemProcessorPerformanceInformation, b.as_mut_ptr() as *mut c_void, size_of_val(&b[..]) as u32, &mut n) };
        b.truncate(n as usize / size_of::<Czasy>());
        (r.is_ok() && !b.is_empty()).then_some(b)
    }

    /// Taktowanie podstawowe i bieżące każdego wątku.
    fn megaherce() -> Vec<(f64, f64)> {
        let mut b = vec![PROCESSOR_POWER_INFORMATION::default(); 256];
        let r = unsafe { CallNtPowerInformation(ProcessorInformation, None, 0, Some(b.as_mut_ptr() as *mut c_void), size_of_val(&b[..]) as u32) };
        if r.is_ok() { b.iter().take_while(|m| m.MaxMhz > 0).map(|m| (m.MaxMhz as f64, m.CurrentMhz as f64)).collect() } else { vec![] }
    }

    /// Taktowanie wątków w GHz. Licznik podaje procent taktowania podstawowego, więc w trybie turbo ma ponad 100.
    fn takty_watkow(&mut self) {
        if self.takt_watkow.is_none() {
            self.takt_watkow = Pdh::nowe(&[w!("\\Processor Information(*)\\% Processor Performance")]);
            return;
        }
        let Some(q) = self.takt_watkow.as_ref().filter(|q| q.odswiez()) else { return };
        let mut l: Vec<((u32, u32), f64)> = q.wiele(0).into_iter().filter_map(|(n, v)| Some((numer_watku(&n)?, v))).collect();
        l.sort_by_key(|x| x.0);
        // Gdy system podał nie wszystkie wątki, słupki pokazywałyby cudze wartości.
        if l.len() == self.rdzenie.len() && l.len() == self.bazy.len() {
            self.takty = l.iter().zip(&self.bazy).map(|(x, b)| (x.1 * b / 1000.0).round() / 100.0).collect();
        }
    }

    fn odczyt(&mut self, p: Potrzeby) {
        if let Some(t) = Self::czasy() {
            if t.len() == self.ost.len() {
                let suma = |l: &[Czasy]| l.iter().map(Czasy::para).fold((0, 0), |a, b| (a.0 + b.0, a.1 + b.1));
                self.razem = obciazenie(suma(&self.ost), suma(&t)).unwrap_or(self.razem);
                for (i, r) in self.rdzenie.iter_mut().enumerate() {
                    *r = obciazenie(self.ost[i].para(), t[i].para()).unwrap_or(*r);
                }
            } else {
                self.rdzenie = vec![self.razem; t.len()];
            }
            self.ost = t;
        }
        // Taktowanie widać tylko na Pulpicie i w Zasobach.
        if p.na_zywo() {
            let v = self.takt.as_ref().filter(|q| q.odswiez()).and_then(|q| q.jeden(0));
            match v.filter(|v| *v > 0.0 && self.baza > 0.0) {
                Some(v) => self.ghz = v / 100.0 * self.baza / 1000.0,
                None if self.takt.is_none() => self.ghz = Self::megaherce().first().map_or(0.0, |m| m.1) / 1000.0,
                None => {}
            }
            self.cieplo.odczyt();
        }
        if p.na_zywo() && p.ekran == 2 {
            self.takty_watkow();
        } else {
            self.takt_watkow = None;
            self.takty.clear();
        }
    }
}

/// Taktowanie podstawowe w GHz.
pub fn baza() -> f64 {
    Procesor::megaherce().first().map_or(0.0, |m| m.0 / 1000.0)
}

/// "0,11" to grupa i numer wątku. Sumy mają w nazwie "_Total".
fn numer_watku(n: &str) -> Option<(u32, u32)> {
    let (g, w) = n.split_once(',')?;
    Some((g.parse().ok()?, w.parse().ok()?))
}

/// Czujnik temperatury na płycie głównej. Samego procesora Windows bez dodatkowego sterownika nie mierzy.
#[derive(Default)]
struct Cieplo {
    q: Option<Pdh>,
    brak: bool,
    n: u32,
    pierwsza: Option<f64>,
    temp: Option<f64>,
}

impl Cieplo {
    fn odczyt(&mut self) {
        self.n += 1;
        if self.brak || self.n % 5 != 1 {
            return;
        }
        if self.q.is_none() {
            self.q = Pdh::nowe(&[w!("\\Thermal Zone Information(*)\\High Precision Temperature")]);
            self.brak = self.q.is_none();
        }
        let Some(q) = self.q.as_ref().filter(|q| q.odswiez()) else { return };
        let v = q.wiele(0).into_iter().map(|x| x.1 / 10.0 - 273.15).filter(|t| (5.0..=115.0).contains(t)).fold(None, |a: Option<f64>, t| Some(a.map_or(t, |a| a.max(t))));
        let Some(v) = v else {
            self.temp = None;
            return;
        };
        // Wiele płyt ma w tym miejscu atrapę, która zawsze podaje tyle samo. Wierzymy dopiero czujnikowi, który się zmienił.
        let p = *self.pierwsza.get_or_insert(v);
        if self.temp.is_some() || (v - p).abs() > 0.05 {
            self.temp = Some(v);
        }
    }
}

/* ---------- pamięć ---------- */

#[derive(Default, Clone, Copy)]
struct Pamiec {
    zajete: u64,
    razem: u64,
    podreczne: u64,
    obiecane: u64,
    obiecane_max: u64,
    procesy: u32,
    nitki: u32,
    uchwyty: u32,
}

/// Pamięć w bajtach, a przy okazji liczba procesów, bo system podaje je w tej samej odpowiedzi.
fn pamiec() -> Option<Pamiec> {
    let mut p = PERFORMANCE_INFORMATION { cb: size_of::<PERFORMANCE_INFORMATION>() as u32, ..Default::default() };
    unsafe { GetPerformanceInfo(&mut p, p.cb) }.ok()?;
    let b = |stron: usize| stron as u64 * p.PageSize as u64;
    Some(Pamiec {
        zajete: b(p.PhysicalTotal.saturating_sub(p.PhysicalAvailable)),
        razem: b(p.PhysicalTotal),
        podreczne: b(p.SystemCache),
        obiecane: b(p.CommitTotal),
        obiecane_max: b(p.CommitLimit),
        procesy: p.ProcessCount,
        nitki: p.ThreadCount,
        uchwyty: p.HandleCount,
    })
}

/* ---------- dyski ---------- */

struct Dyski {
    lista: HashMap<u32, DISK_PERFORMANCE>,
    szukano: Instant,
    zajete: f64,
    zapas: Option<Pdh>,
    temp: Option<f64>,
    temp_kiedy: Option<Instant>,
}

impl Dyski {
    fn nowe() -> Self {
        let mut d = Self { lista: HashMap::new(), szukano: Instant::now(), zajete: 0.0, zapas: None, temp: None, temp_kiedy: None };
        d.szukaj();
        if d.lista.is_empty() {
            d.zapas = Pdh::nowe(&[w!("\\PhysicalDisk(_Total)\\% Idle Time"), w!("\\PhysicalDisk(_Total)\\Disk Read Bytes/sec"), w!("\\PhysicalDisk(_Total)\\Disk Write Bytes/sec")]);
        }
        d
    }

    /// Pytanie do dysku. Uchwyt zamykamy od razu, żeby nie blokować bezpiecznego usuwania pendrive'ów.
    fn zapytaj<P, T: Default>(n: u32, kod: u32, pytanie: Option<&P>) -> Option<T> {
        let s: Vec<u16> = format!("\\\\.\\PhysicalDrive{n}\0").encode_utf16().collect();
        unsafe {
            let h = CreateFileW(PCWSTR(s.as_ptr()), FILE_READ_ATTRIBUTES.0, FILE_SHARE_READ | FILE_SHARE_WRITE, None, OPEN_EXISTING, FILE_FLAGS_AND_ATTRIBUTES(0), None).ok()?;
            let (mut d, mut b) = (T::default(), 0u32);
            let r = DeviceIoControl(h, kod, pytanie.map(|p| p as *const P as *const c_void), pytanie.map_or(0, |_| size_of::<P>() as u32), Some(&mut d as *mut T as *mut c_void), size_of::<T>() as u32, Some(&mut b), None);
            let _ = CloseHandle(h);
            r.is_ok().then_some(d)
        }
    }

    fn stan(n: u32) -> Option<DISK_PERFORMANCE> {
        Self::zapytaj::<(), _>(n, IOCTL_DISK_PERFORMANCE, None)
    }

    /// Najcieplejszy dysk. Temperatura zmienia się powoli, więc wystarczy raz na 10 sekund.
    fn temperatura(&mut self, p: Potrzeby) -> Option<f64> {
        if p.na_zywo() && p.ekran == 2 && self.temp_kiedy.is_none_or(|t| t.elapsed() > Duration::from_secs(10)) {
            self.temp_kiedy = Some(Instant::now());
            let q = STORAGE_PROPERTY_QUERY { PropertyId: StorageDeviceTemperatureProperty, QueryType: PropertyStandardQuery, ..Default::default() };
            let t = self.lista.keys().filter_map(|n| Self::zapytaj::<_, STORAGE_TEMPERATURE_DATA_DESCRIPTOR>(*n, IOCTL_STORAGE_QUERY_PROPERTY, Some(&q)));
            self.temp = t.filter(|d| d.InfoCount > 0).map(|d| d.TemperatureInfo[0].Temperature).filter(|t| (1..=120).contains(t)).max().map(|t| t as f64);
        }
        self.temp
    }

    fn szukaj(&mut self) {
        self.szukano = Instant::now();
        for n in 0..24 {
            if let (false, Some(d)) = (self.lista.contains_key(&n), Self::stan(n)) {
                self.lista.insert(n, d);
            }
        }
    }

    /// Zwraca bajty odczytane i zapisane. Aktywność to najbardziej zajęty dysk, tak jak w Menedżerze zadań.
    fn odczyt(&mut self, dt: f64) -> (u64, u64) {
        if let Some(q) = &self.zapas {
            q.odswiez();
            self.zajete = q.jeden(0).map_or(self.zajete, |v| (100.0 - v).clamp(0.0, 100.0));
            let b = |i| (q.jeden(i).unwrap_or(0.0).max(0.0) * dt) as u64;
            return (b(1), b(2));
        }
        let (mut od, mut za, mut zajete) = (0, 0, None::<f64>);
        self.lista.retain(|n, o| {
            let Some(d) = Self::stan(*n) else { return false };
            od += (d.BytesRead - o.BytesRead).max(0) as u64;
            za += (d.BytesWritten - o.BytesWritten).max(0) as u64;
            if let Some(v) = obciazenie((o.IdleTime, o.QueryTime), (d.IdleTime, d.QueryTime)) {
                zajete = Some(zajete.map_or(v, |z| z.max(v)));
            }
            *o = d;
            true
        });
        self.zajete = zajete.unwrap_or(self.zajete);
        if self.szukano.elapsed() > SZUKAJ {
            self.szukaj();
        }
        (od, za)
    }
}

/* ---------- sieć ---------- */

struct Siec {
    karty: HashMap<u64, (u64, u64)>,
    szukano: Instant,
}

impl Siec {
    fn nowa() -> Self {
        let mut s = Self { karty: HashMap::new(), szukano: Instant::now() };
        s.szukaj();
        s
    }

    /// Wybiera prawdziwe, włączone karty. Wirtualne powtarzają ich ruch, więc liczyłyby się podwójnie.
    fn szukaj(&mut self) {
        self.szukano = Instant::now();
        let mut t: *mut MIB_IF_TABLE2 = std::ptr::null_mut();
        unsafe {
            if GetIfTable2(&mut t) != NO_ERROR || t.is_null() {
                return;
            }
            let l = std::slice::from_raw_parts((*t).Table.as_ptr(), (*t).NumEntries as usize);
            // Bit 0: prawdziwe urządzenie, bit 1: filtr nałożony na inną kartę.
            let dziala = |r: &&MIB_IF_ROW2| r.OperStatus == IfOperStatusUp && r.InterfaceAndOperStatusFlags._bitfield & 2 == 0 && r.Type != 24;
            let prawdziwa = |r: &&MIB_IF_ROW2| r.InterfaceAndOperStatusFlags._bitfield & 1 == 1;
            let sa = l.iter().filter(dziala).any(|r| prawdziwa(&r));
            let nowe = l.iter().filter(dziala).filter(|r| if sa { prawdziwa(r) } else { !wirtualna(r) }).map(|r| {
                let id = r.InterfaceLuid.Value;
                (id, self.karty.get(&id).copied().unwrap_or((r.InOctets, r.OutOctets)))
            });
            let nowe = nowe.collect();
            self.karty = nowe;
            FreeMibTable(t as *const c_void);
        }
    }

    /// Bajty pobrane i wysłane od poprzedniego odczytu.
    fn odczyt(&mut self) -> (u64, u64) {
        let (mut pob, mut wys, mut znikla) = (0, 0, self.karty.is_empty());
        for (id, ost) in self.karty.iter_mut() {
            let mut r = MIB_IF_ROW2 { InterfaceLuid: NET_LUID_LH { Value: *id }, ..Default::default() };
            if unsafe { GetIfEntry2(&mut r) } != NO_ERROR {
                znikla = true;
                continue;
            }
            pob += r.InOctets.saturating_sub(ost.0);
            wys += r.OutOctets.saturating_sub(ost.1);
            *ost = (r.InOctets, r.OutOctets);
        }
        if self.szukano.elapsed() > if znikla { Duration::from_secs(4) } else { SZUKAJ } {
            self.szukaj();
        }
        (pob, wys)
    }
}

fn wirtualna(r: &MIB_IF_ROW2) -> bool {
    let n = (String::from_utf16_lossy(&r.Alias) + &String::from_utf16_lossy(&r.Description)).to_lowercase();
    ["loopback", "vethernet", "virtual", "vmware", "virtualbox", "npcap", "wfp", "qos packet", "pseudo", "teredo", "isatap", "bluetooth", "docker"].iter().any(|x| n.contains(x))
}

/* ---------- karta graficzna ---------- */

struct Grafika {
    luid: Option<LUID>,
    /// Czas pracy każdej części karty, w setkach nanosekund.
    czesci: Vec<i64>,
    segmenty: u32,
    kiedy: Instant,
    szukano: Instant,
    ost: Karta,
    n: u64,
    nvidia: Option<Nvml>,
    zapas: Option<Pdh>,
}

fn pytaj(typ: D3DKMT_QUERYSTATISTICS_TYPE, luid: LUID, nr: u32) -> Option<D3DKMT_QUERYSTATISTICS_RESULT> {
    let mut q = D3DKMT_QUERYSTATISTICS { Type: typ, AdapterLuid: luid, ..Default::default() };
    q.Anonymous.QueryNode = D3DKMT_QUERYSTATISTICS_QUERY_NODE { NodeId: nr };
    unsafe { D3DKMTQueryStatistics(&mut q as *mut _ as *const _) }.is_ok().then_some(q.QueryResult)
}

fn czas_czesci(luid: LUID, nr: u32) -> Option<i64> {
    pytaj(D3DKMT_QUERYSTATISTICS_NODE, luid, nr).map(|r| unsafe { r.NodeInformation.GlobalInformation.RunningTime })
}

impl Grafika {
    fn nowa() -> Self {
        let mut g = Self { luid: None, czesci: vec![], segmenty: 0, kiedy: Instant::now(), szukano: Instant::now(), ost: Karta::default(), n: 0, nvidia: None, zapas: None };
        g.szukaj();
        g
    }

    fn szukaj(&mut self) {
        self.szukano = Instant::now();
        self.czesci.clear();
        self.luid = wybrana(true).map(|k| k.luid);
        let Some(l) = self.luid else { return };
        if let Some(r) = pytaj(D3DKMT_QUERYSTATISTICS_ADAPTER, l, 0) {
            let a = unsafe { r.AdapterInformation };
            self.segmenty = a.NbSegments.min(32);
            self.czesci = (0..a.NodeCount.min(64)).map_while(|i| czas_czesci(l, i)).collect();
            self.kiedy = Instant::now();
        }
        // Bardzo stary sterownik albo maszyna wirtualna: zostają wolniejsze liczniki Windows.
        if self.czesci.is_empty() && self.zapas.is_none() {
            self.zapas = Pdh::nowe(&[SILNIKI]);
        }
    }

    fn odczyt(&mut self, p: Potrzeby) -> Option<Karta> {
        let Some(l) = self.luid else {
            if self.szukano.elapsed() > SZUKAJ * 10 {
                self.szukaj();
            }
            return None;
        };
        self.n += 1;
        if !self.czesci.is_empty() {
            let nowe: Vec<i64> = (0..self.czesci.len() as u32).map_while(|i| czas_czesci(l, i)).collect();
            let dt = self.kiedy.elapsed().as_secs_f64() * 1e7;
            if nowe.len() == self.czesci.len() {
                // Tak samo liczy Menedżer zadań: najbardziej zajęta część karty.
                self.ost.proc = nowe.iter().zip(&self.czesci).map(|(a, b)| (a - b).max(0) as f64 / dt * 100.0).fold(0.0, f64::max).min(100.0);
                self.czesci = nowe;
                self.kiedy = Instant::now();
            } else if self.szukano.elapsed() > SZUKAJ {
                // Po aktualizacji sterownika karta dostaje nowy numer.
                self.szukaj();
            }
        } else if let Some(q) = &self.zapas {
            // Te liczniki są kosztowne, więc w tle odczytujemy je najwyżej raz na minutę.
            if p.na_zywo() || self.kiedy.elapsed() > Duration::from_secs(60) {
                self.kiedy = Instant::now();
                if q.odswiez() {
                    self.ost.proc = silniki(&q.wiele(0)).0;
                }
            }
        }
        if p.na_zywo() {
            let uzyta = (0..self.segmenty).filter_map(|i| pytaj(D3DKMT_QUERYSTATISTICS_SEGMENT, l, i)).map(|r| unsafe { r.SegmentInformation }).filter(|s| s.Aperture == 0).map(|s| s.BytesResident).sum::<u64>();
            self.ost.vram = (self.segmenty > 0).then_some(uzyta as f64 / 1_073_741_824.0);
            self.czujniki(l, p);
        } else {
            self.nvidia = None;
        }
        Some(self.ost.clone())
    }

    /// Temperatura, pobór mocy i wentylatory zmieniają się powoli, więc pytamy o nie rzadziej.
    fn czujniki(&mut self, l: LUID, p: Potrzeby) {
        if self.n % if p.ekran == 2 { 2 } else { 4 } != 1 {
            return;
        }
        let d = dane_karty(l).unwrap_or_default();
        let jest = |v: u32, m: f64| (v > 0).then_some(v as f64 / m);
        self.ost.temp = jest(d.Temperature, 10.0);
        self.ost.moc = jest(d.Power, 10.0);
        self.ost.obroty = jest(d.FanRPM, 1.0);
        // Sterownik podaje herce. Uśpiona karta potrafi zwrócić zero albo liczbę bez sensu.
        let mhz = |hz: u64| Some(hz as f64 / 1e6).filter(|m| (10.0..30_000.0).contains(m));
        self.ost.rdzen = takt_karty(l).and_then(mhz);
        self.ost.pamiec = mhz(d.MemoryFrequency);
        // Waty podaje tylko sterownik NVIDIA. Na baterii go nie pytamy, bo to budzi uśpioną kartę.
        if !wybrana(false).is_some_and(|k| k.nvidia) || na_baterii() {
            (self.nvidia, self.ost.wat, self.ost.went) = (None, None, None);
            return;
        }
        if self.nvidia.is_none() {
            self.nvidia = Nvml::init().ok();
        }
        if let Some(k) = self.nvidia.as_ref().and_then(|n| n.device_by_index(0).ok()) {
            self.ost.wat = k.power_usage().ok().map(|m| m as f64 / 1000.0);
            self.ost.went = k.fan_speed(0).ok().map(|f| f as f64);
            self.ost.rdzen = k.clock_info(Clock::Graphics).ok().map(|m| m as f64).or(self.ost.rdzen);
            self.ost.pamiec = k.clock_info(Clock::Memory).ok().map(|m| m as f64).or(self.ost.pamiec);
            self.ost.temp = self.ost.temp.or_else(|| k.temperature(TemperatureSensor::Gpu).ok().map(|t| t as f64));
        }
    }
}

fn zapytaj_karte<T>(luid: LUID, typ: KMTQUERYADAPTERINFOTYPE, mut d: T) -> Option<T> {
    unsafe {
        let mut a = D3DKMT_OPENADAPTERFROMLUID { AdapterLuid: luid, ..Default::default() };
        D3DKMTOpenAdapterFromLuid(&mut a).ok().ok()?;
        let mut q = D3DKMT_QUERYADAPTERINFO { hAdapter: a.hAdapter, Type: typ, pPrivateDriverData: &mut d as *mut _ as *mut c_void, PrivateDriverDataSize: size_of::<T>() as u32 };
        let r = D3DKMTQueryAdapterInfo(&mut q);
        let _ = D3DKMTCloseAdapter(&D3DKMT_CLOSEADAPTER { hAdapter: a.hAdapter });
        r.is_ok().then_some(d)
    }
}

fn dane_karty(luid: LUID) -> Option<D3DKMT_ADAPTER_PERFDATA> {
    zapytaj_karte(luid, KMTQAITYPE_ADAPTERPERFDATA, Default::default())
}

/// Taktowanie pierwszej części karty, czyli tej od grafiki 3D, w hercach.
fn takt_karty(luid: LUID) -> Option<u64> {
    zapytaj_karte(luid, KMTQAITYPE_NODEPERFDATA, D3DKMT_NODE_PERFDATA::default()).map(|d| d.Frequency)
}

pub fn na_baterii() -> bool {
    let mut s = SYSTEM_POWER_STATUS::default();
    unsafe { GetSystemPowerStatus(&mut s) }.is_ok() && s.ACLineStatus == 0
}

#[derive(Clone)]
struct Wybrana {
    nazwa: String,
    vram: usize,
    luid: LUID,
    nvidia: bool,
}

/// Karta z największą własną pamięcią, czyli ta, na której działają gry.
fn wybrana(od_nowa: bool) -> Option<Wybrana> {
    static K: Mutex<Option<Option<Wybrana>>> = Mutex::new(None);
    let mut k = K.lock().unwrap();
    if let (false, Some(x)) = (od_nowa, k.as_ref()) {
        return x.clone();
    }
    let mut naj: Option<Wybrana> = None;
    unsafe {
        if let Ok(f) = CreateDXGIFactory1::<IDXGIFactory1>() {
            let mut i = 0;
            while let Ok(a) = f.EnumAdapters1(i) {
                i += 1;
                let Ok(d) = a.GetDesc1() else { continue };
                if d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32 == 0 && naj.as_ref().is_none_or(|x| d.DedicatedVideoMemory > x.vram) {
                    let nazwa = String::from_utf16_lossy(&d.Description).trim_end_matches('\0').trim().to_string();
                    naj = Some(Wybrana { nazwa, vram: d.DedicatedVideoMemory, luid: d.AdapterLuid, nvidia: d.VendorId == 0x10DE });
                }
            }
        }
    }
    *k = Some(naj.clone());
    naj
}

pub fn karta() -> Value {
    wybrana(false).map_or(Value::Null, |k| json!({"n": k.nazwa, "vram": k.vram as f64 / 1_073_741_824.0}))
}

/* ---------- liczniki wydajności ---------- */

/// Liczniki wydajności Windows. Używamy ich tylko tam, gdzie nie ma tańszej drogi.
struct Pdh {
    q: PDH_HQUERY,
    l: Vec<PDH_HCOUNTER>,
}

// Uchwyty należą do jednej struktury, a ta jest zawsze używana przez jeden wątek naraz.
unsafe impl Send for Pdh {}

impl Pdh {
    fn nowe(nazwy: &[PCWSTR]) -> Option<Self> {
        unsafe {
            let mut p = Self { q: PDH_HQUERY::default(), l: vec![] };
            if PdhOpenQueryW(PCWSTR::null(), 0, &mut p.q) != 0 {
                return None;
            }
            for n in nazwy {
                let mut c = PDH_HCOUNTER::default();
                if PdhAddEnglishCounterW(p.q, *n, 0, &mut c) != 0 {
                    return None;
                }
                p.l.push(c);
            }
            // Pierwszy odczyt jest tylko punktem odniesienia dla następnego.
            PdhCollectQueryData(p.q);
            Some(p)
        }
    }

    fn odswiez(&self) -> bool {
        unsafe { PdhCollectQueryData(self.q) == 0 }
    }

    fn jeden(&self, i: usize) -> Option<f64> {
        let mut v = PDH_FMT_COUNTERVALUE::default();
        unsafe { (PdhGetFormattedCounterValue(self.l[i], PDH_FMT_DOUBLE, None, &mut v) == 0 && v.CStatus <= 1).then(|| v.Anonymous.doubleValue) }
    }

    fn wiele(&self, i: usize) -> Vec<(String, f64)> {
        let (mut b, mut n) = (0u32, 0u32);
        unsafe {
            PdhGetFormattedCounterArrayW(self.l[i], PDH_FMT_DOUBLE, &mut b, &mut n, None);
            if b == 0 {
                return vec![];
            }
            // Vec<u64> daje wyrównanie potrzebne strukturom systemu.
            let mut buf = vec![0u64; b as usize / 8 + 1];
            let p = buf.as_mut_ptr() as *mut PDH_FMT_COUNTERVALUE_ITEM_W;
            if PdhGetFormattedCounterArrayW(self.l[i], PDH_FMT_DOUBLE, &mut b, &mut n, Some(p)) != 0 {
                return vec![];
            }
            std::slice::from_raw_parts(p, n as usize).iter().filter(|i| i.FmtValue.CStatus <= 1 && i.FmtValue.Anonymous.doubleValue > 0.0).map(|i| (i.szName.to_string().unwrap_or_default(), i.FmtValue.Anonymous.doubleValue)).collect()
        }
    }
}

impl Drop for Pdh {
    fn drop(&mut self) {
        unsafe { PdhCloseQuery(self.q) };
    }
}

const SILNIKI: PCWSTR = w!("\\GPU Engine(*)\\Utilization Percentage");

/// Obciążenie najbardziej zajętej części karty i udział każdego programu.
fn silniki(l: &[(String, f64)]) -> (f64, HashMap<u32, f64>) {
    let (mut czesci, mut prog): (HashMap<&str, f64>, HashMap<u32, f64>) = Default::default();
    for (n, v) in l {
        let (pid, reszta) = n.strip_prefix("pid_").and_then(|x| x.split_once('_')).map_or((0, n.as_str()), |(p, r)| (p.parse().unwrap_or(0), r));
        *czesci.entry(reszta).or_default() += v;
        *prog.entry(pid).or_default() += v;
    }
    (czesci.values().copied().fold(0.0, f64::max).min(100.0), prog)
}

/// Udział programów w pracy karty. Potrzebny tylko wtedy, gdy ktoś ogląda ich listę.
pub fn gpu_programow() -> HashMap<u32, f64> {
    static Q: Mutex<Option<(Instant, Pdh)>> = Mutex::new(None);
    let mut q = Q.lock().unwrap();
    if q.as_ref().is_none_or(|x| x.0.elapsed() > Duration::from_secs(10)) {
        *q = Pdh::nowe(&[SILNIKI]).map(|p| (Instant::now(), p));
        std::thread::sleep(Duration::from_millis(500));
    }
    let Some((t, p)) = q.as_mut() else { return HashMap::new() };
    *t = Instant::now();
    p.odswiez();
    silniki(&p.wiele(0)).1
}

/* ---------- programy ---------- */

/// Lista programów z jednego pytania do systemu, bez otwierania każdego z nich z osobna.
pub fn programy() -> Vec<Program> {
    let mut n = 768 * 1024u32;
    for _ in 0..6 {
        let mut b = vec![0u64; n as usize / 8];
        let r = unsafe { NtQuerySystemInformation(SystemProcessInformation, b.as_mut_ptr() as *mut c_void, (b.len() * 8) as u32, &mut n) };
        if r == STATUS_INFO_LENGTH_MISMATCH {
            // Między pytaniami mogły powstać nowe procesy, więc prosimy o zapas.
            n = n.max(b.len() as u32 * 8) + 128 * 1024;
            continue;
        }
        return if r.is_ok() { rozbierz(&b) } else { vec![] };
    }
    vec![]
}

/// Układ SYSTEM_PROCESS_INFORMATION w 64-bitowym systemie Windows.
fn rozbierz(b: &[u64]) -> Vec<Program> {
    let (baza, dl) = (b.as_ptr() as usize, b.len() * 8);
    let bajty = unsafe { std::slice::from_raw_parts(b.as_ptr() as *const u8, dl) };
    let u32_ = |o: usize| u32::from_le_bytes(bajty[o..o + 4].try_into().unwrap());
    let u64_ = |o: usize| u64::from_le_bytes(bajty[o..o + 8].try_into().unwrap());
    let (mut w, mut o) = (vec![], 0usize);
    while o + 0x100 <= dl {
        let (dl_nazwy, adres) = (u32_(o + 0x38) as usize & 0xFFFF, u64_(o + 0x40) as usize);
        let od = adres.wrapping_sub(baza);
        let nazwa = if dl_nazwy > 0 && od < dl && od + dl_nazwy <= dl {
            String::from_utf16_lossy(&bajty[od..od + dl_nazwy].chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect::<Vec<_>>())
        } else {
            String::new()
        };
        let pid = u64_(o + 0x50) as u32;
        // Proces 0 to bezczynność procesora, a nie program.
        if pid != 0 {
            let prywatna = u64_(o + 0x08);
            w.push(Program {
                pid,
                rodzic: u64_(o + 0x58) as u32,
                start: u64_(o + 0x20) as i64,
                nazwa: if nazwa.is_empty() { "System".into() } else { nazwa },
                czas: (u64_(o + 0x28) + u64_(o + 0x30)) as i64,
                ram: if prywatna > 0 { prywatna } else { u64_(o + 0x90) },
                dysk: u64_(o + 0xE8) + u64_(o + 0xF0),
                nitki: u32_(o + 0x04),
            });
        }
        match u32_(o) as usize {
            0 => break,
            d => o += d,
        }
    }
    w
}

/// Ile połączeń z internetem ma teraz każdy proces.
pub fn polaczenia() -> HashMap<u32, f64> {
    let mut m = HashMap::new();
    unsafe {
        let mut n = 0u32;
        GetExtendedTcpTable(None, &mut n, false, 2, TCP_TABLE_OWNER_PID_CONNECTIONS, 0);
        let mut b = vec![0u32; n as usize / 4 + 64];
        n = (b.len() * 4) as u32;
        if GetExtendedTcpTable(Some(b.as_mut_ptr() as *mut c_void), &mut n, false, 2, TCP_TABLE_OWNER_PID_CONNECTIONS, 0) == 0 {
            let ile = (b[0] as usize).min((b.len() * 4 - 4) / size_of::<MIB_TCPROW_OWNER_PID>());
            for r in std::slice::from_raw_parts(b.as_ptr().add(1) as *const MIB_TCPROW_OWNER_PID, ile) {
                // 5 to połączenie nawiązane, a 127.x.x.x nie wychodzi poza komputer.
                if r.dwState == 5 && r.dwRemoteAddr & 0xFF != 127 {
                    *m.entry(r.dwOwningPid).or_insert(0.0) += 1.0;
                }
            }
        }
    }
    m
}

/* ---------- opisy ---------- */

/// Szybkość pamięci i liczba gniazd zapisane przez producenta płyty głównej w tabelach SMBIOS.
pub fn pamiec_plyty() -> PamiecPlyty {
    let mut w = PamiecPlyty::default();
    unsafe {
        let n = GetSystemFirmwareTable(RSMB, 0, None);
        if n < 8 {
            return w;
        }
        let mut b = vec![0u8; n as usize];
        GetSystemFirmwareTable(RSMB, 0, Some(&mut b));
        let t = &b[8..];
        let mut i = 0usize;
        while i + 4 <= t.len() {
            let (typ, dl) = (t[i], t[i + 1] as usize);
            if dl < 4 || i + dl > t.len() || typ == 127 {
                break;
            }
            let u16_ = |o: usize| (o + 1 < dl).then(|| u16::from_le_bytes([t[i + o], t[i + o + 1]]) as u32).filter(|v| *v > 0 && *v < 0xFFFF);
            if typ == 17 {
                w.gniazda += 1;
                // Puste gniazdo ma rozmiar zero.
                w.zajete += (dl > 0x0D && (t[i + 0x0C], t[i + 0x0D]) != (0, 0)) as u32;
                w.mts = w.mts.max(u16_(0x20).or(u16_(0x15)));
            }
            i += dl;
            while i + 1 < t.len() && !(t[i] == 0 && t[i + 1] == 0) {
                i += 1;
            }
            i += 2;
        }
    }
    w
}

/// Pełna ścieżka pliku, z którego działa proces.
pub fn sciezka(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let (mut sc, mut n) = (vec![0u16; 1024], 1023u32);
        let r = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(sc.as_mut_ptr()), &mut n);
        let _ = CloseHandle(h);
        r.ok()?;
        Some(String::from_utf16_lossy(&sc[..n as usize]))
    }
}

/// Opis programu wpisany do pliku przez producenta.
pub fn opis(pid: u32) -> Option<String> {
    opis_pliku(&sciezka(pid)?)
}

pub fn opis_pliku(sciezka: &str) -> Option<String> {
    metryczka(sciezka, "FileDescription")
}

pub fn producent(sciezka: &str) -> Option<String> {
    metryczka(sciezka, "CompanyName")
}

fn metryczka(sciezka: &str, pole: &str) -> Option<String> {
    let sc: Vec<u16> = sciezka.encode_utf16().chain([0]).collect();
    unsafe {
        let n = GetFileVersionInfoSizeW(PCWSTR(sc.as_ptr()), None);
        if n == 0 {
            return None;
        }
        let mut b = vec![0u8; n as usize];
        GetFileVersionInfoW(PCWSTR(sc.as_ptr()), None, n, b.as_mut_ptr() as *mut c_void).ok()?;
        let (mut p, mut d): (*mut c_void, u32) = (std::ptr::null_mut(), 0);
        if !VerQueryValueW(b.as_ptr() as *const c_void, w!("\\VarFileInfo\\Translation"), &mut p, &mut d).as_bool() || d < 4 {
            return None;
        }
        let j = (p as *const [u16; 2]).read_unaligned();
        let k: Vec<u16> = format!("\\StringFileInfo\\{:04x}{:04x}\\{pole}\0", j[0], j[1]).encode_utf16().collect();
        if !VerQueryValueW(b.as_ptr() as *const c_void, PCWSTR(k.as_ptr()), &mut p, &mut d).as_bool() || d == 0 {
            return None;
        }
        let t = PWSTR(p as *mut u16).to_string().ok()?;
        Some(t.trim().to_string()).filter(|t| !t.is_empty())
    }
}

/* ---------- Menedżer zadań ---------- */

/// Chwila startu procesu w milisekundach od 1970 roku. Windows liczy od 1601 w setkach nanosekund.
pub fn poczatek(start: i64) -> i64 {
    if start > 0 { start / 10_000 - 11_644_473_600_000 } else { 0 }
}

/// Dyski zamontowane na stałe: litera, wolne i całe miejsce.
pub fn miejsce() -> Vec<(String, u64, u64)> {
    let maska = unsafe { GetLogicalDrives() };
    let mut w = vec![];
    for i in (0..26).filter(|i| maska >> i & 1 == 1) {
        let n = format!("{}:", (b'A' + i) as char);
        let k: Vec<u16> = format!("{n}\\\0").encode_utf16().collect();
        let (mut wolne, mut razem) = (0, 0);
        // 3 to dysk na stałe. Małe partycje ratunkowe są pełne z założenia.
        let ok = unsafe { GetDriveTypeW(PCWSTR(k.as_ptr())) == 3 && GetDiskFreeSpaceExW(PCWSTR(k.as_ptr()), Some(&mut wolne), Some(&mut razem), None).is_ok() };
        if ok && razem > 8_000_000_000 {
            w.push((n, wolne, razem));
        }
    }
    w
}

/// Okna, które widać na pulpicie i na pasku zadań, według procesu.
pub fn okna() -> HashMap<u32, Okno> {
    unsafe extern "system" fn okno(h: HWND, l: LPARAM) -> BOOL {
        let m = &mut *(l.0 as *mut HashMap<u32, Okno>);
        let ukryte = || {
            let mut c = 0u32;
            DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut c as *mut _ as *mut c_void, 4).is_ok() && c != 0
        };
        let styl = GetWindowLongPtrW(h, GWL_EXSTYLE) as u32;
        // Okna należące do innych okien i paski narzędzi nie są osobnymi programami.
        if !IsWindowVisible(h).as_bool() || styl & WS_EX_TOOLWINDOW.0 != 0 || (styl & WS_EX_APPWINDOW.0 == 0 && GetWindow(h, GW_OWNER).is_ok_and(|w| !w.is_invalid())) || h == GetShellWindow() || ukryte() {
            return true.into();
        }
        let mut t = [0u16; 200];
        let n = GetWindowTextW(h, &mut t) as usize;
        if n == 0 {
            return true.into();
        }
        // Aplikacje ze sklepu siedzą w cudzej ramce, a ich własne okno jest w środku.
        let wlasne = FindWindowExW(Some(h), None, w!("Windows.UI.Core.CoreWindow"), PCWSTR::null()).unwrap_or(h);
        let mut pid = 0;
        GetWindowThreadProcessId(wlasne, Some(&mut pid));
        let wisi = IsHungAppWindow(h).as_bool();
        m.entry(pid).and_modify(|o| o.wisi |= wisi).or_insert(Okno { tytul: String::from_utf16_lossy(&t[..n]), wisi });
        true.into()
    }
    let mut m = HashMap::new();
    let _ = unsafe { EnumWindows(Some(okno), LPARAM(&mut m as *mut _ as isize)) };
    m
}

pub fn zakoncz(pid: u32, start: i64) -> Koniec {
    unsafe {
        let Ok(h) = OpenProcess(PROCESS_TERMINATE | PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, false, pid) else {
            // Bez dostępu nie wiemy, czy proces zniknął, czy jest chroniony, więc sprawdzamy na liście.
            return if programy().iter().any(|p| p.pid == pid && p.start == start) { Koniec::Odmowa } else { Koniec::Zniknal };
        };
        let (mut a, mut b, mut c, mut d) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
        let ten_sam = GetProcessTimes(h, &mut a, &mut b, &mut c, &mut d).is_ok() && ((a.dwHighDateTime as i64) << 32 | a.dwLowDateTime as i64) == start;
        // Bez procesu oznaczonego jako krytyczny Windows natychmiast się zatrzymuje. Nieudane pytanie też znaczy: nie ruszać.
        let mut k = 1u32;
        let r = NtQueryInformationProcess(h, ProcessBreakOnTermination, &mut k as *mut _ as *mut c_void, 4, std::ptr::null_mut());
        let krytyczny = r != STATUS_INVALID_INFO_CLASS && r != STATUS_NOT_IMPLEMENTED && (r.is_err() || k != 0);
        let w = if !ten_sam {
            Koniec::Zniknal
        } else if krytyczny || TerminateProcess(h, 1).is_err() {
            Koniec::Odmowa
        } else {
            WaitForSingleObject(h, 1500);
            Koniec::Tak
        };
        let _ = CloseHandle(h);
        w
    }
}

/// Po zakończeniu Eksploratora znika pasek zadań. Windows zwykle uruchamia go sam, a gdy tego nie zrobi, robimy to my.
pub fn powloka() {
    for _ in 0..12 {
        std::thread::sleep(Duration::from_millis(250));
        if unsafe { !GetShellWindow().is_invalid() } {
            return;
        }
    }
    let _ = std::process::Command::new("explorer.exe").spawn();
}

/// Ikona wpisana w plik programu, 48 na 48 pikseli.
pub fn ikona(sciezka: &str) -> Option<image::RgbaImage> {
    const N: i32 = 48;
    let mut s = [0u16; 260];
    let d: Vec<u16> = sciezka.encode_utf16().collect();
    s.get_mut(..d.len()).filter(|_| d.len() < 260)?.copy_from_slice(&d);
    unsafe {
        let mut i = [HICON::default()];
        if PrivateExtractIconsW(&s, 0, N, N, Some(&mut i), None, 0) != 1 || i[0].is_invalid() {
            return None;
        }
        let mut o = ICONINFO::default();
        let ok = GetIconInfo(i[0], &mut o).is_ok();
        let (kolor, maska) = if ok { (piksele(o.hbmColor, N), piksele(o.hbmMask, N)) } else { (None, None) };
        for b in [o.hbmColor, o.hbmMask].into_iter().filter(|b| !b.is_invalid()) {
            let _ = DeleteObject(b.into());
        }
        let _ = DestroyIcon(i[0]);
        let mut k = kolor?;
        // Stare ikony nie mają przezroczystości w kolorze, tylko osobną maskę: białe miejsca są puste.
        let stara = k.chunks_exact(4).all(|p| p[3] == 0);
        for (n, p) in k.chunks_exact_mut(4).enumerate() {
            p.swap(0, 2);
            if stara {
                p[3] = if maska.as_ref().is_some_and(|m| m[n * 4] != 0) { 0 } else { 255 };
            }
        }
        image::RgbaImage::from_raw(N as u32, N as u32, k).filter(|o| o.pixels().any(|p| p[3] != 0))
    }
}

unsafe fn piksele(b: HBITMAP, n: i32) -> Option<Vec<u8>> {
    if b.is_invalid() {
        return None;
    }
    // Ujemna wysokość oznacza wiersze od góry.
    let mut i = BITMAPINFO { bmiHeader: BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: n, biHeight: -n, biPlanes: 1, biBitCount: 32, ..Default::default() }, ..Default::default() };
    let mut w = vec![0u8; (n * n * 4) as usize];
    let d = GetDC(None);
    let r = GetDIBits(d, b, 0, n as u32, Some(w.as_mut_ptr() as *mut c_void), &mut i, DIB_RGB_COLORS);
    ReleaseDC(None, d);
    (r == n).then_some(w)
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn rozmiary_struktur() {
        assert_eq!(size_of::<Czasy>(), 48);
        // Taki rozmiar sprawdza jądro 64-bitowego Windows.
        assert_eq!(size_of::<D3DKMT_QUERYSTATISTICS>(), 0x328);
        assert_eq!(size_of::<DISK_PERFORMANCE>(), 88);
    }

    #[test]
    fn watki_z_nazw_licznikow() {
        assert_eq!(["0,11", "1,0", "_Total", "0,_Total"].map(numer_watku), [Some((0, 11)), Some((1, 0)), None, None]);
        assert_eq!(poczatek(133_485_408_000_000_000), 1_704_067_200_000);
    }

    #[test]
    fn ikona_i_metryczka_pliku_systemowego() {
        let s = r"C:\windows\system32\notepad.exe";
        let i = ikona(s).expect("ikona Notatnika");
        assert!(i.pixels().any(|p| p[3] > 200) && i.pixels().any(|p| p[3] == 0));
        assert!(producent(r"C:\windows\system32\kernel32.dll").is_some_and(|p| p.contains("Microsoft")));
        assert!(ikona(r"C:\nie\ma.exe").is_none() && producent(r"C:\nie\ma.exe").is_none());
    }

    #[test]
    fn czesci_karty_sumuja_sie_po_programach() {
        let l = [("pid_10_luid_0_phys_0_eng_0_engtype_3D", 30.0), ("pid_12_luid_0_phys_0_eng_0_engtype_3D", 25.0), ("pid_10_luid_0_phys_0_eng_3_engtype_VideoDecode", 40.0)].map(|(n, v)| (n.to_string(), v));
        let (naj, p) = silniki(&l);
        assert_eq!((naj, p[&10], p[&12]), (55.0, 70.0, 25.0));
    }
}
