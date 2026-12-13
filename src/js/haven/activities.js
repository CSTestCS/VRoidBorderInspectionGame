// Things to do together in a resident's apartment, played out rather than faded over: they walk
// to the kettle, the cards come out, the pot goes on. Each activity is a short scene, with
// choices and, where it fits, a minigame (cards, cooking, brushing hair, dancing).
// The Scene helper drives people (walking, sitting, lying, gestures), the officer's view and the
// props, all on the place's per-frame updaters, and tidies everything away afterwards.
import * as THREE from 'three';
import { sleep, sexed, clamp } from '../util.js';
import { audio } from '../audio.js';
import { hipHeight, seatOffset, lookYaw } from './haven.js';
import { profileOf } from './personal.js';
import { toneOf } from './talk.js';
import { ACT_LINES } from './apartment.js';
import { tableSession } from './tabletop/index.js';
import { aptTable } from './tabletop/kit.js';
import { fresh } from '../speech/fresh.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const pickL = fresh; // the line heard least recently (speech/fresh.js)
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
    // free look (when this.freeLook is on): once the officer looks around (dragging the mouse, holding
    // the right button, or the arrow keys while it isn't their turn) the view stays where they leave
    // it, whatever the scene would point it at, until they press C to hand it back
    this.look = { held: null, by: null, bp: null };
    this.tick = (dt) => {
      const pl = H.player, lk = this.look;
      if (lk.by != null) { pl.yaw = lk.by; pl.pitch = lk.bp; } // the scene's own aim, without the officer's
      for (const u of [...this.ups]) { try { if (u(dt) === false) this.ups.delete(u); } catch (e) { this.ups.delete(u); console.warn('scene', e); } }
      lk.by = pl.yaw; lk.bp = pl.pitch;
      if (!this.freeLook) { lk.held = null; return; }
      if (!this.picking) {
        const k = this.keys;
        const yaw = (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0) - (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0);
        const pitch = (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0);
        if (yaw || pitch) this.lookBy(yaw * dt * 1.6, pitch * dt * 1.1);
      }
      if (lk.held) { lk.held.pitch = clamp(lk.held.pitch, -1.3, 1.3); pl.yaw = lk.held.yaw; pl.pitch = lk.held.pitch; }
    };
    this.P.updaters.push(this.tick);
    const pl = H.player;
    this.saved = { eye: pl.eye };
    H.busy = true; H.inScene = true; H.actScene = this;
    pl.enabled = false; pl.ghost = true;
    if (H.companion === ch) H.stopFollow();
    H.ui.prompt?.('');
    document.body.classList.add('acting');
    this.stand(ch);
    // the pointer works in the room: free the mouse, and click on things to use them
    pl.unlock?.();
    const dom = H.engine.renderer.domElement;
    this.ptr = { ndc: new THREE.Vector2(-9, -9), down: false, rdown: false, clicked: false, px: 0, py: 0, moved: 0 };
    this.ray = new THREE.Raycaster();
    const at = (e) => { const r = dom.getBoundingClientRect(); this.ptr.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.ptr.px = e.clientX; this.ptr.py = e.clientY; };
    this._on = {
      move: (e) => {
        at(e); this.ptr.moved = performance.now();
        if (this.freeLook && ((this.ptr.down && !this.picking) || this.ptr.rdown)) {
          const s = 0.0035 * (pl.sensitivity || 1);
          this.lookBy(-e.movementX * s, -e.movementY * s * (pl.invertY ? -1 : 1));
        }
      },
      down: (e) => {
        if (e.button === 2) { this.ptr.rdown = true; return; }
        if (e.button !== 0) return;
        at(e); this.ptr.down = true; this.ptr.clicked = true; this.ptr.downAt = performance.now();
      },
      up: (e) => { if (e.button === 2) this.ptr.rdown = false; else this.ptr.down = false; },
    };
    window.addEventListener('pointermove', this._on.move);
    dom.addEventListener('pointerdown', this._on.down);
    window.addEventListener('pointerup', this._on.up);
    this.keys = new Set();
    this._on.key = (e) => { if (e.type === 'keyup') { this.keys.delete(e.code); return; } };
    window.addEventListener('keyup', this._on.key);
    H.sceneKey = (e) => { this.keys.add(e.code); if (this.freeLook && e.code === 'KeyC') this.look.held = null; this.onKey?.(e); this._pickKey?.(e); };
  }
  // ---- the pointer: what's under it
  hit(objs) {
    if (!objs.length || this.ptr.ndc.x < -2) return null;
    this.ray.setFromCamera(this.ptr.ndc, this.H.engine.camera);
    return this.ray.intersectObjects(objs, true)[0] || null;
  }
  // a point on a horizontal plane (or any plane) under the pointer
  onPlane(plane) {
    this.ray.setFromCamera(this.ptr.ndc, this.H.engine.camera);
    return this.ray.ray.intersectPlane(plane, new THREE.Vector3());
  }
  // the officer turning their head (see free look)
  lookBy(dy, dp) { const lk = this.look; lk.held ||= { yaw: lk.by ?? this.H.player.yaw, pitch: lk.bp ?? this.H.player.pitch }; lk.held.yaw += dy; lk.held.pitch += dp; }
  hint(text) { this.H.ui.prompt(text ? `<span class="scene-hint">${text}</span>` : '', true); }
  cursor(kind) { const d = this.H.engine.renderer.domElement; if (d.style.cursor !== (kind || '')) d.style.cursor = kind || ''; }
  // wait until one of the items is clicked (or picked with the arrow keys and Enter).
  // items: [{ obj, value, hover }]; hover(on) is called as the pointer comes and goes
  pick(items, { hint = null, onHover = null } = {}) {
    if (hint) this.hint(hint);
    this.ptr.clicked = false;
    let cur = null, kb = -1;
    return new Promise((res) => {
      const done = (v) => { off(); this.picking = null; this._pickKey = null; setHover(null); this.cursor(''); if (hint) this.hint(''); res(v); };
      const setHover = (it) => { if (it === cur) return; cur?.hover?.(false); cur = it; cur?.hover?.(true); onHover?.(it?.value ?? null); };
      this._pickKey = (e) => {
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD'].includes(e.code)) { kb = (kb + (['ArrowLeft', 'ArrowUp', 'KeyA'].includes(e.code) ? -1 : 1) + items.length) % items.length; setHover(items[kb]); e.preventDefault(); }
        else if ((e.code === 'Enter' || e.code === 'KeyE') && cur) { e.preventDefault(); done(cur.value); }
      };
      this.picking = { items, done };
      const off = this.on(() => {
        const live = items.filter((it) => it.obj?.parent);
        if (performance.now() - this.ptr.moved < 1500 || kb < 0) {
          const h = this.hit(live.map((it) => it.obj));
          let it = null;
          if (h) for (let o = h.object; o && !it; o = o.parent) it = live.find((x) => x.obj === o) || null;
          if (it || performance.now() - this.ptr.moved < 1500) setHover(it);
        }
        this.cursor(cur ? 'pointer' : '');
        if (this.ptr.clicked) { this.ptr.clicked = false; if (cur) done(cur.value); }
      });
    });
  }
  on(fn) { this.ups.add(fn); return () => this.ups.delete(fn); }
  // run fn every frame until it returns something (which the promise resolves to)
  until(fn) { return new Promise((res) => this.on((dt) => { const v = fn(dt); if (v !== undefined) { res(v); return false; } })); }
  // the pointer on a level surface at height y
  onLevel(y) { return this.ptr.ndc.x < -2 ? null : this.onPlane(new THREE.Plane(V(0, 1, 0), -y)); }
  // ---- people
  name(ch) { return ch.knownName || ch.resident?.spec?.card?.first || 'They'; }
  tone(ch) { return ch.resident ? toneOf(ch.resident) : 'shy'; }
  sex(ch) { return ch.resident?.spec?.sex || ch.spec?.sex; }
  they(ch) { return sexed('{they}', this.sex(ch)); }
  their(ch, capital = false) { return sexed(capital ? '{Their}' : '{their}', this.sex(ch)); }
  say(ch, text, opts) { if (!ch || !text) return 0; return this.g.say(ch, sexed(text, this.sex(ch)), undefined, null, opts) || (opts?.chatter ? 0 : 1.5); }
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
    const id = (ch._walkId = (ch._walkId || 0) + 1); // a newer walk, or sitting down, ends this one
    return new Promise((res) => this.on((dt) => {
      if (ch._walkId !== id) { res(); return false; }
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
    ch._walkId = (ch._walkId || 0) + 1; // stop any walk still under way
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
    const pl = this.H.player, from = { p: pl.pos.clone(), eye: pl.eye, yaw: this.look.by ?? pl.yaw, pitch: this.look.bp ?? pl.pitch };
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
  // put away whatever was lying on a surface (a radio, books, a big pot) while it's in use
  clearArea(c, hx, hz, top, minH = 0.015) {
    const box = new THREE.Box3(), size = V(), mid = V();
    this.hidden ||= [];
    this.P.group.traverse((o) => {
      if (!o.isMesh || !o.visible || this.props.includes(o)) return;
      box.setFromObject(o); box.getSize(size); box.getCenter(mid);
      if (box.min.y > top - 0.03 && box.min.y < top + 0.15 && size.y > minH && size.x < hx * 1.6 && Math.abs(mid.x - c.x) < hx && Math.abs(mid.z - c.z) < hz) { o.visible = false; this.hidden.push(o); }
    });
  }
  clearTable(L) { this.clearArea(V(L.tX, 0, L.tZ), 0.52, 0.42, L.top); }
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
  steam(pos, { rate = 6, rise = 0.35, size = 0.12, color = 0xffffff, opacity = 0.35 } = {}) {
    const spr = [], tex = softTex();
    let acc = 0, on = true;
    const cfg = { rate, color, opacity };
    const off = this.on((dt) => {
      acc += dt * cfg.rate;
      while (on && acc > 1) {
        acc -= 1;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: cfg.color, transparent: true, depthWrite: false, opacity: 0 }));
        s.position.copy(pos).add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04));
        s.userData.t = 0; s.scale.setScalar(size * 0.4);
        this.P.group.add(s); spr.push(s);
      }
      for (let k = spr.length - 1; k >= 0; k--) {
        const s = spr[k]; s.userData.t += dt / 2;
        const t = s.userData.t;
        s.position.y += dt * rise / 2; s.position.x += Math.sin(t * 6 + k) * dt * 0.02;
        s.scale.setScalar(size * (0.4 + t));
        s.material.opacity = cfg.opacity * Math.sin(Math.min(1, t) * Math.PI);
        if (t >= 1) { s.parent?.remove(s); s.material.dispose(); spr.splice(k, 1); }
      }
      if (!on && !spr.length) return false;
    });
    const h = { cfg, stop: () => { on = false; }, kill: () => { off(); for (const s of spr) { s.parent?.remove(s); s.material.dispose(); } spr.length = 0; } };
    (this.steams ||= []).push(h);
    return h;
  }
  // something to say: the same small prompt as other moments (its keys answer it)
  async choose(options) {
    const k = await this.g.moments.choose(options.map((o, i) => [i, o]), 30);
    return k ?? 0;
  }
  // ---- done: tidy up, put the officer back on their feet
  async end({ fade = true } = {}) {
    const H = this.H, pl = H.player;
    if (fade) await H.engine.fadeTo(1);
    this._track?.();
    for (const h of this.steams || []) h.kill();
    for (const o of this.hidden || []) o.visible = true;
    window.removeEventListener('pointermove', this._on.move);
    H.engine.renderer.domElement.removeEventListener('pointerdown', this._on.down);
    window.removeEventListener('pointerup', this._on.up);
    window.removeEventListener('keyup', this._on.key);
    H.sceneKey = null; H.actScene = null; this.cursor(''); this.hint('');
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
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.24), mat(0xb08850)), 0, 0.01, 0));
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
    const joins = a.id === 'cards' && friend && this.aptInfo?.friend?.id === friend.resident.id;
    if (friend && !joins) {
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
    ch.resident.together = { day: this.dayKey, id: a.id };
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
  const friend = H.aptInfo?.friend ? H.chars.find((c) => c !== ch && c.resident?.id === H.aptInfo.friend.id) : null;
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
  sc.clearTable(L);
  audio.burst({ dur: 0.3, freq: 2400, type: 'highpass', gain: 0.12 });
  sc._track?.();
  await sitOfficer(sc, L.far, V(L.tX, 0.86, L.tZ - 0.38));
  // the games come out of the cupboard: any of them, at the kitchen table
  if (friend) await sc.talk(friend, { shy: 'Can I play too?', bold: "Deal me in! I'm not watching from the stool.", gruff: '...Deal me in.' });
  await sc.talk(ch, { shy: 'I have a few games... pick one?', bold: 'Right! What are we playing? Pick a box.', gruff: '...Pick one.' });
  const T = aptTable(L);
  const seats = friend ? T.seats.slice() : [T.seats[0], T.seats[2]];
  const results = await tableSession(sc, T, friend ? [friend, ch] : [ch], { seated: true, seats });
  const last = results[results.length - 1] || { won: null };
  const res = { won: last.won, winner: last.winner?.ch || null };
  // how it went: they won, they lost, or it was even
  const theyWon = res.won === false && (!friend || res.winner === ch || res.winner == null);
  if (res.won === true) { sc.anim(ch, sc.tone(ch) === 'bold' ? 'throwHandsUp' : 'shrug'); sc.flash(ch, 'surprised', 0.7); await sc.talk(ch, ACT_LINES.cardsLose); }
  else if (theyWon) { sc.anim(ch, 'cheer'); sc.flash(ch, 'happy', 1); await sc.talk(ch, ACT_LINES.cardsWin); }
  else if (res.won === false && friend) { sc.anim(ch, 'clap'); await sc.talk(ch, { shy: 'You were so good!', bold: "Fine, fine. You win this time.", gruff: '...Good game.' }); }
  else { await sc.talk(ch, { shy: 'A draw? That counts as both of us winning.', bold: "A draw. Rematch next time. I mean it.", gruff: '...Even.' }); }
  void r;
  return res.won === null ? 0 : friend ? 1 : 0;
}

// ---- cooking their favourite: you chop, they cook, you stir and season
const VEG = [{ c: 0xd9772b, r: 0.016, len: 0.15 }, { c: 0x6f9a3a, r: 0.013, len: 0.17 }, { c: 0xe2d6a8, r: 0.022, len: 0.12 }, { c: 0xb82a2a, r: 0.018, len: 0.11 }];
function knife() {
  const g = new THREE.Group();
  const blade = at(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.03, 0.002), mat(0xd8dde2, { metalness: 0.9, roughness: 0.2 })), 0, 0.015, 0);
  const handle = at(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.018, 0.014), mat(0x3a2418)), 0.072, 0.022, 0);
  g.add(blade, handle);
  return g;
}
function spoon() {
  const g = new THREE.Group(), w = mat(0xb48a58);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), w); head.scale.set(1, 0.35, 1.4);
  const stick = at(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.007, 0.3, 8), w), 0, 0.15, 0);
  g.add(head, stick);
  return g;
}
function shaker() {
  const g = new THREE.Group();
  g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.07, 14), mat(0xf4f4f0, { roughness: 0.2, transparent: true, opacity: 0.85 })), 0, 0.035, 0));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xb8bcc0, { metalness: 0.8, roughness: 0.3 })), 0, 0.07, 0));
  return g;
}
// a vegetable lying across the board (along z), drawn as the pieces it's been cut into
function vegRow(sc, base, v) {
  const g = sc.add(new THREE.Group()); g.position.copy(base);
  const m = mat(v.c, { roughness: 0.5 });
  const R = { g, v, cuts: [], z0: -v.len / 2, z1: v.len / 2, build() {
    g.clear();
    const e = [R.z0, ...R.cuts.slice().sort((a, b) => a - b), R.z1];
    for (let i = 0; i < e.length - 1; i++) {
      const L = e[i + 1] - e[i] - (e.length > 2 ? 0.002 : 0);
      const p = new THREE.Mesh(new THREE.CylinderGeometry(v.r, v.r, Math.max(0.002, L), 12), m);
      p.rotation.x = Math.PI / 2;
      p.position.set(0, v.r, (e[i] + e[i + 1]) / 2 + (i - (e.length - 2) / 2) * 0.003 * (e.length > 2 ? 1 : 0));
      g.add(p);
    }
  } };
  R.build();
  return R;
}
async function actCook(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), flip = sc.P.size.flip;
  const prof = profileOf(r, H.game.residents);
  const top = L.counter + 0.02, ring = top + 0.03; // the worktop, and the stove ring the pot sits on
  const boardP = V(L.kX + flip * 0.06, top, L.kZ + 0.35), potP = V(L.kX, ring, L.kZ - 0.3);
  const camAt = (z) => V(L.kX + flip * 0.42, 0, z); // right up at the counter (the officer's a ghost in scenes)
  const front = (z, d = 0.7) => sc.P.standNear(V(L.kX + flip * d, 0, z), 0.25);
  sc.track(() => sc.head(ch));
  sc.say(ch, pickL(ACT_LINES.cook[sc.tone(ch)]));
  const atStove = front(potP.z - 0.05, 0.62);
  await sc.walkTo(ch, atStove.x, atStove.z, { face: L.kitchen.yaw });
  sc._track?.();
  const bd = sc.add(board()); bd.position.copy(boardP); bd.rotation.y = Math.PI / 2;
  const pt = sc.add(pot()); pt.position.copy(potP);
  const salt = sc.add(shaker()); salt.position.set(L.kX + flip * 0.12, top, potP.z + 0.24);
  sc.clearArea(V(L.kX, 0, L.kZ), 0.3, 0.7, top, 0.05); // (not the stove rings)
  await sc.cam(camAt(boardP.z + 0.04), V(boardP.x + flip * 0.04, top, boardP.z), { eye: 1.55, secs: 1.2 });
  // ---- chopping: the knife follows your hand; click to cut
  const rows = VEG.slice(0, 3).map((v, i) => vegRow(sc, boardP.clone().add(V((i - 1) * 0.055 * -flip, 0.02, 0)), v));
  await sc.talk(ch, `${prof.food[0].toUpperCase() + prof.food.slice(1)}! You chop, I'll get the pot going. Nice even pieces.`);
  sc.anim(ch, 'stir', 1, 999);
  const kn = sc.add(knife());
  kn.rotation.y = flip > 0 ? 0 : Math.PI; // handle toward the officer
  const CUTS = 5;
  let chopQ = 0, lastChop = 0, sloppy = 0, rowsDone = 0;
  sc.hint('Move the knife over a vegetable and click to cut: five cuts each, evenly spaced. (Or arrows and Space.)');
  sc.ptr.clicked = false;
  const kPos = V(boardP.x, top + 0.07, boardP.z);
  sc.aimFn = () => { const R = rows.find((x) => x.cuts.length < CUTS); return R ? R.g.position.clone().add(V(0, 0, (Math.random() - 0.5) * R.v.len * 0.8)) : null; }; // (for tests)
  let down = 0;
  // (keyboard: the arrows move the knife, Space cuts)
  const cam = H.engine.camera, K = (...c) => c.some((x) => sc.keys.has(x)) ? 1 : 0;
  sc.onKey = (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); sc.ptr.clicked = true; } };
  await sc.until((dt) => {
    const kx = K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA'), ky = K('ArrowUp', 'KeyW') - K('ArrowDown', 'KeyS');
    if (kx || ky) {
      const rt = V(1, 0, 0).applyQuaternion(cam.quaternion).setY(0).normalize(), fw = V(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
      kPos.addScaledVector(rt, kx * dt * 0.2).addScaledVector(fw, ky * dt * 0.2);
      kPos.x = clamp(kPos.x, boardP.x - 0.1, boardP.x + 0.1); kPos.z = clamp(kPos.z, boardP.z - 0.15, boardP.z + 0.15);
    } else if (performance.now() - sc.ptr.moved < 1500) {
      const p = sc.onLevel(top + 0.035); // where the pointer meets the vegetables (the knife hovers above that spot)
      if (p) { p.x = clamp(p.x, boardP.x - 0.1, boardP.x + 0.1); p.z = clamp(p.z, boardP.z - 0.15, boardP.z + 0.15); kPos.lerp(p, sc.ptr.clicked ? 1 : Math.min(1, dt * 18)); }
    }
    down = Math.max(0, down - dt * 7);
    kn.position.set(kPos.x, top + 0.02 + 0.05 * Math.min(1, down > 0 ? 1 - down : 1), kPos.z);
    if (sc.ptr.clicked) {
      sc.ptr.clicked = false;
      const now = performance.now() / 1000;
      if (now - lastChop < 0.14) return;
      lastChop = now; down = 1;
      kn.position.y = top + 0.022;
      audio.burst({ dur: 0.04, freq: 1500, gain: 0.25 });
      const row = rows.find((R) => R.cuts.length < CUTS && Math.abs(kPos.x - R.g.position.x) < 0.03);
      if (!row) return;
      const z = kPos.z - row.g.position.z;
      if (z < row.z0 + 0.006 || z > row.z1 - 0.006 || row.cuts.some((c) => Math.abs(c - z) < 0.006)) return;
      row.cuts.push(z); row.build();
      audio.burst({ dur: 0.05, freq: 2200, type: 'highpass', gain: 0.18 });
      if (now - (row.t || 0) < 0.3) { sloppy++; if (sloppy === 2) { sc.anim(ch, 'flinch'); sc.say(ch, pickL(['Whoa! Careful with that!', 'Eek! Mind your fingers!', 'Slow down, slow down!'])); } }
      row.t = now;
      if (row.cuts.length === CUTS) {
        // how even were the pieces?
        const e = [row.z0, ...row.cuts.sort((a, b) => a - b), row.z1], ls = e.slice(1).map((x, i) => x - e[i]);
        const mean = ls.reduce((a, b) => a + b) / ls.length, sd = Math.sqrt(ls.reduce((a, b) => a + (b - mean) ** 2, 0) / ls.length);
        const q = clamp(1 - (sd / mean) * 1.6, 0, 1);
        chopQ += q; rowsDone++;
        if (rowsDone === 1) setTimeout(() => sc.say(ch, q > 0.65 ? pickL(['Ooh, neat!', 'Look at those! Perfect.', 'Nice and even.']) : pickL(['Those are... chunks. Rustic!', "Hm, big ones and little ones. It'll cook.", 'Creative sizes.'])), 200);
        if (rowsDone === rows.length) return true;
      }
    }
  });
  chopQ /= rows.length;
  sc.aimFn = null; sc.onKey = null;
  sc.remove(kn);
  // ---- into the pot
  sc.stopAnim(ch, 'stir');
  await sc.talk(ch, { shy: 'Now tip it all in...', bold: 'Into the pot! Bring the board!', gruff: '...In the pot.' });
  const bdHit = bd.children[0];
  await sc.pick([{ obj: bdHit, value: 1, hover: (on) => bd.position.setY(top + (on ? 0.01 : 0)) }], { hint: 'Click the board to tip it into the pot.' });
  await sc.cam(null, potP.clone().add(V(0, 0, 0.2)), { secs: 0.6 });
  sc.slide(bd, potP.clone().add(V(flip * 0.02, 0.18, 0.18)), 0.6);
  for (const R of rows) sc.slide(R.g, potP.clone().add(V(0, 0.18, 0.12)), 0.6);
  await sleep(650);
  let tilt = 0;
  await sc.until((dt) => { tilt = Math.min(1, tilt + dt * 2.5); bd.rotation.x = -tilt * 0.9; return tilt >= 1 ? true : undefined; });
  for (const R of rows) {
    [...R.g.children].forEach((p, i) => { sc.P.group.attach(p); sc.props.push(p); sc.slide(p, potP.clone().add(V((Math.random() - 0.5) * 0.12, 0.03, (Math.random() - 0.5) * 0.12)), 0.35 + i * 0.02); });
  }
  audio.burst({ dur: 0.6, freq: 3800, type: 'highpass', gain: 0.18 });
  await sleep(500);
  sc.slide(bd, boardP.clone(), 0.5); bd.rotation.x = 0;
  audio.loop('act-sizzle', true, { freq: 3800, type: 'highpass', gain: 0.03 });
  // swap places: they tidy at the board, you take the stove
  const st = sc.steam(potP.clone().add(V(0, 0.14, 0)), { rate: 3 });
  const smoke = sc.steam(potP.clone().add(V(0, 0.12, 0)), { rate: 0, color: 0x2a2622, opacity: 0.5, size: 0.16 });
  const tidy = front(boardP.z + 0.1, 0.62);
  sc.walkTo(ch, tidy.x, tidy.z, { face: L.kitchen.yaw });
  await sc.cam(camAt(potP.z + 0.05), potP.clone().add(V(flip * 0.02, 0, 0)), { eye: 1.55, secs: 1.0 });
  await sc.talk(ch, { shy: "Keep it moving so it doesn't catch...", bold: "Stir! Round and round! Don't let it burn!", gruff: "...Stir. Don't let it burn." });
  const stir = await stirPot(sc, pt, potP, st, smoke);
  // ---- season: hold to shake
  const sq = await saltPot(sc, salt, potP);
  const qual = clamp((chopQ * 1.4 + stir + sq * 1.2) / 4.6, 0, 1);
  st.stop(); smoke.stop(); audio.loop('act-sizzle', false);
  pt.userData.soup.material.color.set(qual > 0.7 ? 0xc0702e : qual > 0.4 ? 0xa0582a : 0x5a3018);
  // a taste from the spoon
  sc.hint('');
  await sc.walkTo(ch, atStove.x, atStove.z + 0.25, { face: L.kitchen.yaw });
  sc.anim(ch, 'sip', 1, 2.2);
  await sleep(1600);
  sc.flash(ch, qual > 0.5 ? 'happy' : 'surprised', 0.8);
  await sc.talk(ch, qual > 0.65 ? { shy: 'Mm...! Oh, that is good.', bold: "Oh, that's GOOD. We're geniuses.", gruff: '...Good.' } : qual > 0.35 ? { shy: "Mm. It's... it's food!", bold: 'Hm! Interesting! Edible!', gruff: '...Fine.' } : { shy: 'Oh... oh dear.', bold: "Okay, wow. That's a flavour.", gruff: '...Hm.' });
  // at the table
  await sc.walkTo(ch, L.near.pos.x, L.near.pos.z - 0.05, { face: 0 });
  sc.sit(ch, L.near.pos, L.near.yaw);
  sc.clearTable(L);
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
// hold the mouse and circle the spoon round the pot: stirring cools it, the heat climbs between.
// Bubbles, steam and, when it catches, smoke and a crackle tell you how it's doing. 0..2
function stirPot(sc, pt, potP, steam, smoke) {
  const ch = sc.ch, soup = pt.userData.soup, base = soup.material.color.clone(), burnt = new THREE.Color(0x2a1a10);
  const sp = sc.add(spoon());
  const lvl = potP.y + 0.02, R = 0.095;
  const bubbles = [];
  let heat = 0.3, t = 0, good = 0, ang = null, w = 0, warned = 0, praised = 0, spAt = potP.clone().setY(lvl);
  const TIME = 12;
  sc.hint('Hold the mouse button and circle the spoon round the pot to stir. (Or hold Space.)');
  return sc.until((dt) => {
    t += dt;
    // where the spoon is: the pointer over the soup, kept inside the pot
    const p = sc.onLevel(lvl);
    const auto = sc.keys.has('Space');
    if (auto) { const a = t * 5; p?.set(potP.x + Math.cos(a) * R * 0.7, lvl, potP.z + Math.sin(a) * R * 0.7); }
    if (p) {
      const d = V(p.x - potP.x, 0, p.z - potP.z); if (d.length() > R) d.setLength(R);
      spAt.lerp(potP.clone().add(d).setY(lvl), Math.min(1, dt * 20));
    }
    const a = Math.atan2(spAt.z - potP.z, spAt.x - potP.x), rad = Math.hypot(spAt.z - potP.z, spAt.x - potP.x);
    const held = sc.ptr.down || auto;
    if (ang != null && held) { let da = a - ang; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; w = w * 0.85 + (Math.abs(da) / Math.max(dt, 1e-3)) * (rad / R) * 0.15; }
    else w *= 0.85;
    ang = a;
    sp.position.copy(spAt).setY(lvl + (held ? 0 : 0.03));
    sp.rotation.set(0, 0, 0); sp.lookAt(sc.H.engine.camera.position); sp.rotateX(-Math.PI / 2 + 0.6);
    // heat
    heat = clamp(heat + dt * (0.1 + t * 0.011) - dt * Math.min(1, w / 6) * 0.34, 0, 1);
    if (heat > 0.35 && heat < 0.72) good += dt;
    if (w > 2 && Math.random() < dt * 4) audio.burst({ dur: 0.12, freq: 900 + Math.random() * 400, gain: 0.04 });
    // how it looks and sounds
    soup.material.color.copy(base).lerp(burnt, clamp((heat - 0.78) / 0.22, 0, 1) * 0.8);
    soup.position.y = 0.02 + Math.sin(t * 9) * 0.003 * heat;
    steam.cfg.rate = 1 + heat * 6;
    smoke.cfg.rate = heat > 0.85 ? 5 : 0;
    if (Math.random() < dt * heat * 10) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), mat(0xd09050, { roughness: 0.1 }));
      const aa = Math.random() * Math.PI * 2, rr = Math.random() * R;
      b.position.set(potP.x + Math.cos(aa) * rr, lvl + 0.001, potP.z + Math.sin(aa) * rr); b.userData.t = 0;
      sc.add(b); bubbles.push(b);
    }
    for (let i = bubbles.length - 1; i >= 0; i--) { const b = bubbles[i]; b.userData.t += dt * 3; b.scale.setScalar(0.5 + b.userData.t); if (b.userData.t > 1) { sc.remove(b); bubbles.splice(i, 1); audio.bubble(); } }
    if (heat > 0.85) { if (Math.random() < dt * 8) audio.burst({ dur: 0.03, freq: 2500 + Math.random() * 2000, type: 'highpass', gain: 0.08 }); if (t - warned > 4) { warned = t; sc.anim(ch, 'flinchHead'); sc.say(ch, pickL(["It's catching! Stir!", 'I smell burning!', 'Stir, stir, stir!'])); } }
    else if (heat > 0.4 && heat < 0.65 && t - praised > 5 && t > 3 && w > 1) { praised = t; sc.say(ch, pickL(['Perfect, just like that.', 'Mm, smells right.', "That's it."])); }
    if (t >= TIME) { sc.remove(sp); for (const b of bubbles) sc.remove(b); sc.hint(''); return clamp(good / (TIME * 0.75), 0, 1) * 2; }
  });
}
// hold to shake salt over the pot; they nod when it's about right. 0..1
function saltPot(sc, salt, potP) {
  const ch = sc.ch, home = salt.position.clone(), over = potP.clone().add(V(0, 0.2, 0.03));
  const grains = [];
  let amt = 0, started = false, nodded = false, yelled = false, after = 0;
  sc.hint('Hold the mouse button to shake in some salt. Let go when it\'s enough. (Or hold Space.)');
  sc.say(ch, pickL(['A good pinch of salt. Not too much!', 'Salt! Just enough.']));
  sc.ptr.clicked = false;
  return sc.until((dt) => {
    const held = (sc.ptr.down && (started || sc.ptr.clicked)) || sc.keys.has('Space');
    if (held) started = true;
    salt.position.lerp(held || (started && after < 0.3) ? over : home, Math.min(1, dt * 8));
    salt.rotation.z = THREE.MathUtils.lerp(salt.rotation.z, held ? 2.4 : 0, Math.min(1, dt * 10));
    if (held && salt.position.distanceTo(over) < 0.05) {
      amt += dt * 0.9;
      salt.position.y = over.y + Math.sin(performance.now() / 45) * 0.012;
      if (Math.random() < dt * 25) audio.burst({ dur: 0.03, freq: 6000, type: 'highpass', gain: 0.03 });
      for (let k = 0; k < 3; k++) { const g = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.002, 0.002), mat(0xffffff)); g.position.copy(salt.position).add(V((Math.random() - 0.5) * 0.02, -0.04, (Math.random() - 0.5) * 0.02)); g.userData.v = 0; sc.add(g); grains.push(g); }
      if (amt > 0.8 && !nodded) { nodded = true; sc.anim(ch, 'nod'); }
      if (amt > 1.45 && !yelled) { yelled = true; sc.anim(ch, 'throwHandsUp'); sc.say(ch, pickL(['Whoa, whoa! Enough!', "That's plenty!"])); }
    }
    for (let i = grains.length - 1; i >= 0; i--) { const g = grains[i]; g.userData.v += dt * 3; g.position.y -= g.userData.v * dt; if (g.position.y < potP.y + 0.02) { sc.remove(g); grains.splice(i, 1); } }
    if (started && !held) after += dt;
    if (started && !held && after > 0.6 && !grains.length) {
      salt.position.copy(home); salt.rotation.z = 0; sc.hint('');
      const q = amt >= 0.65 && amt <= 1.3 ? 1 : amt >= 0.4 && amt <= 1.7 ? 0.5 : 0;
      if (amt < 0.4) sc.say(ch, pickL(["That's barely a sprinkle!", 'A little more next time.']));
      else if (amt > 1.7) sc.say(ch, pickL(['Ah— that was a handful!', 'Oops. Salty.']));
      return q;
    }
  });
}

// ---- old photographs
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
// the back of a photo: someone's handwriting
function drawBack(lines, seed) {
  const c = document.createElement('canvas'); c.width = 360; c.height = 270;
  const x = c.getContext('2d');
  x.fillStyle = '#efe6d2'; x.fillRect(0, 0, 360, 270);
  x.fillStyle = 'rgba(120,100,70,0.08)'; for (let i = 0; i < 40; i++) x.fillRect((seed * 37 + i * 53) % 360, (seed * 11 + i * 29) % 270, 30, 2);
  x.fillStyle = '#2e3a5a'; x.font = '30px Caveat, "Segoe Script", cursive'; x.textAlign = 'left';
  lines.forEach((l, i) => { x.save(); x.translate(34, 80 + i * 46); x.rotate(-0.03 + i * 0.01); x.fillText(l, 0, 0); x.restore(); });
  return c;
}
function photoCard(front, back) {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(0.14, 0.105);
  const mf = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(front), roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.25 });
  mf.emissiveMap = mf.map; mf.map.colorSpace = THREE.SRGBColorSpace;
  const mb = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(back), roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.25 });
  mb.emissiveMap = mb.map; mb.map.colorSpace = THREE.SRGBColorSpace;
  const f = new THREE.Mesh(geo, mf), b = new THREE.Mesh(geo, mb);
  f.position.z = 0.0004; b.rotation.y = Math.PI; b.position.z = -0.0004;
  g.add(f, b);
  return g;
}
function shoebox() {
  const g = new THREE.Group();
  const m = mat(0xc9b48e, { roughness: 0.9 }), dark = mat(0x8a7350);
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.012, 0.18), dark), 0, 0.006, 0));
  for (const [w, d, x, z] of [[0.3, 0.008, 0, 0.086], [0.3, 0.008, 0, -0.086], [0.008, 0.18, 0.146, 0], [0.008, 0.18, -0.146, 0]]) g.add(at(new THREE.Mesh(new THREE.BoxGeometry(w, 0.09, d), m), x, 0.045, z));
  for (let i = 0; i < 9; i++) { const p = at(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.003, 0.1), mat([0xe8dcc0, 0xd9c8a4, 0xf0e8d8][i % 3])), -0.06 + (i % 3) * 0.05, 0.02 + i * 0.006, (i % 2) * 0.02 - 0.01); p.rotation.y = (i * 0.37) % 0.5 - 0.25; g.add(p); }
  const lid = at(new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.012, 0.19), m), 0.02, 0.006, -0.22); lid.rotation.y = 0.12; // beside it, on the bed
  g.add(lid);
  return g;
}
// ---- old photographs, sitting on the bed: take one out, look at it, turn it over, put it down
async function actPhotos(sc) {
  const H = this, ch = sc.ch, r = sc.r, L = layout(sc.P), b = L.bed, prof = profileOf(r, H.game.residents);
  const seed = r.spec.seed || 7;
  const cam = H.engine.camera;
  sc.track(() => sc.head(ch));
  await sc.talk(ch, { shy: "I've got a box of old photos... I don't show them to many people.", bold: 'Want to see something embarrassing? Photos. Come sit.', gruff: '...Got some photos. If you want.' });
  const seat = b ? b.pos : V(L.bedX - L.flip * 0.62, 0, L.bedZ + 0.2), yaw = b ? b.yaw : (L.flip > 0 ? -Math.PI / 2 : Math.PI / 2);
  const inward = V(-Math.sin(yaw), 0, -Math.cos(yaw)); // from the bed's edge onto the bed
  await sc.walkTo(ch, seat.x - Math.sin(yaw) * 0.25, seat.z - 0.3, { face: yaw });
  sc.sit(ch, V(seat.x, 0, seat.z - 0.3), yaw, 0.5);
  sc._track?.();
  const midZ = seat.z + 0.06;
  const box = sc.add(shoebox());
  box.position.set(seat.x, 0.553, midZ).addScaledVector(inward, 0.2); box.rotation.y = yaw;
  const mySeat = V(seat.x + Math.sin(yaw) * 0.05, 0, seat.z + 0.42);
  await sc.cam(mySeat, box.position.clone().add(V(0, 0.15, -0.05)), { eye: 1.18, secs: 1.2 });
  const fam = prof.family;
  const kind = /little one/.test(fam) ? 'kids' : /Just me/.test(fam) ? 'alone' : /someone/.test(fam) ? 'partner' : /parents|died|killed/.test(fam) ? 'lost' : /\{?par\b|mother|father|grandmother/.test(fam) ? 'parent' : 'sibling';
  const Job = prof.job[0].toUpperCase() + prof.job.slice(1);
  const shots = [
    { kind: 'young', cap: `${prof.origin}, years ago`, back: [`${prof.origin}.`, 'Summer. Age 11.', 'Would NOT stand still.'],
      say: { shy: `That's me, in ${prof.origin}. I was so small...`, bold: `Look at this haircut. ${prof.origin}, age eleven. A disaster.`, gruff: `...Me. ${prof.origin}. Long time ago.` },
      backSay: { shy: 'My mother wrote on the back of everything... "would not stand still." Ehehe.', bold: '"Would NOT stand still." Slander. Accurate slander.', gruff: '...She wrote on all of them.' },
      more: { shy: 'It was quiet there. I used to walk to the river every evening.', bold: 'Oh, I could talk about that place for hours. I will, one day.', gruff: '...Simpler times.' } },
    { kind: 'work', cap: `the ${prof.job}`, back: [`First week as a ${prof.job}.`, "Didn't break anything!", '(Broke something.)'],
      say: { shy: `This was when I worked as a ${prof.job}. I was good at it, I think.`, bold: `${Job}. Best years of my life. Mostly.`, gruff: `...Work. ${Job}.` },
      backSay: { shy: "Someone at work wrote that. ...I did break something. A little.", bold: "The bit in brackets is a LIE. Mostly.", gruff: '...Hmph. Workmates.' },
      more: { shy: 'I miss the routine of it, sometimes. Knowing what each day would be.', bold: 'I was the best on the shift. Ask anyone. Well. Anyone still around.', gruff: '...Honest work. Miss it.' } },
    { kind, cap: 'family', back: kind === 'alone' ? ['Me, myself and I.', 'Took it myself.'] : kind === 'kids' ? ['All of us.', 'Before the crossing.', 'Keep this one safe.'] : ['Home.', 'The last good summer.'],
      say: fam,
      backSay: kind === 'alone' ? { shy: "...I took that one myself. There wasn't anyone else to.", bold: "Self-portrait! Very artistic. ...Very alone.", gruff: '...Took it myself.' } : { shy: '"Keep this one safe"... I did. It\'s the only one I have of all of us.', bold: "I wrote that the night before we left. Funny, what you think to write.", gruff: '...Wrote that the night we left.' } },
  ];
  sc.anim(ch, 'leanIn', 1, 999);
  let bond = 0;
  const laid = [];
  for (const [i, s] of shots.entries()) {
    const ph = sc.add(photoCard(drawPhoto(s.kind, seed + i * 31, s.cap), drawBack(s.back, seed + i)));
    ph.position.copy(box.position).add(V(0, 0.05, 0)); ph.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    ph.visible = false;
    // take one out of the box
    await sc.pick([{ obj: box, value: 1, hover: (on) => box.scale.setScalar(on ? 1.04 : 1) }], { hint: i === 0 ? 'Click the box to take out a photograph.' : null });
    ph.visible = true;
    audio.burst({ dur: 0.15, freq: 3200, type: 'highpass', gain: 0.06 });
    // held up in front of you; it turns over when you click it
    let turn = 0, goalTurn = 0, held = true;
    const offHold = sc.on((dt) => {
      if (!held) return false;
      turn += (goalTurn - turn) * Math.min(1, dt * 7);
      cam.updateMatrixWorld();
      const p = V(0.0, -0.04, -0.27).applyMatrix4(cam.matrixWorld);
      const q = cam.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, turn, 0.04)));
      ph.position.lerp(p, Math.min(1, dt * 8)); ph.quaternion.slerp(q, Math.min(1, dt * 8));
    });
    if (i === 2) sc.flash(ch, kind === 'lost' || kind === 'partner' ? 'sad' : 'happy', 0.7, 6);
    // look at it a while and they tell you more
    let look = 0, told = false;
    const offLook = sc.on((dt) => {
      if (sc.hit([ph])) look += dt; else look = Math.max(0, look - dt);
      if (look > 2.5 && !told && s.more && sc._talked) { told = true; sc.talk(ch, s.more); }
    });
    sc._talked = false;
    await sc.talk(ch, s.say);
    sc._talked = true;
    await sc.pick([{ obj: ph, value: 1 }], { hint: i === 0 ? 'Click the photo to turn it over.' : null });
    goalTurn = Math.PI;
    audio.burst({ dur: 0.08, freq: 2600, type: 'highpass', gain: 0.06 });
    await sleep(600);
    await sc.talk(ch, s.backSay);
    offLook();
    if (i === 2) {
      const opts = kind === 'lost' || kind === 'partner' ? ['"I\'m so sorry."', '(Put a hand on their shoulder.)', '"Thank you for showing me."'] : ['"They look lovely."', '"You must miss them."', '"Thank you for showing me."'];
      const k = await sc.choose(opts.map((o) => sexed(o, sc.sex(ch))));
      if (k === 1 && (kind === 'lost' || kind === 'partner')) { sc.anim(ch, 'wipeEyes'); ch.setBlush?.(0.4); await sc.talk(ch, { shy: '...Thank you. Really.', bold: "...Okay. Okay, I'm fine. Thanks.", gruff: '...Thanks.' }); bond += 1; }
      else { sc.flash(ch, 'happy', 0.6); sc.anim(ch, 'nod'); await sleep(900); }
    }
    // put it down on the bed
    await sc.pick([{ obj: ph, value: 1 }], { hint: i === 0 ? 'Click it again to put it down on the bed.' : null });
    held = false; offHold();
    const spot = V(seat.x, 0.557 + i * 0.001, midZ + (i - 1) * 0.16).addScaledVector(inward, 0.45);
    const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0, 'YXZ'));
    flat.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), lookYaw(spot, mySeat) + (Math.random() - 0.5) * 0.3));
    sc.slide(ph, spot, 0.5);
    sc.on((dt) => { ph.quaternion.slerp(flat, Math.min(1, dt * 8)); if (ph.quaternion.angleTo(flat) < 0.01) return false; });
    laid.push(ph);
    if (i < 2) { sc.anim(ch, 'leanIn', 1, 999); await sleep(400); }
  }
  sc.stopAnim(ch, 'leanIn');
  sc.hint('');
  r.known ||= {};
  r.known.family ||= `Family: ${fam.replace(/^([A-Z])/, (c) => c.toLowerCase())}`;
  await sc.cam(null, () => sc.head(ch), { secs: 0.8 });
  await sc.talk(ch, ACT_LINES.generic);
  return bond;
}

// ---- brushing their hair: drag the brush down from the crown, gently, and work the knots out
async function actHair(sc) {
  const H = this, ch = sc.ch, L = layout(sc.P), cam = H.engine.camera;
  sc.track(() => sc.head(ch));
  await sc.talk(ch, ACT_LINES.hair);
  await sc.walkTo(ch, L.near.pos.x, L.near.pos.z - 0.05, { face: 0 });
  sc.sit(ch, L.near.pos, L.near.yaw);
  sc._track?.();
  const behind = V(L.near.pos.x, 0, L.near.pos.z - 0.5); // just behind the chair back (a ghost in scenes)
  await sc.cam(behind, () => sc.head(ch).add(V(0, -0.1, 0)), { eye: 1.55, secs: 1.3 });
  const br = sc.add(brush());
  const basis = new THREE.Matrix4();
  sc.anim(ch, 'leanBack', 1, 999);
  const GOAL = 7;
  let good = 0, ows = 0, stroke = null, lag = 0, t = 0, lastSound = 0, lastY = null, v = 0, said = 0;
  const bp = sc.head(ch);
  sc.hint('Press and drag the brush down from the top of the head. Slow and gentle. (Or hold Space.)');
  const res = await sc.until((dt) => {
    t += dt;
    const head = sc.head(ch), toCam = cam.position.clone().sub(head).setY(0).normalize();
    const surf = head.clone().addScaledVector(toCam, 0.1);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(toCam, surf);
    const auto = sc.keys.has('Space');
    let want = null;
    if (auto) { if (!stroke) want = head.clone().add(V(0, 0.13, 0)).addScaledVector(toCam, 0.1); else want = bp.clone().add(V(0, -dt * 0.3, 0)); }
    else if (sc.ptr.ndc.x > -2) { sc.ray.setFromCamera(sc.ptr.ndc, cam); want = sc.ray.ray.intersectPlane(plane, V()); }
    if (want) {
      const side = new THREE.Vector3().crossVectors(V(0, 1, 0), toCam).normalize();
      const off = want.clone().sub(head), lat = clamp(off.dot(side), -0.13, 0.13), up = clamp(off.y, -0.38, 0.16);
      want = head.clone().addScaledVector(side, lat).add(V(0, up, 0)).addScaledVector(toCam, 0.1 - Math.max(0, up - 0.05) * 0.5);
      bp.lerp(want, Math.min(1, dt * (lag > 0 ? 4 : 22)));
    }
    lag = Math.max(0, lag - dt);
    const pressed = sc.ptr.down || auto;
    br.position.copy(bp).addScaledVector(toCam, pressed ? 0 : 0.03);
    // bristles to the hair, the handle down toward your hand
    { const y = toCam.clone(), z = V(0, 1, 0).addScaledVector(toCam, pressed ? -0.3 : 0).normalize(), x = new THREE.Vector3().crossVectors(y, z).normalize(); z.crossVectors(x, y); br.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z)); }
    // downward speed, smoothed
    if (lastY != null) v = v * 0.8 + ((lastY - bp.y) / Math.max(dt, 1e-3)) * 0.2;
    lastY = bp.y;
    const rel = bp.y - head.y;
    if (pressed && !stroke && rel > 0.04) stroke = { y0: rel, knot: Math.random() < 0.35 ? -0.05 - Math.random() * 0.15 : null, passed: false };
    if (!pressed && stroke) { stroke = null; }
    if (stroke && pressed) {
      if (v > 0.05 && t - lastSound > 0.09) { lastSound = t; audio.burst({ dur: 0.12, freq: 5200, type: 'highpass', gain: Math.min(0.08, 0.02 + v * 0.06), attack: 0.03 }); }
      if (stroke.knot != null && !stroke.passed && rel < stroke.knot + 0.02) {
        if (rel < stroke.knot - 0.02) stroke.passed = true;
        lag = 0.25; // the brush catches
        if (v > 0.4) {
          ows++; stroke = null;
          sc.stopAnim(ch, 'leanBack'); sc.anim(ch, 'flinchHead'); sc.flash(ch, 'angry', 0.5, 1.5); ch.face.eyesClosed = 0;
          sc.say(ch, pickL(['Ow! A knot!', 'Ah! Gently, there\'s a tangle!', 'Ouch! Slowly through the knots!']));
          setTimeout(() => sc.anim(ch, 'leanBack', 1, 999), 1200);
          return ows >= 4 ? 'sore' : undefined;
        }
        if (stroke.passed) audio.burst({ dur: 0.2, freq: 2400, type: 'highpass', gain: 0.05 });
      }
      if (v > 1.0) {
        ows++; stroke = null;
        sc.stopAnim(ch, 'leanBack'); sc.anim(ch, 'flinchHead'); sc.flash(ch, 'angry', 0.5, 1.5); ch.face.eyesClosed = 0;
        sc.say(ch, pickL(['Ow!', 'Ouch, ouch!', 'Not so hard!', "It's attached, you know!"]));
        setTimeout(() => sc.anim(ch, 'leanBack', 1, 999), 1200);
        return ows >= 4 ? 'sore' : undefined;
      }
      if (rel < -0.24) {
        // a whole stroke, crown to the ends
        good++; stroke = null;
        ch.face.eyesClosed = Math.min(0.85, 0.15 + good * 0.11);
        ch.setBlush?.(Math.min(0.9, 0.15 + good * 0.1));
        sc.flash(ch, 'relaxed', 0.9, 3);
        if ((good === 2 || good === 5) && t - said > 4) { said = t; sc.say(ch, pickL(ACT_LINES.hair[sc.tone(ch)]), { emotion: 'whisper' }); }
        else if (Math.random() < 0.4) audio.tone({ freq: 220, dur: 0.3, gain: 0.02 });
        if (good >= GOAL) return 'done';
      }
    }
    if (t > 75) return 'time';
  });
  sc.remove(br);
  sc.hint('');
  sc.stopAnim(ch, 'leanBack');
  ch.face.eyesClosed = 0;
  await sc.cam(null, () => sc.head(ch), { secs: 0.6 });
  if (res === 'sore') { await sc.talk(ch, { shy: "I think... that's enough brushing for today. Ehehe.", bold: 'Okay, my scalp has had enough. Thank you. I think.', gruff: '...Enough.' }); return -1; }
  sc.flash(ch, 'happy', 1, 4);
  const lovely = good >= GOAL && ows <= 1;
  await sc.talk(ch, lovely ? { shy: "That was... so nice. I nearly fell asleep.", bold: "You're hired. Every day. I'm serious.", gruff: '...Do that again sometime.' } : ACT_LINES.generic);
  setTimeout(() => ch.setBlush?.(ch.baseBlush || 0), 5000);
  return lovely ? 1 : 0;
}

// ---- dancing to the radio: follow their steps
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
// they lead: a step to one side, toward you or back, a beat ahead; you follow with the arrow keys
// (or WASD) on the next beat, and the view steps with you. No lane, no panel: just their feet.
const ARROWS = [{ k: ['ArrowLeft', 'KeyA'], v: [-1, 0] }, { k: ['ArrowUp', 'KeyW'], v: [0, 1] }, { k: ['ArrowDown', 'KeyS'], v: [0, -1] }, { k: ['ArrowRight', 'KeyD'], v: [1, 0] }];
function rhythm(sc) {
  const ch = sc.ch, pl = sc.H.player, cam = sc.H.engine.camera;
  const BEAT = 0.5, N = 16, LEAD = 4;
  const cues = Array.from({ length: N }, (_, i) => ({ t: (LEAD + i * 2) * BEAT, d: Math.floor(Math.random() * 4), judged: false, shown: false }));
  const home = ch.root.position.clone(), myHome = pl.pos.clone();
  const right = V(1, 0, 0).applyQuaternion(cam.quaternion).setY(0).normalize(), toMe = myHome.clone().sub(home).setY(0).normalize();
  const dirV = (d) => right.clone().multiplyScalar(ARROWS[d].v[0]).addScaledVector(toMe, ARROWS[d].v[1]);
  const off = V(), myOff = V();
  let offGoal = V(), myGoal = V();
  let t = 0, hits = 0, beatN = -1, streak = 0;
  const hit = (d) => {
    const c = cues.filter((x) => !x.judged).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    myGoal = dirV(d).multiplyScalar(0.1); setTimeout(() => { myGoal = V(); }, 260);
    if (!c || Math.abs(c.t - t) > 0.4) return;
    c.judged = true;
    const ok = c.d === d && Math.abs(c.t - t) < 0.26;
    if (ok) { hits++; streak++; if (streak % 4 === 0) { sc.anim(ch, pickL(['cheer', 'giggle', 'bounce'])); sc.flash(ch, 'happy', 0.9, 2); } else if (Math.random() < 0.3) sc.flash(ch, 'happy', 0.6, 1); }
    else { streak = 0; if (c.d !== d && Math.random() < 0.4) { sc.anim(ch, 'flinch'); sc.say(ch, pickL(['Ow! My foot!', 'Other way! Ehehe!', 'Whoops!'])); audio.burst({ dur: 0.08, freq: 300, gain: 0.2 }); } else if (Math.random() < 0.4) sc.anim(ch, 'giggle'); }
  };
  sc.onKey = (e) => { const i = ARROWS.findIndex((a) => a.k.includes(e.code)); if (i >= 0 && !e.repeat) { e.preventDefault(); hit(i); } };
  sc.hint('Follow their steps with the arrow keys (or WASD), on the beat after they move.');
  const BASS = [110, 110, 146.8, 130.8], CH = [[220, 277, 330], [220, 277, 330], [293.7, 370, 440], [261.6, 330, 392]];
  sc.anim(ch, 'sway', 1, 999);
  return sc.until((dt) => {
    t += dt;
    if (t > LEAD * BEAT * 2 + 2) sc.hint('');
    const b = Math.floor(t / BEAT);
    if (b !== beatN) {
      beatN = b;
      const bar = Math.floor(b / 4) % 4;
      audio.tone({ freq: BASS[bar], dur: 0.22, type: 'triangle', gain: 0.09 });
      if (b % 4 === 0) for (const f of CH[bar]) audio.tone({ freq: f, dur: 1.6, type: 'sine', gain: 0.025 });
      setTimeout(() => audio.burst({ dur: 0.03, freq: 7000, type: 'highpass', gain: 0.05 }), BEAT * 500);
      pl.nudgeTo.y = 0.012; setTimeout(() => { pl.nudgeTo.y = 0; }, 120);
      if (b === 15 || b === 31) { // a twirl
        const y0 = ch.root.rotation.y; let k = 0;
        sc.on((dt2) => { k = Math.min(1, k + dt2 / 0.8); ch.root.rotation.y = y0 + smooth(k) * Math.PI * 2; if (k >= 1) return false; });
      }
    }
    // their lead step, a beat before yours, and back after
    for (const c of cues) {
      if (!c.shown && t >= c.t - BEAT) { c.shown = true; offGoal = dirV(c.d).multiplyScalar(0.16); audio.step?.(); }
      if (c.shown && !c.back && t >= c.t + BEAT * 0.6) { c.back = true; offGoal = V(); }
      if (!c.judged && t > c.t + 0.4) { c.judged = true; streak = 0; }
    }
    off.lerp(offGoal, Math.min(1, dt * 14)); myOff.lerp(myGoal, Math.min(1, dt * 14));
    ch.root.position.set(home.x + off.x, home.y + Math.abs(Math.sin(t * Math.PI / BEAT)) * 0.015, home.z + off.z);
    pl.pos.set(myHome.x + myOff.x, myHome.y, myHome.z + myOff.z);
    if (t > cues[N - 1].t + 1.2) {
      sc.stopAnim(ch, 'sway'); sc.onKey = null; sc.hint('');
      ch.root.position.copy(home); pl.pos.copy(myHome);
      return { hits, n: N };
    }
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
