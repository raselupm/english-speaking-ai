/**
 * SunnyFace – an SVG human-like face with blinking, eye glances, expressions and lip-sync.
 *
 *   const face = new SunnyFace(element, { idPrefix: 'stage' });
 *   face.setState('idle' | 'listening' | 'thinking' | 'speaking');
 *   face.startSpeaking(); face.pulse(); face.stopSpeaking();
 *
 * Lip-sync is approximate: browser speechSynthesis gives no audio stream, so the mouth
 * is driven by word-boundary pulses (face.pulse()) plus a natural wobble. To swap in a
 * different avatar (photo-real video, 3D, Lottie), keep this same public API.
 */
(function () {
  'use strict';

  const COLORS = {
    skin: '#f4c7a1',
    skinLight: '#fbdcc0',
    skinShade: '#e2a882',
    hair: '#3b2416',
    hairLight: '#5a3826',
    iris: '#6b4423',
    shirt: '#4f8cff',
    shirtDark: '#3a6fd8',
    lip: '#c4545e',
    mouth: '#6e1b27',
    tongue: '#e0707a',
  };

  const MOUTH = { cx: 200, cy: 292, width: 64 };

  function svgTemplate(p) {
    const c = COLORS;
    return `
<svg class="sunny-svg" viewBox="0 0 400 440" xmlns="http://www.w3.org/2000/svg" data-state="idle">
  <defs>
    <radialGradient id="${p}-skin" cx="45%" cy="40%" r="65%">
      <stop offset="0%" stop-color="${c.skinLight}"/>
      <stop offset="75%" stop-color="${c.skin}"/>
      <stop offset="100%" stop-color="${c.skinShade}"/>
    </radialGradient>
    <radialGradient id="${p}-iris" cx="40%" cy="40%" r="60%">
      <stop offset="0%" stop-color="#a0703f"/>
      <stop offset="100%" stop-color="${c.iris}"/>
    </radialGradient>
    <linearGradient id="${p}-hair" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${c.hairLight}"/>
      <stop offset="100%" stop-color="${c.hair}"/>
    </linearGradient>
    <linearGradient id="${p}-shirt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${c.shirt}"/>
      <stop offset="100%" stop-color="${c.shirtDark}"/>
    </linearGradient>
    <clipPath id="${p}-eye-l"><ellipse cx="148" cy="192" rx="25" ry="19"/></clipPath>
    <clipPath id="${p}-eye-r"><ellipse cx="252" cy="192" rx="25" ry="19"/></clipPath>
    <clipPath id="${p}-mouth-clip"><path class="mouth-clip-path"/></clipPath>
  </defs>

  <!-- body -->
  <path d="M52 440 C62 384 128 360 200 360 C272 360 338 384 348 440 Z" fill="url(#${p}-shirt)"/>
  <path d="M168 362 Q200 392 232 362" fill="none" stroke="${c.shirtDark}" stroke-width="5" stroke-linecap="round"/>
  <rect x="166" y="300" width="68" height="72" rx="24" fill="${c.skinShade}"/>

  <g class="head-group">
    <!-- hair back -->
    <path d="M62 210 C50 90 130 30 205 32 C285 34 355 95 340 215 C338 260 330 300 318 320 L82 320 C70 300 62 260 62 210 Z" fill="url(#${p}-hair)"/>

    <!-- ears -->
    <ellipse cx="74" cy="212" rx="18" ry="27" fill="${c.skinShade}"/>
    <ellipse cx="326" cy="212" rx="18" ry="27" fill="${c.skinShade}"/>
    <ellipse cx="76" cy="212" rx="9" ry="15" fill="${c.skin}"/>
    <ellipse cx="324" cy="212" rx="9" ry="15" fill="${c.skin}"/>

    <!-- head -->
    <ellipse cx="200" cy="200" rx="127" ry="146" fill="url(#${p}-skin)"/>

    <!-- hair front / fringe -->
    <path d="M74 196 C66 96 140 46 208 46 C288 48 342 104 328 196 C318 150 292 122 250 112 C236 134 190 148 150 138 C118 132 92 156 74 196 Z" fill="url(#${p}-hair)"/>
    <path d="M150 138 C170 118 196 104 236 100" fill="none" stroke="${c.hairLight}" stroke-width="4" stroke-linecap="round" opacity=".6"/>

    <!-- brows -->
    <path class="brow brow-l" d="M120 154 Q148 140 176 152" fill="none" stroke="${c.hair}" stroke-width="7" stroke-linecap="round"/>
    <path class="brow brow-r" d="M224 152 Q252 140 280 154" fill="none" stroke="${c.hair}" stroke-width="7" stroke-linecap="round"/>

    <!-- eyes -->
    <g class="eye eye-l">
      <ellipse cx="148" cy="192" rx="25" ry="19" fill="#fff"/>
      <g clip-path="url(#${p}-eye-l)">
        <g class="iris">
          <circle cx="148" cy="193" r="13" fill="url(#${p}-iris)"/>
          <circle cx="148" cy="193" r="6" fill="#1a1a1a"/>
          <circle cx="153" cy="188" r="4" fill="#fff"/>
        </g>
      </g>
      <path d="M122 188 Q148 166 174 188" fill="none" stroke="${c.hair}" stroke-width="3.5" stroke-linecap="round"/>
    </g>
    <g class="eye eye-r">
      <ellipse cx="252" cy="192" rx="25" ry="19" fill="#fff"/>
      <g clip-path="url(#${p}-eye-r)">
        <g class="iris">
          <circle cx="252" cy="193" r="13" fill="url(#${p}-iris)"/>
          <circle cx="252" cy="193" r="6" fill="#1a1a1a"/>
          <circle cx="257" cy="188" r="4" fill="#fff"/>
        </g>
      </g>
      <path d="M226 188 Q252 166 278 188" fill="none" stroke="${c.hair}" stroke-width="3.5" stroke-linecap="round"/>
    </g>

    <!-- nose -->
    <path d="M202 206 Q193 238 196 248 Q204 254 213 248" fill="none" stroke="${c.skinShade}" stroke-width="3.5" stroke-linecap="round"/>

    <!-- cheeks -->
    <circle cx="122" cy="252" r="22" fill="#ff8f8f" opacity=".28"/>
    <circle cx="278" cy="252" r="22" fill="#ff8f8f" opacity=".28"/>

    <!-- mouth -->
    <g class="mouth">
      <path class="mouth-fill" fill="${c.mouth}"/>
      <g clip-path="url(#${p}-mouth-clip)">
        <rect class="teeth" x="${MOUTH.cx - 40}" y="${MOUTH.cy - 16}" width="80" height="14" rx="4" fill="#fff"/>
        <ellipse class="tongue" cx="${MOUTH.cx}" cy="${MOUTH.cy + 30}" rx="22" ry="11" fill="${c.tongue}"/>
      </g>
      <path class="mouth-line" fill="none" stroke="${c.lip}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
    </g>
  </g>
</svg>`;
  }

  /** Mouth outline for an opening amount 0..1 (0 = gentle closed smile). */
  function mouthPath(open) {
    const { cx, cy } = MOUTH;
    const w = MOUTH.width - open * 12; // mouth narrows slightly as it opens
    const lx = cx - w / 2;
    const rx = cx + w / 2;
    const cornerY = cy - 6 + open * 3; // corners lifted = smile
    const topY = cy - 2 - open * 10;
    const bottomY = cy + 8 + open * 46;
    return `M${lx.toFixed(1)} ${cornerY.toFixed(1)} Q${cx} ${topY.toFixed(1)} ${rx.toFixed(1)} ${cornerY.toFixed(1)} Q${cx} ${bottomY.toFixed(1)} ${lx.toFixed(1)} ${cornerY.toFixed(1)} Z`;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  class SunnyFace {
    constructor(container, { idPrefix = 'face', followPointer = false } = {}) {
      container.innerHTML = svgTemplate(idPrefix);
      this.svg = container.querySelector('svg');
      this.irises = [...this.svg.querySelectorAll('.iris')];
      this.mouthFill = this.svg.querySelector('.mouth-fill');
      this.mouthLine = this.svg.querySelector('.mouth-line');
      this.mouthClip = this.svg.querySelector('.mouth-clip-path');
      this.tongue = this.svg.querySelector('.tongue');

      this.state = 'idle';
      this.speaking = false;
      this.open = 0;
      this.renderedOpen = -1;
      this.envelope = 0;
      this.lastPulse = 0;
      this.destroyed = false;

      this._renderMouth(0);
      this._scheduleBlink();
      this._scheduleGlance();
      this._tick = this._tick.bind(this);
      requestAnimationFrame(this._tick);

      if (followPointer) {
        this._onPointer = (e) => {
          if (this.state !== 'idle') return;
          const r = this.svg.getBoundingClientRect();
          const dx = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
          const dy = (e.clientY - (r.top + r.height * 0.45)) / window.innerHeight;
          this.lookAt(dx * 14, dy * 10);
        };
        window.addEventListener('pointermove', this._onPointer);
      }
    }

    setState(state) {
      this.state = state;
      this.svg.dataset.state = state;
      if (state === 'thinking') this.lookAt(7, -7);
      else if (state === 'listening' || state === 'speaking') this.lookAt(0, 0);
    }

    lookAt(x, y) {
      const cx = Math.max(-8, Math.min(8, x));
      const cy = Math.max(-6, Math.min(6, y));
      for (const iris of this.irises) iris.style.transform = `translate(${cx}px, ${cy}px)`;
    }

    startSpeaking() {
      this.speaking = true;
      this.envelope = 0.8;
      this.setState('speaking');
    }

    /** Call on each spoken word boundary for livelier lip movement. */
    pulse(strength = 1) {
      this.envelope = Math.min(1, Math.max(this.envelope, strength));
      this.lastPulse = performance.now();
    }

    stopSpeaking() {
      this.speaking = false;
    }

    destroy() {
      this.destroyed = true;
      clearTimeout(this._blinkTimer);
      clearTimeout(this._glanceTimer);
      if (this._onPointer) window.removeEventListener('pointermove', this._onPointer);
    }

    _tick(t) {
      if (this.destroyed) return;
      let target = 0;
      if (this.speaking) {
        // Without boundary events (some voices), keep a steady floor so the mouth still moves.
        const floor = performance.now() - this.lastPulse > 700 ? 0.65 : 0.3;
        this.envelope = Math.max(floor, this.envelope * 0.93);
        const wobble = (Math.sin(t / 58) + Math.sin(t / 37 + 1.3) + 2) / 4; // 0..1
        target = 0.06 + this.envelope * wobble * 0.85;
      }
      this.open += (target - this.open) * 0.35;
      if (Math.abs(this.open - this.renderedOpen) > 0.004) this._renderMouth(this.open);
      requestAnimationFrame(this._tick);
    }

    _renderMouth(open) {
      const d = mouthPath(open);
      this.mouthFill.setAttribute('d', d);
      this.mouthLine.setAttribute('d', d);
      this.mouthClip.setAttribute('d', d);
      this.tongue.setAttribute('cy', String(MOUTH.cy + 14 + open * 30));
      this.renderedOpen = open;
    }

    _scheduleBlink() {
      this._blinkTimer = setTimeout(() => {
        this._blink();
        if (Math.random() < 0.2) setTimeout(() => this._blink(), 260); // occasional double blink
        this._scheduleBlink();
      }, rand(2200, 5800));
    }

    _blink() {
      this.svg.classList.add('blink');
      setTimeout(() => this.svg.classList.remove('blink'), 120);
    }

    _scheduleGlance() {
      this._glanceTimer = setTimeout(() => {
        if (this.state === 'idle') this.lookAt(rand(-6, 6), rand(-4, 4));
        this._scheduleGlance();
      }, rand(2500, 6500));
    }
  }

  window.SunnyFace = SunnyFace;
})();
