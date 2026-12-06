'use strict';

process.env.LOG_DIR = require('path').join(require('os').tmpdir(), 'sunny-test-logs');

const test = require('node:test');
const assert = require('node:assert');
const { matchRepeat, sanitizeTarget, tokens } = require('../server/repeat');
const { buildSystemPrompt, profileForAge } = require('../server/profiles');

const T = 'Yesterday I went to the park.';

test('exact and near-exact repeats pass', () => {
  assert.strictEqual(matchRepeat('yesterday I went to the park', T, 'early').match, true);
  assert.strictEqual(matchRepeat('Yesterday, I went to the park!', T, 'teen').match, true);
  assert.strictEqual(matchRepeat('okay yesterday I went to the park Sophia', T, 'teen').match, true, 'extra words are fine');
});

test('repeating the mistake fails', () => {
  const r = matchRepeat('yesterday I go to park', T, 'teen');
  assert.strictEqual(r.match, false);
  assert.ok(r.score < 0.8);
});

test('unrelated answer fails', () => {
  assert.strictEqual(matchRepeat('I like pizza', T, 'little').match, false);
});

test('contractions count as the full form', () => {
  assert.deepStrictEqual(tokens("I'm happy"), ['i', 'am', 'happy']);
  assert.strictEqual(matchRepeat('I am happy because it is sunny', "I'm happy because it's sunny.", 'teen').match, true);
  assert.strictEqual(matchRepeat("I don’t like rice", 'I do not like rice.', 'teen').match, true);
});

test('younger children get a gentler pass mark', () => {
  // 4 of 6 words in order → 0.67: passes for little (0.6), fails for teen (0.8)
  const said = 'I went the park';
  assert.strictEqual(matchRepeat(said, T, 'little').match, true);
  assert.strictEqual(matchRepeat(said, T, 'teen').match, false);
});

test('sanitizeTarget rejects empty, one-word and overlong sentences', () => {
  assert.strictEqual(sanitizeTarget(''), null);
  assert.strictEqual(sanitizeTarget('Hi'), null);
  assert.strictEqual(sanitizeTarget('word '.repeat(60)), null);
  assert.strictEqual(sanitizeTarget('  "I have a dog."  '), 'I have a dog.');
});

test('prompt: pending repeat blocks moving on; done repeat allows it', () => {
  const p = profileForAge(9);
  const pending = buildSystemPrompt(p, 9, null, { status: 'pending', sentence: T, attempt: 2, said: 'I go park' });
  assert.match(pending, /NOT DONE YET \(try 2\)/);
  assert.match(pending, /Do NOT move to the next step/);
  const done = buildSystemPrompt(p, 9, null, { status: 'done', sentence: T });
  assert.match(done, /correctly repeated/);
  assert.match(buildSystemPrompt(p, 9), /\[\[REPEAT: <the corrected sentence>\]\]/);
});

test('detectSayPhrase finds what Sophia asked the child to say (fallback for a missing [[SAY]] marker)', () => {
  const { detectSayPhrase, sanitizeSay } = require('../server/repeat');
  assert.strictEqual(detectSayPhrase('Great! Say it with me: Nice to meet you! Can you say it?'), 'Nice to meet you!');
  assert.strictEqual(detectSayPhrase('A new word: friend. Say it with me: friend. Who is your friend?'), 'friend');
  assert.strictEqual(detectSayPhrase('Can you say "I have a dog"?'), 'I have a dog');
  assert.strictEqual(detectSayPhrase('Now you say goodbye to me!'), 'goodbye!');
  assert.strictEqual(detectSayPhrase('What is your name?'), null);
  assert.strictEqual(detectSayPhrase('Can you say it all again?'), null, 'pronoun references are not phrases');
  assert.strictEqual(detectSayPhrase('Try saying the whole sentence again.'), null);
  assert.strictEqual(sanitizeSay('friend'), 'friend', 'single words are allowed for Say');
  assert.strictEqual(sanitizeSay('one two three four five six seven eight nine ten eleven twelve thirteen'), null);
});

test('a question is never shown as a "Say:" phrase', () => {
  const { sanitizeSay } = require('../server/repeat');
  assert.strictEqual(sanitizeSay('Who do you like to play with at home?'), null);
  assert.strictEqual(sanitizeSay('My father is kind.'), 'My father is kind.');
});
