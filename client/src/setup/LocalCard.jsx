import { useCallback, useEffect, useState } from 'react';
import { Laptop, RotateCw } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { TiltCard } from 'motion-brew/tilt-card';
import { clog } from '../lib/clog.js';
import { setBrainChoice } from '../lib/brain.js';
import { chat, probe, pull, UNREACHABLE } from '../lib/localModel.js';
import { GHOST, PRIMARY } from './ui.js';

const SUGGESTED = ['gemma3:1b', 'gemma3:4b', 'gemma3:12b'];
const SYSTEM = 'You are "Sophia", a friendly English tutor for children. Reply in one short, cheerful sentence.';
const INPUT = 'w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100';

/** "A model on your computer": the user's own Ollama, checked and downloaded from this browser. */
export default function LocalCard({ selected, onSaved }) {
  const [ollama, setOllama] = useState(null); // null while checking
  const [model, setModel] = useState('gemma3:4b');
  const [custom, setCustom] = useState('');
  const [download, setDownload] = useState(null); // { model, status, percent }
  const [test, setTest] = useState(null); // { model, text, ok }
  const [busy, setBusy] = useState(false);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://your-sophia-address';

  const check = useCallback(async () => {
    setOllama(null);
    setOllama(await probe());
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const chosen = (custom.trim() || model).trim();
  const installed = Boolean(ollama && ollama.running && ollama.models.some((m) => m === chosen || m === `${chosen}:latest`));
  const canUse = Boolean(test && test.ok && test.model === chosen);

  async function startDownload() {
    setBusy(true);
    setDownload({ model: chosen, status: 'Starting…', percent: null });
    clog('local_model_download', { model: chosen });
    try {
      await pull(chosen, ({ status, percent }) => setDownload({ model: chosen, status, percent }));
      setDownload(null);
      await check();
    } catch (err) {
      setDownload(null);
      setTest({ model: chosen, ok: false, text: err.message || UNREACHABLE });
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    setBusy(true);
    try {
      const text = await chat(chosen, [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: 'Hello! Please say hello to me.' },
      ]);
      setTest({ model: chosen, ok: true, text });
    } catch (err) {
      setTest({ model: chosen, ok: false, text: err.message || UNREACHABLE });
    } finally {
      setBusy(false);
    }
  }

  function save() {
    setBrainChoice({ mode: 'local', model: chosen });
    clog('local_model_saved', { model: chosen });
    onSaved();
  }

  return (
    <TiltCard maxTilt={2} glare={false} className={`rounded-[22px] border bg-white p-5 dark:bg-zinc-900 ${selected ? 'border-zinc-900 dark:border-white' : 'border-zinc-300 dark:border-zinc-700'}`}>
      <div className="grid gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-zinc-900 text-white dark:bg-white dark:text-zinc-900">
            <Laptop className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="m-0 text-xl font-bold text-zinc-900 dark:text-zinc-100">A model on your computer</h2>
            <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">
              Your computer runs the model with Ollama. Sophia’s server still checks each lesson turn.
            </p>
          </div>
        </div>

        {ollama === null && <p role="status" className="m-0 text-sm text-zinc-600 dark:text-zinc-400">Checking your computer…</p>}

        {ollama && !ollama.running && (
          <div className="grid gap-2 rounded-2xl border border-zinc-300 p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
            <p className="m-0 font-semibold">Ollama is not answering here.</p>
            <ol className="m-0 grid list-decimal gap-1 pl-5">
              <li>Install Ollama from ollama.com and start it.</li>
              <li>
                Allow this site: set <code className="font-semibold">OLLAMA_ORIGINS={origin}</code> in Ollama’s environment, then restart Ollama.
              </li>
              <li>Chrome may ask to allow access to local devices. Press Allow.</li>
            </ol>
            <div>
              <MagneticButton size="sm" variant="ghost" onClick={check} className={GHOST}>
                <RotateCw className="size-4" aria-hidden="true" /> Check again
              </MagneticButton>
            </div>
          </div>
        )}

        {ollama && ollama.running && (
          <>
            <p className="m-0 text-sm text-zinc-600 dark:text-zinc-400">
              Ollama {ollama.version} is running. Installed here: {ollama.models.length ? ollama.models.join(', ') : 'nothing yet'}.
            </p>

            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Model">
              {SUGGESTED.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={chosen === m}
                  onClick={() => {
                    setModel(m);
                    setCustom('');
                    setTest(null);
                  }}
                  className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${chosen === m ? 'border-zinc-900 bg-zinc-900 text-white dark:border-white dark:bg-white dark:text-zinc-900' : 'border-zinc-300 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300'}`}
                >
                  {m}
                </button>
              ))}
            </div>
            <label className="grid gap-1 text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              Or another Ollama model
              <input className={INPUT} value={custom} onChange={(e) => { setCustom(e.target.value); setTest(null); }} placeholder="e.g. llama3.2:3b" autoComplete="off" spellCheck={false} />
            </label>

            {download && (
              <div className="grid gap-2">
                <p role="status" className="m-0 text-sm text-zinc-700 dark:text-zinc-300">
                  Downloading {download.model}: {download.status}{download.percent != null ? ` ${download.percent}%` : ''}
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={download.percent ?? undefined}>
                  <div className="h-full bg-zinc-900 transition-[width] duration-300 dark:bg-white" style={{ width: `${download.percent ?? 8}%` }} />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {!installed && (
                <MagneticButton size="sm" onClick={startDownload} disabled={busy || !chosen} className={PRIMARY}>
                  Download {chosen}
                </MagneticButton>
              )}
              <MagneticButton size="sm" variant="ghost" onClick={runTest} disabled={busy || !installed} className={GHOST}>
                Test
              </MagneticButton>
              <MagneticButton size="sm" onClick={save} disabled={!canUse || busy} className={PRIMARY}>
                Use this model
              </MagneticButton>
            </div>
            {test && (
              <p role={test.ok ? 'status' : 'alert'} className={`m-0 text-sm ${test.ok ? 'text-zinc-700 dark:text-zinc-300' : 'text-red-600 dark:text-red-400'}`}>
                {test.ok ? `Sophia answered: “${test.text}”` : test.text}
              </p>
            )}
          </>
        )}
      </div>
    </TiltCard>
  );
}
