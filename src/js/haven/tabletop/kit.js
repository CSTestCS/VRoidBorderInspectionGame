// What every tabletop game shares: the table and the seats around it, the players in seating
// order, things that glide about on the table (dice, discs, pieces, counters), sheets of paper
// printed on the fly (score pads, play cards), and table talk that knows who likes whom.
// Nothing here is a screen overlay: you click the things on the table, and a short hint at the
// bottom says what a click will do.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { Banter, styleOf, temperOf } from '../banter.js';
export { temperOf };
import { profileOf } from '../personal.js';
import { bandOf } from '../talk.js';
import { fresh } from '../../speech/fresh.js';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const pick = fresh;
export const rint = (n) => Math.floor(Math.random() * n);
export const chance = (p) => Math.random() < p;

// ---- the table: its middle, its top, its half sizes, and its seats (going round it in order)
export class Table {
  constructor({ x, z, top, hw, hd, seats }) {
    this.x = x; this.z = z; this.top = top; this.hw = hw; this.hd = hd;
    this.seats = seats.map((s, i) => new Seat(this, s, i));
  }
  at(dx, dz, h = 0) { return V(this.x + dx, this.top + h, this.z + dz); }
  get mid() { return V(this.x, this.top, this.z); }
  // the L the older card games expect (the officer on +z, an opponent across)
  cardLayout(opp = null) {
    const me = this.seats[0];
    return { tX: opp ? (me.pos.x + opp.pos.x) / 2 : this.x, tZ: this.z, top: this.top - 0.009, flip: 1 };
  }
}
export class Seat {
  constructor(T, { pos, yaw, seatH = 0.46, stool = false }, i) {
    this.T = T; this.i = i; this.pos = pos.clone(); this.yaw = yaw; this.seatH = seatH; this.stool = stool;
    this.in = V(Math.sin(yaw), 0, Math.cos(yaw)); // toward the table
    this.right = V(-Math.cos(yaw), 0, Math.sin(yaw));
    this.spin = yaw + Math.PI; // a flat card's top pointing away from whoever sits here
    const along = Math.abs(this.in.x) * T.hw + Math.abs(this.in.z) * T.hd;
    const d = (T.x - pos.x) * this.in.x + (T.z - pos.z) * this.in.z - along;
    this.edge = pos.clone().addScaledVector(this.in, d).setY(T.top);
  }
  // a point on the table in front of this seat: `side` to their right, `depth` in from the edge
  at(side, depth, h = 0) { return this.edge.clone().addScaledVector(this.right, side).addScaledVector(this.in, depth).add(V(0, h, 0)); }
  // a rotation that stands something up facing whoever sits here (or lays it flat, face up, top away)
  faceQ(tilt = 0) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, this.yaw + Math.PI, 0, 'YXZ')); }
  flatQ(faceUp = true, extra = 0) { return new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.spin + extra).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(faceUp ? -Math.PI / 2 : Math.PI / 2, 0, faceUp ? 0 : Math.PI))); }
}

// the library's reading tables: 2.2 by 1.0, four chairs, and room for a stool at each end.
// Seats go round the table; the officer has the chair at +z on the left.
export function libraryTable(tx, tz) {
  const c = (dx, s) => ({ pos: V(tx + dx, 0, tz + s * 0.74), yaw: s > 0 ? Math.PI : 0 });
  return new Table({ x: tx, z: tz, top: 0.79, hw: 1.1, hd: 0.5, seats: [
    c(-0.55, 1), { pos: V(tx - 1.42, 0, tz), yaw: Math.PI / 2, stool: true, seatH: 0.45 }, c(-0.55, -1), c(0.55, -1),
    { pos: V(tx + 1.42, 0, tz), yaw: -Math.PI / 2, stool: true, seatH: 0.45 }, c(0.55, 1),
  ] });
}
// a resident's kitchen table: 1.0 by 0.8, a chair on each side and a stool at the open end
export function aptTable(L) {
  return new Table({ x: L.tX, z: L.tZ, top: L.top + 0.009, hw: 0.5, hd: 0.4, seats: [
    { pos: L.far.pos, yaw: L.far.yaw }, { pos: L.end.pos.clone().add(V(L.flip * 0.05, 0, 0)), yaw: L.end.yaw, stool: true, seatH: 0.45 }, { pos: L.near.pos, yaw: L.near.yaw },
  ] });
}
// which seats n players take: across from the officer first, then the chairs, then the stools;
// returned in the order play goes round
export function chooseSeats(T, n) {
  const pref = T.seats.length === 6 ? [0, 2, 3, 5, 1, 4] : [0, 2, 1];
  const used = new Set(pref.slice(0, n));
  return T.seats.filter((s) => used.has(s.i));
}

// ---- people
// players[0] is always the officer
export function makePlayers(sc, seats, chars) {
  return [{ me: true, name: 'You', seat: seats[0] }, ...chars.map((ch, k) => ({ ch, name: sc.name(ch).split(' ')[0], seat: seats[k + 1] }))];
}
export const others = (players, p) => players.filter((q) => q !== p);
export const residentsOf = (players) => players.filter((p) => p.ch);

// walk everyone to a seat and sit them; the officer takes seat 0 and looks at `look`
export async function seatEveryone(sc, T, seats, chars, look) {
  const go = [];
  chars.forEach((ch, k) => {
    const s = seats[k + 1];
    sc.cast.add(ch);
    if (s.stool) {
      const stool = sc.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, s.seatH - 0.01, 14), new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.7 })));
      stool.position.set(s.pos.x, (s.seatH - 0.01) / 2, s.pos.z);
    }
    const back = s.pos.clone().addScaledVector(s.in, -0.28);
    go.push(sc.walkTo(ch, back.x, back.z, { face: s.yaw }).then(() => sc.sit(ch, s.pos, s.yaw, s.seatH)));
  });
  const me = seats[0];
  const fwd = me.in;
  await sc.cam(me.pos.clone().addScaledVector(fwd, 0.08), look || T.mid.setY(T.top + 0.05), { eye: 1.2, secs: 1.2 });
  await Promise.race([Promise.all(go), sleep(9000)]);
  // anyone still on their way arrives
  chars.forEach((ch, k) => { if (!ch.seated) sc.sit(ch, seats[k + 1].pos, seats[k + 1].yaw, seats[k + 1].seatH); });
}

// ---- things that glide to where they belong (with a little hop when they travel far)
export class Movers {
  constructor(sc) { this.sc = sc; this.list = new Set(); this.off = sc.on((dt) => this.update(dt)); }
  // returns a promise that resolves when it's (nearly) there
  go(obj, p, q = null, { speed = 8, hop = 0.04 } = {}) {
    const m = obj.userData.move || (obj.userData.move = {});
    m.p = p.clone(); m.q = q ? q.clone() : null; m.speed = speed; m.hop = hop;
    m.from = obj.position.clone(); m.t = 0;
    m.len = Math.max(0.001, m.from.distanceTo(m.p));
    this.list.add(obj);
    return new Promise((res) => { m.done = res; });
  }
  update(dt) {
    for (const o of this.list) {
      const m = o.userData.move;
      m.t = Math.min(1, m.t + dt * m.speed / Math.max(0.6, 1 + m.len * 2.5));
      const k = m.t * m.t * (3 - 2 * m.t);
      o.position.lerpVectors(m.from, m.p, k);
      o.position.y += Math.sin(m.t * Math.PI) * Math.min(m.hop, m.len * 0.4);
      if (m.q) o.quaternion.slerp(m.q, Math.min(1, dt * m.speed * 1.4));
      if (m.t >= 1) { if (m.q) o.quaternion.copy(m.q); this.list.delete(o); m.done?.(); }
    }
  }
  dispose() { this.off(); }
}

// ---- printed things: a canvas on a thin flat sheet (score pads, bingo cards, word cards)
export function canvasOf(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  return cv;
}
export class Sheet {
  // w, d: size in metres; px: canvas width in pixels; draw(ctx, W, H)
  constructor(sc, w, d, px, draw, { color = 0xffffff, thick = 0.002 } = {}) {
    this.sc = sc; this.w = w; this.d = d; this.draw = draw;
    this.cv = document.createElement('canvas'); this.cv.width = px; this.cv.height = Math.round(px * d / w);
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: this.tex, color, roughness: 0.9, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.12 });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(w, thick, d), [null, null, mat, null, null, null].map((m) => m || new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.9 })));
    this.mesh.userData.sheet = this;
    sc.add(this.mesh);
    this.redraw();
  }
  redraw() { const x = this.cv.getContext('2d'); x.clearRect(0, 0, this.cv.width, this.cv.height); this.draw(x, this.cv.width, this.cv.height); this.tex.needsUpdate = true; }
  // lay it on the table in front of a seat (its top toward the far side)
  lay(pos, yaw) { this.mesh.position.copy(pos).add(V(0, 0.001, 0)); this.mesh.rotation.set(0, yaw, 0); }
  // invisible patches over parts of the sheet to click: rects in canvas pixels [x, y, w, h]
  spots(rects) {
    const W = this.cv.width, H = this.cv.height;
    return rects.map(([x, y, w, h]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(this.w * w / W, 0.004, this.d * h / H), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
      // box +z is the canvas bottom (the sheet is face up with its top away along −z)
      m.position.set(this.w * ((x + w / 2) / W - 0.5), 0.003, this.d * ((y + h / 2) / H - 0.5));
      this.mesh.add(m);
      return m;
    });
  }
}

// a plain counter / chip
export function counter(color, r = 0.012, h = 0.006) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.05 }));
  m.castShadow = true;
  return m;
}
// an invisible box to click on
export function hitBox(sc, pos, w, h, d) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  m.position.copy(pos); sc.add(m);
  return m;
}
// a soft glow marker (where a piece may go)
export function marker(sc, pos, color = 0x7cff9a, r = 0.012) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.002, 16), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, depthWrite: false }));
  m.position.copy(pos).add(V(0, 0.002, 0)); sc.add(m);
  return m;
}
export const tap = () => audio.burst({ dur: 0.05, freq: 1500, gain: 0.18 });
export const clack = () => audio.burst({ dur: 0.07, freq: 900, gain: 0.25 });

// ---- dice
const PIP = { 1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]], 4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]], 5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]], 6: [[0.27, 0.22], [0.73, 0.22], [0.27, 0.5], [0.73, 0.5], [0.27, 0.78], [0.73, 0.78]] };
const dieMats = new Map();
function dieMat(n, body, pip) {
  const key = n + body + pip;
  if (dieMats.has(key)) return dieMats.get(key);
  const cv = canvasOf(128, 128, (x) => {
    x.fillStyle = body; x.fillRect(0, 0, 128, 128);
    x.fillStyle = pip; for (const [a, b] of PIP[n]) { x.beginPath(); x.arc(a * 128, b * 128, 14, 0, Math.PI * 2); x.fill(); }
  });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  // matte, so an overhead lamp doesn't wash the pips out
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 });
  dieMats.set(key, m);
  return m;
}
// box faces: +x, −x, +y, −y, +z, −z carry 3, 4, 1, 6, 2, 5 (opposites add to seven)
const FACE_N = [3, 4, 1, 6, 2, 5];
const UP_Q = {}; // the turn that puts value n on top
{
  const e = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
  const H = Math.PI / 2;
  Object.assign(UP_Q, { 1: e(0, 0, 0), 6: e(Math.PI, 0, 0), 3: e(0, 0, H), 4: e(0, 0, -H), 2: e(-H, 0, 0), 5: e(H, 0, 0) });
}
export function die(size = 0.026, body = '#f4efe2', pip = '#2a2a2a') {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), FACE_N.map((n) => dieMat(n, body, pip)));
  m.castShadow = true; m.userData.size = size;
  return m;
}
export const dieQ = (n, spin = 0) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), spin).multiply(UP_Q[n]);

// ---- table talk that knows the players: friendships, grudges, and how they feel about the officer
export class TableTalk extends Banter {
  constructor(sc, table, players) {
    super(sc, table);
    this.players = players;
    const R = sc.H.game.residents || [];
    this.ties = new Map();
    for (const p of residentsOf(players)) {
      const r = p.ch.resident;
      if (!r) continue;
      for (const t of profileOf(r, R).ties) this.ties.set(r.id + '>' + t.id, t.kind);
    }
  }
  rel(a, b) {
    const ra = a?.resident, rb = b?.resident;
    if (!ra || !rb) return null;
    const k = this.ties.get(ra.id + '>' + rb.id) || this.ties.get(rb.id + '>' + ra.id);
    return k === 'sameDay' ? 'friend' : k || null;
  }
  // how they feel about the officer
  band(ch) { return ch?.resident ? bandOf(ch.resident) : 'neutral'; }
  // someone watching says something about how a move went for another player (friends cheer,
  // rivals gloat); returns seconds spoken
  watch(p, good, { chance: c = 0.35 } = {}) {
    const watchers = residentsOf(this.players).filter((q) => q !== p).map((q) => q.ch);
    // nobody else speaks: sometimes the mover has something to say about their own move
    const self = () => {
      if (!p.ch || Math.random() > 0.25 + temperOf(p.ch).show * 0.3) return 0;
      return this.ev(p.ch, good ? 'boast' : 'sulk', { chance: 1 });
    };
    if (!watchers.length || Math.random() > c) return self();
    // the one with the strongest feeling about the mover speaks
    watchers.sort((a, b) => (this.rel(b, p.ch) ? 1 : 0) - (this.rel(a, p.ch) ? 1 : 0) || Math.random() - 0.5);
    const w = watchers[0], rel = p.me ? null : this.rel(w, p.ch);
    const other = p.me ? null : p.ch;
    if (p.me) return this.ev(w, good ? 'kibitz' : 'groan', { other: null, chance: 1 });
    if (rel === 'grudge') return this.ev(w, good ? 'needle' : 'groan', { other, chance: 1 });
    if (rel === 'friend') {
      // friends rib each other (the teasing kind more than the gentle kind), and get a reply
      if (Math.random() < temperOf(w).tease) {
        const said = this.ev(w, good ? 'ribFriend' : 'teaseFriend', { other, chance: 1 });
        if (said && Math.random() < 0.65) setTimeout(() => this.ev(p.ch, 'teaseBack', { other: w, chance: 1 }), (said + 0.4) * 1000);
        return said;
      }
      if (!good) return this.ev(w, 'cheerOn', { other, chance: 1 });
    }
    // the spiteful enjoy a stranger's bad luck out loud
    if (!good && Math.random() < temperOf(w).spite * 0.5) return this.ev(w, 'tease', { other, chance: 1 });
    return this.ev(w, good ? 'kibitz' : 'groan', { other, chance: 1 }) || self();
  }
  // the game's over: the winner celebrates, everyone else reacts to who won
  async finale(winner) {
    const res = residentsOf(this.players);
    if (!winner) { for (const p of res) this.react(p.ch, false); return; }
    if (winner.me) {
      let k = 0;
      for (const p of res) { if (k++ > 2) { this.react(p.ch, false); continue; } this.ev(p.ch, this.band(p.ch) === 'cold' ? 'officerWonCold' : 'officerWon', { force: true }); await sleep(1700); }
      return;
    }
    this.ev(winner.ch, 'out', { force: true });
    await sleep(1600);
    let k = 0;
    for (const p of res) {
      if (p === winner) continue;
      const rel = this.rel(p.ch, winner.ch);
      if (k++ > 2 && !rel) { this.react(p.ch, false); continue; }
      this.ev(p.ch, rel === 'friend' ? 'congratsFriend' : rel === 'grudge' ? 'congratsGrudge' : 'congrats', { other: winner.ch, force: true });
      await sleep(1500);
    }
  }
}
// a line from a pool by style ({ warm, shy, proud, cool, sour }), with {other}/{n} filled in
export function line(sc, ch, pool, fill = {}, opts) {
  const st = styleOf(ch);
  let t = pick(pool[st] || pool.warm || Object.values(pool)[0]);
  for (const [k, v] of Object.entries(fill)) t = t.replaceAll('{' + k + '}', v);
  return sc.say(ch, t, opts);
}
// a passing remark: said in the moment or not at all (never queued behind what they're saying)
export const chat = (sc, ch, pool, fill = {}) => line(sc, ch, pool, fill, { chatter: true });
export const you = (sc, text, secs = 2.2) => sc.H.ui.subtitle('You', text, secs);
// how long a resident takes over a move: the nervous dither, the proud are quick
export function thinkTime(ch, base = 900) {
  const st = styleOf(ch);
  return base * ({ shy: 1.4, warm: 1.0, proud: 0.7, cool: 1.1, sour: 0.9 }[st] || 1) * (0.7 + Math.random() * 0.6);
}
