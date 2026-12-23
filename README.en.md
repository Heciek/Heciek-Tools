<p align="right"><a href="README.md">Polski</a> · <b>English</b></p>

<p align="center">
  <img src="grafiki/en/baner.webp" alt="Heciek Tools: everyday tools in one window" width="100%">
</p>

<h3 align="center">Video downloads, conversion, editing, screenshots and PC monitoring in one lightweight app.</h3>

<p align="center">
  <a href="../../releases/latest"><b>Download for Windows 11</b></a>
  &nbsp;·&nbsp;
  <a href="#installation">How to install</a>
  &nbsp;·&nbsp;
  <a href="#reporting-problems">Report a problem</a>
</p>

<p align="center">
  <a href="film/film-en.mp4?raw=true"><img src="grafiki/en/zajawka.webp" alt="A teaser of the Heciek Tools video" width="100%"></a>
  <br>
  <a href="film/film-en.mp4?raw=true">Download the full video (41 s, with sound, 9 MB)</a>
</p>

The installer is 6 MB and needs no account or administrator rights. The app is written in Rust, and when you're not using it, it goes to sleep and frees up memory.

> [!NOTE]
> This is an early test version. If something doesn't work, [let us know](#reporting-problems).

<img src="grafiki/en/pulpit.webp" alt="The Home screen in dark and light versions" width="100%">

## What it does

### Downloads

Paste a link from YouTube, TikTok, X or one of over a thousand other sites and pick the quality. You can save a video, just the audio or an image, as well as a whole playlist, a channel or only a selected clip.

<img src="grafiki/en/pobieranie.webp" alt="The Downloads screen with quality options and a queue" width="100%">

### Editing

Cut, join and arrange clips on a timeline. Change the speed, rotation and volume, play a clip backwards and add music on a separate track. Your project saves itself.

<img src="grafiki/en/edycja.webp" alt="The video editor with a timeline and an audio track" width="100%">

### Conversion

Drag in your files, pick a format and you're done. It handles video, audio and images, including HEIC photos from your phone. You can also right-click a file in Windows.

<img src="grafiki/en/konwersja.webp" alt="Converting several files at once" width="100%">

### Your PC under control

See what is using your processor, graphics card, memory and disk. Close a program that has frozen, turn off startup apps you don't need, benchmark your hardware and find the files that take up space.

<img src="grafiki/en/wykresy.webp" alt="A processor load chart and a list of programs" width="100%">

### Mini widget

Processor, weather, timer, music, a note and downloads, always at hand on the Windows desktop. You choose what it shows.

<img src="grafiki/en/mini-widget.webp" alt="The mini widget with processor, weather, timer and music" width="100%">

### Seventeen themes

Dark, light and with moving backgrounds. You pick the accent colour too.

<img src="grafiki/en/motywy.webp" alt="Eight app themes shown in one window" width="100%">

<details>
<summary><b>See the other features</b></summary>

<br>

| Where | What you'll find there |
| --- | --- |
| **Screen** | Screenshots with arrows, text and blurring, recording with sound, text from the screen, a colour picker, a ruler |
| **Documents** | A viewer for DOCX, DOC, ODT, RTF, PDF, TXT and Markdown, plus joining, splitting and shrinking PDFs |
| **Internet** | Speed test, ping, connection route, devices on your network |
| **Organizer** | Calendar with holidays, tasks, notes, timer, stopwatch and alarms |
| **Weather** | Hourly and 7-day forecasts for your cities |
| **Automations** | New files in a chosen folder are converted, copied or sorted for you |
| **Tools** | Calculator, unit and currency converter, QR codes, text counter, random draw |
| **Quick window** | Calculations, downloads, tools and clipboard history under Alt + Space |

You can hide the screens you don't use. The app is available in Polish, English, German, Spanish, French, Czech, Japanese and Chinese.

<img src="grafiki/en/automatyzacje.webp" alt="A list of folder automations" width="100%">
<img src="grafiki/en/internet.webp" alt="The speed test and its history" width="100%">
<img src="grafiki/en/organizer.webp" alt="The calendar in the Organizer" width="100%">

</details>

## Installation

1. Open the [latest release](../../releases/latest) and download the file `Heciek-Tools-…-instalator.exe`.
2. Run it. Windows may show a “Windows protected your PC” window. Choose **More info**, then **Run anyway**.
3. Go through the installer. The first time you start the app, it asks for your language, the look and the modules you want to use.

The first time you download or convert something, the app fetches the components it needs, about 160 MB in total. This happens only once.

**Why the warning?** The installer has no paid digital signature, so Windows doesn't recognise its publisher. Only download it from this page. Every release description includes a checksum you can compare.

**No “Run anyway” button?** Smart App Control is probably on. It blocks unsigned programs and [doesn't allow exceptions](https://support.microsoft.com/windows/smart-app-control-faq-285ea03d-fa88-4d56-882e-6698afdb7003). Don't turn it off just for this app, because it protects your whole computer.

**Updating:** download the newer installer and run it without uninstalling the old version. Save anything important first in Settings, under **Backup and data**.

## Reporting problems

1. Click **Report a problem** on the app's top bar (the bug icon) or press **Ctrl + Shift + B**.
2. Describe what happened. The app saves an HTML file in your Downloads folder.
3. [Create a report](../../issues/new/choose) and drag the file into it.

The app removes file names, web addresses and your user name from the log, but the window screenshot shows whatever was on screen. Reports are public, so look through the file before sending it and turn the screenshot off if you need to.

## Privacy

Your settings, notes, history and statistics stay on your computer. The app has no ads or accounts and never sends reports by itself. It goes online to download the videos you choose, its components, the weather and exchange rates, and to run network tests.

## Source code

Heciek Tools is open source under the [GPL-3.0](LICENSE) licence. You can use, change and share the code. If you distribute a modified version, you must share its source under the same licence.

The app is written in Rust and JavaScript. To build it you need Rust 1.90 and Node 22 or newer:

```
npm install
npx tauri build
```

The code and its [developer notes](CZYTAJ.md) are in Polish. Third-party licences are listed in [LICENCJE.md](LICENCJE.md).

## Built with

Downloads are powered by [yt-dlp](https://github.com/yt-dlp/yt-dlp), conversion and editing by [FFmpeg](https://ffmpeg.org). The window is built on [Tauri](https://tauri.app). Weather comes from [Open-Meteo](https://open-meteo.com) and exchange rates from the National Bank of Poland. The icons are from [Lucide](https://lucide.dev).

Only download material you have the right to, and follow the rules of each site. The screenshots on this page show sample data.
