# Break Language Barrier: Real-time Meeting Copilot

Windows desktop app jo Google Meet, Microsoft Teams aur Zoom ki meetings sunti hai, har baat aap ki language mein translate karti hai, sawal pehchaanti hai aur usi language mein bolne ke liye jawab deti hai.

## Features

| Hissa | Kya karta hai |
|---|---|
| **Meeting Sources** | Computer ki system audio sunti hai, is liye Meet, Teams, Zoom, sab ke saath chalti hai. Koi bot join nahi hota. |
| **Meeting Mode** | Interview (CV upload, job description, company, custom), Standup (daily update, agenda, tasks, custom), Client Call (project, skills/portfolio, rate, custom) |
| **Real-time AI** | Speech-to-Text (Groq Whisper), language detection, sawal pehchaanna, context (CV/project) se jawab, conversation memory |
| **Translation** | Saamne wala kisi bhi language mein bole, neeche aap ki language (Roman Urdu default) mein matlab |
| **Answer Controls** | Short/Medium/Long, Simple English/Professional/Friendly/Technical/Confident, Simplify, Explain Question |
| **Private Overlay** | Hamesha upar rehne wali window, screen share mein nazar nahi aati, "Top center (camera ke neeche)" ya right side |
| **Pronunciation** | Jawab ke mushkil alfaaz ka aasaan talaffuz |
| **Filler phrases** | Jawab banne tak bolne ke liye ready jumla ("That's a great question…") |
| **Say it** | Urdu/Roman Urdu mein likhein, bolne ke liye English (ya meeting ki language) mein mil jaye |
| **Phrases** | "Could you repeat that?" jaise ready jumlay, click se copy |
| **Speaker labels** | "Them" (meeting) aur "You" (aap ka mic) alag alag |
| **Summary** | Meeting ke baad summary, key points, action items (English + aap ki language) |
| **Hotkeys** | Neeche dekhein |

### Hotkeys

Sirf live session ke dauran active hoti hain, taake doosri apps ki shortcuts kharab na hon.

| Keys | Kaam |
|---|---|
| `Ctrl+Shift+Space` | Abhi jawab banao (last sawal ka) |
| `Ctrl+Shift+E` | Sawal explain karo |
| `Ctrl+Shift+S` | Jawab simplify karo |
| `Ctrl+Shift+L` | Listening pause / resume |
| `Ctrl+Shift+H` | Window chhupao / dikhao |

## Chalane ka tareeqa

Zaroorat: Node.js 20+ aur Windows 10/11.

```bash
npm install
npm run dev          # development mode
```

Agar `npm install` Electron download karte waqt fail ho (slow internet):

```powershell
$env:ELECTRON_SKIP_BINARY_DOWNLOAD='1'; npm install
node node_modules/electron/install.js
```

### Groq API key (free)

1. https://console.groq.com/keys kholein aur Google se login karein.
2. **Create API Key** dabayein aur key (`gsk_…`) copy karein.
3. App mein **Settings → Groq API Key** mein paste karke **Save & Test** dabayein.

Key Windows ki encryption (DPAPI) se aap ke computer par save hoti hai, code ya kisi file mein nahi. Development mein `GROQ_API_KEY` environment variable bhi chalta hai.

## Installer banana (.exe)

```bash
npm run dist
```

`release/` folder mein `BreakLanguageBarrier-Setup-1.0.0.exe` banega. Ye installer koi bhi Windows user install kar sakta hai. Code-signing certificate ke baghair Windows "Unknown publisher" ki warning dikhata hai (More info → Run anyway).

## Kaise kaam karti hai

```
System audio (Them) ─┐
                     ├─► VAD (khamoshi par jumla kat-ta hai) ─► WAV ─► Groq Whisper ─► text + language
Mic (You) ───────────┘
Them ki line ─► fast model: translation + "kya ye sawal hai?"
Sawal ─► smart model + CV/context + pichli baatein ─► jawab (usi language mein) + matlab + talaffuz
```

| File | Kaam |
|---|---|
| `src/main/index.ts` | Window, overlay, system audio permission (loopback), hotkeys, IPC |
| `src/main/groq.ts` | Groq API client (retry, rate-limit, errors) |
| `src/main/prompts.ts` | Saare AI prompts |
| `src/main/ai.ts` | Transcribe, analyze, answer, explain, compose, summary |
| `src/main/store.ts` | Settings + encrypted API key |
| `src/main/files.ts` | CV/JD file import (PDF, DOCX, TXT) |
| `src/renderer/src/audio/` | Audio capture, VAD segmenter, WAV encoder |
| `src/renderer/src/hooks/useSession.ts` | Live session ki poori logic |
| `src/renderer/src/setup/` | Setup screens |
| `src/renderer/src/live/` | Live overlay screens |

## Groq free limits

Free tier mein har model ki per-minute aur per-day limit hai. Limit khatam ho to app message dikhati hai. Bachat ke tareeqe:

- **Answer Controls → "Sawal pehchaan kar khud jawab banao"** band karein aur sirf `Ctrl+Shift+Space` se jawab banwayein.
- Settings mein Smart model `llama-3.1-8b-instant` kar dein (tez aur zyada limit, lekin jawab thore kam achhe).
- Mic capture band karne se Whisper ki requests aadhi ho jati hain.

## Tips

- **Headphones** use karein, warna mic meeting ki awaaz dobara sunega.
- Meeting se pehle Meeting Mode mein CV / project details zaroor daalein.
- Mac support abhi nahi hai (system audio capture ke liye alag kaam chahiye).
