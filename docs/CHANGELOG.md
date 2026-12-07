# Changelog

## Unreleased
- **AI brain, Phase A** (see DECISIONS "Three ways to choose the AI brain"): every signed-in user can open "Your AI brain".
  The server's hosted model is the default and needs nothing installed. The choice is saved per browser and sent as
  `brain` on each `/api/chat`; the server accepts only `hosted` for now (`brain_mode_not_available` for the others).
  `/api/me` reports `hostedModel`. "A model on your computer" shows as coming soon.
- **AI brain, Phase C – a model on the user's computer**: the user's own Ollama, with model download and progress shown in
  the brain screen. The browser calls Ollama on `127.0.0.1:11434`. The first `/api/chat` returns the prompt (`relay`),
  the browser asks the local model, then sends the same request with `localReply`. The server applies the same reply
  rules as for every brain. Ollama must allow this site: `OLLAMA_ORIGINS=<site address>`, then restart Ollama.
- **AI brain, Phase B – your own key**: an OpenAI-compatible service (OpenRouter, OpenAI, Groq or another address) with
  your key and model. The key is kept in this browser and sent with each chat call; the server uses it for that request
  only and never saves or logs it. `POST /api/brain/test` checks it before saving. In server mode the service address must
  be public https (loopback and private addresses are refused, so the server can't be pointed at its own network).
- **UI rebuilt in React with motion-brew** (owner decision, 2026-12-07). The app now lives in `client/` (React 19, Vite,
  Tailwind CSS v4). Every visible piece is a motion-brew component (`motion-brew@0.1.10`, MIT, from npm / motion-brew.com/mcp),
  except the listening orb, which stays custom (no motion-brew piece can be driven by the lesson's real speech state).
  Screens: landing (age, 30-day plan, Start asks for the mic), lesson stage (lesson engine ported from app.js), setup
  (first run opens it automatically), login (Google only; the motion-brew AuthCard was not used because it shows
  email/password fields this app does not support). The old `public/` app was removed. Progress keys and API unchanged.
- Build: `npm run build` (also run by `npm run setup` and `prestart`). Not yet checked in a real browser.
- **3D avatar removed** (owner decision). Deleted `public/js/avatar3d.mjs`, `public/js/kid.mjs` and the `mpfb.glb` asset;
  removed `@met4citizen/talkinghead` and `three` from `package.json`, the importmap, the `/vendor/three` and
  `/vendor/talkinghead` routes, and the avatar download in `scripts/fetch-assets.sh`. Debug switches `?avatar=2d` and
  `?kid=off` are gone.
- **Siri-style orb** replaces the stage visual (`public/js/app.js`, `public/styles.css`, `.orb*`): glossy sphere with
  swirling colour blobs. It swells with the mic level while listening (lime glow), swirls faster while thinking, pulses
  while Sophia talks (pink) and bumps on each spoken word. All of it is CSS driven by `data-phase`, plus `--mic-level`.
- Speech now always plays through the Web Audio player (Kokoro segments + word timings). The browser-voice fallback is unchanged.
- The 2D SVG face (`face.js`) is kept only for the landing mascot.

## 0.15.0 – 2026-12-06
- **Renamed: Sunny → Sophia** in everything a child or parent sees or hears (UI, spoken lines, tutor prompt, curriculum
  prompts, login page, website – Bangla "সোফিয়া", docs). Internal names stay (`SunnyProgress`, `window.sunnySay`,
  localStorage `sunny.progress.v1`, the `sunny` service/user/paths) so saved progress and the deployment keep working.
- **Sophia is a 9-year-old girl** (`public/js/kid.mjs`): the adult avatar is reshaped at load (~40–70 ms) – bigger
  cranium and forehead, wider-open eyes (eyeballs untouched so eye movement still works), smaller nose and jaw, fuller
  cheeks, shorter neck, smaller upper body and shoulders. No new asset; lip-sync and gestures unchanged.
  `?kid=off` shows the original adult. Logged: `kid_avatar` / `kid_avatar_failed`.
- (A procedural hijab + abaya was tried and dropped at the owner's request.)
- Landing site moved to **https://english-speaking-ai-app.porashona.bd** (canonical, Open Graph, sitemap, robots, docs).

## 0.14.0 – 2026-12-06 – first public release
- GitHub repo is public: https://github.com/raselupm/english-speaking-ai
- Website: "coming soon" removed – "Start online" buttons link to the live app (https://english-speaking-ai.porashona.bd),
  install section has the real steps (git clone → `npm run setup` → `npm start`), GitHub link in CTA and footer.

## 0.13.3 – 2026-12-06
- README rewritten: live links, features, home + server setup, configuration table, layout, privacy.
- **`SETUP_LOCKED=1`** (server mode): the AI brain is fixed by env (`LLM_BACKEND`, `LLM_MODEL`, …); every `/api/setup/*`
  call returns 403 `setup_locked` (admins too, logged as `setup_locked_blocked`), the setup screen never opens (not even
  with `?setup=1`) and "Change AI brain" is hidden. `/api/me` reports `setupLocked`.
- First VPS deployment: HostOmega BDIX VPS, https://english-speaking-ai.porashona.bd (Cloudflare proxy → Caddy), gemma3:4b
  on CPU, brain locked.

## 0.13.2 – 2026-12-06
- Website: custom domain **https://english-speaking-ai.rasel.me**; install section → "শীঘ্রই আসছে" (not released yet, no
  install commands shown); SEO + Open Graph/Twitter cards (1200×630 share image), JSON-LD, robots.txt, sitemap.xml, favicon,
  noindex 404; font switched to **Noto Serif Bengali** (Google Fonts).
- **Auto-deploy**: GitHub Actions `.github/workflows/deploy-site.yml` deploys `site/` to Cloudflare on push to `main`
  (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`).

## 0.13.1 – 2026-12-05
- **Website live**: https://sunny-english.raselahmed7.workers.dev (Cloudflare Workers static assets; `site/wrangler.jsonc`,
  Bangla 404 page). Note: `wrangler pages project create` now delegates to Workers and, run from the repo root, generated a
  config for the app's `public/` – it failed on the 35 MB avatar (nothing deployed) and those generated files were reverted.
- Fix: screenshots on the site were stretched (`img` had no `height:auto`); all now keep their real 1512×740 ratio.

## 0.13.0 – 2026-12-05
- **Server mode for a VPS**: Google sign-in (`AUTH_MODE=google`), SQLite database (users, sessions, progress) with
  built-in `node:sqlite`, progress synced per account, admin-only setup screen, login page, account chip + sign out,
  CSRF guard, `userId` in logs. Deployment kit in `deploy/` (env example, systemd unit, Caddyfile, DEPLOY.md).
- **Bangla explainer website** in `site/` for Cloudflare Pages: why we built it, features, how a lesson works, age tracks,
  real screenshots, two ways to use it, installation steps with model-per-computer table, privacy, FAQ.
- Timed talk with no speech heard → fixed gentle reply + fresh timer (the model once said "you spoke for zero").
- Git repository initialised. Tests: 32 (new: database round-trip). `npm start` needs Node ≥ 22.5.

## 0.12.0 – 2026-12-05
- **First-run setup screen** (neon, 3 steps): checks the computer and recommends a model for it (1B / 4B / 12B / 27B or a
  cloud API for very small PCs); lets the user choose: local model (download with live progress), **OpenRouter-compatible
  API key** (OpenRouter, OpenAI, Groq, LM Studio presets), **assistant CLIs** (Claude Code, Codex CLI, Gemini CLI) or a
  custom command; "Test Sunny" must pass before "Save and start". "Change AI brain" link on the landing page.
- Settings saved locally in `config/settings.json` (git-ignored, owner-only); API key never returned to the browser.
- New providers in `server/llm.js`: `openai` (any /chat/completions API), `codex`, `gemini`, `custom`. Friendly errors
  for CLIs that aren't signed in.
- Simulation for checking other PCs: `?setup=1&simulate=low|mid|high` (fake specs, fake download/test, nothing saved).
- Verified in Chrome: real Mac (M3 Max 36 GB → 12B recommended; real 4B test answered in 0.2 s), low-end simulation
  (only 1B allowed, simulated download + test), high-end simulation (RTX 4090 → 12B, 27B fits). Claude Code test passed;
  Codex integrated but not signed in on the dev PC. Tests: 31.

## 0.11.0 – 2026-12-05
- **No Claude dependency**: the tutor's brain is now a local open model – **gemma3:4b via Ollama** (`server/llm.js`).
  Pluggable backend (`LLM_BACKEND=ollama` default, `claude` optional via `npm run start:claude`).
- **First install downloads the model** (never stored in the repo): `npm run setup` → `scripts/setup-llm.sh` installs Ollama
  (Homebrew on macOS; instructions for Linux/Windows), starts it and pulls the model. The server also starts `ollama serve`
  itself, downloads a missing model (progress on the landing page), and warms it up.
- Shared `parseReply` for all backends (markers, `<think>` stripping). Landing shows "Brain: local (gemma3:4b)".
- Guards for small models (all server-side): a `[[REPEAT]]` only gates if it's a real correction of what the child just said
  (≥30 % word overlap, not already said); a pending repeat the model ignores is asked for by the server; questions never go
  on the "Say:" card; unfilled pattern gaps are spoken as "something"; forgotten `[[CHALLENGE]]` → the model's trailing
  question is dropped before the auto intro; prompt forbids Sunny inventing facts about herself.
- Setup and server auto-download retry interrupted downloads (seen once: DNS failure at 2 GB; resume worked).
- Measured on M3 Max: replies 0.6–2.3 s (Claude CLI was 4–7 s). Teaching quality is lower than Claude: corrections are often
  modelled but not tagged, fewer "Say it with me" steps. `LLM_MODEL=gemma3:12b` (~8 GB) is the suggested upgrade.


## 0.10.0 – 2026-12-05
- **Extensive curriculum format** (docs/CURRICULUM.md): each day now has objective, vocabulary with example sentences,
  useful sentences, optional grammar focus, model conversation, practice questions, spoken quiz, self-check, phrase of the day
  and **speaking challenges**. Tracks can be loaded from `curriculum/<band>.json`.
- **Year 8 track** = the owner's 30-Day Spoken English Workbook (`curriculum/middle.json`), adapted for voice: writing/homework
  dropped, worksheets/tests → spoken questions/quiz, no personal-detail questions, 50 everyday sentences → phrase of the day.
  Weeks show their targets on the plan.
- **Age bands**: middle is now **10–13** (Year 8 = 12–13 fits fully), teen **14–16**.
- **Speaking challenges** (server-checked): `talk` – timed mode (timer card, Sunny silent, continuous listening, pass at 75 %
  of target time, retry if short); `questions` – child asks Sunny N questions; `roleplay` – N turns in a scene. A day needs all
  its challenges (which replace the turn minimum). Assessment days chain several (Year 8 final exam = 5 tests).
- Lesson panel: challenges with status, grammar box, phrase of the day, word examples and practice conversation (collapsed).
- `?preview=1`: all days open, nothing saved. Tests: 25.
- Verified live: Year 8 Day 1 – teaching steps → challenge intro → 12 s attempt (retry) → 55 s talk passed → feedback +
  completion with no question. Fixed: a finished challenge now replaces the turn minimum (day wasn't completing at 5 turns).

## 0.9.0 – 2026-12-05
- **Voice only**: removed the green listening button and the type box. Listening is always on; mic errors show a
  "Try again" button. (`?debug=1` → `window.sunnySay(text)` for automated testing.)
- **"Your turn! Say:" card**: whatever Sunny asks the child to say stays on screen (cyan card under the captions) until
  they answer. Claude tags it with `[[SAY: …]]`; the server falls back to detecting "Say it with me: …" / "Can you say …".
  Corrections keep the yellow repeat-until-correct card.
- Removed the unused `send` icon. Tests: 22.
- Verified: live Claude replies produce `sayTarget` ("My father is kind.") and `repeatTarget` ("I have two brothers.");
  screenshot shows the card under the karaoke caption with no footer controls.

## 0.8.0 – 2026-12-05
- **Clear my progress** with a trash-icon button and **double confirmation**: step 1 "Clear all progress on this device?",
  step 2 "Are you really sure? N finished days and N learned words will be deleted. This cannot be undone."
  Each destructive button unlocks after 1.2 s (no accidental double-tap) and focus starts on the safe option. Logged:
  `progress_reset_step1/step2/cancelled`, `progress_reset`.
- **Removed device full screen**: no full-screen button, no automatic full screen on Start (the layout already fills the window height).
  Removed the fullscreen icons; added `trash.svg` (docs/ICONS.md updated).

## 0.7.0 – 2026-12-05
- **Finished day = no more questions.** The completing reply is celebration + "Next up is Day N… press Next day" only
  (built by the server; instant – no Claude call when completion is known from words + turns). The mic stops, the phase
  pill shows "Day complete!", and a big "Go to Day N" card (with "My plan") appears over the avatar.
  Anything said afterwards gets a short nudge to the next day, never a new question. Day 30 ends with an "all 30 days" message.
- Tests: 21 (finishing messages contain no question and name the next day).
- Verified with real replies: Day 1 for an 8-year-old finished at turn 5 with a 3 ms rule reply; "can we talk more?" → nudge.

## 0.6.0 – 2026-12-05
- **Repeat after correction**: when Sunny corrects a grammar mistake, the child must say the corrected sentence back.
  The lesson doesn't move on (and the day can't complete) until they do. Checked in code with lenient, age-based matching
  (contractions, punctuation, extra words ok). A glowing "Your turn! Say it" card shows the sentence, shakes on a miss,
  shows try dots, and turns green with a check on success. Pending repeats survive a reload.
- **SVG icons instead of emoji/symbols** everywhere (14 icons in `public/icons/`, catalogue in `docs/ICONS.md` + `docs/icons/`).
  Done-day star and locked-day lock badges on the plan; full-screen icon switches to "exit" while in full screen.
- Tests: 20 (new: repeat matching, thresholds, prompt gate).
- Verified with real Claude replies: correction → off-topic answer (held) → partial repeat (held) → full repeat (moved on).

## 0.5.0 – 2026-12-05
- **Karaoke subtitles**: exactly one line visible; each word fills with colour over its real spoken duration
  (Kokoro word timings), finished lines slide up and the next line fades in. Six animated styles – neon (yellow glow),
  rainbow (rainbow fill + hop), bubble (pink pill grows behind the word), bounce (cyan, squash-and-stretch),
  zoom (pink, word grows), wave (lime, sung words keep waving). A different one each lesson (`?captions=` to force).
- The child's line is also one line max (long speech shows the newest words).
- **Font: Fredoka** (Google Fonts), self-hosted via Fontsource (`@fontsource-variable/fredoka`, OFL) – no requests to Google.
- Not yet verified in a browser (the Claude-in-Chrome extension kept dropping tabs); verified: font files served, JS syntax, tests.

## 0.4.0 – 2026-12-05
- **Neon, kid-friendly, full-screen redesign**: dark night background with drifting neon blobs and twinkling stars,
  glowing cyan/pink/lime/yellow accents, rounded system font, glass panels.
  - Landing fills the screen: hero (mascot in a spinning neon ring, big glowing title, badges, status) + plan panel
    (one-row age picker, glowing day tiles with ★ for done and a pulsing current day, day card beside a shimmering Start button).
  - Lesson fills the screen: avatar in a neon frame that glows **green while listening** and **pink while Sunny talks**,
    big captions with the current word glowing yellow, glowing mic/send buttons, lesson panel as a full-height side bar.
- **Full screen**: button (top-right) toggles it; starting a lesson enters full screen automatically.
- Respects `prefers-reduced-motion` (animations off). Responsive: stacks on narrow screens, compacts on short laptop screens.
- Fix: the phase pill now shows "Paused" when listening gets switched off by an error (was stuck on "Listening…").

## 0.3.0 – 2026-12-05
- **30-day curriculum** for 4 age bands (120 lessons): words + "how to say it" patterns per day, review days, week themes.
  Landing shows the plan (done ✓ / current / locked), day details, Start/Continue/Practise again.
- **Lesson mode**: Sunny follows a teaching method (warm-up → teach words → model patterns → practise → correct).
  Target words light up when the child says them; day completes on words-said + min turns; confetti + thumbs-up;
  "Next day" button.
- **Progress on device** (localStorage) with inline-confirmed **Start over**. No server storage.
- **Natural voice**: Kokoro neural TTS (HeadTTS) run locally, streamed sentence by sentence; browser voice is now only a fallback.
- **Realistic 3D avatar**: TalkingHead + three.js + CC0 MakeHuman avatar, viseme lip-sync, eye contact, idle motion.
  2D face kept as fallback (`?avatar=2d`).
- New: `npm run setup`, `npm run assets`, `scripts/fetch-assets.sh`; binaries git-ignored.
- Fixes: doubled punctuation in greetings ("Hello!."); `[hidden]` now always hides (Start-over confirm was showing).
- Tests: 13 (curriculum tracks, word detection, completion rules, prompt, chunking).
- Verified in Chrome: plan renders, 3D avatar loads (~0.7 s), Kokoro voice + lip-sync, word chips, Day 1 completed by typing
  (5 turns, 6/6 words), progress persisted and shown on the plan after reload.

## 0.2.0 – 2026-12-05
- Served at **https://english-speaking-ai.test** via a Laravel Herd secure proxy (`npm run herd:setup` / `herd:remove`).
- Bridge: lean, tool-free CLI flags; neutral cwd; 14 s timeout × 2 attempts (was a single 30 s wait). Replies now 4–7 s.
- Brave: detected; the misleading "needs internet" message is replaced with "Brave blocks voice listening – use Chrome or Edge".
  Any `network` recognition error now stops the retry loop.

## 0.1.0 – 2026-12-05
First version.
- Landing page: age picker (4–16, keyboard-accessible), mic permission with child-friendly help messages,
  live status of the Claude bridge.
- Conversation stage: animated SVG face (blink, glances, head tilt, listening/thinking expressions,
  lip-sync), mic-level halo, phase pill, word-by-word captions, live "You: …" transcript,
  pause/resume mic, type-instead box.
- Server: zero-dependency Node HTTP server, Claude Code CLI bridge, four age profiles, offline fallback tutor.
- Logging: server/chat/client JSONL logs in `logs/`.
- Tests: profiles, transcript formatting, speech cleaning, offline replies (`npm test`).
- Verified: every API endpoint with curl, real Claude replies for ages 6, 9 and 15, offline fallback with
  the CLI missing and on timeout. **Not yet verified in a real browser** (face look, mic, speech).
