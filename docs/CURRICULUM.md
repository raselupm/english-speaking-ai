# Curriculum

Each age band has its own 30-day track:

| Band | Ages | Source |
|---|---|---|
| `little` | 4–6 | built-in (server/curriculum.js `LESSONS`/`REVIEWS`, converted to the rich format at load time) |
| `early` | 7–9 | built-in |
| `middle` | 10–13 (Year 8 = age 12–13) | **`curriculum/middle.json`** – the owner's 30-Day Spoken English Workbook (Year 8) |
| `teen` | 14–16 | built-in |

If `curriculum/<band>.json` exists it replaces the built-in track for that band (loaded once at server start –
restart after editing). A broken file stops the server with an error, on purpose.

## Adding a workbook for another year
1. Paste the workbook to Claude and ask it to convert it to `curriculum/<band>.json` in the format below.
2. Adapt it for a **voice-only** app: drop writing/homework; turn worksheets and written tests into spoken
   `questions` / `quiz`; never ask for personal details (school name, address, phone…).
3. Restart the server and run `npm test` (checks 30 days, challenge kinds, etc.).
4. Preview any day without unlocking: `https://english-speaking-ai.test/?preview=1` (nothing is saved).

## Track file format

```jsonc
{
  "band": "middle",
  "title": "30-Day Spoken English – Year 8",
  "source": "where it came from + how it was adapted",
  "level": "Beginner to Intermediate",
  "objectives": ["Introduce themselves confidently.", "..."],
  "weeks": [ { "week": 1, "title": "Building basic English confidence", "days": [1, 7], "target": "Speak for 1–3 minutes" } ],
  "everydaySentences": ["Good morning!", "..."],   // spread over the 30 days as "phrase of the day"
  "wordBank": ["beautiful", "..."],                // spread over the days as optional bonus words
  "days": [                                         // exactly 30
    {
      "day": 1,
      "title": "Introducing yourself",
      "type": "lesson",                             // lesson | assessment | review
      "objective": "Introduce yourself using complete sentences.",
      "vocabulary": [ { "word": "name", "example": "My name is Adam." } ],   // words the child must SAY (detected)
      "sentences": ["Hello! My name is ___."],     // "How to say it" – shown and modelled
      "grammar": { "title": "Present simple", "explanation": "…", "examples": ["She plays football."] },  // optional
      "conversation": [ { "speaker": "A", "text": "Hello! What's your name?" } ],                         // optional, Sophia role-plays it
      "questions": ["What is your name?"],          // optional practice questions / spoken worksheet
      "quiz": ["She ___ to school every day. (go)"],// optional spoken grammar quiz (assessment days)
      "selfCheck": ["I can introduce myself."],     // optional, shown to the tutor for test days
      "challenges": [                               // at least one; ALL must be done to complete the day
        { "kind": "talk", "prompt": "Speak about yourself for one minute.", "seconds": 60 },
        { "kind": "questions", "prompt": "Ask Sophia ten questions.", "count": 10 },
        { "kind": "roleplay", "prompt": "You are the customer, Sophia is the shopkeeper.", "turns": 4, "role": "shopkeeper" }
      ]
    }
  ]
}
```

## How a day is taught and completed
- Sophia teaches in steps: warm-up → vocabulary with examples → "Say it with me" sentences → grammar focus →
  practice conversation → practice questions → phrase of the day. Corrections must be repeated (yellow card).
- When enough target words are said, the server makes the **speaking challenge** due; Sophia introduces it and ends
  with `[[CHALLENGE]]` (if she forgets, the server adds a one-line intro and starts it anyway).
  - **talk** – timed mode in the browser: Sophia is silent, a timer runs, continuous listening; the whole talk is sent at
    the end. Passed at **75 %** of the target time (`TALK_PASS_RATIO`) – too short → encouragement and the timer restarts.
  - **questions** – the child asks Sophia questions; each utterance that looks like a question counts (`isQuestion`).
  - **roleplay** – Sophia plays the role for N turns.
- A day completes when: enough target words said (`COMPLETION[band].wordsRatio`) **and** every challenge is done
  (or, without challenges, `minTurns` reached). Then Sophia gives short feedback, congratulates and points to the next day –
  no more questions.
- Assessment days (7, 14, 21, 29, 30 in the Year 8 track) chain several challenges, e.g. the final exam's five tests.
