// Drips: drops gather on wet skin, hair and soaked fabric, fall, and leave small splashes on the
// floor. One instanced mesh for the drops and one for the splashes, for every character.
import * as THREE from 'three';
import { vertexProps } from './damp.js';

const MAX_DROPS = 320, MAX_SPLATS = 260;
const WATER = new THREE.Color(0xd8ecff), SOIL = new THREE.Color(0xe9d68c);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _y = new THREE.Vector3(0, 1, 0);

export class Drips {
  constructor(scene, floorAt) {
    this.floorAt = floorAt;
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0.15, transparent: true, opacity: 0.62, envMapIntensity: 1.6, depthWrite: false });
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), dropMat, MAX_DROPS);
    this.dropMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.dropMesh.frustumCulled = false; this.dropMesh.count = 0; this.dropMesh.renderOrder = 3;
    this.dropMesh.setColorAt(0, WATER);
    // splashes fade by their own alpha (per-instance attribute patched into the shader)
    const splatGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SPLATS), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    splatGeo.setAttribute('aAlpha', this.alpha);
    const splatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.06, metalness: 0.1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 1.4 });
    splatMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aAlpha;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= vA;');
    };
    this.splatMesh = new THREE.InstancedMesh(splatGeo, splatMat, MAX_SPLATS);
    this.splatMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.splatMesh.frustumCulled = false; this.splatMesh.count = 0; this.splatMesh.renderOrder = 2;
    this.splatMesh.setColorAt(0, WATER);
    scene.add(this.dropMesh, this.splatMesh);
    this.drops = [];
    this.splats = [];
  }

  emit(p, soil = false, size = 1) {
    if (this.drops.length >= MAX_DROPS) this.drops.shift();
    this.drops.push({ p: p.clone(), vy: 0, hang: 0.18 + Math.random() * 0.35, t: 0, soil, size: (0.0024 + Math.random() * 0.0016) * size });
  }

  splat(x, y, z, soil, size) {
    if (this.splats.length >= MAX_SPLATS) this.splats.shift();
    this.splats.push({ x, y, z, soil, r: size * (2.6 + Math.random() * 2.2), t: 0, life: soil ? 60 : 9 + Math.random() * 6 });
  }

  clear() { this.drops.length = 0; this.splats.length = 0; this.dropMesh.count = 0; this.splatMesh.count = 0; }

  update(dt) {
    let n = 0;
    const keep = [];
    for (const d of this.drops) {
      d.t += dt;
      // a drop swells where it gathers, then lets go
      if (d.t > d.hang) { d.vy -= 9.8 * dt; d.p.y += d.vy * dt; }
      const floor = this.floorAt(d.p.x, d.p.z);
      if (d.p.y <= floor + 0.002) { this.splat(d.p.x, floor + 0.003, d.p.z, d.soil, d.size); continue; }
      keep.push(d);
      const grow = Math.min(1, d.t / d.hang);
      const stretch = 1 + Math.min(2.2, -d.vy * 0.5);
      _s.set(d.size * grow, d.size * grow * stretch, d.size * grow);
      _m.compose(d.p, _q.identity(), _s);
      this.dropMesh.setMatrixAt(n, _m);
      this.dropMesh.setColorAt(n, d.soil ? SOIL : WATER);
      n++;
    }
    this.drops = keep;
    this.dropMesh.count = n;
    if (n) { this.dropMesh.instanceMatrix.needsUpdate = true; this.dropMesh.instanceColor.needsUpdate = true; }
    let k = 0;
    this.splats = this.splats.filter((s) => (s.t += dt) < s.life);
    for (const s of this.splats) {
      const spread = Math.min(1, s.t / 0.12);
      _s.set(s.r * (0.4 + 0.6 * spread), 1, s.r * (0.4 + 0.6 * spread));
      _m.compose(_v.set(s.x, s.y, s.z), _q.identity(), _s);
      this.splatMesh.setMatrixAt(k, _m);
      this.splatMesh.setColorAt(k, s.soil ? SOIL : WATER);
      this.alpha.array[k] = (s.soil ? 0.55 : 0.45) * Math.min(1, (s.life - s.t) / (s.soil ? 8 : 3));
      k++;
    }
    this.splatMesh.count = k;
    if (k) { this.splatMesh.instanceMatrix.needsUpdate = true; this.splatMesh.instanceColor.needsUpdate = true; this.alpha.needsUpdate = true; }
  }
}

// ---- where a character drips from -----------------------------------------------------------
// state on ch: wetAll (skin soaked), hairWet, items[].wet, sweat / soil levels, soilFlow (a fresh
// accident trickles hard for a while)
function samplePoint(mesh, pick, tries, lowest) {
  const g = mesh.geometry, idx = g.index?.array, n = idx ? idx.length : g.attributes.position.count;
  let best = -1, by = Infinity;
  for (let k = 0; k < tries; k++) {
    const v = idx ? idx[(Math.random() * n) | 0] : (Math.random() * n) | 0;
    if (pick && !pick(v)) continue;
    if (!lowest) { best = v; break; }
    mesh.getVertexPosition(v, _v);
    _v.applyMatrix4(mesh.matrixWorld);
    if (_v.y < by) { by = _v.y; best = v; }
  }
  if (best < 0) return null;
  mesh.getVertexPosition(best, _v);
  return _v.applyMatrix4(mesh.matrixWorld).clone();
}

export function emitDrips(ch, drips, dt) {
  if (!ch.root.visible || ch.floating) return;
  const pose = ch.animator?.pose;
  if (pose === 'lie' || pose === 'recline') return;
  const bath = ch.waterU.hvBathLevel.value;
  const go = (rate) => Math.random() < rate * dt;
  const out = (p, soil, size) => { if (p && p.y > bath + 0.02) drips.emit(p, soil, size); };
  const body = ch.surfBody?.mesh;
  // soaked skin (after the hose, shower or bath): from anywhere, lowest of a few spots
  if (body && ch.wetAll > 0.25 && go(ch.wetAll * 7)) out(samplePoint(body, null, 4, true), false, 1);
  // patches the hose has soaked (and not yet dried)
  if (body && ch.fxWet > 0 && ch.wetAll <= 0.25) {
    if (go(ch.fxWet * 6)) {
      const S = ch.surfBody, L = S.layers.fx, uv = S.uv, N = L.size;
      out(samplePoint(body, (v) => L.data[(Math.min(N - 1, (uv[v * 2 + 1] * N) | 0) * N + Math.min(N - 1, (uv[v * 2] * N) | 0)) * 4 + 3] > 120, 40, true), false, 1);
    }
    ch.fxWet = Math.max(0, ch.fxWet - dt / 90);
  }
  // tears gather at the jaw and fall while they're crying (and a little after)
  const T = ch.tears;
  if (T && ch._tearEnds?.length && ch.surfFace?.mesh && T.run > 0.55 && (ch.crying > 0 || T.wet > 0.85)) {
    if (go((ch.crying || 0.25) * 1.6)) {
      const m = ch.surfFace.mesh, v = ch._tearEnds[(Math.random() * ch._tearEnds.length) | 0];
      m.updateMatrixWorld();
      out(m.getVertexPosition(v, new THREE.Vector3()).applyMatrix4(m.matrixWorld).add(new THREE.Vector3(0, -0.004, 0)), false, 0.75);
    }
  }
  // wet hair drips from its ends
  if (ch.hairWet > 0.3 && ch.hairMeshes?.length && go(ch.hairWet * 5)) out(samplePoint(ch.hairMeshes[(Math.random() * ch.hairMeshes.length) | 0], null, 6, true), false, 0.9);
  // soaked garments drip from their hems
  for (const it of ch.items.values()) {
    if (it.removed || !(it.wet > 0.35) || !it.meshes[0]?.visible) continue;
    if (go(it.wet * 3)) out(samplePoint(it.meshes[(Math.random() * it.meshes.length) | 0], null, 6, true), false, 1);
  }
  // heavy sweat: beads roll off the soaked regions
  const sw = ch.sweat;
  if (body && sw > 0.55 && go((sw - 0.5) * 5)) {
    const P = vertexProps(ch, body.geometry).sweat;
    out(samplePoint(body, (v) => P[v] > 1.02 - sw, 30, false), false, 0.8);
  }
  // soiling: hard at first, then a slow trickle; through the bottoms if they're still on
  const so = ch.soil;
  if (so > 0.15) {
    const flow = ch.soilFlow || 0;
    const rate = 1.2 + flow * 26;
    if (go(rate)) {
      const bottoms = [...ch.items.values()].filter((it) => !it.removed && it.meshes[0]?.visible && ['bottom', 'onepiece'].includes(it.category));
      const cloth = ch.dampCloth.hvSoil.value;
      if (bottoms.length && cloth > 0.15 && Math.random() < 0.75) {
        const m = bottoms[(Math.random() * bottoms.length) | 0].meshes[0];
        const P = vertexProps(ch, m.geometry).soil;
        out(samplePoint(m, (v) => P[v] > 1.02 - cloth, 40, true), true, 1.1);
      } else if (body) {
        const P = vertexProps(ch, body.geometry).soil;
        out(samplePoint(body, (v) => P[v] > 1.02 - so, 40, true), true, 1.1);
      }
    }
    if (flow > 0) ch.soilFlow = Math.max(0, flow - dt / 22);
  }
}
