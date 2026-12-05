'use strict';

const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.LOG_DIR = path.join(os.tmpdir(), 'sunny-test-logs');
process.env.SETTINGS_FILE = path.join(os.tmpdir(), `sunny-settings-test-${process.pid}.json`);

const test = require('node:test');
const assert = require('node:assert');
const { recommend } = require('../server/system');
const settings = require('../server/settings');

const spec = (o) => ({ ramGB: 16, vramGB: null, appleSilicon: false, freeDiskGB: 200, ...o });

test('recommendation: tiny PC → 1B (or cloud); typical laptop → 4B; Apple Silicon 16 GB+ → 12B', () => {
  assert.strictEqual(recommend(spec({ ramGB: 4 })).model, 'gemma3:1b');
  assert.strictEqual(recommend(spec({ ramGB: 4 })).level, 'low');
  assert.strictEqual(recommend(spec({ ramGB: 12 })).model, 'gemma3:4b');
  assert.strictEqual(recommend(spec({ ramGB: 32 })).model, 'gemma3:4b', 'CPU-only: big models would be too slow');
  assert.strictEqual(recommend(spec({ ramGB: 16, appleSilicon: true })).model, 'gemma3:12b');
  assert.strictEqual(recommend(spec({ ramGB: 36, appleSilicon: true })).level, 'high');
});

test('recommendation: NVIDIA uses graphics memory; no room → cloud API', () => {
  const rtx = recommend(spec({ ramGB: 64, vramGB: 24 }));
  assert.strictEqual(rtx.model, 'gemma3:12b');
  assert.strictEqual(rtx.tiers.find((t) => t.id === 'gemma3:27b').fit, 'fits');
  const small = recommend(spec({ ramGB: 32, vramGB: 6 }));
  assert.strictEqual(small.tiers.find((t) => t.id === 'gemma3:12b').fit, 'too-big');
  const none = recommend(spec({ ramGB: 2, freeDiskGB: 1 }));
  assert.strictEqual(none.model, null);
  assert.strictEqual(none.provider, 'openai');
});

test('settings: saved locally, API key never returned to the browser, empty key keeps the saved one', () => {
  settings.save({ provider: 'openai', openai: { baseUrl: 'https://openrouter.ai/api/v1/', apiKey: 'sk-or-secret-1234', model: 'x/y' } });
  const pub = settings.publicView();
  assert.strictEqual(pub.provider, 'openai');
  assert.strictEqual(pub.openai.baseUrl, 'https://openrouter.ai/api/v1', 'trailing slash removed');
  assert.strictEqual(pub.openai.hasKey, true);
  assert.ok(!JSON.stringify(pub).includes('secret'), 'key not exposed');
  settings.save({ provider: 'openai', openai: { baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', model: 'x/z' } });
  assert.strictEqual(settings.effective().openai.apiKey, 'sk-or-secret-1234');
  assert.throws(() => settings.save({ provider: 'nope' }), /provider must be one of/);
  fs.rmSync(process.env.SETTINGS_FILE, { force: true });
});
