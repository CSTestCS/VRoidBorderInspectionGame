// Body-shape variation for generated visitors: wider or narrower hips and larger or smaller
// busts for women, bigger or slimmer biceps for men. Every skinned mesh of the model (body and
// clothing alike) is reshaped the same way in its bind pose, so clothes follow the new shape
// and everything still bends with the skeleton.
//   shape: { hips: -0.07..0.18, bust: -0.3..0.4, arms: -0.12..0.5 }   (0 = the model as made)
import * as THREE from 'three';

const _m = new THREE.Matrix4();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function bonesOf(mesh, vrm) {
  const sk = mesh.skeleton, inv = _m.copy(mesh.bindMatrix).invert().clone();
  const at = (node) => {
    const i = node ? sk.bones.indexOf(node) : -1;
    if (i < 0) return null;
    return new THREE.Vector3().setFromMatrixPosition(_m.copy(sk.boneInverses[i]).invert()).applyMatrix4(inv);
  };
  const H = (n) => at(vrm.humanoid.getRawBoneNode(n));
  const byName = (re) => at(sk.bones.find((b) => re.test(b.name)));
  return {
    hips: H('hips'), lUp: H('leftUpperLeg'), rUp: H('rightUpperLeg'), head: H('head'),
    lEye: H('leftEye'), rEye: H('rightEye'),
    lArm: H('leftUpperArm'), rArm: H('rightUpperArm'), lFore: H('leftLowerArm'), rFore: H('rightLowerArm'),
    lBust: byName(/Bust1_L$|_L_Bust1$/), rBust: byName(/Bust1_R$|_R_Bust1$/),
  };
}

export function applyBodyShape(vrm, parts, shape, height) {
  const sh = shape || {};
  if (!sh.hips && !sh.bust && !sh.arms) return;
  const k = (height || 1.6) / 1.6;
  const done = new Set();
  for (const part of parts) {
    const mesh = part.mesh;
    if (!mesh.isSkinnedMesh || !mesh.skeleton || done.has(mesh.geometry)) continue;
    done.add(mesh.geometry);
    const B = bonesOf(mesh, vrm);
    if (!B.hips) continue;
    // which way is the front (eyes sit ahead of the head bone)
    const fz = B.lEye && B.head ? Math.sign(B.lEye.z - B.head.z) || 1 : 1;
    const pos = mesh.geometry.attributes.position;
    const p = new THREE.Vector3(), d = new THREE.Vector3();
    const hipY = B.lUp && B.rUp ? (B.lUp.y + B.rUp.y) / 2 : B.hips.y - 0.08 * k;
    const bust = [B.lBust, B.rBust].filter(Boolean).map((c) => c.clone().add(new THREE.Vector3(0, 0, 0.02 * k * fz)));
    const arms = [[B.lArm, B.lFore], [B.rArm, B.rFore]].filter(([a, b]) => a && b);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      let ox = 0, oy = 0, oz = 0;
      if (sh.hips) {
        // a band around the hip joints: tight above (waist), longer below (upper thighs)
        const dy = p.y - hipY, sg = dy > 0 ? 0.085 * k : 0.15 * k;
        const dx = p.x - B.hips.x, dz = p.z - B.hips.z, rad = Math.hypot(dx, dz);
        const w = Math.exp(-((dy / sg) ** 2)) * smooth(0.34 * k, 0.24 * k, rad);
        if (w > 1e-3) { ox += dx * sh.hips * w; oz += dz * sh.hips * w * (dz * fz < 0 ? 0.8 : 0.3); }
      }
      if (sh.bust) for (const c of bust) {
        d.subVectors(p, c);
        if (d.z * fz < -0.01 * k) continue;
        const w = smooth(0.1 * k, 0.035 * k, d.length());
        if (w > 1e-3) { ox += d.x * sh.bust * w; oy += d.y * sh.bust * w * 0.8; oz += d.z * sh.bust * w; }
      }
      if (sh.arms) for (const [a, b] of arms) {
        const ab = d.subVectors(b, a), L2 = ab.lengthSq();
        const t = Math.min(1, Math.max(0, (p.x - a.x) * ab.x + (p.y - a.y) * ab.y + (p.z - a.z) * ab.z) / L2);
        const qx = a.x + ab.x * t, qy = a.y + ab.y * t, qz = a.z + ab.z * t;
        const vx = p.x - qx, vy = p.y - qy, vz = p.z - qz, rad = Math.hypot(vx, vy, vz);
        // the bulge peaks a little past the middle of the upper arm and fades at both joints
        const w = Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 1.2) * smooth(0.11 * k, 0.075 * k, rad);
        if (w > 1e-3) { ox += vx * sh.arms * w; oy += vy * sh.arms * w; oz += vz * sh.arms * w; }
      }
      if (ox || oy || oz) pos.setXYZ(i, p.x + ox, p.y + oy, p.z + oz);
    }
    pos.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }
}

// a random build for a generated visitor (most people near the model's own shape)
export function rollBodyShape(rng, sex) {
  const g = (m, s, lo, hi) => Math.min(hi, Math.max(lo, rng.gauss(m, s)));
  // only ever larger than the base model
  if (sex === 'male') return { arms: +Math.abs(g(0, 0.2, -0.5, 0.5)).toFixed(3) };
  return { hips: +Math.abs(g(0, 0.07, -0.18, 0.18)).toFixed(3), bust: +Math.abs(g(0, 0.16, -0.4, 0.4)).toFixed(3) };
}
