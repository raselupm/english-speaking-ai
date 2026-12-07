import { MagneticButton } from 'motion-brew/magnetic-button';
import { cn } from './cn.js';

/** One day in the plan grid. Visual states: done (filled), review (dashed), current (ring), selected (solid). */
export default function DayTile({ day, title, done, review, current, selected, locked, onSelect }) {
  const label = `Day ${day}: ${title}${done ? ' (done)' : ''}${locked ? ' – finish the earlier days first' : ''}`;
  return (
    <MagneticButton
      type="button"
      size="sm"
      variant="ghost"
      strength={0.2}
      spotlight={false}
      disabled={locked}
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={() => onSelect(day)}
      className={cn(
        'h-11 w-11 min-w-11 rounded-2xl border-2 px-0 text-lg font-bold text-zinc-900 dark:text-zinc-100',
        'border-white/15 bg-white/5 hover:border-zinc-400 dark:border-zinc-500',
        review && 'border-dashed',
        done && 'border-zinc-400 dark:border-zinc-500 bg-zinc-900/5 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 ',
        current && !done && 'border-zinc-400 dark:border-zinc-500 ',
        selected && 'border-zinc-400 dark:border-zinc-500 bg-zinc-900 dark:bg-white text-white ',
        locked && 'opacity-30',
      )}
    >
      {day}
    </MagneticButton>
  );
}
