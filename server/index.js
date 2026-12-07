'use strict';

/**
 * Zero-framework HTTP server.
 *
  *   GET  /                   static files from client/dist (built React app: npm run build)
 *   GET  /api/health         server + Claude bridge + TTS status
 *   GET  /api/profiles       age profiles
 *   GET  /api/curriculum?age=N   30-day plan for that age band
 *   POST /api/start          { sessionId, age, day, complete }                          → lesson greeting
 *   POST /api/chat           { sessionId, age, day, wordsUsed[], turns, complete, repeatTarget, repeatAttempts, history[], text }
 *                            → { reply, source, newWords, wordsUsed, lessonComplete, justCompleted,
 *                                repeatTarget, repeatAttempts, repeatResult }   (repeat gate: server/repeat.js)
 *   POST /api/tts            { text, speed?, voice? } → { segments:[{ audio, words, wtimes, ... }] }
 *   POST /api/log            { events: [...] } → logs/client-*.jsonl
 *
 * Progress lives in the browser (localStorage). The server is stateless about learners.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { log, LOG_DIR } = require('./logger');
const { PROFILES, profileForAge, buildSystemPrompt } = require('./profiles');
const bridge = require('./bridge'); // parseReply: the same reply rules for every brain
const brainMod = require('./brain'); // per-request brain choice (hosted / key / local)
const llm = require('./llm'); // tutor brain: chosen in the setup screen (server/llm.js)
const settings = require('./settings');
const auth = require('./auth'); // Google sign-in in server mode (AUTH_MODE=google)
const db = require('./db');
const system = require('./system');
const { offlineReply, greeting, completionLine, nextDayInvite, finishedNudge } = require('./offline');
const curriculum = require('./curriculum');
const { matchRepeat, sanitizeTarget, sanitizeSay, detectSayPhrase } = require('./repeat');
const tts = require('./tts');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = path.join(__dirname, '..');
const MAX_BODY = 64 * 1024;
const MAX_TEXT = 500;
// SETUP_LOCKED=1: the AI brain is fixed by env (LLM_BACKEND/LLM_MODEL…) – the setup screen and /api/setup/* are off for everyone.
const SETUP_LOCKED = /^(1|true|yes)$/i.test(process.env.SETUP_LOCKED || '');

// URL prefix → directory. Longest prefix first.
const STATIC_ROOTS = [
  // Fredoka (Google Font, OFL) self-hosted via Fontsource: no requests to Google from children's browsers.
  { prefix: '/vendor/fredoka/', dir: path.join(ROOT, 'node_modules', '@fontsource-variable', 'fredoka'), cache: true },
  // The React app (built by `npm run build` into client/dist). Hashed files under /assets are cached for a week.
  { prefix: '/assets/', dir: path.join(ROOT, 'client', 'dist', 'assets'), cache: true },
  { prefix: '/', dir: path.join(ROOT, 'client', 'dist'), cache: false },
];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req, maxBody = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBody) {
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, reqId) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const root = STATIC_ROOTS.find((r) => urlPath.startsWith(r.prefix));
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(root.prefix.length);
  const filePath = path.normalize(path.join(root.dir, rel));
  if (!filePath.startsWith(root.dir + path.sep)) {
    log.warn('static_forbidden', { reqId, urlPath });
    res.writeHead(403).end('Forbidden');
    return;
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      log.warn('static_not_found', { reqId, urlPath });
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': root.cache ? 'public, max-age=604800' : 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function validateBase(body) {
  const profile = profileForAge(body.age);
  if (!profile) return { error: 'age must be an integer between 4 and 16' };
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.slice(0, 64) : 'unknown';
  const lesson = body.day == null ? null : curriculum.getLesson(profile.id, body.day);
  if (body.day != null && !lesson) return { error: 'day must be an integer between 1 and 30' };
  return { profile, sessionId, age: Number(body.age), lesson };
}

function sanitizeWords(list, lesson) {
  if (!lesson || !Array.isArray(list)) return [];
  return lesson.words.filter((w) => list.includes(w));
}

async function handleCurriculum(req, res, url) {
  const profile = profileForAge(url.searchParams.get('age'));
  if (!profile) return sendJson(res, 400, { error: 'age must be an integer between 4 and 16' });
  const info = curriculum.getTrackInfo(profile.id);
  sendJson(res, 200, {
    profile: { id: profile.id, label: profile.label },
    track: { title: info.title, level: info.level, objectives: info.objectives, source: info.source },
    weeks: info.weeks,
    completion: curriculum.COMPLETION[profile.id],
    days: curriculum.getTrack(profile.id).map((d) => ({ ...d, wordsNeeded: curriculum.wordsNeeded(profile.id, d) })),
  });
}

async function handleStart(req, res, reqId) {
  const body = await readJson(req);
  const v = validateBase(body);
  if (v.error) return sendJson(res, 400, { error: v.error });
  const reply = greeting(v.profile, v.age, v.lesson, { complete: Boolean(body.complete) });
  log.info('session_start', { reqId, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: v.lesson && v.lesson.day });
  log.chat({ reqId, userId: req._user ? req._user.id : undefined, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: v.lesson && v.lesson.day, role: 'assistant', text: reply, source: 'greeting' });
  sendJson(res, 200, { reply, source: 'greeting', profile: { id: v.profile.id, label: v.profile.label } });
}

const MAX_CHALLENGE_TEXT = 4000; // a 5-minute talk transcript

/** Remove sentences that ask a question (used for the last reply of a finished day). */
function stripQuestions(text) { // exported for tests via module.exports below
  // Keep closing quotes/brackets with their sentence ("…we say “I ate pancakes.” Do you…?" must keep the ”).
  const parts = String(text).match(/[^.!?]+[.!?]*["'”’)\]]*\s*/g) || [text];
  const kept = parts.filter((p) => !p.trim().endsWith('?'));
  return (kept.length ? kept.join('') : '').trim();
}

/** Public shape of a challenge for the browser. */
function challengeInfo(c, index, total) {
  if (!c) return null;
  return { index, total, kind: c.kind, prompt: c.prompt, seconds: c.seconds, count: c.count, turns: c.turns, role: c.role };
}

/** Brain screen "Test": one short reply from the user's own key. Nothing is saved here. The key is never echoed. */
async function handleBrainTest(req, res, reqId) {
  const body = await readJson(req);
  let choice;
  try {
    choice = brainMod.parse({ brain: body.brain }, { serverMode: auth.ENABLED });
  } catch (err) {
    return sendJson(res, 400, { error: err.code || 'brain_invalid' });
  }
  if (choice.mode !== 'key') return sendJson(res, 400, { error: 'brain_invalid' });
  const label = brainMod.publicLabel(choice);
  try {
    const r = await llm.testProvider(brainMod.configFor(choice));
    log.info('brain_test_ok', { reqId, label, ms: r.ms });
    sendJson(res, 200, { ok: true, reply: r.reply, ms: r.ms });
  } catch (err) {
    const message = String(err.message || '').split(choice.apiKey).join('•••').slice(0, 300);
    log.warn('brain_test_failed', { reqId, label, code: err.code, message });
    sendJson(res, 200, { ok: false, error: message || 'The service did not answer.' });
  }
}

async function handleChat(req, res, reqId) {
  const started = Date.now();
  const body = await readJson(req);
  const v = validateBase(body);
  if (v.error) return sendJson(res, 400, { error: v.error });
  let brainChoice;
  try {
    brainChoice = brainMod.parse(body, { serverMode: auth.ENABLED });
  } catch (err) {
    return sendJson(res, 400, { error: err.code || 'brain_invalid' });
  }

  const isTalkResult = Boolean(body.challengeTalk);
  const text = String(body.text || '').trim().slice(0, isTalkResult ? MAX_CHALLENGE_TEXT : MAX_TEXT);
  if (!text && !isTalkResult) return sendJson(res, 400, { error: 'text is required' });

  const history = Array.isArray(body.history)
    ? body.history.filter((t) => t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string').slice(-20)
    : [];

  // Lesson progress (sent by the browser, which owns it).
  const lesson = v.lesson;
  const turns = Math.max(0, Number(body.turns) || 0) + 1; // including this turn
  const alreadyComplete = Boolean(body.complete);
  const prevUsed = sanitizeWords(body.wordsUsed, lesson);
  const newWords = lesson ? curriculum.detectWords(text, lesson.words).filter((w) => !prevUsed.includes(w)) : [];
  const wordsUsed = [...prevUsed, ...newWords];

  // ── Speaking challenges (talk / questions / roleplay). State is owned by the browser, checked here. ──
  const challenges = lesson ? lesson.challenges || [] : [];
  let challengesDone = Math.min(challenges.length, Math.max(0, Number(body.challengesDone) || 0));
  const current = challenges[challengesDone] || null;
  const activeIn = Boolean(current && body.challenge && body.challenge.active && Number(body.challenge.index) === challengesDone);
  let challengeActive = activeIn;
  let challengeProgress = activeIn ? Math.max(0, Number(body.challenge.progress) || 0) : 0;
  let challengeCtx = null;
  let challengeResult = null; // for the UI
  let forceChallengeStart = false;

  if (activeIn && current) {
    if (current.kind === 'talk') {
      const seconds = Math.max(0, Math.round(Number(body.challengeTalk && body.challengeTalk.seconds) || 0));
      const words = text ? text.split(/\s+/).length : 0;
      const passed = isTalkResult && curriculum.talkPassed(current, seconds);
      challengeResult = { kind: 'talk', passed, seconds, target: current.seconds, words };
      challengeCtx = { status: passed ? 'talk_done' : 'talk_short', challenge: current, seconds, words, transcript: text };
      if (passed) {
        challengesDone++;
        challengeActive = false;
      } else {
        forceChallengeStart = true; // try again after Sophia's encouragement
      }
    } else if (current.kind === 'questions') {
      if (curriculum.isQuestion(text)) challengeProgress++;
      const done = challengeProgress >= current.count;
      challengeResult = { kind: 'questions', passed: done, progress: challengeProgress, target: current.count };
      challengeCtx = { status: done ? 'questions_done' : 'questions_progress', challenge: current, progress: challengeProgress };
      if (done) {
        challengesDone++;
        challengeActive = false;
      }
    } else {
      challengeProgress++;
      const done = challengeProgress >= (current.turns || 3);
      challengeResult = { kind: 'roleplay', passed: done, progress: challengeProgress, target: current.turns || 3 };
      challengeCtx = { status: done ? 'roleplay_done' : 'roleplay_progress', challenge: current, progress: challengeProgress };
      if (done) {
        challengesDone++;
        challengeActive = false;
      }
    }
    log.info('challenge_turn', { reqId, sessionId: v.sessionId, day: lesson.day, index: challengesDone, ...challengeResult });
  }

  // "Repeat after me" gate (skipped for a timed talk – a monologue isn't a repeat attempt).
  const pendingIn = sanitizeTarget(body.repeatTarget);
  const attemptsIn = Math.max(0, Number(body.repeatAttempts) || 0);
  let repeatCtx = null;
  let repeatResult = null;
  let repeatTarget = null; // pending after this turn
  if (pendingIn && !isTalkResult) {
    repeatResult = matchRepeat(text, pendingIn, v.profile.id);
    if (repeatResult.match) {
      repeatCtx = { status: 'done', sentence: pendingIn };
      log.info('repeat_done', { reqId, sessionId: v.sessionId, sentence: pendingIn, said: text, score: repeatResult.score, attempts: attemptsIn + 1 });
    } else {
      repeatTarget = pendingIn; // still pending – the lesson does not move on
      repeatCtx = { status: 'pending', sentence: pendingIn, attempt: attemptsIn + 1, said: text };
      log.info('repeat_retry', { reqId, sessionId: v.sessionId, sentence: pendingIn, said: text, score: repeatResult.score, threshold: repeatResult.threshold, attempt: attemptsIn + 1 });
    }
  } else if (pendingIn) {
    repeatTarget = pendingIn;
  }

  log.chat({ reqId, userId: req._user ? req._user.id : undefined, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: lesson && lesson.day, role: 'user', text, confidence: body.confidence, newWords, turns, repeat: repeatResult, challenge: challengeResult });

  const nextLesson = lesson ? curriculum.getLesson(v.profile.id, lesson.day + 1) : null;
  const base = () => ({
    newWords, wordsUsed, turns, repeatResult, challengeResult, challengesDone,
    challenge: challengeActive ? { index: challengesDone, active: true, progress: challengeProgress, ...challengeInfo(current, challengesDone, challenges.length) } : null,
    nextChallenge: challengeInfo(challenges[challengesDone], challengesDone, challenges.length),
  });
  const respond = (extra) => {
    const totalMs = Date.now() - started;
    log.chat({ reqId, userId: req._user ? req._user.id : undefined, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: lesson && lesson.day, role: 'assistant', text: extra.reply, totalMs, ...extra, reply: undefined });
    sendJson(res, 200, { ms: totalMs, ...base(), repeatTarget: null, repeatAttempts: 0, sayTarget: null, challengeStart: null, ...extra });
  };

  // Day already finished in this session: no more teaching or questions – just point to the next day.
  if (lesson && body.dayFinished) {
    return respond({ reply: finishedNudge(v.profile, nextLesson, turns), source: 'rule', lessonComplete: true, justCompleted: false, dayFinished: true });
  }

  // Timed talk but nothing was heard (shy child, mic off, wandered away): a fixed, gentle reply and a fresh timer –
  // never let the model say something like "you spoke for zero seconds".
  if (isTalkResult && !text) {
    const reply = v.profile.id === 'little' || v.profile.id === 'early'
      ? "I didn't hear you that time. That's okay! Take a deep breath, and start talking when you are ready."
      : "I didn't hear anything that time – that's okay. Take a breath, think of your first sentence, and start whenever you're ready.";
    return respond({ reply, source: 'rule', lessonComplete: false, justCompleted: false, challengeStart: challengeInfo(current, challengesDone, challenges.length), challenge: { index: challengesDone, active: true, progress: 0, ...challengeInfo(current, challengesDone, challenges.length) } });
  }

  // If this turn completes the day without anything to give feedback on, answer instantly (no Claude, no question).
  const preEval = lesson && !alreadyComplete && !repeatTarget
    ? curriculum.evaluateProgress(v.profile.id, lesson, { wordsUsed, turns, modelSaysDone: false, challengesDone })
    : null;
  if (preEval && preEval.complete && !challengeCtx) {
    log.info('lesson_completed', { reqId, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: lesson.day, turns, wordsUsed, challengesDone });
    const reply = `${completionLine(v.profile, lesson)} ${nextDayInvite(v.profile, nextLesson)}`;
    return respond({ reply, source: 'rule', lessonComplete: true, justCompleted: true, dayFinished: true });
  }
  const finalTurn = Boolean(preEval && preEval.complete); // completes now, after Claude's feedback on the challenge

  // Is it time to start the next challenge? (not while a correction or another challenge is pending)
  let dueCtx = null;
  if (lesson && !alreadyComplete && !finalTurn && !challengeActive && !repeatTarget && challengesDone < challenges.length && !challengeCtx) {
    const ev = preEval || curriculum.evaluateProgress(v.profile.id, lesson, { wordsUsed, turns, challengesDone });
    const due = challengesDone > 0 || ev.readyForChallenge || (lesson.type === 'assessment' && turns >= 2);
    if (due) dueCtx = { status: 'due', challenge: challenges[challengesDone], n: challengesDone + 1, total: challenges.length };
  }
  if (forceChallengeStart) challengeCtx.status = 'talk_short';
  const promptChallenge = challengeCtx ? { ...challengeCtx, final: finalTurn } : dueCtx;

  let reply;
  let source = 'claude';
  const MAX_LOCAL_REPLY = 6000;
  let bridgeMs = null;
  let modelSaysDone = false;
  let modelStartsChallenge = false;
  let sayTarget = null; // words Sophia asked the child to say – stays on screen until they answer
  const systemPrompt = buildSystemPrompt(
    v.profile, v.age,
    lesson ? { lesson, wordsUsed, turns, complete: alreadyComplete, challengesDone } : null,
    repeatCtx, promptChallenge
  );
  const askText = isTalkResult ? `(speaking challenge, ${challengeResult.seconds} seconds) ${text || '(said nothing)'}` : text;
  try {
    let result;
    if (brainChoice.mode === 'local') {
      // Phase C: the model runs on the user's computer. First call: hand the prompt to the browser. Second call (the
      // browser repeats the same request with localReply): apply the same reply rules as any other brain.
      if (typeof body.localReply !== 'string') {
        return sendJson(res, 200, { relay: true, messages: llm.toMessages(systemPrompt, history, askText) });
      }
      const raw = body.localReply.slice(0, MAX_LOCAL_REPLY);
      if (!raw.trim()) return sendJson(res, 502, { error: 'local_empty' });
      result = { ...bridge.parseReply(raw), ms: 0 };
      source = 'local';
    } else {
      result = await llm.ask({ systemPrompt, history, text: askText, requestId: reqId },
        brainChoice.mode === 'key' ? brainMod.configFor(brainChoice) : undefined); // undefined → the server's own brain
    }
    reply = result.reply;
    modelSaysDone = result.lessonDone;
    modelStartsChallenge = result.challengeStart;
    bridgeMs = result.ms;
    sayTarget = sanitizeSay(result.sayTarget) || detectSayPhrase(reply);
    // A new correction only counts when nothing is pending (while pending, the old sentence stays the target).
    if (!repeatTarget && result.repeatTarget && !finalTurn && !dueCtx && !challengeActive) {
      const proposed = sanitizeTarget(result.repeatTarget);
      // Only a real correction gates the lesson: if the child already said this sentence, it wasn't a mistake
      // (small local models sometimes ask to "repeat" a correct sentence).
      // A real correction is a fixed version of what the child JUST said: it shares some of their words (overlap ≥ 30 %)
      // but isn't what they already said.
      const overlap = proposed && !isTalkResult ? matchRepeat(text, proposed, 'teen') : null;
      if (overlap && overlap.match) {
        log.info('repeat_ignored_not_a_correction', { reqId, sessionId: v.sessionId, sentence: proposed, said: text });
      } else if (overlap && overlap.score < 0.3) {
        log.info('repeat_ignored_unrelated', { reqId, sessionId: v.sessionId, sentence: proposed, said: text, score: overlap.score });
      } else if (proposed) {
        repeatTarget = proposed;
        log.info('repeat_requested', { reqId, sessionId: v.sessionId, sentence: repeatTarget, after: text.slice(0, 200) });
      }
    }
    // Pending correction not repeated yet, but the model moved on: keep the gate honest by asking for it ourselves.
    if (repeatCtx && repeatCtx.status === 'pending' && !matchRepeat(reply, pendingIn, 'teen').match) {
      const lead = (reply.match(/^[^.!?]*[.!?]/) || [''])[0].trim();
      reply = `${lead && !lead.endsWith('?') ? `${lead} ` : ''}Let's say it together: ${pendingIn}`;
      log.info('repeat_enforced', { reqId, sessionId: v.sessionId, sentence: pendingIn });
    }
  } catch (err) {
    source = 'offline';
    if (dueCtx) reply = `Great work! Now it's challenge time. ${dueCtx.challenge.prompt}`;
    else if (repeatTarget) reply = `Good try! Listen and say it with me: ${repeatTarget}`;
    else reply = offlineReply(v.profile.id, history.length, lesson, wordsUsed);
    modelStartsChallenge = Boolean(dueCtx);
    log.error('bridge_failed', { reqId, sessionId: v.sessionId, code: err.code, message: err.message });
  }

  // Start the challenge: when due (Sophia introduced it – or we add a short intro if she forgot), or a talk retry.
  let challengeStart = null;
  if ((dueCtx || forceChallengeStart) && !repeatTarget) {
    // Model forgot [[CHALLENGE]] (common with small local models): drop its trailing question so the child isn't asked
    // two things at once, then add a one-line intro.
    if (dueCtx && !modelStartsChallenge) reply = `${stripQuestions(reply)} Now it's time for your speaking challenge: ${dueCtx.challenge.prompt}`.trim();
    challengeActive = true;
    challengeProgress = 0;
    challengeStart = challengeInfo(challenges[challengesDone], challengesDone, challenges.length);
    log.info('challenge_started', { reqId, sessionId: v.sessionId, day: lesson.day, ...challengeStart, retry: forceChallengeStart });
  }

  let lessonComplete = alreadyComplete;
  let justCompleted = false;
  let evaluation = null;
  // No completion while a correction is waiting to be repeated or a challenge is running.
  if (lesson && !alreadyComplete && !repeatTarget && !challengeActive) {
    evaluation = curriculum.evaluateProgress(v.profile.id, lesson, { wordsUsed, turns, modelSaysDone, challengesDone });
    if (evaluation.complete) {
      // Keep Claude's feedback on the challenge (without questions), then celebrate + point to the next day.
      lessonComplete = true;
      justCompleted = true;
      const feedback = challengeCtx ? stripQuestions(reply) : '';
      reply = `${feedback} ${completionLine(v.profile, lesson)} ${nextDayInvite(v.profile, nextLesson)}`.trim();
      sayTarget = null;
      log.info('lesson_completed', { reqId, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: lesson.day, turns, wordsUsed, modelSaysDone, challengesDone });
    }
  }

  const totalMs = Date.now() - started;
  log.chat({ reqId, userId: req._user ? req._user.id : undefined, sessionId: v.sessionId, age: v.age, profile: v.profile.id, day: lesson && lesson.day, role: 'assistant', text: reply, source, bridgeMs, totalMs, justCompleted, repeatTarget, challengeStart });
  sendJson(res, 200, {
    ...base(),
    reply,
    source,
    ms: totalMs,
    lessonComplete,
    justCompleted,
    dayFinished: justCompleted, // browser stops listening and shows the "Go to next day" card
    // On screen "Say it" card: a pending correction wins; otherwise what Sophia asked the child to say.
    sayTarget: justCompleted || repeatTarget || challengeStart ? null : sayTarget,
    repeatTarget, // sentence the child must say next (null = free to continue)
    repeatAttempts: repeatTarget && repeatTarget === pendingIn ? attemptsIn + (isTalkResult ? 0 : 1) : 0,
    challengeStart, // challenge to begin after Sophia finishes speaking (talk → timed mode in the browser)
    needed: evaluation ? evaluation.needed : undefined,
    minTurns: evaluation ? evaluation.minTurns : undefined,
  });
}

async function handleTts(req, res, reqId) {
  const body = await readJson(req);
  const text = String(body.text || '').trim().slice(0, 1200);
  if (!text) return sendJson(res, 400, { error: 'text is required' });
  try {
    const segments = await tts.synthesize(text, { voice: body.voice, speed: body.speed, requestId: reqId });
    sendJson(res, 200, { segments });
  } catch (err) {
    log.error('tts_failed', { reqId, code: err.code, message: err.message });
    sendJson(res, 503, { error: 'tts_unavailable', message: err.message });
  }
}

async function handleClientLog(req, res) {
  const body = await readJson(req);
  const events = Array.isArray(body.events) ? body.events.slice(0, 100) : [body];
  for (const e of events) log.client(e);
  sendJson(res, 200, { ok: true, received: events.length });
}

// ───────────────────────── Accounts + progress (server mode) ─────────────────────────

async function handleMe(req, res) {
  const user = auth.getUser(req);
  if (!auth.ENABLED) return sendJson(res, 200, { authEnabled: false, setupLocked: SETUP_LOCKED, hostedModel: brainMod.describeHosted(), user: { name: 'Local', isAdmin: true } });
  if (!user) return sendJson(res, 401, { authEnabled: true, user: null });
  sendJson(res, 200, { authEnabled: true, setupLocked: SETUP_LOCKED, hostedModel: brainMod.describeHosted(), user: { name: user.name, email: user.email, picture: user.picture, isAdmin: user.isAdmin } });
}

const MAX_PROGRESS_BYTES = 256 * 1024;

async function handleProgress(req, res) {
  const user = auth.getUser(req);
  if (!auth.ENABLED) return sendJson(res, 404, { error: 'progress is stored in the browser in home mode' });
  if (req.method === 'GET') {
    const row = db.getProgress(user.id);
    return sendJson(res, 200, row ? { data: row.data, updatedAt: row.updatedAt } : { data: null });
  }
  const body = await readJson(req, MAX_PROGRESS_BYTES);
  const data = body.data;
  if (!data || data.version !== 1 || typeof data.bands !== 'object') return sendJson(res, 400, { error: 'invalid progress data' });
  db.saveProgress(user.id, data);
  sendJson(res, 200, { ok: true });
}

/** Cheap CSRF guard for cookie-authenticated writes: JSON body + same-origin Origin header (when sent). */
function sameOriginWrite(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  const origin = req.headers.origin;
  if (origin && process.env.PUBLIC_URL && origin !== new URL(process.env.PUBLIC_URL).origin) return false;
  return String(req.headers['content-type'] || '').includes('application/json') || req.url.startsWith('/auth/logout');
}

// ───────────────────────── First-run setup ─────────────────────────

/** Merge a setup-screen choice over the saved settings (an empty API key keeps the saved one). */
function configFromBody(body) {
  const cur = settings.effective();
  const provider = String(body.provider || cur.provider).toLowerCase();
  if (!settings.PROVIDERS.includes(provider)) throw Object.assign(new Error('unknown provider'), { status: 400 });
  return {
    ...cur,
    provider,
    ollama: { model: (body.ollama && body.ollama.model) || cur.ollama.model },
    openai: {
      baseUrl: ((body.openai && body.openai.baseUrl) || cur.openai.baseUrl || '').replace(/\/+$/, ''),
      apiKey: (body.openai && body.openai.apiKey) || cur.openai.apiKey,
      model: (body.openai && body.openai.model) || cur.openai.model,
    },
    custom: { command: (body.custom && body.custom.command) || cur.custom.command },
  };
}

async function handleSetupStatus(req, res, url) {
  const simulate = url.searchParams.get('simulate');
  const [check, installed, running] = await Promise.all([
    system.check({ simulate }),
    simulate ? Promise.resolve([]) : llm.installedModels(),
    simulate ? Promise.resolve(null) : llm.ollamaRunning(),
  ]);
  sendJson(res, 200, {
    settings: settings.publicView(),
    ...check,
    ollama: { running: Boolean(running), version: running || check.specs.ollama, installedModels: installed },
    pull: simulate ? null : llm.pullStatus(),
  });
}

async function handleSetupTest(req, res, reqId) {
  const body = await readJson(req);
  const cfg = configFromBody(body);
  try {
    const r = await llm.testProvider(cfg);
    log.info('setup_test_ok', { reqId, provider: cfg.provider, ms: r.ms });
    sendJson(res, 200, { ok: true, ...r });
  } catch (err) {
    log.warn('setup_test_failed', { reqId, provider: cfg.provider, code: err.code, message: err.message });
    sendJson(res, 200, { ok: false, error: err.message, code: err.code });
  }
}

async function handleSetupSave(req, res) {
  const body = await readJson(req);
  settings.save(body);
  llm.start().catch((err) => log.error('llm_start_failed', { message: err.message }));
  sendJson(res, 200, { ok: true, settings: settings.publicView() });
}

async function handleSetupPull(req, res) {
  const body = await readJson(req);
  const model = String(body.model || '').trim();
  if (!system.MODEL_TIERS.some((t) => t.id === model) && !/^[\w.-]+(:[\w.-]+)?$/.test(model)) return sendJson(res, 400, { error: 'bad model name' });
  if (!(await llm.ensureOllamaServing())) {
    return sendJson(res, 200, { ok: false, needsOllama: true, error: 'Ollama is not installed. Install it from https://ollama.com/download (or run: npm run setup:llm), then try again.' });
  }
  const pull = llm.startPull(model);
  sendJson(res, 200, { ok: true, pull: { model: pull.model, pct: pull.pct, running: pull.running } });
}

const server = http.createServer(async (req, res) => {
  const reqId = crypto.randomUUID().slice(0, 8);
  const started = Date.now();
  const url = new URL(req.url, 'http://x');
  const { pathname } = url;

  res.on('finish', () => {
    if (pathname === '/api/log') return; // client events go to client-*.jsonl
    log.info('http', { reqId, method: req.method, path: pathname, status: res.statusCode, ms: Date.now() - started, userId: req._user ? req._user.id : undefined });
  });

  try {
    // ── Server mode: everything except the login page needs a signed-in Google user ──
    if (auth.ENABLED) {
      if (req.method === 'GET' && pathname === '/auth/google') return auth.startLogin(req, res);
      if (req.method === 'GET' && pathname === '/auth/google/callback') return await auth.finishLogin(req, res, url);
      if (req.method === 'POST' && pathname === '/auth/logout') return auth.logout(req, res);
      if (!auth.isPublicPath(pathname) && !auth.getUser(req)) {
        if (req.method === 'GET' && !pathname.startsWith('/api/')) {
          res.writeHead(302, { Location: '/login.html', 'Cache-Control': 'no-store' });
          return res.end();
        }
        return sendJson(res, 401, { error: 'sign_in_required' });
      }
      if (!sameOriginWrite(req)) return sendJson(res, 403, { error: 'bad_origin' });
    }
    if (pathname.startsWith('/api/setup/') && SETUP_LOCKED) {
      log.warn('setup_locked_blocked', { reqId, path: pathname, userId: req._user ? req._user.id : undefined });
      return sendJson(res, 403, { error: 'setup_locked' });
    }
    if (pathname.startsWith('/api/setup/') && !auth.getUser(req).isAdmin) return sendJson(res, 403, { error: 'admin_only' });
    if (req.method === 'GET' && pathname === '/api/me') return await handleMe(req, res);
    if ((req.method === 'GET' || req.method === 'PUT') && pathname === '/api/progress') return await handleProgress(req, res);
    if (req.method === 'GET' && pathname === '/api/health') {
      const bridge = await llm.status();
      return sendJson(res, 200, { ok: true, bridge, tts: tts.status(), logDir: LOG_DIR });
    }
    if (req.method === 'GET' && pathname === '/api/profiles') {
      return sendJson(res, 200, { profiles: PROFILES.map(({ id, label, minAge, maxAge }) => ({ id, label, minAge, maxAge })) });
    }
    if (req.method === 'GET' && pathname === '/api/curriculum') return await handleCurriculum(req, res, url);
    if (req.method === 'GET' && pathname === '/api/setup/status') return await handleSetupStatus(req, res, url);
    if (req.method === 'POST' && pathname === '/api/setup/test') return await handleSetupTest(req, res, reqId);
    if (req.method === 'POST' && pathname === '/api/setup/save') return await handleSetupSave(req, res);
    if (req.method === 'POST' && pathname === '/api/setup/pull') return await handleSetupPull(req, res);
    if (req.method === 'GET' && pathname === '/api/setup/pull') return sendJson(res, 200, { pull: llm.pullStatus() });
    if (req.method === 'POST' && pathname === '/api/start') return await handleStart(req, res, reqId);
    if (req.method === 'POST' && pathname === '/api/chat') return await handleChat(req, res, reqId);
    if (req.method === 'POST' && pathname === '/api/brain/test') return await handleBrainTest(req, res, reqId);
    if (req.method === 'POST' && pathname === '/api/tts') return await handleTts(req, res, reqId);
    if (req.method === 'POST' && pathname === '/api/log') return await handleClientLog(req, res);
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, reqId);
    sendJson(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    const status = err.status || 500;
    log.error('request_failed', { reqId, path: pathname, status, message: err.message, stack: status === 500 ? err.stack : undefined });
    if (!res.headersSent) sendJson(res, status, { error: status === 500 ? 'Internal error' : err.message });
  }
});

process.on('uncaughtException', (err) => log.error('uncaught_exception', { message: err.message, stack: err.stack }));
process.on('unhandledRejection', (err) => log.error('unhandled_rejection', { message: String((err && err.message) || err) }));

auth.assertConfigured(); // fail fast if AUTH_MODE=google is missing its settings
if (auth.ENABLED) setInterval(() => db.purgeExpiredSessions(), 6 * 3600 * 1000).unref();

server.listen(PORT, HOST, async () => {
  log.info('server_started', { url: `http://${HOST}:${PORT}`, node: process.version, logDir: LOG_DIR, authMode: auth.ENABLED ? 'google' : 'none' });
  tts.start();
  llm.start().catch((err) => log.error('llm_start_failed', { message: err.message }));
});
