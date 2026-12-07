import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { clog } from '../lib/clog.js';

/**
 * Sophia's voice orb: the one custom visual on the stage (the owner chose to keep it).
 * CSS (stage/stage.css, .orb*) draws it from data-phase on the stage root:
 *   idle breathes, thinking swirls faster, listening/challenge swells with --mic-level, speaking pulses, done glows yellow.
 * The mic level is read every animation frame from an AnalyserNode of the mic stream and written as --mic-level on
 * this element (not on documentElement). `pulse()` gives a small bump on each spoken word.
 */
const Orb = forwardRef(function Orb({ micStream, audioCtx, listening }, ref) {
  const orbRef = useRef(null);
  const bodyRef = useRef(null);
  const listeningRef = useRef(listening);
  listeningRef.current = listening;

  useImperativeHandle(ref, () => ({
    pulse() {
      const body = bodyRef.current;
      if (!body || !body.animate) return;
      body.animate([{ scale: 1 }, { scale: 1.05 }, { scale: 1 }], { duration: 260, easing: 'ease-out' });
    },
  }), []);

  useEffect(() => {
    if (!micStream) return undefined;
    let ctx = null;
    let source = null;
    let raf = 0;
    let level = 0;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      ctx = audioCtx && audioCtx.state !== 'closed' ? audioCtx : new Ctx();
      ctx.resume?.().catch(() => {});
      source = ctx.createMediaStreamSource(micStream);
      const analyser = ctx.createAnalyser(); // not connected to the speakers: no feedback
      analyser.fftSize = 512;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const loop = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        const target = listeningRef.current ? Math.min(1, rms * 6) : 0;
        level += (target - level) * 0.3;
        if (orbRef.current) orbRef.current.style.setProperty('--mic-level', level.toFixed(3));
        raf = requestAnimationFrame(loop);
      };
      loop();
    } catch (err) {
      clog.warn('level_meter_failed', { message: err.message });
    }
    return () => {
      cancelAnimationFrame(raf);
      try { source?.disconnect(); } catch (_) { /* gone */ }
      if (ctx && ctx !== audioCtx) ctx.close().catch(() => {});
      if (orbRef.current) orbRef.current.style.setProperty('--mic-level', '0');
    };
  }, [micStream, audioCtx]);

  return (
    <div ref={orbRef} className="orb" aria-hidden="true">
      <div className="orb-halo" />
      <div ref={bodyRef} className="orb-body">
        <div className="orb-blobs">
          <i className="orb-blob b1" /><i className="orb-blob b2" /><i className="orb-blob b3" /><i className="orb-blob b4" />
        </div>
        <div className="orb-shine" />
      </div>
    </div>
  );
});

export default Orb;
