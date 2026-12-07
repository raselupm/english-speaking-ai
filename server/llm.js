'use strict';

/**
 * The tutor's brain – pluggable, chosen in the first-run setup screen (saved by server/settings.js).
 *
 *   ollama  (default)  a LOCAL open model served by Ollama – free, private, no account. Model downloaded on first setup.
 *   openai             any OpenAI/OpenRouter-compatible API: OpenRouter, OpenAI, Groq, Together, LM Studio, vLLM…
 *   claude             Claude Code CLI (`claude -p`, server/bridge.js)
 *   codex              OpenAI Codex CLI (`codex exec`, read-only sandbox, nothing saved)
 *   gemini             Google Gemini CLI (`gemini -p`) – not tested here (not installed on the dev PC)
 *   custom             any command: the prompt is written to its stdin, the reply is read from stdout
 *
 * Every provider returns { reply, lessonDone, repeatTarget, sayTarget, challengeStart, ms } via bridge.parseReply.
 * `ask(args, cfg)` / `testProvider(cfg)` accept an explicit config so the setup screen can try a choice before saving.
 *
 * Env: OLLAMA_URL (http://127.0.0.1:11434), OLLAMA_BIN, LLM_TIMEOUT_MS (30000), LLM_NUM_CTX (8192), LLM_TEMPERATURE (0.6),
 *      LLM_AUTO_PULL (1), plus the overrides in settings.js (LLM_BACKEND, LLM_MODEL, OPENAI_BASE_URL/API_KEY/MODEL).
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { log } = require('./logger');
const bridge = require('./bridge');
const settings = require('./settings');

const OLLAMA_URL = (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
const OLLAMA_BIN = process.env.OLLAMA_BIN || 'ollama';
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 30000);
const CLI_TIMEOUT_MS = Number(process.env.CLI_TIMEOUT_MS || 60000); // agent CLIs are slower to start
const NUM_CTX = Number(process.env.LLM_NUM_CTX || 8192);
const TEMPERATURE = Number(process.env.LLM_TEMPERATURE || 0.6);
const AUTO_PULL = process.env.LLM_AUTO_PULL !== '0';
const MAX_REPLY_TOKENS = 220;
const THINKING_MODELS = /^(qwen3|qwen3\.5|gemma4|deepseek-r1|cogito|magistral|gpt-oss)/i;

const state = { serveChild: null, pull: null, lastError: null };

const current = () => settings.effective();

// ───────────────────────── Ollama ─────────────────────────

async function ollamaFetch(p, { method = 'GET', body, timeoutMs = 5000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(`${OLLAMA_URL}${p}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function ollamaRunning() {
  try {
    const res = await ollamaFetch('/api/version', { timeoutMs: 1500 });
    return res.ok ? (await res.json()).version || 'unknown' : null;
  } catch {
    return null;
  }
}

async function installedModels() {
  try {
    const res = await ollamaFetch('/api/tags', { timeoutMs: 3000 });
    if (!res.ok) return [];
    return ((await res.json()).models || []).map((m) => m.name);
  } catch {
    return [];
  }
}

async function modelInstalled(model) {
  const want = model.includes(':') ? model : `${model}:latest`;
  return (await installedModels()).includes(want);
}

/** Start `ollama serve` as a child process if Ollama is installed but not running. */
async function ensureOllamaServing() {
  if (await ollamaRunning()) return true;
  if (state.serveChild) return false;
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(OLLAMA_BIN, ['serve'], { stdio: ['ignore', 'ignore', 'pipe'], env: process.env });
    } catch (err) {
      state.lastError = 'Ollama is not installed.';
      return resolve(false);
    }
    child.on('error', (err) => {
      state.lastError = err.code === 'ENOENT' ? 'Ollama is not installed.' : err.message;
      state.serveChild = null;
      resolve(false);
    });
    child.stderr.on('data', (d) => log.debug('ollama_serve', { text: d.toString().trim().slice(0, 300) }));
    child.on('exit', (code) => {
      log.warn('ollama_serve_exited', { code });
      state.serveChild = null;
    });
    state.serveChild = child;
    log.info('ollama_serve_started', { bin: OLLAMA_BIN });
    let tries = 0;
    const poll = setInterval(async () => {
      tries++;
      if (await ollamaRunning()) {
        clearInterval(poll);
        resolve(true);
      } else if (tries > 40 || !state.serveChild) {
        clearInterval(poll);
        resolve(false);
      }
    }, 250);
  });
}

/**
 * Download a model through Ollama (first setup). Runs in the background; progress via pullStatus().
 * Retries on network blips – Ollama resumes partial downloads.
 */
function startPull(model) {
  if (state.pull && state.pull.running) return state.pull;
  const pull = { model, running: true, pct: 0, done: false, error: null, startedAt: Date.now() };
  state.pull = pull;
  (async () => {
    log.info('llm_pull_started', { model });
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        const res = await fetch(`${OLLAMA_URL}/api/pull`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, stream: true }),
        });
        if (!res.ok || !res.body) throw new Error(`pull HTTP ${res.status}`);
        const decoder = new TextDecoder();
        let buf = '';
        let lastLogged = -10;
        for await (const chunk of res.body) {
          buf += decoder.decode(chunk, { stream: true });
          let nl;
          while ((nl = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const msg = JSON.parse(line);
            if (msg.error) throw new Error(msg.error);
            if (msg.total && msg.completed) {
              pull.pct = Math.round((msg.completed / msg.total) * 100);
              if (pull.pct - lastLogged >= 10) {
                lastLogged = pull.pct;
                log.info('llm_pull_progress', { model, pct: pull.pct });
              }
            }
          }
        }
        if (!(await modelInstalled(model))) throw new Error('download finished but the model is not listed');
        pull.pct = 100;
        pull.done = true;
        log.info('llm_pull_done', { model, ms: Date.now() - pull.startedAt });
        break;
      } catch (err) {
        pull.error = err.message;
        log.warn('llm_pull_attempt_failed', { model, attempt, message: err.message });
        if (attempt < 5) await new Promise((r) => setTimeout(r, 5000));
      }
    }
    if (pull.done) pull.error = null;
    pull.running = false;
  })();
  return pull;
}

function pullStatus() {
  const p = state.pull;
  return p ? { model: p.model, running: p.running, pct: p.pct, done: p.done, error: p.running ? null : p.error } : null;
}

async function warmUp(model) {
  const t0 = Date.now();
  try {
    await ollamaFetch('/api/chat', {
      method: 'POST',
      timeoutMs: 180000,
      body: { model, messages: [{ role: 'user', content: 'Say hi.' }], stream: false, keep_alive: '30m', options: { num_predict: 5, num_ctx: NUM_CTX } },
    });
    log.info('llm_ready', { backend: 'ollama', model, warmupMs: Date.now() - t0 });
  } catch (err) {
    log.warn('llm_warmup_failed', { model, message: err.message });
  }
}

function toMessages(systemPrompt, history, text) {
  const messages = [{ role: 'system', content: systemPrompt }];
  for (const turn of history.slice(-12)) {
    messages.push({ role: turn.role === 'assistant' ? 'assistant' : 'user', content: String(turn.text || '').slice(0, 1500) });
  }
  messages.push({ role: 'user', content: text });
  return messages;
}

async function askOllama({ systemPrompt, history, text, requestId }, cfg) {
  const model = cfg.ollama.model;
  const body = {
    model,
    messages: toMessages(systemPrompt, history, text),
    stream: false,
    keep_alive: '30m',
    options: { temperature: TEMPERATURE, num_ctx: NUM_CTX, num_predict: MAX_REPLY_TOKENS },
  };
  if (THINKING_MODELS.test(model)) body.think = false;
  const started = Date.now();
  let res;
  try {
    res = await ollamaFetch('/api/chat', { method: 'POST', body, timeoutMs: TIMEOUT_MS });
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new Error(`local model timed out after ${TIMEOUT_MS}ms`), { code: 'TIMEOUT' });
    throw Object.assign(new Error(`Ollama not reachable: ${err.message}`), { code: 'ECONNREFUSED' });
  }
  if (!res.ok) throw Object.assign(new Error(`Ollama HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`), { code: 'HTTP' });
  const data = await res.json();
  const raw = (data.message && data.message.content) || '';
  if (!raw.trim()) throw Object.assign(new Error('local model returned an empty reply'), { code: 'EMPTY' });
  const parsed = bridge.parseReply(raw);
  const ms = Date.now() - started;
  log.info('bridge_response', { requestId, backend: 'ollama', model, ms, promptTokens: data.prompt_eval_count, replyTokens: data.eval_count, repeatTarget: parsed.repeatTarget, sayTarget: parsed.sayTarget, challengeStart: parsed.challengeStart });
  return { ...parsed, ms };
}

// ───────────────────────── OpenAI / OpenRouter-compatible API ─────────────────────────

async function askOpenAI({ systemPrompt, history, text, requestId }, cfg) {
  const { baseUrl, apiKey, model } = cfg.openai;
  if (!baseUrl || !model) throw Object.assign(new Error('API base URL and model are required'), { code: 'CONFIG' });
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (/openrouter\.ai/.test(baseUrl)) headers['X-Title'] = 'Sophia English Speaking Tutor'; // app name only, no user data
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const started = Date.now();
  let res;
  try {
    res = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages: toMessages(systemPrompt, history, text), max_tokens: MAX_REPLY_TOKENS, temperature: TEMPERATURE }),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new Error(`API timed out after ${TIMEOUT_MS}ms`), { code: 'TIMEOUT' });
    throw Object.assign(new Error(`API not reachable: ${err.message}`), { code: 'ECONNREFUSED' });
  } finally {
    clearTimeout(timer);
  }
  const bodyText = await res.text();
  if (!res.ok) {
    let msg = bodyText.slice(0, 300);
    try {
      msg = JSON.parse(bodyText).error.message || msg;
    } catch (_) {
      /* not JSON */
    }
    throw Object.assign(new Error(`API error ${res.status}: ${msg}`), { code: res.status === 401 ? 'AUTH' : 'HTTP' });
  }
  const data = JSON.parse(bodyText);
  const raw = data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content || '' : '';
  if (!raw.trim()) throw Object.assign(new Error('API returned an empty reply'), { code: 'EMPTY' });
  const parsed = bridge.parseReply(raw);
  const ms = Date.now() - started;
  log.info('bridge_response', { requestId, backend: 'openai', baseUrl, model, ms, usage: data.usage, repeatTarget: parsed.repeatTarget, sayTarget: parsed.sayTarget, challengeStart: parsed.challengeStart });
  return { ...parsed, ms };
}

// ───────────────────────── Agent CLIs (Codex, Gemini, custom) ─────────────────────────

/** One prompt for CLIs that take a single text input. */
function cliPrompt(systemPrompt, history, text) {
  return [
    systemPrompt,
    '',
    'IMPORTANT: Only write Sophia\'s next spoken reply as plain text. Do not run commands, read or edit files, or use tools.',
    '',
    bridge.formatTranscript(history, text),
  ].join('\n');
}

function runCli(bin, args, input, { timeoutMs = CLI_TIMEOUT_MS, cwd = os.tmpdir() } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(bin, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
    } catch (err) {
      return reject(err);
    }
    let out = '';
    let errOut = '';
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill('SIGKILL');
      reject(Object.assign(new Error(`${bin} timed out after ${timeoutMs}ms`), { code: 'TIMEOUT' }));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (errOut += d));
    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(err.code === 'ENOENT' ? Object.assign(new Error(`${bin} is not installed`), { code: 'ENOENT' }) : err);
    });
    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (code !== 0) {
        // CLIs print banners first; the useful reason is in the last error line.
        const lines = `${errOut}\n${out}`.split('\n').map((l) => l.trim()).filter(Boolean);
        const errLine = [...lines].reverse().find((l) => /error|unauthori[sz]ed|not logged|login|denied|invalid/i.test(l)) || lines[lines.length - 1] || '';
        const auth = /401|unauthori[sz]ed|not logged in|login|authenticat/i.test(errLine);
        const msg = auth ? `${bin} is not signed in. Open a terminal and run "${bin} login", then test again.` : `${bin} failed: ${errLine.slice(0, 240)}`;
        return reject(Object.assign(new Error(msg), { code: auth ? 'AUTH' : 'EXIT' }));
      }
      resolve(out.trim());
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

async function askCodex({ systemPrompt, history, text, requestId }) {
  const outFile = path.join(os.tmpdir(), `sunny-codex-${process.pid}-${Date.now()}.txt`);
  const started = Date.now();
  try {
    // read-only sandbox, no session files, final message written to a file (stdout has progress noise).
    await runCli('codex', ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '--color', 'never', '-o', outFile, '-'], cliPrompt(systemPrompt, history, text));
    const raw = fs.readFileSync(outFile, 'utf8');
    const parsed = bridge.parseReply(raw);
    log.info('bridge_response', { requestId, backend: 'codex', ms: Date.now() - started, repeatTarget: parsed.repeatTarget, sayTarget: parsed.sayTarget });
    return { ...parsed, ms: Date.now() - started };
  } finally {
    fs.rm(outFile, { force: true }, () => {});
  }
}

async function askGemini({ systemPrompt, history, text, requestId }) {
  const started = Date.now();
  // Untested here (Gemini CLI not installed on the dev PC): non-interactive prompt via -p, input on stdin.
  const raw = await runCli('gemini', ['-p', 'Follow the instructions given on stdin.'], cliPrompt(systemPrompt, history, text));
  const parsed = bridge.parseReply(raw);
  log.info('bridge_response', { requestId, backend: 'gemini', ms: Date.now() - started });
  return { ...parsed, ms: Date.now() - started };
}

function splitCommand(command) {
  const parts = String(command).match(/"[^"]*"|'[^']*'|\S+/g) || [];
  return parts.map((p) => p.replace(/^["']|["']$/g, ''));
}

async function askCustom({ systemPrompt, history, text, requestId }, cfg) {
  const [bin, ...args] = splitCommand(cfg.custom.command);
  if (!bin) throw Object.assign(new Error('No command set'), { code: 'CONFIG' });
  const started = Date.now();
  const raw = await runCli(bin, args, cliPrompt(systemPrompt, history, text));
  const parsed = bridge.parseReply(raw);
  log.info('bridge_response', { requestId, backend: 'custom', bin, ms: Date.now() - started });
  return { ...parsed, ms: Date.now() - started };
}

// ───────────────────────── Public API ─────────────────────────

/** Ask the tutor brain for Sophia's next reply (cfg defaults to the saved settings). */
function ask(args, cfg = current()) {
  switch (cfg.provider) {
    case 'openai':
      return askOpenAI(args, cfg);
    case 'claude':
      return bridge.askClaude(args);
    case 'codex':
      return askCodex(args);
    case 'gemini':
      return askGemini(args);
    case 'custom':
      return askCustom(args, cfg);
    default:
      return askOllama(args, cfg);
  }
}

/** Setup screen "Test": one short reply with a config that may not be saved yet. */
async function testProvider(cfg) {
  if (cfg.provider === 'ollama') {
    if (!(await ensureOllamaServing())) throw Object.assign(new Error('Ollama is not installed or not running'), { code: 'OLLAMA' });
    if (!(await modelInstalled(cfg.ollama.model))) throw Object.assign(new Error(`${cfg.ollama.model} is not downloaded yet`), { code: 'MODEL' });
  }
  const started = Date.now();
  const r = await ask({
    systemPrompt: 'You are "Sophia", a friendly English tutor for children. Reply in one short, cheerful sentence.',
    history: [],
    text: 'Hello! Please say hello to me.',
    requestId: 'setup-test',
  }, cfg);
  return { reply: r.reply, ms: Date.now() - started };
}

/** Called at server start and after settings change: get the local brain ready if Ollama is selected. */
async function start() {
  const cfg = current();
  log.info('llm_backend', { backend: cfg.provider, model: cfg.provider === 'ollama' ? cfg.ollama.model : cfg.provider === 'openai' ? cfg.openai.model : undefined, configured: cfg.configured });
  if (cfg.provider !== 'ollama') return;
  if (!(await ensureOllamaServing())) {
    log.warn('llm_unavailable', { backend: 'ollama', hint: state.lastError });
    return;
  }
  const model = cfg.ollama.model;
  if (!(await modelInstalled(model))) {
    // Only auto-download once the user has chosen this model in setup (never surprise-download before that).
    if (!cfg.configured || !AUTO_PULL) {
      state.lastError = `Model ${model} is not downloaded yet`;
      return;
    }
    const pull = startPull(model);
    while (pull.running) await new Promise((r) => setTimeout(r, 1000));
    if (!pull.done) return;
  }
  await warmUp(model);
}

/** Status for /api/health and the landing page. */
async function status() {
  const cfg = current();
  if (cfg.provider === 'claude') return { backend: 'claude', ...(await bridge.checkBridge()) };
  if (cfg.provider === 'openai') {
    return { backend: 'openai', ok: Boolean(cfg.openai.baseUrl && cfg.openai.model), model: cfg.openai.model, baseUrl: cfg.openai.baseUrl, version: cfg.openai.model };
  }
  if (cfg.provider !== 'ollama') return { backend: cfg.provider, ok: true, model: cfg.provider, version: cfg.provider };
  const version = await ollamaRunning();
  const model = cfg.ollama.model;
  const installed = version ? await modelInstalled(model) : false;
  const pull = pullStatus();
  const downloading = pull && pull.running && pull.model === model ? { pct: pull.pct } : null;
  return {
    backend: 'ollama',
    model,
    ok: Boolean(version && installed && !downloading),
    ollama: version,
    modelInstalled: installed,
    downloading,
    error: version ? (installed ? null : state.lastError || 'model not downloaded yet') : state.lastError || 'Ollama is not running',
    version: version ? `${model} (local)` : null,
  };
}

function stop() {
  if (state.serveChild) state.serveChild.kill('SIGTERM');
}
process.on('exit', stop);

module.exports = { toMessages, ask, start, status, stop, testProvider, startPull, pullStatus, ensureOllamaServing, installedModels, ollamaRunning };
