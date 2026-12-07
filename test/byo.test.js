'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const byo = require('../server/byo');

const good = { baseUrl: 'https://openrouter.ai/api/v1/', apiKey: 'sk-test-1234567890', model: 'openai/gpt-4o-mini' };

test('byo: accepts a public https service and normalises the URL', () => {
  const c = byo.parseKey(good, { serverMode: true });
  assert.equal(c.baseUrl, 'https://openrouter.ai/api/v1');
  assert.equal(c.mode, 'key');
});

test('byo: server mode refuses plain http, loopback and private hosts', () => {
  for (const baseUrl of ['http://openrouter.ai/api/v1', 'https://127.0.0.1:1234/v1', 'https://localhost/v1', 'https://10.0.0.5/v1', 'https://192.168.1.10/v1', 'https://169.254.169.254/latest', 'https://[::1]/v1']) {
    assert.throws(() => byo.parseKey({ ...good, baseUrl }, { serverMode: true }), { code: 'brain_url_not_allowed' }, baseUrl);
  }
});

test('byo: home mode allows a local server such as LM Studio', () => {
  const c = byo.parseKey({ ...good, baseUrl: 'http://127.0.0.1:1234/v1' }, { serverMode: false });
  assert.equal(c.baseUrl, 'http://127.0.0.1:1234/v1');
});

test('byo: rejects credentials in the URL, bad keys and bad model names', () => {
  assert.throws(() => byo.parseKey({ ...good, baseUrl: 'https://user:pw@openrouter.ai/v1' }, { serverMode: true }), { code: 'brain_url_invalid' });
  assert.throws(() => byo.parseKey({ ...good, apiKey: 'short' }, { serverMode: true }), { code: 'brain_key_invalid' });
  assert.throws(() => byo.parseKey({ ...good, apiKey: 'has a space inside' }, { serverMode: true }), { code: 'brain_key_invalid' });
  assert.throws(() => byo.parseKey({ ...good, model: 'bad model; rm -rf' }, { serverMode: true }), { code: 'brain_model_invalid' });
});

test('byo: the public label never contains the key or the path', () => {
  const c = byo.parseKey(good, { serverMode: true });
  const label = byo.publicLabel(c);
  assert.ok(!label.includes('sk-test'));
  assert.ok(!label.includes('/api/v1'));
});
