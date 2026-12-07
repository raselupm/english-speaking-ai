/**
 * Constants and URL switches for the lesson stage (ported from the old public/js/app.js).
 *   ?preview=1   every day open, nothing saved
 *   ?debug=1     window.sunnySay(text[, seconds]) simulates the child; the real recognizer is not started
 *   ?voice=browser  robotic browser voice only
 *   ?kokoro=af_bella  another Kokoro voice
 *   ?captions=neon|rainbow|bubble|bounce|zoom|wave  force a caption style
 */
const PARAMS = new URLSearchParams(window.location.search);

export const PREVIEW = PARAMS.has('preview');
export const DEBUG = PARAMS.has('debug');
export const BROWSER_VOICE_ONLY = PARAMS.get('voice') === 'browser';
export const KOKORO_VOICE = PARAMS.get('kokoro') || undefined;
export const FORCED_CAPTION_STYLE = PARAMS.get('captions');

// Kokoro speed per age band (1 = natural). The browser-voice rate uses the same table.
export const VOICE_SPEED = { little: 0.85, early: 0.92, middle: 0.97, teen: 1.0 };
export const PREFERRED_BROWSER_VOICES = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Karen', 'Moira'];

export const PHASE_LABEL = {
  idle: 'Ready',
  listening: 'Listening…',
  thinking: 'Thinking…',
  speaking: 'Sophia is talking',
  paused: 'Paused',
  done: 'Day complete!',
  challenge: 'Your turn to talk!',
};

export const CAPTION_STYLES = ['neon', 'rainbow', 'bubble', 'bounce', 'zoom', 'wave'];
export const CAPTION_STYLE_KEY = 'sunny.captionStyle';

// Timed talk challenge: end rules (ms).
export const TALK_END_SILENCE_AFTER_TARGET_MS = 2500; // target reached + this much quiet → done
export const TALK_END_SILENCE_MS = 7000; // stopped talking for this long → done (even if short)
export const TALK_NO_SPEECH_MS = 15000; // never started → done (server asks to try again)

export const MIN_AGE = 4;
export const MAX_AGE = 16;
