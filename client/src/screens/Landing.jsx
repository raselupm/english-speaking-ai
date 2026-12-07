import { useEffect, useMemo, useRef, useState } from 'react';
import { RollingStepper } from 'motion-brew/rolling-stepper';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { RoadmapCard } from 'motion-brew/roadmap-card';
import { TiltCard } from 'motion-brew/tilt-card';
import { ProfileMenu } from 'motion-brew/profile-menu';
import { Toasts } from '../components/Toasts.jsx';
import { Check, Lock, Mic } from 'lucide-react';
import { Progress, progressReady } from '../lib/progress.js';
import { getJson } from '../lib/api.js';
import { clog } from '../lib/clog.js';
import DayTile from '../landing/DayTile.jsx';
import ClearProgress from '../landing/ClearProgress.jsx';
import {
  AGE_STORAGE_KEY,
  FALLBACK_PROFILES,
  MAX_AGE,
  MIN_AGE,
  TOTAL_DAYS,
  UNSUPPORTED_MIC_MESSAGE,
  micHelp,
  profileFor,
} from '../landing/plan.js';
import { cn } from '../landing/cn.js';

/**
 * Start screen: age → 30-day plan → pick a day → Start.
 *   onStart({ age, bandId, day, audioCtx, micStream, preview, debug })  – called after the mic is allowed
 *   onOpenSetup()                                                        – "Change AI brain"
 * ?preview=1 opens every day and saves nothing; ?debug=1 is passed on to the lesson screen.
 */
export default function Landing({ onStart, onOpenSetup }) {
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const preview = params.has('preview');
  const debug = params.has('debug');

  const [profiles, setProfiles] = useState(FALLBACK_PROFILES);
  const [draftAge, setDraftAge] = useState(MIN_AGE); // what the stepper shows
  const [age, setAge] = useState(null); // chosen age (null until the child picks one)
  const [plan, setPlan] = useState(null); // /api/curriculum response
  const [day, setDay] = useState(null);
  const [activeWeek, setActiveWeek] = useState(0);
  const [, setRefresh] = useState(0); // re-render after progress changes (clear progress)
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState(null); // /api/me
  const [accountOpen, setAccountOpen] = useState(false);
  const [health, setHealth] = useState({ tone: 'warn', text: "Checking Sophia's brain…" });
  const toastRef = useRef(null);
  const audioRef = useRef(null); // playback AudioContext, created inside the Start click
  const planReqRef = useRef(0);

  const notify = (title, kind = 'error') => toastRef.current?.push({ kind, title, duration: 0 });

  const bandId = plan ? plan.profile.id : null;
  const weeks = plan ? plan.weeks || [] : [];
  const lesson = plan && day ? plan.days[day - 1] : null;
  const prog = bandId && day ? Progress.getDay(bandId, day) : null;
  const done = bandId ? new Set(Progress.completedDays(bandId)) : new Set();
  const current = bandId ? Progress.currentDay(bandId) : null;
  const unlocked = (d) => preview || (bandId ? Progress.isUnlocked(bandId, d) : false);
  const level = age !== null ? profileFor(profiles, age)?.label : null;

  const account = me && me.authEnabled && me.user ? me.user : null;
  const canChangeBrain = Boolean(me && !me.setupLocked);

  async function chooseAge(next, via) {
    setDraftAge(next);
    try {
      localStorage.setItem(AGE_STORAGE_KEY, String(next));
    } catch (_) {
      /* storage blocked: the age is just not remembered */
    }
    setAge(next);
    clog('age_selected', { age: next, profile: profileFor(profiles, next)?.id, via });
    const req = ++planReqRef.current;
    try {
      const data = await getJson(`/api/curriculum?age=${next}`);
      if (req !== planReqRef.current) return; // a newer age was chosen while loading
      const id = data.profile.id;
      const d = Progress.currentDay(id);
      setPlan(data);
      setDay(d);
      setActiveWeek(weekIndexOf(data.weeks || [], d));
    } catch (err) {
      if (req !== planReqRef.current) return;
      clog.error('plan_load_failed', { message: err.message });
      notify('Could not load the lesson plan. Is the Sophia server running?');
    }
  }

  function pickDay(d) {
    setDay(d);
    clog('day_selected', { day: d, completed: Progress.getDay(bandId, d).completed });
  }

  // Mount: profiles, saved age (after progress is loaded), account, server health.
  useEffect(() => {
    let alive = true;
    let healthTimer;

    if (preview) clog.warn('preview_mode', {});
    if (debug) clog.warn('debug_mode', {});

    getJson('/api/profiles')
      .then((d) => {
        if (alive && Array.isArray(d.profiles) && d.profiles.length) setProfiles(d.profiles);
      })
      .catch((err) => clog.warn('profiles_load_failed', { message: err.message }));

    progressReady.then(() => {
      if (!alive) return;
      setRefresh((n) => n + 1);
      let saved = NaN;
      try {
        saved = Number(localStorage.getItem(AGE_STORAGE_KEY));
      } catch (_) {
        /* ignore */
      }
      if (saved >= MIN_AGE && saved <= MAX_AGE) chooseAge(saved, 'restored');
    });

    fetch('/api/me')
      .then((r) => r.json())
      .then((d) => alive && setMe(d))
      .catch(() => {});

    async function checkHealth() {
      try {
        const data = await getJson('/api/health');
        if (!alive) return;
        const b = data.bridge || {};
        const t = data.tts || {};
        const brain = b.ok
          ? b.backend === 'ollama' ? `Brain: local (${b.model})` : 'Brain: connected'
          : b.downloading
            ? `Brain: downloading ${b.model || ''} ${b.downloading.pct || 0}%…`
            : 'Brain: offline (practice mode)';
        const voice = t.ready ? 'Voice: natural' : `Voice: ${t.running ? 'warming up…' : 'basic'}`;
        setHealth({ tone: b.ok && t.ready ? 'ok' : 'warn', text: `${brain}  ·  ${voice}` });
        clog('health', { brainOk: Boolean(b.ok), backend: b.backend, model: b.model, brainError: b.error, ttsReady: Boolean(t.ready), ttsError: t.error });
        if ((t.running && !t.ready) || b.downloading) healthTimer = setTimeout(checkHealth, 4000);
      } catch (err) {
        if (!alive) return;
        setHealth({ tone: 'err', text: 'Cannot reach the Sophia server. Is the server running?' });
        clog.error('health_failed', { message: err.message });
      }
    }
    checkHealth();

    return () => {
      alive = false;
      clearTimeout(healthTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Start button. The AudioContext and the speech warm-up happen inside the click (browsers need a gesture). */
  async function start() {
    if (busy || !lesson || !bandId) return;
    if (!audioRef.current) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        try {
          audioRef.current = new Ctx();
        } catch (_) {
          /* no audio context: the lesson screen falls back to the browser voice */
        }
      }
    }
    audioRef.current?.resume?.().catch(() => {});
    warmUpBrowserSpeech();
    clog('start_clicked', { age, day });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      clog.error('mic_unsupported', { secureContext: window.isSecureContext });
      notify(UNSUPPORTED_MIC_MESSAGE);
      return;
    }
    setBusy(true);
    let micStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const track = micStream.getAudioTracks()[0];
      clog('mic_permission', { granted: true, device: track && track.label });
    } catch (err) {
      clog.warn('mic_permission', { granted: false, name: err.name, message: err.message });
      notify(micHelp(err));
      setBusy(false);
      return;
    }
    onStart({ age, bandId, day, audioCtx: audioRef.current, micStream, preview, debug });
  }

  async function signOut() {
    clog('logout', {});
    await fetch('/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    location.href = '/login.html';
  }

  const phases = weeks.map((w) => ({
    title: `Week ${w.week}: ${w.title}`,
    body: `${w.target ? `${w.target}. ` : ''}Days ${w.days[0]}–${w.days[1]}.`,
    focus: rangeOf(w).map((d) => `Day ${d}: ${plan.days[d - 1]?.title ?? ''}`),
  }));
  const week = weeks[activeWeek];

  const startLabel = !prog ? 'Start' : prog.completed ? `Practise Day ${day} again` : prog.turns ? `Continue Day ${day}` : `Start Day ${day}`;

  return (
    <div className="min-h-dvh bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 px-4 py-6 md:px-8">
        {preview && (
          <p className="inline-flex w-fit items-center gap-2 rounded-full border border-zinc-400 dark:border-zinc-500 bg-zinc-900/5 dark:bg-white/10 px-4 py-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <Lock className="size-4" aria-hidden="true" />
            Preview mode – all days open, progress is not saved
          </p>
        )}

        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold md:text-5xl text-zinc-900 dark:text-zinc-100">Talk with Sophia</h1>
            <p className="mt-1 text-zinc-600 dark:text-zinc-400">Speak English in 30 days. Pick your age and a day, then just talk.</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <span
                aria-hidden="true"
                className={cn(
                  'inline-block size-2.5 rounded-full',
                  health.tone === 'ok' && 'bg-zinc-900 dark:bg-white ',
                  health.tone === 'warn' && 'bg-zinc-900 dark:bg-white',
                  health.tone === 'err' && 'bg-red-600',
                )}
              />
              {health.text}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              {canChangeBrain && (
                <MagneticButton type="button" variant="ghost" size="sm" spotlight={false} onClick={onOpenSetup} className="rounded-full border border-white/15">
                  Change AI brain
                </MagneticButton>
              )}
              {account && (
                <MagneticButton type="button" variant="ghost" size="sm" spotlight={false} aria-expanded={accountOpen} onClick={() => setAccountOpen((o) => !o)} className="rounded-full border border-white/15">
                  {account.name || account.email}
                </MagneticButton>
              )}
            </div>
            {account && accountOpen && (
              <ProfileMenu
                name={account.name || account.email}
                email={account.email}
                avatar={account.picture}
                groups={canChangeBrain ? [[{ label: 'Change AI brain', icon: 'activity', onSelect: onOpenSetup }]] : []}
                onSignOut={signOut}
              />
            )}
          </div>
        </header>

        <section aria-labelledby="age-title" className="rounded-3xl border border-white/10 bg-white/5 p-5">
          <h2 id="age-title" className="flex items-center gap-3 text-xl font-bold">
            <StepNum n={1} /> How old are you?
          </h2>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <RollingStepper
              label="Your age"
              value={draftAge}
              min={MIN_AGE}
              max={MAX_AGE}
              onValueChange={(v) => (age !== null ? chooseAge(v, 'stepper') : setDraftAge(v))}
            />
            {age === null && (
              <MagneticButton type="button" size="md" onClick={() => chooseAge(draftAge, 'button')} className="rounded-full bg-zinc-900 dark:bg-white font-bold text-white dark:text-zinc-900">
                Show my plan
              </MagneticButton>
            )}
            {level && <p aria-live="polite" className="font-semibold text-zinc-900 dark:text-zinc-100">Level: {level}</p>}
          </div>
        </section>

        {plan && lesson && (
          <section aria-labelledby="plan-title" className="rounded-3xl border border-white/10 bg-white/5 p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 id="plan-title" className="flex items-center gap-3 text-xl font-bold">
                <StepNum n={2} /> Your 30-day plan
              </h2>
              <span className="font-bold text-zinc-900 dark:text-zinc-100">{done.size} of {TOTAL_DAYS} days done</span>
            </div>
            <div className="mt-3 h-3 overflow-hidden rounded-full border border-white/10 bg-white/10" aria-hidden="true">
              <div className="h-full rounded-full bg-linear-to-r text-zinc-500 text-zinc-500 transition-[width] duration-500" style={{ width: `${(done.size / TOTAL_DAYS) * 100}%` }} />
            </div>

            <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <RoadmapCard
                key={`${bandId}-${weeks.length}`}
                label="Weeks"
                phases={phases}
                defaultPhase={activeWeek}
                autoplay={0}
                onChange={setActiveWeek}
                className="max-w-xl"
              />

              <div className="min-w-0">
                <p className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">
                  {week ? `Week ${week.week}: ${week.title}` : ''}
                </p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Days in this week">
                  {week &&
                    rangeOf(week).map((d) => (
                      <DayTile
                        key={d}
                        day={d}
                        title={plan.days[d - 1]?.title ?? ''}
                        done={done.has(d)}
                        review={Boolean(plan.days[d - 1]?.review)}
                        current={d === current && !done.has(d)}
                        selected={d === day}
                        locked={!unlocked(d)}
                        onSelect={pickDay}
                      />
                    ))}
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                  <TiltCard maxTilt={5} hoverScale={1.01} glare={false} className="rounded-3xl border border-white/10 bg-black/25 p-5">
                    <p className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
                      Day {day} · Week {lesson.week}
                      {prog?.completed && (
                        <span className="ml-2 inline-flex items-center gap-1 text-zinc-900 dark:text-zinc-100">
                          Done <Check className="size-4" aria-hidden="true" />
                        </span>
                      )}
                    </p>
                    <h3 className="mt-1 text-2xl font-bold">{lesson.title}</h3>
                    <p className="mt-1 text-zinc-600 dark:text-zinc-400">{lesson.goal}</p>

                    <ul className="mt-4 flex flex-wrap gap-2" aria-label="Words for today">
                      {(lesson.words || []).map((w) => (
                        <li
                          key={w}
                          className={cn(
                            'rounded-full border border-white/15 bg-white/5 px-3 py-1 font-semibold',
                            prog?.wordsUsed.includes(w) && 'border-zinc-400 dark:border-zinc-500 bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 ',
                          )}
                        >
                          {w}
                        </li>
                      ))}
                    </ul>

                    {(lesson.patterns || []).length > 0 && (
                      <div className="mt-4">
                        <p className="text-sm font-semibold text-zinc-500">Say it like this</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-zinc-600 dark:text-zinc-400">
                          {lesson.patterns.slice(0, 3).map((p) => (
                            <li key={p}>{p}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {(lesson.challenges || []).length > 0 && (
                      <p className="mt-4 flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-100">
                        <Mic className="size-4" aria-hidden="true" />
                        {lesson.challenges.length > 1 ? `${lesson.challenges.length} speaking tests` : lesson.challenges[0].prompt}
                      </p>
                    )}
                  </TiltCard>

                  <div className="flex flex-col items-center justify-center gap-2 text-center">
                    <MagneticButton
                      type="button"
                      size="lg"
                      disabled={busy}
                      onClick={start}
                      className="rounded-full bg-zinc-900 dark:bg-white px-8 text-lg font-bold text-white  disabled:opacity-40"
                    >
                      <Mic className="size-6" aria-hidden="true" />
                      {startLabel}
                    </MagneticButton>
                    <p className="max-w-[22ch] text-sm text-zinc-600 dark:text-zinc-400">Your browser will ask for the microphone – press <b>Allow</b>.</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <ClearProgress
                onCleared={() => {
                  setRefresh((n) => n + 1);
                  const d = Progress.currentDay(bandId);
                  setDay(d);
                  setActiveWeek(weekIndexOf(weeks, d));
                }}
              />
            </div>
          </section>
        )}
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 px-4">
        <Toasts ref={toastRef} className="pointer-events-auto mx-auto max-w-md" />
      </div>
    </div>
  );
}

function StepNum({ n }) {
  return <span aria-hidden="true" className="inline-grid size-7 shrink-0 place-items-center rounded-full bg-zinc-900 dark:bg-white text-sm font-bold text-white dark:text-zinc-900">{n}</span>;
}

function rangeOf(week) {
  const out = [];
  for (let d = week.days[0]; d <= week.days[1]; d++) out.push(d);
  return out;
}

function weekIndexOf(weeks, day) {
  return Math.max(0, weeks.findIndex((w) => day >= w.days[0] && day <= w.days[1]));
}

/** Browser speech warm-up: a silent utterance inside the click (old warmUpBrowserSpeech). */
function warmUpBrowserSpeech() {
  try {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch (_) {
    /* speech not available: nothing to warm up */
  }
}
