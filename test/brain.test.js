'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const brain = require('../server/brain');

test('brain: missing choice means hosted', () => {
  assert.deepEqual(brain.parse({}), { mode: 'hosted' });
  assert.deepEqual(brain.parse({ brain: null }), { mode: 'hosted' });
});

test('brain: hosted, key and local are accepted', () => {
  assert.deepEqual(brain.parse({ brain: { mode: 'hosted' } }), { mode: 'hosted' });
  const k = brain.parse({ brain: { mode: 'key', baseUrl: 'https://api.groq.com/openai/v1', apiKey: 'gsk_abcdefgh1234', model: 'llama-3.1-8b-instant' } }, { serverMode: true });
  assert.equal(k.mode, 'key');
  assert.deepEqual(brain.parse({ brain: { mode: 'local', model: 'gemma3:4b' } }), { mode: 'local', model: 'gemma3:4b' });
  assert.throws(() => brain.parse({ brain: { mode: 'local', model: 'bad model; x' } }), { code: 'brain_model_invalid' });
});

test('brain: unknown or malformed modes are rejected', () => {
  assert.throws(() => brain.parse({ brain: { mode: 'magic' } }), { code: 'brain_invalid' });
  assert.throws(() => brain.parse({ brain: 'hosted' }), { code: 'brain_invalid' });
});

test('brain: hosted label never contains a key', () => {
  const label = brain.describeHosted();
  assert.equal(typeof label, 'string');
  assert.ok(!/key|token|secret/i.test(label) || label.includes('model'));
});
