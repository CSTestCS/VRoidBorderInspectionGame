// A Haven location's scene graph plus what the player and residents need from it:
// collision boxes, resident spots, exits, lamps (that switch on at dusk) and windows.
import * as THREE from 'three';
import { makeMaterial } from '../textures.js';

export class Place {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.colliders = []; // [minX, maxX, minZ, maxZ]
    this.circles = []; // { x, z, r }
    this.spots = []; // { pos, yaw, pose: 'stand'|'sit'|'lean', seatH?, shelter?, tag? }
    this.exits = []; // { mesh, label, to }
    this.lamps = []; // { light, bulb, base }
    this.windows = []; // emissive materials that show the outside (or a lit room at night)
    this.puddles = [];
    this.updaters = [];
    this.disposables = [];
    this.mats = {};
  }

  mat(key, kind, repeat, extra) {
    if (!this.mats[key]) { this.mats[key] = kind ? makeMaterial(kind, repeat, extra) : new THREE.MeshStandardMaterial(extra); this.disposables.push(this.mats[key]); }
    return this.mats[key];
  }
  std(params) { const m = new THREE.MeshStandardMaterial(params); this.disposables.push(m); return m; }

  box(w, h, d, mat, x, y, z, { ry = 0, collide = false, parent = this.group, cast = true, receive = true, pad = 0 } = {}) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = cast; m.receiveShadow = receive;
    parent.add(m);
    if (collide) {
      // axis-aligned in world space (rotated by a quarter turn swaps w and d)
      const q = Math.abs(Math.sin(ry)) > 0.7;
      const hw = (q ? d : w) / 2 + pad, hd = (q ? w : d) / 2 + pad;
      const wp = new THREE.Vector3(); m.updateWorldMatrix(true, false); m.getWorldPosition(wp);
      this.colliders.push([wp.x - hw, wp.x + hw, wp.z - hd, wp.z + hd]);
    }
    return m;
  }
  cyl(rt, rb, h, mat, x, y, z, { seg = 20, collide = false, parent = this.group, cast = true } = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
    parent.add(m);
    if (collide) this.circles.push({ x, z, r: Math.max(rt, rb) });
    return m;
  }
  wall(x0, z0, x1, z1, h, mat, t = 0.25) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const horiz = Math.abs(z1 - z0) < 1e-3;
    return this.box(horiz ? len : t, h, horiz ? t : len, mat, (x0 + x1) / 2, h / 2, (z0 + z1) / 2, { collide: true });
  }

  // a lamp that comes on with the dark (or always, indoors)
  lamp(x, y, z, { color = 0xffd9a0, intensity = 6, distance = 12, always = false, shadow = false, bulbR = 0.09, noLight = false } = {}) {
    // far-off lamps are only a glowing bulb
    const light = noLight ? new THREE.Object3D() : new THREE.PointLight(color, 0, distance, 2);
    light.position.set(x, y, z);
    if (shadow && !noLight) { light.castShadow = true; light.shadow.mapSize.set(512, 512); light.shadow.bias = -0.002; }
    this.group.add(light);
    const bm = this.std({ color: 0x222222, emissive: new THREE.Color(color), emissiveIntensity: 0 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(bulbR, 12, 8), bm);
    bulb.position.set(x, y, z);
    this.group.add(bulb);
    this.lamps.push({ light, bulb, base: intensity, always });
    return light;
  }
  setLamps(level) {
    for (const l of this.lamps) {
      const k = l.always ? 1 : level;
      if (l.light.isLight) { l.light.intensity = l.base * k; l.light.visible = k > 0.01; }
      l.bulb.material.emissiveIntensity = k * 2.5;
    }
  }

  // window panes: show the sky by day, lit rooms (some of them) at night
  windowMat(lit = false) {
    const m = this.std({ color: 0x0b0d10, roughness: 0.1, metalness: 0.3, emissive: new THREE.Color(0), emissiveIntensity: 1 });
    m.userData.lit = lit;
    this.windows.push(m);
    return m;
  }
  setWindows(skyColor, night, indoorView = false) {
    for (const m of this.windows) {
      if (indoorView) m.emissive.copy(skyColor).multiplyScalar(0.9);
      else if (night && m.userData.lit) m.emissive.set(0xffb766).multiplyScalar(0.8);
      else m.emissive.copy(skyColor).multiplyScalar(night ? 0.05 : 0.12);
    }
  }

  spot(x, z, yaw, pose = 'stand', extra = {}) { this.spots.push({ pos: new THREE.Vector3(x, 0, z), yaw, pose, ...extra }); }
  exit(mesh, label, to) { this.exits.push({ mesh, label, to }); }

  floorAt() { return 0; }

  collide(pos, radius = 0.3, extraCircles = []) {
    for (const c of this.colliders) {
      const cx = Math.max(c[0], Math.min(pos.x, c[1]));
      const cz = Math.max(c[2], Math.min(pos.z, c[3]));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        if (d2 === 0) { pos.z += radius; continue; }
        const d = Math.sqrt(d2);
        pos.x += (dx / d) * (radius - d);
        pos.z += (dz / d) * (radius - d);
      }
    }
    for (const c of [...this.circles, ...extraCircles]) {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), r = c.r + radius;
      if (d < r && d > 1e-5) { pos.x = c.x + (dx / d) * r; pos.z = c.z + (dz / d) * r; }
    }
  }

  // is there room to stand here (outside every collider and post)?
  clear(pos, radius = 0.3) {
    for (const c of this.colliders) if (pos.x > c[0] - radius && pos.x < c[1] + radius && pos.z > c[2] - radius && pos.z < c[3] + radius) return false;
    for (const c of this.circles) if (Math.hypot(pos.x - c.x, pos.z - c.z) < c.r + radius) return false;
    return true;
  }
  // the nearest place to stand to the one wanted: searched outward in rings
  standNear(pos, radius = 0.3) {
    if (this.clear(pos, radius)) return pos.clone();
    for (let r = 0.25; r <= 3; r += 0.25) for (let a = 0; a < 16; a++) {
      const q = new THREE.Vector3(pos.x + Math.cos(a * Math.PI / 8) * r, pos.y, pos.z + Math.sin(a * Math.PI / 8) * r);
      if (this.clear(q, radius)) return q;
    }
    return pos.clone();
  }

  update(dt) { for (const u of this.updaters) u(dt); }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isLight && o.shadow?.map) o.shadow.map.dispose(); });
    for (const d of this.disposables) {
      for (const k of ['map', 'roughnessMap', 'normalMap']) d[k]?.dispose?.();
      d.dispose?.();
    }
  }
}

// canvas textures for signs and striped awnings
export function signTex(lines, { w = 512, h = 160, bg = '#2a2117', fg = '#f1e2bf', font = 'bold 60px Georgia, serif', border = '#a07a3c' } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16); }
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : [lines];
  arr.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (arr.length - 1) / 2) * (h / (arr.length + 0.5))));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export function stripeTex(a, b, n = 8) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 16;
  const g = c.getContext('2d');
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? b : a; g.fillRect((i * 256) / n, 0, 256 / n + 1, 16); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}
