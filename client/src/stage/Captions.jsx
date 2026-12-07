import { Fragment, useLayoutEffect, useRef } from 'react';
import { ShimmerText } from 'motion-brew/shimmer-text';
import { tailForCaption } from './speech.js';

/** Karaoke line: all words sit in a wrapping track; the box is one line tall and the track slides to the current line. */
function AiTrack({ ai }) {
  const trackRef = useRef(null);
  const wordRefs = useRef([]);
  const lineTop = useRef(0);

  useLayoutEffect(() => {
    const el = wordRefs.current[ai.pos];
    const track = trackRef.current;
    if (!el || !track) return;
    const top = el.offsetTop;
    if (top === lineTop.current) return;
    lineTop.current = top;
    track.style.transform = `translateY(${-top}px)`;
    // Restart the line-entrance animation for the words on the new line.
    track.classList.remove('line-in');
    void track.offsetWidth;
    track.classList.add('line-in');
  }, [ai.pos]);

  return (
    <div ref={trackRef} className="track">
      {ai.words.map((w, i) => {
        const cls = ai.revealed || i < ai.pos ? 'spoken' : i === ai.pos ? 'current' : '';
        const style = { '--i': i };
        if (i === ai.pos) style['--dur'] = `${ai.dur}ms`;
        return (
          <Fragment key={i}>
            <span ref={(el) => { wordRefs.current[i] = el; }} className={`w ${cls}`} data-text={w} style={style}>{w}</span>{' '}
          </Fragment>
        );
      })}
    </div>
  );
}

export function AiCaption({ ai }) {
  return (
    <div className="ai-caption">
      {ai.thinking ? (
        <div className="track">
          <ShimmerText text="Sophia is thinking…" as="span" className="text-zinc-900 dark:text-zinc-100" />
        </div>
      ) : (
        <AiTrack key={ai.id} ai={ai} />
      )}
    </div>
  );
}

/** Child's words: one line; the end of what they said when it is long. */
export function ChildCaption({ child }) {
  if (!child.text) return <p className="child-caption" />;
  return (
    <p className={`child-caption${child.interim ? ' interim' : ''}`}>
      <span className="label">You:</span>
      <span className="said">{tailForCaption(child.text)}</span>
    </p>
  );
}
