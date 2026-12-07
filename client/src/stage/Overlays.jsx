import { ArrowRight, Check, MessageCircle, Mic, Repeat, Star, Trophy } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { TiltCard } from 'motion-brew/tilt-card';
import { UsageRing } from 'motion-brew/usage-ring';

const CHIP_ICONS = { chat: MessageCircle, star: Star, check: Check, repeat: Repeat };

/** Timed talk HUD over the orb. The usage ring shows the talk time against the target. */
export function TalkHud({ talk }) {
  if (!talk) return null;
  const reached = talk.reached;
  return (
    <div className={`talk-hud${reached ? ' reached' : ''}`}>
      <p className="talk-label"><Mic className="icon" />Speaking challenge</p>
      <p className="talk-prompt">{talk.prompt}</p>
      <div className="flex items-center gap-4">
        <div className="talk-clock">{talk.time}<span className="talk-of">/ {talk.target}</span></div>
        <div className="ml-auto origin-right scale-[.55]">
          <UsageRing
            title="Talk time"
            segments={20}
            metrics={[{ label: 'Talk time', value: Math.round(talk.sec), goal: talk.targetSec, unit: 's' }]}
          />
        </div>
      </div>
      <p className="talk-live" aria-live="polite">{talk.live}</p>
    </div>
  );
}

/** Day complete card over the orb: no more questions, just move on. */
export function FinishCard({ finish, onNext, onPlan }) {
  if (!finish) return null;
  return (
    <div className="finish-card" role="dialog" aria-labelledby="finish-title">
      <span className="finish-badge"><Trophy className="icon icon-lg" /></span>
      <h2 id="finish-title" className="finish-title">{finish.title}</h2>
      <p className="finish-sub">{finish.sub}</p>
      <div className="finish-actions">
        {finish.next && (
          <MagneticButton
            size="lg"
            autoFocus
            onClick={onNext}
            className="rounded-full bg-zinc-900 dark:bg-white px-7 text-lg font-bold text-white "
          >
            Go to Day {finish.next.day} <ArrowRight className="icon" />
          </MagneticButton>
        )}
        <MagneticButton
          variant="ghost"
          autoFocus={!finish.next}
          onClick={onPlan}
          className="rounded-full border-[1.5px] border-[var(--line)] text-zinc-900 dark:text-zinc-100"
        >
          <Star className="icon text-zinc-900 dark:text-zinc-100" /> My plan
        </MagneticButton>
      </div>
    </div>
  );
}

const REPEAT_ICON = { success: Check, repeat: Repeat, say: Mic };

/** Repeat-after-correction card ("Your turn! Say it") and the say card ("Your turn! Say:"). */
export function RepeatCard({ card }) {
  if (!card) return null;
  const Icon = REPEAT_ICON[card.variant] || Repeat;
  const classes = ['repeat-card', card.variant === 'success' && 'success', card.variant === 'say' && 'say', card.retry && 'retry']
    .filter(Boolean).join(' ');
  return (
    <TiltCard key={card.key} maxTilt={6} glareOpacity={0.2} className={classes}>
      <span className="repeat-badge"><Icon className="icon" /></span>
      <div className="repeat-body">
        <p className="repeat-label">{card.label}</p>
        {card.text ? <p className="repeat-text">{card.text}</p> : null}
      </div>
      {card.variant === 'repeat' && (
        <span className="repeat-tries" aria-label="Tries">
          {Array.from({ length: Math.max(3, card.attempts + 1) }, (_, i) => (
            <i key={i} className={i < card.attempts ? 'used' : ''} />
          ))}
        </span>
      )}
    </TiltCard>
  );
}

/** Small status chip for question / role-play challenges and results. */
export function ChallengeChip({ chip }) {
  if (!chip) return null;
  const Icon = CHIP_ICONS[chip.icon] || Star;
  return (
    <div className="challenge-chip" aria-live="polite">
      <Icon className="icon" />
      {chip.text}
      {chip.bold != null && <b>{chip.bold}</b>}
      {chip.after}
    </div>
  );
}

export function Confetti({ pieces }) {
  if (!pieces) return null;
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p) => (
        <i
          key={p.key}
          style={{ left: p.left, background: p.color, color: p.color, animationDuration: p.duration, animationDelay: p.delay }}
        />
      ))}
    </div>
  );
}
