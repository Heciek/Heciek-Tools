//! Łączenie, dzielenie i zmniejszanie plików PDF. Oryginał zawsze zostaje bez zmian.
use crate::pobieranie::wolna;
use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, GrayImage, RgbImage};
use lopdf::{Dictionary, Document, Object, ObjectId, SaveOptions, Stream};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};

type Wynik<T> = Result<T, String>;

#[derive(Serialize, Debug)]
pub struct Zapisane {
    pub pliki: Vec<PathBuf>,
    pub przed: u64,
    pub po: u64,
    /// Zmniejszanie nic nie dało, więc nowy plik nie powstał.
    pub bez_zmian: bool,
}

fn otworz(p: &Path) -> Wynik<Document> {
    let n = p.file_name().unwrap_or_default().to_string_lossy();
    if !p.is_file() {
        return Err(format!("Nie ma już pliku {n}"));
    }
    let d = Document::load(p).map_err(|e| {
        let e = format!("{e:?}").to_lowercase();
        if e.contains("password") || e.contains("decrypt") || e.contains("encrypt") { format!("Plik {n} jest chroniony hasłem") } else { format!("Nie udało się odczytać pliku {n}") }
    })?;
    if d.is_encrypted() {
        return Err(format!("Plik {n} jest chroniony hasłem"));
    }
    if d.get_pages().is_empty() {
        return Err(format!("W pliku {n} nie ma stron"));
    }
    Ok(d)
}

pub fn ile_stron(p: &Path) -> Wynik<usize> {
    Ok(otworz(p)?.get_pages().len())
}

/* ---------- składanie nowego pliku ze stron ---------- */

/// Nowy dokument, do którego dokłada się strony z innych.
struct Zlozony {
    d: Document,
    drzewo: ObjectId,
    strony: Vec<Object>,
}

/// To, co strona może dziedziczyć po gałęzi drzewa. W nowym drzewie musi mieć to u siebie.
const DZIEDZICZONE: [&[u8]; 4] = [b"Resources", b"MediaBox", b"CropBox", b"Rotate"];

impl Zlozony {
    fn nowy() -> Self {
        let mut d = Document::with_version("1.7");
        let drzewo = d.new_object_id();
        Self { d, drzewo, strony: vec![] }
    }

    /// Kopiuje strony razem ze wszystkim, z czego korzystają. Odnośniki do stron, których nie bierzemy, znikają.
    fn dodaj(&mut self, z: &Document, strony: &[ObjectId]) {
        let wszystkie: HashSet<ObjectId> = z.get_pages().into_values().collect();
        let mut nowe: HashMap<ObjectId, ObjectId> = HashMap::new();
        let mut kolejka: Vec<ObjectId> = vec![];
        let mut wziete = HashSet::new();
        for &s in strony {
            // Ta sama strona wybrana dwa razy dostaje drugą kopię.
            let id = self.d.new_object_id();
            if wziete.insert(s) {
                nowe.insert(s, id);
            }
            self.strony.push(Object::Reference(id));
        }
        let pierwsza = self.strony.len() - strony.len();
        for (i, &s) in strony.iter().enumerate() {
            let Ok(slownik) = z.get_dictionary(s) else { continue };
            let mut w = Dictionary::new();
            for (k, v) in slownik.iter() {
                // Struktura dla czytników ekranu odwołuje się do całego dokumentu, więc bez niego nie ma sensu.
                if !matches!(k.as_slice(), b"Parent" | b"StructParents" | b"B") {
                    w.set(k.clone(), v.clone());
                }
            }
            for k in DZIEDZICZONE {
                if !w.has(k) {
                    if let Some(v) = odziedziczone(z, s, k) {
                        w.set(k, v);
                    }
                }
            }
            let mut o = Object::Dictionary(w);
            self.przepisz(&mut o, &wszystkie, &mut nowe, &mut kolejka);
            if let Object::Dictionary(w) = &mut o {
                w.set("Parent", Object::Reference(self.drzewo));
            }
            if let Object::Reference(id) = self.strony[pierwsza + i] {
                self.d.objects.insert(id, o);
            }
        }
        while let Some(stare) = kolejka.pop() {
            let mut o = z.get_object(stare).cloned().unwrap_or(Object::Null);
            self.przepisz(&mut o, &wszystkie, &mut nowe, &mut kolejka);
            self.d.objects.insert(nowe[&stare], o);
        }
    }

    /// Zamienia numery obiektów na nowe i dopisuje do kolejki te, których jeszcze nie skopiowano.
    fn przepisz(&mut self, o: &mut Object, strony: &HashSet<ObjectId>, nowe: &mut HashMap<ObjectId, ObjectId>, kolejka: &mut Vec<ObjectId>) {
        match o {
            Object::Reference(id) => {
                if let Some(n) = nowe.get(id) {
                    *id = *n;
                } else if strony.contains(id) {
                    *o = Object::Null;
                } else {
                    let n = self.d.new_object_id();
                    nowe.insert(*id, n);
                    kolejka.push(*id);
                    *id = n;
                }
            }
            Object::Array(l) => l.iter_mut().for_each(|x| self.przepisz(x, strony, nowe, kolejka)),
            Object::Dictionary(d) => d.iter_mut().for_each(|(_, x)| self.przepisz(x, strony, nowe, kolejka)),
            Object::Stream(s) => s.dict.iter_mut().for_each(|(_, x)| self.przepisz(x, strony, nowe, kolejka)),
            _ => {}
        }
    }

    fn zapisz(mut self, cel: &Path) -> Wynik<u64> {
        let mut t = Dictionary::new();
        t.set("Type", Object::Name(b"Pages".to_vec()));
        t.set("Count", Object::Integer(self.strony.len() as i64));
        t.set("Kids", Object::Array(self.strony));
        self.d.objects.insert(self.drzewo, Object::Dictionary(t));
        let mut k = Dictionary::new();
        k.set("Type", Object::Name(b"Catalog".to_vec()));
        k.set("Pages", Object::Reference(self.drzewo));
        let k = self.d.add_object(k);
        self.d.trailer.set("Root", k);
        zapisz(&mut self.d, cel)
    }
}

fn odziedziczone(d: &Document, strona: ObjectId, klucz: &[u8]) -> Option<Object> {
    let mut id = strona;
    for _ in 0..40 {
        let s = d.get_dictionary(id).ok()?;
        if let Ok(v) = s.get(klucz) {
            return Some(v.clone());
        }
        id = s.get(b"Parent").and_then(Object::as_reference).ok()?;
    }
    None
}

/// Najpierw obok, potem pod właściwą nazwą. Przerwany zapis nie zostawi połowy pliku.
fn zapisz(d: &mut Document, cel: &Path) -> Wynik<u64> {
    let tmp = cel.with_extension("tworzony.pdf");
    let w = (|| {
        let mut f = std::io::BufWriter::new(std::fs::File::create(&tmp)?);
        d.save_with_options(&mut f, SaveOptions::builder().use_object_streams(true).use_xref_streams(true).compression_level(9).build()).map_err(std::io::Error::other)?;
        std::io::Write::flush(&mut f)?;
        drop(f);
        std::fs::rename(&tmp, cel)?;
        Ok(std::fs::metadata(cel)?.len())
    })();
    w.map_err(|_: std::io::Error| {
        let _ = std::fs::remove_file(&tmp);
        "Nie można zapisać pliku w tym folderze".to_string()
    })
}

fn waga(p: &Path) -> u64 {
    std::fs::metadata(p).map_or(0, |m| m.len())
}

fn obok(p: &Path, folder: Option<&Path>, dopisek: &str) -> PathBuf {
    let k = folder.unwrap_or_else(|| p.parent().unwrap_or(Path::new(".")));
    wolna(k.join(format!("{}{dopisek}.pdf", p.file_stem().unwrap_or_default().to_string_lossy())))
}

/* ---------- łączenie i dzielenie ---------- */

pub fn polacz(pliki: &[PathBuf], folder: Option<&Path>) -> Wynik<Zapisane> {
    if pliki.len() < 2 {
        return Err("Dodaj co najmniej dwa pliki".into());
    }
    let mut z = Zlozony::nowy();
    for p in pliki {
        let d = otworz(p)?;
        let s: Vec<ObjectId> = d.get_pages().into_values().collect();
        z.dodaj(&d, &s);
    }
    let cel = obok(&pliki[0], folder, &crate::jezyk::t(" połączone"));
    let po = z.zapisz(&cel)?;
    Ok(Zapisane { pliki: vec![cel], przed: pliki.iter().map(|p| waga(p)).sum(), po, bez_zmian: false })
}

/// Każda grupa numerów stron to jeden nowy plik.
pub fn podziel(plik: &Path, grupy: &[Vec<u32>], folder: Option<&Path>) -> Wynik<Zapisane> {
    let d = otworz(plik)?;
    let strony = d.get_pages();
    if grupy.is_empty() || grupy.iter().any(|g| g.is_empty()) {
        return Err("Wybierz co najmniej jedną stronę".into());
    }
    if let Some(n) = grupy.iter().flatten().find(|n| !strony.contains_key(n)) {
        return Err(format!("W tym pliku nie ma strony {n}"));
    }
    // Wiele części trafia do własnego folderu, żeby nie zasypać tego, w którym leży oryginał.
    let baza = folder.unwrap_or_else(|| plik.parent().unwrap_or(Path::new("."))).to_path_buf();
    let nazwa = plik.file_stem().unwrap_or_default().to_string_lossy().to_string();
    let kat = if grupy.len() > 1 { wolny_folder(baza.join(format!("{nazwa} podzielone"))) } else { baza };
    std::fs::create_dir_all(&kat).map_err(|_| "Nie można utworzyć folderu zapisu".to_string())?;
    let mut w = Zapisane { pliki: vec![], przed: waga(plik), po: 0, bez_zmian: false };
    for g in grupy {
        let mut z = Zlozony::nowy();
        z.dodaj(&d, &g.iter().map(|n| strony[n]).collect::<Vec<_>>());
        let opis = match (g[0], g[g.len() - 1]) {
            (a, b) if a == b && g.len() == 1 => format!("strona {a}"),
            (a, b) if b > a && (b - a) as usize == g.len() - 1 => format!("strony {a}-{b}"),
            _ => "wybrane strony".into(),
        };
        let cel = wolna(kat.join(format!("{nazwa} {opis}.pdf")));
        w.po += z.zapisz(&cel)?;
        w.pliki.push(cel);
    }
    Ok(w)
}

fn wolny_folder(p: PathBuf) -> PathBuf {
    if !p.exists() {
        return p;
    }
    let n = p.file_name().unwrap_or_default().to_string_lossy().to_string();
    (1..).map(|i| p.with_file_name(format!("{n} ({i})"))).find(|q| !q.exists()).unwrap()
}

/* ---------- zmniejszanie ---------- */

/// Punktów na cal i jakość JPG dla poziomów: lekko, zalecane, najmniejszy.
const POZIOMY: [(f64, u8); 3] = [(220.0, 85), (150.0, 74), (96.0, 58)];

pub fn zmniejsz(plik: &Path, poziom: usize, folder: Option<&Path>, mut krok: impl FnMut(f64) -> bool) -> Wynik<Zapisane> {
    let mut d = otworz(plik)?;
    let przed = waga(plik);
    let (dpi, jakosc) = POZIOMY[poziom.min(2)];
    let obrazy = obrazy_i_ich_miejsce(&d);
    let n = obrazy.len().max(1) as f64;
    for (i, (id, cale)) in obrazy.into_iter().enumerate() {
        if !krok(i as f64 / n * 90.0) {
            return Err("przerwane".into());
        }
        if let Some(nowy) = lzejszy_obraz(&d, id, cale * dpi, jakosc) {
            d.objects.insert(id, Object::Stream(nowy));
        }
    }
    // Miniatury stron i dane programów, w których powstał plik, nie są potrzebne do czytania.
    for s in d.get_pages().into_values() {
        if let Ok(s) = d.get_dictionary_mut(s) {
            s.remove(b"Thumb");
            s.remove(b"PieceInfo");
        }
    }
    d.prune_objects();
    d.compress();
    krok(94.0);
    let cel = obok(plik, folder, " mniejszy");
    let po = zapisz(&mut d, &cel)?;
    // Oszczędność mniejsza niż 3% nie jest warta drugiego pliku.
    if po as f64 > przed as f64 * 0.97 {
        let _ = std::fs::remove_file(&cel);
        return Ok(Zapisane { pliki: vec![], przed, po: przed, bez_zmian: true });
    }
    Ok(Zapisane { pliki: vec![cel], przed, po, bez_zmian: false })
}

/// Obrazy z dokumentu i dłuższy bok największej strony, na której leżą, w calach.
/// Obraz nie może być większy od strony, więc taka miara nigdy nie zaniży jego ostrości.
fn obrazy_i_ich_miejsce(d: &Document) -> BTreeMap<ObjectId, f64> {
    let mut w: BTreeMap<ObjectId, f64> = BTreeMap::new();
    for s in d.get_pages().into_values() {
        let ramka = odziedziczone(d, s, b"MediaBox").and_then(|o| liczby(d, &o)).filter(|r| r.len() == 4).unwrap_or_else(|| vec![0.0, 0.0, 595.0, 842.0]);
        let jedn = d.get_dictionary(s).ok().and_then(|x| x.get(b"UserUnit").ok()).and_then(|x| x.as_float().ok()).unwrap_or(1.0) as f64;
        let cale = ((ramka[2] - ramka[0]).abs().max((ramka[3] - ramka[1]).abs()) * jedn / 72.0).clamp(1.0, 200.0);
        let mut byly = HashSet::new();
        if let Some(z) = odziedziczone(d, s, b"Resources") {
            zasoby(d, &z, cale, &mut byly, &mut w, 0);
        }
    }
    w
}

fn zasoby(d: &Document, z: &Object, cale: f64, byly: &mut HashSet<ObjectId>, w: &mut BTreeMap<ObjectId, f64>, gleb: u8) {
    let Some(x) = slownik(d, z).and_then(|z| z.get(b"XObject").ok()).and_then(|x| slownik(d, x)) else { return };
    for (_, o) in x.iter() {
        let Ok(id) = o.as_reference() else { continue };
        if gleb > 8 || !byly.insert(id) {
            continue;
        }
        let Ok(s) = d.get_object(id).and_then(Object::as_stream) else { continue };
        match s.dict.get(b"Subtype").and_then(Object::as_name) {
            Ok(b"Image") => {
                let c = w.entry(id).or_insert(cale);
                *c = c.max(cale);
            }
            Ok(b"Form") => {
                if let Ok(z) = s.dict.get(b"Resources") {
                    zasoby(d, z, cale, byly, w, gleb + 1);
                }
            }
            _ => {}
        }
    }
}

fn slownik<'a>(d: &'a Document, o: &'a Object) -> Option<&'a Dictionary> {
    d.dereference(o).ok()?.1.as_dict().ok()
}

fn liczby(d: &Document, o: &Object) -> Option<Vec<f64>> {
    d.dereference(o).ok()?.1.as_array().ok()?.iter().map(|x| d.dereference(x).ok()?.1.as_float().ok().map(|v| v as f64)).collect()
}

/// Ile składowych ma kolor. `None` dla przestrzeni, których nie da się bezpiecznie zapisać jako zwykły JPG.
fn skladowe(d: &Document, o: &Object) -> Option<usize> {
    match d.dereference(o).ok()?.1 {
        Object::Name(n) => match n.as_slice() {
            b"DeviceRGB" | b"RGB" => Some(3),
            b"DeviceGray" | b"G" => Some(1),
            _ => None,
        },
        Object::Array(l) => {
            let nazwa = d.dereference(l.first()?).ok()?.1.as_name().ok()?;
            match nazwa {
                b"CalRGB" => Some(3),
                b"CalGray" => Some(1),
                b"ICCBased" => match d.dereference(l.get(1)?).ok()?.1.as_stream().ok()?.dict.get(b"N").and_then(Object::as_i64).ok()? {
                    3 => Some(3),
                    1 => Some(1),
                    _ => None,
                },
                _ => None,
            }
        }
        _ => None,
    }
}

/// Ten sam obraz zapisany oszczędniej albo `None`, gdy nic by to nie dało lub mogłoby go zepsuć.
fn lzejszy_obraz(d: &Document, id: ObjectId, bok: f64, jakosc: u8) -> Option<Stream> {
    let s = d.get_object(id).and_then(Object::as_stream).ok()?;
    let liczba = |k: &[u8]| s.dict.get(k).ok().and_then(|o| d.dereference(o).ok()).and_then(|o| o.1.as_i64().ok());
    let maska = s.dict.get(b"ImageMask").and_then(Object::as_bool).unwrap_or(false);
    // Maska koloru działa tylko na dokładnych wartościach, a JPG je zmienia.
    let kolor_maski = s.dict.get(b"Mask").ok().and_then(|o| d.dereference(o).ok()).is_some_and(|o| o.1.as_array().is_ok());
    if maska || kolor_maski || liczba(b"BitsPerComponent") != Some(8) || s.content.len() < 12_000 {
        return None;
    }
    let (sz, wy) = (u32::try_from(liczba(b"Width")?).ok()?, u32::try_from(liczba(b"Height")?).ok()?);
    if sz < 16 || wy < 16 || sz as u64 * wy as u64 > 120_000_000 {
        return None;
    }
    let n = skladowe(d, s.dict.get(b"ColorSpace").ok()?)?;
    let filtry: Vec<Vec<u8>> = match d.dereference(s.dict.get(b"Filter").ok()?).ok()?.1 {
        Object::Name(f) => vec![f.clone()],
        Object::Array(l) => l.iter().filter_map(|f| d.dereference(f).ok()?.1.as_name().ok().map(<[u8]>::to_vec)).collect(),
        _ => return None,
    };
    let filtry: Vec<&[u8]> = filtry.iter().map(Vec::as_slice).collect();
    let obraz = match filtry.as_slice() {
        [b"DCTDecode"] => {
            let o = image::load_from_memory_with_format(&s.content, image::ImageFormat::Jpeg).ok()?;
            let k = o.color().channel_count() as usize;
            (k == n && (o.width(), o.height()) == (sz, wy)).then_some(o)?
        }
        [b"FlateDecode"] | [b"LZWDecode"] => {
            let mut b = s.decompressed_content().ok()?;
            let ile = sz as usize * wy as usize * n;
            if b.len() < ile {
                return None;
            }
            b.truncate(ile);
            if n == 3 { DynamicImage::ImageRgb8(RgbImage::from_raw(sz, wy, b)?) } else { DynamicImage::ImageLuma8(GrayImage::from_raw(sz, wy, b)?) }
        }
        _ => return None,
    };
    let k = bok / sz.max(wy) as f64;
    // Zmniejszenie o kilka procent tylko by rozmyło obraz.
    let obraz = if k < 0.9 { obraz.resize_exact(((sz as f64 * k).round() as u32).max(8), ((wy as f64 * k).round() as u32).max(8), image::imageops::FilterType::CatmullRom) } else { obraz };
    let mut b = vec![];
    obraz.write_with_encoder(JpegEncoder::new_with_quality(&mut b, jakosc)).ok()?;
    if b.len() as f64 > s.content.len() as f64 * 0.9 {
        return None;
    }
    let mut slownik = s.dict.clone();
    slownik.remove(b"DecodeParms");
    slownik.set("Filter", Object::Name(b"DCTDecode".to_vec()));
    slownik.set("Width", Object::Integer(obraz.width() as i64));
    slownik.set("Height", Object::Integer(obraz.height() as i64));
    Some(Stream::new(slownik, b).with_compression(false))
}

#[cfg(test)]
mod testy {
    use super::*;

    fn kat(n: &str) -> PathBuf {
        let k = std::env::temp_dir().join(format!("heciek-pdf-{n}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&k);
        std::fs::create_dir_all(&k).unwrap();
        k
    }

    /// Plik, w którym rozmiar strony jest tylko w drzewie, a każda strona ma odnośnik do pierwszej.
    fn probny(p: &Path, stron: usize, znak: &str, obraz: bool) {
        let mut d = Document::with_version("1.5");
        let drzewo = d.new_object_id();
        let id: Vec<ObjectId> = (0..stron).map(|_| d.new_object_id()).collect();
        let mut x = Dictionary::new();
        if obraz {
            let (w, h) = (1600u32, 1200u32);
            let b: Vec<u8> = (0..w * h).flat_map(|i| { let (a, b) = (i % w, i / w); [(a / 7) as u8, (b / 5) as u8, ((a * b) >> 9) as u8] }).collect();
            let mut s = Dictionary::new();
            for (k, v) in [("Type", Object::Name(b"XObject".to_vec())), ("Subtype", Object::Name(b"Image".to_vec())), ("ColorSpace", Object::Name(b"DeviceRGB".to_vec())), ("Width", 1600.into()), ("Height", 1200.into()), ("BitsPerComponent", 8.into())] {
                s.set(k, v);
            }
            let mut s = Stream::new(s, b);
            s.compress().unwrap();
            let o = d.add_object(s);
            x.set("O", o);
        }
        for (i, s) in id.iter().enumerate() {
            let t = d.add_object(Stream::new(Dictionary::new(), format!("% {znak}{}\n{}", i + 1, if obraz { "q 400 0 0 300 50 50 cm /O Do Q" } else { "" }).into_bytes()));
            let mut l = Dictionary::new();
            l.set("Type", Object::Name(b"Annot".to_vec()));
            l.set("Subtype", Object::Name(b"Link".to_vec()));
            l.set("Dest", Object::Array(vec![id[0].into(), Object::Name(b"Fit".to_vec())]));
            let l = d.add_object(l);
            let mut w = Dictionary::new();
            w.set("Type", Object::Name(b"Page".to_vec()));
            w.set("Parent", drzewo);
            w.set("Contents", t);
            w.set("Annots", Object::Array(vec![l.into()]));
            d.objects.insert(*s, w.into());
        }
        let mut z = Dictionary::new();
        z.set("XObject", x);
        let mut t = Dictionary::new();
        t.set("Type", Object::Name(b"Pages".to_vec()));
        t.set("Count", stron as i64);
        t.set("Kids", Object::Array(id.into_iter().map(Object::from).collect()));
        t.set("MediaBox", Object::Array([0, 0, 500, 700].map(Object::from).to_vec()));
        t.set("Resources", z);
        d.objects.insert(drzewo, t.into());
        let mut k = Dictionary::new();
        k.set("Type", Object::Name(b"Catalog".to_vec()));
        k.set("Pages", drzewo);
        let k = d.add_object(k);
        d.trailer.set("Root", k);
        d.save(p).unwrap();
    }

    fn znaki(p: &Path) -> Vec<String> {
        let d = Document::load(p).unwrap();
        d.get_pages().into_values().map(|s| String::from_utf8_lossy(&d.get_page_content(s)).trim().trim_start_matches("% ").lines().next().unwrap_or("").to_string()).collect()
    }

    #[test]
    fn laczy_w_kolejnosci_i_zachowuje_rozmiar_stron() {
        let k = kat("lacz");
        probny(&k.join("a.pdf"), 2, "A", false);
        probny(&k.join("b.pdf"), 1, "B", false);
        let w = polacz(&[k.join("b.pdf"), k.join("a.pdf"), k.join("b.pdf")], None).unwrap();
        assert_eq!(znaki(&w.pliki[0]), ["B1", "A1", "A2", "B1"]);
        assert_eq!(w.pliki[0].file_name().unwrap(), "b połączone.pdf");
        let d = Document::load(&w.pliki[0]).unwrap();
        for s in d.get_pages().into_values() {
            assert_eq!(liczby(&d, d.get_dictionary(s).unwrap().get(b"MediaBox").unwrap()).unwrap(), [0.0, 0.0, 500.0, 700.0]);
        }
        assert!(polacz(&[k.join("a.pdf")], None).is_err());
        let _ = std::fs::remove_dir_all(k);
    }

    #[test]
    fn dzieli_na_wybrane_strony() {
        let k = kat("dziel");
        probny(&k.join("a.pdf"), 5, "A", false);
        let w = podziel(&k.join("a.pdf"), &[vec![4, 2]], None).unwrap();
        assert_eq!(znaki(&w.pliki[0]), ["A4", "A2"]);
        let w = podziel(&k.join("a.pdf"), &[vec![1, 2], vec![3, 4], vec![5]], None).unwrap();
        assert_eq!(w.pliki.iter().map(|p| p.file_name().unwrap().to_string_lossy().to_string()).collect::<Vec<_>>(), ["a strony 1-2.pdf", "a strony 3-4.pdf", "a strona 5.pdf"]);
        assert_eq!(znaki(&w.pliki[1]), ["A3", "A4"]);
        // Odnośnik do strony, której tu nie ma, nie wciąga jej treści do pliku.
        assert!(Document::load(&w.pliki[1]).unwrap().objects.len() < 14);
        assert!(podziel(&k.join("a.pdf"), &[vec![6]], None).is_err());
        let _ = std::fs::remove_dir_all(k);
    }

    #[test]
    fn zmniejsza_obrazy_a_oryginal_zostawia() {
        let k = kat("mniej");
        let p = k.join("a.pdf");
        probny(&p, 2, "A", true);
        let przed = std::fs::read(&p).unwrap();
        let w = zmniejsz(&p, 1, None, |_| true).unwrap();
        assert!(!w.bez_zmian && w.po * 3 < w.przed, "{w:?}");
        assert_eq!(std::fs::read(&p).unwrap(), przed);
        assert_eq!(znaki(&w.pliki[0]), ["A1", "A2"]);
        // Drugi raz nie ma już czego zmniejszać.
        assert!(zmniejsz(&w.pliki[0], 1, None, |_| true).unwrap().bez_zmian);
        let _ = std::fs::remove_dir_all(k);
    }

    #[test]
    fn zly_plik_daje_zrozumialy_blad() {
        let k = kat("zly");
        std::fs::write(k.join("a.pdf"), b"to nie jest pdf").unwrap();
        assert!(ile_stron(&k.join("a.pdf")).unwrap_err().starts_with("Nie udało się odczytać"));
        assert!(ile_stron(&k.join("b.pdf")).unwrap_err().starts_with("Nie ma już"));
        let _ = std::fs::remove_dir_all(k);
    }

    /// Każdy PDF z katalogu PLIKI: połączenie z samym sobą, pierwsza strona osobno i zmniejszenie. Wyniki trafiają do `wynik-pdf`.
    #[test]
    #[ignore]
    fn pliki_pdf() {
        let k = PathBuf::from(std::env::var("PLIKI").expect("ustaw PLIKI"));
        let cel = k.join("wynik-pdf");
        let _ = std::fs::remove_dir_all(&cel);
        std::fs::create_dir_all(&cel).unwrap();
        for p in std::fs::read_dir(&k).unwrap().flatten().map(|w| w.path()).filter(|p| p.extension().is_some_and(|e| e == "pdf")) {
            let n = ile_stron(&p).unwrap();
            let w = polacz(&[p.clone(), p.clone()], Some(&cel)).unwrap();
            assert_eq!(ile_stron(&w.pliki[0]).unwrap(), n * 2, "{p:?}");
            podziel(&p, &[vec![1]], Some(&cel)).unwrap();
            if let Err(b) = zmniejsz(&p, 1, Some(&cel), |_| true) {
                println!("{p:?}: {b}");
            }
        }
    }
}
