'use strict';

/**
 * SQLite database for server mode (AUTH_MODE=google): users, login sessions and each learner's progress.
 * Uses Node's built-in `node:sqlite` (Node ≥ 22.5) – no extra dependency. File: DB_PATH (default data/sunny.db).
 *
 * Progress is stored as the same JSON object the browser keeps in localStorage ("sunny.progress.v1"),
 * so the client code is identical in home mode (browser only) and server mode (synced to the DB).
 */

const fs = require('fs');
const path = require('path');

let db = null;

function open() {
  if (db) return db;
  const { DatabaseSync } = require('node:sqlite');
  const file = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'sunny.db');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      google_sub    TEXT NOT NULL UNIQUE,
      email         TEXT NOT NULL,
      name          TEXT,
      picture       TEXT,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id         TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS progress (
      user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data       TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  return db;
}

function upsertUser({ sub, email, name, picture }) {
  const d = open();
  d.prepare(`
    INSERT INTO users (google_sub, email, name, picture, last_login_at) VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(google_sub) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture, last_login_at = datetime('now')
  `).run(sub, email, name || null, picture || null);
  return d.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub);
}

function createSession(id, userId, maxAgeMs) {
  open().prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(id, userId, Date.now() + maxAgeMs);
}

function sessionUser(id) {
  const d = open();
  const row = d.prepare(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?
  `).get(id);
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    d.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    return null;
  }
  return row;
}

function deleteSession(id) {
  open().prepare('DELETE FROM sessions WHERE id = ?').run(id);
}

function purgeExpiredSessions() {
  return open().prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()).changes;
}

function getProgress(userId) {
  const row = open().prepare('SELECT data, updated_at FROM progress WHERE user_id = ?').get(userId);
  return row ? { data: JSON.parse(row.data), updatedAt: row.updated_at } : null;
}

function saveProgress(userId, data) {
  open().prepare(`
    INSERT INTO progress (user_id, data, updated_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = datetime('now')
  `).run(userId, JSON.stringify(data));
}

module.exports = { open, upsertUser, createSession, sessionUser, deleteSession, purgeExpiredSessions, getProgress, saveProgress };
