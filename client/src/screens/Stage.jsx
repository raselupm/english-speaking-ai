import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { ShimmerText } from 'motion-brew/shimmer-text';
import { Toasts } from '../components/Toasts.jsx';
import { getJson } from '../lib/api.js';
import { clog } from '../lib/clog.js';
import { progressReady } from '../lib/progress.js';
import Orb from '../components/Orb.jsx';
import { LessonEngine } from '../stage/lessonEngine.js';
import { PHASE_LABEL, PREVIEW as URL_PREVIEW } from '../stage/config.js';
import { AiCaption, ChildCaption } from '../stage/Captions.jsx';
import LessonPanel from '../stage/LessonPanel.jsx';
import { ChallengeChip, Confetti, FinishCard, RepeatCard, TalkHud } from '../stage/Overlays.jsx';
import '../stage/stage.css';

const TOAST_KIND = { warn: 'warning', error: 'error', info: 'info' };

/**
 * Lesson stage. Props come from the landing (Start): the AudioContext and mic stream were created inside the Start
 * click, so this screen uses them and never asks for the microphone again.
 */
export default function Stage({ age, bandId, day, audioCtx, micStream, preview, debug, onBack }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([getJson(`/api/curriculum?age=${age}`), progressReady])
      .then(([data]) => {
        if (alive) setPlan(data);
      })
      .catch((err) => {
        clog.error('plan_load_failed', { message: err.message });
        if (alive) setError('Could not load the lesson. Is the Sophia server running?');
      });
    return () => {
      alive = false;
    };
  }, [age]);

  if (error) {
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div>
          <p className="mb-4 text-lg font-semibold text-red-600 dark:text-red-400">{error}</p>
          <MagneticButton variant="ghost" onClick={onBack}><ArrowLeft className="icon" /> My plan</MagneticButton>
        </div>
      </div>
    );
  }
  if (!plan) {
    return (
      <div className="grid h-dvh place-items-center">
        <ShimmerText text="Getting Sophia ready…" as="p" className="text-xl text-zinc-900 dark:text-zinc-100" />
      </div>
    );
  }
  return (
    <LessonView
      age={age}
      bandId={bandId || plan.profile.id}
      day={day}
      plan={plan}
      audioCtx={audioCtx}
      micStream={micStream}
      preview={Boolean(preview) || URL_PREVIEW}
      debug={Boolean(debug)}
      onBack={onBack}
    />
  );
}

function LessonView({ age, bandId, day, plan, audioCtx, micStream, preview, debug, onBack }) {
  const [view, setView] = useState(null);
  const engineRef = useRef(null);
  const orbRef = useRef(null);
  const toastRef = useRef(null);
  const toastIdRef = useRef(null);

  // The engine lives for the mounted stage. Effects re-run in StrictMode, so dispose cleans everything up.
  useEffect(() => {
    const engine = new LessonEngine({
      age, bandId, day, plan, audioCtx, preview, debug,
      onWord: () => orbRef.current && orbRef.current.pulse(),
    });
    engineRef.current = engine;
    setView(engine.view);
    const unsubscribe = engine.subscribe(setView);
    const onPageHide = () => engine.end('page_hide');
    window.addEventListener('pagehide', onPageHide);
    engine.start();
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      unsubscribe();
      engine.dispose();
      engineRef.current = null;
    };
  }, [age, bandId, day, plan, audioCtx, preview, debug]);

  // Notices go to the toast stack. Only the newest one stays up.
  const notice = view && view.notice;
  useEffect(() => {
    const handle = toastRef.current;
    if (!handle) return;
    if (toastIdRef.current) {
      handle.dismiss(toastIdRef.current);
      toastIdRef.current = null;
    }
    if (!notice) return;
    const engine = engineRef.current;
    toastIdRef.current = handle.push({
      kind: TOAST_KIND[notice.kind] || 'info',
      title: notice.msg,
      duration: 0,
      action: notice.retry && engine ? { label: 'Try again', onClick: () => engine.retryListening() } : undefined,
    });
  }, [notice]);

  if (!view) return null;

  const phase = view.phase;
  const listening = phase === 'listening' || phase === 'challenge';
  const leave = (reason) => {
    if (engineRef.current) engineRef.current.end(reason);
    if (micStream) micStream.getTracks().forEach((t) => t.stop()); // the mic is released when leaving the lesson
    onBack();
  };
  const level = plan.profile ? plan.profile.label.replace(/\s*\(.*\)/, '') : '';

  return (
    <div className="stage grid h-dvh grid-cols-[minmax(0,1fr)_340px] gap-5 p-4 max-[900px]:grid-cols-1 max-[900px]:p-3" data-phase={phase}>
      <div className="flex min-h-0 flex-col gap-3">
        <header className="flex items-center gap-3">
          <MagneticButton variant="ghost" size="sm" onClick={() => leave('back_to_plan')} title="Back to my plan" className="rounded-full border-[1.5px] border-[var(--line)]">
            <ArrowLeft className="icon" /> My plan
          </MagneticButton>
          <span className="ml-auto font-semibold text-zinc-600 dark:text-zinc-400">Age {age} · {level}</span>
          <span className="phase-pill" data-phase={phase}>{PHASE_LABEL[phase] || phase}</span>
        </header>

        <section className="orb-wrap relative flex-1">
          <Orb ref={orbRef} micStream={micStream} audioCtx={audioCtx} listening={listening} />
          <TalkHud talk={view.talk} />
          <FinishCard
            finish={view.finish}
            onNext={() => engineRef.current && engineRef.current.nextDay()}
            onPlan={() => leave('finish_card_plan')}
          />
        </section>

        <section className="captions" data-style={view.captionStyle} aria-live="polite">
          <AiCaption ai={view.ai} />
          <ChildCaption child={view.child} />
        </section>

        <ChallengeChip chip={view.chip} />
        <RepeatCard card={view.repeat} />

        <div className="min-h-0">
          <Toasts ref={toastRef} />
        </div>
      </div>

      <LessonPanel view={view} onNextDay={() => engineRef.current && engineRef.current.nextDay()} />

      {preview && (
        <div className="fixed bottom-2.5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white dark:bg-zinc-900 px-4 py-2 text-sm font-semibold">
          <Lock className="icon" /> Preview mode: all days open, progress is not saved
        </div>
      )}
      <Confetti pieces={view.confetti} />
    </div>
  );
}
