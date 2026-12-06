/**
 * First-run setup screen: check the computer → recommend / choose Sophia's brain → download / test → save.
 *
 * Shown automatically when no brain has been chosen yet (config/settings.json missing), or with ?setup=1.
 * Simulation for checking other computers: ?setup=1&simulate=low|mid|high – fake specs, fake download, fake test,
 * and NOTHING is saved.
 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const SIMULATE = ['low', 'mid', 'high'].includes(params.get('simulate')) ? params.get('simulate') : null;
  const FORCE = params.has('setup') || Boolean(SIMULATE);
  const LEVEL_LABEL = { low: 'Light computer', mid: 'Everyday computer', high: 'Powerful computer' };

  const st = {
    data: null, // /api/setup/status
    provider: 'ollama', // ollama | openai | cli
    cli: null, // claude | codex | gemini | custom
    model: null,
    tested: false,
    pullTimer: null,
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function show(id) {
    for (const s of document.querySelectorAll('.screen')) s.classList.toggle('is-active', s.id === id);
  }

  function step(n) {
    for (let i = 1; i <= 3; i++) $(`#setup-step-${i}`).hidden = i !== n;
    for (const li of document.querySelectorAll('.setup-steps li')) {
      const k = Number(li.dataset.step);
      li.classList.toggle('active', k === n);
      li.classList.toggle('done', k < n);
    }
    window.clog && clog('setup_step', { step: n, simulate: SIMULATE });
  }

  async function api(path, body) {
    const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    return res.json();
  }

  // ───────────── Step 1: your computer ─────────────
  function renderSpecs() {
    const { specs, recommendation: rec } = st.data;
    const tiles = [
      ['System', specs.os],
      ['Processor', `${specs.cpu}${specs.cores ? ` · ${specs.cores} cores` : ''}`],
      ['Memory', `${specs.ramGB} GB${specs.appleSilicon ? ' (shared with graphics)' : ''}`],
      ['Graphics', `${specs.gpu || 'Not detected'}${specs.vramGB ? ` · ${specs.vramGB} GB` : ''}`],
      ['Free space', specs.freeDiskGB != null ? `${specs.freeDiskGB} GB` : 'Unknown'],
      ['Ollama', specs.ollama ? `Installed (${specs.ollama})` : 'Not installed yet'],
    ];
    $('#spec-grid').innerHTML = tiles.map(([k, v]) => `<div class="spec"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('');
    $('#verdict-badge').textContent = LEVEL_LABEL[rec.level] || rec.level;
    $('#verdict-badge').dataset.level = rec.level;
    $('#verdict-text').textContent = rec.summary;
    $('#setup-checking').hidden = true;
    $('#spec-grid').hidden = false;
    $('#setup-verdict').hidden = false;
    $('#setup-next-1').disabled = false;
  }

  // ───────────── Step 2: choose the brain ─────────────
  function renderOptions() {
    const { recommendation: rec, harnesses, settings, ollama } = st.data;
    const installed = new Set(ollama.installedModels || []);
    $('#model-list').innerHTML = rec.tiers
      .map((t) => {
        const fitLabel = t.recommended ? 'Recommended' : t.fit === 'fits' ? 'Fits' : t.fit === 'slow' ? 'Slow here' : 'Too big';
        const have = installed.has(t.id);
        return `<label class="model-row ${t.fit !== 'fits' ? 'dim' : ''} ${t.recommended ? 'rec' : ''}">
          <input type="radio" name="model" value="${esc(t.id)}" ${t.fit === 'too-big' ? 'disabled' : ''} />
          <span class="m-name">${esc(t.label)}<small>${esc(t.note)}</small></span>
          <span class="m-meta">${t.sizeGB} GB · ${esc(t.quality)} · ${esc(t.speed)}${have ? ' · <b>downloaded</b>' : ''}</span>
          <em class="fit fit-${t.recommended ? 'rec' : t.fit}" title="${esc(t.reason)}">${fitLabel}</em>
        </label>`;
      })
      .join('');
    $('#harness-list').innerHTML = harnesses
      .map(
        (h) => `<label class="harness-row ${h.installed ? '' : 'dim'}">
          <input type="radio" name="cli" value="${esc(h.id)}" ${h.installed ? '' : 'disabled'} />
          <span class="m-name">${esc(h.label)}<small>${h.installed ? esc(h.version || 'installed') : 'Not installed on this computer'}${h.tested ? '' : ' · not tested yet'}</small></span>
          <em class="fit ${h.installed ? 'fit-fits' : 'fit-too-big'}">${h.installed ? 'Found' : 'Not found'}</em>
        </label>`
      )
      .join('');

    // Pre-select: saved choice if any, else the recommendation.
    const saved = settings.configured ? settings : null;
    let provider = saved ? saved.provider : rec.provider;
    if (['claude', 'codex', 'gemini', 'custom'].includes(provider)) {
      st.cli = provider;
      provider = 'cli';
    }
    st.provider = provider;
    st.model = (saved && saved.ollama.model) || rec.model || 'gemma3:1b';
    $('#api-url').value = settings.openai.baseUrl || 'https://openrouter.ai/api/v1';
    $('#api-model').value = settings.openai.model || '';
    $('#api-key').placeholder = settings.openai.hasKey ? `saved key ${settings.openai.keyHint} – leave empty to keep it` : 'sk-…';
    $('#custom-cmd').value = settings.custom.command || '';
    syncRadios();
  }

  function syncRadios() {
    for (const r of document.querySelectorAll('input[name="provider"]')) r.checked = r.value === st.provider;
    for (const c of document.querySelectorAll('.brain-card')) c.classList.toggle('selected', c.dataset.provider === st.provider);
    for (const r of document.querySelectorAll('input[name="model"]')) r.checked = r.value === st.model;
    for (const r of document.querySelectorAll('input[name="cli"]')) r.checked = r.value === st.cli;
  }

  /** The config the server understands. */
  function choice() {
    if (st.provider === 'ollama') return { provider: 'ollama', ollama: { model: st.model } };
    if (st.provider === 'openai') {
      return { provider: 'openai', openai: { baseUrl: $('#api-url').value.trim(), apiKey: $('#api-key').value.trim(), model: $('#api-model').value.trim() } };
    }
    const cmd = $('#custom-cmd').value.trim();
    if (st.cli === 'custom' || (!st.cli && cmd)) return { provider: 'custom', custom: { command: cmd } };
    return { provider: st.cli };
  }

  function validateChoice() {
    const c = choice();
    if (c.provider === 'ollama' && !c.ollama.model) return 'Choose a model.';
    if (c.provider === 'openai' && (!c.openai.baseUrl || !c.openai.model)) return 'Enter the base URL and the model name.';
    if (c.provider === 'openai' && !c.openai.apiKey && !st.data.settings.openai.hasKey && !/127\.0\.0\.1|localhost/.test(c.openai.baseUrl)) return 'Enter your API key.';
    if (!c.provider) return 'Choose an assistant.';
    if (c.provider === 'custom' && !c.custom.command) return 'Enter the custom command.';
    return null;
  }

  // ───────────── Step 3: get ready ─────────────
  function tierFor(id) {
    return st.data.recommendation.tiers.find((t) => t.id === id);
  }

  function enterReady() {
    const c = choice();
    st.tested = false;
    $('#setup-save').disabled = true;
    $('#test-box').hidden = true;
    $('#download-box').hidden = true;
    $('#setup-download').hidden = true;
    $('#setup-test').hidden = false;
    if (c.provider === 'ollama') {
      const t = tierFor(c.ollama.model) || { label: c.ollama.model, sizeGB: '?' };
      const have = (st.data.ollama.installedModels || []).includes(c.ollama.model);
      $('#ready-title').textContent = `${t.label} on this computer`;
      if (have && !SIMULATE) {
        $('#ready-desc').textContent = 'Already downloaded. Press Test Sophia to check it works.';
      } else {
        $('#ready-desc').textContent = `First, download the model once (${t.sizeGB} GB). It stays on this computer – not in the app folder.`;
        $('#setup-download').hidden = false;
        $('#setup-download').innerHTML = `<span class="icon i-arrow-right"></span>Download ${t.sizeGB} GB`;
        $('#setup-test').hidden = true;
      }
    } else if (c.provider === 'openai') {
      $('#ready-title').textContent = `Cloud API: ${c.openai.model}`;
      $('#ready-desc').textContent = c.openai.baseUrl;
    } else {
      const h = st.data.harnesses.find((x) => x.id === c.provider);
      $('#ready-title').textContent = c.provider === 'custom' ? 'Custom command' : h ? h.label : c.provider;
      $('#ready-desc').textContent = c.provider === 'custom' ? c.custom.command : 'Uses the assistant you are already signed in to on this computer.';
    }
    step(3);
  }

  function showTest(ok, text) {
    $('#test-box').hidden = false;
    $('#test-box').className = `test-box ${ok ? 'ok' : 'fail'}`;
    $('#test-icon').className = `icon ${ok ? 'i-check' : 'i-repeat'}`;
    $('#test-text').textContent = text;
  }

  async function download() {
    const c = choice();
    const t = tierFor(c.ollama.model) || { sizeGB: 1 };
    $('#setup-download').disabled = true;
    $('#download-box').hidden = false;
    const paint = (pct, text) => {
      $('#download-bar').style.width = `${pct}%`;
      $('#download-text').textContent = text;
    };
    window.clog && clog('setup_download', { model: c.ollama.model, simulate: SIMULATE });

    if (SIMULATE) {
      // Simulated download: nothing is fetched.
      let pct = 0;
      st.pullTimer = setInterval(() => {
        pct = Math.min(100, pct + 4 + Math.random() * 6);
        paint(pct, pct >= 100 ? `Downloaded ${c.ollama.model} (${t.sizeGB} GB, simulated)` : `Downloading ${c.ollama.model}… ${Math.round(pct)}% of ${t.sizeGB} GB (simulated)`);
        if (pct >= 100) {
          clearInterval(st.pullTimer);
          downloaded();
        }
      }, 300);
      return;
    }
    const r = await api('/api/setup/pull', { model: c.ollama.model });
    if (!r.ok) {
      paint(0, r.error || 'Could not start the download.');
      $('#setup-download').disabled = false;
      return;
    }
    st.pullTimer = setInterval(async () => {
      const { pull } = await api('/api/setup/pull');
      if (!pull) return;
      paint(pull.pct || 0, pull.running ? `Downloading ${pull.model}… ${pull.pct || 0}% of ${t.sizeGB} GB` : pull.done ? 'Downloaded!' : `Download stopped: ${pull.error || 'unknown error'}`);
      if (!pull.running) {
        clearInterval(st.pullTimer);
        if (pull.done) {
          st.data.ollama.installedModels = [...(st.data.ollama.installedModels || []), pull.model];
          downloaded();
        } else {
          $('#setup-download').disabled = false;
        }
      }
    }, 1000);
  }

  function downloaded() {
    $('#setup-download').hidden = true;
    $('#setup-download').disabled = false;
    $('#setup-test').hidden = false;
    $('#ready-desc').textContent = 'Downloaded. Now let Sophia say hello.';
    test();
  }

  async function test() {
    const c = choice();
    $('#setup-test').disabled = true;
    showTest(true, 'Sophia is thinking…');
    $('#test-box').className = 'test-box';
    if (SIMULATE) {
      await new Promise((r) => setTimeout(r, 900));
      st.tested = true;
      showTest(true, 'Hello there! I am Sophia, and I can not wait to talk with you! (simulated)');
      $('#setup-save').disabled = false;
      $('#setup-test').disabled = false;
      return;
    }
    const r = await api('/api/setup/test', c);
    $('#setup-test').disabled = false;
    if (r.ok) {
      st.tested = true;
      showTest(true, `"${r.reply}" – answered in ${(r.ms / 1000).toFixed(1)} s`);
      $('#setup-save').disabled = false;
    } else {
      showTest(false, r.error || 'The test did not work.');
      $('#setup-save').disabled = true;
    }
    window.clog && clog('setup_test', { provider: c.provider, ok: r.ok, ms: r.ms, error: r.error });
  }

  async function save() {
    const c = choice();
    if (SIMULATE) {
      showTest(true, 'Simulation finished – nothing was saved. Remove ?simulate from the address to set up for real.');
      $('#setup-save').disabled = true;
      return;
    }
    $('#setup-save').disabled = true;
    await api('/api/setup/save', c);
    window.clog && clog('setup_saved', { provider: c.provider });
    location.href = '/'; // reload into the app with the new brain
  }

  // ───────────── Wiring ─────────────
  function wire() {
    $('#setup-next-1').addEventListener('click', () => step(2));
    $('#setup-back-2').addEventListener('click', () => step(1));
    $('#setup-back-3').addEventListener('click', () => {
      clearInterval(st.pullTimer);
      step(2);
    });
    $('#setup-next-2').addEventListener('click', () => {
      const err = validateChoice();
      if (err) {
        alertInline(err);
        return;
      }
      enterReady();
    });
    $('#setup-download').addEventListener('click', download);
    $('#setup-test').addEventListener('click', test);
    $('#setup-save').addEventListener('click', save);
    document.querySelectorAll('input[name="provider"]').forEach((r) =>
      r.addEventListener('change', () => {
        st.provider = r.value;
        syncRadios();
      })
    );
    $('#model-list').addEventListener('change', (e) => {
      if (e.target.name === 'model') {
        st.model = e.target.value;
        st.provider = 'ollama';
        syncRadios();
      }
    });
    $('#harness-list').addEventListener('change', (e) => {
      if (e.target.name === 'cli') {
        st.cli = e.target.value;
        st.provider = 'cli';
        syncRadios();
      }
    });
    $('#custom-cmd').addEventListener('input', () => {
      st.cli = 'custom';
      st.provider = 'cli';
      syncRadios();
    });
    for (const id of ['#api-url', '#api-key', '#api-model']) {
      $(id).addEventListener('focus', () => {
        st.provider = 'openai';
        syncRadios();
      });
    }
    document.querySelectorAll('.preset').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.preventDefault();
        $('#api-url').value = b.dataset.url;
        st.provider = 'openai';
        syncRadios();
      })
    );
    // Clicking anywhere on a card selects it (cards contain their own inputs, so they aren't <label>s).
    document.querySelectorAll('.brain-card').forEach((card) => {
      const pick = () => {
        st.provider = card.dataset.provider;
        syncRadios();
      };
      card.addEventListener('click', (e) => {
        if (!e.target.closest('input[type="radio"][name="model"], input[type="radio"][name="cli"]')) pick();
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target === card) e.preventDefault();
          pick();
        }
      });
    });
    $('#change-brain').addEventListener('click', () => open());
  }

  function alertInline(msg) {
    let el = $('#setup-error');
    if (!el) {
      el = document.createElement('p');
      el.id = 'setup-error';
      el.className = 'notice notice-warn';
      $('#setup-step-2 .setup-actions').before(el);
    }
    el.textContent = msg;
    el.hidden = false;
    setTimeout(() => (el.hidden = true), 4000);
  }

  async function open() {
    show('setup');
    step(1);
    $('#setup-checking').hidden = false;
    $('#spec-grid').hidden = true;
    $('#setup-verdict').hidden = true;
    $('#setup-next-1').disabled = true;
    if (SIMULATE) {
      $('#setup-sim').hidden = false;
      $('#setup-sim').textContent = `Simulation: pretending this is a ${LEVEL_LABEL[SIMULATE].toLowerCase()}. Downloads and tests are simulated and nothing is saved.`;
    }
    st.data = await api(`/api/setup/status${SIMULATE ? `?simulate=${SIMULATE}` : ''}`);
    await new Promise((r) => setTimeout(r, 700)); // let the "checking" moment be seen
    renderSpecs();
    renderOptions();
  }

  async function boot() {
    wire();
    // Server mode: only admins may change the brain; everyone else never sees the setup screen.
    try {
      const me = await api('/api/me');
      if (me.setupLocked) return; // SETUP_LOCKED=1: the brain is fixed by the server's env, nobody can change it here
      if (me.authEnabled && !(me.user && me.user.isAdmin)) return;
    } catch (_) {
      /* home mode */
    }
    if (FORCE) return open();
    try {
      const data = await api('/api/setup/status');
      if (!data.settings.configured) {
        st.data = data;
        open();
      }
    } catch (err) {
      window.clog && clog.error('setup_status_failed', { message: err.message });
    }
  }

  window.SunnySetup = { open };
  boot();
})();
