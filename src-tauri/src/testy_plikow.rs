//! Próby na prawdziwych plikach. Potrzebują FFmpeg, więc nie idą z resztą testów:
//! PLIKI=/katalog cargo test pliki_ -- --ignored
use crate::{media, skladniki, zadania::{kolejka, Przepis, Stan, Zadanie}};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

fn kat() -> PathBuf {
    let k = PathBuf::from(std::env::var("PLIKI").expect("ustaw PLIKI"));
    skladniki::ustaw_katalog(k.join("skladniki"));
    k
}

fn czekaj(id: u64) -> Zadanie {
    let t = Instant::now();
    loop {
        let z = kolejka().lista().into_iter().find(|z| z.id == id).unwrap();
        if matches!(z.stan, Stan::Gotowe | Stan::Blad) || t.elapsed() > Duration::from_secs(100) {
            return z;
        }
        std::thread::sleep(Duration::from_millis(40));
    }
}

fn konw(plik: &Path, format: &str, jakosc: usize, folder: &Path) -> u64 {
    let k = media::Konwersja { plik: plik.into(), format: format.into(), jakosc, folder: Some(folder.into()), gpu: true, usun: false };
    kolejka().dodaj(Przepis::Konwersja(k), "próba".into(), format.into(), 1.0)
}

fn eksp(k: &Path, format: &str, szybki: bool, folder: &Path, nazwa: &str) -> u64 {
    let klip = |n: &str, a, b, v| media::Klip { plik: k.join(n), a, b, v, ..Default::default() };
    let mut klipy = vec![klip("film1.mp4", 1.0, 3.0, 1.6), klip("film2.mp4", 0.5, 2.5, 0.0)];
    if !szybki {
        klipy.push(klip("nagranie.mp3", 0.0, 1.5, 1.0));
    }
    let e = media::Eksport { klipy, sciezki: vec![], format: format.into(), szybki, plynnie: true, folder: folder.into(), nazwa: nazwa.into(), gpu: true, kadr: None };
    kolejka().dodaj(Przepis::Eksport(e), nazwa.into(), format.into(), 1.0)
}

#[test]
#[ignore]
fn pliki_konwersja() {
    let k = kat();
    let w = k.join("wynik-konwersja");
    let mut l = vec![];
    for f in ["MP4", "MKV", "WebM", "GIF", "MP3"] {
        l.push((f, konw(&k.join("maly.mp4"), f, 0, &w)));
    }
    for f in ["MP3", "M4A", "FLAC", "WAV"] {
        l.push((f, konw(&k.join("nagranie.mp3"), f, 1, &w)));
    }
    for f in ["WebP", "JPG", "PNG", "AVIF"] {
        l.push((f, konw(&k.join("obraz.png"), f, 1, &w)));
    }
    l.push(("kopia", konw(&k.join("maly.mp4"), "MKV", 2, &w)));
    let zle: Vec<_> = l.into_iter().map(|(f, id)| (f, czekaj(id))).filter(|(f, z)| {
        println!("{f}: {:?} {:.2} MB {} {:?}", z.stan, z.mb, z.info, z.plik);
        z.stan != Stan::Gotowe || z.mb < 0.0005
    }).collect();
    assert!(zle.is_empty());
}

#[test]
#[ignore]
fn pliki_eksport() {
    let k = kat();
    let w = k.join("wynik-eksport");
    let l = [("MP4", true, "szybko", 4.0), ("MP4", false, "dokladnie", 5.5), ("WebM", false, "web", 5.5), ("MP3", false, "dzwiek", 5.5)];
    let id: Vec<_> = l.iter().map(|(f, s, n, _)| eksp(&k, f, *s, &w, n)).collect();
    for (i, (_, szybki, n, czas)) in id.into_iter().zip(l) {
        let z = czekaj(i);
        println!("{n}: {:?} {}", z.stan, z.info);
        assert_eq!(z.stan, Stan::Gotowe);
        let j = media::info(z.plik.as_ref().unwrap()).unwrap();
        println!("  {j:?}");
        // Szybki zapis tnie na klatkach kluczowych, więc może się różnić o ich odstęp.
        assert!((j.czas - czas).abs() < if szybki { 8.0 } else { 0.35 }, "{} zamiast {czas}", j.czas);
    }
}

#[test]
#[ignore]
fn pliki_pauza() {
    let k = kat();
    let id = konw(&k.join("film1.mp4"), "WebM", 2, &k.join("wynik-pauza"));
    let zad = || kolejka().lista().into_iter().find(|z| z.id == id).unwrap();
    let t = Instant::now();
    while zad().p < 2.0 && t.elapsed() < Duration::from_secs(30) {
        std::thread::sleep(Duration::from_millis(50));
    }
    kolejka().pauza(id);
    std::thread::sleep(Duration::from_millis(400));
    let a = zad();
    std::thread::sleep(Duration::from_millis(1200));
    let b = zad();
    println!("{:?} {} {}", a.stan, a.p, b.p);
    assert_eq!(a.stan, Stan::Pauza);
    assert_eq!(a.p, b.p);
    kolejka().wznow(id);
    std::thread::sleep(Duration::from_millis(1500));
    let c = zad();
    println!("{:?} {}", c.stan, c.p);
    assert!(c.p >= b.p && c.stan == Stan::Trwa);
    kolejka().usun(id);
    std::thread::sleep(Duration::from_millis(500));
    assert!(std::fs::read_dir(k.join("wynik-pauza")).unwrap().next().is_none(), "został niedokończony plik");
}

/// Ten sam dokument w czterech formatach: DOKUMENT=/katalog/nazwa, bez rozszerzenia.
#[test]
#[ignore]
fn dokumenty_z_dysku() {
    let k = PathBuf::from(std::env::var("DOKUMENT").expect("ustaw DOKUMENT"));
    for e in ["docx", "odt", "rtf", "doc"] {
        let d = crate::dokumenty::czytaj(&k.with_extension(e)).unwrap();
        println!("== {e}: {} bloków", d.b.len());
        for b in d.b.iter().take(26) {
            let t: String = b.x.chars().take(70).collect();
            println!("{:4} {:?} {t} {:?} {} {}", b.k, b.nr, b.f, if b.r.is_empty() { String::new() } else { format!("{:?}", b.r) }, b.src.as_ref().map_or(String::new(), |s| format!("obraz {} kB", s.len() / 1000)));
        }
    }
}

/// Pobiera prawdziwe składniki, tak jak przy pierwszym użyciu programu.
#[test]
#[ignore]
fn skladniki_z_sieci() {
    let _ = kat();
    for s in skladniki::brakuje(true) {
        let mut n = 0;
        skladniki::instaluj(s, |b| {
            n = b;
            true
        })
        .unwrap();
        println!("{}: {:.1} MB", s.nazwa, n as f64 / 1e6);
    }
    println!("{}", skladniki::stan());
    assert!(skladniki::brakuje(true).is_empty());
}

#[test]
#[ignore]
fn pliki_okladki() {
    let k = kat();
    let cel = k.join("wynik-okladki");
    for n in ["film1.mp4", "obraz.png"] {
        let b = media::okladka(&k.join(n), &cel).unwrap_or_else(|| panic!("brak okładki: {n}"));
        let o = image::load_from_memory(&b).unwrap();
        assert_eq!((o.width(), o.height()), (320, 220), "{n}");
    }
    // Dźwięk bez okładki i plik, którego nie ma, dają pustą kartę zamiast błędu.
    assert!(media::okladka(&k.join("nagranie.mp3"), &cel).is_none());
    assert!(media::okladka(&k.join("nie-ma.mp4"), &cel).is_none());
}

/// Średnia jasność klatki i głośność tuż przy podanej chwili.
fn probka(p: &Path, t: f64) -> (f64, f64) {
    let ff = |a: &[&str]| std::process::Command::new(skladniki::ffmpeg()).args(["-v", "error", "-ss", &format!("{t:.3}"), "-i"]).arg(p).args(a).output().unwrap().stdout;
    let v = ff(&["-map", "0:v:0?", "-frames:v", "1", "-vf", "scale=8:8", "-pix_fmt", "gray", "-f", "rawvideo", "-"]);
    let a = ff(&["-map", "0:a:0?", "-t", "0.05", "-ac", "1", "-f", "s16le", "-"]);
    let g = a.chunks_exact(2).map(|x| (i16::from_le_bytes([x[0], x[1]]) as f64 / 32768.0).abs()).fold(0.0, f64::max);
    (v.iter().map(|x| *x as f64).sum::<f64>() / v.len().max(1) as f64, g)
}

/// Film, który jaśnieje co klatkę, z dwiema ścieżkami: pierwsza gra tylko w pierwszej połowie, druga tylko w drugiej.
#[test]
#[ignore]
fn pliki_edytor() {
    let k = kat();
    let w = k.join("wynik-edytor");
    let _ = std::fs::create_dir_all(&w);
    let film = k.join("jasnieje.mkv");
    let s = std::process::Command::new(skladniki::ffmpeg())
        .args(["-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=1280x720:r=25:d=24,format=yuv420p,geq=lum='16+N/3':cb=128:cr=128"])
        .args(["-f", "lavfi", "-i", "sine=400:d=24,volume=4,volume=0:enable='gte(t,12)'", "-f", "lavfi", "-i", "sine=900:d=24,volume=4,volume=0:enable='lt(t,12)'"])
        .args(["-map", "0", "-map", "1", "-map", "2", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "10", "-c:a", "aac", "-metadata:s:a:1", "title=Mikrofon"])
        .arg(&film).status().unwrap();
    assert!(s.success());
    assert_eq!(media::info(&film).unwrap().sciezki, ["", "Mikrofon"]);

    let klip = || media::Klip { plik: film.clone(), a: 2.0, b: 22.0, ..Default::default() };
    let eksport = |nazwa: &str, format: &str, klipy: Vec<media::Klip>, sciezki: Vec<media::Klip>| {
        let e = media::Eksport { klipy, sciezki, format: format.into(), szybki: true, plynnie: false, folder: w.clone(), nazwa: nazwa.into(), gpu: false, kadr: None };
        let t = Instant::now();
        let z = czekaj(kolejka().dodaj(Przepis::Eksport(e), nazwa.into(), format.into(), 1.0));
        assert_eq!(z.stan, Stan::Gotowe, "{nazwa}: {}", z.info);
        let p = z.plik.unwrap();
        let i = media::info(&p).unwrap();
        println!("{nazwa}: {:.1} s pracy, {i:?}", t.elapsed().as_secs_f64());
        (p, i)
    };
    let blisko = |a: f64, b: f64, co: &str| assert!((a - b).abs() < 2.5, "{co}: {a:.1} zamiast {b:.1}");

    let (prosto, _) = eksport("prosto", "MP4", vec![klip()], vec![media::Klip { t: 0.0, v: 0.0, ..klip() }]);
    let (tyl, i) = eksport("tyl", "MP4", vec![media::Klip { rv: true, ..klip() }], vec![]);
    assert!((i.czas - 20.0).abs() < 0.1);
    // Punkty po obu stronach szwów między kawałkami.
    for t in [0.02, 3.0, 7.1, 7.3, 10.5, 14.4, 19.9] {
        blisko(probka(&tyl, t).0, probka(&prosto, 19.96 - t).0, &format!("jasność w {t}"));
    }
    assert!(probka(&tyl, 9.8).1 < 0.01 && probka(&tyl, 10.2).1 > 0.1, "dźwięk od tyłu jest przesunięty");

    // Tempo razem z odwróceniem i obrotem.
    let (p, i) = eksport("tempo", "MP4", vec![media::Klip { rv: true, sp: 2.0, ob: 1, fh: true, ..klip() }], vec![]);
    assert_eq!((i.szer, i.wys), (720, 1280));
    assert!((i.czas - 10.0).abs() < 0.1);
    blisko(probka(&p, 2.0).0, probka(&prosto, 16.0).0, "tempo");
    let (_, i) = eksport("wolno", "MP4", vec![media::Klip { sp: 0.25, b: 4.0, ..klip() }], vec![]);
    assert!((i.czas - 8.0).abs() < 0.1);

    // Dźwięk oddzielony: klip milczy, druga ścieżka zaczyna się w piątej sekundzie i kończy po obrazie.
    let (p, i) = eksport("sciezki", "MP4", vec![media::Klip { od: true, b: 6.0, ..klip() }], vec![media::Klip { a: 12.0, b: 15.0, st: 1, t: 2.0, ..klip() }, media::Klip { a: 14.0, b: 18.0, st: 1, t: 4.0, rv: true, ..klip() }]);
    assert!((i.czas - 8.0).abs() < 0.1);
    assert!(probka(&p, 1.9).1 < 0.01 && probka(&p, 2.2).1 > 0.1 && probka(&p, 7.8).1 > 0.1);
    blisko(probka(&p, 7.0).0, 0.0, "czerń po obrazie");

    let (_, i) = eksport("sam", "WAV", vec![], vec![media::Klip { a: 12.0, b: 15.0, st: 1, t: 0.0, ..klip() }]);
    assert!((i.czas - 3.0).abs() < 0.05 && i.wideo.is_none());
    eksport("muzyka", "MP3", vec![klip()], vec![media::Klip { st: 1, t: 1.0, ..klip() }]);

    // Kopie do podglądu.
    let kop = w.join("kopie");
    let z = media::zastepnik(&media::Klip { rv: true, ..klip() }, true, &kop).unwrap();
    let i = media::info(&z).unwrap();
    assert!(i.wys == 480 && (i.czas - 20.0).abs() < 0.1, "{i:?}");
    blisko(probka(&z, 5.0).0, probka(&prosto, 14.96).0, "kopia od tyłu");
    let z = media::zastepnik(&media::Klip { st: 1, a: 12.0, b: 15.0, ..klip() }, false, &kop).unwrap();
    assert!(probka(&z, 1.0).1 > 0.1);
    let z = media::klatka(&media::Klip { ob: 1, ..klip() }, 24.0, &w, "klatka").unwrap();
    assert_eq!(image::image_dimensions(z).unwrap(), (720, 1280));
    // Pliki robocze nie zostają na dysku.
    let znak = format!("heciek-odtylu-{}-", std::process::id());
    assert!(!std::fs::read_dir(std::env::temp_dir()).unwrap().flatten().any(|f| f.file_name().to_string_lossy().starts_with(&znak)));
}

/// Gotowe ustawienia eksportu: wymiary, kadrowanie i limit rozmiaru.
#[test]
#[ignore]
fn pliki_gotowe_ustawienia() {
    let k = kat();
    let w = k.join("wynik-gotowe");
    let _ = std::fs::create_dir_all(&w);
    // Lewa połowa czarna, prawa biała, a całość zaszumiona, żeby trudno się pakowała.
    let film = k.join("polowy.mkv");
    let s = std::process::Command::new(skladniki::ffmpeg())
        .args(["-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=1280x720:r=50:d=12,drawbox=x=640:w=640:h=720:c=white:t=fill,noise=alls=40:allf=t,format=yuv420p", "-f", "lavfi", "-i", "anoisesrc=d=12"])
        .args(["-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-c:a", "aac"]).arg(&film).status().unwrap();
    assert!(s.success());
    let klip = || media::Klip { plik: film.clone(), a: 0.0, b: 12.0, ..Default::default() };
    let eksport = |nazwa: &str, klipy: Vec<media::Klip>, kadr: media::Kadr| {
        let e = media::Eksport { klipy, sciezki: vec![], format: "MP4".into(), szybki: true, plynnie: false, folder: w.clone(), nazwa: nazwa.into(), gpu: false, kadr: Some(kadr) };
        let z = czekaj(kolejka().dodaj(Przepis::Eksport(e), nazwa.into(), "MP4".into(), 1.0));
        println!("{nazwa}: {:?} {:.2} MB {}", z.stan, z.mb, z.info);
        z
    };
    // Jasność w punkcie podanym w ułamkach szerokości i wysokości.
    let punkt = |z: &Zadanie, x: f64, y: f64| {
        let o = std::process::Command::new(skladniki::ffmpeg()).args(["-v", "error", "-ss", "1", "-i"]).arg(z.plik.as_ref().unwrap())
            .args(["-frames:v", "1", "-vf", &format!("crop=16:16:iw*{x}-8:ih*{y}-8,scale=1:1:flags=area"), "-pix_fmt", "gray", "-f", "rawvideo", "-"]).output().unwrap();
        o.stdout[0]
    };
    let tiktok = |tryb| media::Kadr { x: 9, y: 16, min: 1080, maks: 1080, tryb, limit: 287.0, jakosc: 1 };
    let krotki = || media::Klip { b: 2.0, ..klip() };
    for (tryb, lewy_gora, prawy_gora) in [(0, 0..60, 190..=255), (1, 0..60, 150..=255), (2, 0..25, 0..=25)] {
        let z = eksport(&format!("tiktok{tryb}"), vec![krotki(), media::Klip { ob: 2, ..krotki() }], tiktok(tryb));
        let i = media::info(z.plik.as_ref().unwrap()).unwrap();
        assert_eq!((i.szer, i.wys), (1080, 1920));
        assert!((i.czas - 4.0).abs() < 0.1, "{}", i.czas);
        let (a, b, c) = (punkt(&z, 0.1, 0.1), punkt(&z, 0.9, 0.1), punkt(&z, 0.9, 0.5));
        assert!(lewy_gora.contains(&a) && prawy_gora.contains(&b) && c > 190, "tryb {tryb}: {a} {b} {c}");
    }
    let z = eksport("youtube", vec![krotki()], media::Kadr { x: 16, y: 9, min: 720, maks: 2160, tryb: 1, limit: 0.0, jakosc: 2 });
    assert_eq!(media::info(z.plik.as_ref().unwrap()).unwrap().szer, 1280);
    let z = eksport("discord", vec![klip()], media::Kadr { maks: 480, limit: 1.0, ..Default::default() });
    let i = media::info(z.plik.as_ref().unwrap()).unwrap();
    assert!(z.mb <= 1.0 && z.mb > 0.5 && i.wys == 480 && (i.czas - 12.0).abs() < 0.1 && i.kl < 26.0, "{} {i:?}", z.mb);
    let z = eksport("za-dlugi", vec![klip()], media::Kadr { maks: 360, limit: 0.1, ..Default::default() });
    assert!(z.stan == Stan::Blad && z.info.contains("za długi"));
}

/// Lista pod adresem z LISTA, na przykład kanał RSS z filmami. Potrzebuje też yt-dlp i Deno w `skladniki/`.
#[test]
#[ignore]
fn listy_pobieranie() {
    let k = kat();
    let w = k.join("wynik-listy");
    let _ = std::fs::remove_dir_all(&w);
    crate::listy::start(w.join("pobrane.txt"));
    let url = std::env::var("LISTA").expect("ustaw LISTA");
    let sprawdz = |ile| crate::pobieranie::sprawdz(&url, "", ile, false).unwrap();
    assert_eq!(sprawdz(2)["wpisy"].as_array().unwrap().len(), 2);
    let j = sprawdz(0);
    let wpisy: Vec<_> = j["wpisy"].as_array().unwrap().iter().map(|x| serde_json::json!({"url": x["url"], "t": x["t"], "nr": x["nr"]})).collect();
    let ile = wpisy.len();
    let zadanie = |x: serde_json::Value| {
        let mut p = serde_json::json!({"typ": "pobieranie", "url": url, "rodzaj": "wideo", "selektor": j["wideo"][2]["sel"], "kontener": "mp4", "folder": w});
        p.as_object_mut().unwrap().extend(x.as_object().unwrap().clone());
        czekaj(kolejka().dodaj(serde_json::from_value(p).unwrap(), "próba".into(), "1080p".into(), 0.0))
    };
    for (nazwy, rodzaj) in [("numer", "wideo"), ("tytul", "wideo"), ("data", "dzwiek")] {
        let mut x = serde_json::json!({"wpisy": wpisy, "nazwy": nazwy, "podfolder": [j["tytul"], nazwy], "rodzaj": rodzaj});
        if rodzaj == "dzwiek" {
            x["selektor"] = "ba/b".into();
            x["kontener"] = "mp3".into();
        }
        let z = zadanie(x);
        let l: Vec<_> = std::fs::read_dir(z.plik.as_ref().unwrap_or(&w)).unwrap().map(|e| e.unwrap().file_name()).collect();
        println!("{nazwy}: {:?} {:?} {:.1} MB {} {l:?}", z.stan, z.lz, z.mb, z.info);
        assert_eq!(z.stan, Stan::Gotowe);
        // Na liście próbnej jeden adres celowo nie działa.
        assert_eq!(z.lz, Some((ile - 1, ile)));
        assert_eq!(l.len(), ile - 1);
    }
    let j = sprawdz(0);
    assert_eq!(j["wpisy"].as_array().unwrap().iter().filter(|x| x["mamw"] == true && x["mamd"] == true).count(), ile - 1);
    let film = &j["wpisy"][0]["url"];
    let z = zadanie(serde_json::json!({"url": film, "od": 7.5, "do": 12.0}));
    let i = media::info(z.plik.as_ref().expect(&z.info)).unwrap();
    println!("fragment: {:?} {:.2} s {}", z.plik, i.czas, z.info);
    assert!((i.czas - 4.5).abs() < 0.2);
}
