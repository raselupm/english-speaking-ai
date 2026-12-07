'use strict';

/**
 * Bring-your-own key (Phase B). The browser sends { mode:'key', baseUrl, apiKey, model } with each chat request.
 * The server uses it for that request only: never saved, never logged, never sent back.
 *
 * SSRF guard: the server must not be pointed at its own network. In server mode (AUTH_MODE=google) only public
 * https hosts are allowed; loopback and private addresses are refused. Home mode (one person, their own PC) may use
 * a local server such as LM Studio.
 */
const net = require('net');

const MAX_URL = 300;
const MAX_KEY = 300;
const MAX_MODEL = 120;
const MODEL_RE = /^[A-Za-z0-9._:/@+-]{1,120}$/;

function isPrivateHost(host) {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (net.isIP(h) === 4) {
    const [a, b] = h.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIP(h) === 6) {
    return h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:');
  }
  return false;
}

/** Validate a key choice from the browser. Returns the normalised choice or throws { code }. */
function parseKey(b, { serverMode }) {
  const bad = (code) => Object.assign(new Error(code), { code });
  if (typeof b.baseUrl !== 'string' || b.baseUrl.length > MAX_URL) throw bad('brain_url_invalid');
  let url;
  try {
    url = new URL(b.baseUrl.trim());
  } catch (_) {
    throw bad('brain_url_invalid');
  }
  if (url.username || url.password) throw bad('brain_url_invalid');
  if (serverMode) {
    if (url.protocol !== 'https:' || isPrivateHost(url.hostname)) throw bad('brain_url_not_allowed');
  } else if (!['https:', 'http:'].includes(url.protocol)) {
    throw bad('brain_url_invalid');
  }
  if (typeof b.apiKey !== 'string' || b.apiKey.length < 8 || b.apiKey.length > MAX_KEY || /\s/.test(b.apiKey)) throw bad('brain_key_invalid');
  if (typeof b.model !== 'string' || !MODEL_RE.test(b.model.trim())) throw bad('brain_model_invalid');
  return {
    mode: 'key',
    baseUrl: url.toString().replace(/\/+$/, ''),
    apiKey: b.apiKey.trim(),
    model: b.model.trim(),
  };
}

/** The llm.js config for a parsed key choice (same shape the setup screen saves for the OpenAI-compatible option). */
function configFor(choice) {
  return { provider: 'openai', openai: { baseUrl: choice.baseUrl, apiKey: choice.apiKey, model: choice.model } };
}

/** A safe label for logs and the UI: host and model only, never the key or path. */
function publicLabel(choice) {
  try {
    return `${new URL(choice.baseUrl).host} · ${choice.model}`;
  } catch (_) {
    return 'own key';
  }
}

module.exports = { parseKey, configFor, publicLabel, isPrivateHost };
