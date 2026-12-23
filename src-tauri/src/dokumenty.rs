//! Odczyt dokumentów: DOCX, DOC, ODT, RTF, TXT i Markdown. PDF rysuje interfejs.
use base64::Engine;
use quick_xml::events::{BytesStart, Event};
use quick_xml::Reader;
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Cursor, Read};
use std::path::Path;

/// Jeden akapit, nagłówek, punkt listy, tabela albo obraz.
#[derive(Serialize, Default, Debug, Clone)]
pub struct Blok {
    pub k: &'static str,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub x: String,
    /// Wyróżnienia: od, do (w znakach UTF-16), 1 pogrubienie, 2 kursywa, 4 podkreślenie.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub f: Vec<[u32; 3]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nr: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub r: Vec<Vec<String>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub src: Option<String>,
}

#[derive(Serialize, Debug)]
pub struct Dokument {
    /// Surowy tekst (TXT, MD) albo gotowe bloki.
    pub tekst: Option<String>,
    pub b: Vec<Blok>,
}

const LIMIT: u64 = 80_000_000;

pub fn czytaj(p: &Path) -> Result<Dokument, String> {
    let m = std::fs::metadata(p).map_err(|_| "Nie znaleziono tego pliku".to_string())?;
    if m.len() > LIMIT {
        return Err("Ten plik jest za duży do otwarcia".into());
    }
    let b = std::fs::read(p).map_err(|_| "Nie można otworzyć tego pliku. Może być zajęty przez inny program".to_string())?;
    let e = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let bl = |b: Vec<Blok>| if b.is_empty() { Err("Ten dokument jest pusty".to_string()) } else { Ok(Dokument { tekst: None, b }) };
    // Bywa, że plik DOC jest w środku plikiem RTF albo DOCX, więc patrzymy też na początek pliku.
    match e.as_str() {
        _ if b.starts_with(b"{\\rtf") => bl(rtf(&b)),
        "docx" | "doc" if b.starts_with(b"PK") => bl(docx(&b)?),
        "doc" if b.starts_with(&[0xD0, 0xCF, 0x11, 0xE0]) => bl(doc(&b)?),
        "odt" => bl(odt(&b)?),
        "doc" | "docx" => Err("Ten plik jest uszkodzony albo zaszyfrowany".into()),
        _ => Ok(Dokument { tekst: Some(tekst(&b)), b: vec![] }),
    }
}

/// Rozpoznaje kodowanie. Starsze polskie pliki bez oznaczenia są zwykle w Windows-1250.
pub fn tekst(b: &[u8]) -> String {
    if let Some((e, n)) = encoding_rs::Encoding::for_bom(b) {
        return e.decode_without_bom_handling(&b[n..]).0.into_owned();
    }
    match std::str::from_utf8(b) {
        Ok(t) => t.to_string(),
        Err(_) => encoding_rs::WINDOWS_1250.decode(b).0.into_owned(),
    }
}

/* ---------- DOCX ---------- */

type Zip<'a> = zip::ZipArchive<Cursor<&'a [u8]>>;

fn z_archiwum(z: &mut Zip, n: &str) -> Option<Vec<u8>> {
    let mut f = z.by_name(n).ok()?;
    let mut b = vec![];
    f.by_ref().take(LIMIT).read_to_end(&mut b).ok()?;
    Some(b)
}

fn atr(e: &BytesStart, n: &str) -> Option<String> {
    e.attributes().flatten().find(|a| a.key.local_name().as_ref() == n.as_bytes()).and_then(|a| a.unescape_value().ok().map(|v| v.into_owned()))
}

/// Encje w tekście, np. &amp;, zamienione na zwykłe znaki.
fn znaki(t: &quick_xml::events::BytesText) -> String {
    t.unescape().map(|x| x.into_owned()).unwrap_or_default()
}

#[derive(Default)]
struct Akapit {
    x: String,
    f: Vec<[u32; 3]>,
    dl: u32,
    styl: String,
    lista: Option<(String, usize)>,
    obrazy: Vec<String>,
}

impl Akapit {
    fn dopisz(&mut self, t: &str, znacznik: u32) {
        let n = t.encode_utf16().count() as u32;
        if n == 0 {
            return;
        }
        if znacznik != 0 {
            match self.f.last_mut() {
                Some(o) if o[1] == self.dl && o[2] == znacznik => o[1] += n,
                _ => self.f.push([self.dl, self.dl + n, znacznik]),
            }
        }
        self.x.push_str(t);
        self.dl += n;
    }
}

fn docx(b: &[u8]) -> Result<Vec<Blok>, String> {
    let zly = |_| "Ten plik jest uszkodzony albo zaszyfrowany".to_string();
    let mut z = zip::ZipArchive::new(Cursor::new(b)).map_err(zly)?;
    let tresc = z_archiwum(&mut z, "word/document.xml").ok_or("To nie jest dokument Word")?;
    let (style, style_list) = z_archiwum(&mut z, "word/styles.xml").map(|s| poziomy(&s)).unwrap_or_default();
    let numery = z_archiwum(&mut z, "word/numbering.xml").map(|s| numeracja(&s)).unwrap_or_default();
    let powiazania = z_archiwum(&mut z, "word/_rels/document.xml.rels").map(|s| relacje(&s)).unwrap_or_default();

    let mut r = Reader::from_reader(tresc.as_slice());
    let mut out: Vec<Blok> = vec![];
    let mut ak = Akapit::default();
    let mut zn = 0u32;
    let (mut w_ppr, mut w_rpr, mut w_t, mut pomin) = (false, false, false, 0u32);
    let mut tab: Vec<Vec<Vec<String>>> = vec![];
    let mut kom = String::new();
    let mut liczn: HashMap<(String, usize), u32> = HashMap::new();
    let mut obr_razem = 0usize;
    let mut buf = vec![];
    loop {
        let ev = r.read_event_into(&mut buf).map_err(|_| "Nie udało się odczytać treści dokumentu".to_string())?;
        let pusty = matches!(ev, Event::Empty(_));
        match ev {
            Event::Start(ref e) | Event::Empty(ref e) => match e.local_name().as_ref() {
                // Usunięty tekst ze śledzenia zmian i zapasowa wersja rysunków nie są treścią.
                b"del" | b"Fallback" | b"instrText" if !pusty => pomin += 1,
                b"p" if pomin == 0 && !pusty => ak = Akapit::default(),
                b"pPr" => w_ppr = !pusty,
                b"rPr" => {
                    w_rpr = !pusty && !w_ppr;
                    if !w_ppr {
                        zn = 0;
                    }
                }
                b"r" => zn = 0,
                b"pStyle" => ak.styl = atr(e, "val").unwrap_or_default(),
                b"ilvl" if w_ppr => ak.lista.get_or_insert_default().1 = atr(e, "val").and_then(|v| v.parse().ok()).unwrap_or(0),
                b"numId" if w_ppr => ak.lista.get_or_insert_default().0 = atr(e, "val").unwrap_or_default(),
                n @ (b"b" | b"i" | b"u") if w_rpr => {
                    if !matches!(atr(e, "val").as_deref(), Some("0" | "false" | "none")) {
                        zn |= match n {
                            b"b" => 1,
                            b"i" => 2,
                            _ => 4,
                        };
                    }
                }
                b"t" => w_t = !pusty,
                b"tab" if !w_ppr && pomin == 0 => ak.dopisz("\t", 0),
                b"br" | b"cr" if pomin == 0 => ak.dopisz(if tab.is_empty() { "\n" } else { " " }, 0),
                b"noBreakHyphen" => ak.dopisz("-", zn),
                b"tbl" => tab.push(vec![]),
                b"tr" => {
                    if let Some(t) = tab.last_mut() {
                        t.push(vec![]);
                    }
                }
                b"tc" => kom.clear(),
                b"blip" if pomin == 0 => {
                    if let Some(c) = atr(e, "embed").and_then(|i| powiazania.get(&i).cloned()) {
                        ak.obrazy.push(c);
                    }
                }
                _ => {}
            },
            Event::Text(ref t) if w_t && pomin == 0 => ak.dopisz(&znaki(t), zn),
            Event::End(ref e) => match e.local_name().as_ref() {
                b"del" | b"Fallback" | b"instrText" => pomin = pomin.saturating_sub(1),
                b"pPr" => w_ppr = false,
                b"rPr" => w_rpr = false,
                b"t" => w_t = false,
                b"p" if pomin == 0 => {
                    let mut a = std::mem::take(&mut ak);
                    if a.lista.is_none() {
                        a.lista = style_list.get(&a.styl).cloned();
                    }
                    if tab.is_empty() {
                        for o in &a.obrazy {
                            if let Some(s) = obraz(&mut z, o, &mut obr_razem) {
                                out.push(Blok { k: "im", src: Some(s), ..Default::default() });
                            }
                        }
                        dodaj_akapit(&mut out, a, &style, &numery, &mut liczn);
                    } else {
                        if !kom.is_empty() && !a.x.is_empty() {
                            kom.push('\n');
                        }
                        kom.push_str(&a.x);
                    }
                }
                b"tc" => {
                    if let Some(w) = tab.last_mut().and_then(|t| t.last_mut()) {
                        w.push(std::mem::take(&mut kom).trim().to_string());
                    }
                }
                b"tbl" => {
                    if let Some(t) = tab.pop() {
                        let t: Vec<Vec<String>> = t.into_iter().filter(|w| w.iter().any(|k| !k.is_empty())).collect();
                        if tab.is_empty() {
                            if !t.is_empty() {
                                out.push(Blok { k: "tb", r: t, ..Default::default() });
                            }
                        } else {
                            kom = t.iter().map(|w| w.join(" ")).collect::<Vec<_>>().join("\n");
                        }
                    }
                }
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    Ok(out)
}

fn dodaj_akapit(out: &mut Vec<Blok>, a: Akapit, style: &HashMap<String, usize>, numery: &HashMap<(String, usize), String>, liczn: &mut HashMap<(String, usize), u32>) {
    if a.x.trim().is_empty() {
        return;
    }
    let poz = style.get(&a.styl).copied();
    if let Some(p) = poz {
        out.push(Blok { k: if p == 0 { "h1" } else if p == 1 { "h2" } else { "h3" }, x: a.x.trim().to_string(), ..Default::default() });
        return;
    }
    if let Some((id, lv)) = a.lista.filter(|l| l.0 != "0" && !l.0.is_empty()) {
        let rodz = numery.get(&(id.clone(), lv)).map_or("bullet", |s| s.as_str());
        let nr = kolejny(rodz, id, lv, liczn);
        out.push(Blok { k: "li", x: a.x, f: a.f, nr, ..Default::default() });
        return;
    }
    out.push(Blok { k: "p", x: a.x, f: a.f, ..Default::default() });
}

/// Numer następnego punktu listy. Wypunktowanie nie ma numeru.
fn kolejny(rodz: &str, id: String, lv: usize, liczn: &mut HashMap<(String, usize), u32>) -> Option<String> {
    if rodz == "bullet" {
        return None;
    }
    for g in lv + 1..9 {
        liczn.remove(&(id.clone(), g));
    }
    let n = liczn.entry((id, lv)).or_insert(0);
    *n += 1;
    Some(match rodz {
        "lowerLetter" => format!("{})", (b'a' + ((*n - 1) % 26) as u8) as char),
        "upperLetter" => format!("{}.", (b'A' + ((*n - 1) % 26) as u8) as char),
        "lowerRoman" => format!("{}.", rzymska(*n).to_lowercase()),
        "upperRoman" => format!("{}.", rzymska(*n)),
        _ => format!("{n}."),
    })
}

fn rzymska(mut n: u32) -> String {
    let mut s = String::new();
    for (v, z) in [(10, "X"), (9, "IX"), (5, "V"), (4, "IV"), (1, "I")] {
        while n >= v {
            s += z;
            n -= v;
        }
    }
    s
}

/// Style akapitów: poziom nagłówka (0 to tytuł lub Nagłówek 1) oraz lista, do której styl należy.
fn poziomy(b: &[u8]) -> (HashMap<String, usize>, HashMap<String, (String, usize)>) {
    let mut m = HashMap::new();
    let mut listy: HashMap<String, (String, usize)> = HashMap::new();
    let (mut id, mut akapitowy) = (String::new(), false);
    let mut r = Reader::from_reader(b);
    let mut buf = vec![];
    while let Ok(e) = r.read_event_into(&mut buf) {
        match e {
            Event::Start(ref e) | Event::Empty(ref e) => match e.local_name().as_ref() {
                b"style" => {
                    id = atr(e, "styleId").unwrap_or_default();
                    akapitowy = atr(e, "type").as_deref() == Some("paragraph");
                }
                b"name" if akapitowy => {
                    let n = atr(e, "val").unwrap_or_default().to_lowercase();
                    if n == "title" {
                        m.insert(id.clone(), 0);
                    } else if let Some(p) = n.strip_prefix("heading ").and_then(|p| p.trim().parse::<usize>().ok()) {
                        m.insert(id.clone(), p.saturating_sub(1).min(2));
                    }
                }
                b"numId" if akapitowy => listy.entry(id.clone()).or_default().0 = atr(e, "val").unwrap_or_default(),
                b"ilvl" if akapitowy => listy.entry(id.clone()).or_default().1 = atr(e, "val").and_then(|v| v.parse().ok()).unwrap_or(0),
                b"outlineLvl" if akapitowy => {
                    if let Some(p) = atr(e, "val").and_then(|v| v.parse::<usize>().ok()).filter(|p| *p < 9) {
                        m.entry(id.clone()).or_insert(p.min(2));
                    }
                }
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    (m, listy)
}

/// Rodzaj numeracji dla każdej listy i każdego jej poziomu.
fn numeracja(b: &[u8]) -> HashMap<(String, usize), String> {
    let mut wz: HashMap<(String, usize), String> = HashMap::new();
    let mut m = HashMap::new();
    let (mut abs, mut lv, mut num) = (String::new(), 0usize, String::new());
    let mut r = Reader::from_reader(b);
    let mut buf = vec![];
    while let Ok(e) = r.read_event_into(&mut buf) {
        match e {
            Event::Start(ref e) | Event::Empty(ref e) => match e.local_name().as_ref() {
                b"abstractNum" => abs = atr(e, "abstractNumId").unwrap_or_default(),
                b"lvl" => lv = atr(e, "ilvl").and_then(|v| v.parse().ok()).unwrap_or(0),
                b"numFmt" => drop(wz.insert((abs.clone(), lv), atr(e, "val").unwrap_or_default())),
                b"num" => num = atr(e, "numId").unwrap_or_default(),
                b"abstractNumId" => {
                    let a = atr(e, "val").unwrap_or_default();
                    for l in 0..9 {
                        if let Some(f) = wz.get(&(a.clone(), l)) {
                            m.insert((num.clone(), l), f.clone());
                        }
                    }
                }
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    m
}

fn relacje(b: &[u8]) -> HashMap<String, String> {
    let mut m = HashMap::new();
    let mut r = Reader::from_reader(b);
    let mut buf = vec![];
    while let Ok(e) = r.read_event_into(&mut buf) {
        match e {
            Event::Start(ref e) | Event::Empty(ref e) if e.local_name().as_ref() == b"Relationship" => {
                if let (Some(i), Some(t)) = (atr(e, "Id"), atr(e, "Target")) {
                    m.insert(i, t);
                }
            }
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    m
}

fn obraz(z: &mut Zip, cel: &str, razem: &mut usize) -> Option<String> {
    let n = cel.strip_prefix('/').map_or_else(|| format!("word/{cel}"), str::to_string);
    let typ = match n.rsplit('.').next()?.to_lowercase().as_str() {
        "png" => "png",
        "jpg" | "jpeg" => "jpeg",
        "gif" => "gif",
        "webp" => "webp",
        "bmp" => "bmp",
        _ => return None,
    };
    let b = z_archiwum(z, &n)?;
    *razem += b.len();
    (*razem < 40_000_000).then(|| format!("data:image/{typ};base64,{}", base64::engine::general_purpose::STANDARD.encode(b)))
}

/* ---------- ODT ---------- */

#[derive(Default)]
struct StyleOdt {
    /// Wyróżnienia: 1 pogrubienie, 2 kursywa, 4 podkreślenie.
    znaki: HashMap<String, u32>,
    rodzic: HashMap<String, String>,
    listy: HashMap<(String, usize), String>,
}

impl StyleOdt {
    fn czytaj(&mut self, b: &[u8]) {
        let (mut styl, mut lista) = (String::new(), String::new());
        let mut r = Reader::from_reader(b);
        let mut buf = vec![];
        while let Ok(e) = r.read_event_into(&mut buf) {
            match e {
                Event::Start(ref e) | Event::Empty(ref e) => match e.local_name().as_ref() {
                    b"style" => {
                        styl = atr(e, "name").unwrap_or_default();
                        if let Some(p) = atr(e, "parent-style-name") {
                            self.rodzic.insert(styl.clone(), p);
                        }
                    }
                    b"text-properties" if !styl.is_empty() => {
                        let z = (atr(e, "font-weight").is_some_and(|v| v == "bold" || v == "600" || v == "700") as u32)
                            | ((atr(e, "font-style").as_deref() == Some("italic")) as u32) << 1
                            | (atr(e, "text-underline-style").is_some_and(|v| v != "none") as u32) << 2;
                        if z != 0 {
                            self.znaki.insert(styl.clone(), z);
                        }
                    }
                    b"list-style" => {
                        lista = atr(e, "name").unwrap_or_default();
                        styl.clear();
                    }
                    n @ (b"list-level-style-number" | b"list-level-style-bullet" | b"list-level-style-image") => {
                        let lv = atr(e, "level").and_then(|v| v.parse::<usize>().ok()).unwrap_or(1).max(1) - 1;
                        let rodz = match (n, atr(e, "num-format").as_deref()) {
                            (b"list-level-style-number", Some("a")) => "lowerLetter",
                            (b"list-level-style-number", Some("A")) => "upperLetter",
                            (b"list-level-style-number", Some("i")) => "lowerRoman",
                            (b"list-level-style-number", Some("I")) => "upperRoman",
                            (b"list-level-style-number", Some(f)) if !f.is_empty() => "decimal",
                            _ => "bullet",
                        };
                        self.listy.insert((lista.clone(), lv), rodz.into());
                    }
                    _ => {}
                },
                Event::Eof => break,
                _ => {}
            }
            buf.clear();
        }
    }

    fn tytul(&self, s: &str) -> bool {
        s == "Title" || self.rodzic.get(s).is_some_and(|p| p == "Title")
    }
}

fn odt(b: &[u8]) -> Result<Vec<Blok>, String> {
    let mut z = zip::ZipArchive::new(Cursor::new(b)).map_err(|_| "Ten plik jest uszkodzony".to_string())?;
    let t = z_archiwum(&mut z, "content.xml").ok_or("To nie jest dokument ODT")?;
    let mut st = StyleOdt::default();
    if let Some(s) = z_archiwum(&mut z, "styles.xml") {
        st.czytaj(&s);
    }
    st.czytaj(&t);
    let mut r = Reader::from_reader(t.as_slice());
    let (mut out, mut wiersze, mut kom): (Vec<Blok>, Vec<Vec<String>>, Option<String>) = Default::default();
    let mut ak = Akapit::default();
    let mut zn: Vec<u32> = vec![];
    // Zagnieżdżone listy bez własnego stylu przejmują styl listy nadrzędnej.
    let mut listy: Vec<String> = vec![];
    let mut nowy_punkt = false;
    let mut liczn: HashMap<(String, usize), u32> = HashMap::new();
    let (mut w, mut poz, mut obr_razem) = (0u32, 0usize, 0usize);
    let mut buf = vec![];
    loop {
        let ev = r.read_event_into(&mut buf).map_err(|_| "Nie udało się odczytać treści dokumentu".to_string())?;
        let pusty = matches!(ev, Event::Empty(_));
        let teraz = zn.last().copied().unwrap_or(0);
        match ev {
            Event::Start(ref e) | Event::Empty(ref e) => match e.local_name().as_ref() {
                b"p" | b"h" if !pusty => {
                    w += 1;
                    let obrazy = if w > 1 { std::mem::take(&mut ak.obrazy) } else { vec![] };
                    ak = Akapit { styl: atr(e, "style-name").unwrap_or_default(), obrazy, ..Default::default() };
                    zn = vec![st.znaki.get(&ak.styl).copied().unwrap_or(0)];
                    poz = atr(e, "outline-level").and_then(|v| v.parse().ok()).unwrap_or(1);
                }
                b"span" if !pusty => zn.push(teraz | atr(e, "style-name").and_then(|s| st.znaki.get(&s).copied()).unwrap_or(0)),
                b"list" if !pusty => {
                    let s = atr(e, "style-name").or_else(|| listy.last().cloned()).unwrap_or_default();
                    if listy.is_empty() && atr(e, "continue-numbering").as_deref() != Some("true") && atr(e, "continue-list").is_none() {
                        liczn.retain(|k, _| k.0 != s);
                    }
                    listy.push(s);
                }
                b"list-item" => nowy_punkt = true,
                b"table" if !pusty => wiersze.clear(),
                b"table-row" => wiersze.push(vec![]),
                b"table-cell" if pusty => {
                    if let Some(l) = wiersze.last_mut() {
                        l.push(String::new());
                    }
                }
                b"table-cell" => kom = Some(String::new()),
                b"image" => {
                    if let Some(h) = atr(e, "href").filter(|h| h.starts_with("Pictures/")) {
                        ak.obrazy.push(format!("/{h}"));
                    }
                }
                b"tab" => ak.dopisz("\t", 0),
                b"line-break" => ak.dopisz("\n", 0),
                b"s" => ak.dopisz(&" ".repeat(atr(e, "c").and_then(|v| v.parse().ok()).unwrap_or(1usize).min(200)), 0),
                _ => {}
            },
            Event::Text(ref t) if w > 0 => ak.dopisz(&znaki(t), teraz),
            Event::End(ref e) => match e.local_name().as_ref() {
                b"span" => drop(zn.pop()),
                n @ (b"p" | b"h") => {
                    w = w.saturating_sub(1);
                    let a = std::mem::take(&mut ak);
                    if let Some(k) = kom.as_mut() {
                        if !k.is_empty() {
                            k.push('\n');
                        }
                        k.push_str(&a.x);
                        buf.clear();
                        continue;
                    }
                    for o in &a.obrazy {
                        if let Some(s) = obraz(&mut z, o, &mut obr_razem) {
                            out.push(Blok { k: "im", src: Some(s), ..Default::default() });
                        }
                    }
                    if a.x.trim().is_empty() {
                        buf.clear();
                        continue;
                    }
                    if n == b"h" || st.tytul(&a.styl) {
                        let k = if n == b"h" { ["h1", "h2", "h3"][poz.clamp(1, 3) - 1] } else { "h1" };
                        out.push(Blok { k, x: a.x.trim().to_string(), ..Default::default() });
                    } else if let (Some(s), true) = (listy.last(), nowy_punkt) {
                        nowy_punkt = false;
                        let lv = listy.len() - 1;
                        let rodz = st.listy.get(&(s.clone(), lv)).map_or("bullet", |r| r.as_str());
                        out.push(Blok { k: "li", nr: kolejny(rodz, s.clone(), lv, &mut liczn), x: a.x, f: a.f, ..Default::default() });
                    } else {
                        out.push(Blok { k: "p", x: a.x, f: a.f, ..Default::default() });
                    }
                }
                b"list" => drop(listy.pop()),
                b"table-cell" => {
                    if let (Some(k), Some(l)) = (kom.take(), wiersze.last_mut()) {
                        l.push(k);
                    }
                }
                b"table" => {
                    let r: Vec<Vec<String>> = std::mem::take(&mut wiersze).into_iter().filter(|w| w.iter().any(|k| !k.trim().is_empty())).collect();
                    if !r.is_empty() {
                        out.push(Blok { k: "tb", r, ..Default::default() });
                    }
                }
                _ => {}
            },
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    Ok(out)
}

/* ---------- DOC (Word 97-2003) ---------- */

fn doc(b: &[u8]) -> Result<Vec<Blok>, String> {
    let zly = || "Nie udało się odczytać tego pliku DOC".to_string();
    let mut c = cfb::CompoundFile::open(Cursor::new(b)).map_err(|_| zly())?;
    let mut strumien = |n: &str| -> Option<Vec<u8>> {
        let mut v = vec![];
        c.open_stream(n).ok()?.read_to_end(&mut v).ok()?;
        Some(v)
    };
    let w = strumien("WordDocument").ok_or_else(zly)?;
    let u16_ = |b: &[u8], o: usize| b.get(o..o + 2).map(|x| u16::from_le_bytes([x[0], x[1]]));
    let u32_ = |b: &[u8], o: usize| b.get(o..o + 4).map(|x| u32::from_le_bytes([x[0], x[1], x[2], x[3]]));
    let fl = u16_(&w, 0x0A).ok_or_else(zly)?;
    if fl & 0x0100 != 0 {
        return Err("Ten dokument jest zabezpieczony hasłem".into());
    }
    let t = strumien(if fl & 0x0200 != 0 { "1Table" } else { "0Table" }).ok_or_else(zly)?;
    let ile = u32_(&w, 0x4C).ok_or_else(zly)? as usize;
    let (od, dl) = (u32_(&w, 0x01A2).ok_or_else(zly)? as usize, u32_(&w, 0x01A6).ok_or_else(zly)? as usize);
    let clx = t.get(od..od + dl).ok_or_else(zly)?;
    let mut i = 0;
    while clx.get(i) == Some(&1) {
        i += 3 + u16_(clx, i + 1).ok_or_else(zly)? as usize;
    }
    if clx.get(i) != Some(&2) {
        return Err(zly());
    }
    let n = (u32_(clx, i + 1).ok_or_else(zly)? as usize).saturating_sub(4) / 12;
    let plc = &clx[i + 5..];
    let mut s = String::new();
    for k in 0..n {
        let (a, z) = (u32_(plc, k * 4).ok_or_else(zly)? as usize, u32_(plc, k * 4 + 4).ok_or_else(zly)? as usize);
        let z = z.min(ile);
        if a >= z {
            break;
        }
        let fc = u32_(plc, (n + 1) * 4 + k * 8 + 2).ok_or_else(zly)?;
        if fc & 0x4000_0000 != 0 {
            let p = (fc & 0x3FFF_FFFF) as usize / 2;
            s += &encoding_rs::WINDOWS_1252.decode_without_bom_handling(w.get(p..p + z - a).ok_or_else(zly)?).0;
        } else {
            let p = fc as usize;
            s += &encoding_rs::UTF_16LE.decode_without_bom_handling(w.get(p..p + (z - a) * 2).ok_or_else(zly)?).0;
        }
    }
    Ok(z_kontrolnych(&s))
}

/// Zamienia znaki sterujące Worda na akapity i tabele.
fn z_kontrolnych(s: &str) -> Vec<Blok> {
    let (mut out, mut x, mut pole): (Vec<Blok>, String, Vec<bool>) = Default::default();
    let (mut wiersz, mut tab): (Vec<String>, Vec<Vec<String>>) = Default::default();
    let mut kom = String::new();
    let koniec_tabeli = |out: &mut Vec<Blok>, tab: &mut Vec<Vec<String>>| {
        if !tab.is_empty() {
            out.push(Blok { k: "tb", r: std::mem::take(tab), ..Default::default() });
        }
    };
    for c in s.chars() {
        match c {
            '\u{13}' => pole.push(true),
            '\u{14}' => {
                if let Some(p) = pole.last_mut() {
                    *p = false;
                }
            }
            '\u{15}' => drop(pole.pop()),
            _ if pole.contains(&true) => {}
            '\u{7}' => {
                if x.is_empty() && kom.is_empty() && !wiersz.is_empty() {
                    if wiersz.iter().any(|k| !k.trim().is_empty()) {
                        tab.push(std::mem::take(&mut wiersz));
                    }
                    wiersz.clear();
                } else {
                    wiersz.push(format!("{kom}{}", std::mem::take(&mut x)).trim().to_string());
                    kom.clear();
                }
            }
            KONIEC_WIERSZA => {
                if wiersz.iter().any(|k| !k.trim().is_empty()) {
                    tab.push(std::mem::take(&mut wiersz));
                }
                wiersz.clear();
                kom.clear();
            }
            '\r' | '\u{c}' => {
                if !wiersz.is_empty() {
                    kom += &std::mem::take(&mut x);
                    kom.push('\n');
                    continue;
                }
                koniec_tabeli(&mut out, &mut tab);
                let t = std::mem::take(&mut x);
                if !t.trim().is_empty() {
                    out.push(Blok { k: "p", x: t.trim_end().to_string(), ..Default::default() });
                }
            }
            '\u{b}' => x.push('\n'),
            '\u{1e}' => x.push('-'),
            '\t' => x.push('\t'),
            c if (c as u32) < 32 || c == '\u{1f}' => {}
            c => x.push(c),
        }
    }
    koniec_tabeli(&mut out, &mut tab);
    if !x.trim().is_empty() {
        out.push(Blok { k: "p", x, ..Default::default() });
    }
    out
}

/* ---------- RTF ---------- */

fn rtf(b: &[u8]) -> Vec<Blok> {
    let s: Vec<u8> = b.to_vec();
    let mut kod = encoding_rs::WINDOWS_1250;
    // Grupa pamięta: czy ją pomijamy, ile znaków zastępczych, wyróżnienie i czy to numer punktu listy.
    let mut stos: Vec<(bool, usize, u32, bool)> = vec![];
    let (mut pomin, mut uc, mut opus) = (false, 1usize, 0usize);
    let (mut zn, mut numer) = (0u32, false);
    let naglowki = style_rtf(b);
    let mut obrazy: Vec<String> = vec![];
    let (mut out, mut x, mut bajty): (String, String, Vec<u8>) = Default::default();
    let mut i = 0;
    let zrzuc = |x: &mut String, b: &mut Vec<u8>, k: &'static encoding_rs::Encoding| {
        if !b.is_empty() {
            x.push_str(&k.decode_without_bom_handling(b).0);
            b.clear();
        }
    };
    while i < s.len() {
        match s[i] {
            b'{' => {
                stos.push((pomin, uc, zn, numer));
                numer = false;
                i += 1;
            }
            b'}' => {
                zrzuc(&mut x, &mut bajty, kod);
                if numer {
                    x.push(KONIEC_NUMERU);
                }
                if let Some((p, u, z, n)) = stos.pop() {
                    (pomin, uc, numer) = (p, u, n);
                    if z != zn {
                        zn = z;
                        x.push(znak(ZNAK, zn));
                    }
                }
                i += 1;
            }
            b'\\' if i + 1 < s.len() => {
                let c = s[i + 1];
                if c == b'\'' {
                    let h = s.get(i + 2..i + 4).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
                    if opus > 0 {
                        opus -= 1;
                    } else if let (Some(h), false) = (h, pomin) {
                        bajty.push(h);
                    }
                    i += 4;
                    continue;
                }
                zrzuc(&mut x, &mut bajty, kod);
                if !c.is_ascii_alphabetic() {
                    match c {
                        b'*' => pomin = true,
                        b'~' if !pomin => x.push('\u{a0}'),
                        b'\\' | b'{' | b'}' if !pomin => x.push(c as char),
                        b'\n' | b'\r' if !pomin => x.push('\r'),
                        _ => {}
                    }
                    i += 2;
                    continue;
                }
                let mut j = i + 1;
                while j < s.len() && s[j].is_ascii_alphabetic() {
                    j += 1;
                }
                let sl = std::str::from_utf8(&s[i + 1..j]).unwrap_or("");
                let k = j;
                if j < s.len() && (s[j] == b'-' || s[j].is_ascii_digit()) {
                    j += 1;
                    while j < s.len() && s[j].is_ascii_digit() {
                        j += 1;
                    }
                }
                let n: Option<i32> = std::str::from_utf8(&s[k..j]).ok().and_then(|v| v.parse().ok());
                if s.get(j) == Some(&b' ') {
                    j += 1;
                }
                i = j;
                let nowe = match sl {
                    "b" => zn & !1 | (n != Some(0)) as u32,
                    "i" => zn & !2 | ((n != Some(0)) as u32) << 1,
                    "ul" => zn & !4 | ((n != Some(0)) as u32) << 2,
                    "ulnone" => zn & !4,
                    "plain" => 0,
                    _ => zn,
                };
                if nowe != zn && !pomin {
                    zn = nowe;
                    x.push(znak(ZNAK, zn));
                }
                match sl {
                    // Obraz w nowym zapisie. Jego starsza kopia siedzi w grupie nonshppict.
                    "shppict" => pomin = stos.last().is_some_and(|s| s.0),
                    "pict" if !pomin => {
                        if let Some(o) = obraz_rtf(&s[i..]) {
                            obrazy.push(o);
                            x.push(OBRAZ);
                        }
                        pomin = true;
                    }
                    "listtext" | "pntext" if !pomin => {
                        numer = true;
                        x.push(NUMER);
                    }
                    "pard" if !pomin => x.push(znak(POZIOM, 9)),
                    "s" if !pomin => {
                        if let Some(p) = n.and_then(|n| naglowki.get(&n)) {
                            x.push(znak(POZIOM, *p as u32));
                        }
                    }
                    "outlinelevel" if !pomin => x.push(znak(POZIOM, n.unwrap_or(9).clamp(0, 9) as u32)),
                    "nonshppict" => pomin = true,
                    "fonttbl" | "colortbl" | "stylesheet" | "info" | "pict" | "header" | "footer" | "headerl" | "headerr" | "footerl" | "footerr" | "object" | "listtable" | "listoverridetable" | "themedata" | "datastore" => pomin = true,
                    "ansicpg" => {
                        kod = match n {
                            Some(1252) => encoding_rs::WINDOWS_1252,
                            Some(1251) => encoding_rs::WINDOWS_1251,
                            _ => encoding_rs::WINDOWS_1250,
                        }
                    }
                    "uc" => uc = n.unwrap_or(1).max(0) as usize,
                    "u" if !pomin => {
                        let v = n.unwrap_or(0);
                        if let Some(c) = char::from_u32(if v < 0 { (v + 65536) as u32 } else { v as u32 }) {
                            x.push(c);
                        }
                        opus = uc;
                    }
                    _ if pomin => {}
                    "par" | "sect" | "page" => x.push('\r'),
                    "line" => x.push('\u{b}'),
                    "tab" => x.push('\t'),
                    "cell" => x.push('\u{7}'),
                    "row" => x.push(KONIEC_WIERSZA),
                    "emdash" => x.push('—'),
                    "endash" => x.push('–'),
                    "bullet" => x.push('•'),
                    "lquote" | "rquote" => x.push('’'),
                    "ldblquote" => x.push('„'),
                    "rdblquote" => x.push('”'),
                    _ => {}
                }
            }
            b'\r' | b'\n' => i += 1,
            c => {
                if opus > 0 {
                    opus -= 1;
                } else if !pomin {
                    bajty.push(c);
                }
                i += 1;
            }
        }
    }
    zrzuc(&mut x, &mut bajty, kod);
    out += &x;
    ze_znacznikami(z_kontrolnych(&out), obrazy)
}

// Znaki z prywatnego zakresu Unicode przenoszą wygląd tekstu przez podział na akapity.
const ZNAK: u32 = 0xE000;
const POZIOM: u32 = 0xE010;
const NUMER: char = '\u{E020}';
const KONIEC_NUMERU: char = '\u{E021}';
const OBRAZ: char = '\u{E022}';
const KONIEC_WIERSZA: char = '\u{E023}';

fn znak(od: u32, n: u32) -> char {
    char::from_u32(od + n).unwrap_or(' ')
}

/// Zamienia znaczniki na wyróżnienia, nagłówki, punkty list i obrazy.
fn ze_znacznikami(b: Vec<Blok>, obrazy: Vec<String>) -> Vec<Blok> {
    let (mut zn, mut poz, mut out) = (0u32, 9u32, vec![]);
    let mut obrazy = obrazy.into_iter();
    for mut b in b {
        for k in b.r.iter_mut().flatten() {
            k.retain(|c| {
                match c as u32 {
                    v @ 0xE000..=0xE007 => zn = v - ZNAK,
                    v @ 0xE010..=0xE019 => poz = v - POZIOM,
                    _ => {}
                }
                !('\u{E000}'..='\u{E022}').contains(&c)
            });
        }
        let (mut a, mut numer): (Akapit, Option<String>) = Default::default();
        let mut w_numerze = false;
        for c in b.x.chars() {
            match c {
                '\u{E000}'..='\u{E007}' => zn = c as u32 - ZNAK,
                '\u{E010}'..='\u{E019}' => poz = c as u32 - POZIOM,
                NUMER => {
                    w_numerze = true;
                    numer = Some(String::new());
                }
                KONIEC_NUMERU => w_numerze = false,
                OBRAZ => {
                    if let Some(s) = obrazy.next() {
                        out.push(Blok { k: "im", src: Some(s), ..Default::default() });
                    }
                }
                c if w_numerze => numer.get_or_insert_default().push(c),
                c => a.dopisz(c.encode_utf8(&mut [0; 4]), zn),
            }
        }
        if !b.r.is_empty() {
            out.push(b);
            continue;
        }
        if a.x.trim().is_empty() {
            continue;
        }
        (b.x, b.f) = (a.x, a.f);
        if poz < 9 {
            b = Blok { k: ["h1", "h2", "h3"][poz.min(2) as usize], x: b.x.trim().to_string(), ..Default::default() };
        } else if let Some(n) = numer {
            b.k = "li";
            b.nr = Some(n.trim().to_string()).filter(|n| n.chars().any(char::is_alphanumeric) && !n.starts_with(|c: char| c == 'o' || c as u32 >= 0xE000));
        }
        out.push(b);
    }
    out
}

/// Numery stylów, które są nagłówkami albo tytułem.
fn style_rtf(b: &[u8]) -> HashMap<i32, usize> {
    let mut m = HashMap::new();
    let Some(p) = b.windows(12).position(|w| w == b"{\\stylesheet") else { return m };
    let (mut gl, mut pocz) = (0, 0);
    for (i, c) in b[p..].iter().enumerate() {
        match c {
            b'{' => {
                gl += 1;
                if gl == 2 {
                    pocz = i;
                }
            }
            b'}' => {
                gl -= 1;
                if gl == 1 {
                    let g = String::from_utf8_lossy(&b[p + pocz + 1..p + i]).to_lowercase();
                    let nazwa = g.rsplit(['\\', '}']).next().unwrap_or("").split_once(' ').map_or("", |x| x.1).trim_end_matches(';').trim();
                    let nr = g.split('\\').find_map(|s| s.strip_prefix('s').and_then(|n| n.trim().parse::<i32>().ok()));
                    let poz = if nazwa == "title" { Some(0) } else { nazwa.strip_prefix("heading ").and_then(|n| n.trim().parse::<usize>().ok()).map(|n| n.saturating_sub(1).min(2)) };
                    if let (Some(n), Some(p)) = (nr, poz) {
                        m.insert(n, p);
                    }
                }
                if gl == 0 {
                    break;
                }
            }
            _ => {}
        }
    }
    m
}

/// Obraz PNG albo JPG zapisany w pliku RTF szesnastkowo. `s` zaczyna się zaraz za słowem pict.
fn obraz_rtf(s: &[u8]) -> Option<String> {
    let (mut gl, mut k) = (0, 0);
    let mut hex = vec![];
    let mut typ = None;
    while k < s.len() {
        match s[k] {
            b'{' => gl += 1,
            b'}' if gl == 0 => break,
            b'}' => gl -= 1,
            b'\\' => {
                let p = k + 1;
                k += 1;
                while k < s.len() && (s[k].is_ascii_alphanumeric() || s[k] == b'-') {
                    k += 1;
                }
                match &s[p..k] {
                    b"pngblip" => typ = Some("png"),
                    b"jpegblip" => typ = Some("jpeg"),
                    _ => {}
                }
                continue;
            }
            c if gl == 0 && c.is_ascii_hexdigit() => hex.push((c as char).to_digit(16)? as u8),
            _ => {}
        }
        k += 1;
    }
    let b: Vec<u8> = hex.chunks_exact(2).map(|p| p[0] << 4 | p[1]).collect();
    (b.len() > 60 && b.len() < 20_000_000).then_some(())?;
    Some(format!("data:image/{};base64,{}", typ?, base64::engine::general_purpose::STANDARD.encode(b)))
}

#[cfg(test)]
mod testy {
    use super::*;
    use std::io::Write;

    #[test]
    fn czyta_docx() {
        let mut z = zip::ZipWriter::new(Cursor::new(vec![]));
        let o = zip::write::SimpleFileOptions::default();
        let mut d = |n: &str, t: &str| {
            z.start_file(n, o).unwrap();
            z.write_all(t.as_bytes()).unwrap();
        };
        d("word/styles.xml", r#"<w:styles xmlns:w="w"><w:style w:type="paragraph" w:styleId="Nagwek1"><w:name w:val="heading 1"/></w:style></w:styles>"#);
        d("word/numbering.xml", r#"<w:numbering xmlns:w="w"><w:abstractNum w:abstractNumId="4"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="2"><w:abstractNumId w:val="4"/></w:num></w:numbering>"#);
        d("word/document.xml", r#"<w:document xmlns:w="w"><w:body><w:p><w:pPr><w:pStyle w:val="Nagwek1"/></w:pPr><w:r><w:t>Tytuł &amp; reszta</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Zwykły </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>gruby</w:t></w:r><w:del><w:r><w:t>usunięty</w:t></w:r></w:del></w:p>
<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>raz</w:t></w:r></w:p><w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr><w:r><w:t>dwa</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>"#);
        let b = z.finish().unwrap().into_inner();
        let w = docx(&b).unwrap();
        assert_eq!((w[0].k, w[0].x.as_str()), ("h1", "Tytuł & reszta"));
        assert_eq!(w[1].x, "Zwykły gruby");
        assert_eq!(w[1].f, vec![[7, 12, 1]]);
        assert_eq!(w[3].nr.as_deref(), Some("2."));
        assert_eq!(w[4].r, vec![vec!["A".to_string(), "B".to_string()]]);
    }

    #[test]
    fn czyta_rtf() {
        let w = rtf(br"{\rtf1\ansi\ansicpg1250{\fonttbl{\f0 Arial;}}Za\'bf\'f3\'b3\'e6 \u322?ajb\par Drugi}");
        assert_eq!(w[0].x, "Zażółć łajb");
        assert_eq!(w[1].x, "Drugi");
    }

    #[test]
    fn rtf_z_worda() {
        let w = r"{\rtf1\ansi\ansicpg1250{\stylesheet{\s0 Normal;}{\s1\b\fs32 heading 1;}}\pard\plain\s1\b Tytu\'b3\par\pard\plain Zwyk\'b3y {\b gruby} tekst\par{\listtext\pard\plain 1.\tab}\pard\plain Punkt\par\trowd\pard\intbl {A\cell B\cell }\pard\plain\intbl {\trowd\row}\trowd\pard\intbl {\b C\cell D\cell }\pard {\row}\pard\plain Koniec\par}";
        let b = rtf(w.as_bytes());
        assert_eq!((b[0].k, b[0].x.as_str()), ("h1", "Tytuł"));
        assert_eq!((b[1].x.as_str(), &b[1].f), ("Zwykły gruby tekst", &vec![[7, 12, 1]]));
        assert_eq!((b[2].k, b[2].nr.as_deref(), b[2].x.as_str()), ("li", Some("1."), "Punkt"));
        assert_eq!(b[3].r, vec![vec!["A", "B"], vec!["C", "D"]]);
        assert_eq!((b[4].k, b[4].x.as_str(), b[4].f.len()), ("p", "Koniec", 0));
        assert_eq!(b.len(), 5);
    }

    #[test]
    fn kodowanie() {
        assert_eq!(tekst(&[0xB9, 0xEA]), "ąę");
        assert_eq!(tekst("ąę".as_bytes()), "ąę");
    }

    #[test]
    fn tabela_z_doc() {
        let w = z_kontrolnych("Wstęp\rA\u{7}B\u{7}\u{7}C\u{7}D\u{7}\u{7}Koniec\r");
        assert_eq!(w[1].r, vec![vec!["A", "B"], vec!["C", "D"]]);
        assert_eq!(w[2].x, "Koniec");
    }
}
