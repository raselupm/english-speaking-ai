'use strict';

process.env.LOG_DIR = require('path').join(require('os').tmpdir(), 'sunny-test-logs');

const test = require('node:test');
const assert = require('node:assert');
const c = require('../server/curriculum');
const { chunkText } = require('../server/tts');
const { buildSystemPrompt, profileForAge } = require('../server/profiles');
const { greeting } = require('../server/offline');

const BANDS = ['little', 'early', 'middle', 'teen'];

test('every band has 30 days with words, patterns, title and goal', () => {
  for (const b of BANDS) {
    const track = c.getTrack(b);
    assert.strictEqual(track.length, 30, b);
    track.forEach((d, i) => {
      assert.strictEqual(d.day, i + 1);
      assert.ok(d.title && d.goal, `${b} day ${d.day} title/goal`);
      assert.ok(d.words.length >= 4, `${b} day ${d.day} has ${d.words.length} words`);
      assert.ok(d.patterns.length >= 1, `${b} day ${d.day} patterns`);
      assert.ok(d.week >= 1 && d.week <= 5);
    });
    assert.deepStrictEqual(track.filter((d) => d.review).map((d) => d.day), [7, 14, 21, 29, 30]);
  }
});

test('getLesson validates the day', () => {
  assert.strictEqual(c.getLesson('early', 0), null);
  assert.strictEqual(c.getLesson('early', 31), null);
  assert.strictEqual(c.getLesson('nope', 3), null);
  assert.strictEqual(c.getLesson('early', '3').title, 'My family');
});

test('detectWords: phrases, endings, apostrophes, no partial matches', () => {
  assert.deepStrictEqual(c.detectWords('I have two sisters and a brother', ['sister', 'brother', 'mother']), ['sister', 'brother']);
  assert.deepStrictEqual(c.detectWords('Nice to meet you!', ['nice to meet you']), ['nice to meet you']);
  assert.deepStrictEqual(c.detectWords('I don’t like rice', ["don't like"]), ["don't like"]);
  assert.deepStrictEqual(c.detectWords('I watched TV', ['watch']), ['watch']);
  assert.deepStrictEqual(c.detectWords('the cathedral', ['cat']), []);
  assert.deepStrictEqual(c.detectWords('a picky-eater', ['picky eater']), ['picky eater']);
});

test('evaluateProgress needs enough words AND turns AND challenges; model signal cannot finish a lesson alone', () => {
  const lesson = c.getLesson('early', 3); // 7 words, ratio 0.6 → 5 needed, 5 turns, 1 talk challenge
  assert.strictEqual(c.wordsNeeded('early', lesson), 5);
  const five = lesson.words.slice(0, 5);
  assert.strictEqual(c.evaluateProgress('early', lesson, { wordsUsed: five, turns: 4, challengesDone: 0 }).complete, false);
  assert.strictEqual(c.evaluateProgress('early', lesson, { wordsUsed: five, turns: 4, challengesDone: 1 }).complete, true, 'all challenges done replaces the turn minimum');
  assert.strictEqual(c.evaluateProgress('early', lesson, { wordsUsed: five, turns: 5, challengesDone: 1 }).complete, true);
  assert.strictEqual(c.evaluateProgress('early', lesson, { wordsUsed: five, turns: 5, challengesDone: 0 }).complete, false, 'challenge required');
  assert.strictEqual(c.evaluateProgress('early', lesson, { wordsUsed: lesson.words.slice(0, 2), turns: 9, modelSaysDone: true, challengesDone: 1 }).complete, false);
  assert.strictEqual(c.evaluateProgress('early', lesson, { wordsUsed: lesson.words.slice(0, 3), turns: 5, modelSaysDone: true, challengesDone: 1 }).complete, true);
});

test('Year 8 workbook track (middle.json) is loaded with rich content', () => {
  const info = c.getTrackInfo('middle');
  assert.match(info.source, /Year 8/);
  assert.strictEqual(info.weeks.length, 5);
  const d3 = c.getLesson('middle', 3);
  assert.strictEqual(d3.title, 'My daily routine');
  assert.strictEqual(d3.grammar.title, 'Present simple');
  assert.ok(d3.vocabulary.every((v) => v.example), 'every Day 3 word has an example');
  assert.strictEqual(c.getLesson('middle', 30).challenges.length, 5, 'final exam has 5 tests');
  assert.ok(c.getLesson('middle', 1).phrases.length >= 1, 'phrase of the day');
  for (const d of c.getTrack('middle')) {
    assert.ok(d.challenges.length >= 1, `day ${d.day} has a challenge`);
    for (const ch of d.challenges) assert.ok(['talk', 'questions', 'roleplay'].includes(ch.kind), `day ${d.day} kind ${ch.kind}`);
  }
});

test('every band has a 10–13 / 14–16 split and Year 8 ages map to the workbook track', () => {
  const { profileForAge } = require('../server/profiles');
  assert.strictEqual(profileForAge(12).id, 'middle');
  assert.strictEqual(profileForAge(13).id, 'middle');
  assert.strictEqual(profileForAge(14).id, 'teen');
});

test('isQuestion and talkPassed', () => {
  assert.strictEqual(c.isQuestion('where do you live'), true);
  assert.strictEqual(c.isQuestion('Is it raining?'), true);
  assert.strictEqual(c.isQuestion('I live in a flat.'), false);
  const talk = { kind: 'talk', seconds: 60 };
  assert.strictEqual(c.talkPassed(talk, 45), true, '75% counts');
  assert.strictEqual(c.talkPassed(talk, 30), false);
});

test('system prompt includes the lesson, remaining words and the completion marker', () => {
  const p = profileForAge(8);
  const lesson = c.getLesson('early', 3);
  const prompt = buildSystemPrompt(p, 8, { lesson, wordsUsed: ['mother'], turns: 2, complete: false });
  assert.match(prompt, /Day 3 of a 30-day/);
  assert.match(prompt, /Focus next on: father/);
  assert.match(prompt, /\[\[LESSON_COMPLETE\]\]/);
  const done = buildSystemPrompt(p, 8, { lesson, wordsUsed: lesson.words, turns: 8, complete: true });
  assert.match(done, /ALREADY COMPLETED/);
  assert.doesNotMatch(done, /\[\[LESSON_COMPLETE\]\]/);
});

test('greeting does not double punctuation', () => {
  const p = profileForAge(8);
  assert.doesNotMatch(greeting(p, 8, c.getLesson('early', 1)), /!\./);
});

test('chunkText keeps chunks under the HeadTTS limit and loses no text', () => {
  const long = 'This is a sentence. '.repeat(60).trim();
  const chunks = chunkText(long);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((ch) => ch.length <= 400));
  assert.strictEqual(chunks.join(' ').replace(/\s+/g, ' '), long);
});

test('day-finished messages celebrate and point to the next day without asking a question', () => {
  const { nextDayInvite, finishedNudge, completionLine } = require('../server/offline');
  for (const age of [5, 8, 11, 15]) {
    const p = profileForAge(age);
    const lesson = c.getLesson(p.id, 3);
    const next = c.getLesson(p.id, 4);
    const msg = `${completionLine(p, lesson)} ${nextDayInvite(p, next)}`;
    assert.doesNotMatch(msg, /\?/, msg);
    assert.match(msg, /Day 4/);
    assert.doesNotMatch(nextDayInvite(p, null), /\?/);
    for (let n = 0; n < 4; n++) assert.doesNotMatch(finishedNudge(p, next, n), /\?/);
  }
});
