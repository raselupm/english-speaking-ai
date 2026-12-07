/**
 * Lesson engine: the whole conversation loop from the old public/js/app.js, without React.
 * Owns timers, speech, recognition, the talk challenge and progress saves. The React view subscribes with
 * subscribe(fn) and gets an immutable snapshot (`view`) after every change.
 *
 * Phases: idle | listening | thinking | speaking | paused | challenge | done (same meanings as the old setPhase).
 * The recognizer is off while Sophia speaks. A day completes only through the server/progress rules.
 */
import { api } from '../lib/api.js';
import { clog } from '../lib/clog.js';
import { Progress } from '../lib/progress.js';
import { sendChat } from '../lib/chat.js';
import {
  CAPTION_STYLE_KEY, DEBUG as URL_DEBUG, PREVIEW as URL_PREVIEW, BROWSER_VOICE_ONLY, KOKORO_VOICE, FORCED_CAPTION_STYLE,
  CAPTION_STYLES, VOICE_SPEED, TALK_END_SILENCE_AFTER_TARGET_MS, TALK_END_SILENCE_MS, TALK_NO_SPEECH_MS,
} from './config.js';
import { SpeechRec, formatTime, splitForStreaming, estimateWordMs, tailForCaption } from './speech.js';
import { createPlayer, pickBrowserVoice } from './tts.js';

export class LessonEngine {
  /**
   * @param {object} o
   * @param {number} o.age
   * @param {string} o.bandId
   * @param {number} o.day
   * @param {object} o.plan          curriculum response ({ days, profile })
   * @param {AudioContext} o.audioCtx
   * @param {boolean} [o.preview]
   * @param {boolean} [o.debug]
   * @param {() => void} [o.onWord]  called on each spoken word (orb bump)
   */
  constructor(o) {
    this.o = o;
    this.preview = Boolean(o.preview) || URL_PREVIEW;
    this.debug = Boolean(o.debug) || URL_DEBUG;
    this.plan = o.plan;
    this.bandId = o.bandId;
    this.age = o.age;
    this.ctx = o.audioCtx;
    this.day = o.day;
    this.active = false;
    this.disposed = false;
    this.phase = 'idle';
    this.listeners = new Set();
    this.speakToken = 0;
    this.ttsFailures = 0;
    this.playing = [];
    this.recognition = null;
    this.recognizing = false;
    this.gotFinal = false;
    this.recErrorStreak = 0;
    this.listeningEnabled = true;
    this.dayFinished = false;
    this.talkPending = null;
    this.talk = null; // running timed talk (timing state, not the view)
    this.browserVoice = null;
    this.isBrave = false;
    this.captionDurations = [];
    this.captionTimer = null;
    this.timers = new Set();
    this.history = [];
    this.lp = null;
    this.sessionId = null;
    this.lesson = plan0(this.plan, this.day);
    this.utteranceId = 0;
    this.cardKey = 0;
    this.toastId = 0;
    this.view = {
      day: this.day,
      lesson: this.lesson,
      lp: null,
      fresh: [],
      phase: 'idle',
      ai: { id: 0, thinking: true, words: [], pos: -1, dur: 0, revealed: false },
      child: { text: '', interim: false },
      talk: null,
      finish: null,
      chip: null,
      repeat: null,
      notice: null,
      confetti: null,
      captionStyle: CAPTION_STYLES[0],
    };
  }

  // ───────────────────────── view plumbing ─────────────────────────

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  set(patch) {
    if (this.disposed) return;
    this.view = { ...this.view, ...patch };
    for (const fn of this.listeners) fn(this.view);
  }

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  clearLater(id) {
    if (id == null) return;
    clearTimeout(id);
    this.timers.delete(id);
  }

  setPhase(phase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.set({ phase });
    clog.debug('phase', { phase });
  }

  // ───────────────────────── lifecycle ─────────────────────────

  /** Start (or restart) the lesson for this.day. Call once after the audio context and mic are ready. */
  start() {
    this.active = true;
    this.disposed = false;
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    this.warmUpBrowserSpeech();
    if (navigator.brave && typeof navigator.brave.isBrave === 'function') {
      navigator.brave.isBrave().then((v) => {
        this.isBrave = Boolean(v);
        if (this.isBrave) clog.warn('browser_brave_detected', { note: 'Web Speech recognition is blocked in Brave' });
      }).catch(() => {});
    }
    if (!SpeechRec) {
      clog.warn('speech_recognition_unsupported', {});
      this.showNotice('Sophia listens with your voice, which works in Chrome or Edge. Please open Sophia in one of those browsers.', 'warn');
    }
    if (this.debug) {
      window.sunnySay = (text, seconds) => {
        if (this.talk) {
          // simulated timed talk: ~1.8 words per second unless seconds are given
          const words = String(text).split(/\s+/).length;
          return this.finishTalk(this.talk, 'debug', { text: String(text), seconds: seconds != null ? seconds : Math.round(words / 1.8) });
        }
        return this.handleUserText(String(text), null, 'debug');
      };
      clog.warn('debug_mode', {});
    }
    if ('speechSynthesis' in window) {
      this.onVoices = () => {
        if (!this.browserVoice) this.browserVoice = pickBrowserVoice(null);
      };
      window.speechSynthesis.addEventListener('voiceschanged', this.onVoices);
    }
    this.beginLesson(this.day);
  }

  /** Stop everything (Back button, leaving the page, unmount). Does not stop the mic tracks (the caller owns them). */
  end(reason) {
    if (!this.active) return;
    this.stopTalk();
    this.cancelSpeech();
    this.stopListening();
    clog('session_end', { reason, day: this.day, turns: this.lp ? this.lp.turns : 0, completed: this.lp ? this.lp.completed : false });
    this.active = false;
    this.setPhase('idle');
    clog.flush();
  }

  dispose() {
    this.end('unmount');
    this.disposed = true;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    if (this.recognition) {
      try { this.recognition.abort(); } catch (_) { /* gone */ }
      this.recognition = null;
    }
    if ('speechSynthesis' in window && this.onVoices) window.speechSynthesis.removeEventListener('voiceschanged', this.onVoices);
    if (this.debug && window.sunnySay) delete window.sunnySay;
    this.listeners.clear();
  }

  nextDay() {
    const next = this.day + 1;
    if (next > 30) return;
    clog('next_day_clicked', { from: this.day, to: next });
    this.beginLesson(next);
  }

  // ───────────────────────── lesson start ─────────────────────────

  async beginLesson(day) {
    this.stopTalk();
    this.cancelSpeech();
    this.stopListening();
    this.day = day;
    this.lesson = plan0(this.plan, day);
    const saved = this.preview ? { completed: false, wordsUsed: [], turns: 0 } : Progress.getDay(this.bandId, day);
    this.lp = {
      wordsUsed: saved.wordsUsed,
      turns: saved.turns || 0,
      completed: Boolean(saved.completed),
      repeat: saved.repeat && saved.repeat.target ? saved.repeat : null, // a pending "say it again" survives a reload
      say: null, // current "Say:" phrase (not persisted; the greeting starts fresh)
      challengesDone: saved.challengesDone || 0,
      challenge: null,
    };
    this.talkPending = null;
    this.sessionId = crypto.randomUUID();
    clog.setSession(this.sessionId);
    this.history = [];
    this.dayFinished = false;
    this.clearLater(this.chipTimer);
    this.clearLater(this.repeatHideTimer);
    this.listeningEnabled = true;
    this.recErrorStreak = 0;
    this.pickCaptionStyle();
    this.set({ day, lesson: this.lesson, finish: null, talk: null, chip: null, notice: this.view.notice, confetti: null });
    this.renderLessonPanel([]);
    this.renderRepeatCard(null);
    this.setPhase('thinking');
    this.showAiThinking();
    clog('lesson_start', { day, title: this.lesson.title, resumed: saved.turns > 0, completed: saved.completed });

    try {
      const data = await api('/api/start', {
        sessionId: this.sessionId,
        age: this.age,
        day,
        complete: this.lp.completed,
      });
      if (!this.active) return;
      this.addHistory('assistant', data.reply);
      this.speak(data.reply);
    } catch (err) {
      clog.error('start_failed', { message: err.message });
      if (this.active) this.speak(`Hi! I'm Sophia. Today is Day ${day}: ${this.lesson.title}. Are you ready?`);
    }
  }

  renderLessonPanel(fresh) {
    this.set({ lp: { ...this.lp }, fresh });
  }

  addHistory(role, text) {
    this.history.push({ role, text });
    if (this.history.length > 40) this.history.splice(0, this.history.length - 40);
  }

  // ───────────────────────── child turns ─────────────────────────

  handleUserText(text, confidence, via) {
    return this.sendTurn(text, { confidence, via });
  }

  /** Send one child turn (speech, or a finished timed talk when `talk` = { seconds }). */
  async sendTurn(text, { confidence = null, via = 'voice', talk = null } = {}) {
    if (!this.active || this.phase === 'thinking') return;
    this.setPhase('thinking');
    this.stopListening();
    this.cancelSpeech();
    this.set({ child: { text: talk ? `(talked for ${formatTime(talk.seconds)}) ${text}` : text, interim: false } });
    this.showAiThinking();

    const history = this.history.slice();
    this.addHistory('user', text);
    const t0 = performance.now();
    const lp = this.lp;
    clog('child_said', { text, confidence, via, day: this.day, turn: lp.turns + 1 });

    try {
      const data = await sendChat({
        sessionId: this.sessionId,
        age: this.age,
        day: this.day,
        wordsUsed: lp.wordsUsed,
        turns: lp.turns,
        complete: lp.completed,
        dayFinished: this.dayFinished,
        repeatTarget: lp.repeat ? lp.repeat.target : null,
        repeatAttempts: lp.repeat ? lp.repeat.attempts : 0,
        challengesDone: lp.challengesDone,
        challenge: lp.challenge && lp.challenge.active ? { index: lp.challenge.index, active: true, progress: lp.challenge.progress || 0 } : null,
        challengeTalk: talk,
        history,
        text,
        confidence,
      });
      if (!this.active) return;
      clog('reply_received', { source: data.source, clientMs: Math.round(performance.now() - t0), serverMs: data.ms, newWords: data.newWords });

      lp.wordsUsed = data.wordsUsed || lp.wordsUsed;
      lp.turns = data.turns || lp.turns + 1;
      lp.completed = Boolean(data.lessonComplete);
      const hadRepeat = lp.repeat;
      lp.repeat = data.repeatTarget ? { target: data.repeatTarget, attempts: data.repeatAttempts || 0 } : null;
      lp.say = data.sayTarget || null; // words Sophia asked for: stay on screen until the child answers
      if (lp.say) clog('say_prompt', { phrase: lp.say });
      if (data.challengeResult) clog('challenge_result', { day: this.day, ...data.challengeResult });
      lp.challengesDone = data.challengesDone != null ? data.challengesDone : lp.challengesDone;
      lp.challenge = data.challengeStart ? { ...data.challengeStart, active: true, progress: 0 } : data.challenge || null;
      this.talkPending = data.challengeStart && data.challengeStart.kind === 'talk' ? lp.challenge : null;
      if (data.challengeStart) clog('challenge_started', { day: this.day, ...data.challengeStart });
      if (!this.preview) {
        Progress.updateDay(this.bandId, this.day, {
          wordsUsed: lp.wordsUsed, turns: lp.turns, completed: lp.completed, repeat: lp.repeat, challengesDone: lp.challengesDone,
        });
      }
      this.renderChallengeHud(data.challengeResult);
      this.logRepeat(hadRepeat, data);
      this.renderRepeatCard(data.repeatResult);
      this.renderLessonPanel(data.newWords || []);
      if (data.newWords && data.newWords.length) clog('words_learned', { day: this.day, words: data.newWords, total: lp.wordsUsed.length });
      if (data.dayFinished) {
        this.dayFinished = true;
        this.stopListening();
      }
      if (data.justCompleted) this.celebrate();

      if (data.source === 'offline') {
        this.showNotice("Sophia's AI brain is offline right now, so Sophia is doing simple practice.", 'warn');
      } else {
        this.hideNotice();
      }
      this.addHistory('assistant', data.reply);
      this.speak(data.reply);
    } catch (err) {
      clog.error('chat_failed', { message: err.message });
      if (this.active) this.speak("Oops, I didn't catch that. Can you say it again?");
    }
  }

  celebrate() {
    clog('lesson_completed', { day: this.day, turns: this.lp.turns, words: this.lp.wordsUsed });
    const colors = ['#18181b', '#52525b', '#a1a1aa', '#d4d4d8'];
    const pieces = Array.from({ length: 80 }, (_, i) => ({
      key: i,
      left: `${Math.random() * 100}%`,
      color: colors[i % colors.length],
      duration: `${(1.8 + Math.random() * 1.8).toFixed(2)}s`,
      delay: `${(Math.random() * 0.6).toFixed(2)}s`,
    }));
    this.set({ confetti: pieces });
    this.clearLater(this.confettiTimer);
    this.confettiTimer = this.later(() => this.set({ confetti: null }), 4500);
  }

  // ───────────────────────── listening ─────────────────────────

  createRecognition() {
    const rec = new SpeechRec();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.recognizing = true;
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
      this.recErrorStreak = 0;
      if (interim && this.phase === 'listening') this.set({ child: { text: interim, interim: true } });
      if (final.trim()) {
        this.gotFinal = true;
        this.handleUserText(final.trim(), confidence, 'voice');
      }
    };

    rec.onerror = (e) => {
      const benign = e.error === 'no-speech' || e.error === 'aborted';
      (benign ? clog.debug : clog.warn)('rec_error', { error: e.error, message: e.message });
      if (benign) return;
      this.recErrorStreak++;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.disableListening('not_allowed');
        this.showNotice('Sophia cannot hear you. Please allow the microphone for this site, then press Try again.', 'error', { retry: true });
      } else if (e.error === 'network') {
        // Brave ships webkitSpeechRecognition but blocks Google's speech service, so it is always "network".
        this.disableListening('network');
        clog.warn('rec_network_error', { isBrave: this.isBrave, online: navigator.onLine });
        this.showNotice(
          this.isBrave
            ? 'Brave blocks voice listening. Please open Sophia in Chrome or Edge.'
            : navigator.onLine
              ? "This browser's voice service is not responding. Press Try again, or open Sophia in Chrome or Edge."
              : 'Voice listening needs an internet connection. Connect, then press Try again.',
          'warn',
          { retry: !this.isBrave },
        );
      } else if (e.error === 'audio-capture') {
        this.showNotice('No microphone sound. Check that your microphone is plugged in.', 'warn');
      }
      if (this.recErrorStreak >= 3 && this.listeningEnabled) {
        this.disableListening('error_streak');
        clog.error('rec_disabled_after_errors', { lastError: e.error });
        this.showNotice('Sophia is having trouble hearing you. Check the microphone, then press Try again.', 'warn', { retry: true });
      }
    };

    rec.onend = () => {
      this.recognizing = false;
      clog.debug('rec_end', { gotFinal: this.gotFinal, phase: this.phase });
      // Kids pause a lot: keep listening until we have a final result.
      if (this.active && this.phase === 'listening' && this.listeningEnabled && !this.gotFinal) {
        this.later(() => this.startListening(), 250);
      }
    };
    return rec;
  }

  startListening() {
    if (!this.active) return;
    if (this.dayFinished) {
      this.setPhase('done'); // the day is over; the child moves on with the Next day button
      return;
    }
    if (!this.listeningEnabled) {
      this.setPhase('paused');
      return;
    }
    this.setPhase('listening');
    if (!SpeechRec || this.debug) return; // in debug mode speech comes from window.sunnySay()
    if (!this.recognition) this.recognition = this.createRecognition();
    if (this.recognizing) return;
    this.gotFinal = false;
    try {
      this.recognition.start();
    } catch (err) {
      clog.warn('rec_start_failed', { message: err.message });
    }
  }

  stopListening() {
    if (this.recognition && this.recognizing) {
      try { this.recognition.abort(); } catch (_) { /* already stopped */ }
    }
  }

  /** Voice-only app: listening is always on unless an error switches it off. "Try again" switches it back on. */
  disableListening(reason) {
    this.listeningEnabled = false;
    this.stopListening();
    this.setPhase('paused');
    clog.warn('listening_disabled', { reason });
  }

  retryListening() {
    clog('listening_retry', {});
    this.listeningEnabled = true;
    this.recErrorStreak = 0;
    this.hideNotice();
    if (this.phase === 'paused' || this.phase === 'listening') this.startListening();
  }

  // ───────────────────────── speaking ─────────────────────────

  /** Speak a reply: Kokoro voice first, browser voice if the TTS service is down. */
  async speak(text) {
    const token = ++this.speakToken;
    this.renderAiCaption(text.split(/\s+/).filter(Boolean));
    if (this.ttsFailures < 2 && !BROWSER_VOICE_ONLY && this.ctx) {
      const ok = await this.speakKokoro(text, token);
      if (ok || token !== this.speakToken) return;
    }
    this.speakBrowser(text, token);
  }

  voiceSpeed() {
    return VOICE_SPEED[this.bandId] || 0.95;
  }

  /** Returns false if the TTS service failed before anything was spoken (caller falls back to the browser voice). */
  async speakKokoro(text, token) {
    const parts = splitForStreaming(text);
    const t0 = performance.now();
    const done = this.makeFinisher(token, 'kokoro');
    let spokeAnything = false;
    const opts = { speed: this.voiceSpeed(), voice: KOKORO_VOICE };
    // Sequential synthesis chain (the TTS server has one worker), consumed in order.
    const pending = [];
    let chain = Promise.resolve();
    for (const p of parts) {
      chain = chain.then(() => api('/api/tts', { text: p, ...opts }));
      pending.push(chain);
      chain = chain.catch(() => {});
    }

    const onStart = () => {
      if (token !== this.speakToken || this.phase === 'speaking') return;
      this.setPhase('speaking');
      clog('sunny_said', { text, engine: 'kokoro', firstAudioMs: Math.round(performance.now() - t0), parts: parts.length });
    };
    const player = createPlayer(this.ctx, {
      isCurrent: () => token === this.speakToken,
      onStart,
      onWord: (idx) => {
        this.highlightWord(idx);
        this.pulse();
      },
      track: (src) => this.playing.push(src),
    });

    for (let i = 0; i < pending.length; i++) {
      let segments;
      try {
        ({ segments } = await pending[i]);
      } catch (err) {
        this.ttsFailures++;
        clog.warn('tts_failed_part', { part: i, of: pending.length, message: err.message, failures: this.ttsFailures });
        if (!spokeAnything) return false;
        break; // keep what was already spoken; skip the rest
      }
      if (token !== this.speakToken) return true;
      this.ttsFailures = 0;
      if (!spokeAnything) {
        // If audio never starts (suspended audio context, decode error), don't leave the child waiting.
        this.later(() => {
          if (token === this.speakToken && this.phase !== 'speaking') {
            clog.warn('speak_watchdog', { engine: 'kokoro' });
            done('watchdog');
          }
        }, 8000);
      }
      spokeAnything = true;
      this.addCaptionDurations(segments);
      await player.enqueue(segments);
    }
    if (token !== this.speakToken) return true;
    clog.debug('tts_all_parts', { ms: Math.round(performance.now() - t0), parts: parts.length });
    player.finish(() => done('end'));
    return true;
  }

  makeFinisher(token, engine) {
    let finished = false;
    return (reason) => {
      if (finished || token !== this.speakToken) return;
      finished = true;
      this.stopCaptionTimer();
      this.revealCaption();
      clog.debug('speak_end', { reason, engine });
      this.later(() => {
        if (token !== this.speakToken) return;
        // Day finished: no more listening or questions. Invite the child to the next day instead.
        if (this.dayFinished) this.showFinishCard();
        else if (this.talkPending) this.startTalkChallenge(this.talkPending);
        else this.startListening();
      }, 300);
    };
  }

  warmUpBrowserSpeech() {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }

  speakBrowser(text, token) {
    const done = this.makeFinisher(token, 'browser');
    if (!('speechSynthesis' in window)) {
      clog.warn('speech_synthesis_unsupported', {});
      this.later(() => done('no_tts'), 1500);
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = (this.browserVoice = pickBrowserVoice(this.browserVoice)) || null;
    if (voice) u.voice = voice;
    u.lang = (voice && voice.lang) || 'en-US';
    u.rate = this.voiceSpeed();
    u.pitch = 1.05;
    this.utterance = u; // keep a reference: Chrome may GC it and never fire onend
    let boundarySeen = false;
    let started = false;
    u.onstart = () => {
      if (token !== this.speakToken) return;
      started = true;
      this.setPhase('speaking');
      this.startCaptionTimer(u.rate, () => boundarySeen);
      clog('sunny_said', { text, engine: 'browser', voice: voice && voice.name });
    };
    u.onboundary = (e) => {
      if (token !== this.speakToken || (e.name && e.name !== 'word')) return;
      boundarySeen = true;
      const before = text.slice(0, e.charIndex).trim();
      this.highlightWord(before ? before.split(/\s+/).length : 0);
      this.pulse();
    };
    u.onend = () => done('end');
    u.onerror = (e) => {
      if (e.error !== 'interrupted' && e.error !== 'canceled') clog.warn('speak_error', { error: e.error });
      done('error');
    };
    synth.speak(u);
    this.later(() => {
      if (!started && token === this.speakToken && !synth.speaking) {
        clog.warn('speak_watchdog', { engine: 'browser' });
        done('watchdog');
      }
    }, 4000);
  }

  cancelSpeech() {
    this.speakToken++;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    for (const src of this.playing) {
      try { src.stop(); } catch (_) { /* already stopped */ }
    }
    this.playing = [];
    this.stopCaptionTimer();
  }

  /** Small bump of the orb on each spoken word. */
  pulse() {
    if (this.phase === 'speaking' && this.o.onWord) this.o.onWord();
  }

  // ───────────────────────── captions ─────────────────────────

  pickCaptionStyle() {
    let last = null;
    try { last = localStorage.getItem(CAPTION_STYLE_KEY); } catch (_) { /* blocked */ }
    const options = CAPTION_STYLES.filter((s) => s !== last);
    const style = CAPTION_STYLES.includes(FORCED_CAPTION_STYLE) ? FORCED_CAPTION_STYLE : options[Math.floor(Math.random() * options.length)];
    try { localStorage.setItem(CAPTION_STYLE_KEY, style); } catch (_) { /* blocked */ }
    this.set({ captionStyle: style });
    clog('caption_style', { style });
    return style;
  }

  renderAiCaption(words) {
    this.captionDurations = [];
    this.utteranceId++;
    this.set({ ai: { id: this.utteranceId, thinking: false, words, pos: -1, dur: 0, revealed: false } });
  }

  showAiThinking() {
    this.set({ ai: { id: this.view.ai.id, thinking: true, words: [], pos: -1, dur: 0, revealed: false } });
  }

  /** Record real word durations (ms) as Kokoro segments arrive, in word order. */
  addCaptionDurations(segments) {
    for (const seg of segments) {
      seg.words.forEach((w, j) => {
        if (w.length) this.captionDurations.push(seg.wdurations[j]);
      });
    }
  }

  highlightWord(i) {
    const ai = this.view.ai;
    if (i < 0 || i >= ai.words.length || i === ai.pos) return;
    const ms = this.captionDurations[i] || estimateWordMs(ai.words[i]);
    this.set({ ai: { ...ai, pos: i, dur: Math.max(120, Math.min(1500, ms)) } });
  }

  /** Speech ended: finish the current line; don't jump to later lines. */
  revealCaption() {
    const ai = this.view.ai;
    if (!ai.words.length) return;
    this.set({ ai: { ...ai, pos: ai.words.length - 1, revealed: true } });
  }

  /** Fallback word highlighter for browser voices that don't emit boundary events. */
  startCaptionTimer(rate, hasBoundary) {
    this.stopCaptionTimer();
    const msPerWord = 60000 / (160 * rate);
    this.captionTimer = setInterval(() => {
      if (hasBoundary()) return;
      const ai = this.view.ai;
      if (ai.pos < ai.words.length - 1) {
        this.highlightWord(ai.pos + 1);
        this.pulse();
      }
    }, msPerWord);
  }

  stopCaptionTimer() {
    clearInterval(this.captionTimer);
    this.captionTimer = null;
  }

  // ───────────────────────── notices ─────────────────────────

  showNotice(msg, kind, { retry = false } = {}) {
    this.set({ notice: { id: ++this.toastId, msg, kind: kind || 'info', retry } });
  }

  hideNotice() {
    if (this.view.notice) this.set({ notice: null });
  }

  // ───────────────────────── talk challenge ─────────────────────────
  // talk: timed monologue. Sophia stays quiet, a timer runs, the recognizer keeps listening (continuous), and the
  // whole speech is sent at the end with { seconds }. The server decides pass/fail.

  startTalkChallenge(ch) {
    this.talkPending = null;
    if (!this.active) return;
    const t = {
      challenge: ch, finals: [], interim: '', startedAt: performance.now(),
      firstSpeechAt: 0, lastSpeechAt: 0, ended: false, rec: null, timer: null,
    };
    this.talk = t;
    this.setPhase('challenge');
    this.renderChallengeHud(null);
    this.set({ talk: { prompt: ch.prompt, target: formatTime(ch.seconds), targetSec: ch.seconds, sec: 0, time: '0:00', pct: 0, reached: false, live: 'Start talking. Sophia is listening…' } });
    clog('talk_challenge_start', { day: this.day, seconds: ch.seconds, prompt: ch.prompt });

    if (SpeechRec && !this.debug && this.listeningEnabled) {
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
        this.set({ talk: { ...this.view.talk, live: live.length > 90 ? `…${live.slice(-90)}` : live } });
      };
      rec.onerror = (e) => {
        if (e.error !== 'no-speech' && e.error !== 'aborted') clog.warn('talk_rec_error', { error: e.error });
      };
      rec.onend = () => {
        // Chrome stops continuous recognition now and then. Keep listening until the challenge ends.
        if (!t.ended && this.talk === t) {
          try { rec.start(); } catch (_) { /* already restarting */ }
        }
      };
      t.rec = rec;
      try {
        rec.start();
      } catch (err) {
        clog.warn('talk_rec_start_failed', { message: err.message });
      }
    }
    t.timer = setInterval(() => this.tickTalk(t), 250);
  }

  talkSeconds(t) {
    if (!t.firstSpeechAt) return 0;
    return (t.lastSpeechAt - t.firstSpeechAt) / 1000 + 1; // +1: the first word itself takes time
  }

  tickTalk(t) {
    if (t.ended || this.talk !== t) return;
    const now = performance.now();
    const target = t.challenge.seconds;
    const speaking = t.firstSpeechAt ? (now - t.firstSpeechAt) / 1000 : 0;
    this.set({
      talk: {
        ...this.view.talk,
        sec: speaking,
        time: formatTime(speaking),
        pct: Math.min(100, (speaking / target) * 100),
        reached: speaking >= target,
      },
    });
    const silence = t.lastSpeechAt ? now - t.lastSpeechAt : now - t.startedAt;
    if (t.firstSpeechAt && speaking >= target && silence >= TALK_END_SILENCE_AFTER_TARGET_MS) return this.finishTalk(t, 'target_reached');
    if (t.firstSpeechAt && silence >= TALK_END_SILENCE_MS) return this.finishTalk(t, 'stopped');
    if (!t.firstSpeechAt && silence >= TALK_NO_SPEECH_MS) return this.finishTalk(t, 'no_speech');
    if (speaking >= target * 1.6) return this.finishTalk(t, 'max_time');
  }

  stopTalk() {
    const t = this.talk;
    if (!t) return;
    t.ended = true;
    clearInterval(t.timer);
    if (t.rec) {
      try { t.rec.abort(); } catch (_) { /* stopped */ }
    }
    this.talk = null;
    this.set({ talk: null });
  }

  finishTalk(t, reason, override = null) {
    if (t.ended) return;
    t.ended = true;
    clearInterval(t.timer);
    if (t.rec) {
      try { t.rec.abort(); } catch (_) { /* stopped */ }
    }
    this.talk = null;
    this.set({ talk: null });
    const transcript = override ? override.text : `${t.finals.join(' ')} ${t.interim}`.trim();
    const seconds = override ? override.seconds : Math.round(this.talkSeconds(t));
    clog('talk_challenge_end', { reason, seconds, target: t.challenge.seconds, words: transcript ? transcript.split(/\s+/).length : 0 });
    this.setPhase('idle');
    this.sendTurn(transcript, { via: 'talk', talk: { seconds } });
  }

  /** Small status chip for question / role-play challenges and results. */
  renderChallengeHud(result) {
    const ch = this.lp.challenge;
    const chip = this.view.chip;
    if (ch && ch.active && ch.kind !== 'talk') {
      const progress = result && result.progress != null ? result.progress : ch.progress || 0;
      ch.progress = progress;
      const next = ch.kind === 'questions'
        ? { icon: 'chat', text: 'Ask Sophia questions: ', bold: `${progress} / ${ch.count}` }
        : { icon: 'star', text: `Role-play${ch.role ? ` – Sophia is the ${ch.role}` : ''}: turn `, bold: `${progress} / ${ch.turns}` };
      this.set({ chip: next });
    } else if (result && result.kind === 'talk') {
      const next = result.passed
        ? { icon: 'check', text: 'Challenge done! You talked for ', bold: formatTime(result.seconds) }
        : { icon: 'repeat', text: 'You talked for ', bold: formatTime(result.seconds), after: ` – try for ${formatTime(result.target)}` };
      this.set({ chip: next });
      this.clearLater(this.chipTimer);
      this.chipTimer = this.later(() => this.set({ chip: null }), 6000);
    } else if (result && result.passed) {
      this.set({ chip: { icon: 'check', text: 'Challenge done!' } });
      this.clearLater(this.chipTimer);
      this.chipTimer = this.later(() => this.set({ chip: null }), 5000);
    } else if (!result) {
      if (chip) this.set({ chip: null });
    }
    this.renderLessonPanel([]);
  }

  // ───────────────────────── finish card ─────────────────────────

  showFinishCard() {
    const l = this.lesson;
    const next = this.plan && this.plan.days[l.day];
    this.setPhase('done');
    this.set({
      finish: {
        title: `Day ${l.day} complete!`,
        sub: next ? `Next: Day ${next.day} – ${next.title}` : 'You finished all 30 days!',
        next: next ? { day: next.day } : null,
      },
    });
    clog('finish_card_shown', { day: l.day, next: next && next.day });
  }

  // ───────────────────────── repeat / say card ─────────────────────────
  // The server decides whether the child repeated the corrected sentence. Until then `repeat` stays set, Sophia
  // keeps asking, and the day cannot complete. This card shows the sentence.

  renderRepeatCard(result) {
    const rep = this.lp.repeat;
    this.clearLater(this.repeatHideTimer);
    if (result && result.match && !rep) {
      // Just repeated correctly: celebrate on the card, then show what Sophia asks for next (if anything).
      this.set({ repeat: { variant: 'success', key: ++this.cardKey, label: 'You said it! Great job!', text: '' } });
      this.repeatHideTimer = this.later(() => this.showSayOrHide(), 1800);
      return;
    }
    if (!rep) {
      this.showSayOrHide();
      return;
    }
    this.set({
      repeat: {
        variant: 'repeat',
        key: result && !result.match ? ++this.cardKey : this.view.repeat && this.view.repeat.variant === 'repeat' ? this.view.repeat.key : ++this.cardKey,
        label: rep.attempts ? 'Almost! Try again – say:' : 'Your turn! Say it:',
        text: rep.target,
        attempts: rep.attempts,
        retry: Boolean(result && !result.match),
      },
    });
  }

  /** Non-gated "Say:" card: the words Sophia asked the child to say. */
  showSayOrHide() {
    const say = this.lp.say;
    if (!say || this.lp.repeat) {
      if (!this.lp.repeat) this.set({ repeat: null });
      return;
    }
    this.set({ repeat: { variant: 'say', key: ++this.cardKey, label: 'Your turn! Say:', text: say } });
  }

  logRepeat(before, data) {
    const r = data.repeatResult;
    if (before && r && r.match) clog('repeat_done', { sentence: before.target, score: r.score, attempts: (before.attempts || 0) + 1 });
    else if (before && r) clog('repeat_retry', { sentence: before.target, score: r.score, threshold: r.threshold, attempt: data.repeatAttempts });
    if (data.repeatTarget && (!before || before.target !== data.repeatTarget)) clog('repeat_requested', { sentence: data.repeatTarget });
  }
}

/** The plan day for `day` (1-based), or null. */
function plan0(plan, day) {
  return plan && plan.days ? plan.days[day - 1] || null : null;
}

