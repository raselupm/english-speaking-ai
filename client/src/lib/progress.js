/**
 * Learner progress (ES module port of public/js/progress.js). Same data and same localStorage key, so saved
 * progress carries over. Home mode: this browser only. Server mode (signed in): also saved on the server per user.
 *
 * Shape: { version: 1, bands: { early: { days: { "3": { completed, completedAt, wordsUsed, turns, startedAt } } } } }
 */
const BASE_KEY = 'sunny.progress.v1'; // kept on purpose: existing saved progress keeps working
let key = BASE_KEY;
let server = false;
let saveTimer = null;

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (data && data.version === 1 && data.bands) return data;
  } catch (_) {
    /* corrupted → start fresh */
  }
  return { version: 1, bands: {} };
}

function pushToServer(data) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fetch('/api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }) })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); })
      .catch(() => {});
  }, 600);
}

function save(data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (_) {
    /* storage full or blocked: progress for this session still works in memory via the next load */
  }
  if (server) pushToServer(data);
}

function band(data, bandId) {
  if (!data.bands[bandId]) data.bands[bandId] = { days: {} };
  return data.bands[bandId];
}

/** Server mode: load the saved copy from the database (the server copy wins). Resolves when done. */
async function init() {
  try {
    const me = await fetch('/api/me').then((r) => r.json());
    if (!me.authEnabled || !me.user) return;
    server = true;
    key = `${BASE_KEY}:${me.user.email}`;
    const res = await fetch('/api/progress');
    if (!res.ok) return;
    const { data } = await res.json();
    if (data && data.version === 1) localStorage.setItem(key, JSON.stringify(data));
    else save(load());
  } catch (_) {
    /* offline or server error: keep the local copy */
  }
}

export const progressReady = init();

export const Progress = {
  getDay(bandId, day) {
    const d = band(load(), bandId).days[String(day)];
    return d ? { ...d, wordsUsed: [...(d.wordsUsed || [])] } : { completed: false, wordsUsed: [], turns: 0 };
  },

  /** Merge partial progress for a day (wordsUsed, turns, completed). */
  updateDay(bandId, day, patch) {
    const data = load();
    const days = band(data, bandId).days;
    const prev = days[String(day)] || { completed: false, wordsUsed: [], turns: 0, startedAt: new Date().toISOString() };
    const next = { ...prev, ...patch };
    if (patch.completed && !prev.completed) next.completedAt = new Date().toISOString();
    days[String(day)] = next;
    save(data);
    return next;
  },

  completedDays(bandId) {
    const days = band(load(), bandId).days;
    return Object.keys(days).filter((k) => days[k].completed).map(Number).sort((a, b) => a - b);
  },

  /** The next day to do: the first not-completed day (1–30), or 30 when everything is done. */
  currentDay(bandId) {
    const done = new Set(this.completedDays(bandId));
    for (let d = 1; d <= 30; d++) if (!done.has(d)) return d;
    return 30;
  },

  /** Days up to (highest completed + 1) are open; later days stay locked so the plan is followed in order. */
  isUnlocked(bandId, day) {
    const done = this.completedDays(bandId);
    const highest = done.length ? Math.max(...done) : 0;
    return day <= highest + 1 || done.includes(day);
  },

  /** Wipe everything ("Clear my progress"). */
  reset() {
    localStorage.removeItem(key);
    if (server) pushToServer({ version: 1, bands: {} });
  },
};
