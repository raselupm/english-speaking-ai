/**
 * Client logger: batches browser events and sends them to POST /api/log,
 * which writes them to logs/client-YYYY-MM-DD.jsonl. Also mirrors to the console.
 *
 *   clog('mic_permission', { granted: true });
 *   clog.warn('speech_error', { error: 'no-speech' });
 */
(function () {
  'use strict';

  const queue = [];
  const FLUSH_MS = 2000;
  const MAX_BATCH = 25;
  let sessionId = null;
  let timer = null;

  function push(level, event, data) {
    const entry = {
      level,
      event,
      clientTs: new Date().toISOString(),
      sessionId,
      ...data,
    };
    queue.push(entry);
    const fn = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
    fn('[sunny]', event, data || '');
    if (queue.length >= MAX_BATCH) flush();
    else if (!timer) timer = setTimeout(flush, FLUSH_MS);
  }

  function flush(useBeacon = false) {
    clearTimeout(timer);
    timer = null;
    if (!queue.length) return;
    const body = JSON.stringify({ events: queue.splice(0, queue.length) });
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon('/api/log', new Blob([body], { type: 'application/json' }));
      return;
    }
    fetch('/api/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true })
      .catch((err) => console.warn('[sunny] log flush failed', err));
  }

  const clog = (event, data) => push('info', event, data);
  clog.debug = (event, data) => push('debug', event, data);
  clog.info = clog;
  clog.warn = (event, data) => push('warn', event, data);
  clog.error = (event, data) => push('error', event, data);
  clog.setSession = (id) => (sessionId = id);
  clog.flush = flush;

  window.addEventListener('error', (e) =>
    push('error', 'window_error', { message: e.message, source: e.filename, line: e.lineno, col: e.colno })
  );
  window.addEventListener('unhandledrejection', (e) =>
    push('error', 'unhandled_rejection', { message: String((e.reason && e.reason.message) || e.reason) })
  );
  window.addEventListener('pagehide', () => {
    push('info', 'page_hide', {});
    flush(true);
  });

  push('info', 'page_load', {
    userAgent: navigator.userAgent,
    language: navigator.language,
    screen: `${screen.width}x${screen.height}`,
    speechRecognition: Boolean(window.SpeechRecognition || window.webkitSpeechRecognition),
    speechSynthesis: 'speechSynthesis' in window,
  });

  window.clog = clog;
})();
