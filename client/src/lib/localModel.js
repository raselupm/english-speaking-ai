/**
 * The user's own Ollama, on their computer (Phase C). Called from the browser, because the server cannot reach
 * a computer's localhost. Ollama must allow this site: OLLAMA_ORIGINS=<site address>, then restart Ollama.
 */
export const OLLAMA_URL = 'http://127.0.0.1:11434';
// Same family rule as the server: these models need "think": false to answer directly.
const THINKING_MODELS = /^(qwen3|qwen3\.5|gemma4|deepseek-r1|cogito|magistral|gpt-oss)/i;
const TEMPERATURE = 0.6;
const NUM_CTX = 8192;
const MAX_REPLY_TOKENS = 220;

export class LocalModelError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** The message a grown-up can act on: start Ollama and allow this site. */
export const UNREACHABLE =
  'Sophia cannot reach the model on this computer. Check that Ollama is running and that this site is allowed (OLLAMA_ORIGINS).';

async function call(path, init) {
  let res;
  try {
    res = await fetch(OLLAMA_URL + path, init);
  } catch (_) {
    throw new LocalModelError('unreachable', UNREACHABLE);
  }
  if (!res.ok) throw new LocalModelError('http', `Ollama answered with an error (${res.status}).`);
  return res;
}

/** Is Ollama running here and which models are installed? Never throws. */
export async function probe() {
  try {
    const [version, tags] = await Promise.all([call('/api/version'), call('/api/tags')]);
    const v = await version.json();
    const t = await tags.json();
    return { running: true, version: v.version, models: (t.models || []).map((m) => m.name) };
  } catch (err) {
    return { running: false, models: [], error: err.message || UNREACHABLE };
  }
}

/** One reply from the local model for the messages the server built. Returns the raw text. */
export async function chat(model, messages) {
  const body = {
    model,
    messages,
    stream: false,
    keep_alive: '30m',
    options: { temperature: TEMPERATURE, num_ctx: NUM_CTX, num_predict: MAX_REPLY_TOKENS },
  };
  if (THINKING_MODELS.test(model)) body.think = false;
  const res = await call('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  const raw = (data.message && data.message.content) || '';
  if (!raw.trim()) throw new LocalModelError('empty', 'The model on this computer gave an empty reply.');
  return raw;
}

/** Download a model with progress. onProgress({ status, percent }) where percent is 0–100 or null. */
export async function pull(model, onProgress) {
  const res = await call('/api/pull', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, stream: true }) });
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.error) throw new LocalModelError('pull', msg.error);
      const percent = msg.total && msg.completed != null ? Math.min(100, Math.round((msg.completed / msg.total) * 100)) : null;
      onProgress({ status: msg.status || '', percent });
    }
  }
}
