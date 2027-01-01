# Tada

A voice assistant that listens, thinks and speaks **entirely on your own device**. No API key, no account, no server, no internet.

![Tada answering "Why is the sky blue?" with the pronunciation above each word](docs/screenshot-talk.png)

*Tada* is the sound of a small surprise. In Japanese, ただ also means "free of charge".

## What it does

| | |
|---|---|
| **Talk** | Speak naturally, interrupt whenever you like, or type. English, Japanese, Chinese, Cantonese and Korean are understood. |
| **Read aloud** | Turns any text into speech in 31 languages with 10 voices, and saves it as audio. |
| **Transcribe** | Turns speech, recordings and videos into text or subtitles. |
| **Exact answers** | Sums, unit conversions, time zones, timers, alarms, lists, notes, country facts, definitions and English–Japanese words are worked out by code, not guessed by the AI. |
| **Looks things up** | General questions are answered with an offline encyclopedia of about 30,000 topics. |

The yellow chart is the phonetic alphabet's map of vowels. The dot shows where the mouth is, yours while you speak and Tada's while it does.

## Use it

**In a browser.** Turn on GitHub Pages once (Settings → Pages → Source: **GitHub Actions**). After each change to `main`, the site is at `https://saifami5678.github.io/TADA-Voice-assistant/`. The first visit copies 784 MB from that same site to the device. From then on it opens and works with no connection.

**As an app on a phone or computer.** Open the site and choose *Install as an app*, or *Add to Home Screen* on an iPhone or iPad.

**As a desktop program** for Windows, macOS or Linux. Open the **Actions** tab, choose **Desktop**, press **Run workflow**, and download the installer when it finishes. Everything is inside the installer. The installers are not signed with a paid certificate, so Windows and macOS show a warning the first time.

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

## How it stays on your device

- The models and all the knowledge are files in this repository (`web/public/models` and `web/public/data`).
- The page tells the browser to refuse connections to any other site (see the Content-Security-Policy in `web/index.html`).
- The desktop program refuses every request that is not for one of its own files, and cannot look up internet addresses at all.
- The automatic tests switch the server off and check that Tada still works, and that it never contacted anyone.

## Honest limits

- The built-in mind is a small model (Qwen3, 0.6 billion parameters), because it has to fit on a phone. It can be wrong, especially about details, recent events and anything in Japanese beyond the topics it has notes for. Settings → *Use a bigger mind* accepts any GGUF model file you already have.
- The encyclopedia text is from 2013. Country facts are from 2025.
- It cannot know the weather, news, prices or scores.
- Timers only ring while Tada is open.
- Chinese and Cantonese replies use the voice built into your device, if it has one.

## For developers

```
web/src/engines   hearing, voice and language model, each in its own worker
web/src/brain     exact skills, encyclopedia search, dictionaries
web/src/app       the conversation: turn taking, interruptions, timers
web/src/ui        screens
desktop           the Windows, macOS and Linux program
tools             rebuilds the model parts and the knowledge files
src/tada_language the original Python pronunciation module
```

`npm test` runs the unit tests. `npm run test:e2e` opens the built app in Chrome, speaks to it through a pretend microphone, and repeats that with the server switched off. `npm run test:desktop` does the same for the desktop program.

To add a fact, edit `tools/notes/en.tsv` or `tools/notes/ja.tsv` and rebuild with `tools/build-data.py`. [docs/MODELS.md](docs/MODELS.md) says where every model and data file came from.

## Licences

Every part is free to use and share, and each has its own terms: see [the licences page](web/public/licences.html). The voice model's licence (Open RAIL-M) also has rules about use, such as not impersonating people and not giving medical advice. They apply to anyone you share Tada with.
