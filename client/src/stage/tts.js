/**
 * Kokoro playback through Web Audio (ported from createPlayer in the old app.js) and the browser-voice picker.
 * Segments play back to back. Word timings drive the captions and the orb through callbacks.
 */
import { b64ToBuf } from './speech.js';
import { PREFERRED_BROWSER_VOICES } from './config.js';

/**
 * @param ctx        AudioContext (created in the Start click)
 * @param isCurrent  () => boolean, false once this utterance is superseded (barge-in, back, next day)
 * @param onStart    called when the first audio of an enqueued segment starts
 * @param onWord     called with the caption word index as each word is sung
 * @param track      called with every scheduled AudioBufferSourceNode (so it can be stopped)
 */
export function createPlayer(ctx, { isCurrent, onStart, onWord, track }) {
  let cursor = 0; // audio-clock time where the next segment starts
  let wordBase = 0;
  let lastEnd = 0;
  return {
    async enqueue(segments) {
      await ctx.resume();
      for (const seg of segments) {
        const buffer = await ctx.decodeAudioData(b64ToBuf(seg.audio));
        if (!isCurrent()) return;
        const startAt = Math.max(ctx.currentTime + 0.05, cursor);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.connect(ctx.destination);
        src.start(startAt);
        track(src);
        const delayMs = (startAt - ctx.currentTime) * 1000;
        setTimeout(() => {
          if (isCurrent()) onStart();
        }, delayMs);
        const words = seg.words.filter((w) => w.length);
        words.forEach((_, j) => {
          const idx = wordBase + j;
          setTimeout(() => {
            if (isCurrent()) onWord(idx);
          }, delayMs + seg.wtimes[j]);
        });
        wordBase += words.length;
        cursor = startAt + buffer.duration;
        lastEnd = cursor;
      }
    },
    finish(onEnd) {
      const ms = Math.max(0, (lastEnd - ctx.currentTime) * 1000);
      setTimeout(() => {
        if (isCurrent()) onEnd();
      }, ms + 50);
    },
  };
}

/** Pick an English voice for the browser fallback (cached by the caller). */
export function pickBrowserVoice(cached) {
  if (!('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  if (cached && voices.includes(cached)) return cached;
  let v = null;
  for (const name of PREFERRED_BROWSER_VOICES) {
    v = voices.find((x) => x.name.includes(name) && x.lang.startsWith('en'));
    if (v) break;
  }
  return v || voices.find((x) => x.lang === 'en-US') || voices.find((x) => x.lang.startsWith('en')) || null;
}
