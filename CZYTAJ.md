# Heciek Tools: opis kodu

Program dla Windows 11 napisany w Rust (Tauri 2). Okno rysuje wbudowany w system WebView2.

## Budowanie

Potrzebne: Rust 1.90 lub nowszy i Node 22 lub nowszy.

    npm install
    npx tauri build

Instalator trafia do `src-tauri/target/release/bundle/nsis/`.
Na Linuksie dodaj `--target x86_64-pc-windows-gnu` (potrzebne mingw-w64 i nsis).
Szybka wersja do prób: `npx tauri build --debug --no-bundle`.

## Co gdzie jest

- `src-tauri/src/main.rs`: polecenia, które wywołuje okno
- `src-tauri/src/zadania.rs`: kolejka pobierania, konwersji i eksportu
- `src-tauri/src/pobieranie.rs`, `media.rs`, `skladniki.rs`: yt-dlp, FFmpeg i ich pobieranie
- `src-tauri/src/listy.rs`: całe playlisty i kanały, spis pobranych filmów
- `src-tauri/src/okno.rs`: usypianie i zwalnianie okna, gdy nikt na nie nie patrzy
- `src-tauri/src/okienko.rs`: szybkie okienko i skrót z każdego miejsca
- `src-tauri/src/schowek.rs`: historia schowka
- `src-tauri/src/prawy.rs`: „Konwertuj w Heciek Tools” w menu Windows
- `src-tauri/src/budzik.rs`: alarmy i minutnik, także przy zamkniętym oknie
- `src-tauri/src/zasoby.rs`, `liczniki_win.rs`: procesor, karta, pamięć, dyski
- `src-tauri/src/menedzer.rs`: lista programów, ikony i kończenie procesów
- `src-tauri/src/autostart.rs`: co uruchamia się razem z Windows
- `src-tauri/src/ostrzezenia.rs`: ostrzeżenia o dysku i procesorze, także przy zamkniętym oknie
- `src-tauri/src/benchmark.rs`: test procesora, pamięci, karty graficznej i dysku
- `src-tauri/src/lacze.rs`: speedtest
- `src-tauri/src/siec.rs`, `http.rs`: ping, trasa, urządzenia w sieci
- `src-tauri/src/projekty.rs`: zapis i otwieranie projektów montażu
- `src-tauri/src/pdfy.rs`: łączenie, dzielenie i zmniejszanie PDF
- `src-tauri/src/ekran.rs`: zaznaczanie fragmentu ekranu, odczyt tekstu, zrzuty z edycją i kolor z ekranu
- `src-tauri/src/nagrywanie.rs`: nagrywanie ekranu z dźwiękiem
- `src-tauri/src/porzadki.rs`: co zajmuje miejsce, duplikaty, stare pobrania
- `src-tauri/src/automat.rs`: automatyzacje, czyli pilnowanie folderów i praca na nowych plikach
- `src-tauri/src/mini.rs`: mini widget na pulpicie Windows
- `src-tauri/src/muzyka.rs`: co gra na komputerze i sterowanie odtwarzaczem
- `src-tauri/src/dokumenty.rs`: DOCX, DOC, ODT, RTF, TXT, Markdown
- `src-tauri/src/dziennik.rs`: dziennik błędów i usuwanie z niego prywatnych danych
- `src-tauri/src/zgloszenie.rs`: plik ze zgłoszeniem błędu
- `src-tauri/src/jezyk.rs`: język programu i tłumaczenie zdań z Rusta
- `ui/ekrany/`: wygląd ekranów, `ui/czesci/`: ich działanie, `ui/styl.css`: motywy

## Układ ekranów

- Menu to `EKRANY` w `ui/czesci/uklad.js`, a jego kolejność i grupy są w `GRUPY` w `ui/czesci/moduly.js`. Karty (`ei`, `rtb`, `oct`, `dtb`, `zi`, `prt`, `se`) zapisują się jako numery, więc nowe dopisuj na końcu, a kolejność ustawiaj osobną listą.
- Do narzędzi prowadzi `ui/czesci/miejsca.js`: `idzDo(ekran, stan)` otwiera miejsce, `doNarz(n)` narzędzie o danym numerze, a `zTen()` mówi, które jest teraz otwarte. Numery narzędzi są wspólne dla Ekranu, Narzędzi, Dokumentów i Organizera.
- Spis wszystkich miejsc (`ui/czesci/szukaj.js`) ma wspólny Szybki dostęp, wyszukiwarka Ctrl + K i szybkie okienko. Jego `id` zapisuje się w `ulu`, więc nie zmieniaj go.
- `ui/czesci/paleta.js` to jedno okno w trzech trybach: szukanie, wybór do Szybkiego dostępu i pytanie, co zrobić z upuszczonym plikiem (`akcje`).
- Panel kolejki (`kqPrzelacz` w `kolejka.js`, wiersz w `_wiersz-panelu.html`) otwiera się nad bieżącym ekranem. Kafelek, który go otwiera, widać tylko w trakcie prac albo przy błędzie (`kqJest`).
- Listy rozwijane rysuje `ui/czesci/wybor.js`, w szablonach jako `<wybor>`. Nie używaj `<select>`, bo jego listę rysuje Windows bez kolorów motywu.
- Komunikat o udanej czynności pokazuje `say`, a o nieudanej `sayZle`.

## Siatka

Wszystkie ekrany trzymają te same wymiary, więc przy nowym widoku bierz je stąd, a nie na oko.

- Okno rysuje się na powierzchni co najmniej 1520 × 1000 (`UKLAD` w `okno.rs`), a WebView skaluje całość do rozmiaru okna.
- Od krawędzi ekranu 20 px, między kartami 20 px, w karcie 24 px, w karcie z listą 16 px.
- Pasek okna ma 60 px wysokości, menu 240 px (zwinięte 80), a w menu nic nie stoi bliżej krawędzi kafelka niż 10 px.
- Kolumny: nawigacja 264, lista 300, prawa kolumna 384, reszta się rozciąga. Prawa kolumna leży pod prawą kolumną Pulpitu, który ma 6 równych kolumn (`homLay` w `pulpit.js`).
- Przełącznik ma 46 × 26 px. Przyciski mają 40, 44 albo 48 px wysokości i promień 12, karty promień 18.
- Pola i przyciski w jednym rzędzie mają tę samą wysokość, a wiersze listy szerokość pola nad nimi.

## Moduły

Ekrany z menu można schować na powitaniu i w Ustawieniach, w dziale Moduły (`ui/czesci/moduly.js`). Zapisuje się lista schowanych (`ukm` w grupie `ust`),
więc nowy ekran sam pojawia się u wszystkich. Dopisz go do `GRUPY`, `MODULY` i `IKONY` (kształt z lekkim wypełnieniem i osobno kreski, bez kolorów), a jego widget do `WIDGET`.
Schowany moduł znika z menu, wyszukiwarki, Szybkiego dostępu, szybkiego okienka i Pulpitu. Pyta o to `widac(ekran)`, a o widgety `wJest(k)`, nie `wor.includes(k)`.
Dane i układ Pulpitu zostają, a alarmy, kolejka, skróty i menu Windows działają dalej, więc `idzDo` musi umieć otworzyć także schowany ekran.

## Motywy

Motyw to zestaw kolorów w `ui/styl.css` i wpis w dwóch listach: `MOTYWY` w `ui/czesci/uklad.js` i `ui/czesci/ustawienia.js`, w tej samej kolejności.
Nowe dopisuj na końcu, bo w ustawieniach zapisuje się numer. Perła zmienia też kształty i ruch: jej reguły są na końcu `ui/styl.css`,
a klasy, których się trzymają, dopisuje `role` w `ui/zbuduj.mjs`.

APPLE (`th-app`) działa tak samo, a do tego ma rzeczy, których nie da się zrobić samym stylem. Pyta o nie `apl()` z `uklad.js`:
foldery (`ui/czesci/foldery.js`, `ui/ekrany/_folder.html`), kolory systemowe w `ustawienia.js` i klawisze kalkulatora.
Ma wersję ciemną (`th-app`) i jasną (`th-app th-apj`, klucz `apj`). Wybór to `apw` w grupie `ust`: 0 jasna, 1 ciemna, 2 jak w Windows. Klasy dla obu daje `klasa()` z `uklad.js`.
Tło i karty są bez koloru. Reguły biorą kolory ze zmiennych (`--szk`, `--okn`, `--ryn` i dalsze), a obie wersje ustawiają je na początku części APPLE w `ui/styl.css`.
Sterowanie jest z płynnego szkła: wyszukiwarka, przyciski w nagłówku, kapsuły przełączników, menu i okienka.
Załamanie światła na brzegu robi `ui/czesci/plynne.js`: filtr SVG z mapą przesunięć w `backdrop-filter`, jeden na rozmiar elementu. Nowy szklany element dopisz do `SZKLA` i nadaj mu `backdrop-filter: var(--szf)`.
Szkło nie może leżeć na czymś, co stale się rusza, bo wtedy karta graficzna liczy je w każdej klatce.
Folder pokazuje trzy ostatnie pliki. Ich okładki robi FFmpeg (`okladka` w `media.rs`), po jednej naraz, i zostają w pamięci podręcznej.
Szkło okładki to rozmyta kopia kart, bo `backdrop-filter` na elemencie obróconym w głąb rozmywa tylko jego część, gdy ekran ma skalę inną niż 100%.
Widget Foldery (`fol`) istnieje tylko w tym skinie. W innych zostaje na liście `wor`, ale `homLay` go pomija.

Motywy z ruchomym tłem (Jade Flow do Ember Bloom, klasa `rtl`) mają kolory w `ui/motywy.css`, które liczy `narzedzia/motywy.mjs`, a tło w `ui/czesci/tlo.js`.
Nowy taki motyw to wpis w `TLA` (rodzaj, długość pętli, pięć kolorów), w `narzedzia/motywy.mjs`, w obu listach `MOTYWY` i w `Z_GRAFIKI`.
Potem uruchom `narzedzia/motywy.mjs` i `narzedzia/tla.mjs`, który robi obraz na listę motywów i na wypadek braku karty graficznej.
Tło liczy karta graficzna w 1/5 rozdzielczości i 20 klatkach na sekundę, we wspólnej pętli, więc staje razem z nią. Panele nie mają `backdrop-filter`.

## Języki

Osiem języków: polski, angielski, niemiecki, hiszpański, francuski, japoński, chiński i czeski. Wybór jest w Ustawieniach, w części Ogólne, i na powitaniu.

- Kluczem jest polski tekst w kodzie: `$t('…')`, `` $t`Zostało ${n} min` ``, a przy liczbach `ile(n, 'plik', 'pliki', 'plików')`. Napisy w szablonach HTML tłumaczą się same.
- Słowniki leżą w `ui/jezyki/*.json`. Odmianę rozdziela `|`: czeski ma trzy formy, japoński i chiński jedną, reszta dwie.
- `node ui/zbuduj.mjs` nie zbuduje programu, gdy w słowniku czegoś brakuje. `--braki` wypisuje całą listę, `--mimo-brakow` pozwala budować dalej.
- Rust trzyma zdania po polsku i tłumaczy je dopiero przy pokazywaniu (powiadomienia, zasobnik, menu pod prawym przyciskiem). Zdania bez polskich liter dopisz do `ui/jezyki/rust.lista`.
- Nowa instalacja bierze język Windows. Kto używał programu wcześniej, zostaje przy polskim.
- Każdy język ma scenkę kraju. Robi ją Blender: `narzedzia/scenki/sceny.py` buduje scenę, `zloz.py` składa warstwy do `ui/obrazy/jez-*.webp`. Ruch jest w CSS (klasy `jz…`) i sam się kończy, więc stojąca scenka nie obciąża komputera.
- Animacje wyłączone w Windows program szanuje, dopóki ktoś nie włączy ich w Ustawieniach (`aniw`, `ui/czesci/ruch.js`). Pytaj o to przez `spokoj()`, a nie wprost o `prefers-reduced-motion`.
- Święta w kalendarzu i domyślne miasto pogody zależą od języka (`ui/czesci/swieta.js`, `STOLICE` w `pogoda.js`).

## Powitanie

Kroki są w `ui/ekrany/powitanie.html`, ich kolejność w `ui/czesci/powitanie.js`, ruch na końcu `ui/styl.css`.
Wszystkie animacje grają raz i robi je CSS, więc powitanie nie używa pętli z `ui/app.js`.
Można je obejrzeć ponownie z Ustawień.

## Przenoszenie elementów

`ui/czesci/przenoszenie.js` trzyma ruch złapanego elementu: sprężyny, przechył i dosunięcie na miejsce. Korzystają z niego widgety
(`homDown` w `pulpit.js`) i klipy na osi czasu (`drag` w `edycja.js`). W czasie ruchu szablon dostaje stałe położenie początkowe,
bo styl elementu zmienia `przKrok`.

## Edycja

Montaż to dwie listy: `cl` (klipy jeden za drugim) i `sc` (ścieżki dźwięku z własnym miejscem `t` na osi czasu i numerem `l`). Klip ma zakres `a`–`b`
w sekundach nagrania, tempo `sp`, kierunek `rv`, obrót `ob`, odbicia `fh` i `fv`. Oddzielony dźwięk ma w `k` numer swojego klipu i jedzie za nim (`edZa`).
Każda zmiana przechodzi przez `edSet`, który układa ścieżki i odświeża podgląd.

Okno nie umie grać do tyłu ani wybrać dalszej ścieżki dźwięku z pliku. Takie klipy dostają lekką kopię od FFmpeg (`zastepnik` w `media.rs`),
po jednej naraz, zapisaną w pamięci podręcznej. Klipy od tyłu dłuższe niż 10 minut pokazują same klatki. Eksport zawsze bierze oryginał.
Filtr `reverse` trzyma klatki w pamięci, dlatego `obraz_od_tylu` tnie film na kawałki do 250 MB i układa je w odwrotnej kolejności.
Ekran się nie przewija, tylko sama lista ścieżek.

Kopiowanie: `edZKlipem` bierze klip razem z oddzielonym dźwiękiem, a `edWstaw` wkłada go za zaznaczonym klipem albo w miejscu znacznika,
zależnie od tego, co ktoś wskazał ostatnio (`edOst`). Powielanie korzysta z tego samego.

Projekty (`ui/czesci/projekty.js`, `projekty.rs`) to pliki `.heciek`, czyli JSON z polami z listy `POLA`. Nowe pole montażu dopisz tam i w `ZAPIS` w `ui/app.js`,
a pole klipu także w funkcji `klip`, bo reszta jest przy otwieraniu pomijana. Zapis automatyczny idzie 1,5 s po ostatniej zmianie, ale nigdy wtedy,
gdy brakuje nagrań: odłączony dysk nie może wyczyścić projektu. Nagrania leżące obok projektu mają też ścieżkę względną.

Gotowe ustawienia eksportu są w `ui/czesci/eksport.js` (lista, limity, progi wysokości), a obraz liczy `Kadr` w `media.rs`.
Po zapisie z limitem program sprawdza rozmiar pliku i w razie potrzeby zapisuje go jeszcze raz z mniejszym przepływem.

## Widget pogody

`ui/czesci/szyba.js` składa widok za oknem z obrazów w `ui/obrazy/` (własne rendery z Blendera, skrypty w `narzedzia/`), a na nim parę i krople.
Kolory nieba liczy `skyTarget` w `niebo.js`, wspólnie z ekranem Pogoda.

## Szybkie okienko, schowek i menu Windows

Okienko to osobne okno (`ui/okienko.js`, `ui/okienko-styl.css`). Powstaje przy pierwszym użyciu i znika z pamięci po 10 minutach bez używania.
Kolory bierze z motywów, a tłem karty jest `--g1a`, więc w każdym motywie musi to być kolor nieprzezroczysty.
Działania, jednostki i spis narzędzi są w `ui/czesci/szukaj.js`. Liczenie i pobieranie pochodzi z tych samych plików co na ekranach.
Gdy wybrany skrót zajął inny program (Alt + Spacja lubi zajmować Copilot), działa pierwszy wolny z listy, a Ustawienia o tym mówią.

Główne okno dostaje prośby z zewnątrz przez `okno::polec` i odbiera je poleceniem `polecenia`: przy starcie, po przebudzeniu i na sygnał.

Historia schowka leży w folderze danych aplikacji, w `schowek/`: do 100 wpisów, w tym 25 obrazów, przez 30 dni. Przypiętych to nie dotyczy.
Wpisy oznaczone przez inne programy jako poufne są pomijane.

Menu pod prawym przyciskiem to wpisy w rejestrze bieżącego użytkownika. W Windows 11 widać je po wybraniu „Pokaż więcej opcji”.
Do głównego menu trzeba by pakietu z podpisem cyfrowym. Listę rozszerzeń w `prawy.rs` i `konwersja.js` porównuje test.

## Playlisty, kanały i fragmenty

Lista to jedno zadanie w kolejce i jeden proces yt-dlp, bo uruchamianie go osobno dla każdego filmu dużo kosztuje. Zaznaczone filmy trafiają do yt-dlp
w pliku JSON (`--load-info-json`), a pola `ht_i`, `ht_nr` i `ht_d` wracają w postępie i w nazwie pliku. Po wstrzymaniu albo błędzie zostają do pobrania
tylko brakujące filmy (`Zrobione` w `listy.rs`). Gdy serwis prosi o przerwę albo zalogowanie, cała lista staje od razu.

Na początek okno czyta do 300 filmów z listy, resztę na życzenie. Z kanału YouTube przychodzą osobne grupy: filmy, transmisje i Shorts.
Co już pobrano, pamięta `pobrane.txt` w folderze danych aplikacji, osobno dla wideo i dźwięku. Rozmiar listy to szacunek z długości filmów (`MBIT` w `pobieranie.js`).

Fragment do 10 minut jest cięty dokładnie, czyli kodowany od nowa. Dłuższy idzie bez kodowania i może zacząć się kilka sekund wcześniej (`DOKLADNIE` w `pobieranie.rs`).

## Komputer (Menedżer zadań)

Ekran Komputer ma pięć kart, a trzy z nich to: Programy (`ui/czesci/menedzer.js`), Wykresy (`ui/czesci/zasoby.js`) i Autostart (`ui/czesci/autostart.js`). Lista programów rysuje tylko wiersze, które widać,
i pyta program o dane wyłącznie wtedy, gdy jest na ekranie. Pod myszą wiersze nie zmieniają kolejności.
Części Windows i samej aplikacji nie da się zakończyć (`chroniony` w `menedzer.rs`), a procesów krytycznych pilnuje jeszcze `zakoncz` w `liczniki_win.rs`.
Temperatury procesora Windows nie podaje bez własnego sterownika. Czujnik płyty pokazujemy dopiero, gdy jego odczyt się zmieni, bo wiele płyt ma tam atrapę.

Autostart czyta klucze `Run` w rejestrze, dwa foldery Autostart i aplikacje ze sklepu, raz przy wejściu na widok. Niczego nie usuwa: wyłączenie
to znacznik w `StartupApproved`, ten sam, którego używa Menedżer zadań Windows. Wpisy wspólne dla wszystkich kont zmienia druga kopia programu
(`--autostart`), uruchomiona za zgodą administratora tylko na tę jedną zmianę. Usług i Harmonogramu zadań widok nie pokazuje.

## Benchmark

Czwarta karta ekranu Komputer (`ui/czesci/benchmark.js`, `ui/ekrany/_benchmark.html`). Mierzą gotowe programy, pobierane z ich oficjalnych stron
przy pierwszym teście i uruchamiane osobno: 7-Zip (procesor), clpeak (pamięć i karta graficzna), DiskSpd (dysk).
Wersje i sumy kontrolne są na stałe w `benchmark.rs`. Po zmianie którejś wersji zwiększ `WERSJA`, bo wtedy starych wyników nie wolno porównywać z nowymi.

Wyniki zapisuje program, nie okno, więc test działa dalej po schowaniu okna. Ostatnie 50 leży w `dane.json` pod kluczem `benchmark`.
Plik testowy dysku (1 GB) znika po teście, a po nagłym wyłączeniu komputera przy następnym starcie programu.

Tych programów nie dołączaj do repozytorium ani do instalatora. clpeak ma licencję GPL-3.0, 7-Zip LGPL, a gotowy DiskSpd warunki Microsoftu,
które nie pozwalają go rozpowszechniać (na MIT jest tylko jego kod źródłowy).

## PDF, tekst z ekranu, nagrywanie, porządki

Ekrany są w `ui/ekrany/_pdf.html`, `_tekst.html`, `_nagrywanie.html`, `_porzadki.html` i `_mini.html`, a ich działanie w `ui/czesci/pliki-pdf.js`,
`z-ekranu.js` i `porzadki.js`. Osobne okna to `ui/zaznacz.*` (przyciemniony ekran do zaznaczania, po jednym na monitor),
`ui/nagranie.*` (panel z czasem i przyciskiem Zakończ, niewidoczny na filmie) i `ui/mini.*`.

PDF: oryginał zawsze zostaje, wynik jest nowym plikiem. Pliku z hasłem program nie otworzy.

Tekst odczytuje mechanizm wbudowany w Windows, bez wysyłania obrazu. Języki zależą od pakietów zainstalowanych w systemie.

Nagrywa FFmpeg przez Windows Graphics Capture, a gdy to się nie uda, przez GDI. Dźwięk zbiera WASAPI i podaje go FFmpegowi przez połączenie lokalne.

Porządki niczego nie usuwają same. Pliki trafiają wyłącznie do Kosza, po zaznaczeniu i potwierdzeniu, i tylko te, które były na ostatniej liście
i od tego czasu się nie zmieniły. Jedna kopia duplikatu zawsze zostaje. Pilnuje tego `do_kosza` w `porzadki.rs`, nie ekran, i tak ma zostać.

## Automatyzacje

To narzędzie numer 14 na ekranie Narzędzia: `ui/ekrany/_automat.html` i `ui/czesci/automat.js`. Reguły zapisuje okno pod kluczem `automatyzacje`, a pracuje na nich
`automat.rs`, także przy zamkniętym oknie. Zamiana plików idzie przez zwykłą kolejkę (`dodaj_auto` w `zadania.rs`), za zadaniami dodanymi ręcznie.

Wątek `automat` istnieje tylko wtedy, gdy jakaś reguła jest włączona, i śpi, dopóki Windows nie zgłosi nowej nazwy w folderze. Nie pytaj folderów w pętli.
Wyjątki to dyski wymienne i sieciowe (co 30 sekund) oraz foldery, których chwilowo nie ma (co minutę).

Plik rusza dopiero wtedy, gdy przez 2 sekundy się nie zmienia i żaden program go nie trzyma. Niedokończone pobrania i pliki tymczasowe są pomijane.
Podfoldery nie są przeglądane. Pliki, które leżały w folderze przed włączeniem reguły, zostają nietknięte, chyba że ktoś potwierdzi „Tak, zrób”.
Znane pliki rozpoznaje po nazwie, z listy w `automatyzacje.json`. Plik podmieniony pod tą samą nazwą nie jest więc nowy.

Wynik automatyzacji nie uruchamia kolejnej, żeby dwie reguły nie napędzały się bez końca. Oryginał zostaje na miejscu. Do Kosza trafia tylko po włączeniu tej opcji,
gdy wszystkie reguły skończą, wynik istnieje, a oryginał się nie zmienił. Pilnuje tego `automat.rs` i tak ma zostać.

## Mini widget

Okno trzyma `mini.rs`, a rysuje `ui/mini.js`. Moduły mają stałe numery (0 procesor, 1 pogoda, 2 minutnik, 3 muzyka, 4 notatka, 5 pobieranie), zapisane w danych, więc nowe dopisuj na końcu.
Każdy moduł to pole 232 × 108, a rozmiar okna wynika z ich liczby, układu i wielkości. Te same liczby są w obu plikach.
Widget rośnie od tego brzegu ekranu, przy którym leży (`blizszy_rog`), dlatego uchwyt do zmiany wielkości stoi w przeciwnym rogu.

Moduł pracuje tylko wtedy, gdy jest włączony, a ekran świeci (`odswiez`). Procesor dostaje pomiar co 2 sekundy, kolejka postęp najwyżej co sekundę,
a muzyka tylko zmiany: `muzyka.rs` słucha odtwarzaczy przez Windows (GlobalSystemMediaTransportControls), a miejsce w utworze widget liczy sam.
Minutnik jest wspólny z kartą Czas w Organizerze i trzyma go `budzik.rs`.

Notatka pochodzi z Notatnika. To, co ktoś wpisze w widgecie, zapisuje Rust, a główne okno dostaje zmianę zdarzeniem `notatka` albo, gdy spało, po przebudzeniu (`pobudka`).

## Zrzuty ekranu i kolory

Program najpierw robi obraz każdego monitora (`zrzut` w `ekran.rs`), a dopiero potem otwiera okno `ui/kadr.*`, które go pokazuje.
Dlatego na zrzucie zostaje też otwarte menu, a okna po zamknięciu nic nie kosztują. Piksele idą między Rustem a oknem jako surowe bajty.
Rysowanie jest w `ui/czesci/rysunek.js`, ekrany w `_zrzuty.html` i `_kolory.html`, ich działanie w `ui/czesci/zrzuty.js`, a zapisy kolorów w `barwy.js`.

Zamazywanie uśrednia fragment do kilku dużych plam, dodaje do nich przypadkowe odchylenia i dopiero to rozmywa. Szczegółów nie ma więc w gotowym obrazie i tak ma zostać:
samo rozmycie albo drobna mozaika dają się czasem odwrócić.

Kolory dopisuje do danych Rust (`oddaj_kolory`), bo okna aplikacji może wtedy nie być. Skróty Alt + Shift + S i Alt + Shift + C włącza `ustaw_skroty`.
Ctrl + Alt z literą odpada, bo na polskiej klawiaturze to prawy Alt.

## Zgłaszanie błędów

Okno zgłoszenia otwiera przycisk na górnym pasku, widoczny na każdym ekranie (w motywie APPLE sama ikona obok lupy), a także menu użytkownika, wyszukiwarka i Ctrl + Shift + B.

Dziennik (`dziennik.txt` w lokalnym folderze danych, do 96 KB) powstaje tylko wtedy, gdy coś się nie uda. Trafiają do niego usterki z okien, nieudane polecenia
(`wolaj` w `ui/most.js`), ostatnie linie komunikatów FFmpeg i yt-dlp oraz awarie Rusta (`panic`). Nową porażkę, której nie widać w oknie, dopisuje `dziennik::zapisz`.

`oczysc` w `dziennik.rs` usuwa prywatne dane przed zapisem na dysk: ścieżki i nazwy plików (zostaje rozszerzenie), adresy stron (zostaje serwis), numery filmów,
adresy IP, e-maile, nazwę użytkownika i komputera. Zdania programu rozpoznaje po wzorach ze słowników, więc wstawiona w nie nazwa też znika.
Gdy dodajesz komunikat, który wstawia czyjąś treść w inny sposób, dopisz przypadek do testów w tym pliku.

Okno zgłoszenia to `ui/czesci/zgloszenie.js`, otwiera je Ctrl + Shift + B, menu użytkownika, Ustawienia, wyszukiwarka i przycisk Zgłoś w komunikacie o błędzie
(`sayZle` pokazuje go tylko przy tekście z `blad`). Zrzut robi WebView2 (`zdjecie` w `okno.rs`), więc nie ma na nim innych programów. Podgląd pokazuje dokładnie ten tekst, który trafi do pliku.
Plik to HTML w folderze Pobrane. Program niczego nie wysyła. Zasobnik ma zapis bez okna i bez zrzutu, na wypadek gdyby okno się nie otwierało.
Z ustawień idą same liczby i przełączniki, a ostatnie kroki to tylko nazwy ekranów i poleceń.

## Wersja w przeglądarce

`strona/` buduje okrojoną wersję z tych samych ekranów: `node strona/zbuduj.mjs` daje folder `dist-strona/` na hosting, a z `--jeden` także jeden plik HTML w `dist-strona-jeden/`, który otwiera się dwuklikiem.
Kod w `ui/` zostaje jeden. `strona/zmiany.mjs` opisuje różnice i przerywa budowanie, gdy zmieniany fragment zniknie. `strona/ui/rdzen.js` zastępuje polecenia Rusta, a `strona/ui/praca.js` liczy PDF, obrazy i kody QR poza ekranem. Pliki nie opuszczają przeglądarki.
Nowe zdania tłumaczy się w `strona/jezyki/`.

## Testy

    cargo test
    PLIKI=/katalog cargo test pliki_ -- --ignored

    PLIKI=/katalog LISTA=http://adres/lista.xml cargo test listy_ -- --ignored
    cargo test wkleja -- --ignored

    cargo test benchmark_naprawde -- --ignored --nocapture

Ostatnie dwa działają tylko w Windows: przedostatnie na chwilę zabiera klawiaturę, a ostatnie pobiera programy testujące i mierzy komputer. Drugie konwertuje prawdziwe pliki: `film1.mp4`, `film2.mp4`, `maly.mp4`, `nagranie.mp3`, `obraz.png`,
a także wszystkie pliki PDF z tego katalogu. `pliki_edytor` sam robi sobie film i sprawdza odwracanie co do klatki. Test nagrywania (`pliki_nagranie_ekranu`) potrzebuje ekranu i FFmpeg w `skladniki/`.

## Instalator

`src-tauri/windows/szablon.nsi` to szablon z Tauri CLI z trzema zmianami oznaczonymi „Heciek Tools:”. Aktualizacja nie uruchamia odinstalowania
starszej wersji, a przy zwykłym odinstalowaniu dane znikają dopiero po osobnym potwierdzeniu. Powód: 23.12.2026 po aktualizacji z oknami
z 0.26.1 na 0.26.2 zniknęły dane, a przyczyny nie udało się ustalić. Po podniesieniu wersji CLI przenieś zmiany do nowego szablonu.
Przed wydaniem zmian w instalatorze sprawdź w Wine, że aktualizacja z oknami zostawia `pl.heciek.tools` w Roaming i Local.

## Zużycie zasobów

Ruch na ekranie ma jedną pętlę (`klatki` i `budz` w `ui/app.js`), która śpi między klatkami i staje, gdy nic się nie rusza.
Nowe animacje dokładaj do niej. To, co zmienia się co sekundę, nie może animować się dłużej niż ułamek sekundy ani w pełnej
liczbie klatek ekranu, od tego są `--kroki` w `ui/styl.css`.

Pomiar i porównanie robi `narzedzia/pomiar/` w Chromium, z udawanym programem w Rust (`udawany.js`). Potrzebny jest pakiet playwright.
Liczby służą tylko do porównywania wersji ze sobą, bo nie obejmują WebView2, Rusta ani prawdziwej karty graficznej.

    node ui/zbuduj.mjs --pomiar
    node narzedzia/pomiar/zmierz.mjs dist
    node narzedzia/pomiar/porownaj.mjs stary/dist dist 0 7 8:de

`zmierz.mjs` podaje start, pamięć i pracę każdego ekranu, a `porownaj.mjs` sprawdza, czy ekrany wyglądają tak samo jak w starszej wersji.
Trzy rzeczy, które łatwo zepsuć: obrazy scenek wczytuje zawsze tych samych sześć obiektów (`jzO`), duże fragmenty szablonu mają w `widok.gen.js` własne funkcje,
żeby start nie tłumaczył wszystkich ekranów, a linia wykresu jest kopiowana na płótno, nie przesuwana stylem.

20 sekund po ostatniej zmianie ekranu interfejs woła `odetchnij`: program sprząta JavaScript, zgłasza WebView2 brak pamięci i na chwilę
ustawia niski poziom pamięci (`okno.rs`). Na Windows schodziło to ze 185 do 130 MB. Nazwy podzespołów i dyski na start okna pochodzą
z `podzespoly.json` z poprzedniego uruchomienia, a odczyt w tle poprawia je, gdy coś się zmieniło.
Animuj w CSS tylko `transform` i `opacity`, jedną animacją na właściwość i ze skończoną liczbą powtórzeń. Na ekranie 360 Hz każda inna kosztuje pół rdzenia.

## Skąd dane

Pogoda: Open-Meteo. Kursy walut: NBP. Speedtest: Cloudflare, a gdy odmawia, publiczne serwery LibreSpeed.
Ustawienia, notatki i statystyki zostają na komputerze.

## Cudze komponenty

Skin APPLE: rozciąganie gałki włącznika i wyspa z komunikatem powstały na podstawie darmowych komponentów
Fluid Toggle i Dynamic Island z dinggao.design (autor: Dinggao, licencja MIT, tekst w `LICENCJE.md`).
Są przepisane z WebGL na CSS. Płatnych komponentów (Pro) z tej biblioteki nie używamy i nie wolno ich kopiować.

Ikony: zestaw Lucide 1.95.0 (https://lucide.dev, licencja ISC, tekst w `ui/licencja-lucide.txt`, trafia też do instalatora). Nie rysujemy własnych.
- Nowa ikona w szablonie: `node narzedzia/ikony.mjs <folder pakietu lucide-static> nazwa` wypisuje ścieżkę do `<path d>`.
- Nowa ikona w JS: `L['nazwa']` z `ui/czesci/lucide.js`, a potem to samo polecenie bez nazwy, które tworzy ten plik od nowa.
- Wielkość i grubość kreski: 12 i 14 px 2.25 (ptaszek w polu wyboru 3), 16 px 2, od 18 do 24 px 1.75, 28 i 32 px 1.5, większe 1.25. Kręcące się kółko 2.
- Ptaszek z animacją (klasa `ck`) ma ścieżkę `M4 12l5 5L20 6`, żeby rysował się od lewej.
