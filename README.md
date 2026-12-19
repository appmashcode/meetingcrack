# Break Language Barrier: Real-time Meeting Copilot

A Windows desktop app that listens to Google Meet, Microsoft Teams and Zoom meetings, translates everything into your language, detects questions, and suggests an answer to say in the language of the meeting.

## Features

| Feature | What it does |
|---|---|
| **Meeting sources** | Listens to the computer's system audio, so it works with Meet, Teams, Zoom and any other app. No bot joins the meeting. |
| **Meeting modes** | Interview (CV upload, job description, company, custom), Standup (daily update, agenda, tasks, custom), Client Call (project, skills/portfolio, rates, custom) |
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

## Building an installer (.exe)

```bash
npm run dist
```

This creates `BreakLanguageBarrier-Setup-1.0.0.exe` in the `release/` folder, which any Windows user can install. Without a code-signing certificate, Windows shows an "Unknown publisher" warning (More info → Run anyway).

## How it works

```
System audio (Them) ─┐
                     ├─► VAD (cuts at pauses) ─► WAV ─► Groq Whisper ─► text + language
Mic (You) ───────────┘
Their line ─► fast model: translation + "is this a question?"
Obvious question ─► answer starts right away, in parallel with translation
Question ─► smart model + CV/context + recent conversation ─► streamed answer (same language) + meaning + pronunciation
```

Requests go through Electron's network stack (HTTP/2, reused connections) and the connection is kept warm during a live session, so answers do not wait for a new handshake.

| File | Purpose |
|---|---|
| `src/main/index.ts` | Window, overlay, system audio permission (loopback), hotkeys, IPC |
| `src/main/groq.ts` | Groq API client (retries, account failover, errors) |
| `src/main/prompts.ts` | All AI prompts |
| `src/main/ai.ts` | Transcribe, analyze, answer, explain, compose, summary |
| `src/main/store.ts` | Settings and encrypted Groq accounts |
| `src/main/files.ts` | CV/JD file import (PDF, DOCX, TXT) |
| `src/renderer/src/audio/` | Audio capture, VAD segmenter, WAV encoder |
| `src/renderer/src/hooks/useSession.ts` | All live session logic |
| `src/renderer/src/setup/` | Setup screens |
| `src/renderer/src/live/` | Live overlay screens |

## Groq free limits

The free tier has per-minute and per-day limits for each model. When a limit is reached, the app switches to another account if you added one, otherwise it shows a message. Ways to save:

- Add more than one Groq account in Settings.
- Turn off **Answer Controls → "Detect questions and answer automatically"** and ask for answers only with `Ctrl+Shift+Space`.
- Set the smart model to `llama-3.1-8b-instant` in Settings, or turn on **Turbo answers** (faster and higher limits, slightly weaker answers).
- Turning off mic capture halves the Whisper requests.

## Tips

- Use **headphones**, otherwise the mic picks up the meeting audio again.
- Before the meeting, add your CV or project details in Meeting Mode.
- macOS is not supported yet (system audio capture needs separate work).
