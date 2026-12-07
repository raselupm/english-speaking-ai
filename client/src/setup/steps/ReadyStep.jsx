import { ArrowLeft, Check, Download, Mic } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { QuotaGauge } from 'motion-brew/quota-gauge';
import { ShimmerText } from 'motion-brew/shimmer-text';
import { GHOST, PRIMARY } from '../ui.js';

/**
 * Step 3: download (local model only) → Test Sophia (one real reply) → Save.
 * Save stays disabled until a test has passed, so nothing is saved untested.
 */
export default function ReadyStep({ ready, download, testing, tested, saving, onBack, onDownload, onTest, onSave }) {
  const downloadDone = download?.state === 'done';
  const needsDownload = ready.needsDownload && !downloadDone;
  const downloading = download?.state === 'running';

  return (
    <div>
      <div className="rounded-[20px] border-2 border-white/10 bg-black/20 p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-zinc-900 dark:text-zinc-100">Sophia's brain</p>
        <h3 className="mt-1 text-2xl font-bold break-words">{ready.title}</h3>
        <p className="mt-1.5 break-words text-zinc-600 dark:text-zinc-400">{ready.desc}</p>

        {download && (
          <div className="mt-5 grid justify-items-center gap-3">
            <QuotaGauge value={download.pct} goal={100} unit={download.unit} className="w-full max-w-sm" />
            {download.text && (
              <p role="status" aria-live="polite" className="text-center font-semibold break-words text-zinc-600 dark:text-zinc-400">
                {download.text}
              </p>
            )}
          </div>
        )}

        {testing && (
          <div className="mt-5 flex items-center gap-3 text-lg font-semibold text-zinc-900 dark:text-zinc-100" role="status">
            <Mic className="size-5 shrink-0" aria-hidden="true" />
            <ShimmerText text="Sophia is thinking…" as="span" />
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <MagneticButton variant="ghost" onClick={onBack} className={GHOST}>
          <ArrowLeft className="size-4" aria-hidden="true" /> Back
        </MagneticButton>

        {needsDownload && (
          <MagneticButton variant="outline" onClick={onDownload} disabled={downloading} className={GHOST}>
            <Download className="size-4" aria-hidden="true" /> Download {ready.sizeGB} GB
          </MagneticButton>
        )}

        {!needsDownload && (
          <MagneticButton variant="outline" onClick={onTest} disabled={testing || saving} className={GHOST}>
            <Mic className="size-4" aria-hidden="true" /> Test Sophia
          </MagneticButton>
        )}

        <MagneticButton onClick={onSave} disabled={!tested || testing || saving} className={PRIMARY}>
          {saving ? 'Saving…' : 'Save and start'} <Check className="size-4" aria-hidden="true" />
        </MagneticButton>
      </div>
    </div>
  );
}
