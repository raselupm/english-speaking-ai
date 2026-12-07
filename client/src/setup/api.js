/**
 * Server calls for the setup screen. Same endpoints and JSON as the old public/js/setup.js.
 * Errors: api()/getJson() throw with err.status and err.data (e.g. 403 { error: 'setup_locked' } or 'admin_only').
 */
import { api, getJson } from '../lib/api.js';

/** Who am I? Used to decide if the setup screen can be changed here (server mode: admins only; SETUP_LOCKED: never). */
export const getMe = () => getJson('/api/me');

/** Computer check + current settings + Ollama models. `simulate` fakes the computer (nothing is saved). */
export function getStatus(simulate) {
  return getJson(`/api/setup/status${simulate ? `?simulate=${encodeURIComponent(simulate)}` : ''}`);
}

/** One real reply from the chosen brain. Resolves { ok, reply, ms } or { ok: false, error }. */
export const testBrain = (cfg) => api('/api/setup/test', cfg);

/** Save the choice (only ever called after a passing test). */
export const saveBrain = (cfg) => api('/api/setup/save', cfg);

/** Start an Ollama model download in the background. */
export const startPull = (model) => api('/api/setup/pull', { model });

/** Progress of the running download: { pull: { model, running, pct, done, error } | null }. */
export const getPull = () => getJson('/api/setup/pull');
