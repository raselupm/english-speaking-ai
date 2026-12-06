# Sophia – English Speaking Buddy (ages 4–16)

A voice-first English speaking tutor for children. **Sophia** – a realistic 3D avatar with a natural neural voice and
lip-sync – follows a **30-day plan**: the child picks their age, chooses today's lesson, allows the microphone and
simply talks. Sophia teaches the day's words and "how to say it" sentence patterns, listens, corrects gently, shows
karaoke captions, and marks the day **done** once the child has really *said* enough of the new words.

- **Live app:** https://english-speaking-ai.porashona.bd (Google sign-in)
- **About the project (Bangla):** https://english-speaking-ai-app.porashona.bd

The AI brain is an **open model running on your own machine** (gemma3:4b via [Ollama](https://ollama.com)) – no cloud AI,
no API key, no subscription. Voice (Kokoro) and avatar run locally too. A cloud API or an assistant CLI can be chosen instead.

## Features
- **30-day curriculum, 4 age tracks** – little (4–6), early (7–9), middle (10–13, the owner's Year 8 workbook), teen (14–16).
- **Voice only** – no typing for the child. Listening is always on; Sophia's "Your turn! Say:" card shows what to say.
- **Speaking challenges** every day – timed talks, question rounds and role-plays, checked by the server.
- **Repeat-after-correction** – when Sophia fixes a grammar mistake the child must say the corrected sentence before moving on
  (matched in code, not by the model).
- **Fair completion** – a day completes only when enough target words were *spoken* and enough turns taken; the model can
  never mark a day done on its own.
- **3D avatar + neural voice** with word-level lip-sync and captions; Sophia looks like a 9-year-old girl (`?kid=off`
  for the original adult model). Falls back to a 2D face and the browser voice.
- **Progress on the device** (home mode) or **per Google account** in SQLite (server mode).
- **Kid-safe by design** – no personal-data questions, no tools for the model, logs never leave the machine.

## How a lesson works
1. Pick an age → see the 30-day plan → pick an unlocked day (days unlock in order; finished days can be practised again).
2. Press **Start** and allow the microphone. Sophia greets the child and introduces the day's words and patterns.
3. The child talks. Each turn the browser sends what was heard; the server counts target words, checks challenges and
   pending repeats, asks the brain for a reply, and streams it back sentence by sentence as speech.
4. When the day is complete Sophia celebrates, stops asking questions and shows **Go to Day N**.

## Run it at home
Requirements: **Node 22.5+**, ~6 GB free disk, and **Chrome or Edge** (Brave, Firefox and Safari block or lack the
browser speech recognition Sophia listens with).

```bash
npm run setup     # first time: packages, 3D avatar + voices, Ollama + gemma3:4b (~3.3 GB). Nothing large is in git.
npm start         # http://localhost:3000  (also starts the voice engine and Ollama if needed)
npm test          # unit tests
```

On first start a **setup screen** checks the computer (RAM, GPU, disk) and recommends a brain: a local model
(gemma3:1b / 4b / 12b / 27b), an OpenRouter-compatible API key, or an assistant CLI already on the PC (Claude Code, Codex,
Gemini). It downloads, runs one real test reply, and only then saves. Reopen it any time with `?setup=1`.

Microphones need HTTPS or localhost. On the dev PC the app is served at https://english-speaking-ai.test through
[Laravel Herd](https://herd.laravel.com) (`npm run herd:setup`, one time).

Debug switches: `?avatar=2d`, `?kid=off`, `?voice=browser`, `?captions=neon|rainbow|bubble|bounce|zoom|wave`,
`?preview=1` (all days open, nothing saved), `?debug=1` (`window.sunnySay('text')` simulates the child speaking).

## Run it on a server
Server mode adds **Google sign-in** and a **SQLite** database (users, sessions, progress). Full guide:
[`deploy/DEPLOY.md`](deploy/DEPLOY.md) – systemd unit, Caddy (automatic HTTPS) and an env template are in `deploy/`.

```bash
# /etc/sunny.env (see deploy/env.example)
AUTH_MODE=google
PUBLIC_URL=https://your-domain
GOOGLE_CLIENT_ID=…   GOOGLE_CLIENT_SECRET=…
ADMIN_EMAILS=you@example.com
LLM_BACKEND=ollama
LLM_MODEL=gemma3:4b
SETUP_LOCKED=1      # brain is permanent: setup screen and /api/setup/* are off for everyone, admins included
```

With `SETUP_LOCKED=1` the brain can only be changed by editing `/etc/sunny.env` on the server and restarting the service.
Without it, `ADMIN_EMAILS` accounts can choose the brain in the setup screen.

## Configuration
| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the Node server listens |
| `LLM_BACKEND` | `ollama` | `ollama`, `openai` (any OpenRouter-compatible API), `claude`, `codex`, `gemini`, `custom` |
| `LLM_MODEL` | `gemma3:4b` | Model name for the backend |
| `OPENAI_BASE_URL` / `OPENAI_API_KEY` / `OPENAI_MODEL` | – | Cloud API brain |
| `SETUP_LOCKED` | off | `1` = brain fixed by env, no setup screen |
| `AUTH_MODE` | off | `google` = server mode with sign-in |
| `TTS_ENABLED` / `TTS_VOICE` | `1` / `af_heart` | Kokoro voice engine |
| `LOG_LEVEL` / `LOG_DIR` | `info` / `logs/` | JSONL logs |

## Project layout
| Path | Role |
|---|---|
| `server/` | Node HTTP server (no framework): curriculum, prompts, LLM backends, TTS, auth, SQLite, logging |
| `public/` | Browser app (plain JS, no build step): flow, 3D avatar, captions, progress, setup screen |
| `curriculum/` | Lesson data (JSON) – format in [`docs/CURRICULUM.md`](docs/CURRICULUM.md) |
| `deploy/` | VPS deployment kit |
| `site/` | Bangla explainer website (Cloudflare) |
| `docs/` | Architecture, decisions, changelog, icons, TODO |
| `test/` | Unit tests (`node:test`) |

More detail for contributors: [`CLAUDE.md`](CLAUDE.md) and [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Privacy
- Home mode: everything runs on the computer; progress stays in the browser, logs stay in `logs/`.
- Server mode: Google name + email, lesson progress and conversation logs are stored on that server only.
- With a cloud API brain, conversations are sent to that provider.
- Chrome's speech recognition sends audio to Google to turn it into text (browser behaviour).

## Credits
- Brain: [Gemma 3](https://ollama.com/library/gemma3) (Gemma Terms of Use) via [Ollama](https://ollama.com) (MIT)
- Voice: [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) (Apache-2.0) via [HeadTTS](https://github.com/met4citizen/HeadTTS) (MIT)
- Avatar engine: [TalkingHead](https://github.com/met4citizen/TalkingHead) (MIT) + three.js (MIT)
- Avatar model: `mpfb.glb` made with MakeHuman/MPFB (CC0)
- Font: [Fredoka](https://fonts.google.com/specimen/Fredoka) (OFL), self-hosted via Fontsource
