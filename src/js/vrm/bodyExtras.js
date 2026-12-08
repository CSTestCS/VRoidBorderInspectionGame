// Things on the skin that only show once the clothes are off: a package taped to the body,
// or parasite ticks. Both are meshes parented to the nearest bone so they follow the pose.
import * as THREE from 'three';
import { RNG } from '../util.js';

// where they can sit: skeleton bones, a filter on bind-space position/normal, and which garments hide it
const TORSO = ['top', 'outer', 'onepiece'];
const LEGS = ['bottom', 'onepiece'];
export const SPOTS = {
  ribs: { label: 'side of the ribs', bones: ['spine', 'chest'], filter: (p, n) => Math.abs(n.x) > 0.3 && Math.abs(n.x) < 0.7 && n.z > 0.3 && Math.abs(n.y) < 0.3, cover: TORSO },
  lowerBack: { label: 'lower back', bones: ['spine', 'hips'], filter: (p, n) => n.z < -0.6, cover: TORSO },
  belly: { label: 'stomach', bones: ['spine'], filter: (p, n) => n.z > 0.6, cover: TORSO },
  upperArm: { label: 'upper arm', bones: ['leftUpperArm', 'rightUpperArm'], filter: (p, n) => n.z > -0.2, cover: TORSO },
  innerThigh: { label: 'inner thigh', bones: ['leftUpperLeg', 'rightUpperLeg'], filter: (p, n) => p.x * n.x < 0 && Math.abs(n.x) > 0.5 && n.z > 0, cover: LEGS },
  thigh: { label: 'thigh', bones: ['leftUpperLeg', 'rightUpperLeg'], filter: (p, n) => n.z > 0.5, cover: LEGS },
  armpit: { label: 'armpit', bones: ['leftUpperArm', 'rightUpperArm', 'leftShoulder', 'rightShoulder'], filter: (p, n) => n.y < -0.55, cover: TORSO },
  calf: { label: 'back of the leg', bones: ['leftLowerLeg', 'rightLowerLeg'], filter: (p, n) => n.z < -0.5, cover: LEGS },
  nape: { label: 'back of the neck', bones: ['neck'], filter: (p, n) => n.z < -0.4, cover: [] },
  waist: { label: 'waist', bones: ['hips', 'spine'], filter: (p, n) => Math.abs(n.x) > 0.5, cover: LEGS },
};
export const PACKAGE_SPOTS = ['ribs', 'lowerBack', 'belly', 'upperArm', 'innerThigh', 'thigh'];
export const TICK_SPOTS = ['armpit', 'armpit', 'calf', 'nape', 'waist', 'innerThigh', 'upperArm', 'lowerBack'];
export const PACKAGE_TYPES = ['pills', 'powder', 'syringe', 'shiv', 'razor', 'mushrooms', 'spores', 'tincture'];

// the spec part: its own random stream so other rolls stay put
export function rollBodyExtras(seed, problems, clothing) {
  const r = new RNG((seed ^ 0x7ac1) >>> 0);
  const smuggler = problems.has('weapon') || problems.has('substance');
  const out = { concealed: null, ticks: [] };
  if (r.chance(smuggler ? 0.22 : 0.06)) out.concealed = { type: r.pick(PACKAGE_TYPES), spot: r.pick(PACKAGE_SPOTS) };
  const lousy = Object.values(clothing || {}).includes('lice');
  if (r.chance(lousy ? 0.35 : 0.09)) {
    const n = r.int(1, 4);
    for (let i = 0; i < n; i++) out.ticks.push({ spot: r.pick(TICK_SPOTS), fed: r.chance(0.35) });
  }
  return out;
}

const tmpM = new THREE.Matrix4(), tmpN = new THREE.Matrix3();

// a body vertex in the spot, and that vertex's dominant bone
function sample(ch, rng, spot) {
  const S = ch.surfBody;
  if (!S) return null;
  const def = SPOTS[spot];
  const v = S.sampleVertex(rng, def.bones, def.filter, 2000) || S.sampleVertex(rng, def.bones, null, 400);
  if (!v) return null;
  const mesh = S.mesh, g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  if (!si || !mesh.skeleton) return null;
  let best = 0, bw = -1;
  for (let k = 0; k < 4; k++) { const w = sw.getComponent(v.v, k); if (w > bw) { bw = w; best = si.getComponent(v.v, k); } }
  const bone = mesh.skeleton.bones[best];
  // bind space -> bone local
  tmpM.multiplyMatrices(mesh.skeleton.boneInverses[best], mesh.bindMatrix);
  const p = v.p.clone().applyMatrix4(tmpM);
  const n = v.n.clone().applyMatrix3(tmpN.setFromMatrix4(tmpM)).normalize();
  return { bone, p, n, bind: { p: v.p, n: v.n } };
}

function place(obj, s, lift, twist) {
  obj.position.copy(s.p).addScaledVector(s.n, lift);
  obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), s.n);
  obj.rotateY(twist);
  s.bone.add(obj);
}

function packageMesh(rng) {
  const g = new THREE.Group();
  const w = rng.float(0.055, 0.075), d = rng.float(0.04, 0.05), h = 0.014;
  // a flattened pouch: black bag, brown paper or cling film
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 12), new THREE.MeshStandardMaterial({ color: rng.pick([0x26282b, 0xa88a5e, 0xcfd3cc]), roughness: 0.35 }));
  body.scale.set(w, h, d); body.position.y = h * 0.3;
  g.add(body);
  const tape = new THREE.MeshStandardMaterial({ color: 0xbfc2c5, roughness: 0.6, metalness: 0.05 });
  for (const [x, rot] of [[-w * 0.22, 0.12], [w * 0.2, -0.08]]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.0012, d + 0.03), tape);
    t.position.set(x, h * 0.62, 0); t.rotation.y = rot;
    g.add(t);
  }
  // generous invisible hit box
  const hit = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.05, d + 0.06), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(hit); g.userData.hit = hit;
  return g;
}

const tickMat = [new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.35 }), new THREE.MeshStandardMaterial({ color: 0x5d5a63, roughness: 0.25 })];
const legMat = new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 0.6 });
function tickMesh(fed) {
  const g = new THREE.Group();
  const s = fed ? 1.6 : 1;
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.004, 10, 8), tickMat[fed ? 1 : 0]);
  b.scale.set(1 * s, 0.6 * s, 1.35 * s); b.position.y = 0.0025 * s;
  g.add(b);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 6, 5), legMat);
  head.position.set(0, 0.0008, 0.0055 * s); g.add(head);
  for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.00035, 0.00035, 0.0055, 3), legMat);
    l.position.set(sd * 0.0045 * s, 0.0008, (i - 1.5) * 0.0018 * s);
    l.rotation.z = sd * 1.25; l.rotation.y = (i - 1.5) * 0.35 * sd;
    g.add(l);
  }
  const hit = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  g.add(hit); g.userData.hit = hit;
  return g;
}

// builds the meshes on a character; returns [{kind, spot, obj, cover, data}]
export function attachBodyExtras(ch, spec) {
  const ex = spec.body?.extras;
  const list = [];
  if (!ex || !ch.surfBody) return list;
  const rng = new RNG((spec.seed ^ 0x7ac2) >>> 0);
  if (ex.concealed && !ex.concealed.gone) {
    const s = sample(ch, rng, ex.concealed.spot);
    if (s) { const o = packageMesh(rng); place(o, s, 0.001, rng.float(0, Math.PI)); list.push({ kind: 'package', spot: ex.concealed.spot, bind: s.bind, obj: o, cover: SPOTS[ex.concealed.spot].cover, data: ex.concealed }); }
  }
  for (const t of ex.ticks) {
    if (t.gone) continue;
    const s = sample(ch, rng, t.spot);
    if (s) { const o = tickMesh(t.fed); place(o, s, 0.0005, rng.float(0, Math.PI * 2)); list.push({ kind: 'tick', spot: t.spot, bind: s.bind, obj: o, cover: SPOTS[t.spot].cover, data: t }); }
  }
  ch.bodyExtras = list;
  return list;
}

// only what isn't under a worn garment shows
export function updateExtrasVisibility(ch) {
  if (!ch.bodyExtras?.length) return;
  const worn = new Set();
  for (const it of ch.items.values()) if (!it.removed) worn.add(it.category);
  for (const e of ch.bodyExtras) e.obj.visible = !e.data.gone && !e.cover.some((c) => worn.has(c));
}

export function detachExtra(e) {
  e.data.gone = true;
  e.obj.removeFromParent();
  e.obj.traverse((o) => { o.geometry?.dispose(); });
}
