'use strict';

process.env.LOG_DIR = require('path').join(require('os').tmpdir(), 'sunny-test-logs');

const test = require('node:test');
const assert = require('node:assert');
const { profileForAge, buildSystemPrompt, PROFILES } = require('../server/profiles');
const { formatTranscript, cleanForSpeech } = require('../server/bridge');
const { offlineReply, greeting } = require('../server/offline');

test('every age 4–16 maps to exactly one profile', () => {
  for (let age = 4; age <= 16; age++) {
    const matches = PROFILES.filter((p) => age >= p.minAge && age <= p.maxAge);
    assert.strictEqual(matches.length, 1, `age ${age}`);
    assert.ok(profileForAge(age));
  }
});

test('out-of-range and invalid ages are rejected', () => {
  for (const bad of [3, 17, 0, -1, 7.5, '', null, undefined, 'abc']) {
    assert.strictEqual(profileForAge(bad), null, String(bad));
  }
  assert.ok(profileForAge('8'), 'numeric strings are accepted');
});

test('system prompt carries the age and word limit', () => {
  const p = profileForAge(5);
  const prompt = buildSystemPrompt(p, 5);
  assert.match(prompt, /5 years old/);
  assert.match(prompt, new RegExp(`Maximum ${p.maxWordsPerReply} words`));
});

test('transcript keeps the last 12 turns and ends with the child line', () => {
  const history = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `t${i}` }));
  const out = formatTranscript(history, 'hello');
  assert.ok(!out.includes('t7\n'));
  assert.ok(out.includes('t19'));
  assert.match(out, /Child: hello\n/);
});

test('cleanForSpeech strips markdown and emoji', () => {
  assert.strictEqual(cleanForSpeech('**Great** job! 🎉  # Yay'), 'Great job! Yay');
});

test('offline tutor always has something to say', () => {
  const { getLesson } = require('../server/curriculum');
  for (const p of PROFILES) {
    const lesson = getLesson(p.id, 3);
    assert.ok(offlineReply(p.id, 0));
    assert.ok(offlineReply(p.id, 99, lesson, []));
    assert.match(offlineReply(p.id, 0, lesson, []), new RegExp(lesson.words[0]));
    assert.ok(offlineReply(p.id, 1, lesson, lesson.words)); // all words used → pattern practice
    assert.ok(greeting(p, p.minAge));
    assert.match(greeting(p, p.minAge, lesson), /Day 3/);
  }
});

test('parseReply (shared by all LLM backends) extracts markers and cleans text for speech', () => {
  const { parseReply } = require('../server/bridge');
  const r = parseReply('<think>planning…</think>Great **job**! We say: I have a dog. Can you say it? [[REPEAT: I have a dog.]]');
  assert.strictEqual(r.reply, 'Great job! We say: I have a dog. Can you say it?');
  assert.strictEqual(r.repeatTarget, 'I have a dog.');
  const c = parseReply('Challenge time! Talk for one minute. [[CHALLENGE]]');
  assert.strictEqual(c.challengeStart, true);
  assert.strictEqual(c.reply, 'Challenge time! Talk for one minute.');
  assert.strictEqual(parseReply('Well done! [[LESSON_COMPLETE]]').lessonDone, true);
  assert.strictEqual(parseReply('Say it with me: hello. [[SAY: hello]]').sayTarget, 'hello');
});

test('unfilled pattern gaps are never spoken and do not break markers', () => {
  const { parseReply } = require('../server/bridge');
  const r = parseReply('Say it with me: I ate [gap]. [[SAY: I ate [gap].]]');
  assert.strictEqual(r.reply, 'Say it with me: I ate something.');
  assert.strictEqual(r.sayTarget, 'I ate something.');
  assert.strictEqual(parseReply('I live in ___.').reply, 'I live in something.');
});
