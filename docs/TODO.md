# TODO / open questions

## Needs owner input
- [ ] Orb look: is the Siri-style orb the final stage visual, or should it get a face/character later?
- [ ] Tutor name/personality ("Sophia" placeholder) and voice (`af_heart`; try `?kokoro=af_bella`). Male/female option?
- [ ] Curriculum review by a teacher: word lists per age, completion ratios (`COMPLETION` in server/curriculum.js).
- [ ] Should days unlock strictly in order, or let children jump ahead?
- [ ] Parent view: summary of days done / words learned (data already in localStorage + logs).

- [ ] Repeat gate has no escape: decide whether a parent-only skip (or auto-simplify after N tries) is wanted for 4–6 year olds.

- [ ] Default local model: gemma3:4b is fast but weaker at tagging corrections. Try gemma3:12b (~8 GB) or qwen3:8b on
      machines with ≥16 GB RAM and pick the best default per hardware.

## Improvements
- [ ] Latency: reply ≈ 4–7 s (Claude) + first sentence TTS ≈ 1–2 s. Options: long-lived `claude` stream-json session;
      stream Claude's text and synthesize the first sentence before the reply is finished; `tts.threads: 2`.
- [ ] Local STT (whisper.cpp) so Brave/Safari/Firefox work and audio never leaves the PC.
- [ ] Barge-in: let the child interrupt Sophia (needs echo-safe detection).
- [ ] Pronunciation feedback using recognition confidence; "repeat after me" drills with scoring.
- [ ] Speak target words more slowly / spell them on request (HeadTTS supports per-item speed and `characters` input).
- [ ] Export/import progress as a file (so it can move between devices without a DB).
- [ ] Auto-start the Node server (launchd agent) so the Herd site works without `npm start`.
- [ ] Log rotation/cleanup policy.
- [ ] Browser end-to-end test (Playwright) with the fake-mic stub from CLAUDE.md.
