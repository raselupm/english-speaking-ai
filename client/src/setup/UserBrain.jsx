import { useMemo, useState } from 'react';
import { Bot, Cloud, KeyRound, Laptop } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { PillTabs } from 'motion-brew/pill-tabs';
import { TiltCard } from 'motion-brew/tilt-card';
import { api } from '../lib/api.js';
import { clog } from '../lib/clog.js';
import { forgetKey, getBrainChoice, keyHint, setBrainChoice } from '../lib/brain.js';
import { API_PRESETS, DEFAULT_API_URL } from './choice.js';
import LocalCard from './LocalCard.jsx';
import { GHOST, PRIMARY } from './ui.js';

const ERRORS = {
  brain_url_not_allowed: 'On this site, use a secure (https) address for a public service.',
  brain_url_invalid: 'That service address does not look right.',
  brain_key_invalid: 'The key looks too short or has a space in it.',
  brain_model_invalid: 'Check the model name (letters, numbers, dots, dashes and slashes).',
  brain_mode_not_available: 'This option is not available on this site yet.',
};

const INPUT = 'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100';

/**
 * "Your AI brain" for every signed-in user. Hosted is the default. "Your own AI key" is set up here and kept in this
 * browser. A local model arrives in Phase C.
 */
export default function UserBrain({ hostedModel, onBack }) {
  const saved = getBrainChoice();
  const [choice, setChoice] = useState(saved.mode);
  const [form, setForm] = useState({
    baseUrl: saved.mode === 'key' ? saved.baseUrl : DEFAULT_API_URL,
    model: saved.mode === 'key' ? saved.model : '',
    apiKey: saved.mode === 'key' ? saved.apiKey : '',
  });
  const [status, setStatus] = useState(null); // { kind: 'ok' | 'error' | 'info', text }
  const [testedFor, setTestedFor] = useState(null); // the exact form values that passed the test
  const [busy, setBusy] = useState(false);
  const formKey = useMemo(() => JSON.stringify(form), [form]);
  const canSave = testedFor === formKey && !busy;
  const hasSavedKey = saved.mode === 'key' && Boolean(saved.apiKey);

  const update = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    setStatus(null);
  };

  async function test() {
    setBusy(true);
    setStatus({ kind: 'info', text: 'Asking the service…' });
    clog('brain_key_test', { presetHost: safeHost(form.baseUrl) });
    try {
      const r = await api('/api/brain/test', { brain: { mode: 'key', ...form } });
      if (r.ok) {
        setTestedFor(formKey);
        setStatus({ kind: 'ok', text: `Sophia answered: “${r.reply}” (${(r.ms / 1000).toFixed(1)} s)` });
      } else {
        setTestedFor(null);
        setStatus({ kind: 'error', text: r.error || 'The service did not answer.' });
      }
    } catch (err) {
      setTestedFor(null);
      setStatus({ kind: 'error', text: ERRORS[err.data?.error] || 'The test did not work. Check the address, key and model.' });
    } finally {
      setBusy(false);
    }
  }

  function save() {
    setBrainChoice({ mode: 'key', ...form });
    setChoice('key');
    clog('brain_key_saved', { presetHost: safeHost(form.baseUrl) });
    setStatus({ kind: 'ok', text: 'Saved in this browser. Sophia will use your key from now on.' });
  }

  function useHosted() {
    setBrainChoice({ mode: 'hosted' });
    setChoice('hosted');
    setStatus({ kind: 'ok', text: 'Sophia’s server model is in use.' });
  }

  function forget() {
    forgetKey();
    setChoice('hosted');
    setForm((f) => ({ ...f, apiKey: '' }));
    setTestedFor(null);
    setStatus({ kind: 'info', text: 'Your key was removed from this browser.' });
  }

  const presetId = API_PRESETS.some((p) => p.id === form.baseUrl) ? form.baseUrl : 'custom';
  const presetTabs = [...API_PRESETS.map((p) => ({ id: p.id, label: p.label })), { id: 'custom', label: 'Other' }];

  return (
    <section className="mx-auto grid w-full max-w-[980px] gap-5 py-4">
      <header className="grid gap-2">
        <h1 className="m-0 text-3xl font-bold text-zinc-900 dark:text-zinc-100 md:text-4xl">Your AI brain</h1>
        <p className="m-0 text-zinc-600 dark:text-zinc-400">Choose who answers Sophia. Your choice is saved in this browser.</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <TiltCard maxTilt={4} glare={false} className={`rounded-[22px] border bg-white p-5 dark:bg-zinc-900 ${choice === 'hosted' ? 'border-zinc-900 dark:border-white' : 'border-zinc-300 dark:border-zinc-700'}`}>
          <div className="grid h-full gap-3">
            <Icon><Cloud className="size-5" aria-hidden="true" /></Icon>
            <h2 className="m-0 text-xl font-bold text-zinc-900 dark:text-zinc-100">Sophia’s server model</h2>
            <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">Nothing to install. Works on any device.</p>
            {hostedModel && <p className="m-0 text-sm font-semibold text-zinc-500">Model: {hostedModel}</p>}
            <div className="mt-auto pt-2">
              <MagneticButton size="sm" disabled={choice === 'hosted'} onClick={useHosted} className={PRIMARY}>
                {choice === 'hosted' ? 'Selected' : 'Use this'}
              </MagneticButton>
            </div>
          </div>
        </TiltCard>

        <TiltCard maxTilt={4} glare={false} className={`rounded-[22px] border bg-white p-5 dark:bg-zinc-900 ${choice === 'key' ? 'border-zinc-900 dark:border-white' : 'border-zinc-300 dark:border-zinc-700'}`}>
          <div className="grid gap-4">
            <div className="flex items-center gap-3">
              <Icon><KeyRound className="size-5" aria-hidden="true" /></Icon>
              <div>
                <h2 className="m-0 text-xl font-bold text-zinc-900 dark:text-zinc-100">Your own AI key</h2>
                <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">Use your account with an AI service. You pay that service.</p>
              </div>
            </div>

            <PillTabs
              label="AI service"
              tabs={presetTabs}
              value={presetId}
              onValueChange={(id) => id !== 'custom' && update('baseUrl', id)}
              className="max-w-full overflow-x-auto"
            />

            <label className="grid gap-1 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Service address
              <input className={INPUT} value={form.baseUrl} onChange={(e) => update('baseUrl', e.target.value)} placeholder="https://…/v1" autoComplete="off" spellCheck={false} />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Model
              <input className={INPUT} value={form.model} onChange={(e) => update('model', e.target.value)} placeholder="e.g. openai/gpt-4o-mini" autoComplete="off" spellCheck={false} />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Your key {hasSavedKey && <span className="font-normal text-zinc-500">(saved, ends …{keyHint(saved)})</span>}
              <input className={INPUT} type="password" value={form.apiKey} onChange={(e) => update('apiKey', e.target.value)} placeholder="Paste your key" autoComplete="off" spellCheck={false} />
            </label>
            <p className="m-0 text-xs text-zinc-500">
              Your key is kept in this browser only and sent with each lesson. Sophia’s server does not save it. Anyone who
              uses this browser profile can read it, so use “Forget key” on a shared computer.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <MagneticButton size="sm" variant="ghost" onClick={test} disabled={busy || !form.apiKey || !form.model} className={GHOST}>
                Test
              </MagneticButton>
              <MagneticButton size="sm" onClick={save} disabled={!canSave} className={PRIMARY}>
                Use this key
              </MagneticButton>
              {hasSavedKey && (
                <button type="button" onClick={forget} className="text-sm font-semibold text-red-600 underline underline-offset-4 dark:text-red-400">
                  Forget key
                </button>
              )}
            </div>
            {status && (
              <p role={status.kind === 'error' ? 'alert' : 'status'} className={`m-0 text-sm ${status.kind === 'error' ? 'text-red-600 dark:text-red-400' : 'text-zinc-700 dark:text-zinc-300'}`}>
                {status.text}
              </p>
            )}
          </div>
        </TiltCard>
      </div>

      <LocalCard selected={choice === 'local'} onSaved={() => setChoice('local')} />

      <div className="flex justify-end">
        <MagneticButton variant="ghost" onClick={onBack} className={GHOST}>
          <Bot className="size-4" aria-hidden="true" /> Back
        </MagneticButton>
      </div>
    </section>
  );
}

function Icon({ children }) {
  return <span className="grid size-11 place-items-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">{children}</span>;
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch (_) {
    return 'invalid';
  }
}
