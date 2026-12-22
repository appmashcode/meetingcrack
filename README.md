# BridgeTalk: Real-time Meeting Copilot

A Windows desktop app that listens to Google Meet, Microsoft Teams and Zoom meetings, translates everything into your language, detects questions, and suggests an answer to say in the language of the meeting.

## Features

| Feature | What it does |
|---|---|
| **Meeting sources** | Listens to the computer's system audio, so it works with Meet, Teams, Zoom and any other app. No bot joins the meeting. |
| **Meeting modes** | Client Call (project, skills & portfolio, rates & availability, custom), Interview (skills & portfolio, job details, salary & availability, custom), Standup (daily update, agenda, tasks, custom) |
| **Real-time AI** | Speech-to-text (Groq Whisper), language detection, question detection, answers from your context (CV/project), conversation memory |
| **Translation** | Whatever language the other person speaks, the meaning appears below in your language (Roman Urdu by default) |
| **Answer controls** | Short/Medium/Long; Simple English/Professional/Friendly/Technical/Confident; Simplify; Explain Question; optional Turbo answers |
| **Private overlay** | Always-on-top window that is hidden from screen sharing; "Top center (under the camera)" or right side |
| **Pronunciation** | Easy pronunciation for hard words in the answer |
| **Filler phrases** | A ready sentence to start speaking while the answer loads ("That's a great question…") |
| **Say it** | Type in Urdu or Roman Urdu and get a sentence to say in English (or the meeting's language) |
| **Phrases** | Ready-made sentences such as "Could you repeat that?", copied with one click |
| **Speaker labels** | "Them" (the meeting) and "You" (your mic) are kept apart |
| **Summary** | After the meeting: summary, key points and action items (in English and your language) |
| **Multiple Groq accounts** | Add several keys; when one hits its limit or is rejected, the app switches to the next automatically |
| **Windows 11 look** | Light Fluent theme with the acrylic background on Windows 11, maximize/restore like any Windows app |
| **Hotkeys** | See below |

### Hotkeys

They are only active during a live session, so they never take over other apps' shortcuts.

| Keys | Action |
|---|---|
| `Ctrl+Shift+Space` | Answer now (last question) |
| `Ctrl+Shift+E` | Explain the question |
| `Ctrl+Shift+S` | Simplify the answer |
| `Ctrl+Shift+L` | Pause / resume listening |
| `Ctrl+Shift+H` | Hide / show the window |
| `Ctrl+Shift+V` | Answer what you copied: a question, or a screenshot (`Win+Shift+S`) |

### Asking by paste

A question does not have to be spoken. Copy it from a chat, a test page or an email, or take a
screenshot with `Win+Shift+S`, then press `Ctrl+Shift+V` from any app, or use the paste button in
the meeting window's title bar. The ask bar under the transcript is always on screen: type or
paste a question, paste a screenshot or drop an image, and press Enter. Listening goes on while
it is answered. Screenshots are read with the OCR built into Windows, offline and
in under a second, so any answer engine (the local AI included) can answer them.

## Running the app

Requirements: Node.js 20+ and Windows 10/11.

```bash
npm install
npm run dev          # development mode
```

If `npm install` fails while downloading Electron (slow internet):

```powershell
$env:ELECTRON_SKIP_BINARY_DOWNLOAD='1'; npm install
node node_modules/electron/install.js
```

### Groq API key (free)

1. Open https://console.groq.com/keys and sign in with Google.
2. Click **Create API Key** and copy the key (`gsk_…`).
3. In the app, open **Settings → Groq Accounts**, enter a name, paste the key and click **Add & Test**.

Repeat with more accounts if you like. Keys are stored on your computer with Windows encryption (DPAPI), never in code or in the repository.

In development, the app also imports keys from environment variables or from a `.env.local` file in the project folder (gitignored):

```
GROQ_API_KEY_ALICE=gsk_...
GROQ_API_KEY_BOB=gsk_...
```

Each `GROQ_API_KEY_<NAME>` becomes an account called `<Name>`; a plain `GROQ_API_KEY` becomes "Default".

### Local speech recognition (free, no limits)

**Settings → Speech recognition → Install** downloads [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and a Whisper model to `%LOCALAPPDATA%\BridgeTalk\whisper` (about 1.3 GB with an NVIDIA GPU: CUDA build + `large-v3-turbo`; about 200 MB without: CPU build + `small`). The app then runs `whisper-server` on `127.0.0.1` and transcribes every line on your computer. On a GTX 1070 a line takes about 0.2–0.3 s, as fast as Groq, with no daily limit, so Groq's limit is left for answers. If local Whisper is off or fails, Groq Whisper takes over automatically.

### Backup AI (free)

When every Groq account is at its limit, translation and answers move to **Cloudflare Workers AI** (`gpt-oss-20b`), then **Google Gemini** (`gemini-3.1-flash-lite`), and back to Groq once its limit refills. Add them in **Settings → Backup AI**, or in `.env.local`:

```
CLOUDFLARE_ACCOUNT_ID_ALICE=...
CLOUDFLARE_API_TOKEN_ALICE=...
GEMINI_API_KEY_ALICE=...
```

Measured time to the first words of an answer: Groq 0.1–0.6 s, backups 0.7–1.5 s.

### Local AI (last backup)

If Groq, Cloudflare and Gemini are all busy or there is no internet, answers come from a small model on your own graphics card: [llama.cpp](https://github.com/ggml-org/llama.cpp) `llama-server` with **Qwen3.5-4B** (Q4_K_M, 3 GB; CUDA 12.4 build, because CUDA 13 no longer supports GTX 10-series cards). It is slower and simpler than the cloud models but has no limit. It is installed from **Settings → Who listens and who answers** into `%LOCALAPPDATA%\BridgeTalk\llm`, and it is loaded only during a live session, so the graphics card's memory is free the rest of the time.

**Settings → Who listens and who answers** shows both lists in order (main first, then backups), which ones are switched on, and which one is working right now. Use the arrows to change the order (the top one that is on becomes the main) and the switch to turn any engine off, Groq included.

### Meeting window

When listening starts, the meeting window opens as a wide bar along the top of the screen, so the sides and bottom stay free for other work. Move or resize it and it opens there next time. The pin button in its title bar (or **Settings → Meeting window → Pin the window**) locks it in place: it cannot be dragged, resized or maximized by accident until you unpin it. The eye button sets how see-through it is (30–100%) and can put the window back at the top.

### Tray and start with Windows

The app keeps an icon in the tray by the clock: click it to open the app, right-click for **Start with Windows** and **Quit**. The close button hides the window to the tray. With **Start with Windows** on (the default), the app opens quietly in the tray when you sign in. Both are in **Settings → Windows**.

## Building an installer (.exe)

```bash
npm run dist
```

This creates `BridgeTalk-Setup-1.0.0.exe` in the `release/` folder, which any Windows user can install. The app starts once the installer finishes and from then on with Windows. Without a code-signing certificate, Windows shows an "Unknown publisher" warning (More info → Run anyway).

### First start on a new computer

The first time BridgeTalk opens, a short setup:

1. **Your computer**: checks Windows 10/11 64-bit, memory (8 GB minimum, 16 GB recommended), processor (4 cores minimum, 6 recommended), an NVIDIA graphics card (6 GB or more recommended; without one the AI runs on the processor, more slowly), free disk space and internet.
2. **Where to save**: choose the drive or folder for the AI models (about 5 GB with an NVIDIA card, 4 GB without), with the free space of each drive.
3. **Download**: Whisper and the local AI download with a progress bar, speed and time left. Pause and Resume at any time; a download cut off by a lost connection or a closed app goes on from where it stopped.
4. **Ready**: the app opens with the local AI on.

**Settings → AI models → Set up again** runs it once more, for example to use another drive.

## How it works

```
System audio (Them) ─┐
                     ├─► VAD (cuts at pauses) ─► WAV ─► local Whisper (GPU) or Groq Whisper ─► text + language
Mic (You) ───────────┘
Their line ─► fast model: translation + "is this a question?"
Obvious question ─► answer starts right away, in parallel with translation
Question ─► smart model + CV/context + recent conversation ─► streamed answer (same language) + meaning + pronunciation
```

Chat requests go to Groq first; when Groq is at its limit they go to Cloudflare, then Gemini, then the local AI. Requests go through Electron's network stack (HTTP/2, reused connections) and the connection is kept warm during a live session, so answers do not wait for a new handshake.

| File | Purpose |
|---|---|
| `src/main/index.ts` | Window, overlay, system audio permission (loopback), hotkeys, IPC |
| `src/main/groq.ts` | OpenAI-compatible client for Groq, Cloudflare and Gemini (retries, account failover, rate-limit tracking, errors) |
| `src/main/whisper.ts` | Local Whisper: download, install, run `whisper-server`, transcribe |
| `src/main/localLlm.ts` | Local AI (last backup): download, install, run `llama-server` during live sessions |
| `src/main/aiStatus.ts` | Which engine is working now and which backups are resting |
| `src/main/prompts.ts` | All AI prompts |
| `src/main/ai.ts` | Transcribe, analyze, answer, explain, compose, summary; provider fallback |
| `src/main/store.ts` | Settings, encrypted Groq accounts and backup keys |
| `src/main/files.ts` | CV/JD file import (PDF, DOCX, TXT) |
| `src/renderer/src/audio/` | Audio capture, VAD segmenter, WAV encoder |
| `src/renderer/src/hooks/useSession.ts` | All live session logic |
| `src/renderer/src/setup/` | Setup screens |
| `src/renderer/src/live/` | Live overlay screens |

## Groq free limits

The free tier has per-day request limits and per-minute token limits, counted separately for each model and each account (at the time of writing: 100 requests a day per model, including Whisper). **Settings → Groq limits** shows what is left for every account and model, and the live overlay shows a small "N left" counter when the model that will run out first is getting low. When a limit is reached, the app switches to another account if you added one, otherwise it shows a message. Ways to save:

- Add more than one Groq account in Settings.
- Turn off **Answers → "Answer questions by themselves"** and ask for answers only with `Ctrl+Shift+Space`.
- Keep different models for translation and answers (the default: `openai/gpt-oss-20b` and `openai/gpt-oss-120b`), so each has its own daily limit. **Turbo answers** puts both on the fast model, which is quicker but shares one limit.
- Install local Whisper: then speech recognition uses no Groq requests at all.
- Add the free backups (Cloudflare, Gemini) so answers keep coming when Groq runs out.

## Tips

- Use **headphones**, otherwise the mic picks up the meeting audio again.
- Before the meeting, add your CV or project details on the **Meeting** page.
- macOS is not supported yet (system audio capture needs separate work).
