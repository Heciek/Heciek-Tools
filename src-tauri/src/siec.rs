//! Narzędzia sieciowe: ping, trasa pakietów i urządzenia w sieci domowej.
use crate::http;
use serde_json::{json, Value};
use std::net::{IpAddr, Ipv4Addr, ToSocketAddrs};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

pub fn adres(host: &str) -> Result<Ipv4Addr, String> {
    let h = host.trim().trim_start_matches("https://").trim_start_matches("http://").split(['/', ':']).next().unwrap_or("").to_string();
    if h.is_empty() {
        return Err("Wpisz adres".into());
    }
    if let Ok(a) = h.parse::<Ipv4Addr>() {
        return Ok(a);
    }
    (h.as_str(), 0u16)
        .to_socket_addrs()
        .map_err(|_| "Nie znaleziono takiego adresu".to_string())?
        .find_map(|a| if let IpAddr::V4(x) = a.ip() { Some(x) } else { None })
        .ok_or_else(|| "Ten adres nie ma wersji IPv4".into())
}

pub struct Echo {
    pub kto: Ipv4Addr,
    pub ms: f64,
    pub cel: bool,
}

pub fn ping(host: &str) -> Result<Option<f64>, String> {
    Ok(icmp::echo(adres(host)?, 64, 1500).filter(|e| e.cel).map(|e| e.ms))
}

/// Jeden krok trasy. Do trzech prób, bo routery czasem nie odpowiadają od razu.
pub fn krok(host: &str, ttl: u8) -> Result<Value, String> {
    let c = adres(host)?;
    let e = (0..3).find_map(|_| icmp::echo(c, ttl, 1200));
    Ok(match e {
        Some(e) => json!({"ip": e.kto.to_string(), "ms": e.ms, "cel": e.cel, "n": icmp::nazwa(e.kto)}),
        None => json!({"ip": null, "ms": null, "cel": false, "n": null}),
    })
}

pub fn karta() -> Value {
    match icmp::karta() {
        Some(k) => json!({"ip": k.ip.to_string(), "brama": k.brama.map(|b| b.to_string()), "maska": k.maska, "wifi": k.wifi}),
        None => Value::Null,
    }
}

pub struct Karta {
    pub ip: Ipv4Addr,
    pub brama: Option<Ipv4Addr>,
    pub maska: u8,
    pub wifi: bool,
}

pub fn publiczny() -> Result<String, String> {
    http::tekst("https://www.cloudflare.com/cdn-cgi/trace")?.lines().find_map(|l| l.strip_prefix("ip=").map(str::to_string)).ok_or_else(|| "Nie udało się odczytać adresu".into())
}

/// Sprawdza wszystkie adresy w sieci domowej i zgłasza znalezione urządzenia od razu.
pub fn skanuj(app: AppHandle) -> Result<Value, String> {
    let k = icmp::karta().ok_or("Brak połączenia z siecią")?;
    let sam = u32::from(k.ip);
    let maska = k.maska.max(24);
    let siec = sam & (u32::MAX << (32 - maska));
    let kol: Arc<Mutex<Vec<u32>>> = Arc::new(Mutex::new((1..(1u32 << (32 - maska)) - 1).rev().map(|i| siec + i).collect()));
    let razem = kol.lock().unwrap().len().max(1);
    let zn: Arc<Mutex<Vec<Value>>> = Default::default();
    let brama = k.brama;
    let mut w = vec![];
    for _ in 0..48 {
        let (kol, zn, app) = (kol.clone(), zn.clone(), app.clone());
        w.push(std::thread::spawn(move || loop {
            let (a, zost) = {
                let mut l = kol.lock().unwrap();
                let Some(a) = l.pop() else { break };
                (a, l.len())
            };
            let ip = Ipv4Addr::from(a);
            let e = icmp::echo(ip, 64, 600).filter(|e| e.cel);
            let mac = if a == sam { None } else { icmp::mac(ip) };
            if e.is_some() || mac.is_some() || a == sam {
                let rola = if a == sam { "ten" } else if Some(ip) == brama { "router" } else { "" };
                let u = json!({"ip": ip.to_string(), "mac": mac, "n": if a == sam { None } else { icmp::nazwa(ip) }, "ms": e.map(|e| e.ms), "rola": rola});
                zn.lock().unwrap().push(u.clone());
                let _ = app.emit("urzadzenie", &u);
            }
            if zost % 8 == 0 {
                let _ = app.emit("skan", json!((razem - zost) as f64 / razem as f64));
            }
        }));
    }
    for x in w {
        let _ = x.join();
    }
    let mut l = zn.lock().unwrap().clone();
    l.sort_by_key(|u| u["ip"].as_str().and_then(|i| i.parse::<Ipv4Addr>().ok()).map(u32::from));
    Ok(json!(l))
}

/* ---------- system ---------- */

#[cfg(windows)]
mod icmp {
    use super::{Echo, Karta};
    use std::ffi::c_void;
    use std::net::Ipv4Addr;
    use std::time::Instant;
    use windows::Win32::NetworkManagement::IpHelper::*;
    use windows::Win32::NetworkManagement::Ndis::IfOperStatusUp;
    use windows::Win32::Networking::WinSock::{GetNameInfoW, AF_INET, NI_NAMEREQD, SOCKADDR, SOCKADDR_IN};

    fn na_u32(a: Ipv4Addr) -> u32 {
        u32::from_ne_bytes(a.octets())
    }
    fn z_u32(a: u32) -> Ipv4Addr {
        Ipv4Addr::from(a.to_ne_bytes())
    }

    pub fn echo(cel: Ipv4Addr, ttl: u8, czas: u32) -> Option<Echo> {
        unsafe {
            let h = IcmpCreateFile().ok()?;
            let dane = [0x48u8; 32];
            let o = IP_OPTION_INFORMATION { Ttl: ttl, ..Default::default() };
            let mut b = [0u64; 32];
            let t = Instant::now();
            let n = IcmpSendEcho(h, na_u32(cel), dane.as_ptr() as *const c_void, 32, Some(&o), b.as_mut_ptr() as *mut c_void, 256, czas);
            let ms = t.elapsed().as_secs_f64() * 1000.0;
            let _ = IcmpCloseHandle(h);
            if n == 0 {
                return None;
            }
            let r = &*(b.as_ptr() as *const ICMP_ECHO_REPLY);
            // 0: odpowiedział cel, 11013: router po drodze
            matches!(r.Status, 0 | 11013).then(|| Echo { kto: z_u32(r.Address), ms: ms.min(r.RoundTripTime as f64 + 1.0), cel: r.Status == 0 })
        }
    }

    pub fn mac(ip: Ipv4Addr) -> Option<String> {
        let (mut b, mut n) = ([0u8; 8], 6u32);
        let ok = unsafe { SendARP(na_u32(ip), 0, b.as_mut_ptr() as *mut c_void, &mut n) } == 0;
        (ok && n == 6).then(|| b[..6].iter().map(|x| format!("{x:02X}")).collect::<Vec<_>>().join(":"))
    }

    pub fn nazwa(ip: Ipv4Addr) -> Option<String> {
        let mut s = SOCKADDR_IN { sin_family: AF_INET, ..Default::default() };
        s.sin_addr.S_un.S_addr = na_u32(ip);
        let mut b = [0u16; 256];
        let r = unsafe { GetNameInfoW(&s as *const _ as *const SOCKADDR, windows::Win32::Networking::WinSock::socklen_t(std::mem::size_of::<SOCKADDR_IN>() as i32), Some(&mut b), None, NI_NAMEREQD as i32) };
        if r != 0 {
            return None;
        }
        let n = String::from_utf16_lossy(&b[..b.iter().position(|c| *c == 0).unwrap_or(0)]);
        (!n.is_empty()).then_some(n)
    }

    pub fn karta() -> Option<Karta> {
        unsafe {
            let mut n = 32 * 1024u32;
            let mut b = vec![0u64; n as usize / 8];
            let f = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
            for _ in 0..3 {
                let r = GetAdaptersAddresses(AF_INET.0 as u32, f, None, Some(b.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH), &mut n);
                if r == 0 {
                    break;
                }
                b = vec![0u64; n as usize / 8 + 64];
            }
            let ipv4 = |s: *const SOCKADDR| (!s.is_null() && (*s).sa_family == AF_INET).then(|| z_u32((*(s as *const SOCKADDR_IN)).sin_addr.S_un.S_addr));
            let mut naj: Option<(u32, Karta)> = None;
            let mut p = b.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
            while !p.is_null() {
                let a = &*p;
                p = a.Next;
                if a.OperStatus != IfOperStatusUp || a.FirstUnicastAddress.is_null() || a.IfType == 24 {
                    continue;
                }
                let u = &*a.FirstUnicastAddress;
                let Some(ip) = ipv4(u.Address.lpSockaddr) else { continue };
                let brama = (!a.FirstGatewayAddress.is_null()).then(|| ipv4((*a.FirstGatewayAddress).Address.lpSockaddr)).flatten();
                let waga = a.Ipv4Metric + if brama.is_some() { 0 } else { 100_000 };
                if naj.as_ref().is_none_or(|x| waga < x.0) {
                    naj = Some((waga, Karta { ip, brama, maska: u.OnLinkPrefixLength, wifi: a.IfType == 71 }));
                }
            }
            naj.map(|x| x.1)
        }
    }
}

/// Wersja zastępcza do testów poza systemem Windows.
#[cfg(not(windows))]
mod icmp {
    use super::{Echo, Karta};
    use std::net::Ipv4Addr;
    use std::process::Command;

    pub fn echo(cel: Ipv4Addr, ttl: u8, czas: u32) -> Option<Echo> {
        let o = Command::new("ping").args(["-n", "-c1", "-W", &(czas / 1000).max(1).to_string(), "-t", &ttl.to_string(), &cel.to_string()]).output().ok()?;
        let t = String::from_utf8_lossy(&o.stdout).to_string();
        let ms = t.split("time=").nth(1)?.split_whitespace().next()?.parse().ok()?;
        Some(Echo { kto: cel, ms, cel: true })
    }
    pub fn mac(_: Ipv4Addr) -> Option<String> {
        None
    }
    pub fn nazwa(_: Ipv4Addr) -> Option<String> {
        None
    }
    pub fn karta() -> Option<Karta> {
        let s = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
        s.connect("1.1.1.1:53").ok()?;
        let std::net::IpAddr::V4(ip) = s.local_addr().ok()?.ip() else { return None };
        Some(Karta { ip, brama: None, maska: 28, wifi: false })
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn adresy() {
        assert_eq!(adres(" https://1.1.1.1/strona "), Ok(Ipv4Addr::new(1, 1, 1, 1)));
        assert!(adres("").is_err());
        assert_eq!(adres("localhost"), Ok(Ipv4Addr::LOCALHOST));
    }
}
