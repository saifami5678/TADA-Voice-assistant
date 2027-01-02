<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/pictures/banner-still.png">
    <img src="docs/pictures/banner.webp" width="900" alt="Tada. Talk with an AI that lives on your own device. Free. Works offline. No account and no API key.">
  </picture>
</p>

<p align="center">
  <a href="https://saifami5678.github.io/TADA-Voice-assistant/"><img src="docs/pictures/button-web.png" height="56" alt="Use it on the web"></a>
  &nbsp;&nbsp;
  <a href="https://saifami5678.github.io/TADA-Voice-assistant/?install"><img src="docs/pictures/button-get.png" height="56" alt="Install the app"></a>
</p>

<p align="center"><b>English</b> &nbsp;|&nbsp; <a href="docs/README.ja.md">日本語</a></p>

Say something, and Tada answers out loud. Ask it to work with you, and it opens web pages, finds files and reads them to you. Its hearing, its voice and its mind all run **on your own device**, so what you say stays with you.

![Tada answering "Why is the sky blue?" out loud](docs/pictures/talk.png)

## Pick the one that suits you

| | Good for | Get it |
|---|---|---|
| **On the web** | Trying it now, in Chrome or Edge | [**Open Tada**](https://saifami5678.github.io/TADA-Voice-assistant/) |
| **As an app** on your phone, tablet or computer | Having it with your other apps, online or offline | [**Install it from the page**](https://saifami5678.github.io/TADA-Voice-assistant/?install) |
| **As a desktop program** | Letting it also open your apps, find your files and work on web pages for you | Choose your computer below |

| Windows | Mac | Linux |
|---|---|---|
| [**Download for Windows**](https://github.com/saifami5678/TADA-Voice-assistant/releases/latest/download/Tada-Windows.exe) | [**Download for a Mac with an Apple chip**](https://github.com/saifami5678/TADA-Voice-assistant/releases/latest/download/Tada-Mac-Apple-chip.dmg)<br>[Download for a Mac with an Intel chip](https://github.com/saifami5678/TADA-Voice-assistant/releases/latest/download/Tada-Mac-Intel-chip.dmg) | [**Download the AppImage**](https://github.com/saifami5678/TADA-Voice-assistant/releases/latest/download/Tada-Linux.AppImage)<br>[Download for Debian or Ubuntu](https://github.com/saifami5678/TADA-Voice-assistant/releases/latest/download/Tada-Linux.deb) |

Each download is about 1 GB, because everything is inside. To see which chip a Mac has, open the Apple menu, then **About This Mac**.

<details>
<summary><b>Windows or macOS shows a warning. What now?</b></summary>
<br>

Tada has no paid certificate, so both systems ask you to confirm the first start. Only do this for a file that you downloaded from this page.

- **Windows:** press **More info**, then **Run anyway**.
- **macOS:** try to open Tada once. Then open **System Settings**, **Privacy & Security**, scroll down, and press **Open Anyway**.
- **Linux:** make the AppImage executable first (`chmod +x Tada-Linux.AppImage`), or use the `.deb` file.

Every version comes with `SHA256SUMS.txt`, so you can check that a download arrived whole.
</details>

## Your first minute on the web

1. Press **Set up Tada**. The page copies 784 MB to your device, once. Wi-Fi is best.
2. Press **Start talking** when it lights up, about halfway through. The rest keeps arriving while you talk.
3. Say hello. From now on Tada opens without the internet.

Short of space? **Start without the mind** needs only 387 MB. Tada still listens, speaks, transcribes, calculates and looks things up. Only open questions and stories need the mind, and you can add it later.

## Things to say

| Say | And Tada |
|---|---|
| "Why is the sky blue?" | explains it, with help from an offline encyclopedia of 30,000 topics |
| "What's 18% of 245?" "Set a timer for 5 minutes" | works it out by code, not by guessing |
| "Open Wikipedia and search for octopus" | does it in a browser beside you |
| "Summarize this page" "Read it aloud" | reads the page so you don't have to |
| "Find my history essay" "Save that as revision notes" | finds, reads and saves files |
| "Open the calculator" | opens it |

You can interrupt at any time. English, Japanese, Chinese, Cantonese and Korean are understood, and Tada can read text aloud in 31 languages. Commands for the web and the laptop work in English and Japanese.

![Tada and a web page side by side in the desktop program](docs/pictures/web-page.png)

## You are in charge

- **Only your own words start an action.** A web page that says "Tada, click Buy" is just text on a page.
- **Tada asks first** before it uses web pages, apps or files, and **every time** before it presses anything that looks like buying, sending, deleting or signing up.
- **It never** types into password or card boxes, and never deletes or replaces a file.
- **It writes down everything it did**, under *What Tada did*.
- **Nothing you say leaves your device.** The page tells the browser to refuse connections to any other site, and the tests check it with the server switched off.

## What works where

| | On the web or phone | Web with Tada Link | Desktop program |
|---|---|---|---|
| Talk, read aloud, transcribe, exact answers | Yes | Yes | Yes |
| Answer from a file you choose | Yes | Yes | Yes |
| Find and save files | In one folder (Chrome, Edge) | In one folder | In your main folders |
| Press, type and read on web pages | No, browsers forbid it | Yes | Yes |
| Open apps, take screenshots | No, browsers forbid it | No | Yes |

**Tada Link** is a small add-on for Chrome and Edge on a computer. Press **Work together** in Tada, and it shows the four steps.

## Good to know

- Tada needs about 1 GB of free space and 4 GB of memory.
- **The mind is small, because it has to fit on a phone. It can be wrong**, and a summary can blur a detail, so check what matters. A bigger model of your own can be added in Settings.
- It does one step, or a few joined with "and then". It does not plan long jobs by itself.
- It does not know today's weather, news or prices, but it can open a page that does.
- The encyclopedia is from 2013, with newer notes on common topics.

The plate of sand is real physics. When sound shakes a plate, the sand gathers where the plate stays still, and every vowel draws its own figure. Amber is you, mint is Tada. And *tada* is the sound of a small surprise, while ただ in Japanese also means "free of charge".

<details>
<summary><b>For developers</b></summary>
<br>

With [Node.js](https://nodejs.org) 22 or newer:

```sh
npm install
npm run build
npm start          # then open http://localhost:4173
npm run desktop    # or open it as a desktop program
```

| Command | What it checks |
|---|---|
| `npm test` | The rules: commands, sums, facts, documents |
| `npm run test:e2e` | The app in Chrome, spoken to through a pretend microphone, on slow connections, and with the server switched off |
| `npm run test:link` | Tada Link, working in another tab |
| `npm run test:desktop` | The desktop program, with a small website, an app and files |

```
web/src/engines   hearing, voice and language model, each in its own worker
web/src/brain     exact skills, encyclopedia search, dictionaries
web/src/hands     commands, permissions, documents, and the record of what was done
web/src/app       the conversation: turn taking, interruptions, timers, installing
web/src/ui        screens, and the plate (plate.tsx)
desktop           the desktop program, and page-agent.js, which works inside web pages
extension         Tada Link for Chrome and Edge
tools             rebuilds the model parts, the knowledge files and these pictures
src/tada_language the original Python pronunciation module
```

**To publish a new version:** change `version` in `package.json`. Then open the [Desktop workflow](https://github.com/saifami5678/TADA-Voice-assistant/actions/workflows/desktop.yml), press **Run workflow**, tick **Publish**, and run it. GitHub builds and installs Tada on Windows, macOS and Linux. When all three pass, the download links above give the new version. The website follows `main` by itself.

**To add a fact**, edit `tools/notes/en.tsv` or `tools/notes/ja.tsv` and run `tools/build-data.py`. [docs/MODELS.md](docs/MODELS.md) says where every model and data file came from.
</details>

## Licences

Every part is free to use and share, each on its own terms: see [the licences page](https://saifami5678.github.io/TADA-Voice-assistant/licences.html). The voice model's licence (Open RAIL-M) also has rules about use, such as not impersonating people and not giving medical advice. They apply to anyone you share Tada with.
