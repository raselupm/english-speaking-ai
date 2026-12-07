import { ArrowLeft, ArrowRight, Lock, MessageSquare, Sparkles } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { PillTabs } from 'motion-brew/pill-tabs';
import { TiltCard } from 'motion-brew/tilt-card';
import { API_PRESETS } from '../choice.js';
import { GHOST, PRIMARY } from '../ui.js';

const FIT_LABEL = { rec: 'Recommended', fits: 'Fits', slow: 'Slow here', 'too-big': 'Too big' };
const FIT_TONE = {
  rec: 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900',
  fits: 'bg-zinc-900/5 dark:bg-white/10 text-zinc-900 dark:text-zinc-100',
  slow: 'bg-zinc-900/5 dark:bg-white/10 text-zinc-900 dark:text-zinc-100',
  'too-big': 'bg-red-600-600/10 dark:bg-red-600-400/10 text-[#ff9db0]',
};

/** One of the three "brain" cards. Clicking anywhere on it selects that brain (inner controls do the rest). */
function BrainCard({ selected, onSelect, icon: Icon, title, tag, children }) {
  return (
    <TiltCard
      maxTilt={5}
      hoverScale={1.01}
      glare={false}
      onClick={onSelect}
      className={`cursor-pointer rounded-[20px] border-2 p-4 transition-colors md:p-5 ${
        selected
          ? 'border-zinc-400 dark:border-zinc-500 bg-zinc-900/5 dark:bg-white/10 '
          : 'border-white/10 bg-white/[0.04] hover:border-zinc-400 dark:border-zinc-500'
      }`}
    >
      <div className="flex gap-3.5">
        <span
          aria-hidden="true"
          className={`mt-1.5 size-[18px] shrink-0 rounded-full border-2 ${selected ? 'border-zinc-400 dark:border-zinc-500 bg-zinc-900 dark:bg-white' : 'border-white/40'}`}
        />
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-lg font-bold">
            <Icon className="size-5 shrink-0 text-zinc-900 dark:text-zinc-100" aria-hidden="true" />
            {title}
            {tag && <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-bold text-zinc-600 dark:text-zinc-400">{tag}</span>}
          </h3>
          {children}
        </div>
      </div>
    </TiltCard>
  );
}

/** Step 2: pick the brain – local model, cloud API key, an assistant on this PC, or a custom command. */
export default function BrainStep({ data, form, setForm, onBack, onNext }) {
  const { recommendation: rec, harnesses, ollama, settings } = data;
  const installed = new Set(ollama.installedModels || []);
  const pick = (patch) => setForm((f) => ({ ...f, ...patch }));
  const normUrl = form.apiUrl.replace(/\/+$/, '');
  const presetValue = API_PRESETS.some((p) => p.id === normUrl) ? normUrl : '';

  return (
    <div>
      <div className="grid gap-3.5">
        <BrainCard selected={form.provider === 'ollama'} onSelect={() => pick({ provider: 'ollama' })} icon={Lock} title="On this computer" tag="Free · Private">
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">An AI model runs on this computer. Nothing the child says leaves the computer. One-time download.</p>
          <div className="mt-3 grid gap-2">
            {rec.tiers.map((t) => {
              const on = form.provider === 'ollama' && form.model === t.id;
              const fit = t.recommended ? 'rec' : t.fit;
              const have = installed.has(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={t.fit === 'too-big'}
                  aria-pressed={on}
                  title={t.reason || undefined}
                  onClick={() => pick({ provider: 'ollama', model: t.id })}
                  className={`flex w-full min-w-0 items-center gap-3 rounded-2xl border-[1.5px] px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    t.recommended ? 'border-zinc-400 dark:border-zinc-500' : 'border-transparent'
                  } ${on ? 'bg-zinc-900/5 dark:bg-white/10' : 'bg-black/20 hover:bg-black/30'}`}
                >
                  <span aria-hidden="true" className={`size-3.5 shrink-0 rounded-full border-2 ${on ? 'border-zinc-400 dark:border-zinc-500 bg-zinc-900 dark:bg-white' : 'border-white/40'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{t.label}</span>
                    <span className="block text-sm text-zinc-600 dark:text-zinc-400 break-words">{t.note}</span>
                    <span className="block text-xs text-zinc-500 break-words">
                      {t.sizeGB} GB · {t.quality} · {t.speed}
                      {have ? ' · downloaded' : ''}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${FIT_TONE[fit]}`}>{FIT_LABEL[fit]}</span>
                </button>
              );
            })}
          </div>
        </BrainCard>

        <BrainCard selected={form.provider === 'openai'} onSelect={() => pick({ provider: 'openai' })} icon={Sparkles} title="Cloud AI with an API key" tag="OpenRouter-compatible">
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">Best for small computers. Works with OpenRouter, OpenAI, Groq, or any OpenAI-compatible server.</p>
          <div className="mt-3 grid gap-3" onFocus={() => pick({ provider: 'openai' })}>
            <PillTabs
              label="Presets"
              tabs={API_PRESETS.map((p) => ({ id: p.id, label: p.label }))}
              value={presetValue}
              onValueChange={(id) => pick({ provider: 'openai', apiUrl: id })}
              className="max-w-full overflow-x-auto"
            />
            <label className="grid gap-1 text-sm font-bold text-zinc-600 dark:text-zinc-400">
              Base URL
              <input
                type="url"
                value={form.apiUrl}
                placeholder="https://openrouter.ai/api/v1"
                autoComplete="off"
                onChange={(e) => pick({ provider: 'openai', apiUrl: e.target.value })}
                className="w-full rounded-xl border-[1.5px] border-white/15 bg-black/30 px-3 py-2.5 font-normal text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 dark:border-zinc-500 focus:outline-none"
              />
            </label>
            <label className="grid gap-1 text-sm font-bold text-zinc-600 dark:text-zinc-400">
              API key
              <input
                type="password"
                value={form.apiKey}
                placeholder={settings.openai.hasKey ? `saved key ${settings.openai.keyHint} – leave empty to keep it` : 'sk-…'}
                autoComplete="off"
                onChange={(e) => pick({ provider: 'openai', apiKey: e.target.value })}
                className="w-full rounded-xl border-[1.5px] border-white/15 bg-black/30 px-3 py-2.5 font-normal text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 dark:border-zinc-500 focus:outline-none"
              />
            </label>
            <label className="grid gap-1 text-sm font-bold text-zinc-600 dark:text-zinc-400">
              Model
              <input
                type="text"
                value={form.apiModel}
                placeholder="e.g. openai/gpt-4o-mini"
                autoComplete="off"
                onChange={(e) => pick({ provider: 'openai', apiModel: e.target.value })}
                className="w-full rounded-xl border-[1.5px] border-white/15 bg-black/30 px-3 py-2.5 font-normal text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 dark:border-zinc-500 focus:outline-none"
              />
            </label>
            <p className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <Lock className="mt-0.5 size-4 shrink-0 text-zinc-900 dark:text-zinc-100" aria-hidden="true" />
              With a cloud API, what the child says is sent to that provider. The key is saved only on this computer.
            </p>
          </div>
        </BrainCard>

        <BrainCard selected={form.provider === 'cli'} onSelect={() => pick({ provider: 'cli' })} icon={MessageSquare} title="AI assistant already on this computer">
          <p className="mt-1 text-zinc-600 dark:text-zinc-400">Use an AI coding assistant you already have and are signed in to. Replies are slower.</p>
          <div className="mt-3 grid gap-2">
            {harnesses.map((h) => {
              const on = form.provider === 'cli' && form.cli === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  disabled={!h.installed}
                  aria-pressed={on}
                  onClick={() => pick({ provider: 'cli', cli: h.id })}
                  className={`flex w-full min-w-0 items-center gap-3 rounded-2xl border-[1.5px] border-transparent px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    on ? 'bg-zinc-900/5 dark:bg-white/10' : 'bg-black/20 hover:bg-black/30'
                  }`}
                >
                  <span aria-hidden="true" className={`size-3.5 shrink-0 rounded-full border-2 ${on ? 'border-zinc-400 dark:border-zinc-500 bg-zinc-900 dark:bg-white' : 'border-white/40'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{h.label}</span>
                    <span className="block text-sm text-zinc-600 dark:text-zinc-400 break-words">
                      {h.installed ? h.version || 'installed' : 'Not installed on this computer'}
                      {h.tested ? '' : ' · not tested yet'}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${h.installed ? FIT_TONE.fits : FIT_TONE['too-big']}`}>
                    {h.installed ? 'Found' : 'Not found'}
                  </span>
                </button>
              );
            })}
            <label className="mt-1 grid gap-1 text-sm font-bold text-zinc-600 dark:text-zinc-400">
              Custom command
              <input
                type="text"
                value={form.customCmd}
                placeholder="any command: prompt on stdin, reply on stdout"
                autoComplete="off"
                onChange={(e) => pick({ provider: 'cli', cli: 'custom', customCmd: e.target.value })}
                className="w-full rounded-xl border-[1.5px] border-white/15 bg-black/30 px-3 py-2.5 font-normal text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-400 dark:border-zinc-500 focus:outline-none"
              />
            </label>
          </div>
        </BrainCard>
      </div>

      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <MagneticButton variant="ghost" onClick={onBack} className={GHOST}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Back
        </MagneticButton>
        <MagneticButton onClick={onNext} className={PRIMARY}>
          Next <ArrowRight className="size-4" aria-hidden="true" />
        </MagneticButton>
      </div>
    </div>
  );
}
