/**
 * The AI brain this browser uses, saved on this device only (localStorage).
 *   hosted – the server's model (default).
 *   key    – the user's own OpenAI-compatible key. The key is stored here only and sent with each chat call.
 *            The server uses it for that request and never saves it. Anyone with this browser profile can read it,
 *            so the screen says so and offers "Forget key".
 *   local  – Phase C (not yet).
 */
const KEY = 'sophia.brain.v1';
const KNOWN = ['hosted', 'key', 'local'];

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && KNOWN.includes(saved.mode)) return saved;
  } catch (_) {
    /* missing or corrupted → default */
  }
  return { mode: 'hosted' };
}

/** Current choice. For "key" it includes the key (used by the screen to edit, never shown in full). */
export function getBrainChoice() {
  return load();
}

/** Save a choice. For "key" pass { baseUrl, apiKey, model }. */
export function setBrainChoice(choice) {
  if (!KNOWN.includes(choice.mode)) return;
  const record = choice.mode === 'key'
    ? { mode: 'key', baseUrl: String(choice.baseUrl || ''), model: String(choice.model || ''), apiKey: String(choice.apiKey || '') }
    : choice.mode === 'local'
      ? { mode: 'local', model: String(choice.model || '') }
      : { mode: 'hosted' };
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch (_) {
    /* storage blocked: the default still works */
  }
}

export function forgetKey() {
  setBrainChoice({ mode: 'hosted' });
}

/** Last four characters of the saved key, for display only. */
export function keyHint(choice = load()) {
  return choice.mode === 'key' && choice.apiKey ? choice.apiKey.slice(-4) : '';
}

/** What a chat request sends as `brain`. Hosted sends only the mode; key sends the saved details. */
export function brainPayload() {
  const c = load();
  if (c.mode === 'key') return { mode: 'key', baseUrl: c.baseUrl, apiKey: c.apiKey, model: c.model };
  if (c.mode === 'local') return { mode: 'local', model: c.model };
  return { mode: 'hosted' };
}
