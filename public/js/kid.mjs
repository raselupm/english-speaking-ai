/**
 * Kid proportions for the 3D avatar – turns the adult mpfb.glb into a ~9-year-old at load time (owner request).
 * No new asset; runs in TalkingHead's onpreprocess hook before morph targets are registered.
 *
 * 1. Face (vertex warp of every head mesh in bind pose, so eyes/brows/lashes/teeth stay aligned):
 *    bigger cranium + forehead, larger eyes (scaled around the eye-bone pivot so eye rotation still works),
 *    smaller nose, shorter + narrower lower face and chin, fuller cheeks. Blend-shape deltas are kept as-is.
 * 2. Body (uniform bone scales – no shear): smaller upper body, shoulders and arms; the head stays near adult size,
 *    as on a real child. Legs are untouched (TalkingHead poses set an absolute hips height).
 *
 * Bind-pose landmarks measured on mpfb.glb (metres, y up, face → +z): eye pivots (±0.032, 1.652, 0.12),
 * nose tip (0, 1.614, 0.176), chin ≈ 1.535, head top ≈ 1.775, back of head z ≈ -0.05.
 */
import * as THREE from 'three';

export const KID = {
  cranium: 0.07, // extra size of the upper head
  eyes: 1.12, // eye opening (lids) scale – eyeballs keep their size, as on a real child
  nose: 0.74, // nose scale (tip + bridge)
  lowerFace: 0.1, // vertical shortening below the eyes
  jaw: 0.08, // narrowing of the jaw / chin
  cheeks: 0.005, // metres pushed outwards
  body: 0.86, // upper-body scale (Spine and everything above it)
  head: 1.08, // compensation on the Neck: head ends at body × head ≈ 0.93 of adult size
  neck: 0.86, // shorter neck (Neck bone y; Head compensates)
};

const EYES = [new THREE.Vector3(0.0325, 1.652, 0.146), new THREE.Vector3(-0.0328, 1.652, 0.146)]; // front of the eye (lid opening)
const NOSE_BASE = new THREE.Vector3(0, 1.608, 0.138);
const CRANIUM_C = new THREE.Vector3(0, 1.64, 0.03);

/** Smooth bind-pose warp of one point (in place). */
function warp(p, isEyeball) {
  const { x, y, z } = p;
  if (y < 1.45) return p; // body: unchanged (handled by bones)

  // Bigger cranium: grow everything above the brow line outwards from the head centre.
  const wc = smoothstep(1.6, 1.72, y);
  if (wc > 0) p.sub(CRANIUM_C).multiplyScalar(1 + KID.cranium * wc).add(CRANIUM_C);

  // Shorter, narrower lower face (front of the face only), fading out at the neck.
  const front = smoothstep(0.0, 0.07, z);
  const wl = smoothstep(1.49, 1.55, y) * smoothstep(1.66, 1.6, y) * front;
  if (wl > 0) {
    p.y = 1.64 - (1.64 - p.y) * (1 - KID.lowerFace * wl);
    p.x *= 1 - KID.jaw * wl * smoothstep(1.62, 1.55, y);
  }

  // Smaller nose (tip, wings and bridge).
  const dn = Math.hypot(x - NOSE_BASE.x, (y - NOSE_BASE.y) * (y > NOSE_BASE.y ? 0.55 : 0.8), Math.max(0, z - NOSE_BASE.z));
  const wn = smoothstep(0.036, 0.012, dn) * smoothstep(0.125, 0.145, z) * smoothstep(0.03, 0.015, Math.abs(x));
  if (wn > 0) p.sub(NOSE_BASE).multiplyScalar(1 - (1 - KID.nose) * wn).add(NOSE_BASE);

  // Bigger-looking eyes: open the lids wider in x/y around the eye front. Eyeballs are not moved (eye bones pivot on them).
  if (!isEyeball) {
    for (const e of EYES) {
      const d = Math.hypot(p.x - e.x, (p.y - e.y) * 1.3, Math.max(0, e.z - 0.012 - p.z) * 2);
      const we = smoothstep(0.03, 0.012, d);
      if (we > 0) {
        const k = (KID.eyes - 1) * we;
        p.x += (p.x - e.x) * k;
        p.y += (p.y - e.y) * k;
      }
    }
  }

  // Fuller cheeks.
  for (const sx of [1, -1]) {
    const d = Math.hypot(x - 0.047 * sx, (y - 1.595) * 0.9, z - 0.11);
    const wk = smoothstep(0.035, 0.0, d);
    if (wk > 0) { p.x += sx * KID.cheeks * 0.6 * wk; p.z += KID.cheeks * wk; }
  }
  return p;
}

export function makeKid(gltf) {
  const v = new THREE.Vector3();
  let meshes = 0;
  gltf.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const P = o.geometry.attributes.position;
    const isEyeball = /high-poly|eye(?!brow|lash)/i.test(o.name);
    let changed = false;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      if (v.y < 1.45) continue;
      const before = v.clone();
      warp(v, isEyeball);
      if (!v.equals(before)) { P.setXYZ(i, v.x, v.y, v.z); changed = true; }
    }
    if (changed) {
      P.needsUpdate = true; // normals kept: the warp is gentle and recomputing would show UV seams on the skin
      o.geometry.computeBoundingSphere();
      meshes++;
    }
  });

  // Child body proportions with uniform bone scales.
  const bone = (name) => {
    let b = null;
    gltf.scene.traverse((o) => { if (o.isBone && o.name.replace('mixamorig', '') === name) b = o; });
    return b;
  };
  const spine = bone('Spine'), neck = bone('Neck');
  if (spine) spine.scale.setScalar(KID.body);
  if (neck) neck.scale.set(KID.head, KID.head * KID.neck, KID.head);
  const head = bone('Head');
  if (head) head.scale.set(1, 1 / KID.neck, 1);
  return { meshes };
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
