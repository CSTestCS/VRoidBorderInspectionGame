// Body moisture: sweat and soiling soak outward from the skin, region by region, and a blush
// mask for embarrassment. Each skin/cloth surface gets a small "damp" layer painted once with
// propensities (R = sweat, G = soil, B = cheek blush; 1 = the first place to get wet). The
// shaders threshold it against the character's current levels, so soaking spreads smoothly
// over time with no repainting. The same propensities, evaluated per vertex, pick where drips
// fall from.
import * as THREE from 'three';
import { fbm } from '../util.js';

const _m = new THREE.Matrix4();

// humanoid bone position in the body mesh's geometry space (the space Surface paints in)
function bindBone(ch, name) {
  const node = ch.vrm.humanoid.getRawBoneNode(name);
  if (!node) return null;
  // eye bones usually only exist in the face mesh's skeleton
  for (const mesh of [ch.surfBody?.mesh, ch.surfFace?.mesh]) {
    const i = mesh?.skeleton ? mesh.skeleton.bones.indexOf(node) : -1;
    if (i < 0) continue;
    const p = new THREE.Vector3().setFromMatrixPosition(_m.copy(mesh.skeleton.boneInverses[i]).invert());
    return p.applyMatrix4(_m.copy(mesh.bindMatrix).invert());
  }
  return null;
}

// regions: { c: centre, r: radius, w: how early it soaks (1 first), ch: 0 sweat / 1 soil / 2 blush,
//            face: only on the face, n: must face this way, sx: horizontal stretch }
export function dampRegions(ch) {
  if (ch._dampRegions) return ch._dampRegions;
  const B = (n) => bindBone(ch, n);
  const hips = B('hips'), spine = B('spine') || hips, chest = B('chest') || spine, upper = B('upperChest') || chest;
  const neck = B('neck') || upper, head = B('head') || neck;
  const lUp = B('leftUpperLeg'), rUp = B('rightUpperLeg'), lKnee = B('leftLowerLeg'), rKnee = B('rightLowerLeg');
  const lFoot = B('leftFoot'), rFoot = B('rightFoot');
  const lArm = B('leftUpperArm'), rArm = B('rightUpperArm');
  const lEye = B('leftEye'), rEye = B('rightEye');
  const H = ch.analysis.height || 1.6, k = H / 1.6;
  // which way the body faces in geometry space (eyes sit in front of the head bone)
  let fz = 1;
  if (lEye && rEye && head) fz = Math.sign((lEye.z + rEye.z) / 2 - head.z) || 1;
  else if (lFoot && B('leftToes')) fz = Math.sign(B('leftToes').z - lFoot.z) || 1;
  const F = new THREE.Vector3(0, 0, fz), up = new THREE.Vector3(0, 1, 0);
  const depth = (ch.chestDepth || 0.2 * k) * 0.5;
  const R = [];
  const add = (c, r, w, chn, extra = {}) => { if (c) R.push({ c: c.clone(), r: r * k, w, ch: chn, ...extra }); };
  // --- sweat ---
  for (const arm of [lArm, rArm]) if (arm) {
    // armpit: just below the shoulder joint, slightly inward
    add(arm.clone().lerp(new THREE.Vector3(0, arm.y, arm.z), 0.18).addScaledVector(up, -0.07 * k), 0.085, 1, 0);
  }
  add(upper.clone().lerp(neck, 0.35).addScaledVector(F, depth * 0.9), 0.08, 0.92, 0, { n: F });
  add(chest.clone().addScaledVector(F, depth).addScaledVector(up, -0.06 * k), 0.11, 0.8, 0, { n: F });
  add(upper.clone().addScaledVector(F, -depth * 0.8), 0.15, 0.88, 0, { n: F.clone().negate() });
  add(spine.clone().addScaledVector(F, -depth * 0.7), 0.1, 0.6, 0, { n: F.clone().negate() });
  add(neck, 0.07, 0.55, 0);
  if (lEye && rEye) add(lEye.clone().lerp(rEye, 0.5).addScaledVector(up, 0.05 * k).addScaledVector(F, 0.02 * k), 0.06, 0.75, 0, { face: true, n: F, sx: 1.6 });
  else add(head.clone().addScaledVector(up, 0.12 * k).addScaledVector(F, 0.08 * k), 0.06, 0.75, 0, { face: true, n: F, sx: 1.6 });
  // the whole torso, last
  add(chest, 0.3, 0.32, 0);
  // --- soiling: from the crotch out, down the inside of the thighs ---
  if (lUp && rUp) {
    const mid = lUp.clone().lerp(rUp, 0.5);
    const crotch = mid.clone().addScaledVector(up, -0.075 * k);
    add(crotch, 0.085, 1, 1);
    add(crotch.clone().addScaledVector(F, -0.06 * k).addScaledVector(up, 0.025 * k), 0.1, 0.78, 1);
    add(crotch.clone().addScaledVector(F, 0.05 * k).addScaledVector(up, 0.03 * k), 0.07, 0.72, 1);
    for (const [hip, knee, foot] of [[lUp, lKnee, lFoot], [rUp, rKnee, rFoot]]) {
      if (!knee) continue;
      const inward = new THREE.Vector3(mid.x - hip.x, 0, 0).normalize().multiplyScalar(0.045 * k);
      for (let s = 0.15; s <= 1.01; s += 0.17) add(hip.clone().lerp(knee, s).add(inward), 0.06, 0.92 - s * 0.55, 1);
      // a trickle down the inner calf, for the worst of it
      if (foot) for (let s = 0.2; s <= 0.9; s += 0.23) add(knee.clone().lerp(foot, s).add(inward.clone().multiplyScalar(0.7)), 0.04, 0.3 - s * 0.22, 1);
    }
  }
  // --- blush across the cheeks ---
  if (lEye && rEye) for (const e of [lEye, rEye]) add(e.clone().addScaledVector(up, -0.032 * k).addScaledVector(F, 0.03 * k).add(new THREE.Vector3(e.x * 0.25, 0, 0)), 0.042, 1, 2, { face: true, n: F, sx: 1.3 });
  ch._dampRegions = R;
  return R;
}

// propensity of one point (no noise; used for picking drip sources)
export function propAt(R, x, y, z, chn) {
  let best = 0;
  for (const g of R) {
    if (g.ch !== chn) continue;
    const dx = (x - g.c.x) / (g.sx || 1), dy = y - g.c.y, dz = z - g.c.z;
    const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / g.r;
    if (t < 1) best = Math.max(best, g.w * Math.pow(1 - t, 0.7));
  }
  return best;
}

// paint a surface's damp layer (cloth soaks a little later than the skin under it)
export function paintDamp(ch, surf, { cloth = false, face = false } = {}) {
  const R = dampRegions(ch);
  const L = surf.layers.damp;
  const d = L.data;
  const seed = (ch.model?.id?.length || 3) * 7.3;
  for (const g of R) {
    if (g.face && !face) continue;
    if (g.ch === 2 && cloth) continue;
    const scale = cloth ? (g.ch === 1 ? 0.95 : 0.85) : 1;
    surf.paint('damp', g.c, g.r * (g.sx || 1), (i, t, dx, dy, dz) => {
      const tt = g.sx ? Math.hypot(dx / g.sx, dy, dz) / g.r : t;
      if (tt >= 1) return;
      const nz = fbm(dx * 28 + dz * 17 + seed, dy * 28 - seed, 3, 5 + g.ch);
      const v = Math.min(1, g.w * scale * Math.pow(1 - tt, 0.7) * (0.8 + 0.4 * nz));
      const x = v * 255;
      if (x > d[i + g.ch]) d[i + g.ch] = x;
    }, g.n ? { normal: g.n, minFacing: -0.15 } : {});
  }
  L.dirty = true;
  surf.flush();
}

// per-vertex propensities for a mesh's geometry (bind positions), cached on the geometry
export function vertexProps(ch, geometry) {
  if (geometry.userData.hvDampProps) return geometry.userData.hvDampProps;
  const R = dampRegions(ch);
  const pos = geometry.attributes.position, n = pos.count;
  const sweat = new Float32Array(n), soil = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    sweat[i] = propAt(R, x, y, z, 0);
    soil[i] = propAt(R, x, y, z, 1);
  }
  geometry.userData.hvDampProps = { sweat, soil };
  return geometry.userData.hvDampProps;
}

// ---- tears: a path down each cheek, painted into the face's damp layer (alpha channel) -------
// The value falls from 1 under the eye to ~0.25 at the jaw, so the shader can reveal a tear
// running down as the crying level rises. Returns the vertex at the jaw end of each path, for drips.
// the inner corner of each eye (the tear duct): on the rim of the face mesh's eye opening, the
// point nearest the middle of the face
function tearDucts(ch, surf, fz) {
  const pos = surf.bindPos, nrm = surf.normals;
  // the eye openings: where the eye-white meshes are (the eye bones sit deep in the head, near the middle)
  const whites = [];
  ch.vrm.scene.traverse((o) => { if (o.isMesh && ch.scleraMats.includes(o.material)) whites.push(o); });
  if (!whites.length) return [null, null];
  // weld split vertices (UV seams) so only real holes count as rims
  const key = (v) => `${Math.round(pos[v * 3] * 2e4)},${Math.round(pos[v * 3 + 1] * 2e4)},${Math.round(pos[v * 3 + 2] * 2e4)}`;
  const weld = new Map(), id = new Int32Array(pos.length / 3);
  for (const v of surf.usedVerts) { const k = key(v); if (!weld.has(k)) weld.set(k, v); id[v] = weld.get(k); }
  const edges = new Map();
  for (let t = 0; t < surf.triCount; t++) {
    for (let j = 0; j < 3; j++) {
      const a = id[surf.vi(t, j)], b = id[surf.vi(t, (j + 1) % 3)];
      if (a === b) continue;
      const k = a < b ? a * 4194304 + b : b * 4194304 + a;
      edges.set(k, (edges.get(k) || 0) + 1);
    }
  }
  const rim = [];
  for (const [k, n] of edges) if (n === 1) rim.push(Math.floor(k / 4194304), k % 4194304);
  // the innermost point of each eye white (bind space is shared by the face's parts)
  const inner = [null, null]; // [x > 0 side, x < 0 side]
  for (const w of whites) {
    const pa = w.geometry.attributes.position, idx = w.geometry.index;
    const n = idx ? idx.count : pa.count;
    for (let i = 0; i < n; i++) {
      const v = idx ? idx.getX(i) : i;
      const x = pa.getX(v), sd = x > 0 ? 0 : 1;
      if (!inner[sd] || Math.abs(x) < Math.abs(inner[sd].x)) inner[sd] = new THREE.Vector3(x, pa.getY(v), pa.getZ(v));
    }
  }
  return inner.map((c) => {
    if (!c) return null;
    // the face's own rim vertex there (the corner of the eye opening)
    let best = -1, bd = Infinity;
    for (const v of rim) {
      if (nrm[v * 3 + 2] * fz < -0.3) continue;
      const d = Math.hypot(pos[v * 3] - c.x, pos[v * 3 + 1] - c.y, (pos[v * 3 + 2] - c.z) * 0.5);
      if (d < bd) { bd = d; best = v; }
    }
    return best >= 0 && bd < 0.008 ? new THREE.Vector3(pos[best * 3], pos[best * 3 + 1], pos[best * 3 + 2]) : c;
  });
}

export function paintTears(ch, surf) {
  if (!surf?.layers?.damp || surf._tears) return surf?._tears || [];
  const lEye = bindBone(ch, 'leftEye'), rEye = bindBone(ch, 'rightEye'), head = bindBone(ch, 'head');
  if (!lEye || !rEye || !head) return (surf._tears = []);
  const fz = Math.sign((lEye.z + rEye.z) / 2 - head.z) || 1;
  const k = (ch.analysis.height || 1.6) / 1.6;
  const pos = surf.bindPos, nrm = surf.normals, verts = surf.usedVerts;
  // the face surface in front of (x, y): the forward-facing vertex nearest in x/y, frontmost
  const onFace = (x, y) => {
    let best = -1, bd = Infinity;
    for (const v of verts) {
      if (nrm[v * 3 + 2] * fz < 0.25) continue;
      const dx = pos[v * 3] - x, dy = pos[v * 3 + 1] - y;
      const d = dx * dx + dy * dy - (pos[v * 3 + 2] * fz) * 1e-4;
      if (d < bd) { bd = d; best = v; }
    }
    if (best < 0) return null;
    // keep the path smooth: the asked-for x/y, at the depth of the nearest face vertex
    const out = new THREE.Vector3(x, y, pos[best * 3 + 2]); out.v = best; return out;
  };
  const ends = [], path = [];
  const L = surf.layers.damp, d = L.data;
  const eyeR = Math.abs(lEye.x - rEye.x) * 0.5;
  const ducts = tearDucts(ch, surf, fz);
  [lEye, rEye].forEach((eye, e) => {
    const side = Math.sign(eye.x - (lEye.x + rEye.x) / 2) || 1;
    const duct = ducts[side > 0 ? 0 : 1];
    const x0 = duct ? duct.x : eye.x - side * eyeR * 0.6, y0 = duct ? duct.y : eye.y - 0.008 * k;
    const len = 0.08 * k, steps = 80;
    let last = null;
    const wob = Math.random() * 6;
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      // from the duct down beside the nose, curving out over the cheek, with a slight wander
      const x = x0 + side * (u * u * 0.016 * k + Math.sin(u * 5 + wob) * 0.0015 * k), y = y0 - u * len;
      const p = s === 0 && duct ? Object.assign(duct.clone(), { v: -1 }) : onFace(x, y);
      if (!p) continue;
      if (p.v >= 0) last = p;
      const val = 255 * (1 - 0.75 * u);
      const r = (0.0015 + u * 0.0007) * k;
      surf.paint('damp', p, r, (i, t) => { const v = val * (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45); if (v > d[i + 3]) d[i + 3] = v; });
      if (s % 2 === 0) path.push({ p, r: r * 1.4, u, done: false });
    }
    if (last) ends.push(last.v);
  });
  L.dirty = true;
  surf.flush();
  surf._tearPath = path;
  return (surf._tears = ends);
}
