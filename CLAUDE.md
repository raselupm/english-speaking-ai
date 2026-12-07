# CLAUDE.md – Sophia, the English speaking buddy (renamed from Sunny; internal identifiers still say sunny)

Guidance for Claude (and humans) working on this repo. Read this first, then `docs/`.

## What this is
A voice-first English speaking tutor for children aged **4–16** that follows a **30-day curriculum**.
The child picks their age, sees their 30-day plan, picks a day, allows the microphone and talks.
"Sophia" – a **Siri-style voice orb** (animated, reacts to the mic and to her speech) with a **natural neural voice** and word-by-word captions – teaches that day's
vocabulary and "how to say it" sentence patterns, shows word-by-word captions, and marks the day done
when the child has said enough target words. Progress is saved **only on the child's device** (localStorage);
"Start over" wipes it. No external DB, no accounts.

The AI brain is a **local open model (gemma3:4b via Ollama)** running on this PC – no cloud AI, no API key, no subscription.
Voice (Kokoro) runs locally too. (The Claude Code CLI can still be used as an optional backend.)

## Run
**URL: https://english-speaking-ai.test** (Laravel Herd trusted HTTPS → proxies to Node on :3000).
```bash
npm run setup        # first time: npm install + download voices (scripts/fetch-assets.sh)
npm start            # Node server on 127.0.0.1:3000 (also starts the HeadTTS voice process on :8882)
npm run dev          # same, auto-restart on server file changes
npm run herd:setup   # one-time: create the Herd HTTPS proxy (already done on the dev PC)
npm test             # unit tests (node:test)
npm run logs         # tail all logs
```
Requires Node ≥ 20, `claude` on PATH and signed in, and **Chrome or Edge** (Brave/Firefox/Safari block or lack
Web Speech recognition → typing only). HTTPS matters: microphones only work on https or localhost.
`PhpstormProjects/` is Herd-parked, so without the proxy Herd would serve this dir as a PHP site.

URL switches for debugging: `?voice=browser` (robotic browser voice),
`?kokoro=af_bella` (other Kokoro voice in `tts/voices/`), `?captions=neon|rainbow|bubble|bounce|zoom|wave`,
`?preview=1` (all days open, nothing saved), `?debug=1` (`window.sunnySay(text[, seconds])` – during a timed talk it ends the talk).

Env vars: `PORT` (3000), `HOST` (127.0.0.1), `CLAUDE_BIN`, `CLAUDE_MODEL`, `CLAUDE_TIMEOUT_MS` (14000/attempt),
`CLAUDE_ATTEMPTS` (2), `CLAUDE_EFFORT` (low), `CLAUDE_CWD` (OS temp), `TTS_ENABLED` (1), `TTS_PORT` (8882),
`TTS_VOICE` (af_heart), `TTS_DTYPE` (q8), `TTS_DEVICE` (cpu), `LOG_LEVEL` (info), `LOG_DIR`.

## Map
| Path | Role |
|---|---|
| `server/index.js` | HTTP server: static + vendor files, `/api/health`, `/api/profiles`, `/api/curriculum`, `/api/start`, `/api/chat`, `/api/tts`, `/api/log` |
| `server/curriculum.js` | **The 30-day plan** (4 age tracks), word detection, completion rules |
| `server/profiles.js` | Age bands + the tutor system prompt (incl. lesson section & teaching method) |
| `server/bridge.js` | Runs `claude -p` (lean flags), retries, detects `[[LESSON_COMPLETE]]` |
| `server/tts.js` | Spawns/monitors HeadTTS (Kokoro), sentence chunking, `/api/tts` backend |
| `server/repeat.js` | Repeat-after-correction matching (`matchRepeat`, `sanitizeTarget`) |
| `server/offline.js` | Lesson greetings, completion line, offline fallback replies |
| `server/logger.js` | JSONL logger → `logs/` |
| `client/src/App.jsx` | App shell: landing → stage / setup; first-run opens setup automatically |
| `client/src/screens/Landing.jsx` | Age (RollingStepper) → 30-day plan (RoadmapCard, DayTile) → Start (asks for the mic) |
| `client/src/screens/Stage.jsx` + `client/src/stage/*` | Lesson stage: `lessonEngine.js` (the old app.js flow), speech, TTS player, captions, cards |
| `client/src/components/Orb.jsx` | The listening orb (the one custom visual; everything else is motion-brew) |
| `client/src/screens/Setup.jsx` + `client/src/setup/*` | First-run AI-brain setup |
| `client/src/login/Login.jsx` | Google sign-in page (`client/login.html`) |
| `client/src/lib/progress.js` | On-device progress store (localStorage `sunny.progress.v1`) |
| `client/src/lib/clog.js`, `api.js` | Browser event logger → `/api/log`; JSON fetch helper |
| `client/src/styles.css` | Tailwind v4 theme: palette tokens, Fredoka font |
| `tts/voices/*.bin` | Kokoro voices (git-ignored; `npm run assets`) |

## Curriculum rules (server/curriculum.js, curriculum/*.json – full format in docs/CURRICULUM.md)
- **Speaking challenges** (`talk` timed / `questions` / `roleplay`) are part of every day and are checked by the server;
  Sophia starts one with `[[CHALLENGE]]` only when the server says it's due. All challenges done (+ words) completes the day.
- `curriculum/middle.json` = owner's Year 8 workbook (ages 10–13). Other bands use the built-in data until a JSON exists.
- 4 tracks (little 4–6, early 7–9, middle 10–13, teen 14–16) × 30 days. Same weekly themes, age-appropriate words/patterns.
  Weeks: 1 All about me · 2 Daily life · 3 Out and about · 4 Express yourself · days 29–30 Fluency finale.
  Review days 7/14/21/29/30 are built automatically from earlier days' words.
- A day completes when the child **says** ≥ `ceil(words × ratio)` distinct target words AND has taken ≥ `minTurns` turns
  (ratios/turns per band in `COMPLETION`). Claude's `[[LESSON_COMPLETE]]` can only finish early once turns are met and
  half the words were said – the model can never mark a day done alone.
- Word matching is lenient (case, plurals/-ed/-ing, ’ vs ', hyphen vs space) but whole-word (no "cat" in "cathedral").
- **When a day completes, Sophia asks no more questions.** The server builds the reply itself (completion line +
  "Next up is Day N… press Next day") – if completion is known from words+turns it doesn't call Claude at all; if Claude's
  `[[LESSON_COMPLETE]]` finished it, Claude's reply is replaced. The browser stops listening, sets phase `done` and shows the
  "Go to Day N" card over the orb. Anything the child says/types afterwards (`dayFinished: true`) gets a fixed nudge
  to the next day (`finishedNudge`), never a new question. Practising an already-completed day again is still a normal chat.
- Days unlock in order (≤ highest completed + 1). Completed days can be practised again.
- The browser owns progress and sends `{ day, wordsUsed, turns, complete }` each turn; the server is stateless.

## Repeat-after-correction gate (server/repeat.js)
- When Sophia corrects a grammar mistake she must end her reply with `[[REPEAT: <corrected sentence>]]` (prompt rule in
  profiles.js). bridge.js extracts it (before cleaning); the browser shows it in the **"Your turn! Say it"** card.
- Next turn the server checks **in code** whether the child said it: words normalised, contractions expanded,
  score = LCS(target words, said words) / target length ≥ `REPEAT_THRESHOLD[band]` (little .6, early .7, middle .75, teen .8).
- Not matched → `repeatTarget` stays, the prompt says "do NOT move on, ask again", new `[[REPEAT]]` markers are ignored,
  and the day **cannot complete**. Matched → Sophia praises and continues. No skip button (owner requirement) – see TODO.
- Pending repeat is saved with the day's progress (survives reload). Logged: `repeat_requested`, `repeat_retry`, `repeat_done`.

## Voice only + "Say:" card
- **No typing and no mic toggle in the UI** – the child only speaks. Listening is always on; if an error switches it off,
  the warning shows a **Try again** button (`retryListening`). Unsupported browsers get a "use Chrome or Edge" notice.
  Testing: `?debug=1` exposes `window.sunnySay(text)`.
- When Sophia asks the child to say something she ends with `[[SAY: <words>]]` (fallback: `detectSayPhrase` in repeat.js).
  The words show in the cyan **"Your turn! Say:"** card under the captions and stay until the child answers – the karaoke
  caption scrolls away, the card doesn't. Corrections use the yellow gated `[[REPEAT: …]]` card instead (REPEAT wins).

## Icons
SVG only – **no emoji anywhere in the UI or spoken replies**. Icons come from `lucide-react` (SVG components, already a
motion-brew dependency). The old `public/icons/` set was removed with the old app.

## Two deployments
1. **Explainer website** (Bangla, static) in `site/` → Cloudflare (Workers static assets – Cloudflare's successor to Pages):
   `cd site && npx wrangler deploy` → **https://english-speaking-ai-app.porashona.bd** (custom domain; also sunny-english.raselahmed7.workers.dev). Config `site/wrangler.jsonc` (assets = this
   folder; `.assetsignore` keeps the config private). Never run wrangler from the repo root – it would try to upload the app.
   **Auto-deploy**: `.github/workflows/deploy-site.yml` deploys `site/` on every push to `main` that touches `site/**`
   (needs repo secrets `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`). Released (v0.14.0): install section has the git clone steps + "অনলাইনে শুরু করুন" links to the live app.
   SEO: canonical, Open Graph/Twitter (1200×630 `images/og-image.jpg`), JSON-LD, `robots.txt`, `sitemap.xml`. Font: Noto Serif Bengali.
   Screenshots in `site/images/` are real app captures. `site/_headers` sets security/cache headers.
2. **App on a VPS – server mode** (`AUTH_MODE=google`, see `deploy/DEPLOY.md`, `deploy/env.example`):
   - Google sign-in (`server/auth.js`, OAuth code flow, no libraries); everything except `/login.html` needs a session.
   - SQLite via built-in `node:sqlite` (`server/db.js`, Node ≥ 22.5): users, sessions, progress (same JSON as localStorage).
   - `client/src/lib/progress.js` syncs to `/api/progress` when signed in (per-user localStorage cache); `progressReady`.
   - Only `ADMIN_EMAILS` can use `/api/setup/*` (the setup screen); writes need JSON + same Origin (CSRF guard).
   - `SETUP_LOCKED=1` + `LLM_BACKEND`/`LLM_MODEL` in env: brain fixed, setup screen + `/api/setup/*` off for everyone.
   - Live: https://english-speaking-ai.porashona.bd (HostOmega VPS, locked to ollama gemma3:4b).
   - Logs carry `userId` (never email). Home mode (no AUTH_MODE) is unchanged: no login, browser-only progress.

## First-run setup screen (client/src/screens/Setup.jsx, server/system.js, server/settings.js)
- Shown automatically until a brain is chosen (no `config/settings.json`), or any time with `?setup=1`;
  "Change AI brain" on the landing page reopens it.
- Step 1 checks the computer (OS, CPU, RAM, GPU/VRAM, Apple Silicon, free disk, Ollama, assistant CLIs) and recommends:
  gemma3:1b (4–8 GB / weak) · gemma3:4b (8 GB+, or any CPU-only PC) · **gemma3:12b** (16 GB+ Apple Silicon / ≥10 GB VRAM) ·
  gemma3:27b offered on 32 GB+ / ≥20 GB VRAM · too small → cloud API. Logic in `system.recommend` (tested).
- Step 2 choices: local model (Ollama) · OpenRouter-compatible API (base URL + key + model; presets OpenRouter/OpenAI/Groq/
  LM Studio) · assistant CLIs found on the PC (Claude Code, Codex CLI, Gemini CLI) · custom command (stdin→stdout).
- Step 3: download (local, real progress from Ollama) → **Test Sophia** (one real reply) → Save (only after a passing test).
- Settings live in `config/settings.json` (git-ignored, mode 600 – may hold an API key). The key is never sent back to the
  browser (only a hint); an empty key field keeps the saved key. Env vars (LLM_BACKEND, LLM_MODEL, OPENAI_*) override.
- **Simulation**: `?setup=1&simulate=low|mid|high` fakes the computer; download/test are simulated and nothing is saved.
- Codex: `codex exec --skip-git-repo-check --ephemeral --sandbox read-only -o <file> -` (prompt on stdin). Not signed in →
  "run codex login". Gemini CLI path (`gemini -p`) is untested (not installed on the dev PC).

## Tutor brain – LOCAL model by default (server/llm.js)
- `LLM_BACKEND=ollama` (default): an open model served by **Ollama** on this computer – no cloud, no account, no key.
  Model `LLM_MODEL` (default **gemma3:4b**, ~3.3 GB). **Never commit models**: they're downloaded on first install by
  `npm run setup` (→ scripts/setup-llm.sh: installs Ollama, starts it, pulls the model) or by the server itself
  (`LLM_AUTO_PULL`, default on). The server also starts `ollama serve` if it's installed but not running, and warms the model up.
- Uses Ollama's native `/api/chat` with real multi-turn messages; `think:false` for reasoning models; `<think>` blocks stripped.
- All backends share `parseReply` (bridge.js) for the `[[REPEAT]]` / `[[SAY]]` / `[[CHALLENGE]]` / `[[LESSON_COMPLETE]]` markers.
  Small models follow markers less reliably – the server's fallbacks cover it (say-phrase detection, challenge auto-intro,
  code-decided completion and repeat checks).
- `LLM_BACKEND=claude` (`npm run start:claude`) is optional and uses the rules below.
- Env: `LLM_MODEL`, `OLLAMA_URL`, `OLLAMA_BIN`, `LLM_TIMEOUT_MS` (30000), `LLM_NUM_CTX` (8192), `LLM_TEMPERATURE` (0.6), `LLM_AUTO_PULL`.

## Optional Claude backend rules (server/bridge.js, only with LLM_BACKEND=claude)
- `claude -p` with `--tools ""` (no tools – safety), `--strict-mcp-config`, `--disable-slash-commands`, `--setting-sources ""`,
  `--no-session-persistence`, `--effort low`, cwd = temp dir (keeps this CLAUDE.md out of the tutor's context).
- **Never use `--bare`** – it skips keychain reads and breaks the PC's Claude login.
- Service latency is spiky (7 s / 86 s / 7 s seen) → 14 s timeout × 2 attempts, then offline fallback.
- Detect `[[LESSON_COMPLETE]]` **before** `cleanForSpeech` (which strips `_`).

## Voice + orb rules
- HeadTTS runs as a child process; its `transformersModule` is an **absolute path** (a stray nested
  `node_modules/@huggingface/transformers` dir broke module resolution once). Model cache: `node_modules/@huggingface/transformers/.cache`.
- The browser streams replies sentence by sentence (`splitForStreaming` → `/api/tts` per part) so Sophia starts talking sooner.
- The playback AudioContext is created inside the Start click (autoplay rules) and passed to the Web Audio player.
- Fallback ladder: Kokoro (Web Audio + orb) → browser speechSynthesis (TTS down twice).

## Design (client/src/styles.css)
- Neon, kid-friendly, full window height. Colours are CSS variables at the top (`--cyan --pink --lime --yellow --purple`,
  glow presets `--glow-*`). `--ok/--warn/--err` are aliases used by app.js.
- Glow meaning is consistent: **lime = listening / done / words said**, **pink = Sophia speaking / current day**,
  **cyan = thinking / info**, **yellow = selected / current caption word**.
- Screens are `100dvh` grids (full window height); body doesn't scroll on desktop (panels scroll inside). Below 900px wide
  everything stacks. **Never request device full screen** (owner decision) – the full-height layout is enough.
- **Clear my progress**: trash button → step 1 "Clear all progress?" → step 2 "Are you really sure? N days and N words will be
  deleted" → `Progress.reset()`. Each destructive button unlocks after 1.2 s and focus starts on the safe choice.
- `[hidden]` is forced to `display:none !important` – component display rules must not override it.
- Keep `prefers-reduced-motion` support when adding animations.
- Font: **Fredoka** (Google Font, OFL, variable 300–700) **self-hosted** via `@fontsource-variable/fredoka`, served at
  `/vendor/fredoka/`. Don't link fonts.googleapis.com – children's IPs would go to Google and offline use breaks.
  Max weight is 700 (use 600/700 for bold).
- **Karaoke captions** (one visible line): words live in `#ai-caption .track`; the box is one line tall and app.js slides
  the track up a line at a time (`scrollCaptionTo`). Each `.w` fills over `--dur` = the word's real Kokoro duration
  (`addCaptionDurations`), estimated for the browser voice. A style per lesson from `CAPTION_STYLES`
  (neon, rainbow, bubble, bounce, zoom, wave), never the same twice in a row; force one with `?captions=<style>`.
  To add a style: add the name to `CAPTION_STYLES` and a `.captions[data-style="…"]` block in styles.css.

## Logging – log everything
- `logs/server-*.jsonl` – startup, every HTTP request (+ms), bridge/TTS status & latency, lesson completions, errors.
- `logs/chat-*.jsonl` – every turn: sessionId, age, profile, day, role, text, newWords, source, latency, justCompleted.
- `logs/client-*.jsonl` – browser: capabilities, age/day picked, mic permission, words learned,
  lesson completed, progress reset, what was said/heard, speech errors, watchdogs, JS errors.
- New features **must** log key events: server `log.info/warn/error(event, data)`, browser `clog(event, data)`. snake_case names.
- `grep <sessionId> logs/*.jsonl` reconstructs a whole lesson.

## Conventions
- Minimal dependencies; current ones: `@met4citizen/headtts`, `@fontsource-variable/fredoka`. Record new ones in docs/DECISIONS.md.
- Server: plain Node (CommonJS, no framework). Browser app: React 19 + Vite + Tailwind CSS v4 in `client/` (`npm run build` → `client/dist`, which `npm start` serves; `prestart` builds it).
- **UI rule (owner decision, 2026-12-07): every visible UI piece is a motion-brew component** (`motion-brew/<name>`, MCP at https://motion-brew.com/mcp). The one exception is the listening orb. Look up props in `node_modules/motion-brew/dist/components/<name>/<name>.d.ts`.
- Child-facing text: short, warm, simple. Never shame. No emoji in spoken replies.
- No browser `alert/confirm/prompt` (use inline confirms – see "Start over").
- After each change: update `docs/CHANGELOG.md`; record non-obvious choices in `docs/DECISIONS.md`.

## Privacy & safety (children)
- Server binds to 127.0.0.1. Logs contain children's speech – they stay on this PC. Progress stays in the browser.
- The tutor prompt forbids asking for personal data and steers away from unsafe topics; the CLI runs with no tools.
- Chrome's speech recognition sends audio to Google (browser behaviour) – documented in README.

## Testing in a browser (for Claude)
Use Claude in Chrome. To avoid the mic permission prompt, stub it in the page before clicking Start:
`navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(); const d = c.createMediaStreamDestination(); c.createOscillator().connect(d); return d.stream; }`
then open the page with `?debug=1` and drive the lesson with `window.sunnySay('text')` (simulates the child speaking – there is no text box in the UI). Long-running page scripts can drop the extension
connection – start them in the background (`window.__run = (async()=>{…})()`) and poll.
