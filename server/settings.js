'use strict';

/**
 * App settings chosen in the first-run setup screen, saved on THIS computer in config/settings.json (git-ignored –
 * it can contain an API key). Environment variables still win when set (LLM_BACKEND, LLM_MODEL, OPENAI_*).
 *
 * {
 *   provider: 'ollama' | 'openai' | 'claude' | 'codex' | 'gemini' | 'custom',
 *   ollama:  { model },
 *   openai:  { baseUrl, apiKey, model },   // any OpenAI/OpenRouter-compatible /chat/completions API
 *   custom:  { command },                   // any CLI: prompt on stdin, reply on stdout
 *   configuredAt
 * }
 */

const fs = require('fs');
const path = require('path');
const { log } = require('./logger');

const FILE = process.env.SETTINGS_FILE || path.join(__dirname, '..', 'config', 'settings.json');
const PROVIDERS = ['ollama', 'openai', 'claude', 'codex', 'gemini', 'custom'];

const DEFAULTS = {
  provider: 'ollama',
  ollama: { model: 'gemma3:4b' },
  openai: { baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', model: '' },
  custom: { command: '' },
  configuredAt: null,
};

let cache = null;

function load() {
  if (cache) return cache;
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') log.warn('settings_read_failed', { message: err.message });
  }
  cache = {
    ...DEFAULTS,
    ...saved,
    ollama: { ...DEFAULTS.ollama, ...(saved.ollama || {}) },
    openai: { ...DEFAULTS.openai, ...(saved.openai || {}) },
    custom: { ...DEFAULTS.custom, ...(saved.custom || {}) },
  };
  return cache;
}

/** Effective settings = saved settings + environment overrides. */
function effective() {
  const s = load();
  const env = process.env;
  return {
    ...s,
    provider: (env.LLM_BACKEND || s.provider || 'ollama').toLowerCase(),
    ollama: { model: env.LLM_MODEL || s.ollama.model },
    openai: {
      baseUrl: env.OPENAI_BASE_URL || s.openai.baseUrl,
      apiKey: env.OPENAI_API_KEY || s.openai.apiKey,
      model: env.OPENAI_MODEL || s.openai.model,
    },
    configured: Boolean(s.configuredAt) || Boolean(env.LLM_BACKEND),
  };
}

/** Validate + save the setup screen's choice. Unknown fields are ignored. */
function save(input) {
  const cur = load();
  const provider = String(input.provider || '').toLowerCase();
  if (!PROVIDERS.includes(provider)) throw Object.assign(new Error(`provider must be one of ${PROVIDERS.join(', ')}`), { status: 400 });
  const next = {
    ...cur,
    provider,
    configuredAt: new Date().toISOString(),
  };
  if (input.ollama && input.ollama.model) next.ollama = { model: String(input.ollama.model).slice(0, 80) };
  if (input.openai) {
    const o = input.openai;
    next.openai = {
      baseUrl: String(o.baseUrl || cur.openai.baseUrl).replace(/\/+$/, '').slice(0, 300),
      // An empty key field means "keep the saved key" (the screen never receives the real key back).
      apiKey: o.apiKey ? String(o.apiKey).trim().slice(0, 500) : cur.openai.apiKey,
      model: String(o.model || '').trim().slice(0, 120),
    };
  }
  if (input.custom) next.custom = { command: String(input.custom.command || '').slice(0, 500) };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(next, null, 2), { mode: 0o600 }); // owner-only: may hold an API key
  cache = next;
  log.info('settings_saved', { provider, model: provider === 'ollama' ? next.ollama.model : provider === 'openai' ? next.openai.model : undefined });
  return next;
}

/** Settings safe to send to the browser: the API key is never returned, only a hint. */
function publicView() {
  const s = effective();
  const key = s.openai.apiKey;
  return {
    provider: s.provider,
    configured: s.configured,
    configuredAt: s.configuredAt,
    ollama: s.ollama,
    openai: { baseUrl: s.openai.baseUrl, model: s.openai.model, hasKey: Boolean(key), keyHint: key ? `${key.slice(0, 5)}…${key.slice(-4)}` : '' },
    custom: s.custom,
  };
}

module.exports = { load, effective, save, publicView, PROVIDERS, FILE };
