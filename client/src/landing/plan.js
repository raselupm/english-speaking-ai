/** Landing helpers: age limits, band list, mic error messages, progress summary. Plain functions, no React. */
import { Progress } from '../lib/progress.js';

export const MIN_AGE = 4;
export const MAX_AGE = 16;
export const TOTAL_DAYS = 30;
export const AGE_STORAGE_KEY = 'sunny.age'; // kept from the old app so the saved age carries over
export const CAPTION_STORAGE_KEY = 'sunny.captionStyle';
export const RESET_UNLOCK_MS = 1200;

/** Used until /api/profiles answers (same labels as the server). */
export const FALLBACK_PROFILES = [
  { id: 'little', label: 'Little Learners (4–6)', minAge: 4, maxAge: 6 },
  { id: 'early', label: 'Young Explorers (7–9)', minAge: 7, maxAge: 9 },
  { id: 'middle', label: 'Junior Speakers (10–13)', minAge: 10, maxAge: 13 },
  { id: 'teen', label: 'Teen Speakers (14–16)', minAge: 14, maxAge: 16 },
];

export const BAND_IDS = FALLBACK_PROFILES.map((p) => p.id);

export function profileFor(profiles, age) {
  return profiles.find((p) => age >= p.minAge && age <= p.maxAge) || null;
}

/** Friendly microphone message for a getUserMedia error (port of the old micHelp). */
export function micHelp(err) {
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

export const UNSUPPORTED_MIC_MESSAGE = 'This browser cannot use a microphone here. Please open Sophia in Chrome or Edge.';

/** Days finished and words learned across every band (used by the clear-progress confirm). */
export function progressSummary() {
  let days = 0;
  let words = 0;
  for (const bandId of BAND_IDS) {
    days += Progress.completedDays(bandId).length;
    for (let d = 1; d <= TOTAL_DAYS; d++) words += Progress.getDay(bandId, d).wordsUsed.length;
  }
  return { days, words };
}

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
