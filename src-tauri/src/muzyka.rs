//! Muzyka w mini widgecie: co teraz gra i sterowanie odtwarzaczem, tym samym, który widać na panelu Windows przy zmianie głośności.
//! Windows sam mówi o zmianach, więc między nimi wątek śpi. Bez modułu Muzyka w ogóle go nie ma.
use crate::mini;
use serde::Serialize;
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct Utwor {
    pub tytul: String,
    pub autor: String,
    pub gra: bool,
    /// Miejsce w utworze i jego długość w sekundach. Radio i transmisje mają długość 0.
    pub poz: f64,
    pub dl: f64,
    /// Kiedy odtwarzacz był w tym miejscu, w milisekundach od 1970 roku. Dalej widget liczy sam.
    pub kiedy: u64,
    pub tempo: f64,
    /// Na co odtwarzacz teraz pozwala.
    pub graj: bool,
    pub nast: bool,
    pub pop: bool,
    /// Mała okładka jako gotowy adres obrazka.
    pub okl: Option<String>,
}

impl Utwor {
    fn teraz(&self, t: u64) -> f64 {
        if self.gra { self.poz + t.saturating_sub(self.kiedy) as f64 / 1000.0 * self.tempo } else { self.poz }
    }
    /// Odtwarzacze co chwilę powtarzają, w którym są miejscu. Widget obchodzi dopiero przeskok albo inna zmiana.
    fn bez_zmian(&self, o: &Self, t: u64) -> bool {
        (self.teraz(t) - o.teraz(t)).abs() < 1.5 && Self { poz: 0.0, kiedy: 0, ..self.clone() } == Self { poz: 0.0, kiedy: 0, ..o.clone() }
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
#[cfg_attr(not(windows), allow(dead_code))]
enum Sygnal {
    /// Gra inny program.
    Program,
    /// Inny utwór albo okładka.
    Utwor,
    /// Pauza, przeskok, koniec.
    Stan,
    Graj,
    Nast,
    Pop,
    Koniec,
}

static STAN: Mutex<Option<Utwor>> = Mutex::new(None);
static WATEK: Mutex<Option<Sender<Sygnal>>> = Mutex::new(None);

pub fn stan() -> Option<Utwor> {
    STAN.lock().unwrap().clone()
}

/// Zaczyna albo kończy słuchanie odtwarzaczy. Powtórzone wywołanie nic nie robi.
pub fn ustaw(app: &AppHandle, wlacz: bool) {
    let mut w = WATEK.lock().unwrap();
    if wlacz == w.is_some() {
        return;
    }
    if !wlacz {
        if let Some(n) = w.take() {
            let _ = n.send(Sygnal::Koniec);
        }
        return;
    }
    let (n, o) = channel();
    let (a, m) = (app.clone(), n.clone());
    if std::thread::Builder::new().name("muzyka".into()).spawn(move || sys::sluchaj(m, o, |u| powiedz(&a, u))).is_ok() {
        *w = Some(n);
    }
}

pub fn steruj(co: &str) {
    let s = match co {
        "graj" => Sygnal::Graj,
        "nast" => Sygnal::Nast,
        _ => Sygnal::Pop,
    };
    if let Some(n) = &*WATEK.lock().unwrap() {
        let _ = n.send(s);
    }
}

fn powiedz(app: &AppHandle, u: Option<Utwor>) {
    {
        let mut s = STAN.lock().unwrap();
        let t = crate::budzik::teraz();
        if match (&*s, &u) {
            (Some(a), Some(b)) => a.bez_zmian(b, t),
            (None, None) => true,
            _ => false,
        } {
            return;
        }
        s.clone_from(&u);
    }
    let _ = app.emit_to(mini::NAZWA, "muzyka", u);
}

/// Zmniejsza okładkę do rozmiaru, w jakim ją widać.
#[cfg(any(windows, test))]
fn okladka(b: &[u8]) -> Option<String> {
    use base64::Engine;
    const BOK: u32 = 112;
    let o = image::load_from_memory(b).ok()?.resize_to_fill(BOK, BOK, image::imageops::FilterType::Triangle).to_rgb8();
    let mut w = vec![];
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut w, 82).encode_image(&o).ok()?;
    Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(w)))
}

#[cfg(windows)]
mod sys {
    use super::{okladka, Sygnal, Utwor};
    use std::sync::mpsc::{Receiver, Sender};
    use std::time::Duration;
    use windows::core::Result;
    use windows::Foundation::TypedEventHandler;
    use windows::Media::Control::{GlobalSystemMediaTransportControlsSession as Sesja, GlobalSystemMediaTransportControlsSessionManager as Odtwarzacze, GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status};
    use windows::Storage::Streams::DataReader;

    /// Program, którego słuchamy. Gdy znika, znikają też jego powiadomienia.
    struct Program {
        s: Sesja,
        nr: [i64; 3],
        okl: Option<String>,
    }

    impl Program {
        fn nowy(s: Sesja, n: &Sender<Sygnal>) -> Result<Self> {
            let (a, b, c) = (n.clone(), n.clone(), n.clone());
            let nr = [
                s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| {
                    let _ = a.send(Sygnal::Utwor);
                    Ok(())
                }))?,
                s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| {
                    let _ = b.send(Sygnal::Stan);
                    Ok(())
                }))?,
                s.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| {
                    let _ = c.send(Sygnal::Stan);
                    Ok(())
                }))?,
            ];
            Ok(Self { s, nr, okl: None })
        }

        fn wez_okladke(&self) -> Result<Option<String>> {
            let p = self.s.TryGetMediaPropertiesAsync()?.join()?.Thumbnail()?.OpenReadAsync()?.join()?;
            let ile = p.Size()?;
            if ile == 0 || ile > 16_000_000 {
                return Ok(None);
            }
            let c = DataReader::CreateDataReader(&p)?;
            let ile = c.LoadAsync(ile as u32)?.join()?;
            let mut b = vec![0; ile as usize];
            c.ReadBytes(&mut b)?;
            Ok(okladka(&b))
        }

        fn odczytaj(&self) -> Result<Option<Utwor>> {
            let i = self.s.GetPlaybackInfo()?;
            let st = i.PlaybackStatus()?;
            if st == Status::Closed {
                return Ok(None);
            }
            let (m, k) = (self.s.TryGetMediaPropertiesAsync()?.join()?, i.Controls()?);
            let mut u = Utwor {
                tytul: m.Title()?.to_string(),
                autor: m.Artist()?.to_string(),
                gra: st == Status::Playing,
                tempo: i.PlaybackRate().and_then(|t| t.Value()).ok().filter(|t| *t > 0.0).unwrap_or(1.0),
                graj: k.IsPlayPauseToggleEnabled().unwrap_or(false) || k.IsPlayEnabled().unwrap_or(false) || k.IsPauseEnabled().unwrap_or(false),
                nast: k.IsNextEnabled().unwrap_or(false),
                pop: k.IsPreviousEnabled().unwrap_or(false),
                okl: self.okl.clone(),
                kiedy: crate::budzik::teraz(),
                ..Default::default()
            };
            // Windows liczy w setkach nanosekund, a daty od 1601 roku.
            if let Ok(o) = self.s.GetTimelineProperties() {
                let s = |t: Result<windows::Foundation::TimeSpan>| t.map_or(0.0, |t| t.Duration as f64 / 1e7);
                let od = s(o.StartTime());
                (u.poz, u.dl) = ((s(o.Position()) - od).max(0.0), (s(o.EndTime()) - od).max(0.0));
                let t = o.LastUpdatedTime().map_or(0, |t| t.UniversalTime / 10_000 - 11_644_473_600_000);
                if t > 0 && (t as u64) < u.kiedy && u.kiedy - (t as u64) < 86_400_000 {
                    u.kiedy = t as u64;
                }
            }
            Ok((!u.tytul.is_empty() || u.gra).then_some(u))
        }
    }

    impl Drop for Program {
        fn drop(&mut self) {
            let _ = self.s.RemoveMediaPropertiesChanged(self.nr[0]);
            let _ = self.s.RemovePlaybackInfoChanged(self.nr[1]);
            let _ = self.s.RemoveTimelinePropertiesChanged(self.nr[2]);
        }
    }

    pub fn sluchaj(n: Sender<Sygnal>, o: Receiver<Sygnal>, powiedz: impl Fn(Option<Utwor>)) {
        let Ok(l) = Odtwarzacze::RequestAsync().and_then(|l| l.join()) else { return powiedz(None) };
        let nr = l.CurrentSessionChanged(&TypedEventHandler::new({
            let n = n.clone();
            move |_, _| {
                let _ = n.send(Sygnal::Program);
                Ok(())
            }
        }));
        let mut p: Option<Program> = None;
        let mut x = vec![Sygnal::Program];
        while !x.contains(&Sygnal::Koniec) {
            if x.contains(&Sygnal::Program) {
                p = l.GetCurrentSession().and_then(|s| Program::nowy(s, &n)).ok();
            }
            if let Some(p) = &mut p {
                for y in &x {
                    let _ = match y {
                        Sygnal::Graj => p.s.TryTogglePlayPauseAsync().and_then(|a| a.join()),
                        Sygnal::Nast => p.s.TrySkipNextAsync().and_then(|a| a.join()),
                        Sygnal::Pop => p.s.TrySkipPreviousAsync().and_then(|a| a.join()),
                        _ => continue,
                    };
                }
                if x.iter().any(|y| matches!(y, Sygnal::Program | Sygnal::Utwor)) {
                    p.okl = p.wez_okladke().ok().flatten();
                }
            }
            powiedz(p.as_ref().and_then(|p| p.odczytaj().ok().flatten()));
            x.clear();
            let Ok(y) = o.recv() else { break };
            x.push(y);
            // Zmiana utworu to kilka powiadomień naraz. Kliknięcie ma zadziałać od razu.
            if !matches!(y, Sygnal::Graj | Sygnal::Nast | Sygnal::Pop | Sygnal::Koniec) {
                std::thread::sleep(Duration::from_millis(120));
            }
            x.extend(o.try_iter());
        }
        if let Ok(nr) = nr {
            let _ = l.RemoveCurrentSessionChanged(nr);
        }
    }
}

/// Wersja zastępcza do testów poza systemem Windows.
#[cfg(not(windows))]
mod sys {
    use super::{Sygnal, Utwor};
    use std::sync::mpsc::{Receiver, Sender};

    pub fn sluchaj(_n: Sender<Sygnal>, o: Receiver<Sygnal>, powiedz: impl Fn(Option<Utwor>)) {
        powiedz(None);
        while o.recv().is_ok_and(|s| s != Sygnal::Koniec) {}
    }
}

#[cfg(test)]
mod testy {
    use super::*;

    #[test]
    fn powtorzone_miejsce_nie_budzi_widgetu() {
        let a = Utwor { tytul: "a".into(), gra: true, poz: 10.0, dl: 200.0, kiedy: 1_000, tempo: 1.0, ..Default::default() };
        // Pięć sekund później odtwarzacz mówi, że jest pięć sekund dalej.
        assert!(a.bez_zmian(&Utwor { poz: 15.2, kiedy: 6_000, ..a.clone() }, 6_000));
        // Ktoś przewinął.
        assert!(!a.bez_zmian(&Utwor { poz: 90.0, kiedy: 6_000, ..a.clone() }, 6_000));
        assert!(!a.bez_zmian(&Utwor { poz: 15.0, kiedy: 6_000, gra: false, ..a.clone() }, 6_000));
        assert!(!a.bez_zmian(&Utwor { poz: 15.0, kiedy: 6_000, tytul: "b".into(), ..a.clone() }, 6_000));
        let p = Utwor { gra: false, ..a };
        assert!(p.bez_zmian(&Utwor { kiedy: 90_000, ..p.clone() }, 90_000));
    }

    #[test]
    fn okladka_jest_mala() {
        let mut b = vec![];
        image::RgbImage::from_pixel(900, 500, image::Rgb([200, 30, 60])).write_to(&mut std::io::Cursor::new(&mut b), image::ImageFormat::Png).unwrap();
        let o = okladka(&b).unwrap();
        assert!(o.starts_with("data:image/jpeg;base64,") && o.len() < 6_000, "{}", o.len());
        assert_eq!(okladka(b"nie obraz"), None);
    }
}
