'use strict';

/**
 * "Repeat after me" gate for grammar corrections.
 *
 * When Sophia corrects a mistake she ends her reply with  [[REPEAT: <corrected sentence>]].
 * The server strips that marker, sends the sentence to the browser as `repeatTarget`, and on the next turn
 * checks — in code, not by the model — whether the child said it. Until they do, the lesson does not move on
 * (the prompt tells Sophia to ask again, the target stays pending, and the day cannot complete).
 *
 * Matching is lenient because children and speech recognition are imperfect:
 *   - case/punctuation ignored, common contractions expanded on both sides ("I'm" = "I am")
 *   - score = longest common subsequence of words / words in the target (order matters, extra words are fine)
 *   - pass mark depends on the age band (REPEAT_THRESHOLD)
 */

const REPEAT_THRESHOLD = { little: 0.6, early: 0.7, middle: 0.75, teen: 0.8 };
const MAX_TARGET_CHARS = 160;

const CONTRACTIONS = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "he's": 'he is', "she's": 'she is',
  "it's": 'it is', "that's": 'that is', "what's": 'what is', "there's": 'there is', "let's": 'let us',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "i'll": 'i will', "you'll": 'you will', "we'll": 'we will', "it'll": 'it will', "i'd": 'i would',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "isn't": 'is not', "aren't": 'are not',
  "wasn't": 'was not', "weren't": 'were not', "can't": 'can not', 'cannot': 'can not', "won't": 'will not',
  "haven't": 'have not', "hasn't": 'has not', "couldn't": 'could not', "shouldn't": 'should not', "wouldn't": 'would not',
};

function tokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((w) => (CONTRACTIONS[w] || w.replace(/^'+|'+$/g, '')).split(' '))
    .filter(Boolean);
}

function lcs(a, b) {
  const dp = Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** @returns {{ match: boolean, score: number, threshold: number }} */
function matchRepeat(said, target, bandId) {
  const t = tokens(target);
  const s = tokens(said);
  const threshold = REPEAT_THRESHOLD[bandId] || 0.75;
  if (!t.length) return { match: true, score: 1, threshold };
  const score = Math.round((lcs(t, s) / t.length) * 100) / 100;
  return { match: score >= threshold, score, threshold };
}

/** Clean a model-provided target sentence; null if unusable. */
function sanitizeTarget(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim().replace(/^["“']+|["”']+$/g, '').trim();
  if (!t || t.length > MAX_TARGET_CHARS || tokens(t).length < 2) return null;
  return t;
}

/** Clean a [[SAY: ...]] phrase: 1–12 words (single words are fine here, e.g. "friend"). */
function sanitizeSay(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim().replace(/^["“']+|["”']+$/g, '').trim();
  const n = tokens(t).length;
  if (!t || n < 1 || n > 12 || t.length > MAX_TARGET_CHARS) return null;
  if (t.endsWith('?')) return null; // a question for the child to answer is not something to repeat
  return t;
}

/**
 * Fallback when the model forgets [[SAY: ...]]: find what Sophia asked the child to say in the reply text.
 * Prefers quoted phrases after "say", then "Say it with me: <words>".
 */
function detectSayPhrase(reply) {
  const text = String(reply || '');
  const patterns = [
    /\bsay(?: it)?(?: with me)?[,:]?\s*["“]([^"”]{1,80})["”]/i, // Say "Nice to meet you!"
    /\b(?:can you|could you|now you|try to|try and|let's) say\s*[,:]?\s*["“]?([^"”?.!]{1,60}[.!]?)/i, // Can you say friend?
    /\bsay it with me[,:]?\s*([^?]{1,80}?[.!])(?:\s|$)/i, // Say it with me: Nice to meet you!
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) {
      const cleaned = m[1]
        .trim()
        .replace(/(?:\s+(?:to me|again|now|please|with me|too))+\s*([.!?]?)$/i, '$1') // "goodbye to me!" → "goodbye!"
        .replace(/\.$/, ''); // a plain full stop isn't part of the phrase
      const phrase = sanitizeSay(cleaned);
      // "say it", "say that", "say the whole sentence" point back to earlier words – not a phrase to show.
      if (phrase && !/^(it|that|this|them|the (whole )?sentence|everything)\b/i.test(phrase)) return phrase;
    }
  }
  return null;
}

module.exports = { matchRepeat, sanitizeTarget, sanitizeSay, detectSayPhrase, tokens, REPEAT_THRESHOLD };
