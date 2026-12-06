# Architecture

```
 Browser (Chrome/Edge)                                    This PC
 ┌───────────────────────────────────────────┐      ┌──────────────────────────────────────────┐
 │ Landing: age → 30-day plan → pick day     │ GET  │ server/index.js (node:http) :3000        │
 │   progress.js (localStorage, on device) ◀─┼──────┤  /api/curriculum → curriculum.js         │
 │ Lesson stage:                             │      │                                          │
 │   SpeechRecognition ─ text ───────────────┼─POST─▶  /api/chat ─ detectWords, evaluate       │
 │   lesson panel (word chips, patterns)     │◀─────┤     └─ bridge.js → `claude -p` (no tools)│
 │                                           │      │        fallback: offline.js              │
 │   reply ─ split into sentences ───────────┼─POST─▶  /api/tts → tts.js ──▶ HeadTTS :8882    │
 │   avatar3d.mjs (TalkingHead + three.js) ◀─┼──────┤     (Kokoro-82M, words+visemes+WAV)      │
 │     speakAudio → lip-sync + word captions │      │                                          │
 │   clientlog.js ─ events ──────────────────┼─POST─▶  /api/log → logs/client-*.jsonl         │
 └───────────────────────────────────────────┘      │  logger.js → logs/server|chat-*.jsonl    │
       ▲ https://english-speaking-ai.test           └──────────────────────────────────────────┘
       └── Laravel Herd nginx (TLS) ─ proxy ─▶ 127.0.0.1:3000
```

## Lesson loop (public/js/app.js)
1. `beginLesson(day)` loads saved progress for that day, renders the lesson panel, `POST /api/start` → templated greeting.
2. `speak(reply)`: split into sentence parts → `/api/tts` per part (sequential) → each part is queued on the avatar as soon
   as it arrives (`Avatar3D.enqueue`), `finish()` fires when all audio has played → `startListening()`.
3. Child speaks (or types) → `handleUserText` → `POST /api/chat` with `{ day, wordsUsed, turns, complete, history, text }`.
4. Server: `detectWords` finds newly said target words → system prompt includes the lesson, words said, words to focus on
   and the teaching method → `claude -p` → `evaluateProgress` (words ratio + min turns, optional model signal).
   On completion the server answers itself – congratulation + next-day invitation, **no question** (no Claude call when
   completion is known from words+turns). After that, every message in the session gets a "press Next day" nudge.
5. Browser saves `{ wordsUsed, turns, completed, repeat }` to localStorage, pops the new word chips, confetti + thumbs-up on completion.

## Repeat-after-correction gate
```
child: "yesterday I go to park"      → Sophia corrects + [[REPEAT: Yesterday I went to the park.]]
                                        server: repeatTarget = that sentence → card "Your turn! Say it"
child: "I like ice cream"             → matchRepeat score .11 < .7 → still pending, prompt: "do NOT move on, ask again"
child: "yesterday I went to park"     → score .56 → still pending (card shakes, try dots fill)
child: "yesterday I went to the park" → score 1.0 → repeat_done → Sophia praises and continues; day may complete again
```
The decision is made in code (server/repeat.js), never by the model; while pending, the day cannot complete.

## "Say:" card (not gated)
`[[SAY: words]]` (or the `detectSayPhrase` fallback) → `sayTarget` → cyan card that stays visible while the child reads
and speaks; replaced by the next reply's target or hidden. A pending REPEAT takes priority over SAY.

Phases: `idle → thinking → speaking → listening → thinking …` (+ `paused`, and `done` once the day is finished – the mic stays off and the "Go to Day N" card shows). The recognizer is off while Sophia speaks
(no echo loop). Watchdogs recover if speech never starts.

## Speaking fallbacks
| Situation | Voice | Face |
|---|---|---|
| normal | Kokoro (HeadTTS) | 3D TalkingHead, viseme lip-sync |
| no WebGL / avatar load failed | Kokoro via Web Audio | 2D SVG face, word-timed mouth |
| TTS down (2 failures) | browser speechSynthesis | 3D idle or 2D face |

## Server pieces
- `curriculum.js` – data + `detectWords` + `evaluateProgress`. Stateless.
- `bridge.js` – one `claude -p` per turn, lean locked-down flags, 14 s × 2 attempts.
- `tts.js` – spawns HeadTTS with a generated config (REST only, 127.0.0.1:8882, CPU, q8), warms it up, restarts on crash
  with backoff, chunks text ≤ 400 chars.
- Static: `/vendor/three/*` and `/vendor/talkinghead/*` are served straight from `node_modules` (importmap in index.html);
  `/avatars/*` and vendor files get a 7-day cache header; files are streamed.

## Progress storage (public/js/progress.js)
`localStorage["sunny.progress.v1"] = { version: 1, bands: { <bandId>: { days: { "<n>": { completed, completedAt, wordsUsed, turns, startedAt } } } } }`
Per age band because each band has its own track. `reset()` deletes the key.
