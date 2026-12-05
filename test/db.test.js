'use strict';

const os = require('os');
const path = require('path');
const fs = require('fs');
process.env.LOG_DIR = path.join(os.tmpdir(), 'sunny-test-logs');
process.env.DB_PATH = path.join(os.tmpdir(), `sunny-db-test-${process.pid}.db`);

const test = require('node:test');
const assert = require('node:assert');
const db = require('../server/db');

test('users, sessions and progress round-trip; expired sessions are rejected', () => {
  const u = db.upsertUser({ sub: 'google-123', email: 'parent@example.com', name: 'Parent' });
  assert.ok(u.id);
  assert.strictEqual(db.upsertUser({ sub: 'google-123', email: 'new@example.com', name: 'Parent' }).id, u.id, 'same Google account → same user');

  db.createSession('s'.repeat(64), u.id, 60_000);
  assert.strictEqual(db.sessionUser('s'.repeat(64)).email, 'new@example.com');
  db.createSession('e'.repeat(64), u.id, -1);
  assert.strictEqual(db.sessionUser('e'.repeat(64)), null, 'expired');
  db.deleteSession('s'.repeat(64));
  assert.strictEqual(db.sessionUser('s'.repeat(64)), null, 'logged out');

  assert.strictEqual(db.getProgress(u.id), null);
  db.saveProgress(u.id, { version: 1, bands: { early: { days: { 1: { completed: true } } } } });
  assert.strictEqual(db.getProgress(u.id).data.bands.early.days['1'].completed, true);
  for (const f of [process.env.DB_PATH, `${process.env.DB_PATH}-wal`, `${process.env.DB_PATH}-shm`]) fs.rmSync(f, { force: true });
});
