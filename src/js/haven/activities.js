// Things to do together in a resident's apartment, played out rather than faded over: they walk
// to the kettle, the cards come out, the pot goes on. Each activity is a short scene, with
// choices and, where it fits, a minigame (cards, cooking, brushing hair, dancing).
// The Scene helper drives people (walking, sitting, lying, gestures), the officer's view and the
// props, all on the place's per-frame updaters, and tidies everything away afterwards.
import * as THREE from 'three';
import { el, sleep, sexed, clamp } from '../util.js';
import { audio } from '../audio.js';
import { dkb, bindDialog } from '../dialogKeys.js';
import { hipHeight, seatOffset, lookYaw } from './haven.js';
import { profileOf } from './personal.js';
import { toneOf } from './talk.js';
import { ACT_LINES } from './apartment.js';
import { playStandoff, playScrounge, playFlare } from './cardgames.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const pickL = (a) => a[Math.floor(Math.random() * a.length)];
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const smooth = (t) => t * t * (3 - 2 * t);
const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

let steamTex = null;
function softTex() {
  if (steamTex) return steamTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  steamTex = new THREE.CanvasTexture(c);
  return steamTex;
}

// ------------------------------------------------------------------------------------------------
export class Scene {
  constructor(H, ch) {
    this.H = H; this.g = H.game; this.ch = ch; this.r = ch.resident; this.P = H.place;
    this.props = []; this.ups = new Set(); this.cast = new Set([ch]);
    this.tick = (dt) => { for (const u of [...this.ups]) { try { if (u(dt) === false) this.ups.delete(u); } catch (e) { this.ups.delete(u); console.warn('scene', e); } } };
    this.P.updaters.push(this.tick);
    const pl = H.player;
    this.saved = { eye: pl.eye };
    H.busy = true; H.inScene = true;
    pl.enabled = false; pl.ghost = true;
    if (H.companion === ch) H.stopFollow();
    H.ui.prompt?.('');
    document.body.classList.add('acting');
    this.stand(ch);
  }
  on(fn) { this.ups.add(fn); return () => this.ups.delete(fn); }
  // ---- people
  name(ch) { return ch.knownName || ch.resident?.spec?.card?.first || 'They'; }
  tone(ch) { return ch.resident ? toneOf(ch.resident) : 'shy'; }
  sex(ch) { return ch.resident?.spec?.sex || ch.spec?.sex; }
  they(ch) { return sexed('{they}', this.sex(ch)); }
  their(ch, capital = false) { return sexed(capital ? '{Their}' : '{their}', this.sex(ch)); }
  say(ch, text, opts) { if (!ch || !text) return 0; return this.g.say(ch, sexed(text, this.sex(ch)), undefined, null, opts) || 1.5; }
  // say a line (or a pick from a {shy, bold, gruff} pool) and wait until it's said
  async talk(ch, pool, opts) {
    const text = typeof pool === 'string' ? pool : pickL(pool[this.tone(ch)] || pool.any || pool.shy || Object.values(pool)[0]);
    const d = this.say(ch, text, opts);
    await sleep(Math.max(1.1, d) * 1000 + 250);
    return text;
  }
  anim(ch, name, side, dur) { ch?.animator.play(name, side ?? (Math.random() < 0.5 ? 1 : -1), dur || 0); }
  stopAnim(ch, name) { if (ch) ch.animator.gestures = ch.animator.gestures.filter((x) => x.name !== name); }
  flash(ch, mood, w = 0.8, secs = 2.5) { ch?.face.flash(mood, w, secs); }
  head(ch) { const n = ch.vrm.humanoid.getRawBoneNode('head'); return n ? n.getWorldPosition(V()) : ch.root.position.clone().setY(1.5); }
  hand(ch, side = 1) { const n = ch.vrm.humanoid.getRawBoneNode(side > 0 ? 'rightHand' : 'leftHand'); return n ? n.getWorldPosition(V()) : this.head(ch); }
  stand(ch) {
    const an = ch.animator;
    if (ch.lying) this.unlie(ch);
    if (ch.seated) { ch.seated = false; an.sitDrop = 0; an.setPose('idle'); }
    ch.turnTarget = null;
  }
  // a path around the furniture: a coarse grid search over free floor
  route(a, b) {
    const P = this.P, { W, D } = P.size || { W: 8, D: 8 }, S = 0.2;
    const nx = Math.floor((W - 0.5) / S), nz = Math.floor((D - 0.5) / S), x0 = -W / 2 + 0.25, z0 = -D / 2 + 0.25;
    const cell = (p) => [clamp(Math.round((p.x - x0) / S), 0, nx), clamp(Math.round((p.z - z0) / S), 0, nz)];
    const pos = (i, k) => V(x0 + i * S, 0, z0 + k * S);
    const free = new Map(), isFree = (i, k) => { const key = i * 1000 + k; if (!free.has(key)) free.set(key, P.clear(pos(i, k), 0.22)); return free.get(key); };
    const lineFree = (p, q) => { const n = Math.ceil(p.distanceTo(q) / 0.1); for (let s = 1; s < n; s++) if (!P.clear(p.clone().lerp(q, s / n), 0.2)) return false; return true; };
    if (lineFree(a, b)) return [b];
    const nearestFree = (p) => { const [ci, ck] = cell(p); let best = null, bd = 1e9; for (let i = Math.max(0, ci - 6); i <= Math.min(nx, ci + 6); i++) for (let k = Math.max(0, ck - 6); k <= Math.min(nz, ck + 6); k++) if (isFree(i, k)) { const d = pos(i, k).distanceTo(p); if (d < bd) { bd = d; best = [i, k]; } } return best; };
    const s = nearestFree(a), t = nearestFree(b);
    if (!s || !t) return [b];
    const prev = new Map(), key = (c) => c[0] * 1000 + c[1], q = [s];
    prev.set(key(s), null);
    while (q.length) {
      const c = q.shift();
      if (c[0] === t[0] && c[1] === t[1]) break;
      for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const n = [c[0] + di, c[1] + dk];
        if (n[0] < 0 || n[1] < 0 || n[0] > nx || n[1] > nz || prev.has(key(n)) || !isFree(n[0], n[1])) continue;
        prev.set(key(n), c); q.push(n);
      }
    }
    if (!prev.has(key(t))) return [b];
    const cells = []; for (let c = t; c; c = prev.get(key(c))) cells.unshift(pos(c[0], c[1]));
    // pull the string tight
    const pts = [a.clone(), ...cells, b.clone()], out = [];
    let from = pts[0];
    for (let k = 1; k < pts.length; k++) if (k === pts.length - 1 || !lineFree(from, pts[k + 1])) { out.push(pts[k]); from = pts[k]; }
    return out;
  }
  walkTo(ch, x, z, { speed = 1.0, face = null } = {}) {
    const goal = V(x, 0, z), path = this.route(ch.root.position.clone().setY(0), goal);
    const an = ch.animator;
    this.stand(ch);
    an.clipName = this.sex(ch) === 'male' ? 'male' : 'female';
    an.walking = true; an.walkSpeed = speed;
    let i = 0, t = 0;
    return new Promise((res) => this.on((dt) => {
      t += dt;
      const p = ch.root.position, q = path[i];
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.05 || t > 14) {
        if (t > 14 || ++i >= path.length) {
          if (t > 14) p.set(x, 0, z);
          an.walking = false;
          ch.turnTarget = face;
          res();
          return false;
        }
        return;
      }
      const diff = wrap(Math.atan2(dx, dz) - ch.root.rotation.y);
      ch.root.rotation.y += diff * Math.min(1, dt * 7);
      const step = Math.min(d, speed * dt * (Math.abs(diff) > 1.2 ? 0.35 : 1));
      p.x += (dx / d) * step; p.z += (dz / d) * step;
    }));
  }
  turn(ch, yaw, secs = 0.6) { ch.turnTarget = yaw; return sleep(secs * 1000); }
  faceToward(ch, p) { ch.turnTarget = Math.atan2(p.x - ch.root.position.x, p.z - ch.root.position.z); }
  sit(ch, pos, yaw, seatH = 0.46) {
    const an = ch.animator;
    an.walking = false;
    ch.root.position.set(pos.x, 0, pos.z);
    ch.root.rotation.y = yaw; ch.homeYaw = yaw; ch.turnTarget = null;
    an.sitDrop = hipHeight(ch) - seatH - seatOffset(ch);
    an.setPose('sit');
    ch.seated = true;
  }
  // lying on the bed, head at the headboard (−z), on one half of it
  lie(ch, x, top, headZ) {
    const Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0, 'YXZ'));
    const headDir = V(0, 1, 0).applyQuaternion(Q);
    const hips = V(x, top + 0.1, headZ).addScaledVector(headDir, -0.78 * (ch.look?.scale || 1));
    ch.seated = false; ch.turnTarget = null;
    ch.animator.walking = false; ch.animator.sitDrop = null;
    ch.root.rotation.order = 'YXZ';
    ch.root.position.copy(hips).sub(V(0, hipHeight(ch), 0).applyQuaternion(Q));
    ch.root.quaternion.copy(Q);
    ch.animator.setPose('lie', true);
    ch.lying = true;
  }
  unlie(ch, x, z, yaw = 0) {
    ch.lying = false;
    ch.root.rotation.order = 'XYZ';
    ch.root.rotation.set(0, yaw, 0);
    ch.root.position.set(x ?? ch.root.position.x, 0, z ?? ch.root.position.z);
    ch.animator.sitDrop = null;
    ch.animator.setPose('idle', true);
  }
  // ---- the officer's view
  cam(pos, look, { eye, secs = 1.0 } = {}) {
    const pl = this.H.player, from = { p: pl.pos.clone(), eye: pl.eye, yaw: pl.yaw, pitch: pl.pitch };
    const to = { p: pos ? V(pos.x, 0, pos.z) : from.p.clone(), eye: eye ?? from.eye };
    this._track?.();
    let t = 0;
    return new Promise((res) => this.on((dt) => {
      t = Math.min(1, t + dt / Math.max(0.05, secs));
      const k = smooth(t), L = typeof look === 'function' ? look() : look;
      pl.pos.lerpVectors(from.p, to.p, k);
      pl.eye = from.eye + (to.eye - from.eye) * k;
      if (L) {
        const yaw = lookYaw(pl.pos, L), pitch = Math.atan2(L.y - pl.eye, Math.max(0.15, Math.hypot(L.x - pl.pos.x, L.z - pl.pos.z)));
        pl.yaw = from.yaw + wrap(yaw - from.yaw) * k; pl.pitch = from.pitch + (pitch - from.pitch) * k;
      }
      if (t >= 1) { res(); return false; }
    }));
  }
  // keep the view gently on something that moves (a person walking, a hand)
  track(look, rate = 3) {
    this._track?.();
    const pl = this.H.player;
    const off = this.on((dt) => {
      const L = typeof look === 'function' ? look() : look;
      if (!L) return;
      const yaw = lookYaw(pl.pos, L), pitch = Math.atan2(L.y - pl.eye, Math.max(0.15, Math.hypot(L.x - pl.pos.x, L.z - pl.pos.z)));
      const k = Math.min(1, dt * rate);
      pl.yaw += wrap(yaw - pl.yaw) * k; pl.pitch += (pitch - pl.pitch) * k;
    });
    this._track = () => { off(); this._track = null; };
    return this._track;
  }
  // ---- things in the room
  add(obj) { this.P.group.add(obj); this.props.push(obj); return obj; }
  remove(obj) { obj?.parent?.remove(obj); }
  holdIn(obj, ch, side = 1, off = V(0, -0.02, 0)) {
    obj.userData.held = this.on(() => { obj.position.copy(this.hand(ch, side)).add(off); });
    return () => { obj.userData.held?.(); obj.userData.held = null; };
  }
  slide(obj, to, secs = 0.6) {
    const from = obj.position.clone();
    let t = 0;
    return new Promise((res) => this.on((dt) => { t = Math.min(1, t + dt / secs); obj.position.lerpVectors(from, to, smooth(t)); obj.position.y += Math.sin(t * Math.PI) * 0.06; if (t >= 1) { res(); return false; } }));
  }
  steam(pos, { rate = 6, rise = 0.35, size = 0.12 } = {}) {
    const spr = [], tex = softTex();
    let acc = 0, on = true;
    const off = this.on((dt) => {
      acc += dt * rate;
      while (on && acc > 1) {
        acc -= 1;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
        s.position.copy(pos).add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04));
        s.userData.t = 0; s.scale.setScalar(size * 0.4);
        this.P.group.add(s); spr.push(s);
      }
      for (let k = spr.length - 1; k >= 0; k--) {
        const s = spr[k]; s.userData.t += dt / 2;
        const t = s.userData.t;
        s.position.y += dt * rise / 2; s.position.x += Math.sin(t * 6 + k) * dt * 0.02;
        s.scale.setScalar(size * (0.4 + t));
        s.material.opacity = 0.35 * Math.sin(Math.min(1, t) * Math.PI);
        if (t >= 1) { s.parent?.remove(s); s.material.dispose(); spr.splice(k, 1); }
      }
      if (!on && !spr.length) return false;
    });
    const h = { stop: () => { on = false; }, kill: () => { off(); for (const s of spr) { s.parent?.remove(s); s.material.dispose(); } spr.length = 0; } };
    (this.steams ||= []).push(h);
    return h;
  }
  // ---- choices and panels (side panel; keys 1-4 by default, gamepad navigates)
  panel(content, title) {
    const m = this.H.ui.modal(content, { side: true, closable: false, cls: 'act-panel', title });
    bindDialog(m);
    return m;
  }
  choose(options, title = null) {
    return new Promise((res) => {
      let m = null;
      const box = el('div', { class: 'act-choices' }, ...options.map((o, i) => dkb('moment', 'o' + (i + 1), el('button', { style: { textAlign: 'left' }, onclick: () => { m.close(); res(i); } }, o))));
      m = this.panel(box, title);
    });
  }
  // a sweeping marker: press in the zone. Resolves with how close to the middle (0..1, 0 = miss)
  timing(title, { zone = [0.42, 0.62], speed = 0.9, hint = 'Press when the marker is in the green.' } = {}) {
    return new Promise((res) => {
      const bar = el('div', { class: 'act-bar' }, el('div', { class: 'act-zone', style: { left: zone[0] * 100 + '%', width: (zone[1] - zone[0]) * 100 + '%' } }));
      const mark = el('div', { class: 'act-mark' }); bar.append(mark);
      const btn = dkb('moment', 'o1', el('button', { class: 'primary' }, 'Now!'));
      let x = 0, v = speed, done = false, m = null;
      const off = this.on((dt) => { if (done) return false; x += v * dt; if (x > 1) { x = 1; v = -v; } if (x < 0) { x = 0; v = -v; } mark.style.left = x * 100 + '%'; });
      btn.onclick = () => {
        if (done) return;
        done = true; off();
        const mid = (zone[0] + zone[1]) / 2, half = (zone[1] - zone[0]) / 2;
        const q = x >= zone[0] && x <= zone[1] ? 1 - Math.abs(x - mid) / half * 0.5 : 0;
        bar.classList.add(q ? 'hit' : 'miss');
        setTimeout(() => { m.close(); res(q); }, 450);
      };
      m = this.panel(el('div', { class: 'act-timing' }, el('div', { class: 'muted' }, hint), bar, el('div', { class: 'row' }, btn)), title);
      m.keys = ((prev) => (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); btn.click(); return true; } return prev?.(e); })(m.keys);
    });
  }
  // ---- done: tidy up, put the officer back on their feet
  async end({ fade = true } = {}) {
    const H = this.H, pl = H.player;
    if (fade) await H.engine.fadeTo(1);
    this._track?.();
    for (const h of this.steams || []) h.kill();
    this.ups.clear();
    const i = this.P.updaters.indexOf(this.tick);
    if (i >= 0) this.P.updaters.splice(i, 1);
    for (const o of this.props) this.remove(o);
    for (const c of this.H.chars) if (!this.cast.has(c) && c !== this.H.companion) c.animator.walking = false;
    for (const c of this.cast) { this.stand(c); c.animator.walking = false; c.animator.gestures = []; c.face.eyesClosed = 0; }
    audio.loop('act-boil', false); audio.loop('act-sizzle', false);
    pl.eye = this.saved.eye;
    pl.ghost = false;
    const here = this.P.standNear(V(pl.pos.x, 0, pl.pos.z), 0.3);
    pl.teleport(here, pl.yaw, -0.05);
    // face whoever this was with
    pl.yaw = lookYaw(here, this.ch.root.position);
    for (const c of this.cast) if (c.root.position.distanceTo(here) < 0.55) { const q = this.P.standNear(c.root.position.clone().add(V(0.6, 0, 0)), 0.3); c.root.position.copy(q); }
    for (const c of this.cast) for (let k = 0; k < 6; k++) c.update(1 / 30);
    document.body.classList.remove('acting');
    H.inScene = false;
    pl.enabled = !H.ui.modalOpen;
    if (pl.enabled) H.onModalChange?.();
    H.busy = false;
    if (fade) { await H.engine.fadeTo(0); H.engine.fade = 0; }
  }
}

// ------------------------------------------------------------------------------------------------
// where things are in an apartment (see buildApartment)
function layout(P) {
  const { W, D, flip } = P.size;
  const tX = -flip * (W / 2 - 1.3), tZ = D * 0.12;
  const kX = -flip * (W / 2 - 0.35), kZ = D / 2 - 1.1;
  const bedX = flip * (W / 2 - 0.85), bedZ = -D / 2 + 1.25;
  const spot = (tag) => P.spots.find((s) => s.tag === tag);
  return {
    W, D, flip, tX, tZ, kX, kZ, bedX, bedZ,
    top: 0.77, counter: 0.92,
    near: { pos: V(tX, 0, tZ - 0.74), yaw: 0 }, // the chair on the −z side, facing +z
    far: { pos: V(tX, 0, tZ + 0.74), yaw: Math.PI },
    end: { pos: V(tX + flip * 0.86, 0, tZ), yaw: -flip * Math.PI / 2 }, // a stool at the open end
    kitchen: spot('kitchen') || { pos: V(kX + flip * 0.75, 0, kZ), yaw: flip > 0 ? -Math.PI / 2 : Math.PI / 2 },
    window: spot('window') || { pos: V(-flip * W * 0.12, 0, -D / 2 + 0.9), yaw: Math.PI },
    bed: spot('bed'),
  };
}
function cup(color) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.08, 16), mat(color, { roughness: 0.35 }));
  body.position.y = 0.04;
  const tea = new THREE.Mesh(new THREE.CircleGeometry(0.031, 16), mat(0x7a4a22, { roughness: 0.15 }));
  tea.rotation.x = -Math.PI / 2; tea.position.y = 0.072;
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12), mat(color, { roughness: 0.35 }));
  handle.position.set(0.04, 0.042, 0);
  g.add(body, tea, handle);
  g.userData.tea = tea;
  return g;
}
function kettle() {
  const g = new THREE.Group(), m = mat(0xb8bcc0, { metalness: 0.8, roughness: 0.3 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.16, 18), m); b.position.y = 0.08;
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m); lid.position.y = 0.16;
  const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.12, 8), m); sp.position.set(0.1, 0.13, 0); sp.rotation.z = -0.9;
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 6, 14, Math.PI), mat(0x222222)); h.position.y = 0.2;
  g.add(b, lid, sp, h);
  g.userData.spout = V(0.15, 0.17, 0);
  return g;
}
function pot() {
  const g = new THREE.Group(), m = mat(0x3a3a3c, { metalness: 0.6, roughness: 0.4 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.12, 0.13, 20, 1, true), m); b.position.y = 0.065; b.material.side = THREE.DoubleSide;
  const base = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), m); base.rotation.x = -Math.PI / 2; base.position.y = 0.005;
  const soup = new THREE.Mesh(new THREE.CircleGeometry(0.125, 20), mat(0xb5652a, { roughness: 0.2 })); soup.rotation.x = -Math.PI / 2; soup.position.y = 0.02;
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.015, 0.03), m); h.position.set(s * 0.15, 0.11, 0); g.add(h); }
  g.add(b, base, soup);
  g.userData.soup = soup;
  return g;
}
function bowl() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.045, 0.05, 16), mat(0xf0ebe0, { roughness: 0.3 })); b.position.y = 0.025;
  const s = new THREE.Mesh(new THREE.CircleGeometry(0.066, 16), mat(0xb5652a, { roughness: 0.2 })); s.rotation.x = -Math.PI / 2; s.position.y = 0.046;
  g.add(b, s); g.userData.soup = s;
  return g;
}
function board() {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.22), mat(0xb08850)), 0, 0.01, 0));
  const veg = [];
  for (let i = 0; i < 4; i++) { const v = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.05), mat([0xd9772b, 0x4f8a2e, 0xc9b26a, 0xb82a2a][i])); v.position.set(-0.1 + i * 0.065, 0.04, 0); g.add(v); veg.push(v); }
  g.userData.veg = veg;
  return g;
}
function cardStack(n = 8, color = 0x2a3550) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.063, 0.0025, 0.088), mat(i === n - 1 ? color : 0xf2efe6)); c.position.y = i * 0.0028; c.rotation.y = (Math.random() - 0.5) * 0.08; g.add(c); }
  return g;
}
function brush() {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.13), mat(0x6a3e22)), 0, 0, -0.08));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.08), mat(0x2a2a2a)), 0, -0.01, 0.02));
  return g;
}
function radio() {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.15, 0.1), mat(0x7a2e22, { roughness: 0.5 })), 0, 0.075, 0));
  const grille = new THREE.Mesh(new THREE.CircleGeometry(0.05, 16), mat(0xd8c8a0)); grille.position.set(-0.05, 0.075, 0.051); g.add(grille);
  const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.02, 12), mat(0x222222)); dial.rotation.x = Math.PI / 2; dial.position.set(0.07, 0.075, 0.055); g.add(dial);
  return g;
}

// ------------------------------------------------------------------------------------------------
// The activities, as a mixin on Haven (see aptMode.runActivity)
export const Activities = {
  async playActivity(ch, a) {
    const sc = new Scene(this, ch);
    // a friend who's visiting makes room: off the chairs (or off the bed), out of the way
    const friend = this.chars.find((c) => c !== ch && c.resident);
    if (friend && a.id !== 'cards') {
      const L = layout(this.place), b = L.bed;
      const onBed = ['photos', 'nap'].includes(a.id) || !b;
      const to = onBed ? L.far : { pos: b.pos.clone().add(V(0, 0, 0.55)), yaw: b.yaw, seatH: 0.5 };
      sc.walkTo(friend, to.pos.x, to.pos.z, { face: to.yaw }).then(() => sc.sit(friend, to.pos, to.yaw, to.seatH || 0.46));
    }
    const fn = { tea: actTea, window: actWindow, cards: actCards, cook: actCook, photos: actPhotos, hair: actHair, dance: actDance, nap: actNap }[a.id];
    let bond = a.bond;
    try { bond += (await fn.call(this, sc, a)) || 0; }
    catch (e) { console.warn('activity', a.id, e); }
    await sc.end();
    this.minutes = Math.min(this.minutes + Math.max(0, a.min - (sc.spent || 0)), 24 * 60 + 60);
    this.aptLight?.();
    bond = Math.max(0, bond);
    if (bond) this.bond(ch.resident, bond);
    this.ui.toast(`${a.label(ch.resident, profileOf(ch.resident, this.game.residents))}. ${'♥'.repeat(Math.max(1, bond))}`, 'ok', 4);
    this.updateHUD();
  },
};

// sit the officer in a seat (the view at sitting eye height, looking at something)
async function sitOfficer(sc, seat, look, secs = 1.1) {
  const fwd = V(Math.sin(seat.yaw), 0, Math.cos(seat.yaw));
  await sc.cam(seat.pos.clone().addScaledVector(fwd, 0.08), look, { eye: 1.2, secs });
}

// ---- a cup of tea
async function actTea(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), tone = sc.tone(ch);
  sc.track(() => sc.head(ch));
  sc.say(ch, pickL(ACT_LINES.tea[tone]));
  const k = L.kitchen;
  await sc.walkTo(ch, k.pos.x, k.pos.z, { face: k.yaw });
  await sleep(500);
  // the kettle on the stove
  const kt = sc.add(kettle());
  kt.position.set(L.kX, L.counter, L.kZ - 0.3);
  kt.rotation.y = -sc.P.size.flip * Math.PI / 2;
  sc.anim(ch, 'stir', 1, 2.2);
  audio.metalDrop();
  await sleep(1400);
  audio.loop('act-boil', true, { freq: 500, q: 0.6, gain: 0.05 });
  const st = sc.steam(kt.position.clone().add(V(0, 0.24, 0)), { rate: 1 });
  // how they take it: remembered for next time
  const ways = ['"Milk, no sugar."', '"Just black, thanks."', '"Plenty of sugar."', '"However you have it."'];
  const said = r.teaHow != null ? `${pickL(["Let me guess...", "I remember..."])} ${['milk, no sugar', 'black', 'lots of sugar', 'the same as me'][r.teaHow]}?` : pickL(['How do you take it?', 'Milk? Sugar?', 'How do you like it?']);
  sc.say(ch, said);
  await sleep(600);
  const known = r.teaHow;
  const how = await sc.choose(known != null ? ['"You remembered."', '"Actually, let\'s try something new."'] : ways, 'Tea');
  if (known == null) r.teaHow = how;
  else if (how === 0) { sc.flash(ch, 'happy', 0.8); sc.anim(ch, 'giggle'); H.bond(r, 1); }
  // the whistle
  await sleep(1500);
  st.stop();
  const st2 = sc.steam(kt.position.clone().add(V(0, 0.24, 0)), { rate: 9, rise: 0.5 });
  audio.loop('act-boil', false);
  audio.tone({ freq: 1850, dur: 1.4, gain: 0.05, to: 2150 });
  sc.anim(ch, 'flinchHead');
  await sleep(1400);
  st2.stop();
  // pour two cups
  const colors = [0xf2eee6, 0x8fb4c8, 0xd88a7a, 0xe8d8a0];
  const c1 = sc.add(cup(pickL(colors))), c2 = sc.add(cup(pickL(colors)));
  c1.position.set(L.kX + sc.P.size.flip * 0.12, L.counter, L.kZ + 0.25);
  c2.position.set(L.kX + sc.P.size.flip * 0.12, L.counter, L.kZ + 0.4);
  c1.userData.tea.visible = c2.userData.tea.visible = false;
  sc.anim(ch, 'stir', -1, 2.2);
  audio.trickle({ dur: 1.6, gain: 0.05 });
  await sleep(1000); c1.userData.tea.visible = true;
  await sleep(800); c2.userData.tea.visible = true;
  st2.kill();
  // bring them to the table
  const rel1 = sc.holdIn(c1, ch, 1, V(0, -0.06, 0)), rel2 = sc.holdIn(c2, ch, -1, V(0, -0.06, 0));
  sc.anim(ch, 'holdCards', 1, 8);
  await sc.walkTo(ch, L.near.pos.x, L.near.pos.z - 0.1, { face: 0 });
  rel1(); rel2(); sc.stopAnim(ch, 'holdCards');
  c1.position.set(L.tX - 0.1, L.top, L.tZ - 0.22); c2.position.set(L.tX + 0.1, L.top, L.tZ + 0.24);
  audio.drop();
  sc.sit(ch, L.near.pos, L.near.yaw, 0.46);
  sc._track?.();
  await sitOfficer(sc, L.far, () => sc.head(ch).add(V(0, -0.12, 0)));
  sc.track(() => sc.head(ch).add(V(0, -0.12, 0)), 2);
  // sipping and talking
  let bond = 0;
  for (let round = 0; round < 2; round++) {
    const rel = sc.holdIn(c1, ch, 1, V(0, -0.07, 0));
    sc.anim(ch, 'sip', 1, 2.8);
    await sleep(2800);
    rel(); c1.position.set(L.tX - 0.1, L.top, L.tZ - 0.22);
    sc.flash(ch, 'relaxed', 0.6, 3);
    const q = round === 0
      ? { q: pickL(['So... is it alright?', 'Too strong?', "It's not too hot, is it?"]), a: ['"It\'s perfect."', '"A bit strong, but I like it."', '(Take a long, slow sip.)'] }
      : { q: pickL(["I don't usually have company.", 'This is nice. Just sitting.', 'Do you ever get a day where nothing happens?']), a: ['"I\'m glad I came."', '"We should do this more often."', '"I could stay here all afternoon."'] };
    await sc.talk(ch, q.q);
    const i = await sc.choose(q.a, 'Tea');
    if (i === 2 && round === 0) { audio.trickle({ dur: 0.5, gain: 0.03 }); sc.anim(ch, 'giggle'); await sc.talk(ch, { shy: 'Ehehe... I guess that means yes.', bold: "Ha! That's a yes, then.", gruff: '...Good.' }); }
    else { sc.flash(ch, 'happy', 0.8); if (round) { ch.setBlush?.(0.5); bond += 1; } sc.anim(ch, 'nod'); await sleep(900); }
  }
  await sc.talk(ch, ACT_LINES.teaEnd);
  return bond;
}

// ---- looking out of the window
async function actWindow(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), w0 = L.window;
  // in front of the nearest window (two-window rooms have a wall between them)
  const wx = (sc.P.windowXs || [w0.pos.x]).reduce((a, b) => (Math.abs(b - w0.pos.x) < Math.abs(a - w0.pos.x) ? b : a));
  const w = { pos: V(wx, 0, w0.pos.z), yaw: w0.yaw };
  sc.track(() => sc.head(ch));
  await sc.walkTo(ch, w.pos.x + 0.35, w.pos.z, { face: w.yaw });
  const me = sc.P.standNear(V(w.pos.x - 0.35, 0, w.pos.z), 0.25);
  const out = V(w.pos.x + 0.1, 1.5, -L.D / 2 - 4);
  await sc.cam(me, out, { secs: 1.4 });
  sc._track?.();
  const pool = ACT_LINES.window[H.weather] || ACT_LINES.window.clear;
  sc.anim(ch, 'pointOut', 1, 2.8);
  await sc.talk(ch, pickL(pool));
  await sleep(600);
  const prof = profileOf(r, H.game.residents);
  await sc.talk(ch, { shy: `Back in ${prof.origin} I could see the hills from my window...`, bold: `You know what you could see from my window in ${prof.origin}? A wall. This is better.`, gruff: `...Better view than ${prof.origin}.` });
  const i = await sc.choose(['"It\'s beautiful."', `"Do you miss ${prof.origin}?"`, '(Stand together in silence.)'], 'The window');
  let bond = 0;
  if (i === 1) { await sc.cam(null, () => sc.head(ch), { secs: 0.8 }); sc.flash(ch, 'sad', 0.6, 3); sc.anim(ch, 'sigh'); await sc.talk(ch, { shy: "Every day. But... it's getting easier.", bold: "Sometimes. Then I remember the food was terrible.", gruff: '...Some days.' }); bond = 1; }
  else if (i === 2) {
    await sleep(2500);
    sc.anim(ch, 'glance');
    await sc.cam(null, () => sc.head(ch), { secs: 1.0 });
    sc.flash(ch, 'happy', 0.6, 3); ch.setBlush?.(0.4);
    await sc.talk(ch, { shy: "...I like that you don't have to fill the quiet.", bold: "Huh. You're comfortable to be quiet with. That's rare.", gruff: '...Good company.' });
    bond = 1;
  } else { sc.flash(ch, 'happy', 0.7); await sc.talk(ch, { shy: "It is, isn't it?", bold: "Told you. Best view in the block.", gruff: '...Mm.' }); }
  // the closest of them lean on the officer's shoulder for a moment
  if (r.romance === 'together' || (r.affection || 0) >= 30) {
    sc.faceToward(ch, H.player.pos);
    ch.setBlush?.(0.7);
    sc.anim(ch, 'leanBack', -1, 3);
    H.player.nudgeTo.x = (ch.root.position.x - H.player.pos.x) * 0.06;
    await sleep(2600);
    H.player.nudgeTo.set(0, 0, 0);
  }
  return bond;
}

// ---- cards: Standoff or Scrounge alone, Flare with company
async function actCards(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P);
  const friend = H.aptInfo?.friend ? H.chars.find((c) => c.resident?.id === H.aptInfo.friend.id) : null;
  sc.track(() => sc.head(ch));
  sc.say(ch, pickL(ACT_LINES.cards[sc.tone(ch)]));
  // to the table; the friend pulls up a stool
  const going = [sc.walkTo(ch, L.near.pos.x, L.near.pos.z - 0.05, { face: 0 })];
  if (friend) { sc.cast.add(friend); going.push(sc.walkTo(friend, L.end.pos.x + sc.P.size.flip * 0.1, L.end.pos.z, { face: L.end.yaw })); }
  await Promise.all(going);
  sc.sit(ch, L.near.pos, L.near.yaw, 0.46);
  let stool = null;
  if (friend) {
    stool = sc.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.45, 14), mat(0x7a5a3a)));
    stool.position.set(L.end.pos.x + sc.P.size.flip * 0.05, 0.225, L.end.pos.z);
    sc.sit(friend, L.end.pos.clone().add(V(sc.P.size.flip * 0.05, 0, 0)), L.end.yaw, 0.45);
  }
  // the deck on the table
  const deck = sc.add(cardStack(14));
  deck.position.set(L.tX, L.top, L.tZ);
  audio.burst({ dur: 0.3, freq: 2400, type: 'highpass', gain: 0.12 });
  sc._track?.();
  await sitOfficer(sc, L.far, V(L.tX, 0.95, L.tZ - 0.3));
  let res;
  if (friend) {
    await sc.talk(friend, { shy: 'Can I play too?', bold: "Deal me in! I'm not watching from the stool.", gruff: '...Deal me in.' });
    await sc.talk(ch, { shy: "Let's play Flare! Three's better for Flare.", bold: "Flare, then. Three-way. No mercy.", gruff: '...Flare. Three of us.' });
    const mine = sc.add(cardStack(5, 0xb4532a)), theirs = sc.add(cardStack(5, 0x3d84c2)), hers = sc.add(cardStack(5, 0x5d8a38));
    mine.position.set(L.tX, L.top, L.tZ + 0.28); theirs.position.set(L.tX, L.top, L.tZ - 0.28); hers.position.set(L.tX + sc.P.size.flip * 0.38, L.top, L.tZ);
    sc.anim(ch, 'holdCards', 1, 999); sc.anim(friend, 'holdCards', 1, 999);
    res = await playFlare(sc, [ch, friend]);
    sc.stopAnim(ch, 'holdCards'); sc.stopAnim(friend, 'holdCards');
  } else {
    await sleep(300);
    const g = await sc.choose(['Standoff (flip the higher card)', 'Scrounge (ask for ranks, collect sets)'], 'Which game?');
    sc.anim(ch, 'playCard');
    const mine = sc.add(cardStack(6)), theirs = sc.add(cardStack(6));
    mine.position.set(L.tX + 0.12, L.top, L.tZ + 0.25); theirs.position.set(L.tX - 0.12, L.top, L.tZ - 0.25);
    if (g === 1) sc.anim(ch, 'holdCards', 1, 999);
    res = g === 0 ? await playStandoff(sc) : await playScrounge(sc);
    sc.stopAnim(ch, 'holdCards');
  }
  // how it went: they won, they lost, or it was even
  const theyWon = res.won === false && (!friend || res.winner === ch || res.winner == null);
  if (res.won === true) { sc.anim(ch, sc.tone(ch) === 'bold' ? 'throwHandsUp' : 'shrug'); sc.flash(ch, 'surprised', 0.7); await sc.talk(ch, ACT_LINES.cardsLose); }
  else if (theyWon) { sc.anim(ch, 'cheer'); sc.flash(ch, 'happy', 1); await sc.talk(ch, ACT_LINES.cardsWin); }
  else if (res.won === false && friend) { sc.anim(ch, 'clap'); await sc.talk(ch, { shy: 'You were so good!', bold: "Fine, fine. You win this time.", gruff: '...Good game.' }); }
  else { await sc.talk(ch, { shy: 'A draw? That counts as both of us winning.', bold: "A draw. Rematch next time. I mean it.", gruff: '...Even.' }); }
  void r;
  return res.won === null ? 0 : friend ? 1 : 0;
}

// ---- cooking their favourite
async function actCook(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), flip = sc.P.size.flip;
  const prof = profileOf(r, H.game.residents);
  sc.track(() => sc.head(ch));
  sc.say(ch, pickL(ACT_LINES.cook[sc.tone(ch)]));
  const k = L.kitchen;
  await sc.walkTo(ch, k.pos.x, k.pos.z + 0.25, { face: k.yaw });
  const me = sc.P.standNear(V(k.pos.x + flip * 0.15, 0, k.pos.z - 0.55), 0.25);
  sc._track?.();
  const counterPt = V(L.kX + flip * 0.05, L.counter, L.kZ - 0.1);
  await sc.cam(me, counterPt, { secs: 1.2 });
  const bd = sc.add(board()); bd.position.set(L.kX + flip * 0.08, L.counter, L.kZ + 0.35); bd.rotation.y = Math.PI / 2;
  const pt = sc.add(pot()); pt.position.set(L.kX, L.counter, L.kZ - 0.3);
  let score = 0;
  // chop
  await sc.talk(ch, `${prof.food[0].toUpperCase() + prof.food.slice(1)}! First the chopping. You hold, I chop. Tell me when.`);
  for (let i = 0; i < 3; i++) {
    sc.anim(ch, 'chop', 1, 99);
    const q = await sc.timing(`Chop ${i + 1}/3`, { zone: [0.4, 0.6], speed: 0.9 + i * 0.25, hint: 'Steady the board: press when the marker is in the green.' });
    sc.stopAnim(ch, 'chop');
    audio.burst({ dur: 0.05, freq: 1800, gain: 0.25 });
    const v = bd.userData.veg[i]; if (v) v.scale.set(0.5, 0.5, 0.5);
    score += q;
    if (!q) { sc.anim(ch, 'flinch'); sc.say(ch, pickL(['Whoa! Careful!', 'Eek! Hold it still!', 'That was close...'])); }
    else if (q > 0.85) { sc.say(ch, pickL(['Perfect!', 'Nice.', 'Just like that.'])); }
    await sleep(500);
  }
  // into the pot, then keep it from catching
  for (const v of bd.userData.veg) v.visible = false;
  audio.loop('act-sizzle', true, { freq: 3800, type: 'highpass', gain: 0.03 });
  const st = sc.steam(pt.position.clone().add(V(0, 0.14, 0)), { rate: 3 });
  sc.anim(ch, 'stir', 1, 99);
  await sc.talk(ch, { shy: "Now we stir. Don't let it catch...", bold: 'Stir it! Keep it moving or it burns!', gruff: "...Stir. Don't let it burn." });
  score += await stirGame(sc, pt);
  sc.stopAnim(ch, 'stir');
  // season to taste
  const q3 = await sc.timing('A pinch of salt', { zone: [0.46, 0.56], speed: 1.3, hint: 'Just a pinch: press in the green.' });
  score += q3 * 1.2;
  if (!q3) sc.say(ch, pickL(['Ah— that was a handful!', 'Oops. Salty.']));
  const qual = score / 5.2; // 0..1
  st.stop(); audio.loop('act-sizzle', false);
  pt.userData.soup.material.color.set(qual > 0.7 ? 0xc0702e : qual > 0.4 ? 0xa0582a : 0x5a3018);
  // at the table
  await sc.walkTo(ch, L.near.pos.x, L.near.pos.z - 0.05, { face: 0 });
  sc.sit(ch, L.near.pos, L.near.yaw);
  const b1 = sc.add(bowl()), b2 = sc.add(bowl());
  b1.position.set(L.tX, L.top, L.tZ - 0.22); b2.position.set(L.tX, L.top, L.tZ + 0.24);
  for (const b of [b1, b2]) b.userData.soup.material.color.copy(pt.userData.soup.material.color);
  sc.steam(b1.position.clone().add(V(0, 0.06, 0)), { rate: 1.2, size: 0.08 });
  sc.steam(b2.position.clone().add(V(0, 0.06, 0)), { rate: 1.2, size: 0.08 });
  await sitOfficer(sc, L.far, () => sc.head(ch).add(V(0, -0.15, 0)));
  sc.track(() => sc.head(ch).add(V(0, -0.15, 0)), 2);
  sc.anim(ch, 'sip', 1, 2.4);
  await sleep(2400);
  sc.anim(ch, 'sip', 1, 2.4);
  await sleep(1200);
  if (qual > 0.65) { sc.flash(ch, 'happy', 1, 4); sc.anim(ch, 'clap'); await sc.talk(ch, ACT_LINES.cookEnd); }
  else if (qual > 0.35) { sc.flash(ch, 'happy', 0.5); await sc.talk(ch, { shy: "It's... good! A little... rustic.", bold: 'Not our finest work. Still ate every bite.', gruff: '...Edible.' }); }
  else { sc.flash(ch, 'surprised', 0.8); sc.anim(ch, 'giggle'); await sc.talk(ch, { shy: "Ehehe... let's say it was the stove's fault.", bold: "Okay. We are never telling anyone about this.", gruff: '...Burnt. Still. Fun.' }); }
  return qual > 0.75 ? 1 : qual < 0.3 ? -1 : 0;
}
// keep the heat in the band by stirring; 0..1 for time spent in it
function stirGame(sc, pt) {
  return new Promise((res) => {
    const bar = el('div', { class: 'act-bar heat' }, el('div', { class: 'act-zone', style: { left: '35%', width: '35%' } }));
    const mark = el('div', { class: 'act-mark' }); bar.append(mark);
    const left = el('div', { class: 'muted' }, 'Stir to cool it; let it heat up between.');
    const btn = dkb('moment', 'o1', el('button', { class: 'primary' }, 'Stir'));
    let heat = 0.3, t = 0, good = 0, m = null;
    const T = 9;
    btn.onclick = () => { heat = Math.max(0, heat - 0.13); audio.bubble(); };
    const off = sc.on((dt) => {
      t += dt;
      heat = Math.min(1, heat + dt * (0.11 + t * 0.012));
      if (heat > 0.35 && heat < 0.7) good += dt;
      mark.style.left = heat * 100 + '%';
      bar.classList.toggle('miss', heat >= 0.85);
      if (Math.random() < dt * 6) audio.bubble();
      pt.userData.soup.position.y = 0.02 + Math.sin(t * 9) * 0.003 * heat;
      left.textContent = heat >= 0.85 ? "It's catching! Stir!" : `Stir to cool it; let it heat up between. ${Math.ceil(T - t)}s`;
      if (t >= T) { m.close(); res(clamp(good / (T * 0.8), 0, 1) * 2); return false; }
    });
    void off;
    m = sc.panel(el('div', { class: 'act-timing' }, left, bar, el('div', { class: 'row' }, btn)), 'Keep it from burning');
    m.keys = ((prev) => (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); btn.click(); return true; } return prev?.(e); })(m.keys);
  });
}

// ---- old photographs, sitting on the bed
function drawPhoto(kind, seed, caption) {
  const c = document.createElement('canvas'); c.width = 360; c.height = 270;
  const x = c.getContext('2d');
  let s = seed >>> 0; const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0) / 4294967296);
  // paper and sky
  x.fillStyle = '#f3ead8'; x.fillRect(0, 0, 360, 270);
  const g = x.createLinearGradient(0, 14, 0, 220); g.addColorStop(0, '#cbb894'); g.addColorStop(1, '#8f7a58');
  x.fillStyle = g; x.fillRect(14, 14, 332, 206);
  // horizon, a house or hills
  x.fillStyle = '#6f5c40';
  x.beginPath(); x.moveTo(14, 170); for (let i = 0; i <= 8; i++) x.lineTo(14 + i * 41.5, 150 + rnd() * 30); x.lineTo(346, 220); x.lineTo(14, 220); x.fill();
  if (kind !== 'work') { x.fillStyle = '#5a4a33'; const hx = 40 + rnd() * 60; x.fillRect(hx, 110, 70, 60); x.beginPath(); x.moveTo(hx - 8, 112); x.lineTo(hx + 35, 80); x.lineTo(hx + 78, 112); x.fill(); x.fillStyle = '#c8b48a'; x.fillRect(hx + 12, 128, 14, 14); }
  else { x.fillStyle = '#4e4030'; for (let i = 0; i < 4; i++) x.fillRect(30 + i * 80, 90 + rnd() * 20, 50, 130); }
  // people
  const n = { alone: 1, kids: 3, partner: 2, sibling: 2, parent: 2, lost: 3, young: 1, work: 2 }[kind] || 2;
  for (let i = 0; i < n; i++) {
    const small = kind === 'kids' && i === n - 1, h = small ? 0.55 : 0.85 + rnd() * 0.2;
    const px = 160 + (i - (n - 1) / 2) * 52 + rnd() * 8, base = 214;
    x.fillStyle = `rgba(52,40,26,${0.85 + rnd() * 0.1})`;
    x.beginPath(); x.arc(px, base - 108 * h, 12 * h, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(px - 20 * h, base); x.lineTo(px - 15 * h, base - 92 * h); x.quadraticCurveTo(px, base - 100 * h, px + 15 * h, base - 92 * h); x.lineTo(px + 20 * h, base); x.fill();
  }
  // age: grain, a fold and faded corners
  const img = x.getImageData(0, 0, 360, 270), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n2 = (Math.random() - 0.5) * 26; d[i] += n2; d[i + 1] += n2; d[i + 2] += n2 * 0.8; }
  x.putImageData(img, 0, 0);
  x.strokeStyle = 'rgba(255,250,235,0.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(14 + rnd() * 330, 14); x.lineTo(14 + rnd() * 330, 220); x.stroke();
  x.fillStyle = '#4a3a28'; x.font = '18px Caveat, cursive'; x.textAlign = 'center'; x.fillText(caption, 180, 250);
  return c;
}
async function actPhotos(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), b = L.bed, prof = profileOf(r, H.game.residents);
  const seed = r.spec.seed || 7;
  sc.track(() => sc.head(ch));
  await sc.talk(ch, { shy: "I've got a box of old photos... I don't show them to many people.", bold: 'Want to see something embarrassing? Photos. Come sit.', gruff: '...Got some photos. If you want.' });
  const seat = b ? b.pos : V(L.bedX - L.flip * 0.62, 0, L.bedZ + 0.2), yaw = b ? b.yaw : (L.flip > 0 ? -Math.PI / 2 : Math.PI / 2);
  await sc.walkTo(ch, seat.x - Math.sin(yaw) * 0.25, seat.z - 0.3, { face: yaw });
  sc.sit(ch, V(seat.x, 0, seat.z - 0.3), yaw, 0.5);
  sc._track?.();
  const mySeat = V(seat.x + Math.sin(yaw) * 0.05, 0, seat.z + 0.42);
  await sc.cam(mySeat, () => sc.hand(ch, 1).add(V(0, 0.05, 0)), { eye: 1.18, secs: 1.2 });
  const fam = prof.family;
  const kind = /little one/.test(fam) ? 'kids' : /Just me/.test(fam) ? 'alone' : /someone/.test(fam) ? 'partner' : /parents|died|killed/.test(fam) ? 'lost' : /\{?par\b|mother|father|grandmother/.test(fam) ? 'parent' : 'sibling';
  const shots = [
    { kind: 'young', cap: `${prof.origin}, years ago`, say: { shy: `That's me, in ${prof.origin}. I was so small...`, bold: `Look at this haircut. ${prof.origin}, age eleven. A disaster.`, gruff: `...Me. ${prof.origin}. Long time ago.` } },
    { kind: 'work', cap: `the ${prof.job}`, say: { shy: `This was when I worked as a ${prof.job}. I was good at it, I think.`, bold: `${prof.job[0].toUpperCase() + prof.job.slice(1)}. Best years of my life. Mostly.`, gruff: `...Work. ${prof.job[0].toUpperCase() + prof.job.slice(1)}.` } },
    { kind, cap: 'family', say: fam },
  ];
  // the photo in their hands
  const tex = new THREE.CanvasTexture(drawPhoto(shots[0].kind, seed, shots[0].cap));
  const photo = sc.add(new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.1), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })));
  sc.anim(ch, 'holdCup', 1, 999);
  sc.on(() => { const h = sc.hand(ch, 1); photo.position.copy(h).add(V(0, 0.07, 0)); photo.lookAt(H.engine.camera.position); });
  let bond = 0;
  for (const [i, s] of shots.entries()) {
    const canvas = drawPhoto(s.kind, seed + i * 31, s.cap);
    tex.image = canvas; tex.needsUpdate = true;
    const img = el('img', { src: canvas.toDataURL(), class: 'act-photo' });
    const m = sc.panel(el('div', {}, img), `Photograph ${i + 1} of ${shots.length}`);
    if (i === 2) { sc.flash(ch, kind === 'lost' || kind === 'partner' ? 'sad' : 'happy', 0.7, 6); }
    await sc.talk(ch, s.say);
    m.close();
    const opts = i === 2
      ? (kind === 'lost' || kind === 'partner' ? ['"I\'m so sorry."', '(Put a hand on their shoulder.)', '"Thank you for showing me."'] : ['"They look lovely."', '"You must miss them."', '"Thank you for showing me."'])
      : ['"You look happy here."', '"Tell me more about it."'];
    const k = await sc.choose(opts.map((o) => sexed(o, sc.sex(ch))), 'Photographs');
    if (i === 2 && k === 1 && (kind === 'lost' || kind === 'partner')) { sc.anim(ch, 'wipeEyes'); ch.setBlush?.(0.4); await sc.talk(ch, { shy: '...Thank you. Really.', bold: "...Okay. Okay, I'm fine. Thanks.", gruff: '...Thanks.' }); bond += 1; }
    else if (k === 1 && i < 2) { await sc.talk(ch, { shy: 'It was quiet there. I used to walk to the river every evening.', bold: 'Oh, I could talk about it for hours. I will, one day.', gruff: '...Simpler times.' }); }
    else { sc.flash(ch, 'happy', 0.6); sc.anim(ch, 'nod'); await sleep(900); }
  }
  sc.stopAnim(ch, 'holdCup');
  r.known ||= {};
  r.known.family ||= `Family: ${fam.replace(/^([A-Z])/, (c) => c.toLowerCase())}`;
  await sc.talk(ch, ACT_LINES.generic);
  return bond;
}

// ---- brushing their hair: hold to brush, let go in time
async function actHair(sc) {
  const H = this, ch = sc.ch, L = layout(sc.P);
  sc.track(() => sc.head(ch));
  await sc.talk(ch, ACT_LINES.hair);
  await sc.walkTo(ch, L.near.pos.x, L.near.pos.z - 0.05, { face: 0 });
  sc.sit(ch, L.near.pos, L.near.yaw);
  sc._track?.();
  const behind = sc.P.standNear(V(L.near.pos.x, 0, L.near.pos.z - 0.62), 0.2);
  await sc.cam(behind, () => sc.head(ch).add(V(0, -0.05, 0)), { eye: 1.45, secs: 1.3 });
  const br = sc.add(brush());
  br.visible = false;
  sc.anim(ch, 'leanBack', 1, 999);
  let calm = 0, ows = 0;
  const STROKES = 7;
  for (let i = 0; i < STROKES; i++) {
    const knot = Math.random() < 0.3;
    const q = await brushStroke(sc, i, STROKES, knot);
    // the stroke itself: crown down the back of the head
    br.visible = true;
    const h = sc.head(ch), back = V(-Math.sin(ch.root.rotation.y), 0, -Math.cos(ch.root.rotation.y));
    const from = h.clone().add(V(0, 0.1, 0)).addScaledVector(back, 0.06), to = h.clone().add(V(0, q < 0 ? -0.05 : -0.28, 0)).addScaledVector(back, 0.11);
    br.position.copy(from); br.lookAt(to);
    audio.burst({ dur: 0.5, freq: 5200, type: 'highpass', gain: 0.05, attack: 0.1 });
    await sc.slide(br, to, q < 0 ? 0.25 : 0.7);
    br.visible = false;
    if (q < 0) {
      ows++;
      sc.stopAnim(ch, 'leanBack'); sc.anim(ch, 'flinchHead'); sc.flash(ch, 'angry', 0.5, 1.5);
      ch.face.eyesClosed = 0;
      sc.say(ch, pickL(knot ? ['Ow! A knot!', 'Ah! Gently!'] : ['Ow!', 'Ouch, ouch!', 'Not so hard!']));
      await sleep(1200);
      sc.anim(ch, 'leanBack', 1, 999);
    } else if (q > 0) {
      calm += q;
      ch.face.eyesClosed = Math.min(0.85, 0.2 + calm * 0.15);
      ch.setBlush?.(Math.min(0.9, 0.15 + calm * 0.12));
      sc.flash(ch, 'relaxed', 0.9, 3);
      if (i === 2 || i === 5) sc.say(ch, pickL(ACT_LINES.hair[sc.tone(ch)]), { emotion: 'whisper' });
    } else { sc.say(ch, pickL(["You can press a little harder, you know.", 'Mm? Was that it?'])); }
    await sleep(350);
  }
  sc.stopAnim(ch, 'leanBack');
  ch.face.eyesClosed = 0;
  await sc.cam(null, () => sc.head(ch), { secs: 0.6 });
  if (ows >= 3) { await sc.talk(ch, { shy: "I think... that's enough brushing for today. Ehehe.", bold: 'Okay, my scalp has had enough. Thank you. I think.', gruff: '...Enough.' }); return -1; }
  sc.flash(ch, 'happy', 1, 4);
  await sc.talk(ch, calm > 4.5 ? { shy: "That was... so nice. I nearly fell asleep.", bold: "You're hired. Every day. I'm serious.", gruff: '...Do that again sometime.' } : ACT_LINES.generic);
  setTimeout(() => ch.setBlush?.(ch.baseBlush || 0), 5000);
  return calm > 4.5 ? 1 : 0;
}
// hold to brush, release in the gentle band: 1 = lovely, 0 = too light, −1 = tugged
function brushStroke(sc, i, n, knot) {
  return new Promise((res) => {
    const zone = knot ? [0.5, 0.68] : [0.45, 0.8];
    const bar = el('div', { class: 'act-bar' }, el('div', { class: 'act-zone', style: { left: zone[0] * 100 + '%', width: (zone[1] - zone[0]) * 100 + '%' } }));
    const mark = el('div', { class: 'act-mark' }); bar.append(mark);
    const btn = dkb('moment', 'o1', el('button', { class: 'primary' }, 'Hold to brush'));
    let p = 0, holding = false, done = false, m = null;
    const finish = () => {
      if (done || !holding) return;
      done = true; holding = false;
      const q = p > zone[1] ? -1 : p >= zone[0] ? 1 : 0;
      bar.classList.add(q > 0 ? 'hit' : 'miss');
      window.removeEventListener('keyup', up); window.removeEventListener('pointerup', finish);
      setTimeout(() => { m.close(); res(q); }, 300);
    };
    const up = (e) => { if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Digit1') finish(); };
    const startHold = () => { if (!done) holding = true; };
    btn.addEventListener('pointerdown', (e) => { e.preventDefault(); startHold(); });
    btn.onclick = () => { if (holding) finish(); else if (!done) holding = true; }; // a gamepad press: start, then press again to let go
    window.addEventListener('pointerup', finish);
    window.addEventListener('keyup', up);
    sc.on(() => { if (done) return false; if (holding) { p = Math.min(1, p + (1 / 60) * (knot ? 0.75 : 0.95)); mark.style.left = p * 100 + '%'; if (p >= 1) finish(); } });
    m = sc.panel(el('div', { class: 'act-timing' }, el('div', { class: 'muted' }, knot ? 'A tangle here: brush slowly and let go early.' : 'Hold, then let go in the green: gentle strokes.'), bar, el('div', { class: 'row' }, btn)), `Stroke ${i + 1}/${n}`);
    m.keys = (e) => { if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'Digit1') && !e.repeat) { e.preventDefault(); startHold(); return true; } return false; };
  });
}

// ---- dancing to the radio: press the arrows on the beat
async function actDance(sc) {
  const H = this, ch = sc.ch, L = layout(sc.P);
  sc.track(() => sc.head(ch));
  await sc.talk(ch, ACT_LINES.dance);
  // the radio on the table, the floor in the middle of the room
  const rd = sc.add(radio()); rd.position.set(L.tX, L.top, L.tZ); rd.rotation.y = L.flip * Math.PI / 2;
  const mid = sc.P.standNear(V(L.flip * 0.2, 0, L.D * 0.05), 0.3);
  await sc.walkTo(ch, mid.x, mid.z);
  const me = sc.P.standNear(V(mid.x, 0, mid.z + 1.0), 0.25);
  sc._track?.();
  await sc.cam(me, () => sc.head(ch).add(V(0, -0.2, 0)), { secs: 1.0 });
  sc.faceToward(ch, H.player.pos);
  sc.track(() => sc.head(ch).add(V(0, -0.2, 0)), 2);
  audio.burst({ dur: 0.4, freq: 3000, gain: 0.06 }); // the click of the dial
  const res = await rhythm(sc);
  const q = res.hits / res.n;
  if (q > 0.7) { sc.anim(ch, 'jumpForJoy'); sc.flash(ch, 'happy', 1, 4); ch.setBlush?.(0.6); await sc.talk(ch, { shy: "We were actually good! I can't believe it!", bold: 'We should enter a contest. I am SERIOUS.', gruff: '...You can dance. Huh.' }); }
  else if (q > 0.4) { sc.anim(ch, 'giggle'); sc.flash(ch, 'happy', 0.8); await sc.talk(ch, ACT_LINES.generic); }
  else { sc.anim(ch, 'giggle'); await sc.talk(ch, { shy: "You stepped on my foot four times. Ehehe... it's fine.", bold: "Two left feet! But you've got spirit.", gruff: '...My feet hurt.' }); }
  setTimeout(() => ch.setBlush?.(ch.baseBlush || 0), 5000);
  return q > 0.7 ? 1 : q < 0.3 ? -1 : 0;
}
const ARROWS = [{ k: ['ArrowLeft', 'KeyA'], s: '←' }, { k: ['ArrowUp', 'KeyW'], s: '↑' }, { k: ['ArrowDown', 'KeyS'], s: '↓' }, { k: ['ArrowRight', 'KeyD'], s: '→' }];
function rhythm(sc) {
  return new Promise((res) => {
    const ch = sc.ch, pl = sc.H.player;
    const BEAT = 0.5, N = 16, LEAD = 4; // cue every other beat after a bar of intro
    const cues = Array.from({ length: N }, (_, i) => ({ t: (LEAD + i * 2) * BEAT, d: Math.floor(Math.random() * 4), judged: false }));
    const lane = el('div', { class: 'act-lane' }), hitLine = el('div', { class: 'act-hitline' });
    lane.append(hitLine);
    const nodes = cues.map((c) => { const n = el('div', { class: 'act-arrow' }, ARROWS[c.d].s); lane.append(n); return n; });
    const fb = el('div', { class: 'act-fb' }, 'Get ready…');
    const pads = el('div', { class: 'row act-pads' }, ...ARROWS.map((a, i) => el('button', { onclick: () => hit(i) }, a.s)));
    let t = 0, hits = 0, beatN = -1, m = null, over = false;
    const hit = (d) => {
      if (over) return;
      const c = cues.filter((x) => !x.judged).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
      if (!c || Math.abs(c.t - t) > 0.35) return;
      c.judged = true;
      const err = Math.abs(c.t - t), ok = c.d === d && err < 0.25;
      nodes[cues.indexOf(c)].classList.add(ok ? 'hit' : 'miss');
      fb.textContent = ok ? (err < 0.09 ? 'Perfect!' : 'Good!') : 'Miss';
      if (ok) { hits++; if (Math.random() < 0.4) sc.anim(ch, pickL(['bounce', 'cheer', 'giggle'])); }
      else if (Math.random() < 0.5) sc.anim(ch, 'giggle');
    };
    // the music: bass on the beat, a chord every bar, a hat on the off-beat
    const BASS = [110, 110, 146.8, 130.8], CH = [[220, 277, 330], [220, 277, 330], [293.7, 370, 440], [261.6, 330, 392]];
    sc.anim(ch, 'sway', 1, 999);
    sc.on((dt) => {
      if (over) return false;
      t += dt;
      const b = Math.floor(t / BEAT);
      if (b !== beatN) {
        beatN = b;
        const bar = Math.floor(b / 4) % 4;
        audio.tone({ freq: BASS[bar], dur: 0.22, type: 'triangle', gain: 0.09 });
        if (b % 4 === 0) for (const f of CH[bar]) audio.tone({ freq: f, dur: 1.6, type: 'sine', gain: 0.025 });
        setTimeout(() => audio.burst({ dur: 0.03, freq: 7000, type: 'highpass', gain: 0.05 }), BEAT * 500);
        pl.nudgeTo.y = 0.012;
        setTimeout(() => { pl.nudgeTo.y = 0; }, 120);
        if (b === 15 || b === 31) { // a twirl
          const y0 = ch.root.rotation.y; let k = 0;
          sc.on((dt2) => { k = Math.min(1, k + dt2 / 0.8); ch.root.rotation.y = y0 + smooth(k) * Math.PI * 2; if (k >= 1) return false; });
        }
      }
      for (const [i, c] of cues.entries()) {
        const dtc = c.t - t, n = nodes[i];
        n.style.top = (dtc / 2.0) * 100 + 70 + '%';
        n.style.left = 12 + c.d * 22 + '%';
        n.style.opacity = dtc > 2 || dtc < -0.6 ? 0 : 1;
        if (!c.judged && dtc < -0.3) { c.judged = true; n.classList.add('miss'); fb.textContent = 'Miss'; }
      }
      if (t > cues[N - 1].t + 1.2) {
        over = true;
        sc.stopAnim(ch, 'sway');
        m.close();
        res({ hits, n: N });
        return false;
      }
    });
    m = sc.panel(el('div', { class: 'act-dance' }, el('div', { class: 'muted' }, 'Press the arrow (or WASD) as it crosses the line.'), lane, fb, pads), 'Dance');
    m.keys = (e) => { const i = ARROWS.findIndex((a) => a.k.includes(e.code)); if (i >= 0 && !e.repeat) { e.preventDefault(); hit(i); return true; } return false; };
  });
}

// ---- lying down together
async function actNap(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), flip = L.flip;
  sc.track(() => sc.head(ch));
  await sc.talk(ch, ACT_LINES.nap);
  const b = L.bed;
  if (b) { await sc.walkTo(ch, b.pos.x, b.pos.z, { face: b.yaw }); sc.sit(ch, b.pos, b.yaw, 0.5); await sleep(1400); }
  sc._track?.();
  await H.engine.fadeTo(1);
  const headZ = L.bedZ - 0.92, top = 0.55;
  sc.lie(ch, L.bedX - flip * 0.3, top, headZ);
  const myHead = V(L.bedX + flip * 0.34, 0, headZ + 0.02);
  H.player.pos.set(myHead.x, 0, myHead.z);
  H.player.eye = top + 0.42;
  const theirFace = () => sc.head(ch).add(V(0, 0.02, 0));
  const f = theirFace();
  H.player.yaw = lookYaw(H.player.pos, f); H.player.pitch = Math.atan2(f.y - H.player.eye, Math.hypot(f.x - myHead.x, f.z - myHead.z));
  H.player.rollTo = flip * 0.15;
  for (let k = 0; k < 8; k++) ch.update(1 / 30);
  await H.engine.fadeTo(0); H.engine.fade = 0;
  sc.track(theirFace, 1.5);
  ch.setBlush?.(0.6);
  await sleep(800);
  await sc.talk(ch, { shy: '...Is this okay?', bold: "Comfy? Don't answer. You're comfy.", gruff: '...Hm. Comfortable.' }, { emotion: 'whisper' });
  const i = await sc.choose(['(Hold their hand.)', '"Get some sleep."', '(Lie still and listen to the rain on the glass.)'].map((o) => sexed(o, sc.sex(ch))), 'Resting');
  let bond = 0;
  if (i === 0) { ch.setBlush?.(1); sc.flash(ch, 'happy', 0.8, 4); sc.anim(ch, 'restHand', -1, 6); await sc.talk(ch, { shy: '...Your hand is warm.', bold: "Mm. Don't let go yet.", gruff: '...Stay.' }, { emotion: 'whisper' }); bond = 1; }
  else if (i === 1) { await sc.talk(ch, { shy: 'Only if you stay...', bold: 'Five minutes. Wake me in five.', gruff: '...Mm.' }, { emotion: 'whisper' }); }
  // drifting off: the light moves across the room
  for (let k = 0; k < 10; k++) { ch.face.eyesClosed = Math.min(1, k / 6); await sleep(220); }
  await H.engine.fadeTo(0.85, 1.2);
  const sleepMins = 50, steps = 10;
  for (let k = 0; k < steps; k++) { H.minutes += sleepMins / steps; H.aptLight?.(); if (k % 3 === 0) sc.anim(ch, 'sigh'); await sleep(450); }
  await H.engine.fadeTo(0, 1.2); H.engine.fade = 0;
  // waking
  await sleep(600);
  ch.face.eyesClosed = 0.4; await sleep(400); ch.face.eyesClosed = 0;
  sc.anim(ch, 'stretch');
  sc.flash(ch, 'happy', 0.7, 4);
  await sc.talk(ch, ACT_LINES.napEnd, { emotion: 'whisper' });
  await H.engine.fadeTo(1);
  sc.unlie(ch, L.bedX - flip * 1.05, L.bedZ + 0.5, -flip * Math.PI / 2);
  H.player.rollTo = 0; H.player.roll = 0;
  H.player.pos.set(L.bedX - flip * 1.1, 0, L.bedZ + 1.4);
  void r;
  sc.spent = sleepMins;
  return bond;
}
