/** Browser speech helpers: recognition constructor, time formatting, streaming split, Kokoro audio decode. */
export const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

export function formatTime(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Group sentences into parts of ~80+ chars: the first part is short so Sophia starts talking sooner. */
export function splitForStreaming(text) {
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

export function b64ToBuf(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Rough word length for the browser voice, when there are no real timings. */
export function estimateWordMs(word) {
  return 120 + word.length * 55;
}

/** Child's words: one line too. Show the END of what they said when it is long. */
export function tailForCaption(text) {
  return text.length > 80 ? `…${text.slice(-80).replace(/^\S*\s/, '')}` : text;
}
