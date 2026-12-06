/**
 * Sophia – main app controller.
 *
 * Flow:  landing (age → 30-day plan → pick day) → mic permission → lesson stage:
 *        greeting → listen (SpeechRecognition) → /api/chat → speak → listen …
 *
 * Speaking, best first:
 *   1. Kokoro neural voice (/api/tts) + 3D avatar (TalkingHead) with exact lip-sync
 *   2. Kokoro voice + 2D SVG face (if WebGL / avatar load fails)
 *   3. Browser speechSynthesis (if the TTS service is down)
 *
 * Progress (words said, turns, completed days) is stored on this device only (SunnyProgress).
 * Phases: idle | listening | thinking | speaking | paused. The recognizer is off while Sophia speaks.
 */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const params = new URLSearchParams(location.search);
  // ?preview=1 – every day unlocked, NOTHING saved (look at advanced lessons without touching real progress).
  const PREVIEW = params.has('preview');
  // ?debug=1 – automated testing: window.sunnySay(text) simulates speech; the real recognizer is not started.
  const DEBUG = params.has('debug');
  const Progress = window.SunnyProgress;

  const MIN_AGE = 4;
  const MAX_AGE = 16;
  const API_TIMEOUT_MS = 70000;
  // Kokoro speed per age band (1 = natural). Browser-voice rate uses the same table.
  const VOICE_SPEED = { little: 0.85, early: 0.92, middle: 0.97, teen: 1.0 };
  const PREFERRED_BROWSER_VOICES = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Moira'];
  const PHASE_LABEL = { idle: 'Ready', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Sophia is talking', paused: 'Paused', done: 'Day complete!', challenge: 'Your turn to talk!' };
  const FALLBACK_PROFILES = [
    { id: 'little', label: 'Little Learners (4–6)', minAge: 4, maxAge: 6 },
    { id: 'early', label: 'Young Explorers (7–9)', minAge: 7, maxAge: 9 },
    { id: 'middle', label: 'Junior Speakers (10–12)', minAge: 10, maxAge: 12 },
    { id: 'teen', label: 'Teen Speakers (13–16)', minAge: 13, maxAge: 16 },
  ];

  const state = {
    age: null,
    profiles: FALLBACK_PROFILES,
    bandId: null,
    plan: null, // { weeks, days, completion }
    selectedDay: null,
    lesson: null, // current day object
    lessonProgress: { wordsUsed: [], turns: 0, completed: false },
    sessionId: null,
    history: [],
    phase: 'idle',
    active: false,
    listeningEnabled: true,
    recognition: null,
    recognizing: false,
    gotFinal: false,
    recErrorStreak: 0,
    micStream: null,
    meterCtx: null,
    levelRaf: null,
    audioCtx: null, // playback context (created in the Start click)
    avatar3d: null,
    avatarTried: false,
    face2d: null,
    ttsFailures: 0,
    utterance: null,
    browserVoice: null,
    speakToken: 0,
    captionWords: [],
    captionPos: -1,
    captionTimer: null,
    playing2d: [],
    isBrave: false,
  };

  if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
    navigator.brave.isBrave().then((v) => {
      state.isBrave = Boolean(v);
      if (state.isBrave) clog.warn('browser_brave_detected', { note: 'Web Speech recognition is blocked in Brave' });
    }).catch(() => {});
  }

  const landingFace = new window.SunnyFace($('#landing-face'), { idPrefix: 'landing', followPointer: true });

  // ───────────────────────── Landing: age ─────────────────────────

  function profileFor(age) {
    return state.profiles.find((p) => age >= p.minAge && age <= p.maxAge) || null;
  }

  function buildAgeGrid() {
    const grid = $('#age-grid');
    for (let age = MIN_AGE; age <= MAX_AGE; age++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'age-btn';
      btn.textContent = String(age);
      btn.dataset.age = String(age);
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      btn.setAttribute('aria-label', `${age} years old`);
      btn.addEventListener('click', () => selectAge(age, 'click'));
      grid.append(btn);
    }
    grid.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
      const next = Math.min(MAX_AGE, Math.max(MIN_AGE, (state.age || MIN_AGE - delta) + delta));
      selectAge(next, 'keyboard');
      grid.querySelector(`[data-age="${next}"]`).focus();
    });
  }

  async function selectAge(age, via) {
    state.age = age;
    localStorage.setItem('sunny.age', String(age));
    for (const btn of document.querySelectorAll('.age-btn')) {
      const on = Number(btn.dataset.age) === age;
      btn.setAttribute('aria-checked', String(on));
      btn.tabIndex = on ? 0 : -1;
    }
    const p = profileFor(age);
    $('#age-hint').textContent = p ? `Level: ${p.label}` : '';
    landingFace._blink();
    clog('age_selected', { age, profile: p && p.id, via });
    await loadPlan(age);
  }

  // ───────────────────────── Landing: 30-day plan ─────────────────────────

  async function loadPlan(age) {
    try {
      const res = await fetch(`/api/curriculum?age=${age}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      if (state.age !== age) return; // age changed while loading
      state.bandId = data.profile.id;
      state.plan = data;
      renderPlan();
      selectDay(Progress.currentDay(state.bandId), 'auto');
      $('#plan').hidden = false;
    } catch (err) {
      clog.error('plan_load_failed', { message: err.message });
      showLandingError('Could not load the lesson plan. Is the Sophia server running?');
    }
  }

  function renderPlan() {
    const { weeks, days } = state.plan;
    const done = new Set(Progress.completedDays(state.bandId));
    const current = Progress.currentDay(state.bandId);
    const box = $('#plan-weeks');
    box.textContent = '';
    for (const w of weeks) {
      const row = document.createElement('div');
      row.className = 'week-row';
      row.innerHTML = `<div class="week-label">Week ${w.week}<b>${escapeHtml(w.title)}</b>${w.target ? `<i>${escapeHtml(w.target)}</i>` : ''}</div>`;
      const tiles = document.createElement('div');
      tiles.className = 'day-tiles';
      for (let d = w.days[0]; d <= w.days[1]; d++) {
        const day = days[d - 1];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'day-tile';
        btn.textContent = String(d);
        btn.dataset.day = String(d);
        btn.title = `Day ${d}: ${day.title}${done.has(d) ? ' (done)' : ''}`;
        btn.setAttribute('aria-label', btn.title);
        btn.setAttribute('aria-pressed', 'false');
        if (done.has(d)) btn.classList.add('done');
        if (day.review) btn.classList.add('review');
        if (d === current && !done.has(d)) btn.classList.add('current');
        if (!PREVIEW && !Progress.isUnlocked(state.bandId, d)) {
          btn.disabled = true;
          btn.title += ' – finish the earlier days first';
        }
        btn.addEventListener('click', () => selectDay(d, 'click'));
        tiles.append(btn);
      }
      row.append(tiles);
      box.append(row);
    }
    $('#plan-bar').style.width = `${(done.size / 30) * 100}%`;
    $('#plan-count').textContent = `${done.size} of 30 days done`;
  }

  function selectDay(day, via) {
    if (!state.plan) return;
    state.selectedDay = day;
    const lesson = state.plan.days[day - 1];
    const prog = Progress.getDay(state.bandId, day);
    for (const t of document.querySelectorAll('.day-tile')) t.setAttribute('aria-pressed', String(Number(t.dataset.day) === day));
    $('#day-kicker').innerHTML = `Day ${day} · Week ${lesson.week}${prog.completed ? ' · Done <span class="icon i-check"></span>' : ''}`;
    $('#day-title').textContent = lesson.title;
    $('#day-goal').textContent = lesson.goal;
    renderChips($('#day-words'), lesson.words, prog.wordsUsed);
    const ch = (lesson.challenges || [])[0];
    $('#day-challenge').innerHTML = ch
      ? `<span class="icon i-mic"></span>${escapeHtml(lesson.challenges.length > 1 ? `${lesson.challenges.length} speaking tests` : ch.prompt)}`
      : '';
    $('#start-label').textContent = prog.completed ? `Practise Day ${day} again` : prog.turns ? `Continue Day ${day}` : `Start Day ${day}`;
    $('#start-btn').disabled = false;
    if (via === 'click') clog('day_selected', { day, completed: prog.completed });
  }

  function renderChips(el, words, used = [], fresh = []) {
    el.textContent = '';
    for (const w of words) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.textContent = w;
      if (used.includes(w)) chip.classList.add('used');
      if (fresh.includes(w)) chip.classList.add('pop');
      el.append(chip);
    }
  }

  // Clear my progress – two-step confirmation (no browser dialogs). Each confirm button unlocks after a short
  // pause, so a quick double-tap (or a curious toddler) can't wipe everything.
  const RESET_UNLOCK_MS = 1200;

  function showResetStep(step) {
    $('#reset-btn').hidden = step !== 0;
    $('#reset-step1').hidden = step !== 1;
    $('#reset-step2').hidden = step !== 2;
    const yes = step === 1 ? $('#reset-yes1') : step === 2 ? $('#reset-yes2') : null;
    if (yes) {
      yes.disabled = true;
      clearTimeout(state.resetUnlockTimer);
      state.resetUnlockTimer = setTimeout(() => (yes.disabled = false), RESET_UNLOCK_MS);
      // Focus the safe choice, not the destructive one.
      (step === 1 ? $('#reset-no1') : $('#reset-no2')).focus();
    }
  }

  function progressSummary() {
    const data = Progress.export();
    let days = 0;
    let words = 0;
    for (const band of Object.values(data.bands || {})) {
      for (const d of Object.values(band.days || {})) {
        if (d.completed) days++;
        words += (d.wordsUsed || []).length;
      }
    }
    return { days, words };
  }

  $('#reset-btn').addEventListener('click', () => {
    clog('progress_reset_step1', {});
    showResetStep(1);
  });
  $('#reset-no1').addEventListener('click', () => {
    clog('progress_reset_cancelled', { step: 1 });
    showResetStep(0);
  });
  $('#reset-yes1').addEventListener('click', () => {
    const { days, words } = progressSummary();
    $('#reset-summary').textContent = `${days} finished day${days === 1 ? '' : 's'} and ${words} learned word${words === 1 ? '' : 's'} will be deleted.`;
    clog('progress_reset_step2', { days, words });
    showResetStep(2);
  });
  $('#reset-no2').addEventListener('click', () => {
    clog('progress_reset_cancelled', { step: 2 });
    showResetStep(0);
  });
  $('#reset-yes2').addEventListener('click', () => {
    const summary = progressSummary();
    Progress.reset();
    localStorage.removeItem('sunny.captionStyle');
    clog.warn('progress_reset', summary);
    showResetStep(0);
    if (state.plan) {
      renderPlan();
      selectDay(1, 'reset');
    }
  });

  async function loadProfiles() {
    try {
      const res = await fetch('/api/profiles');
      const data = await res.json();
      if (Array.isArray(data.profiles) && data.profiles.length) state.profiles = data.profiles;
    } catch (err) {
      clog.warn('profiles_load_failed', { message: err.message });
    }
  }

  async function checkHealth() {
    const el = $('#bridge-status');
    try {
      const res = await fetch('/api/health');
      const data = await res.json();
      const b = data.bridge || {};
      const t = data.tts || {};
      const brain = b.ok
        ? `<span class="dot" style="background:var(--ok)"></span>Brain: ${b.backend === 'ollama' ? `local (${escapeHtml(b.model)})` : 'connected'}`
        : b.downloading
          ? `<span class="dot" style="background:var(--warn)"></span>Brain: downloading ${escapeHtml(b.model || '')} ${b.downloading.pct || 0}%…`
          : `<span class="dot" style="background:var(--warn)"></span>Brain: offline (practice mode)`;
      const voice = t.ready
        ? `<span class="dot" style="background:var(--ok)"></span>Voice: natural`
        : `<span class="dot" style="background:var(--warn)"></span>Voice: ${t.running ? 'warming up…' : 'basic'}`;
      el.innerHTML = `${brain} &nbsp;·&nbsp; ${voice}`;
      clog('health', { brainOk: Boolean(b.ok), backend: b.backend, model: b.model, brainError: b.error, ttsReady: Boolean(t.ready), ttsError: t.error });
      if ((t.running && !t.ready) || b.downloading) setTimeout(checkHealth, 4000);
    } catch (err) {
      el.innerHTML = `<span class="dot" style="background:var(--err)"></span>Cannot reach the Sophia server. Is <code>npm start</code> running?`;
      clog.error('health_failed', { message: err.message });
    }
  }

  function showLandingError(msg) {
    const el = $('#landing-error');
    el.textContent = msg;
    el.hidden = false;
  }

  function micHelp(err) {
    switch (err && err.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'The microphone is blocked. Click the icon next to the web address, set Microphone to "Allow", then press Start again.';
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'No microphone was found. Please plug one in and try again.';
      case 'NotReadableError':
        return 'The microphone is busy in another app. Close that app and try again.';
      default:
        return 'Sophia could not use the microphone. Please try again, or ask a grown-up for help.';
    }
  }

  // ───────────────────────── Session ─────────────────────────

  async function startSession() {
    $('#landing-error').hidden = true;
    if (!state.age || !state.selectedDay) return;
    const startBtn = $('#start-btn');
    startBtn.disabled = true;

    // Created inside the click so the browser allows audio. Shared by the 3D avatar and 2D playback.
    if (!state.audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      state.audioCtx = new Ctx();
    }
    state.audioCtx.resume().catch(() => {});
    warmUpBrowserSpeech();
    clog('start_clicked', { age: state.age, day: state.selectedDay });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      clog.error('mic_unsupported', { secureContext: window.isSecureContext });
      showLandingError('This browser cannot use a microphone here. Please open Sophia in Chrome or Edge.');
      startBtn.disabled = false;
      return;
    }
    try {
      state.micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const track = state.micStream.getAudioTracks()[0];
      clog('mic_permission', { granted: true, device: track && track.label });
    } catch (err) {
      clog.warn('mic_permission', { granted: false, name: err.name, message: err.message });
      showLandingError(micHelp(err));
      startBtn.disabled = false;
      return;
    }

    startLevelMeter(state.micStream);
    state.active = true;
    state.listeningEnabled = true;
    state.recErrorStreak = 0;
    hideNotice();
    switchScreen('stage');
    startBtn.disabled = false;

    if (!SpeechRec) {
      clog.warn('speech_recognition_unsupported', {});
      showNotice('Sophia listens with your voice, which works in Chrome or Edge. Please open Sophia in one of those browsers.', 'warn');
    }

    await ensureAvatar();
    await beginLesson(state.selectedDay);
  }

  /** Load the 3D avatar once; fall back to the 2D face if anything fails. */
  async function ensureAvatar() {
    if (state.avatar3d || state.face2d || state.avatarTried) return;
    state.avatarTried = true;
    if (params.get('avatar') === '2d') return useFace2d('forced by ?avatar=2d');
    const loading = $('#avatar-loading');
    loading.hidden = false;
    const t0 = performance.now();
    try {
      const mod = await waitForAvatarModule(10000);
      state.avatar3d = await mod.create($('#avatar3d'), {
        audioCtx: state.audioCtx,
        onProgress: (pct) => ($('#avatar-pct').textContent = `${pct}%`),
      });
      clog('avatar3d_loaded', { ms: Math.round(performance.now() - t0) });
    } catch (err) {
      clog.error('avatar3d_failed', { message: err.message, stack: err.stack && err.stack.slice(0, 500) });
      useFace2d(err.message);
    } finally {
      loading.hidden = true;
    }
  }

  function useFace2d(reason) {
    $('#avatar3d').hidden = true;
    $('#face').hidden = false;
    state.face2d = new window.SunnyFace($('#face'), { idPrefix: 'stage' });
    clog.warn('avatar_fallback_2d', { reason });
  }

  function waitForAvatarModule(timeoutMs) {
    if (window.SunnyAvatar3D) return Promise.resolve(window.SunnyAvatar3D);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('3D avatar module did not load')), timeoutMs);
      window.addEventListener('sunny-avatar3d-ready', () => {
        clearTimeout(timer);
        resolve(window.SunnyAvatar3D);
      }, { once: true });
    });
  }

  async function beginLesson(day) {
    stopTalk();
    cancelSpeech();
    stopListening();
    state.selectedDay = day;
    state.lesson = state.plan.days[day - 1];
    const saved = PREVIEW ? { completed: false, wordsUsed: [], turns: 0 } : Progress.getDay(state.bandId, day);
    state.lessonProgress = {
      wordsUsed: saved.wordsUsed,
      turns: saved.turns || 0,
      completed: Boolean(saved.completed),
      repeat: saved.repeat && saved.repeat.target ? saved.repeat : null, // pending "say it again" survives a reload
      say: null, // current "Say:" phrase (not persisted – the greeting starts fresh)
      challengesDone: saved.challengesDone || 0, // speaking challenges finished today
      challenge: null, // running challenge { index, kind, prompt, seconds|count|turns, active, progress }
    };
    state.talkPending = null; // a timed talk to start as soon as Sophia finishes speaking
    state.sessionId = crypto.randomUUID();
    clog.setSession(state.sessionId);
    state.history = [];
    state.dayFinished = false; // set when the day is completed in this session
    hideFinishCard();
    pickCaptionStyle(); // a new karaoke look for every lesson

    const p = profileFor(state.age);
    $('#level-chip').textContent = `Age ${state.age} · ${p ? p.label.replace(/\s*\(.*\)/, '') : ''}`;
    $('#child-caption').textContent = '';
    renderLessonPanel([]);
    renderRepeatCard(null);
    setPhase('thinking');
    showAiThinking();
    clog('lesson_start', { day, title: state.lesson.title, resumed: saved.turns > 0, completed: saved.completed });

    try {
      const data = await api('/api/start', {
        sessionId: state.sessionId,
        age: state.age,
        day,
        complete: state.lessonProgress.completed,
      });
      addHistory('assistant', data.reply);
      speak(data.reply);
    } catch (err) {
      clog.error('start_failed', { message: err.message });
      speak(`Hi! I'm Sophia. Today is Day ${day}: ${state.lesson.title}. Are you ready?`);
    }
  }

  function renderLessonPanel(fresh) {
    const l = state.lesson;
    const lp = state.lessonProgress;
    if (!l) return;
    const needed = l.wordsNeeded || l.words.length;
    $('#lesson-kicker').textContent = `Day ${l.day} of 30 · Week ${l.week}${l.type === 'assessment' ? ' · Speaking test' : ''}`;
    $('#lesson-title').textContent = l.title;
    $('#lesson-goal').textContent = l.objective || l.goal;
    renderChips($('#lesson-words'), l.words, lp.wordsUsed, fresh);
    const said = l.words.filter((w) => lp.wordsUsed.includes(w)).length;
    $('#lesson-count').innerHTML = lp.completed ? 'Done <span class="icon i-check"></span>' : `${Math.min(said, needed)} / ${needed}`;
    $('#lesson-bar').style.width = `${lp.completed || !needed ? 100 : Math.min(100, (said / needed) * 100)}%`;
    fillList($('#lesson-patterns'), l.patterns);

    // Speaking challenges with status
    const chs = l.challenges || [];
    const list = $('#lesson-challenges');
    list.textContent = '';
    chs.forEach((c, i) => {
      const li = document.createElement('li');
      const done = lp.completed || i < lp.challengesDone;
      const running = !done && lp.challenge && lp.challenge.active && lp.challenge.index === i;
      li.className = done ? 'done' : running ? 'running' : '';
      const what = c.kind === 'talk' ? `Talk ${formatTime(c.seconds)}` : c.kind === 'questions' ? `Ask ${c.count} questions` : `Role-play, ${c.turns} turns`;
      li.innerHTML = `<span class="icon ${done ? 'i-check' : c.kind === 'talk' ? 'i-mic' : c.kind === 'questions' ? 'i-chat' : 'i-star'}"></span><span><b>${escapeHtml(what)}</b> ${escapeHtml(c.prompt)}</span>`;
      list.append(li);
    });
    $('#challenge-count').textContent = chs.length ? `${Math.min(lp.completed ? chs.length : lp.challengesDone, chs.length)} / ${chs.length}` : '';

    // Grammar focus
    $('#lesson-grammar').hidden = !l.grammar;
    if (l.grammar) {
      $('#grammar-title').textContent = l.grammar.title;
      $('#grammar-text').textContent = l.grammar.explanation;
      fillList($('#grammar-examples'), l.grammar.examples);
    }
    // Phrase of the day
    $('#lesson-phrase').hidden = !(l.phrases && l.phrases.length);
    if (l.phrases && l.phrases.length) $('#phrase-text').textContent = l.phrases.join('  ·  ');
    // Word examples + practice conversation (collapsed)
    const examples = (l.vocabulary || []).filter((v) => v.example).map((v) => `${v.word}: ${v.example}`);
    $('#lesson-examples').hidden = !examples.length;
    fillList($('#examples-list'), examples);
    $('#lesson-convo').hidden = !(l.conversation && l.conversation.length);
    fillList($('#convo-list'), (l.conversation || []).map((c) => `${c.speaker}: ${c.text}`));

    $('#lesson-done').hidden = !lp.completed;
    $('#next-day-btn').hidden = l.day >= 30;
    $('#next-day-btn').innerHTML = `Day ${l.day + 1} <span class="icon i-arrow-right"></span>`;
  }

  function fillList(ul, items) {
    ul.textContent = '';
    for (const text of items || []) {
      const li = document.createElement('li');
      li.textContent = text;
      ul.append(li);
    }
  }

  function stopTalk() {
    const t = state.talk;
    if (!t) return;
    t.ended = true;
    clearInterval(t.timer);
    if (t.rec) {
      try {
        t.rec.abort();
      } catch (_) {
        /* stopped */
      }
    }
    state.talk = null;
    $('#talk-hud').hidden = true;
  }

  function endSession(reason) {
    if (!state.active) return;
    stopTalk();
    clog('session_end', { reason, day: state.selectedDay, turns: state.lessonProgress.turns, completed: state.lessonProgress.completed });
    state.active = false;
    cancelSpeech();
    stopListening();
    stopLevelMeter();
    if (state.micStream) state.micStream.getTracks().forEach((t) => t.stop());
    state.micStream = null;
    setPhase('idle');
    clog.flush();
    switchScreen('landing');
    if (state.plan) {
      renderPlan();
      selectDay(state.selectedDay, 'back');
    }
  }

  function addHistory(role, text) {
    state.history.push({ role, text });
    if (state.history.length > 40) state.history.splice(0, state.history.length - 40);
  }

  function handleUserText(text, confidence, via) {
    return sendTurn(text, { confidence, via });
  }

  /** Send one child turn (speech, or a finished timed talk when `talk` = { seconds }). */
  async function sendTurn(text, { confidence = null, via = 'voice', talk = null } = {}) {
    if (!state.active || state.phase === 'thinking') return;
    setPhase('thinking');
    stopListening();
    cancelSpeech();
    showChildCaption(talk ? `(talked for ${formatTime(talk.seconds)}) ${text}` : text, false);
    showAiThinking();

    const history = state.history.slice();
    addHistory('user', text);
    const t0 = performance.now();
    const lp = state.lessonProgress;
    clog('child_said', { text, confidence, via, day: state.selectedDay, turn: lp.turns + 1 });

    try {
      const data = await api('/api/chat', {
        sessionId: state.sessionId,
        age: state.age,
        day: state.selectedDay,
        wordsUsed: lp.wordsUsed,
        turns: lp.turns,
        complete: lp.completed,
        dayFinished: state.dayFinished,
        repeatTarget: lp.repeat ? lp.repeat.target : null,
        repeatAttempts: lp.repeat ? lp.repeat.attempts : 0,
        challengesDone: lp.challengesDone,
        challenge: lp.challenge && lp.challenge.active ? { index: lp.challenge.index, active: true, progress: lp.challenge.progress || 0 } : null,
        challengeTalk: talk,
        history,
        text,
        confidence,
      });
      if (!state.active) return;
      clog('reply_received', { source: data.source, clientMs: Math.round(performance.now() - t0), serverMs: data.ms, newWords: data.newWords });

      lp.wordsUsed = data.wordsUsed || lp.wordsUsed;
      lp.turns = data.turns || lp.turns + 1;
      lp.completed = Boolean(data.lessonComplete);
      const hadRepeat = lp.repeat;
      lp.repeat = data.repeatTarget ? { target: data.repeatTarget, attempts: data.repeatAttempts || 0 } : null;
      lp.say = data.sayTarget || null; // words Sophia asked for – stay on screen until the child answers
      if (lp.say) clog('say_prompt', { phrase: lp.say });
      // Speaking challenges
      if (data.challengeResult) clog('challenge_result', { day: state.selectedDay, ...data.challengeResult });
      lp.challengesDone = data.challengesDone != null ? data.challengesDone : lp.challengesDone;
      lp.challenge = data.challengeStart ? { ...data.challengeStart, active: true, progress: 0 } : data.challenge || null;
      state.talkPending = data.challengeStart && data.challengeStart.kind === 'talk' ? lp.challenge : null;
      if (data.challengeStart) clog('challenge_started', { day: state.selectedDay, ...data.challengeStart });
      if (!PREVIEW) Progress.updateDay(state.bandId, state.selectedDay, { wordsUsed: lp.wordsUsed, turns: lp.turns, completed: lp.completed, repeat: lp.repeat, challengesDone: lp.challengesDone });
      renderChallengeHud(data.challengeResult);
      logRepeat(hadRepeat, data);
      renderRepeatCard(data.repeatResult);
      renderLessonPanel(data.newWords || []);
      if (data.newWords && data.newWords.length) clog('words_learned', { day: state.selectedDay, words: data.newWords, total: lp.wordsUsed.length });
      if (data.dayFinished) {
        state.dayFinished = true;
        stopListening();
      }
      if (data.justCompleted) celebrate();

      if (data.source === 'offline') {
        showNotice("Sophia's AI brain is offline right now, so Sophia is doing simple practice.", 'warn');
      } else {
        hideNotice();
      }
      addHistory('assistant', data.reply);
      speak(data.reply);
    } catch (err) {
      clog.error('chat_failed', { message: err.message });
      if (state.active) speak("Oops, I didn't catch that. Can you say it again?");
    }
  }

  function celebrate() {
    clog('lesson_completed', { day: state.selectedDay, turns: state.lessonProgress.turns, words: state.lessonProgress.wordsUsed });
    if (state.avatar3d) state.avatar3d.celebrate();
    const box = $('#confetti');
    const colors = ['#22e4ff', '#ff3fd2', '#9dff3a', '#ffe23f', '#9b5cff'];
    for (let i = 0; i < 80; i++) {
      const p = document.createElement('i');
      p.style.left = `${Math.random() * 100}%`;
      p.style.background = colors[i % colors.length];
      p.style.color = colors[i % colors.length]; // drives the neon glow (box-shadow: currentColor)
      p.style.animationDuration = `${1.8 + Math.random() * 1.8}s`;
      p.style.animationDelay = `${Math.random() * 0.6}s`;
      box.append(p);
    }
    setTimeout(() => (box.textContent = ''), 4500);
  }

  async function api(path, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || data.error || `HTTP ${res.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  // ───────────────────────── Listening ─────────────────────────

  function createRecognition() {
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      state.recognizing = true;
      clog.debug('rec_start', {});
    };

    rec.onresult = (e) => {
      let interim = '';
      let final = '';
      let confidence;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          final += r[0].transcript;
          confidence = r[0].confidence;
        } else {
          interim += r[0].transcript;
        }
      }
      state.recErrorStreak = 0;
      if (interim && state.phase === 'listening') showChildCaption(interim, true);
      if (final.trim()) {
        state.gotFinal = true;
        handleUserText(final.trim(), confidence, 'voice');
      }
    };

    rec.onerror = (e) => {
      const benign = e.error === 'no-speech' || e.error === 'aborted';
      (benign ? clog.debug : clog.warn)('rec_error', { error: e.error, message: e.message });
      if (benign) return;
      state.recErrorStreak++;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        disableListening('not_allowed');
        showNotice('Sophia cannot hear you. Please allow the microphone for this site, then press Try again.', 'error', { retry: true });
      } else if (e.error === 'network') {
        // Brave ships webkitSpeechRecognition but blocks Google's speech service → always "network".
        disableListening('network');
        clog.warn('rec_network_error', { isBrave: state.isBrave, online: navigator.onLine });
        showNotice(
          state.isBrave
            ? 'Brave blocks voice listening. Please open Sophia in Chrome or Edge.'
            : navigator.onLine
              ? "This browser's voice service is not responding. Press Try again, or open Sophia in Chrome or Edge."
              : 'Voice listening needs an internet connection. Connect, then press Try again.',
          'warn',
          { retry: !state.isBrave }
        );
      } else if (e.error === 'audio-capture') {
        showNotice('No microphone sound. Check that your microphone is plugged in.', 'warn');
      }
      if (state.recErrorStreak >= 3 && state.listeningEnabled) {
        disableListening('error_streak');
        clog.error('rec_disabled_after_errors', { lastError: e.error });
        showNotice('Sophia is having trouble hearing you. Check the microphone, then press Try again.', 'warn', { retry: true });
      }
    };

    rec.onend = () => {
      state.recognizing = false;
      clog.debug('rec_end', { gotFinal: state.gotFinal, phase: state.phase });
      // Kids pause a lot: keep listening until we have a final result.
      if (state.active && state.phase === 'listening' && state.listeningEnabled && !state.gotFinal) {
        setTimeout(startListening, 250);
      }
    };
    return rec;
  }

  function startListening() {
    if (!state.active) return;
    if (state.dayFinished) {
      setPhase('done'); // the day is over – the child moves on with the Next day button
      return;
    }
    if (!state.listeningEnabled) {
      setPhase('paused');
      return;
    }
    setPhase('listening');
    if (!SpeechRec || DEBUG) return; // in debug mode speech comes from window.sunnySay()
    if (!state.recognition) state.recognition = createRecognition();
    if (state.recognizing) return;
    state.gotFinal = false;
    try {
      state.recognition.start();
    } catch (err) {
      clog.warn('rec_start_failed', { message: err.message });
    }
  }

  function stopListening() {
    if (state.recognition && state.recognizing) {
      try {
        state.recognition.abort();
      } catch (_) {
        /* already stopped */
      }
    }
  }

  /** Voice-only app: listening is always on unless an error switches it off; "Try again" switches it back on. */
  function disableListening(reason) {
    state.listeningEnabled = false;
    stopListening();
    setPhase('paused'); // keep the status pill honest when the mic is switched off
    clog.warn('listening_disabled', { reason });
  }

  function retryListening() {
    clog('listening_retry', {});
    state.listeningEnabled = true;
    state.recErrorStreak = 0;
    hideNotice();
    if (state.phase === 'paused' || state.phase === 'listening') startListening();
  }

  /** Mic volume → CSS var --mic-level, drawn as a halo behind Sophia while listening. */
  function startLevelMeter(stream) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      state.meterCtx = new Ctx();
      const source = state.meterCtx.createMediaStreamSource(stream);
      const analyser = state.meterCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      let level = 0;
      const root = document.documentElement;
      const loop = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        const target = state.phase === 'listening' || state.phase === 'challenge' ? Math.min(1, rms * 6) : 0;
        level += (target - level) * 0.3;
        root.style.setProperty('--mic-level', level.toFixed(3));
        state.levelRaf = requestAnimationFrame(loop);
      };
      loop();
    } catch (err) {
      clog.warn('level_meter_failed', { message: err.message });
    }
  }

  function stopLevelMeter() {
    cancelAnimationFrame(state.levelRaf);
    if (state.meterCtx) state.meterCtx.close().catch(() => {});
    state.meterCtx = null;
    document.documentElement.style.setProperty('--mic-level', '0');
  }

  // ───────────────────────── Speaking ─────────────────────────

  function voiceSpeed() {
    return VOICE_SPEED[state.bandId] || 0.95;
  }

  /** Speak a reply with the best available voice + avatar. */
  async function speak(text) {
    const token = ++state.speakToken;
    renderAiCaption(text.split(/\s+/).filter(Boolean));

    if (state.ttsFailures < 2 && params.get('voice') !== 'browser') {
      const ok = await speakKokoro(text, token);
      if (ok || token !== state.speakToken) return;
    }
    speakBrowser(text, token);
  }

  /** Group sentences into parts of ~80+ chars: the first part is short so Sophia starts talking sooner. */
  function splitForStreaming(text) {
    const sentences = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text];
    const parts = [];
    let cur = '';
    for (const s of sentences) {
      cur += s;
      if (cur.length >= (parts.length ? 120 : 40)) {
        parts.push(cur.trim());
        cur = '';
      }
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts;
  }

  /**
   * Kokoro voice, streamed sentence by sentence: part 1 plays while part 2 is being synthesised.
   * Returns false if the TTS service failed before anything was spoken (caller falls back to browser voice).
   */
  async function speakKokoro(text, token) {
    const parts = splitForStreaming(text);
    const t0 = performance.now();
    const done = makeFinisher(token, 'kokoro');
    let spokeAnything = false;
    const opts = { speed: voiceSpeed(), voice: params.get('kokoro') || undefined };
    // Sequential synthesis chain (the TTS server has one worker), consumed in order.
    const pending = [];
    let chain = Promise.resolve();
    for (const p of parts) {
      chain = chain.then(() => api('/api/tts', { text: p, ...opts }));
      pending.push(chain);
      chain = chain.catch(() => {}); // keep the chain alive; errors are handled per part below
    }

    const onStart = () => {
      if (token !== state.speakToken || state.phase === 'speaking') return;
      setPhase('speaking');
      clog('sunny_said', { text, engine: 'kokoro', avatar: state.avatar3d ? '3d' : '2d', firstAudioMs: Math.round(performance.now() - t0), parts: parts.length });
    };
    const player = state.avatar3d ? null : create2dPlayer(token);
    if (state.avatar3d) state.avatar3d.begin();

    for (let i = 0; i < pending.length; i++) {
      let segments;
      try {
        ({ segments } = await pending[i]);
      } catch (err) {
        state.ttsFailures++;
        clog.warn('tts_failed_part', { part: i, of: pending.length, message: err.message, failures: state.ttsFailures });
        if (!spokeAnything) return false;
        break; // keep what was already spoken; skip the rest
      }
      if (token !== state.speakToken) return true;
      state.ttsFailures = 0;
      if (!spokeAnything) {
        // If audio never starts (suspended audio context, decode error), don't leave the child waiting.
        setTimeout(() => {
          if (token === state.speakToken && state.phase !== 'speaking') {
            clog.warn('speak_watchdog', { engine: state.avatar3d ? '3d' : '2d' });
            if (state.avatar3d) state.avatar3d.stop();
            done('watchdog');
          }
        }, 8000);
      }
      spokeAnything = true;
      addCaptionDurations(segments);
      if (state.avatar3d) await state.avatar3d.enqueue(segments, { onStart, onWord: highlightWord });
      else await player.enqueue(segments, { onStart });
    }
    if (token !== state.speakToken) return true;
    clog.debug('tts_all_parts', { ms: Math.round(performance.now() - t0), parts: parts.length });
    if (state.avatar3d) state.avatar3d.finish(() => done('end'));
    else player.finish(() => done('end'));
    return true;
  }

  function makeFinisher(token, engine) {
    let finished = false;
    return (reason) => {
      if (finished || token !== state.speakToken) return;
      finished = true;
      stopCaptionTimer();
      revealCaption();
      if (state.face2d) state.face2d.stopSpeaking();
      clog.debug('speak_end', { reason, engine });
      setTimeout(() => {
        if (token !== state.speakToken) return;
        // Day finished: no more listening or questions – invite the child to the next day instead.
        if (state.dayFinished) showFinishCard();
        else if (state.talkPending) startTalkChallenge(state.talkPending);
        else startListening();
      }, 300);
    };
  }

  /** Kokoro audio through Web Audio with the 2D face (used when WebGL / the 3D avatar is unavailable). */
  function create2dPlayer(token) {
    const ctx = state.audioCtx;
    let cursor = 0; // audio-clock time where the next segment starts
    let wordBase = 0;
    let lastEnd = 0;
    return {
      async enqueue(segments, { onStart }) {
        await ctx.resume();
        for (const seg of segments) {
          const buffer = await ctx.decodeAudioData(b64ToBuf(seg.audio));
          if (token !== state.speakToken) return;
          const startAt = Math.max(ctx.currentTime + 0.05, cursor);
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.connect(ctx.destination);
          src.start(startAt);
          state.playing2d.push(src);
          const delayMs = (startAt - ctx.currentTime) * 1000;
          setTimeout(() => {
            if (token !== state.speakToken) return;
            state.face2d.startSpeaking();
            onStart();
          }, delayMs);
          const words = seg.words.filter((w) => w.length);
          words.forEach((_, j) => {
            const idx = wordBase + j;
            setTimeout(() => {
              if (token !== state.speakToken) return;
              highlightWord(idx);
              state.face2d.pulse();
            }, delayMs + seg.wtimes[j]);
          });
          wordBase += words.length;
          cursor = startAt + buffer.duration;
          lastEnd = cursor;
        }
      },
      finish(onEnd) {
        const ms = Math.max(0, (lastEnd - ctx.currentTime) * 1000);
        setTimeout(() => token === state.speakToken && onEnd(), ms + 50);
      },
    };
  }

  function b64ToBuf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  // Browser speechSynthesis fallback (robotic, but always available).
  function warmUpBrowserSpeech() {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }

  function pickBrowserVoice() {
    if (!('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    if (state.browserVoice && voices.includes(state.browserVoice)) return state.browserVoice;
    let v = null;
    for (const name of PREFERRED_BROWSER_VOICES) {
      v = voices.find((x) => x.name.includes(name) && x.lang.startsWith('en'));
      if (v) break;
    }
    v = v || voices.find((x) => x.lang === 'en-US') || voices.find((x) => x.lang.startsWith('en')) || null;
    state.browserVoice = v;
    clog('browser_voice_selected', { name: v && v.name, lang: v && v.lang });
    return v;
  }

  function speakBrowser(text, token) {
    const done = makeFinisher(token, 'browser');
    if (!('speechSynthesis' in window)) {
      clog.warn('speech_synthesis_unsupported', {});
      setTimeout(() => done('no_tts'), 1500);
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickBrowserVoice();
    if (voice) u.voice = voice;
    u.lang = (voice && voice.lang) || 'en-US';
    u.rate = voiceSpeed();
    u.pitch = 1.05;
    state.utterance = u; // keep a reference: Chrome may GC it and never fire onend
    let boundarySeen = false;
    let started = false;
    u.onstart = () => {
      if (token !== state.speakToken) return;
      started = true;
      setPhase('speaking');
      if (state.face2d) state.face2d.startSpeaking();
      startCaptionTimer(u.rate, () => boundarySeen);
      clog('sunny_said', { text, engine: 'browser', voice: voice && voice.name });
    };
    u.onboundary = (e) => {
      if (token !== state.speakToken || (e.name && e.name !== 'word')) return;
      boundarySeen = true;
      highlightAtChar(text, e.charIndex);
      if (state.face2d) state.face2d.pulse();
    };
    u.onend = () => done('end');
    u.onerror = (e) => {
      if (e.error !== 'interrupted' && e.error !== 'canceled') clog.warn('speak_error', { error: e.error });
      done('error');
    };
    synth.speak(u);
    setTimeout(() => {
      if (!started && token === state.speakToken && !synth.speaking) {
        clog.warn('speak_watchdog', { engine: 'browser' });
        done('watchdog');
      }
    }, 4000);
  }

  function cancelSpeech() {
    state.speakToken++;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (state.avatar3d) state.avatar3d.stop();
    for (const src of state.playing2d) {
      try {
        src.stop();
      } catch (_) {
        /* already stopped */
      }
    }
    state.playing2d = [];
    if (state.face2d) state.face2d.stopSpeaking();
    stopCaptionTimer();
  }

  // ───────────────────────── Captions ─────────────────────────

  /*
   * Karaoke captions: ONE line visible at a time. All words sit in a wrapping "track"; the box is one line tall and the
   * track slides up to the line holding the current word. Each word fills (karaoke wipe) over its real spoken duration
   * (Kokoro word timings via state.captionDurations; an estimate for the browser voice).
   * A different visual style is picked for every lesson (CAPTION_STYLES, styles.css → .captions[data-style]).
   */
  const CAPTION_STYLES = ['neon', 'rainbow', 'bubble', 'bounce', 'zoom', 'wave'];

  function pickCaptionStyle() {
    const last = localStorage.getItem('sunny.captionStyle');
    const forced = params.get('captions');
    const options = CAPTION_STYLES.filter((s) => s !== last);
    const style = CAPTION_STYLES.includes(forced) ? forced : options[Math.floor(Math.random() * options.length)];
    localStorage.setItem('sunny.captionStyle', style);
    document.querySelector('.captions').dataset.style = style;
    clog('caption_style', { style });
    return style;
  }

  function renderAiCaption(words) {
    const el = $('#ai-caption');
    el.classList.remove('thinking');
    el.textContent = '';
    const track = document.createElement('div');
    track.className = 'track';
    el.append(track);
    state.captionTrack = track;
    state.captionWords = [];
    state.captionDurations = [];
    state.captionPos = -1;
    state.captionLineTop = 0;
    words.forEach((w, i) => {
      const span = document.createElement('span');
      span.className = 'w';
      span.textContent = w;
      span.dataset.text = w; // used by styles that draw a glow layer
      span.style.setProperty('--i', String(i)); // stagger index for entrance/wave animations
      track.append(span, ' ');
      state.captionWords.push({ el: span });
    });
  }

  /** Record real word durations (ms) as Kokoro segments arrive, in word order. */
  function addCaptionDurations(segments) {
    for (const seg of segments) {
      seg.words.forEach((w, j) => {
        if (w.length) state.captionDurations.push(seg.wdurations[j]);
      });
    }
  }

  function highlightWord(i) {
    if (i < 0 || i >= state.captionWords.length || i === state.captionPos) return;
    const prev = state.captionPos;
    state.captionPos = i;
    // Everything before i is sung; only touch words whose state changes (keeps animations from restarting).
    for (let j = Math.max(0, prev); j < i; j++) {
      const w = state.captionWords[j].el;
      w.classList.remove('current');
      w.classList.add('spoken');
    }
    const cur = state.captionWords[i].el;
    const ms = state.captionDurations[i] || estimateWordMs(cur.textContent);
    cur.style.setProperty('--dur', `${Math.max(120, Math.min(1500, ms))}ms`);
    cur.classList.add('current');
    scrollCaptionTo(cur);
  }

  function estimateWordMs(word) {
    return 120 + word.length * 55;
  }

  /** Slide the track so the current word's line is the one visible line. */
  function scrollCaptionTo(wordEl) {
    const top = wordEl.offsetTop;
    if (top === state.captionLineTop) return;
    state.captionLineTop = top;
    state.captionTrack.style.transform = `translateY(${-top}px)`;
    // Restart the line-entrance animation for the words on the new line.
    state.captionTrack.classList.remove('line-in');
    void state.captionTrack.offsetWidth;
    state.captionTrack.classList.add('line-in');
  }

  function highlightAtChar(text, charIndex) {
    // Map a char index in the original text to a word index (browser-voice path).
    const before = text.slice(0, charIndex).trim();
    highlightWord(before ? before.split(/\s+/).length : 0);
  }

  /** Speech ended: finish the current line (don't jump to later lines – they were already shown, or audio was cut). */
  function revealCaption() {
    const last = state.captionWords.length - 1;
    if (last < 0) return;
    if (state.captionPos < last) highlightWord(last);
    state.captionWords.forEach((w) => {
      w.el.classList.add('spoken');
      w.el.classList.remove('current');
    });
  }

  /** Fallback word highlighter for browser voices that don't emit boundary events. */
  function startCaptionTimer(rate, hasBoundary) {
    stopCaptionTimer();
    const msPerWord = 60000 / (160 * rate);
    state.captionTimer = setInterval(() => {
      if (hasBoundary()) return;
      if (state.captionPos < state.captionWords.length - 1) {
        highlightWord(state.captionPos + 1);
        if (state.face2d) state.face2d.pulse(0.8);
      }
    }, msPerWord);
  }

  function stopCaptionTimer() {
    clearInterval(state.captionTimer);
    state.captionTimer = null;
  }

  function showAiThinking() {
    const el = $('#ai-caption');
    el.innerHTML = '<div class="track"><span class="thinking-text">Sophia is thinking</span></div>';
    el.classList.add('thinking');
  }

  /** Child's words: one line too – show the END of what they said (most recent words) if it is long. */
  function showChildCaption(text, interim) {
    const el = $('#child-caption');
    const shown = text.length > 80 ? `…${text.slice(-80).replace(/^\S*\s/, '')}` : text;
    el.innerHTML = `<span class="label">You:</span><span class="said">${escapeHtml(shown)}</span>`;
    el.classList.toggle('interim', interim);
  }

  // ───────────────────────── UI helpers ─────────────────────────

  function setPhase(phase) {
    if (state.phase === phase) return;
    state.phase = phase;
    $('#stage').dataset.phase = phase;
    const pill = $('#phase-pill');
    pill.dataset.phase = phase;
    pill.textContent = PHASE_LABEL[phase] || phase;
    const look = phase === 'challenge' ? 'listening' : phase;
    if (state.face2d && phase !== 'speaking') state.face2d.setState(look === 'paused' ? 'idle' : look);
    if (state.avatar3d) state.avatar3d.setState(look);
    clog.debug('phase', { phase });
  }

  function showNotice(msg, kind, { retry = false } = {}) {
    const el = $('#stage-notice');
    el.textContent = msg;
    el.className = `notice${kind ? ` notice-${kind}` : ''}`;
    if (retry) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'notice-btn';
      btn.innerHTML = '<span class="icon i-mic"></span>Try again';
      btn.addEventListener('click', retryListening);
      el.append(btn);
    }
    el.hidden = false;
  }

  function hideNotice() {
    $('#stage-notice').hidden = true;
  }

  function switchScreen(id) {
    for (const s of document.querySelectorAll('.screen')) s.classList.toggle('is-active', s.id === id);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  // ───────────────────────── Speaking challenges ─────────────────────────
  // talk      – timed monologue: Sophia stays quiet, a timer runs, the recognizer keeps listening (continuous) and the
  //             whole speech is sent at the end with { seconds }. The server decides pass/fail (75% of target time).
  // questions – the child asks Sophia N questions (counted by the server); roleplay – N turns in a scene.

  const TALK_END_SILENCE_AFTER_TARGET_MS = 2500; // target reached + this much quiet → done
  const TALK_END_SILENCE_MS = 7000; // stopped talking for this long → done (even if short)
  const TALK_NO_SPEECH_MS = 15000; // never started → done (server asks to try again)

  function formatTime(sec) {
    const s = Math.max(0, Math.round(sec));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  function startTalkChallenge(ch) {
    state.talkPending = null;
    if (!state.active) return;
    const t = {
      challenge: ch,
      finals: [],
      interim: '',
      startedAt: performance.now(),
      firstSpeechAt: 0,
      lastSpeechAt: 0,
      ended: false,
      rec: null,
      timer: null,
    };
    state.talk = t;
    setPhase('challenge');
    renderChallengeHud(null);
    $('#talk-hud').hidden = false;
    $('#talk-prompt').textContent = ch.prompt;
    $('#talk-target').textContent = formatTime(ch.seconds);
    $('#talk-live').textContent = 'Start talking – Sophia is listening…';
    clog('talk_challenge_start', { day: state.selectedDay, seconds: ch.seconds, prompt: ch.prompt });

    if (SpeechRec && !DEBUG && state.listeningEnabled) {
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        const now = performance.now();
        if (!t.firstSpeechAt) t.firstSpeechAt = now;
        t.lastSpeechAt = now;
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) t.finals.push(r[0].transcript.trim());
          else interim += r[0].transcript;
        }
        t.interim = interim;
        const live = `${t.finals.join(' ')} ${interim}`.trim();
        $('#talk-live').textContent = live.length > 90 ? `…${live.slice(-90)}` : live;
      };
      rec.onerror = (e) => {
        if (e.error !== 'no-speech' && e.error !== 'aborted') clog.warn('talk_rec_error', { error: e.error });
      };
      rec.onend = () => {
        // Chrome stops continuous recognition now and then – keep listening until the challenge ends.
        if (!t.ended && state.talk === t) {
          try {
            rec.start();
          } catch (_) {
            /* already restarting */
          }
        }
      };
      t.rec = rec;
      try {
        rec.start();
      } catch (err) {
        clog.warn('talk_rec_start_failed', { message: err.message });
      }
    }
    t.timer = setInterval(() => tickTalk(t), 250);
  }

  function talkSeconds(t) {
    if (!t.firstSpeechAt) return 0;
    return (t.lastSpeechAt - t.firstSpeechAt) / 1000 + 1; // +1: the first word itself takes time
  }

  function tickTalk(t) {
    if (t.ended || state.talk !== t) return;
    const now = performance.now();
    const target = t.challenge.seconds;
    const speaking = t.firstSpeechAt ? (now - t.firstSpeechAt) / 1000 : 0;
    $('#talk-time').textContent = formatTime(speaking);
    $('#talk-bar').style.width = `${Math.min(100, (speaking / target) * 100)}%`;
    $('#talk-hud').classList.toggle('reached', speaking >= target);
    const silence = t.lastSpeechAt ? now - t.lastSpeechAt : now - t.startedAt;
    if (t.firstSpeechAt && speaking >= target && silence >= TALK_END_SILENCE_AFTER_TARGET_MS) return finishTalk(t, 'target_reached');
    if (t.firstSpeechAt && silence >= TALK_END_SILENCE_MS) return finishTalk(t, 'stopped');
    if (!t.firstSpeechAt && silence >= TALK_NO_SPEECH_MS) return finishTalk(t, 'no_speech');
    if (speaking >= target * 1.6) return finishTalk(t, 'max_time');
  }

  function finishTalk(t, reason, override = null) {
    if (t.ended) return;
    t.ended = true;
    clearInterval(t.timer);
    if (t.rec) {
      try {
        t.rec.abort();
      } catch (_) {
        /* stopped */
      }
    }
    state.talk = null;
    $('#talk-hud').hidden = true;
    const transcript = override ? override.text : `${t.finals.join(' ')} ${t.interim}`.trim();
    const seconds = override ? override.seconds : Math.round(talkSeconds(t));
    clog('talk_challenge_end', { reason, seconds, target: t.challenge.seconds, words: transcript ? transcript.split(/\s+/).length : 0 });
    setPhase('idle');
    sendTurn(transcript, { via: 'talk', talk: { seconds } });
  }

  /** Small status line for question / role-play challenges and results. */
  function renderChallengeHud(result) {
    const el = $('#challenge-chip');
    const ch = state.lessonProgress.challenge;
    if (ch && ch.active && ch.kind !== 'talk') {
      const progress = result && result.progress != null ? result.progress : ch.progress || 0;
      ch.progress = progress;
      el.innerHTML = ch.kind === 'questions'
        ? `<span class="icon i-chat"></span>Ask Sophia questions: <b>${progress} / ${ch.count}</b>`
        : `<span class="icon i-star"></span>Role-play${ch.role ? ` – Sophia is the ${escapeHtml(ch.role)}` : ''}: <b>turn ${progress} / ${ch.turns}</b>`;
      el.hidden = false;
    } else if (result && result.kind === 'talk') {
      el.innerHTML = result.passed
        ? `<span class="icon i-check"></span>Challenge done! You talked for <b>${formatTime(result.seconds)}</b>`
        : `<span class="icon i-repeat"></span>You talked for <b>${formatTime(result.seconds)}</b> – try for ${formatTime(result.target)}`;
      el.hidden = false;
      clearTimeout(state.chipTimer);
      state.chipTimer = setTimeout(() => (el.hidden = true), 6000);
    } else if (result && result.passed) {
      el.innerHTML = '<span class="icon i-check"></span>Challenge done!';
      el.hidden = false;
      clearTimeout(state.chipTimer);
      state.chipTimer = setTimeout(() => (el.hidden = true), 5000);
    } else if (!result) {
      el.hidden = true;
    }
    renderLessonPanel([]);
  }

  // ───────────────────────── Day finished → next day ─────────────────────────

  /** Big call-to-action over the avatar once the day is complete (shown after Sophia finishes talking). */
  function showFinishCard() {
    const l = state.lesson;
    const next = state.plan && state.plan.days[l.day];
    setPhase('done');
    $('#finish-title').textContent = `Day ${l.day} complete!`;
    $('#finish-sub').textContent = next ? `Next: Day ${next.day} – ${next.title}` : 'You finished all 30 days!';
    $('#finish-next').hidden = !next;
    if (next) $('#finish-next-label').textContent = `Go to Day ${next.day}`;
    $('#finish-card').hidden = false;
    clog('finish_card_shown', { day: l.day, next: next && next.day });
    setTimeout(() => (next ? $('#finish-next') : $('#finish-plan')).focus(), 50);
  }

  function hideFinishCard() {
    $('#finish-card').hidden = true;
  }

  // ───────────────────────── Repeat after correction ─────────────────────────
  // The server decides (server/repeat.js) whether the child repeated the corrected sentence; until then
  // `repeatTarget` stays set, Sophia keeps asking, and the day cannot complete. This card shows the sentence.

  function renderRepeatCard(result) {
    const card = $('#repeat-card');
    const rep = state.lessonProgress.repeat;
    clearTimeout(state.repeatHideTimer);
    if (result && result.match && !rep) {
      // Just repeated correctly: celebrate on the card, then hide it.
      card.classList.remove('retry');
      card.classList.add('success');
      $('#repeat-icon').className = 'icon i-check';
      $('#repeat-label').textContent = 'You said it! Great job!';
      card.hidden = false;
      // After the short celebration, show what Sophia asks for next (if anything).
      state.repeatHideTimer = setTimeout(showSayOrHide, 1800);
      return;
    }
    if (!rep) {
      showSayOrHide();
      return;
    }
    card.classList.remove('success', 'say');
    $('#repeat-icon').className = 'icon i-repeat';
    $('#repeat-label').textContent = rep.attempts ? 'Almost! Try again – say:' : 'Your turn! Say it:';
    $('#repeat-text').textContent = rep.target;
    const tries = $('#repeat-tries');
    tries.textContent = '';
    for (let i = 0; i < Math.max(3, rep.attempts + 1); i++) {
      const dot = document.createElement('i');
      if (i < rep.attempts) dot.className = 'used';
      tries.append(dot);
    }
    card.hidden = false;
    if (result && !result.match) {
      card.classList.remove('retry');
      void card.offsetWidth; // restart the shake animation
      card.classList.add('retry');
    }
  }

  /** Non-gated "Say:" card – the words Sophia asked the child to say, kept on screen to read while speaking. */
  function showSayOrHide() {
    const card = $('#repeat-card');
    const say = state.lessonProgress.say;
    if (!say || state.lessonProgress.repeat) {
      if (!state.lessonProgress.repeat) card.hidden = true;
      return;
    }
    card.classList.remove('success', 'retry');
    card.classList.add('say');
    $('#repeat-icon').className = 'icon i-mic';
    $('#repeat-label').textContent = 'Your turn! Say:';
    $('#repeat-text').textContent = say;
    $('#repeat-tries').textContent = '';
    card.hidden = false;
  }

  function logRepeat(before, data) {
    const r = data.repeatResult;
    if (before && r && r.match) clog('repeat_done', { sentence: before.target, score: r.score, attempts: (before.attempts || 0) + 1 });
    else if (before && r) clog('repeat_retry', { sentence: before.target, score: r.score, threshold: r.threshold, attempt: data.repeatAttempts });
    if (data.repeatTarget && (!before || before.target !== data.repeatTarget)) clog('repeat_requested', { sentence: data.repeatTarget });
  }

  // ───────────────────────── Account (server mode) ─────────────────────────
  async function renderAccount() {
    try {
      const me = await fetch('/api/me').then((r) => r.json());
      if (me.setupLocked) $('#change-brain').hidden = true; // SETUP_LOCKED: the brain is fixed on this server
      if (!me.authEnabled || !me.user) return;
      const box = $('#account');
      box.innerHTML = `${me.user.picture ? `<img src="${escapeHtml(me.user.picture)}" alt="" referrerpolicy="no-referrer" />` : ''}<span>${escapeHtml(me.user.name || me.user.email)}</span><button id="logout-btn" class="link-btn" type="button">Sign out</button>`;
      box.hidden = false;
      $('#change-brain').hidden = !me.user.isAdmin || Boolean(me.setupLocked);
      $('#logout-btn').addEventListener('click', async () => {
        clog('logout', {});
        await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
        location.href = '/login.html';
      });
    } catch (_) {
      /* home mode */
    }
  }

  // ───────────────────────── Wiring ─────────────────────────

  buildAgeGrid();
  $('#start-btn').addEventListener('click', startSession);
  $('#back-btn').addEventListener('click', () => endSession('back_to_plan'));
  $('#finish-next').addEventListener('click', () => {
    clog('next_day_clicked', { from: state.selectedDay, to: state.selectedDay + 1, via: 'finish_card' });
    if (state.selectedDay < 30) beginLesson(state.selectedDay + 1);
  });
  $('#finish-plan').addEventListener('click', () => endSession('finish_card_plan'));
  $('#next-day-btn').addEventListener('click', () => {
    const next = state.selectedDay + 1;
    if (next > 30) return;
    clog('next_day_clicked', { from: state.selectedDay, to: next });
    beginLesson(next);
  });
  // Voice only – no typing in the UI. For automated testing, ?debug=1 exposes sunnySay("text") to simulate speech.
  if (DEBUG) {
    window.sunnySay = (text, seconds) => {
      if (state.talk) {
        // simulated timed talk: ~1.8 words per second unless seconds are given
        const words = String(text).split(/\s+/).length;
        return finishTalk(state.talk, 'debug', { text: String(text), seconds: seconds != null ? seconds : Math.round(words / 1.8) });
      }
      return handleUserText(String(text), null, 'debug');
    };
    clog.warn('debug_mode', {});
  }
  if ('speechSynthesis' in window) {
    window.speechSynthesis.addEventListener('voiceschanged', () => {
      if (!state.browserVoice) pickBrowserVoice();
    });
  }
  window.addEventListener('pagehide', () => endSession('page_hide'));

  if (PREVIEW) {
    const banner = document.createElement('div');
    banner.className = 'preview-banner';
    banner.innerHTML = '<span class="icon i-lock"></span>Preview mode – all days open, progress is not saved';
    document.body.append(banner);
    clog.warn('preview_mode', {});
  }

  // Wait for progress too: in server mode it is loaded from the account's database copy.
  Promise.all([loadProfiles(), Progress.ready]).then(() => {
    renderAccount();
    const savedAge = Number(localStorage.getItem('sunny.age'));
    if (savedAge >= MIN_AGE && savedAge <= MAX_AGE) selectAge(savedAge, 'restored');
  });
  checkHealth();
})();
