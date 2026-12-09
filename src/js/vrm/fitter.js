// Fit one VRoid character's clothing onto another VRoid body (the Haven tailor's cross-model garments).
//
// VRoid bodies share their skin layout (same texture layout, almost always the same triangles in the
// same order), so a point on one body has an exact counterpart on another. Each garment vertex is
// pinned to the nearest point of its own body's skin (searching only skin driven by the same bone
// or its neighbours, so sleeves stay on arms), stored as (body triangle, barycentric position,
// offset in that triangle's frame), and rebuilt on the matching triangle of the other body.
// The garment is re-skinned with the new body's weights, so it bends with that skeleton.
// Parts driven by cloth-physics bones (skirt tails etc.) are attached rigidly to their body bone;
// head wear is moved with the head. A smoothing pass and a push-out-of-skin pass clean up.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _p = new THREE.Vector3();

// ---- body description in bind space ----------------------------------------------------------
const infoCache = new WeakMap();
function bodyInfo(ch) {
  if (!infoCache.has(ch)) infoCache.set(ch, buildBodyInfo(ch));
  return infoCache.get(ch);
}
function buildBodyInfo(ch) {
  const mesh = ch.surfBody.mesh;
  const g = mesh.geometry;
  const pos = g.attributes.position, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const idx = g.index.array;
  const n = pos.count;
  // bind-space positions (the space all of this model's meshes were skinned in)
  const P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { _p.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix); P[i * 3] = _p.x; P[i * 3 + 1] = _p.y; P[i * 3 + 2] = _p.z; }
  const triCount = idx.length / 3;
  const bones = mesh.skeleton.bones;
  const boneNames = bones.map((b) => b.name);
  // the bone that drives each triangle most
  const triBone = new Int32Array(triCount);
  const uvC = new Float32Array(triCount * 2);
  for (let t = 0; t < triCount; t++) {
    const acc = new Map();
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      for (let j = 0; j < 4; j++) { const w = sw.getComponent(v, j); if (w > 0) { const b = si.getComponent(v, j); acc.set(b, (acc.get(b) || 0) + w); } }
      uvC[t * 2] += uv.getX(v) / 3; uvC[t * 2 + 1] += uv.getY(v) / 3;
    }
    let best = 0, bw = -1; for (const [b, w] of acc) if (w > bw) { bw = w; best = b; }
    triBone[t] = best;
  }
  // per-bone search structures (non-indexed copies tagged with their original triangle id)
  const groups = new Map();
  for (let t = 0; t < triCount; t++) { const b = boneNames[triBone[t]]; if (!groups.has(b)) groups.set(b, []); groups.get(b).push(t); }
  const bvhs = new Map();
  const buildBVH = (tris) => {
    const pa = new Float32Array(tris.length * 9), id = new Float32Array(tris.length * 3);
    tris.forEach((t, i) => { for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; pa.set(P.subarray(v * 3, v * 3 + 3), i * 9 + k * 3); id[i * 3 + k] = t; } });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pa, 3));
    geo.setAttribute('triId', new THREE.BufferAttribute(id, 1));
    return { geo, bvh: new MeshBVH(geo) };
  };
  for (const [b, tris] of groups) bvhs.set(b, buildBVH(tris));
  const all = buildBVH([...Array(triCount).keys()]);
  // bind-pose bone positions (from the inverse bind matrices)
  const boneBind = new Map(), boneMat = new Map();
  bones.forEach((b, i) => { const M = new THREE.Matrix4().copy(mesh.skeleton.boneInverses[i]).invert(); boneMat.set(b.name, M); boneBind.set(b.name, new THREE.Vector3().setFromMatrixPosition(M)); });
  return { ch, mesh, P, idx, triCount, uvC, triBone, boneNames, bones, si, sw, bvhs, all, boneBind, boneMat };
}

// triangle frame: origin a, unit tangent along ab, unit normal, bitangent
function frame(B, t, out) {
  const i0 = B.idx[t * 3], i1 = B.idx[t * 3 + 1], i2 = B.idx[t * 3 + 2];
  _a.fromArray(B.P, i0 * 3); _b.fromArray(B.P, i1 * 3); _c.fromArray(B.P, i2 * 3);
  const e1 = _b.clone().sub(_a), e2 = _c.clone().sub(_a);
  const n = e1.clone().cross(e2).normalize();
  const tx = e1.clone().normalize();
  const bx = n.clone().cross(tx);
  out.a = _a.clone(); out.b = _b.clone(); out.c = _c.clone(); out.t = tx; out.n = n; out.bt = bx;
  return out;
}
function barycentric(p, a, b, c) {
  const v0 = b.clone().sub(a), v1 = c.clone().sub(a), v2 = p.clone().sub(a);
  const d00 = v0.dot(v0), d01 = v0.dot(v1), d11 = v1.dot(v1), d20 = v2.dot(v0), d21 = v2.dot(v1);
  const den = d00 * d11 - d01 * d01 || 1e-12;
  let v = (d11 * d20 - d01 * d21) / den, w = (d00 * d21 - d01 * d20) / den, u = 1 - v - w;
  // the closest point can sit a hair outside the triangle; keep weights valid
  u = Math.max(0, u); v = Math.max(0, v); w = Math.max(0, w);
  const s = u + v + w || 1;
  return [u / s, v / s, w / s];
}

// source triangle -> matching target triangle (by position on the shared skin texture layout)
function triMap(S, T) {
  const map = new Int32Array(S.triCount);
  const same = S.triCount === T.triCount;
  const cell = 0.01, grid = new Map();
  for (let t = 0; t < T.triCount; t++) { const k = Math.floor(T.uvC[t * 2] / cell) + ',' + Math.floor(T.uvC[t * 2 + 1] / cell); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(t); }
  let exact = 0;
  for (let t = 0; t < S.triCount; t++) {
    const u = S.uvC[t * 2], v = S.uvC[t * 2 + 1];
    if (same && Math.hypot(T.uvC[t * 2] - u, T.uvC[t * 2 + 1] - v) < 0.002) { map[t] = t; exact++; continue; }
    let best = -1, bd = 1e9;
    for (let r = 0; r <= 3 && best < 0; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      const list = grid.get((Math.floor(u / cell) + dx) + ',' + (Math.floor(v / cell) + dy));
      if (list) for (const q of list) { const d = Math.hypot(T.uvC[q * 2] - u, T.uvC[q * 2 + 1] - v); if (d < bd) { bd = d; best = q; } }
    }
    map[t] = best < 0 ? -1 : best;
  }
  // a match must sit on the same part of the body (same bone, or its parent/child): a foot triangle
  // whose texture spot happens to match a finger triangle is rejected
  const near = (a, b) => {
    if (a === b) return true;
    const ba = T.bones.find((x) => x.name === a), bb = T.bones.find((x) => x.name === b);
    return ba?.parent?.name === b || bb?.parent?.name === a;
  };
  const ok = new Map();
  for (let t = 0; t < S.triCount; t++) {
    if (map[t] < 0) continue;
    const a = S.boneNames[S.triBone[t]], b = T.boneNames[T.triBone[map[t]]], k = a + '|' + b;
    if (!ok.has(k)) ok.set(k, near(a, b));
    if (!ok.get(k)) { if (map[t] === t && same) exact--; map[t] = -1; }
  }
  return { map, exactShare: exact / S.triCount };
}

// ---- the fit ----------------------------------------------------------------------------------
// Returns { meshes: [SkinnedMesh bound to the target body], report: [{ item, verts, stretch95, inside }] }
export function fitOutfit(srcCh, dstCh, { items = null } = {}) {
  const S = bodyInfo(srcCh), T = bodyInfo(dstCh);
  const { map, exactShare } = triMap(S, T);
  const bodyBoneSet = new Set(S.boneNames);
  const parentName = (name) => S.bones.find((b) => b.name === name)?.parent?.name;
  const neighbours = (name) => {
    const set = new Set([name]);
    const par = parentName(name); if (par && bodyBoneSet.has(par)) set.add(par);
    for (const b of S.bones) if (b.parent?.name === name) set.add(b.name);
    return [...set].filter((n) => S.bvhs.has(n));
  };
  const heightRatio = (dstCh.analysis.height || 1) / (srcCh.analysis.height || 1);
  const out = [], report = [];
  const f0 = {}, f1 = {};
  // carry a point with a bone: into the bone's bind frame on the old body, scaled, out on the new body
  const rigidMats = new Map();
  const rigid = (boneName, p) => {
    if (!rigidMats.has(boneName)) {
      const ms = S.boneMat.get(boneName), mt = T.boneMat.get(boneName);
      rigidMats.set(boneName, ms && mt ? new THREE.Matrix4().multiplyMatrices(mt, new THREE.Matrix4().makeScale(heightRatio, heightRatio, heightRatio)).multiply(new THREE.Matrix4().copy(ms).invert()) : null);
    }
    const M = rigidMats.get(boneName);
    return M ? p.clone().applyMatrix4(M) : p.clone().multiplyScalar(heightRatio);
  };
  const RIGID_CATS = ['shoes', 'hat', 'glasses'];
  for (const it of srcCh.items.values()) {
    if (['underwear', 'fixed'].includes(it.category)) continue;
    if (items && !items.includes(it.id)) continue;
    for (const m of it.meshes) {
      const g = m.geometry, pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
      const gsi = g.attributes.skinIndex, gsw = g.attributes.skinWeight, bones = m.skeleton.bones;
      const index = g.index.array;
      // compact this part's vertices
      const remap = new Map(), verts = [];
      for (const v of index) if (!remap.has(v)) { remap.set(v, verts.length); verts.push(v); }
      const N = verts.length;
      const src = new Float32Array(N * 3), dst = new Float32Array(N * 3), nOut = new Float32Array(N * 3);
      const skI = new Uint16Array(N * 4), skW = new Float32Array(N * 4);
      const offN = new Float32Array(N), rigidV = new Uint8Array(N);
      let fellBack = 0;
      // shoes, hats and glasses keep their shape and ride on their bone
      const rigidItem = RIGID_CATS.includes(it.category) || /glass|megane|goggle|hat\b|cap\b|helmet|beret/i.test(it.name);
      for (let i = 0; i < N; i++) {
        const v = verts[i];
        _p.fromBufferAttribute(pos, v).applyMatrix4(m.bindMatrix);
        src.set([_p.x, _p.y, _p.z], i * 3);
        const n0 = new THREE.Vector3().fromBufferAttribute(nrm, v).transformDirection(m.bindMatrix);
        // the vertex's driving bone; cloth-physics bones resolve to their nearest body bone
        let bi = 0, bw = -1; for (let j = 0; j < 4; j++) { const w = gsw.getComponent(v, j); if (w > bw) { bw = w; bi = gsi.getComponent(v, j); } }
        let bone = bones[bi], physics = false;
        while (bone && !bodyBoneSet.has(bone.name)) { bone = bone.parent; physics = true; }
        const boneName = bone?.name || 'J_Bip_C_Hips';
        const tBoneIdx = Math.max(0, T.boneNames.indexOf(boneName));
        const carried = rigid(boneName, _p);
        // tall footwear: only the foot rides rigidly; the shaft hugs the leg like any other garment
        const rigidHere = rigidItem && !(it.category === 'shoes' && /UpperLeg|LowerLeg/.test(boneName));
        if (rigidHere || physics) {
          // rigid on the body bone (physics parts like skirt panels keep their shape from the hips)
          dst.set([carried.x, carried.y, carried.z], i * 3); nOut.set([n0.x, n0.y, n0.z], i * 3);
          if (rigidHere) {
            // keep the original blend between the bones it already used (both feet bones, etc.)
            const acc = new Map();
            for (let j = 0; j < 4; j++) { const w = gsw.getComponent(v, j); if (w <= 0) continue; let b = bones[gsi.getComponent(v, j)]; while (b && !bodyBoneSet.has(b.name)) b = b.parent; const ti = T.boneNames.indexOf(b?.name); if (ti >= 0) acc.set(ti, (acc.get(ti) || 0) + w); }
            const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((a2, x) => a2 + x[1], 0) || 1;
            if (top.length) top.forEach(([b, w], j) => { skI[i * 4 + j] = b; skW[i * 4 + j] = w / sum; }); else { skI[i * 4] = tBoneIdx; skW[i * 4] = 1; }
          } else { skI[i * 4] = tBoneIdx; skW[i * 4] = 1; }
          offN[i] = 1; rigidV[i] = 1;
          continue;
        }
        // nearest skin among this bone and its neighbours
        let best = null;
        for (const gname of neighbours(boneName)) {
          const r = S.bvhs.get(gname).bvh.closestPointToPoint(_p, {});
          if (r && (!best || r.distance < best.distance)) best = { ...r, geo: S.bvhs.get(gname).geo };
        }
        if (!best) { const r = S.all.bvh.closestPointToPoint(_p, {}); best = { ...r, geo: S.all.geo }; }
        const triS = best.geo.attributes.triId.getX(best.geo.index ? best.geo.index.getX(best.faceIndex * 3) : best.faceIndex * 3);
        frame(S, triS, f0);
        const bc = barycentric(best.point, f0.a, f0.b, f0.c);
        const d = _p.clone().sub(best.point);
        const co = [d.dot(f0.t), d.dot(f0.bt), d.dot(f0.n)];
        const nc = [n0.dot(f0.t), n0.dot(f0.bt), n0.dot(f0.n)];
        // same spot on the matching triangle of the new body
        const triT = map[triS];
        if (triT < 0) {
          // no trustworthy counterpart on the new body: ride on the bone instead
          dst.set([carried.x, carried.y, carried.z], i * 3); nOut.set([n0.x, n0.y, n0.z], i * 3);
          skI[i * 4] = tBoneIdx; skW[i * 4] = 1; offN[i] = 0.004; fellBack++;
          continue;
        }
        frame(T, triT, f1);
        let q = f1.a.clone().multiplyScalar(bc[0]).addScaledVector(f1.b, bc[1]).addScaledVector(f1.c, bc[2]);
        q.addScaledVector(f1.t, co[0]).addScaledVector(f1.bt, co[1]).addScaledVector(f1.n, co[2]);
        // safety net: if the skin match put the point somewhere its bone would never take it
        // (body regions that don't correspond), use the bone placement instead
        let far = false;
        if (q.distanceTo(carried) > 0.12) { q = carried; fellBack++; far = true; }
        dst.set([q.x, q.y, q.z], i * 3);
        const nn = f1.t.clone().multiplyScalar(nc[0]).addScaledVector(f1.bt, nc[1]).addScaledVector(f1.n, nc[2]).normalize();
        nOut.set([nn.x, nn.y, nn.z], i * 3);
        offN[i] = co[2];
        // skin weights: the new body's at that spot (physics parts: rigid on their body bone)
        if (physics || far) { skI[i * 4] = tBoneIdx; skW[i * 4] = 1; continue; }
        const acc = new Map();
        for (let k = 0; k < 3; k++) {
          const tv = T.idx[triT * 3 + k];
          for (let j = 0; j < 4; j++) { const w = T.sw.getComponent(tv, j) * bc[k]; if (w > 0) { const b = T.si.getComponent(tv, j); acc.set(b, (acc.get(b) || 0) + w); } }
        }
        const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4);
        const sum = top.reduce((s2, x) => s2 + x[1], 0);
        // never leave a vertex unweighted (it would collapse to the model's origin)
        if (sum > 1e-6) top.forEach(([b, w], j) => { skI[i * 4 + j] = b; skW[i * 4 + j] = w / sum; });
        else { skI[i * 4] = tBoneIdx; skW[i * 4] = 1; }
      }
      // smooth the displacement (not the shape) across the garment, so neighbouring vertices that
      // pinned to different skin patches don't kink apart
      const lidx = new Uint32Array(index.length); for (let k = 0; k < index.length; k++) lidx[k] = remap.get(index[k]);
      const adj = Array.from({ length: N }, () => new Set());
      for (let k = 0; k < lidx.length; k += 3) { const a = lidx[k], b = lidx[k + 1], c = lidx[k + 2]; adj[a].add(b).add(c); adj[b].add(a).add(c); adj[c].add(a).add(b); }
      // vertices that share a position (UV seams) move together
      const posKey = new Map();
      for (let i = 0; i < N; i++) { const k = `${src[i * 3].toFixed(5)},${src[i * 3 + 1].toFixed(5)},${src[i * 3 + 2].toFixed(5)}`; if (!posKey.has(k)) posKey.set(k, []); posKey.get(k).push(i); }
      for (const list of posKey.values()) if (list.length > 1) for (const i of list) for (const j of list) if (i !== j) adj[i].add(j);
      let disp = new Float32Array(N * 3); for (let k = 0; k < N * 3; k++) disp[k] = dst[k] - src[k];
      for (let iter = 0; iter < 4; iter++) {
        const nd = new Float32Array(N * 3);
        for (let i = 0; i < N; i++) {
          const nb = adj[i]; if (!nb.size || rigidV[i]) { nd.set(disp.subarray(i * 3, i * 3 + 3), i * 3); continue; }
          let x = 0, y = 0, z = 0; for (const j of nb) { x += disp[j * 3]; y += disp[j * 3 + 1]; z += disp[j * 3 + 2]; }
          const k = 0.5; const c = nb.size;
          nd[i * 3] = disp[i * 3] * (1 - k) + (x / c) * k; nd[i * 3 + 1] = disp[i * 3 + 1] * (1 - k) + (y / c) * k; nd[i * 3 + 2] = disp[i * 3 + 2] * (1 - k) + (z / c) * k;
        }
        disp = nd;
      }
      for (let k = 0; k < N * 3; k++) dst[k] = src[k] + disp[k];
      // keep fabric outside the new skin
      let inside = 0;
      const moved = new Uint8Array(N);
      if (!rigidItem || it.category === 'shoes') for (let i = 0; i < N; i++) {
        if (rigidV[i]) continue;
        _p.fromArray(dst, i * 3);
        const r = T.all.bvh.closestPointToPoint(_p, {});
        if (!r) continue;
        const triT = T.all.geo.attributes.triId.getX(T.all.geo.index ? T.all.geo.index.getX(r.faceIndex * 3) : r.faceIndex * 3);
        frame(T, triT, f1);
        const s = _p.clone().sub(r.point).dot(f1.n);
        const want = Math.max(0.002, Math.min(0.006, offN[i] * 0.5));
        if (s < want && r.distance < 0.15) { moved[i] = 1; const q = r.point.clone().addScaledVector(f1.n, want); dst.set([q.x, q.y, q.z], i * 3); }
      }
      // a flat fabric triangle over a curved body (a man's shirt on a woman's chest) can cut through
      // the skin between its corners even when every corner is outside: test the middle of each
      // triangle and lift its corners until the whole triangle clears the skin
      if (!rigidItem || it.category === 'shoes') for (let iter = 0; iter < 3; iter++) {
        const lift = new Float32Array(N * 3), liftAmt = new Float32Array(N);
        const c = new THREE.Vector3();
        let any = false;
        for (let k = 0; k < lidx.length; k += 3) {
          const a0 = lidx[k], b0 = lidx[k + 1], c0 = lidx[k + 2];
          if (rigidV[a0] && rigidV[b0] && rigidV[c0]) continue;
          for (const [wa, wb, wc] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
            c.set(dst[a0 * 3] * wa + dst[b0 * 3] * wb + dst[c0 * 3] * wc, dst[a0 * 3 + 1] * wa + dst[b0 * 3 + 1] * wb + dst[c0 * 3 + 1] * wc, dst[a0 * 3 + 2] * wa + dst[b0 * 3 + 2] * wb + dst[c0 * 3 + 2] * wc);
            const r = T.all.bvh.closestPointToPoint(c, {});
            if (!r || r.distance > 0.15) continue;
            const triT = T.all.geo.attributes.triId.getX(T.all.geo.index ? T.all.geo.index.getX(r.faceIndex * 3) : r.faceIndex * 3);
            frame(T, triT, f1);
            const sgn = c.clone().sub(r.point).dot(f1.n);
            const deficit = 0.003 - sgn;
            if (deficit <= 0) continue;
            any = true;
            for (const vv of [a0, b0, c0]) if (!rigidV[vv] && deficit > liftAmt[vv]) { liftAmt[vv] = deficit; lift.set([f1.n.x, f1.n.y, f1.n.z], vv * 3); }
          }
        }
        if (!any) break;
        for (let i = 0; i < N; i++) if (liftAmt[i] > 0) { moved[i] = 1; dst[i * 3] += lift[i * 3] * liftAmt[i]; dst[i * 3 + 1] += lift[i * 3 + 1] * liftAmt[i]; dst[i * 3 + 2] += lift[i * 3 + 2] * liftAmt[i]; }
      }
      for (let i = 0; i < N; i++) inside += moved[i];
      // re-join vertices that share a position (texture seams) so seams never open
      for (const list of posKey.values()) if (list.length > 1) {
        let x = 0, y = 0, z = 0; for (const i of list) { x += dst[i * 3]; y += dst[i * 3 + 1]; z += dst[i * 3 + 2]; }
        for (const i of list) dst.set([x / list.length, y / list.length, z / list.length], i * 3);
      }
      // how much the fabric had to stretch
      const ratios = [];
      for (let k = 0; k < lidx.length; k += 3) for (let e = 0; e < 3; e++) {
        const a = lidx[k + e], b = lidx[k + (e + 1) % 3];
        const l0 = Math.hypot(src[a * 3] - src[b * 3], src[a * 3 + 1] - src[b * 3 + 1], src[a * 3 + 2] - src[b * 3 + 2]);
        const l1 = Math.hypot(dst[a * 3] - dst[b * 3], dst[a * 3 + 1] - dst[b * 3 + 1], dst[a * 3 + 2] - dst[b * 3 + 2]);
        if (l0 > 1e-5) ratios.push(Math.max(l1 / l0, l0 / l1));
      }
      ratios.sort((x, y) => x - y);
      // build the fitted mesh, bound to the target body's skeleton (positions back in its mesh space)
      const inv = new THREE.Matrix4().copy(T.mesh.bindMatrix).invert();
      for (let i = 0; i < N; i++) { _p.fromArray(dst, i * 3).applyMatrix4(inv); dst.set([_p.x, _p.y, _p.z], i * 3); }
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.BufferAttribute(dst, 3));
      ng.setAttribute('normal', new THREE.BufferAttribute(nOut, 3));
      if (uv) { const u = new Float32Array(N * 2); verts.forEach((v, i) => { u[i * 2] = uv.getX(v); u[i * 2 + 1] = uv.getY(v); }); ng.setAttribute('uv', new THREE.BufferAttribute(u, 2)); }
      ng.setAttribute('skinIndex', new THREE.BufferAttribute(skI, 4));
      ng.setAttribute('skinWeight', new THREE.BufferAttribute(skW, 4));
      ng.setIndex(new THREE.BufferAttribute(lidx, 1));
      const sm = new THREE.SkinnedMesh(ng, m.material);
      sm.bind(T.mesh.skeleton, T.mesh.bindMatrix);
      sm.frustumCulled = false; sm.castShadow = sm.receiveShadow = true;
      sm.name = 'fitted:' + it.name;
      sm.userData = { srcItem: it.id, slot: m.userData.slot, fabric: m.userData.fabric, srcMatKey: m.userData.matKey };
      sm.fitMaterial = m.material;
      out.push(sm);
      report.push({ item: it.name, category: it.category, verts: N, fellBack: +(fellBack / N).toFixed(3), stretch95: +(ratios[Math.floor(ratios.length * 0.95)] || 1).toFixed(2), inside: +(inside / N).toFixed(3) });
    }
  }
  return { meshes: out, report, exactShare: +exactShare.toFixed(3) };
}

// show a fitted outfit on the target: hide its own clothing and add the fitted meshes
export function wearOutfit(dstCh, fitted) {
  for (const it of dstCh.items.values()) if (!['underwear', 'fixed'].includes(it.category)) dstCh.setItemVisible(it.id, false);
  const parent = dstCh.surfBody.mesh.parent;
  for (const m of fitted.meshes) parent.add(m);
}
export function removeOutfit(fitted) { for (const m of fitted.meshes) { m.removeFromParent(); m.geometry.dispose(); } }
