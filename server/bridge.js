'use strict';

/**
 * OPTIONAL Claude backend (LLM_BACKEND=claude): talks to the Claude Code CLI on this PC (`claude -p`).
 * The default brain is a local open model via Ollama – see server/llm.js.
 * No API key, no separate AI subscription inside the app — it uses whatever Claude
 * login the PC already has. If the CLI is missing or fails, callers fall back to
 * the offline tutor (server/offline.js) so the child is never left in silence.
 *
 * Env:
 *   CLAUDE_BIN         path to the CLI (default: "claude")
 *   CLAUDE_MODEL       optional model alias/id passed as --model (default: the CLI's own default;
 *                      note: "haiku" measured SLOWER via the CLI on 2026-12-05 — see docs/DECISIONS.md)
 *   CLAUDE_TIMEOUT_MS  timeout per attempt (default 14000)
 *   CLAUDE_ATTEMPTS    attempts before falling back to the offline tutor (default 2)
 *   CLAUDE_EFFORT      --effort level (default "low"; empty string to omit)
 *   CLAUDE_CWD         working dir for the CLI (default: OS temp dir)
 */

const { spawn } = require('child_process');
const { log } = require('./logger');

const os = require('os');

const CLAUDE_BIN = process.env.CLAUDE_BIN || 'claude';
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || '';
const TIMEOUT_MS = Number(process.env.CLAUDE_TIMEOUT_MS || 14000); // per attempt
const ATTEMPTS = Math.max(1, Number(process.env.CLAUDE_ATTEMPTS || 2));
const EFFORT = process.env.CLAUDE_EFFORT || 'low';
// Neutral working dir so the CLI doesn't pick up this repo's CLAUDE.md as tutor context.
const BRIDGE_CWD = process.env.CLAUDE_CWD || os.tmpdir();

/**
 * Lean, locked-down flags: the tutor only needs to write text.
 * No tools (a child can't talk it into running commands), no MCP servers, skills, hooks or
 * user/project settings (they slowed startup), and no saved sessions.
 * Do NOT use --bare: it skips keychain reads and breaks the PC's Claude login.
 */
const LEAN_FLAGS = [
  '--tools', '',
  '--strict-mcp-config',
  '--disable-slash-commands',
  '--setting-sources', '',
  '--no-session-persistence',
];

function run(args, { input = '', timeoutMs = TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    let child;
    try {
      child = spawn(CLAUDE_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'], env: process.env, cwd: BRIDGE_CWD });
    } catch (err) {
      reject(err);
      return;
    }

    let stdout = '';
    let stderr = '';
    let finished = false;

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill('SIGKILL');
      reject(Object.assign(new Error(`claude CLI timed out after ${timeoutMs}ms`), { code: 'TIMEOUT' }));
    }, timeoutMs);

    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      reject(err); // ENOENT when the CLI is not installed
    });
    child.on('close', (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const ms = Date.now() - started;
      if (code !== 0) {
        reject(Object.assign(new Error(`claude CLI exited ${code}: ${stderr.trim().slice(0, 500)}`), { code: 'EXIT', ms }));
        return;
      }
      resolve({ stdout: stdout.trim(), stderr: stderr.trim(), ms });
    });

    child.stdin.on('error', () => {}); // ignore EPIPE if the process dies early
    child.stdin.end(input);
  });
}

const DONE_RE = /\[\[\s*LESSON[_ ]?COMPLETE\s*\]\]/i;
const DONE_RE_G = /\[\[\s*LESSON[_ ]?COMPLETE\s*\]\]/gi;
// [[REPEAT: corrected sentence]] – the sentence the child must say back (see server/repeat.js)
const REPEAT_RE = /\[\[\s*REPEAT\s*:\s*([^\]]+?)\s*\]\]/i;
const REPEAT_RE_G = /\[\[\s*REPEAT\s*:\s*[^\]]*\]\]/gi;
// [[SAY: words]] – words Sophia asked the child to say; shown on screen until the child answers (no check)
const SAY_RE = /\[\[\s*SAY\s*:\s*([^\]]+?)\s*\]\]/i;
const SAY_RE_G = /\[\[\s*SAY\s*:\s*[^\]]*\]\]/gi;
// [[CHALLENGE]] – Sophia has introduced the next speaking challenge; the app starts it (timer / question or role-play counter)
const CHALLENGE_RE = /\[\[\s*CHALLENGE\s*\]\]/i;
const CHALLENGE_RE_G = /\[\[\s*CHALLENGE\s*\]\]/gi;

/** Turn chat history into a single prompt for `claude -p`. */
function formatTranscript(history, latestText) {
  const lines = ['Conversation so far (Child = learner, Sophia = you):'];
  for (const turn of history.slice(-12)) {
    const who = turn.role === 'assistant' ? 'Sophia' : 'Child';
    lines.push(`${who}: ${String(turn.text || '').slice(0, 600)}`);
  }
  lines.push(`Child: ${latestText}`);
  lines.push('', 'Write only Sophia\'s next spoken reply.');
  return lines.join('\n');
}

async function askClaude({ systemPrompt, history, text, requestId }) {
  const args = ['-p', '--output-format', 'text', ...LEAN_FLAGS, '--system-prompt', systemPrompt];
  if (EFFORT) args.push('--effort', EFFORT);
  if (CLAUDE_MODEL) args.push('--model', CLAUDE_MODEL);

  const prompt = formatTranscript(history, text);
  const started = Date.now();
  let lastErr;

  // Service latency is spiky (measured 7 s / 86 s / 7 s for the same prompt), so a quick
  // timeout + one retry beats one long wait.
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    log.debug('bridge_request', { requestId, attempt, model: CLAUDE_MODEL || 'default', effort: EFFORT, promptChars: prompt.length });
    try {
      const { stdout, ms } = await run(args, { input: prompt });
      if (!stdout) throw Object.assign(new Error('claude CLI returned empty output'), { code: 'EMPTY' });
      const parsed = parseReply(stdout);
      log.info('bridge_response', { requestId, backend: 'claude', attempt, ms, totalMs: Date.now() - started, replyChars: stdout.length, lessonDone: parsed.lessonDone, repeatTarget: parsed.repeatTarget, sayTarget: parsed.sayTarget, challengeStart: parsed.challengeStart });
      return { ...parsed, ms: Date.now() - started, attempts: attempt };
    } catch (err) {
      lastErr = err;
      log.warn('bridge_attempt_failed', { requestId, attempt, code: err.code, message: err.message });
      if (err.code === 'ENOENT') break; // CLI not installed: retrying won't help
    }
  }
  throw lastErr;
}

/**
 * Turn a raw model reply into { reply, lessonDone, repeatTarget, sayTarget, challengeStart }.
 * Shared by every LLM backend (Claude CLI, local Ollama). Markers are detected BEFORE cleaning,
 * because cleanForSpeech strips "_" and other symbols.
 */
function parseReply(raw) {
  const text = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '') // reasoning models: drop hidden thoughts
    .replace(/\[\s*gap\s*\]|_{2,}/gi, 'something') // before marker parsing: "[gap]" would break [[SAY: …]]
    .trim();
  const repeatMatch = text.match(REPEAT_RE);
  const sayMatch = text.match(SAY_RE);
  const spoken = text.replace(DONE_RE_G, '').replace(REPEAT_RE_G, '').replace(SAY_RE_G, '').replace(CHALLENGE_RE_G, '');
  return {
    reply: cleanForSpeech(spoken),
    lessonDone: DONE_RE.test(text),
    repeatTarget: repeatMatch ? repeatMatch[1].trim() : null,
    sayTarget: sayMatch ? sayMatch[1].trim() : null,
    challengeStart: CHALLENGE_RE.test(text),
  };
}

/** Strip markdown/emoji the model may still emit, so TTS reads it cleanly. */
function cleanForSpeech(text) {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/\[\s*gap\s*\]|_{2,}/gi, 'something') // unfilled pattern gaps: never read "gap" or blanks aloud
    .replace(/[*_#`>]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

let cachedStatus = null;
async function checkBridge({ force = false } = {}) {
  if (cachedStatus && !force && Date.now() - cachedStatus.checkedAt < 60_000) return cachedStatus;
  try {
    const { stdout } = await run(['--version'], { timeoutMs: 8000 });
    cachedStatus = { ok: true, version: stdout, bin: CLAUDE_BIN, checkedAt: Date.now() };
  } catch (err) {
    cachedStatus = { ok: false, error: err.message, bin: CLAUDE_BIN, checkedAt: Date.now() };
  }
  log.info('bridge_status', cachedStatus);
  return cachedStatus;
}

module.exports = { askClaude, checkBridge, formatTranscript, cleanForSpeech, parseReply };
