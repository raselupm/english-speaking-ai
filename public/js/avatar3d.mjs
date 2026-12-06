/**
 * Avatar3D – realistic 3D talking avatar built on TalkingHead (MIT) + three.js.
 *
 * Model: /avatars/mpfb.glb (MakeHuman/MPFB, CC0) – Mixamo rig + ARKit + Oculus viseme blend shapes.
 * Speech: Kokoro audio from /api/tts with exact word + viseme timings → TalkingHead.speakAudio().
 *
 * Exposes window.SunnyAvatar3D = { create(container, opts) → Promise<Avatar3D> } for the classic
 * (non-module) app.js. If WebGL or loading fails, app.js falls back to the 2D SVG face.
 */
import { TalkingHead } from 'talkinghead';
import { makeKid } from './kid.mjs';

const AVATAR_URL = '/avatars/mpfb.glb';
// Sophia is a ~9-year-old: the adult model is reshaped at load (owner request). ?kid=off shows the original adult.
const KID_ON = new URLSearchParams(location.search).get('kid') !== 'off';

class Avatar3D {
  constructor(head) {
    this.head = head;
    this.speaking = false;
  }

  static async create(container, { onProgress, audioCtx } = {}) {
    if (!hasWebGL()) throw new Error('WebGL not available');
    const head = new TalkingHead(container, {
      audioCtx, // created inside the Start click so autoplay rules allow sound
      ttsEndpoint: null, // we bring our own audio (Kokoro via /api/tts)
      lipsyncModules: ['en'],
      lipsyncLang: 'en',
      cameraView: 'head', // face + shoulders: the child should see the mouth clearly
      cameraDistance: 0.4,
      cameraY: 0.35, // default 0 puts the camera above the head (face sits low in a wide frame) // 'head' view sits at z=2; pull back a little so hair isn't cropped
      cameraRotateEnable: false,
      cameraPanEnable: false,
      cameraZoomEnable: false,
      modelFPS: 30,
      avatarMood: 'happy',
      avatarIdleEyeContact: 0.5,
      avatarIdleHeadMove: 0.4,
      avatarSpeakingEyeContact: 0.8,
      avatarSpeakingHeadMove: 0.5,
      lightAmbientIntensity: 2.2,
    });
    await head.showAvatar(
      { url: AVATAR_URL, body: 'F', avatarMood: 'happy', lipsyncLang: 'en' },
      (ev) => {
        if (onProgress && ev && ev.lengthComputable) onProgress(Math.round((ev.loaded / ev.total) * 100));
      },
      (gltf) => {
        if (!KID_ON) return;
        try {
          const t0 = performance.now();
          const r = makeKid(gltf);
          window.clog && clog('kid_avatar', { meshes: r.meshes, ms: Math.round(performance.now() - t0) });
        } catch (err) {
          window.clog && clog.error('kid_avatar_failed', { message: err.message });
        }
      }
    );
    // Render only when visible to save battery.
    document.addEventListener('visibilitychange', () => (document.hidden ? head.stop() : head.start()));
    return new Avatar3D(head);
  }

  /** Must be called from a user gesture (click) so the browser lets audio play. */
  async unlockAudio() {
    const ctx = this.head.audioCtx;
    if (ctx && ctx.state === 'suspended') await ctx.resume();
  }

  /** Start a new utterance (invalidates callbacks from anything queued before). */
  begin() {
    this.stop();
    this.wordIndex = -1;
    this.started = false;
    return this.token;
  }

  /**
   * Queue pre-synthesised Kokoro segments; call repeatedly for sentence-by-sentence streaming.
   * @param segments [{ audio: base64 WAV, words, wtimes, wdurations, visemes, vtimes, vdurations }]
   * @param cb { onStart(), onWord(indexAcrossTheWholeUtterance) }
   */
  async enqueue(segments, { onStart, onWord } = {}) {
    const token = this.token;
    await this.unlockAudio();
    const decoded = [];
    for (const s of segments) {
      const buf = base64ToArrayBuffer(s.audio);
      decoded.push({ ...s, audio: await this.head.audioCtx.decodeAudioData(buf) });
    }
    if (token !== this.token) return;
    this.speaking = true;
    decoded.forEach((seg) => {
      this.head.speakAudio(
        {
          audio: seg.audio,
          words: seg.words,
          wtimes: seg.wtimes,
          wdurations: seg.wdurations,
          visemes: seg.visemes,
          vtimes: seg.vtimes,
          vdurations: seg.vdurations,
        },
        { lipsyncLang: 'en' },
        () => {
          if (token !== this.token) return;
          if (!this.started) {
            this.started = true;
            onStart && onStart();
          }
          this.wordIndex++;
          onWord && onWord(this.wordIndex);
        }
      );
    });
  }

  /** Call after the last enqueue(): fires onEnd when everything queued has been spoken. */
  finish(onEnd) {
    const token = this.token;
    this.head.speakMarker(() => {
      if (token !== this.token) return;
      this.speaking = false;
      onEnd && onEnd();
    });
  }

  stop() {
    this.token = (this.token || 0) + 1;
    this.speaking = false;
    try {
      this.head.stopSpeaking();
    } catch (_) {
      /* not speaking */
    }
  }

  setState(state) {
    try {
      if (state === 'listening') {
        this.head.makeEyeContact(3000);
      } else if (state === 'thinking') {
        this.head.lookAhead ? this.head.lookAhead(800) : null;
      }
    } catch (_) {
      /* optional animations */
    }
  }

  celebrate() {
    try {
      this.head.playGesture('thumbup', 2.5);
      this.head.setMood('happy');
    } catch (_) {
      /* gesture not supported by this model */
    }
  }
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

window.SunnyAvatar3D = { create: Avatar3D.create, base64ToArrayBuffer };
window.dispatchEvent(new Event('sunny-avatar3d-ready'));
