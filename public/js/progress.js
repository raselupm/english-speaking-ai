/**
 * SunnyProgress – learner progress.
 *
 *   Home mode (no login): saved ONLY in this browser (localStorage). Owner requirement – no external DB.
 *   Server mode (AUTH_MODE=google on the VPS): the same object is also saved in the server database for the
 *   signed-in Google user, so progress follows them to any device. localStorage is a per-user cache.
 *
 * Shape (key "sunny.progress.v1", or "sunny.progress.v1:<email>" when signed in):
 * {
 *   version: 1,
 *   bands: {
 *     early: { days: { "3": { completed: true, completedAt: ISO, wordsUsed: [...], turns: 6, startedAt: ISO } } }
 *   }
 * }
 * Each age band has its own 30-day track, so progress is kept per band. reset() wipes everything ("Clear my progress").
 * The API stays synchronous (reads/writes the local cache); server saves happen in the background (debounced).
 * `SunnyProgress.ready` resolves once the server copy (if any) has been loaded.
 */
(function () {
  'use strict';

  let KEY = 'sunny.progress.v1';
  let server = false; // true when signed in on a server with accounts
  let saveTimer = null;

  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(KEY));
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
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
        })
        .catch((err) => window.clog && clog.error('progress_server_save_failed', { message: err.message }));
    }, 600);
  }

  function save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (err) {
      window.clog && clog.error('progress_save_failed', { message: err.message });
    }
    if (server) pushToServer(data);
  }

  function band(data, bandId) {
    if (!data.bands[bandId]) data.bands[bandId] = { days: {} };
    return data.bands[bandId];
  }

  /** Server mode: use a per-user cache and load the saved copy from the database (the server copy wins). */
  async function init() {
    try {
      const me = await fetch('/api/me').then((r) => r.json());
      if (!me.authEnabled || !me.user) return;
      server = true;
      KEY = `sunny.progress.v1:${me.user.email}`;
      const res = await fetch('/api/progress');
      if (!res.ok) return;
      const { data } = await res.json();
      if (data && data.version === 1) {
        localStorage.setItem(KEY, JSON.stringify(data));
      } else {
        save(load()); // first sign-in on this account: upload what this device has (usually nothing)
      }
      window.clog && clog('progress_loaded_from_server', { days: Object.values(data ? data.bands : {}).reduce((n, b) => n + Object.keys(b.days || {}).length, 0) });
    } catch (err) {
      window.clog && clog.warn('progress_server_load_failed', { message: err.message });
    }
  }

  const api = {
    ready: init(),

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
      const done = new Set(api.completedDays(bandId));
      for (let d = 1; d <= 30; d++) if (!done.has(d)) return d;
      return 30;
    },

    /** Days up to (highest completed + 1) are open; later days stay locked so the plan is followed in order. */
    isUnlocked(bandId, day) {
      const done = api.completedDays(bandId);
      const highest = done.length ? Math.max(...done) : 0;
      return day <= highest + 1 || done.includes(day);
    },

    reset() {
      localStorage.removeItem(KEY);
      if (server) pushToServer({ version: 1, bands: {} });
    },

    export() {
      return load();
    },
  };

  window.SunnyProgress = api;
})();
