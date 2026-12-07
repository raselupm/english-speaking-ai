'use strict';

/**
 * Per-request AI brain choice (Phase A of "three ways to choose the brain").
 *   hosted – the model this server runs for everyone (default). Nothing to install.
 *   key    – the user's own OpenAI-compatible key (Phase B). The key lives only in the user's browser.
 *   local  – the user's own Ollama on their computer (Phase C), relayed through the browser.
 * Only "hosted" is accepted for now. Other modes answer 400 brain_mode_not_available until their phase ships.
 */
const settings = require('./settings');
const byo = require('./byo');

const MODES = ['hosted', 'key', 'local'];
const AVAILABLE = new Set(['hosted', 'key', 'local']);
const MODEL_RE = /^[A-Za-z0-9._:/-]{1,80}$/;

/**
 * Validate the optional `brain` field of a request. Returns the normalised choice; throws { code } on bad input.
 * `serverMode` (AUTH_MODE=google) turns on the SSRF guard for user-supplied URLs (see byo.js).
 */
function parse(body, { serverMode = false } = {}) {
  const b = body && body.brain;
  if (b === undefined || b === null) return { mode: 'hosted' };
  if (typeof b !== 'object' || !MODES.includes(b.mode)) throw Object.assign(new Error('bad brain'), { code: 'brain_invalid' });
  if (!AVAILABLE.has(b.mode)) throw Object.assign(new Error('brain mode not available yet'), { code: 'brain_mode_not_available' });
  if (b.mode === 'key') return byo.parseKey(b, { serverMode });
  if (b.mode === 'local') {
    if (typeof b.model !== 'string' || !MODEL_RE.test(b.model.trim())) throw Object.assign(new Error('bad model'), { code: 'brain_model_invalid' });
    return { mode: 'local', model: b.model.trim() };
  }
  return { mode: b.mode };
}

/** Human label of the hosted model, shown to every user. Never includes keys or URLs. */
function describeHosted() {
  const s = settings.effective();
  if (s.provider === 'ollama') return `Ollama · ${s.ollama.model}`;
  if (s.provider === 'openai') return `${s.openai.model || 'API model'}`;
  return s.provider;
}

module.exports = { MODES, parse, describeHosted, configFor: byo.configFor, publicLabel: byo.publicLabel };
