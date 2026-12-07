import { ArrowRight, LoaderCircle } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { ShimmerText } from 'motion-brew/shimmer-text';
import { LEVEL_LABEL } from '../choice.js';
import { PRIMARY } from '../ui.js';

const LEVEL_TONE = {
  low: 'bg-zinc-300 dark:bg-zinc-600',
  mid: 'bg-zinc-500',
  high: 'bg-zinc-900 dark:bg-white',
};

/** Step 1: what this computer has, and which brain fits it. */
export default function ComputerStep({ data, onNext }) {
  if (!data) {
    return (
      <div className="flex items-center gap-3 py-10 text-xl font-semibold text-zinc-900 dark:text-zinc-100" role="status">
        <LoaderCircle className="size-6 shrink-0 animate-spin" aria-hidden="true" />
        <ShimmerText text="Checking your computer…" as="span" />
      </div>
    );
  }
  const { specs, recommendation: rec } = data;
  const tiles = [
    ['System', specs.os],
    ['Processor', `${specs.cpu}${specs.cores ? ` · ${specs.cores} cores` : ''}`],
    ['Memory', `${specs.ramGB} GB${specs.appleSilicon ? ' (shared with graphics)' : ''}`],
    ['Graphics', `${specs.gpu || 'Not detected'}${specs.vramGB ? ` · ${specs.vramGB} GB` : ''}`],
    ['Free space', specs.freeDiskGB != null ? `${specs.freeDiskGB} GB` : 'Unknown'],
    ['Ollama', specs.ollama ? `Installed (${specs.ollama})` : 'Not installed yet'],
  ];

  return (
    <div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3">
        {tiles.map(([k, v]) => (
          <div key={k} className="rounded-2xl border-[1.5px] border-white/10 bg-black/20 px-3.5 py-3">
            <p className="text-xs font-bold uppercase tracking-widest text-zinc-900 dark:text-zinc-100">{k}</p>
            <p className="mt-1 font-semibold break-words text-white">{v}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3.5 rounded-[18px] border-2 border-zinc-400 dark:border-zinc-500 bg-zinc-900/5 dark:bg-white/10 px-4 py-3.5">
        <span className={`shrink-0 rounded-full px-3.5 py-1.5 font-bold text-white dark:text-zinc-900 ${LEVEL_TONE[rec.level] || LEVEL_TONE.mid}`}>
          {LEVEL_LABEL[rec.level] || rec.level}
        </span>
        <p className="min-w-0 flex-1 font-semibold break-words">{rec.summary}</p>
      </div>

      <div className="mt-5 flex justify-end">
        <MagneticButton onClick={onNext} className={PRIMARY}>
          Choose the brain <ArrowRight className="size-4" aria-hidden="true" />
        </MagneticButton>
      </div>
    </div>
  );
}
