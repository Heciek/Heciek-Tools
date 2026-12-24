# Licencje cudzych elementów

Kod Heciek Tools, Copyright (C) 2026 Heciek, jest na licencji GNU GPL w wersji 3 ([LICENSE](LICENSE)). Program jest udostępniany bez żadnej gwarancji.
Poniższe elementy mają własne licencje, zgodne z GPL-3.0.

## W tym repozytorium

- **Ikony Lucide**, licencja ISC, część ikon z Feather na MIT: pełny tekst w [ui/licencja-lucide.txt](ui/licencja-lucide.txt).
- **Szablon instalatora** `src-tauri/windows/szablon.nsi` pochodzi z [Tauri CLI](https://github.com/tauri-apps/tauri) (Copyright (c) 2017 - Present Tauri Apps Contributors, MIT albo Apache-2.0), ze zmianami oznaczonymi „Heciek Tools:”.
- **Gałka włącznika i wyspa z komunikatem** w motywie APPLE powstały na podstawie darmowych komponentów Fluid Toggle i Dynamic Island z [dinggao.design](https://dinggao.design) (Copyright (c) Dinggao, MIT), przepisanych na CSS.

Wygląd części ekranów i animacji był wzorowany na [uiarc.dev](https://uiarc.dev) i [transitions.dev](https://transitions.dev). Kod napisano od nowa.

## Pobierane przy budowaniu

- [Inter](https://rsms.me/inter/): SIL Open Font License 1.1
- [Preact](https://preactjs.com): MIT
- [PDF.js](https://mozilla.github.io/pdf.js/): Apache-2.0
- [Tauri](https://tauri.app) i jego wtyczki: MIT albo Apache-2.0
- Tylko wersja w przeglądarce (`strona/`): [@cantoo/pdf-lib](https://github.com/cantoo-scribe/pdf-lib) i [fflate](https://github.com/101arrowz/fflate) na MIT, [jsQR](https://github.com/cozmo/jsQR) na Apache-2.0, [libheif-js](https://github.com/catdad-experiments/libheif-js) na LGPL-3.0
- Pozostałe biblioteki są w `package-lock.json` i `src-tauri/Cargo.lock`. Mają licencje MIT, Apache-2.0, BSD, ISC, MPL-2.0, BSL-1.0, Zlib, Unicode-3.0 i podobne.

## Pobierane przez program

Program ściąga te narzędzia z ich oficjalnych stron i uruchamia osobno. Nie ma ich w repozytorium ani w instalatorze: yt-dlp, FFmpeg, Deno, 7-Zip, clpeak i DiskSpd.

## Licencja MIT (dinggao.design, Tauri)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
