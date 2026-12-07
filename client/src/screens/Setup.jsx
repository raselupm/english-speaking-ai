import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { PillTabs } from 'motion-brew/pill-tabs';
import { Toasts } from '../components/Toasts.jsx';
import { clog } from '../lib/clog.js';
import { getMe, getPull, getStatus, saveBrain, startPull, testBrain } from '../setup/api.js';
import { LEVEL_LABEL, buildChoice, initialForm, tierFor, validateChoice } from '../setup/choice.js';
import BrainStep from '../setup/steps/BrainStep.jsx';
import ComputerStep from '../setup/steps/ComputerStep.jsx';
import ReadyStep from '../setup/steps/ReadyStep.jsx';
import UserBrain from '../setup/UserBrain.jsx';
import { GHOST, PRIMARY } from '../setup/ui.js';

/** ?simulate=low|mid|high fakes the computer; downloads and tests are simulated and nothing is saved. */
function getSimulate() {
  const s = new URLSearchParams(window.location.search).get('simulate');
  return ['low', 'mid', 'high'].includes(s) ? s : null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STEPS = [
  { id: '1', label: 'Computer' },
  { id: '2', label: 'Brain' },
  { id: '3', label: 'Ready' },
];
const SIM_LABEL = { low: 'light', mid: 'everyday', high: 'powerful' };
const gateFrom = (err) => (err?.data?.error === 'setup_locked' ? 'locked' : err?.data?.error === 'admin_only' ? 'admin' : null);

/**
 * First-run setup screen (React port of public/js/setup.js).
 * Props: onDone() after a successful save; onBack() to leave without saving.
 */
export default function Setup({ onDone, onBack }) {
  const simulate = getSimulate();
  const [step, setStep] = useState(1);
  const [data, setData] = useState(null); // /api/setup/status
  const [form, setForm] = useState(null); // the choice being made (see setup/choice.js)
  const [gate, setGate] = useState(null); // 'locked': the brain is fixed by the server
  const [userMe, setUserMe] = useState(null); // signed-in non-admin: sees the user brain choice instead
  const [loadError, setLoadError] = useState(null);
  const [ready, setReady] = useState(null); // step 3 texts + whether a download is needed
  const [download, setDownload] = useState(null); // { state, pct, text, unit }
  const [testing, setTesting] = useState(false);
  const [tested, setTested] = useState(false); // Save unlocks only after a passing test
  const [saving, setSaving] = useState(false);
  const toasts = useRef(null);
  const run = useRef(0); // bumped to cancel a running download loop

  useEffect(() => {
    clog('setup_step', { step: 1, simulate });
    return () => {
      run.current += 1;
    };
  }, [simulate]);

  const load = useCallback(async () => {
    setLoadError(null);
    setGate(null);
    setData(null);
    try {
      // Server mode: only admins may change the brain. SETUP_LOCKED: nobody may.
      const me = await getMe().catch(() => ({}));
      if (me.setupLocked) return setGate('locked');
      if (me.authEnabled && !(me.user && me.user.isAdmin)) return setUserMe(me);
      const [status] = await Promise.all([getStatus(simulate), sleep(700)]); // let the "checking" moment be seen
      setForm(initialForm(status));
      setData(status);
    } catch (err) {
      const g = gateFrom(err);
      if (g) return setGate(g);
      clog.error('setup_status_failed', { message: err.message });
      setLoadError(err.message || 'Could not check the computer.');
    }
  }, [simulate]);

  useEffect(() => {
    load();
  }, [load]);

  const goStep = (n) => {
    setStep(n);
    clog('setup_step', { step: n, simulate });
  };

  const cancelRun = () => {
    run.current += 1;
  };

  const resetReady = () => {
    setDownload(null);
    setTested(false);
    setTesting(false);
    toasts.current?.clear();
  };

  const notify = (kind, title, duration = 0) => toasts.current?.push({ kind, title, duration });

  // ── Step 2 → 3: validate the choice and work out what step 3 must do ──
  const toReady = () => {
    const c = buildChoice(form);
    const err = validateChoice(c, data);
    if (err) return notify('warning', err, 5000);
    let r;
    if (c.provider === 'ollama') {
      const t = tierFor(data, c.ollama.model) || { label: c.ollama.model, sizeGB: '?' };
      const have = (data.ollama.installedModels || []).includes(c.ollama.model) && !simulate;
      r = {
        kind: 'ollama',
        title: `${t.label} on this computer`,
        sizeGB: t.sizeGB,
        needsDownload: !have,
        desc: have
          ? 'Already downloaded. Press Test Sophia to check it works.'
          : `First, download the model once (${t.sizeGB} GB). It stays on this computer – not in the app folder.`,
      };
    } else if (c.provider === 'openai') {
      r = { kind: 'openai', title: `Cloud API: ${c.openai.model}`, desc: c.openai.baseUrl, needsDownload: false };
    } else {
      const h = data.harnesses.find((x) => x.id === c.provider);
      r = {
        kind: 'cli',
        title: c.provider === 'custom' ? 'Custom command' : h ? h.label : c.provider,
        desc:
          c.provider === 'custom' ? c.custom.command : 'Uses the assistant you are already signed in to on this computer.',
        needsDownload: false,
      };
    }
    cancelRun();
    resetReady();
    setReady(r);
    goStep(3);
  };

  // ── Test: one real reply from the chosen brain ──
  const runTest = async () => {
    const c = buildChoice(form);
    setTesting(true);
    setTested(false);
    toasts.current?.clear();
    if (simulate) {
      await sleep(900);
      setTesting(false);
      setTested(true);
      return notify('success', 'Hello there! I am Sophia, and I can not wait to talk with you! (simulated)');
    }
    let r;
    try {
      r = await testBrain(c);
    } catch (err) {
      r = { ok: false, error: err.message };
    }
    setTesting(false);
    if (r.ok) {
      setTested(true);
      notify('success', `"${r.reply}" – answered in ${(r.ms / 1000).toFixed(1)} s`);
    } else {
      notify('error', r.error || 'The test did not work.');
    }
    clog('setup_test', { provider: c.provider, ok: Boolean(r.ok), ms: r.ms, error: r.error });
  };

  // ── Download (Ollama) with real progress; simulated in ?simulate mode ──
  const onDownloaded = () => {
    setDownload({ state: 'done', pct: 100, text: 'Downloaded!', unit: 'percent downloaded' });
    setReady((rr) => ({ ...rr, needsDownload: false, desc: 'Downloaded. Now let Sophia say hello.' }));
    runTest();
  };

  const downloadModel = async () => {
    const c = buildChoice(form);
    const model = c.ollama.model;
    const t = tierFor(data, model) || { sizeGB: 1 };
    const token = ++run.current;
    const alive = () => token === run.current;
    const show = (state, pct, text) => setDownload({ state, pct, text, unit: 'percent downloaded' });
    clog('setup_download', { model, simulate });
    show('running', 0, '');

    if (simulate) {
      let pct = 0;
      while (alive() && pct < 100) {
        await sleep(300);
        pct = Math.min(100, pct + 4 + Math.random() * 6);
        show(
          'running',
          Math.round(pct),
          pct >= 100
            ? `Downloaded ${model} (${t.sizeGB} GB, simulated)`
            : `Downloading ${model}… ${Math.round(pct)}% of ${t.sizeGB} GB (simulated)`
        );
      }
      if (alive()) onDownloaded();
      return;
    }

    const started = await startPull(model).catch((err) => ({ ok: false, error: err.message }));
    if (!alive()) return;
    if (!started.ok) return show('error', 0, started.error || 'Could not start the download.');

    while (alive()) {
      await sleep(1000);
      if (!alive()) return;
      const { pull } = await getPull().catch(() => ({ pull: null }));
      if (!alive()) return;
      if (!pull) continue;
      if (pull.running) {
        show('running', pull.pct || 0, `Downloading ${pull.model}… ${pull.pct || 0}% of ${t.sizeGB} GB`);
        continue;
      }
      if (pull.done) {
        setData((d) => ({ ...d, ollama: { ...d.ollama, installedModels: [...(d.ollama.installedModels || []), pull.model] } }));
        return onDownloaded();
      }
      return show('error', pull.pct || 0, `Download stopped: ${pull.error || 'unknown error'}`);
    }
  };

  // ── Save: only ever after a passing test ──
  const save = async () => {
    const c = buildChoice(form);
    if (simulate) {
      setTested(false);
      return notify('info', 'Simulation finished – nothing was saved. Remove ?simulate from the address to set up for real.');
    }
    setSaving(true);
    try {
      await saveBrain(c);
      clog('setup_saved', { provider: c.provider });
      onDone?.();
    } catch (err) {
      setSaving(false);
      notify('error', `Could not save. ${err.message || ''}`.trim());
    }
  };

  const goBackTo = (n) => {
    if (n === 3) return;
    if (step === 3) cancelRun();
    goStep(n);
  };

  // ── Rendering ──
  if (userMe) return <UserBrain hostedModel={userMe.hostedModel} onBack={onBack} />;
  let body;
  if (gate) {
    body = (
      <div className="grid gap-4 py-4">
        <h2 className="text-2xl font-bold">
          {gate === 'locked' ? "Sophia's brain is set by the server" : "Only the admin can change Sophia's brain"}
        </h2>
        <p className="text-zinc-600 dark:text-zinc-400">
          {gate === 'locked'
            ? 'This copy of the app uses one fixed AI brain, chosen by whoever runs the server. It cannot be changed here.'
            : 'Ask the admin of this app to change the AI brain.'}
        </p>
        <div className="flex justify-end">
          <MagneticButton variant="ghost" onClick={onBack} className={GHOST}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Back
          </MagneticButton>
        </div>
      </div>
    );
  } else if (loadError) {
    body = (
      <div className="grid gap-4 py-4">
        <p role="alert" className="rounded-2xl border-2 border-red-600/40 dark:border-red-400/40 bg-red-600-600/10 dark:bg-red-600-400/10 px-4 py-3 font-semibold break-words">
          {loadError}
        </p>
        <div className="flex flex-wrap justify-end gap-3">
          <MagneticButton variant="ghost" onClick={onBack} className={GHOST}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Back
          </MagneticButton>
          <MagneticButton onClick={load} className={PRIMARY}>
            <RotateCw className="size-4" aria-hidden="true" /> Try again
          </MagneticButton>
        </div>
      </div>
    );
  } else if (step === 1) {
    body = <ComputerStep data={data} onNext={() => goStep(2)} />;
  } else if (step === 2 && data && form) {
    body = (
      <BrainStep
        data={data}
        form={form}
        setForm={setForm}
        onBack={() => goStep(1)}
        onNext={toReady}
      />
    );
  } else if (step === 3 && data && ready) {
    body = (
      <ReadyStep
        ready={ready}
        download={download}
        testing={testing}
        tested={tested}
        saving={saving}
        onBack={() => {
          cancelRun();
          goStep(2);
        }}
        onDownload={downloadModel}
        onTest={runTest}
        onSave={save}
      />
    );
  } else {
    body = <p className="py-10 text-lg font-semibold text-zinc-900 dark:text-zinc-100">Loading…</p>;
  }

  const showingSteps = !gate && !loadError;

  return (
    <main className="min-h-dvh bg-zinc-50 dark:bg-zinc-950 px-4 py-6 text-zinc-900 dark:text-zinc-100 md:px-8 md:py-10" aria-labelledby="setup-title">
      <section className="mx-auto w-full max-w-[980px] rounded-[28px] border-2 border-white/10 bg-white/[0.04] p-5  md:p-7">
        <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <h1 className="m-0 text-3xl font-bold text-zinc-900 dark:text-zinc-100 md:text-4xl">Choose Sophia's AI brain</h1>
          {showingSteps && (
            <PillTabs
              label="Setup steps"
              tabs={STEPS}
              value={String(step)}
              onValueChange={(id) => {
                const n = Number(id);
                if (n < step) goBackTo(n); // only back: steps are reached with Next
              }}
              className="max-w-full overflow-x-auto"
            />
          )}
        </header>

        {simulate && (
          <p className="mt-4 rounded-xl border-[1.5px] border-dashed border-zinc-400 dark:border-zinc-500 bg-zinc-900/5 dark:bg-white/10 px-3.5 py-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Simulation: pretending this is a {SIM_LABEL[simulate]} computer ({LEVEL_LABEL[simulate].toLowerCase()}). Downloads
            and tests are simulated and nothing is saved.
          </p>
        )}

        <div className="mt-5">{body}</div>

        <div className="relative mt-4">
          <Toasts ref={toasts} />
        </div>
      </section>
    </main>
  );
}
