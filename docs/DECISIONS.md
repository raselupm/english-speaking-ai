# Decisions log

Newest first. Each entry: decision, why, how to revisit.

## 2026-12-05 – Setup screen picks the brain per computer; API keys stay on the server
Owner: recommend a model from the system specs (low- to high-end PCs) and allow OpenRouter-compatible keys and other
harnesses. Recommendation favours speed for a live conversation (12B over 27B even when 27B fits; CPU-only PCs capped at
4B). Settings are server-side (one PC = one brain) in a git-ignored, owner-only file; the browser never receives the key.
A passing "Test Sunny" is required before saving so a child never meets a broken brain.

## 2026-12-05 – Local model brain (Ollama + gemma3:4b); Claude optional
Owner: no Claude (or similar cloud) dependency; models must not be in the repo – downloaded on first install; lightweight.
Ollama is free/open-source, one-command install, manages model downloads, and exposes a simple local HTTP API.
gemma3:4b (~3.3 GB): small enough for ordinary laptops, good English, no thinking mode to manage. Swap with `LLM_MODEL`
(e.g. qwen3:4b, llama3.2:3b for weaker machines, gemma3:12b for better teaching on 16 GB+). The marker protocol and
server-side checks stay the same for every backend.

## 2026-12-05 – Workbook-style curriculum in JSON; Year 8 → band 10–13; challenges enforced by code
Owner supplied a Year 8 workbook and asked for a more extensive curriculum. Content now lives in data files
(`curriculum/<band>.json`) so more workbooks can be dropped in without code. Year 8 = age 12–13, which straddled the old
10–12 / 13–16 split, so bands moved to 10–13 / 14–16. "Speak for N minutes" became a real timed mode (75 % of the time
passes because recognition drops pauses); questions and role-plays are counted server-side. Writing tasks were dropped
(voice-only app) and personal-detail questions (school name) reworded to fit the child-privacy rule.

## 2026-12-05 – No device full screen; double-confirmed progress clearing
Owner: don't put the device into full screen (removed button + auto full screen) – full window height is enough.
Clearing progress needs a trash button and two confirmations; added a 1.2 s unlock delay on each destructive button
because children tap fast.

## 2026-12-05 – Repeat-after-correction is enforced by code, with no skip
Owner: after a correction the learner must repeat it; without that the AI must not move to the next step.
The model only proposes the sentence (`[[REPEAT: …]]`); the server owns the gate (pending target, match check,
completion blocked). LCS word matching tolerates recognition noise and extra words; thresholds are gentler for younger
children. No skip/escape button by design – if young children get stuck (bad mic, recognition), consider a parent skip
or lowering `REPEAT_THRESHOLD.little` (see TODO).

## 2026-12-05 – SVG icons, no emoji
Owner request. Emoji render differently per OS and can't take the neon theme colours. Icons are hand-drawn 24×24 SVGs used
as CSS masks (`currentColor`), so they glow with their context. Catalogue in docs/ICONS.md.

## 2026-12-05 – Natural voice: Kokoro-82M via HeadTTS, run server-side on CPU (q8)
Owner: browser voice is robotic. Kokoro is one of the most natural small open TTS models; HeadTTS returns word *and*
viseme timestamps, which TalkingHead uses for exact lip-sync. Runs as a child process (REST, 127.0.0.1:8882).
CPU + q8 (`model_quantized.onnx`, 92 MB) – Node WebGPU in transformers.js is not reliable. Measured on M3 Max:
~2 s for a 5 s sentence; replies are streamed per sentence so the first audio comes sooner.
Voice `af_heart` (Kokoro's top-rated); `af_bella` also installed. Owner approved the downloads.

## 2026-12-07 – Three ways to choose the AI brain (owner decision)
1. Hosted model on our server (default, nothing to install).
2. Bring your own API key (OpenAI-compatible). The key is stored **only in the user's browser** (never on the server),
   and the browser sends it with each chat call. Server calls the provider and never persists the key.
3. Local model on the user's computer. The browser relays the model call: server builds the prompt and checks the
   reply, the browser sends the prompt to the user's Ollama on localhost and posts the reply back. Model downloads and
   progress run through the browser to that Ollama. Needs Ollama and OLLAMA_ORIGINS set to our site.
Phases: A per-user brain settings + "Change model" screen; B bring-your-own-key; C local-model relay.

## 2026-12-07 – React + Tailwind + motion-brew UI (owner decision)
Motion Brew's components are React and Tailwind v4 only, so the app moved from plain JS to React (Vite). Every visible
UI piece is a motion-brew component except the listening orb. motion-brew has no orb that can take the lesson's real
state, and VoicePrompt runs its own demo words, so the orb was kept as the one exception (owner choice). The motion-brew
AuthCard was not used on the login page: it always shows email/password and Apple/GitHub buttons this app cannot honour.
"Landing" means the app's start screen (age, plan, day); the marketing hero is a later pass.

## 2026-12-07 – 3D avatar removed; Siri-style orb instead (owner decision)
The owner decided not to use the 3D avatar. The stage shows a CSS/JS orb whose animation follows the app state:
listening = swells with the mic level (`--mic-level`, the same meter as before), speaking = pulse plus a bump per word.
Dropping TalkingHead and three.js removes ~40 MB of dependencies and the 37 MB model; the 2D stage fallback went with it.
`face.js` stays for the landing mascot only. The sections below about the 3D avatar and the kid avatar are history.

## 2026-12-05 – Realistic 3D avatar: TalkingHead + mpfb.glb (CC0) (superseded 2026-12-07)
TalkingHead (MIT) gives a full 3D head with ARKit/viseme blend shapes, idle motion, eye contact and gestures.
Of its sample avatars only `mpfb.glb` (MakeHuman/MPFB) is CC0; Avaturn/AvatarSDK/VRoid/Ready Player Me samples are
non-commercial only, so they were not used. Any Mixamo-rigged GLB with ARKit + Oculus viseme blend shapes can be swapped
in via `AVATAR_URL` in `public/js/avatar3d.mjs` (check its licence). 2D SVG face kept as fallback.

## 2026-12-05 – 30-day curriculum, completion decided by code, progress on device
Owner: teach by a curriculum, mark days done, 30 days to fluency; progress on the user's device, resettable, no DB.
Same weekly themes for every band (easy to reason about), band-specific words/patterns. Completion = words actually
said (regex detection) + min turns, so the LLM can't "complete" a day on its own; its `[[LESSON_COMPLETE]]` marker only
allows finishing early when half the words were said. Progress in localStorage per band; server stays stateless.
Days unlock in order so the plan is followed.

## 2026-12-05 – Lean CLI flags, 14 s × 2 attempts (supersedes "30 s timeout" below)
Same prompt timed 7 s / 86 s / 7 s – the spikes are service-side waiting (low CPU), not startup.
Bridge now uses `--tools "" --strict-mcp-config --disable-slash-commands --setting-sources "" --no-session-persistence --effort low`,
cwd = temp dir, 14 s per attempt, 2 attempts, then offline fallback. Measured after: 3.8 / 6.6 / 6.7 / 5.2 s via Herd HTTPS.
`--tools ""` is also a safety measure: the tutor can't run commands whatever a child says.
`--bare` was rejected: it skips keychain reads, which breaks subscription login.

## 2026-12-05 – Serve via Laravel Herd: https://english-speaking-ai.test
Owner request. `herd proxy english-speaking-ai http://127.0.0.1:3000 --secure` → Herd's nginx terminates TLS with a
trusted cert and proxies to Node (http → https redirect included). HTTPS is required for mic access on non-localhost origins.
Herd does not run Node processes, so `npm start` must be running. Revisit: a launchd agent to auto-start the server.

## 2026-12-05 – Brave: detect and explain instead of retrying
Brave has `webkitSpeechRecognition` but blocks Google's backend → `network` error every time. App now detects Brave
(`navigator.brave.isBrave()`), stops retrying, and tells the child to use Chrome/Edge or type.
Real fix for every browser: local speech-to-text (whisper.cpp) – see TODO.

## 2026-12-05 – Keep the CLI's default model; 30 s timeout
Measured via `claude -p` on the dev PC: default model replied in 5.9 s and 7.0 s; `--model haiku`
took 45 s+ (timed out) and then 26 s. So `CLAUDE_MODEL` is unset by default. Timeout cut from 45 s
to 30 s so a child never waits too long before the offline fallback answers.
Revisit: re-measure after CLI updates; if latency matters, consider a long-lived process (see TODO).

## 2026-12-05 – "Claude bridge" = Claude Code CLI (`claude -p`) on the user's PC
Read the request "run by user PC's claude bridge, no AI subscription" as: no API key or paid AI
service inside the app; reuse the Claude login already on the PC. **Needs owner confirmation.**
If "bridge" means something else (e.g. a specific local bridge app/port), only `server/bridge.js` changes.

## 2026-12-05 – Browser Web Speech API for listening and speaking
Free, built in, no keys. Downsides: recognition is Chrome/Edge only (and Chrome sends audio to Google),
and voice quality depends on the OS. Alternatives to revisit: local Whisper (whisper.cpp) for STT,
Piper/Kokoro for natural TTS with a real audio stream (would also enable true lip-sync).

## 2026-12-05 – Stylised SVG face, not a photo-real avatar
No assets or licences needed, tiny, animates smoothly, easy to tune. A photo-real or 3D avatar
(e.g. a Three.js/Ready Player Me head or a pre-rendered video face) can replace it behind the same
`SunnyFace` API.

## 2026-12-05 – Zero runtime dependencies, no build step
Easy to run on any family PC with just Node. Add a dependency only when it clearly earns its place.

## 2026-12-05 – Log everything to local JSONL
Three streams (server/chat/client) under `logs/`, grep-able by sessionId. Logs stay on the PC
because they contain children's speech.

## SETUP_LOCKED for the public server (2026-12-06)
On the VPS the owner wants the AI brain permanent – not even an admin account should change it from the browser (a
stolen admin session must not be able to swap the model or point it at another API). `SETUP_LOCKED=1` blocks every
`/api/setup/*` route before the admin check and hides the setup UI; the brain comes from env (`LLM_BACKEND`, `LLM_MODEL`).
Changing it needs root on the server (edit `/etc/sunny.env`, restart).

## Sunny → Sophia: rename what people see, keep internal names (2026-12-06)
The owner renamed the tutor to Sophia. Every visible/spoken "Sunny" changed, but code identifiers (`SunnyProgress`,
`SunnyFace`, `window.sunnySay`), the localStorage key `sunny.progress.v1`, log event names and the server's `sunny`
user/service/paths did not: renaming the storage key would wipe every child's saved progress, and the deploy paths gain
nothing from a rename.

## Kid avatar by reshaping the adult model (2026-12-06)
No free child model exists with the Mixamo rig + ARKit/Oculus viseme blend shapes TalkingHead needs, and making one
(MakeHuman via Blender) was more work than the owner wanted. `public/js/kid.mjs` warps the head meshes in bind pose and
scales Spine/Neck/Head bones at load. The eyeball mesh is never moved – the eye bones rotate around it – so "bigger eyes"
means opening the lids wider. Uniform bone scales avoid shear; legs are untouched because poses set an absolute hips
height. A procedural hijab/abaya was tried first and dropped (owner: did not look good).
