/**
 * Pure helpers for the setup choice (no React, no network).
 * The form state is: { provider: 'ollama' | 'openai' | 'cli', model, cli, apiUrl, apiKey, apiModel, customCmd }.
 */
export const DEFAULT_API_URL = 'https://openrouter.ai/api/v1';

/** Presets for the cloud API card. */
export const API_PRESETS = [
  { id: 'https://openrouter.ai/api/v1', label: 'OpenRouter' },
  { id: 'https://api.openai.com/v1', label: 'OpenAI' },
  { id: 'https://api.groq.com/openai/v1', label: 'Groq' },
  { id: 'http://127.0.0.1:1234/v1', label: 'LM Studio (local)' },
];

/** Assistant CLIs the server knows how to call (ids match server/system.js HARNESSES). */
export const CLI_IDS = ['claude', 'codex', 'gemini', 'custom'];

/** Build the config the server understands. */
export function buildChoice(s) {
  if (s.provider === 'ollama') return { provider: 'ollama', ollama: { model: s.model } };
  if (s.provider === 'openai') {
    return {
      provider: 'openai',
      openai: { baseUrl: s.apiUrl.trim(), apiKey: s.apiKey.trim(), model: s.apiModel.trim() },
    };
  }
  const cmd = s.customCmd.trim();
  if (s.cli === 'custom' || (!s.cli && cmd)) return { provider: 'custom', custom: { command: cmd } };
  return { provider: s.cli || null };
}

/** Returns an error message for the user, or null when the choice can be used. */
export function validateChoice(c, data) {
  if (c.provider === 'ollama' && !c.ollama.model) return 'Choose a model.';
  if (c.provider === 'openai' && (!c.openai.baseUrl || !c.openai.model)) return 'Enter the base URL and the model name.';
  if (
    c.provider === 'openai' &&
    !c.openai.apiKey &&
    !data.settings.openai.hasKey &&
    !/127\.0\.0\.1|localhost/.test(c.openai.baseUrl)
  ) {
    return 'Enter your API key.';
  }
  if (!c.provider) return 'Choose an assistant.';
  if (c.provider === 'custom' && !c.custom.command) return 'Enter the custom command.';
  return null;
}

/** The starting form state from /api/setup/status: saved choice if any, else the recommendation. */
export function initialForm(data) {
  const { recommendation: rec, settings } = data;
  const saved = settings.configured ? settings : null;
  let provider = saved ? saved.provider : rec.provider;
  let cli = null;
  if (CLI_IDS.includes(provider)) {
    cli = provider;
    provider = 'cli';
  }
  return {
    provider,
    cli,
    model: (saved && saved.ollama.model) || rec.model || 'gemma3:1b',
    apiUrl: settings.openai.baseUrl || DEFAULT_API_URL,
    apiKey: '',
    apiModel: settings.openai.model || '',
    customCmd: settings.custom.command || '',
  };
}

export const tierFor = (data, id) => data.recommendation.tiers.find((t) => t.id === id);

export const LEVEL_LABEL = { low: 'Light computer', mid: 'Everyday computer', high: 'Powerful computer' };
