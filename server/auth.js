'use strict';

/**
 * Google sign-in for server mode. Enable with AUTH_MODE=google (VPS); leave unset for home mode (no login,
 * progress in the browser only).
 *
 * Flow (OAuth 2.0 authorization code + OpenID Connect, no extra libraries):
 *   GET /auth/google            → random `state` in a short-lived cookie → redirect to Google
 *   GET /auth/google/callback   → check state, exchange the code at Google's token endpoint (server-to-server over TLS),
 *                                 validate the ID token claims (iss, aud, exp, email_verified) → user row + session
 *   POST /auth/logout           → delete the session
 * The ID token comes straight from Google's token endpoint over HTTPS, so its signature check can be skipped
 * (OpenID Connect Core §3.1.3.7); the claims are still validated.
 *
 * Session cookie: random 256-bit id, HttpOnly, SameSite=Lax, Secure when PUBLIC_URL is https, 30 days.
 * Who may sign in: any verified Google account, or only ALLOWED_EMAILS / ALLOWED_DOMAINS when set.
 * Admins (ADMIN_EMAILS) can open the setup screen and change Sophia's brain.
 *
 * Env: AUTH_MODE, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PUBLIC_URL (e.g. https://sunny.example.com),
 *      ADMIN_EMAILS, ALLOWED_EMAILS, ALLOWED_DOMAINS (comma-separated), SESSION_DAYS (30).
 */

const crypto = require('crypto');
const db = require('./db');
const { log } = require('./logger');

const ENABLED = process.env.AUTH_MODE === 'google';
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/+$/, '');
const SECURE = PUBLIC_URL.startsWith('https://');
const SESSION_MS = Number(process.env.SESSION_DAYS || 30) * 24 * 3600 * 1000;
const list = (v) => String(v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const ADMINS = list(process.env.ADMIN_EMAILS);
const ALLOWED_EMAILS = list(process.env.ALLOWED_EMAILS);
const ALLOWED_DOMAINS = list(process.env.ALLOWED_DOMAINS);
const SESSION_COOKIE = 'sunny_session';
const STATE_COOKIE = 'sunny_oauth_state';

function assertConfigured() {
  if (!ENABLED) return;
  const missing = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'PUBLIC_URL'].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`AUTH_MODE=google needs: ${missing.join(', ')} (see deploy/env.example)`);
  db.open();
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookie(name, value, maxAgeSec) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${SECURE ? '; Secure' : ''}`;
}

function isAdmin(user) {
  return Boolean(user && ADMINS.includes(String(user.email).toLowerCase()));
}

function allowed(email) {
  const e = String(email).toLowerCase();
  if (!ALLOWED_EMAILS.length && !ALLOWED_DOMAINS.length) return true;
  return ALLOWED_EMAILS.includes(e) || ALLOWED_DOMAINS.includes(e.split('@')[1]);
}

/** The signed-in user for this request, or null. In home mode returns a local "user" with admin rights. */
function getUser(req) {
  if (!ENABLED) return { id: null, name: 'Local', email: '', isAdmin: true, local: true };
  if (req._user !== undefined) return req._user;
  const sid = parseCookies(req)[SESSION_COOKIE];
  const row = sid && /^[a-f0-9]{64}$/.test(sid) ? db.sessionUser(sid) : null;
  req._user = row ? { id: row.id, name: row.name, email: row.email, picture: row.picture, isAdmin: isAdmin(row) } : null;
  return req._user;
}

function redirect(res, location, cookies = []) {
  res.writeHead(302, { Location: location, 'Set-Cookie': cookies, 'Cache-Control': 'no-store' });
  res.end();
}

function startLogin(req, res) {
  const state = crypto.randomBytes(24).toString('hex');
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: `${PUBLIC_URL}/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  redirect(res, `https://accounts.google.com/o/oauth2/v2/auth?${params}`, [cookie(STATE_COOKIE, state, 600)]);
}

function decodeJwtPayload(jwt) {
  const part = String(jwt).split('.')[1];
  return JSON.parse(Buffer.from(part.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
}

async function finishLogin(req, res, url) {
  const fail = (reason, detail) => {
    log.warn('auth_failed', { reason, detail });
    redirect(res, `/login.html?error=${encodeURIComponent(reason)}`, [cookie(STATE_COOKIE, '', 0)]);
  };
  const state = url.searchParams.get('state');
  const code = url.searchParams.get('code');
  if (url.searchParams.get('error')) return fail('cancelled');
  if (!state || !code || state !== parseCookies(req)[STATE_COOKIE]) return fail('state');

  let tokens;
  try {
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        redirect_uri: `${PUBLIC_URL}/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
    });
    tokens = await r.json();
    if (!r.ok || !tokens.id_token) return fail('token', tokens.error_description || tokens.error || r.status);
  } catch (err) {
    return fail('token', err.message);
  }

  const claims = decodeJwtPayload(tokens.id_token);
  const issOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  if (!issOk || claims.aud !== CLIENT_ID || claims.exp * 1000 < Date.now()) return fail('claims');
  if (!claims.email || !claims.email_verified) return fail('email');
  if (!allowed(claims.email)) return fail('not_allowed', claims.email);

  const user = db.upsertUser({ sub: claims.sub, email: claims.email, name: claims.name, picture: claims.picture });
  const sid = crypto.randomBytes(32).toString('hex');
  db.createSession(sid, user.id, SESSION_MS);
  log.info('auth_login', { userId: user.id, admin: isAdmin(user) });
  redirect(res, '/', [cookie(SESSION_COOKIE, sid, Math.floor(SESSION_MS / 1000)), cookie(STATE_COOKIE, '', 0)]);
}

function logout(req, res) {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (sid) db.deleteSession(sid);
  res.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': cookie(SESSION_COOKIE, '', 0) });
  res.end(JSON.stringify({ ok: true }));
}

/** Paths reachable without signing in (login page and what it needs). */
function isPublicPath(pathname) {
  return (
    pathname === '/login.html' ||
    pathname.startsWith('/auth/') ||
    pathname === '/api/me' ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/vendor/fredoka/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/favicon.ico'
  );
}

module.exports = { ENABLED, assertConfigured, getUser, startLogin, finishLogin, logout, isPublicPath, isAdmin };
