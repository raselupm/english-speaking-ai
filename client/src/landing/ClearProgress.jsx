import { useEffect, useRef, useState } from 'react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { HoldToConfirm } from 'motion-brew/hold-to-confirm';
import { Trash2 } from 'lucide-react';
import { Progress } from '../lib/progress.js';
import { clog } from '../lib/clog.js';
import { CAPTION_STORAGE_KEY, RESET_UNLOCK_MS, plural, progressSummary } from './plan.js';
import { cn } from './cn.js';

/**
 * "Clear my progress": step 1 asks, step 2 asks again with the exact amounts and needs a hold.
 * Both destructive buttons unlock after RESET_UNLOCK_MS and focus starts on the safe choice (owner rule).
 */
export default function ClearProgress({ onCleared }) {
  const [step, setStep] = useState(0); // 0 closed, 1 ask, 2 final
  const [unlocked, setUnlocked] = useState(false);
  const [summary, setSummary] = useState({ days: 0, words: 0 });
  const safeRef = useRef(null);

  useEffect(() => {
    if (!step) return undefined;
    setUnlocked(false);
    const t = setTimeout(() => setUnlocked(true), RESET_UNLOCK_MS);
    safeRef.current?.focus();
    return () => clearTimeout(t);
  }, [step]);

  const close = () => setStep(0);

  if (step === 0) {
    return (
      <MagneticButton
        type="button"
        variant="ghost"
        size="sm"
        spotlight={false}
        onClick={() => {
          clog('progress_reset_step1', {});
          setStep(1);
        }}
        className="rounded-full border border-white/15 text-zinc-600 dark:text-zinc-400 hover:border-red-600/40 dark:border-red-400/40 hover:bg-red-600-600/10 dark:bg-red-600-400/10 hover:text-white"
      >
        <Trash2 className="size-4" aria-hidden="true" />
        Clear my progress
      </MagneticButton>
    );
  }

  if (step === 1) {
    return (
      <div role="alertdialog" aria-labelledby="reset-step1-text" className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-red-600/40 dark:border-red-400/40 bg-red-600-600/10 dark:bg-red-600-400/10 p-4">
        <Trash2 className="size-6 text-red-600 dark:text-red-400" aria-hidden="true" />
        <p id="reset-step1-text" className="min-w-48 flex-1 font-semibold">Clear all progress on this device?</p>
        <MagneticButton ref={safeRef} type="button" variant="ghost" size="sm" spotlight={false} onClick={() => { clog('progress_reset_cancelled', { step: 1 }); close(); }} className="rounded-full border border-white/20">
          Cancel
        </MagneticButton>
        <MagneticButton
          type="button"
          size="sm"
          spotlight={false}
          disabled={!unlocked}
          onClick={() => {
            const s = progressSummary();
            setSummary(s);
            clog('progress_reset_step2', s);
            setStep(2);
          }}
          className={cn('rounded-full bg-red-600 font-bold text-white', !unlocked && 'opacity-40')}
        >
          Yes, clear it
        </MagneticButton>
      </div>
    );
  }

  return (
    <div role="alertdialog" aria-labelledby="reset-step2-text" className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-red-600/40 dark:border-red-400/40 bg-red-600-600/10 dark:bg-red-600-400/10 p-4 ">
      <Trash2 className="size-6 text-red-600 dark:text-red-400" aria-hidden="true" />
      <p id="reset-step2-text" className="min-w-48 flex-1 font-semibold">
        Are you really sure?{' '}
        <b className="text-white">
          {`${plural(summary.days, 'finished day', 'finished days')} and ${plural(summary.words, 'learned word', 'learned words')} will be deleted.`}
        </b>{' '}
        This cannot be undone.
      </p>
      <MagneticButton ref={safeRef} type="button" variant="ghost" size="sm" spotlight={false} onClick={() => { clog('progress_reset_cancelled', { step: 2 }); close(); }} className="rounded-full border border-white/20">
        No, keep my progress
      </MagneticButton>
      <HoldToConfirm
        type="button"
        duration={RESET_UNLOCK_MS}
        disabled={!unlocked}
        icon={<Trash2 className="size-4" aria-hidden="true" />}
        confirmedLabel="Deleted"
        fillClassName="bg-white/30"
        onConfirm={() => {
          Progress.reset();
          try {
            localStorage.removeItem(CAPTION_STORAGE_KEY);
          } catch (_) {
            /* storage blocked: nothing to remove */
          }
          clog.warn('progress_reset', summary);
          setStep(0);
          onCleared();
        }}
        className={cn('rounded-full bg-red-600 font-bold text-white', !unlocked && 'opacity-40')}
      >
        Delete forever
      </HoldToConfirm>
    </div>
  );
}
