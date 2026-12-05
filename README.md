# Sunny – English Speaking Buddy (ages 4–16)

A realistic 3D tutor with a natural voice who teaches children to speak English with a **30-day plan**.
The child picks their age, chooses today's lesson, allows the microphone and talks. Sunny teaches the day's
words and sentence patterns, listens, corrects gently, shows big captions, and marks the day **done** when
the child has used enough of the new words. Progress is saved only in this browser – press **Start over** to wipe it.

## Quick start
1. Start the app (`npm start`) and open it – a **setup screen** checks your computer, recommends a model and lets you
   choose: local model, an OpenRouter-compatible API key, or an AI assistant you already have (Claude Code, Codex…).
   Or from a terminal: `npm run setup` – first install only. Installs packages, downloads the 3D avatar and voices, installs
   [Ollama](https://ollama.com) (free local model runner) and downloads the tutor's brain, **gemma3:4b** (~3.3 GB).
   Nothing large is kept in the repo.
2. One time: `npm run herd:setup` (creates the [Laravel Herd](https://herd.laravel.com) HTTPS site).
3. `npm start` (keep it running – it also starts Ollama if needed).
4. Open **https://english-speaking-ai.test** in **Chrome or Edge**, pick an age and a day, press **Start**, and allow the microphone.

Everything runs on this computer: no cloud AI, no API key, no subscription. Without Herd, http://localhost:3000 also works.
Want a different model? `LLM_MODEL=qwen3:4b npm run setup:llm` and start with the same `LLM_MODEL`.
(Optional: `npm run start:claude` uses the Claude Code CLI instead of the local model.)

**Brave doesn't work for voice:** it blocks the speech service that browser listening depends on. Use Chrome or Edge.

## The 30-day plan
| Week | Theme | Examples |
|---|---|---|
| 1 | All about me | greetings, age, family, feelings, colours, food |
| 2 | My daily life | morning routine, school, home, hobbies, animals, weather |
| 3 | Out and about | clothes, places, transport, time, shopping, yesterday (past) |
| 4 | Express yourself | questions, opinions, describing people, directions, politeness, future, stories |
| 5 | Fluency finale | Day 29 long conversation · Day 30 "talk about you" for two minutes |

Every age group (4–6, 7–9, 10–13, 14–16) has its own track. Ages 10–13 follow the Year 8 workbook (`curriculum/middle.json`); see docs/CURRICULUM.md.

## Credits
- Brain: [Gemma 3 4B](https://ollama.com/library/gemma3) (Gemma Terms of Use) via [Ollama](https://ollama.com) (MIT)
- Voice: [Kokoro-82M](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped) (Apache-2.0) via [HeadTTS](https://github.com/met4citizen/HeadTTS) (MIT)
- Avatar engine: [TalkingHead](https://github.com/met4citizen/TalkingHead) (MIT) + three.js (MIT)
- Avatar model: `mpfb.glb` made with MakeHuman/MPFB (CC0)
- Font: [Fredoka](https://fonts.google.com/specimen/Fredoka) (Google Fonts, OFL), self-hosted via Fontsource

## Privacy
Everything runs on this computer. Logs (including what the child says) stay in `logs/`, and lesson progress stays in the browser.
In Chrome, the browser's speech recognition sends audio to Google to turn it into text.

More detail: `CLAUDE.md` and `docs/`.
