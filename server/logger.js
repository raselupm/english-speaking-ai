'use strict';

/**
 * Structured JSONL logger. One line per event.
 *
 *   logs/server-YYYY-MM-DD.jsonl   – server events (startup, requests, bridge, errors)
 *   logs/chat-YYYY-MM-DD.jsonl     – every conversation turn (child text + AI reply)
 *   logs/client-YYYY-MM-DD.jsonl   – browser events (mic, age picked, speech errors, ...)
 *
 * Logs are local to the machine running the server. Never ship them off-device
 * without a parental/guardian decision (see CLAUDE.md → Privacy).
 */

const fs = require('fs');
const path = require('path');

const LOG_DIR = process.env.LOG_DIR || path.join(__dirname, '..', 'logs');
fs.mkdirSync(LOG_DIR, { recursive: true });

const LEVELS = ['debug', 'info', 'warn', 'error'];
const MIN_LEVEL = LEVELS.indexOf(process.env.LOG_LEVEL || 'info');

function dayStamp(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function write(stream, entry) {
  const file = path.join(LOG_DIR, `${stream}-${dayStamp()}.jsonl`);
  try {
    fs.appendFileSync(file, JSON.stringify(entry) + '\n', 'utf8');
  } catch (err) {
    // Last resort: never crash the app because logging failed.
    console.error('[logger] write failed:', err.message);
  }
}

function emit(stream, level, event, data = {}) {
  const entry = { ts: new Date().toISOString(), level, event, ...data };
  write(stream, entry);
  if (LEVELS.indexOf(level) >= MIN_LEVEL) {
    const tag = level.toUpperCase().padEnd(5);
    console.log(`${entry.ts} ${tag} ${event}`, Object.keys(data).length ? JSON.stringify(data) : '');
  }
  return entry;
}

const log = {
  debug: (event, data) => emit('server', 'debug', event, data),
  info: (event, data) => emit('server', 'info', event, data),
  warn: (event, data) => emit('server', 'warn', event, data),
  error: (event, data) => emit('server', 'error', event, data),
  chat: (data) => emit('chat', 'info', 'chat_turn', data),
  client: (data) => {
    const { level = 'info', event = 'client_event', ...rest } = data || {};
    return emit('client', LEVELS.includes(level) ? level : 'info', event, rest);
  },
};

module.exports = { log, LOG_DIR };
