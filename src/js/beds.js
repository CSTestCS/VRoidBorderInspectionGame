// Getting into and out of cots, cure tanks and the bathtub, and how people rest there.
// Lying down and sitting up pivot about the hips (root = hips - Q * hip height), so bodies roll
// naturally instead of swinging around their feet. Pacing and small habits follow personality.
import * as THREE from 'three';
import { personalityOf } from './personality.js';

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3();
const quatOf = (yaw, tilt, out = new THREE.Quaternion()) => out.setFromEuler(_e.set(tilt, yaw, 0, 'YXZ'));
const smooth = (t) => t * t * (3 - 2 * t);
const kindOf = (ch) => ch.spec?.personality || ch.spec?.premade?.personality || 'calm';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// height of the hips above the root (feet) when standing, in metres
const hipHeight = (ch) => ch.animator.hipsRest.y * (ch.vrm.scene.scale.x || 1);

// put the root so the hips sit at H with orientation Q and the given sit drop
function placeByHips(ch, H, Q, drop = 0) {
  _v.set(0, hipHeight(ch) - drop, 0).applyQuaternion(Q);
  ch.root.position.copy(H).sub(_v);
  ch.root.quaternion.copy(Q);
}
const hipsOf = (ch, drop = 0) => _v.set(0, hipHeight(ch) - drop, 0).applyQuaternion(ch.root.quaternion).add(ch.root.position).clone();

// run a tween on the character's per-frame glide hook; fn(k) with k in 0..1 (eased)
function tween(ch, seconds, fn, ease = smooth) {
  let t = 0;
  return new Promise((res) => {
    ch.glide = (dt) => {
      t = Math.min(1, t + dt / Math.max(0.05, seconds));
      fn(ease(t), t);
      if (t >= 1) { ch.glide = null; res(); }
    };
  });
}
const yawToward = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const lerpAngle = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

// ---- where everything ends up -------------------------------------------------------
// bed: { kind: 'cot' | 'tank' | 'bath', x, z, side, ry, aisle } (see World.buildWard / the tub)
// Resting placement: hips position + orientation + pose.
export function restOf(ch, bed) {
  if (bed.kind === 'tank') return { hips: new THREE.Vector3(bed.x, 0.45 + hipHeight(ch), bed.z), q: quatOf(bed.ry, 0), pose: 'float' };
  const lieQ = quatOf(bed.ry, -Math.PI / 2);
  // lying on the back: hips roughly a third of the body from the head end
  const headDir = UP.clone().applyQuaternion(lieQ); // points from hips toward the head
  if (bed.kind === 'bath') return { hips: new THREE.Vector3(3.3, 0.22, 12.4).addScaledVector(headDir, -0.15), q: lieQ, pose: 'lie' };
  const top = 0.66;
  const headEnd = new THREE.Vector3(bed.x, top + 0.1, bed.side ? bed.z + 0.92 : bed.z - 0.92);
  return { hips: headEnd.addScaledVector(headDir, -0.78 * (ch.look.scale || 1)), q: lieQ, pose: 'lie' };
}
// snap straight into the resting placement (loading a saved ward, reassigning beds)
export function placeAtRest(ch, bed) {
  const r = restOf(ch, bed);
  ch.root.rotation.order = 'YXZ';
  ch.animator.setPose(r.pose, true);
  ch.animator.sitDrop = null;
  placeByHips(ch, r.hips, r.q, 0);
}

// ---- getting in -------------------------------------------------------------------------
export async function enterBed(ch, bed) {
  const P = personalityOf(ch.spec), pace = P.pace || 1, an = ch.animator;
  const T = (s) => s / pace;
  ch.root.rotation.order = 'YXZ';
  an.scripted = true; an.lookTarget = null; ch.lookAt(null);
  const rest = restOf(ch, bed);
  if (bed.kind === 'tank') {
    const start = ch.root.position.clone(), y0 = ch.root.rotation.y, inYaw = yawToward(start, rest.hips);
    await tween(ch, T(0.5), (k) => { ch.root.rotation.y = lerpAngle(y0, inYaw, k); });
    // step up onto the base and into the tank
    const base = new THREE.Vector3(bed.x, 0.35, bed.z);
    await tween(ch, T(1.0), (k, t) => { ch.root.position.lerpVectors(start, base, k); ch.root.position.y = 0.35 * Math.min(1, t * 1.6) + Math.sin(Math.min(1, t * 1.6) * Math.PI) * 0.12; });
    an.play('glance');
    await tween(ch, T(0.8), (k) => { ch.root.rotation.y = lerpAngle(inYaw, bed.ry, k); });
    // the fluid lifts them off their feet
    an.setPose('float'); ch.setFloating(true);
    const from = ch.root.position.clone(), to = new THREE.Vector3(bed.x, 0.45, bed.z);
    await tween(ch, 1.8, (k) => { ch.root.position.lerpVectors(from, to, k); });
    ch.face.eyesClosed = kindOf(ch) === 'nervous' ? 0 : 0.85;
    an.scripted = false;
    return;
  }
  // cot or bath: stand with the back to the bed, sit on it, then lie back
  const start = ch.root.position.clone(), y0 = ch.root.rotation.y;
  let seat, sitDrop, preStand;
  if (bed.kind === 'bath') {
    // step over the rim into the tub, facing the tap end
    preStand = new THREE.Vector3(3.15, 0.1, 12.4);
    const face = yawToward(start, preStand);
    await tween(ch, T(0.4), (k) => { ch.root.rotation.y = lerpAngle(y0, face, k); });
    an.play('lookDown');
    await tween(ch, T(1.1), (k, t) => { ch.root.position.lerpVectors(start, preStand, k); ch.root.position.y = 0.1 * k + Math.sin(t * Math.PI) * 0.42; });
    await tween(ch, T(0.6), (k) => { ch.root.rotation.y = lerpAngle(face, bed.ry, k); });
    seat = new THREE.Vector3(3.05, 0.1, 12.4);
    sitDrop = hipHeight(ch) - 0.14;
  } else {
    // back up to the foot end of the cot
    const footZ = bed.side ? bed.z - 0.95 : bed.z + 0.95, away = bed.side ? -1 : 1;
    preStand = new THREE.Vector3(bed.x, 0, footZ + 0.28 * away);
    await tween(ch, T(0.55), (k) => { ch.root.rotation.y = lerpAngle(y0, bed.ry, k); });
    if (P.nervous > 0.5) { an.play('lookAround'); await sleep(900 / pace); }
    await tween(ch, T(0.6), (k) => { ch.root.position.lerpVectors(start, preStand, k); });
    seat = new THREE.Vector3(bed.x, 0, footZ - 0.12 * away);
    sitDrop = hipHeight(ch) - 0.68;
  }
  // sit down (hips settle over the edge / onto the tub floor)
  an.sitDrop = sitDrop; an.setPose('sit');
  const st0 = ch.root.position.clone();
  await tween(ch, T(0.9), (k) => { ch.root.position.lerpVectors(st0, seat, k); });
  if (kindOf(ch) === 'weary') { an.play('sigh'); await sleep(1200); }
  // lie back: pivot about the hips while they shuffle up the bed; legs swing up as the pose changes
  const H0 = hipsOf(ch, sitDrop), Q0 = ch.root.quaternion.clone();
  an.setPose('lie');
  const H = new THREE.Vector3();
  await tween(ch, T(1.7), (k) => {
    H.lerpVectors(H0, rest.hips, k);
    H.y += Math.sin(k * Math.PI) * 0.05;
    _q.copy(Q0).slerp(rest.q, k);
    placeByHips(ch, H, _q, sitDrop * (1 - k));
  });
  an.sitDrop = null;
  placeByHips(ch, rest.hips, rest.q, 0);
  an.scripted = false;
}

// ---- getting out ------------------------------------------------------------------------
export async function exitBed(ch, bed) {
  const P = personalityOf(ch.spec), pace = P.pace || 1, an = ch.animator;
  const T = (s) => s / pace;
  ch.root.rotation.order = 'YXZ';
  an.scripted = true;
  ch.face.eyesClosed = 0;
  if (bed.kind === 'tank') {
    ch.setFloating(false); an.setPose('idle');
    const from = ch.root.position.clone(), base = new THREE.Vector3(bed.x, 0.35, bed.z);
    await tween(ch, 1.5, (k) => { ch.root.position.lerpVectors(from, base, k); });
    an.play('lookDown');
    const out = bed.aisle.clone(), y0 = ch.root.rotation.y;
    await tween(ch, T(0.4), (k) => { ch.root.rotation.y = lerpAngle(y0, yawToward(base, out), k); });
    await tween(ch, T(1.0), (k, t) => { ch.root.position.lerpVectors(base, out, k); ch.root.position.y = 0.35 * (1 - Math.min(1, t * 1.4)) + Math.sin(Math.min(1, t * 1.4) * Math.PI) * 0.1; });
    ch.root.position.y = 0;
    an.scripted = false;
    return;
  }
  // sit up (pivot about the hips back to the edge / tub floor)
  const sitDrop = bed.kind === 'bath' ? hipHeight(ch) - 0.14 : hipHeight(ch) - 0.68;
  const footZ = bed.side ? bed.z - 0.95 : bed.z + 0.95, away = bed.side ? -1 : 1;
  const seatHips = bed.kind === 'bath' ? new THREE.Vector3(3.05, 0.14, 12.4) : new THREE.Vector3(bed.x, 0.68, footZ - 0.12 * away);
  const H0 = hipsOf(ch, 0), Q0 = ch.root.quaternion.clone(), Q1 = quatOf(bed.ry, 0);
  an.sitDrop = sitDrop; an.setPose('sit');
  const H = new THREE.Vector3();
  await tween(ch, T(1.6), (k) => {
    H.lerpVectors(H0, seatHips, k); H.y += Math.sin(k * Math.PI) * 0.04;
    _q.copy(Q0).slerp(Q1, k);
    placeByHips(ch, H, _q, sitDrop * k);
  });
  // a moment on the edge: tired people take longer and stretch
  if (['weary', 'calm'].includes(kindOf(ch))) { an.play('stretch'); await sleep(1800 / pace); }
  else await sleep(500 / pace);
  // stand up
  const seat = ch.root.position.clone();
  an.sitDrop = null; an.setPose('idle');
  if (bed.kind === 'bath') {
    const stand = new THREE.Vector3(3.15, 0.1, 12.4), out = bed.aisle.clone();
    await tween(ch, T(0.9), (k) => { ch.root.position.lerpVectors(seat, stand, k); });
    const y0 = ch.root.rotation.y, face = yawToward(stand, out);
    await tween(ch, T(0.5), (k) => { ch.root.rotation.y = lerpAngle(y0, face, k); });
    await tween(ch, T(1.1), (k, t) => { ch.root.position.lerpVectors(stand, out, k); ch.root.position.y = 0.1 * (1 - k) + Math.sin(t * Math.PI) * 0.42; });
  } else {
    const stand = new THREE.Vector3(bed.x, 0, footZ + 0.28 * away);
    await tween(ch, T(0.9), (k) => { ch.root.position.lerpVectors(seat, stand, k); });
    await tween(ch, T(0.6), (k) => { ch.root.position.lerpVectors(stand, bed.aisle, k); });
  }
  ch.root.position.y = 0;
  an.scripted = false;
}

// ---- while resting ----------------------------------------------------------------------
// Called every frame for ward patients and bathers: sleepy people doze, anxious ones stay awake
// and look around, chatty ones never quite settle.
export function restingUpdate(ch, dt) {
  const P = personalityOf(ch.spec), f = ch.face, an = ch.animator;
  const s = ch._rest || (ch._rest = { t: 2 + Math.random() * 6, asleep: Math.random() < (P.nervous > 0.5 ? 0.1 : 0.6) });
  s.t -= dt;
  if (s.t <= 0) {
    s.t = 6 + Math.random() * 14;
    // drift in and out of sleep
    const sleepy = 1 - Math.min(0.9, P.nervous + (P.chatter || 0) * 0.5);
    s.asleep = Math.random() < sleepy;
  }
  const want = s.asleep ? 1 : an.pose === 'float' ? 0.6 : 0;
  f.eyesClosed += (want - f.eyesClosed) * Math.min(1, dt * 1.5);
  an.still = s.asleep; // sleepers don't fidget
}
