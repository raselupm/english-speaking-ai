import { ArrowRight, Check, Lightbulb, Mic, Sparkles, Star, Trophy, MessageCircle } from 'lucide-react';
import { MagneticButton } from 'motion-brew/magnetic-button';
import { formatTime } from './speech.js';

/** Right-hand lesson panel: week/day info, speaking challenges, words, patterns, grammar, phrase, examples, convo. */
export default function LessonPanel({ view, onNextDay }) {
  const l = view.lesson;
  const lp = view.lp;
  if (!l || !lp) return null;
  const needed = l.wordsNeeded || l.words.length;
  const said = l.words.filter((w) => lp.wordsUsed.includes(w)).length;
  const pct = lp.completed || !needed ? 100 : Math.min(100, (said / needed) * 100);
  const chs = l.challenges || [];
  const examples = (l.vocabulary || []).filter((v) => v.example).map((v) => `${v.word}: ${v.example}`);
  const fresh = new Set(view.fresh || []);

  return (
    <aside className="lesson-panel panel min-h-0 overflow-y-auto p-5 pb-6" aria-label="Today's lesson">
      <p className="day-kicker">Day {l.day} of 30 · Week {l.week}{l.type === 'assessment' ? ' · Speaking test' : ''}</p>
      <h2 className="mt-1 text-[1.55rem] font-bold leading-tight">{l.title}</h2>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">{l.objective || l.goal}</p>

      {lp.completed && (
        <div className="lesson-done">
          <p className="done-title"><Trophy className="icon" />Day complete!</p>
          {l.day < 30 && (
            <MagneticButton size="sm" onClick={onNextDay} className="rounded-full bg-zinc-900 dark:bg-white px-5 font-bold text-white">
              Day {l.day + 1} <ArrowRight className="icon" />
            </MagneticButton>
          )}
        </div>
      )}

      <h3 className="panel-h">
        <span className="title"><Mic className="icon" />Speaking challenges</span>
        <span className="count">{chs.length ? `${Math.min(lp.completed ? chs.length : lp.challengesDone, chs.length)} / ${chs.length}` : ''}</span>
      </h3>
      <ul className="challenges">
        {chs.map((c, i) => {
          const done = lp.completed || i < lp.challengesDone;
          const running = !done && lp.challenge && lp.challenge.active && lp.challenge.index === i;
          const what = c.kind === 'talk' ? `Talk ${formatTime(c.seconds)}` : c.kind === 'questions' ? `Ask ${c.count} questions` : `Role-play, ${c.turns} turns`;
          const Icon = done ? Check : c.kind === 'talk' ? Mic : c.kind === 'questions' ? MessageCircle : Star;
          return (
            <li key={i} className={done ? 'done' : running ? 'running' : ''}>
              <Icon className="icon" />
              <span><b>{what}</b> {c.prompt}</span>
            </li>
          );
        })}
      </ul>

      <h3 className="panel-h">
        <span className="title"><Star className="icon" />Words to say</span>
        <span className="count">{lp.completed ? <><Check className="icon" />Done</> : `${Math.min(said, needed)} / ${needed}`}</span>
      </h3>
      <div className="chips">
        {l.words.map((w) => {
          const used = lp.wordsUsed.includes(w);
          return (
            <span key={w} className={`chip${used ? ' used' : ''}${fresh.has(w) ? ' pop' : ''}`}>{w}</span>
          );
        })}
      </div>
      <div className="bar small"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>

      <h3 className="panel-h">
        <span className="title"><MessageCircle className="icon" />How to say it</span>
      </h3>
      <ul className="patterns">
        {(l.patterns || []).map((t, i) => <li key={i}>{t}</li>)}
      </ul>

      {l.grammar && (
        <div className="grammar">
          <h3 className="panel-h">
            <span className="title"><Lightbulb className="icon" />{l.grammar.title}</span>
          </h3>
          <p>{l.grammar.explanation}</p>
          <ul className="examples">
            {(l.grammar.examples || []).map((t, i) => <li key={i}>{t}</li>)}
          </ul>
        </div>
      )}

      {l.phrases && l.phrases.length > 0 && (
        <div className="phrase">
          <h3 className="panel-h">
            <span className="title"><Sparkles className="icon" />Phrase of the day</span>
          </h3>
          <p>{l.phrases.join('  ·  ')}</p>
        </div>
      )}

      {examples.length > 0 && (
        <details className="more">
          <summary>Word examples</summary>
          <ul className="examples">{examples.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </details>
      )}
      {l.conversation && l.conversation.length > 0 && (
        <details className="more">
          <summary>Practice conversation</summary>
          <ul className="convo">{l.conversation.map((c, i) => <li key={i}>{`${c.speaker}: ${c.text}`}</li>)}</ul>
        </details>
      )}
    </aside>
  );
}
