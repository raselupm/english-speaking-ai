'use strict';

/**
 * Natural neural voice: HeadTTS (Kokoro-82M) running as a local child process.
 *
 * - We spawn node_modules/@met4citizen/headtts/modules/headtts-node.mjs with a generated config
 *   (REST only, 127.0.0.1:8882, CPU, q8 model) and restart it if it crashes.
 * - synthesize(text) splits the reply into sentence chunks (HeadTTS REST max is 500 chars) and returns
 *   [{ audio(base64 WAV), words, wtimes, wdurations, visemes, vtimes, vdurations }], which the browser
 *   plays through the 3D avatar (TalkingHead.speakAudio) for exact lip-sync and word-timed captions.
 * - Model files: Kokoro-82M-v1.0-ONNX-timestamped (q8, ~92 MB) auto-downloaded by transformers.js into
 *   node_modules/@huggingface/transformers/.cache on first run. Voices: tts/voices/*.bin.
 *
 * Env: TTS_ENABLED (default 1), TTS_PORT (8882), TTS_VOICE (af_heart), TTS_DTYPE (q8), TTS_DEVICE (cpu)
 */

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { log } = require('./logger');

const ROOT = path.join(__dirname, '..');
const PKG = path.join(ROOT, 'node_modules', '@met4citizen', 'headtts');
const TRANSFORMERS = path.join(ROOT, 'node_modules', '@huggingface', 'transformers', 'dist', 'transformers.node.mjs');
const VOICE_DIR = path.join(ROOT, 'tts', 'voices');

const ENABLED = process.env.TTS_ENABLED !== '0';
const PORT = Number(process.env.TTS_PORT || 8882);
const DEFAULT_VOICE = process.env.TTS_VOICE || 'af_heart';
const DTYPE = process.env.TTS_DTYPE || 'q8';
const DEVICE = process.env.TTS_DEVICE || 'cpu';
const MAX_CHUNK = 400;
const REQUEST_TIMEOUT_MS = 20000;

const state = { child: null, ready: false, error: null, restarts: 0, startedAt: null, voices: [] };

function availableVoices() {
  try {
    return fs.readdirSync(VOICE_DIR).filter((f) => f.endsWith('.bin')).map((f) => f.slice(0, -4));
  } catch {
    return [];
  }
}

function writeConfig() {
  state.voices = availableVoices();
  const config = {
    server: { port: PORT, certFile: null, keyFile: null, websocket: false, rest: true, connectionTimeout: 20000, corsOrigin: null },
    tts: {
      threads: 1,
      transformersModule: TRANSFORMERS, // absolute path: avoids a module-resolution bug with nested node_modules
      model: 'onnx-community/Kokoro-82M-v1.0-ONNX-timestamped',
      dtype: DTYPE,
      device: DEVICE,
      styleDim: 256,
      frameRate: 40,
      audioSampleRate: 24000,
      languages: ['en-us'],
      dictionaryPath: path.join(PKG, 'dictionaries'),
      voicePath: VOICE_DIR,
      voices: state.voices.includes(DEFAULT_VOICE) ? [DEFAULT_VOICE] : state.voices.slice(0, 1),
      deltaStart: -10,
      deltaEnd: 10,
      defaults: { voice: DEFAULT_VOICE, language: 'en-us', speed: 1, audioEncoding: 'wav' },
    },
    trace: 0,
  };
  const file = path.join(os.tmpdir(), `sunny-headtts-${PORT}.json`);
  fs.writeFileSync(file, JSON.stringify(config));
  return file;
}

function start() {
  if (!ENABLED) {
    state.error = 'disabled (TTS_ENABLED=0)';
    log.info('tts_disabled', {});
    return;
  }
  if (!fs.existsSync(path.join(PKG, 'modules', 'headtts-node.mjs'))) {
    state.error = 'HeadTTS not installed – run npm install';
    log.warn('tts_missing', { pkg: PKG });
    return;
  }
  const configFile = writeConfig();
  if (!state.voices.length) {
    state.error = `no voice files in ${VOICE_DIR}`;
    log.warn('tts_no_voices', { dir: VOICE_DIR });
    return;
  }

  state.startedAt = Date.now();
  state.ready = false;
  const child = spawn(process.execPath, ['modules/headtts-node.mjs', '--config', configFile], {
    cwd: PKG,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  state.child = child;
  log.info('tts_starting', { port: PORT, voice: DEFAULT_VOICE, dtype: DTYPE, device: DEVICE, voices: state.voices });

  const onOutput = (level) => (buf) => {
    const text = buf.toString().trim();
    if (!text) return;
    if (/error/i.test(text)) state.error = text.slice(0, 300);
    log[level]('tts_output', { text: text.slice(0, 500) });
  };
  child.stdout.on('data', onOutput('debug'));
  child.stderr.on('data', onOutput('warn'));
  child.on('exit', (code, signal) => {
    state.ready = false;
    state.child = null;
    log.warn('tts_exited', { code, signal, restarts: state.restarts });
    if (shuttingDown) return;
    const delay = Math.min(30000, 2000 * 2 ** state.restarts++);
    setTimeout(start, delay);
  });

  warmUp();
}

/** First synthesis loads the model (and downloads it on a fresh install), so do it before a child is waiting. */
async function warmUp() {
  const started = Date.now();
  for (let i = 0; i < 120 && state.child; i++) {
    try {
      await synthesizeChunk('Hi!', { voice: DEFAULT_VOICE, speed: 1 }, 120000);
      state.ready = true;
      state.error = null;
      state.restarts = 0;
      log.info('tts_ready', { ms: Date.now() - started });
      return;
    } catch (err) {
      if (err.code !== 'ECONNREFUSED') log.debug('tts_warmup_retry', { message: err.message });
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  log.error('tts_warmup_failed', { ms: Date.now() - started, error: state.error });
}

async function synthesizeChunk(input, { voice, speed }, timeoutMs = REQUEST_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/v1/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input, voice, language: 'en-us', speed, audioEncoding: 'wav' }),
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`HeadTTS HTTP ${res.status}: ${text.slice(0, 200)}`);
    const data = JSON.parse(text);
    if (data.error) throw new Error(`HeadTTS: ${data.error}`);
    return data;
  } catch (err) {
    if (err.cause && err.cause.code) err.code = err.cause.code;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Split into sentence-sized chunks under MAX_CHUNK characters. */
function chunkText(text) {
  const sentences = String(text).match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [String(text)];
  const chunks = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > MAX_CHUNK && cur) {
      chunks.push(cur.trim());
      cur = '';
    }
    if (s.length > MAX_CHUNK) {
      // A single huge "sentence": hard-split on spaces.
      for (const part of s.match(new RegExp(`.{1,${MAX_CHUNK}}(\\s|$)`, 'g')) || [s]) chunks.push(part.trim());
    } else {
      cur += s;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks.filter(Boolean);
}

async function synthesize(text, { voice = DEFAULT_VOICE, speed = 1, requestId } = {}) {
  if (!state.child) throw Object.assign(new Error(state.error || 'TTS not running'), { code: 'TTS_DOWN' });
  if (!state.voices.includes(voice)) voice = DEFAULT_VOICE;
  const s = Math.min(1.5, Math.max(0.6, Number(speed) || 1));
  const started = Date.now();
  const segments = [];
  for (const chunk of chunkText(text)) {
    const d = await synthesizeChunk(chunk, { voice, speed: s });
    segments.push({
      audio: d.audio,
      words: d.words,
      wtimes: d.wtimes,
      wdurations: d.wdurations,
      visemes: d.visemes,
      vtimes: d.vtimes,
      vdurations: d.vdurations,
    });
  }
  log.info('tts_synthesized', { requestId, voice, speed: s, chars: text.length, segments: segments.length, ms: Date.now() - started });
  return segments;
}

function status() {
  return { enabled: ENABLED, running: Boolean(state.child), ready: state.ready, voice: DEFAULT_VOICE, voices: state.voices, error: state.error };
}

let shuttingDown = false;
function stop() {
  shuttingDown = true;
  if (state.child) state.child.kill('SIGTERM');
}
process.on('exit', stop);
['SIGINT', 'SIGTERM'].forEach((sig) =>
  process.on(sig, () => {
    stop();
    process.exit(0);
  })
);

module.exports = { start, stop, synthesize, status, chunkText };
