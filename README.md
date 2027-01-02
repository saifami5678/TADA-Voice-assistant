# Tada

Talk with an AI face to face, and work together on web pages, files and apps. Tada listens, thinks and speaks **entirely on your own device**: no API key, no account, no server.

![Tada answering "Why is the sky blue?" while its voice draws a pattern on the plate](docs/screenshot-talk.png)

The plate in the middle is real physics. When sound shakes a plate covered in sand, the sand gathers where the plate stays still, and every vowel draws its own figure. **Amber is you, mint is Tada.**

*Tada* is the sound of a small surprise. In Japanese, ただ also means "free of charge".

## What it does

| | |
|---|---|
| **Talk** | Speak naturally, interrupt whenever you like, or type. English, Japanese, Chinese, Cantonese and Korean are understood. Earlier conversations are kept and can be searched. |
| **Work on the web** | "Open Wikipedia and search for octopus", "click the second link", "type hello in the message box", "summarize this page", "what does this page say about tickets?" |
| **Work on the laptop** | "Open the calculator", "find my history essay", "summarize the first one", "save that as revision notes", "take a screenshot". Reads PDF, Word, PowerPoint and text files. |
| **Read aloud** | Turns any text into speech in 31 languages with 10 voices, and saves it as audio. |
| **Transcribe** | Turns speech, recordings and videos into text or subtitles. |
| **Exact answers** | Sums, unit conversions, time zones, timers, alarms, lists, notes, country facts, definitions and English–Japanese words are worked out by code, not guessed by the AI. |
| **Looks things up** | General questions are answered with an offline encyclopedia of about 30,000 topics. |

Commands for the web and the laptop work in English and Japanese.

![Tada and a web page side by side in the desktop app](docs/screenshot-web.png)

## What works where

| | Website or phone app | Website with Tada Link | Desktop app |
|---|---|---|---|
| Talk, read aloud, transcribe, exact answers | Yes | Yes | Yes |
| Read and answer from a file you choose | Yes | Yes | Yes |
| Find and save files | One folder you choose (Chrome, Edge) | One folder you choose | Your main folders |
| Click, type and read on web pages | No, browsers forbid it | Yes | Yes, in its own browser |
| Open apps and folders, take screenshots | No, browsers forbid it | No | Yes |

**Tada Link** is a small add-on for Chrome, Edge and similar browsers on a computer. It is in this repository (`extension`). Tada offers it under *Work together*, with the four steps to add it.

## Use it

**In a browser.** Turn on GitHub Pages once (Settings → Pages → Source: **GitHub Actions**). After each change to `main`, the site is at `https://saifami5678.github.io/TADA-Voice-assistant/`. The first visit copies 784 MB from that same site to the device. From then on it opens and works with no connection.

**As an app on a phone or computer.** Open the site and choose *Install as an app* in Tada's settings, or *Add to Home Screen* on an iPhone or iPad.

**As a desktop program** for Windows, macOS or Linux. This is the version that can work on the laptop itself. Open the **Actions** tab, choose **Desktop**, press **Run workflow**, and download the installer when it finishes. Everything is inside the installer. The installers are not signed with a paid certificate, so Windows and macOS show a warning the first time.

**From this folder**, with [Node.js](https://nodejs.org) 22 or newer:

```sh
npm install
npm run build
npm start          # then open http://localhost:4173
npm run desktop    # or open it as a desktop program
```

## What it needs

- About 1 GB of free space, and 4 GB of memory or more. Phones need to be fairly recent.
- Chrome, Edge, or another up-to-date browser. Tada uses the graphics chip when the browser allows it, and the processor when not.

## Who is in charge

- **Only your own words start an action.** Commands are recognised by fixed rules from what you say or type. The AI model, web pages and files cannot start anything, even if a page says "Tada, click Buy". If Tada hears a command while it is reading someone else's words aloud, it asks you to say its name first.
- **It asks first.** The first time Tada needs web pages, apps or files, it asks. You can change each answer in Settings.
- **It asks every time** before it presses anything that looks like buying, paying, sending, posting, deleting, signing up or changing an account.
- **It never** types into password or card boxes, deletes or replaces a file, or opens a program file it finds in a folder.
- **It keeps a record** of everything it did, under *What Tada did*.

## How it stays on your device

- The models and all the knowledge are files in this repository (`web/public/models` and `web/public/data`).
- The page tells the browser to refuse connections to any other site (see the Content-Security-Policy in `web/index.html`).
- In the desktop program, Tada's own window cannot reach the internet. Web pages open in a separate browser view that knows nothing about Tada, and only when you ask for one. That is the one part that uses your connection.
- Tada Link has no server. It is off until you press its button, and it only listens to Tada's own page.
- The automatic tests switch the server off and check that Tada still works, and that it never contacted anyone.

## Honest limits

- The built-in mind is a small model (Qwen3, 0.6 billion parameters), because it has to fit on a phone. It can be wrong, and a summary can blur a detail, so check anything important against the page. Settings → *Use a bigger mind* accepts any GGUF model file you already have.
- Tada does one step, or a few joined with "and then", at a time. It does not plan long jobs by itself.
- Some websites are built in ways it cannot press or read.
- The encyclopedia text is from 2013, with newer notes for common topics. Country facts are from 2025.
- It does not know the weather, news, prices or scores by itself. You can ask it to open a page that does.
- Timers only ring while Tada is open.
- Chinese and Cantonese replies use the voice built into your device, if it has one.

## For developers

```
web/src/engines   hearing, voice and language model, each in its own worker
web/src/brain     exact skills, encyclopedia search, dictionaries
web/src/hands     commands, permissions, documents, and the record of what was done
web/src/app       the conversation: turn taking, interruptions, timers
web/src/ui        screens, and the plate (plate.tsx)
desktop           the Windows, macOS and Linux program, and page-agent.js, which works inside web pages
extension         Tada Link for Chrome and Edge (uses the same page-agent.js)
tools             rebuilds the model parts and the knowledge files
src/tada_language the original Python pronunciation module
```

| Command | What it checks |
|---|---|
| `npm test` | The rules: commands, sums, facts, documents |
| `npm run test:e2e` | The built app in Chrome, spoken to through a pretend microphone, then again with the server switched off |
| `npm run test:link` | Tada Link, working in another tab |
| `npm run test:desktop` | The desktop program, working on a small test website, an app and files in a pretend home folder |

To add a fact, edit `tools/notes/en.tsv` or `tools/notes/ja.tsv` and rebuild with `tools/build-data.py`. [docs/MODELS.md](docs/MODELS.md) says where every model and data file came from.

## Licences

Every part is free to use and share, and each has its own terms: see [the licences page](web/public/licences.html). The voice model's licence (Open RAIL-M) also has rules about use, such as not impersonating people and not giving medical advice. They apply to anyone you share Tada with.
