// Real cards for the apartment card games: printed faces (canvas textures), card meshes, and a
// CardTable that moves them between piles on the table, the fans people hold in front of them, and
// the officer's own hand held up in front of the view. Every card has a target (a fixed spot, or a
// function of where a hand or the camera is) and glides toward it, so dealing, playing, drawing
// and handing cards over all animate by just changing where a card belongs.
import * as THREE from 'three';
import { audio } from '../audio.js';

export const CW = 0.072, CH = 0.1; // a touch larger than life, to read across the table

// ---- the decks
export const SUITS = [
  { id: 'gear', name: 'Gears', color: '#56626e' },
  { id: 'leaf', name: 'Leaves', color: '#3c7a38' },
  { id: 'drop', name: 'Drops', color: '#2e6caa' },
  { id: 'flame', name: 'Flames', color: '#c0432a' },
];
const FACE = { 11: ['S', 'Scout'], 12: ['W', 'Warden'], 13: ['E', 'Elder'], 14: ['B', 'Beacon'] };
const WORD = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };
export const rankLabel = (n) => FACE[n]?.[0] || String(n);
export const rankName = (n, plural = false) => { const w = FACE[n]?.[1] || WORD[n]; return plural ? (n === 6 ? 'sixes' : w + 's') : w; };
export const suitName = (id) => SUITS.find((s) => s.id === id)?.name || id;
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export const havenDeck = () => SUITS.flatMap((s) => Array.from({ length: 13 }, (_, i) => ({ suit: s.id, rank: i + 2 })));

export const FLARE = [
  { id: 'rust', name: 'Rust', c: '#b4532a' },
  { id: 'moss', name: 'Moss', c: '#5d8a38' },
  { id: 'sky', name: 'Sky', c: '#3d84c2' },
  { id: 'ember', name: 'Ember', c: '#d69a1c' },
];
const KIND_NAME = { hold: 'Hold', turn: 'Turn back', drop2: 'Supply drop', flare: 'Flare', big: 'Big flare' };
export const colourName = (id) => FLARE.find((f) => f.id === id)?.name || '';
export const flareName = (c) => c.kind === 'num' ? `${colourName(c.color)} ${c.n}` : c.wild ? KIND_NAME[c.kind] : `${colourName(c.color)} ${KIND_NAME[c.kind]}`;
export function flareDeck() {
  const d = [];
  for (const f of FLARE) {
    d.push({ color: f.id, kind: 'num', n: 0 });
    for (let n = 1; n <= 9; n++) d.push({ color: f.id, kind: 'num', n }, { color: f.id, kind: 'num', n });
    for (const k of ['hold', 'turn', 'drop2']) d.push({ color: f.id, kind: k }, { color: f.id, kind: k });
  }
  for (let i = 0; i < 4; i++) d.push({ color: null, kind: 'flare', wild: true }, { color: null, kind: 'big', wild: true });
  return shuffle(d);
}
export const fits = (c, top, cur) => c.wild || c.color === cur || (c.kind === 'num' ? top.kind === 'num' && c.n === top.n : c.kind === top.kind);

// ---- printing the faces
let gearD = '';
for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, r = Math.floor((i + 1) / 2) % 2 ? 9.3 : 6.9; gearD += `${i ? 'L' : 'M'}${(10 + Math.cos(a) * r).toFixed(2)} ${(10 + Math.sin(a) * r).toFixed(2)}`; }
const PATH = {
  gear: gearD + 'Z M12.8 10A2.8 2.8 0 1 0 7.2 10A2.8 2.8 0 1 0 12.8 10Z',
  leaf: 'M10 1.5C16.5 5.5 16.5 14 10 18.5C3.5 14 3.5 5.5 10 1.5Z',
  drop: 'M10 1.5C10 1.5 3.8 9.5 3.8 13.2A6.2 6.2 0 0 0 16.2 13.2C16.2 9.5 10 1.5 10 1.5Z',
  flame: 'M10 1C12 6 17 8 15.3 14C14.4 17.2 12.3 19 10 19C7 19 4.2 17 4.2 13.2C4.2 10 7 8.4 7 5C9 7 9.4 9 10 10.5C11.3 7.6 10.6 4.2 10 1Z',
};
const P2D = {};
function icon(x, suit, cx, cy, size, color, flipY = false) {
  P2D[suit] ||= new Path2D(PATH[suit]);
  x.save(); x.translate(cx, cy); if (flipY) x.rotate(Math.PI); x.translate(-size / 2, -size / 2); x.scale(size / 20, size / 20);
  x.fillStyle = color; x.fill(P2D[suit], 'evenodd');
  if (suit === 'leaf') { x.strokeStyle = 'rgba(255,255,255,.6)'; x.lineWidth = 1; x.beginPath(); x.moveTo(10, 4.5); x.lineTo(10, 18); x.stroke(); }
  x.restore();
}
export function rr(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }
export const TW = 256, TH = 358;
const PIPS = {
  2: [[.5, .12], [.5, .88]], 3: [[.5, .12], [.5, .5], [.5, .88]], 4: [[.25, .12], [.75, .12], [.25, .88], [.75, .88]],
  5: [[.25, .12], [.75, .12], [.5, .5], [.25, .88], [.75, .88]], 6: [[.25, .12], [.75, .12], [.25, .5], [.75, .5], [.25, .88], [.75, .88]],
  7: [[.25, .12], [.75, .12], [.5, .31], [.25, .5], [.75, .5], [.25, .88], [.75, .88]],
  8: [[.25, .12], [.75, .12], [.5, .31], [.25, .5], [.75, .5], [.5, .69], [.25, .88], [.75, .88]],
  9: [[.25, .1], [.75, .1], [.25, .37], [.75, .37], [.5, .5], [.25, .63], [.75, .63], [.25, .9], [.75, .9]],
  10: [[.25, .1], [.75, .1], [.5, .24], [.25, .37], [.75, .37], [.25, .63], [.75, .63], [.5, .76], [.25, .9], [.75, .9]],
};
function havenFace(c) {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const x = cv.getContext('2d'), S = SUITS.find((s) => s.id === c.suit), col = S.color;
  x.fillStyle = c.rank > 10 ? '#f3ead2' : '#fbf8ef'; rr(x, 2, 2, TW - 4, TH - 4, 18); x.fill();
  x.strokeStyle = '#c9c2ae'; x.lineWidth = 3; x.stroke();
  const lab = rankLabel(c.rank);
  x.fillStyle = col; x.font = 'bold 46px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  x.fillText(lab, 34, 54); icon(x, c.suit, 34, 80, 30, col);
  x.save(); x.translate(TW - 34, TH - 54); x.rotate(Math.PI); x.fillText(lab, 0, 0); x.restore(); icon(x, c.suit, TW - 34, TH - 80, 30, col, true);
  if (c.rank <= 10) {
    for (const [px, py] of PIPS[c.rank]) icon(x, c.suit, 70 + px * 116, 70 + py * 218, 46, col, py > 0.55);
  } else {
    x.strokeStyle = col; x.lineWidth = 4; rr(x, 64, 66, TW - 128, TH - 132, 10); x.stroke();
    x.globalAlpha = 0.12; x.fillStyle = col; x.fill(); x.globalAlpha = 1;
    x.fillStyle = col; x.font = 'bold 110px Georgia, serif'; x.fillText(lab, TW / 2, 190);
    icon(x, c.suit, TW / 2, 238, 64, col);
    x.font = 'italic 22px Georgia, serif'; x.fillText(FACE[c.rank][1], TW / 2, 288);
  }
  return cv;
}
function star(x, cx, cy, r1, r2, n) { x.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? r2 : r1; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); }
function flareSymbol(x, c, cx, cy, s, color) {
  x.save(); x.translate(cx, cy); x.fillStyle = color; x.strokeStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  if (c.kind === 'num') { x.font = `bold ${s}px Arial, sans-serif`; x.fillText(String(c.n), 0, s * 0.04); if (c.n === 6 || c.n === 9) { x.fillRect(-s * 0.2, s * 0.42, s * 0.4, s * 0.06); } }
  else if (c.kind === 'drop2' || c.kind === 'big') { x.font = `bold ${s * 0.8}px Arial, sans-serif`; x.fillText(c.kind === 'big' ? '+4' : '+2', 0, s * 0.04); }
  else if (c.kind === 'hold') { x.lineWidth = s * 0.12; x.beginPath(); x.arc(0, 0, s * 0.34, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.moveTo(-s * 0.24, s * 0.24); x.lineTo(s * 0.24, -s * 0.24); x.stroke(); }
  else if (c.kind === 'turn') {
    x.lineWidth = s * 0.1;
    for (const d of [1, -1]) { x.beginPath(); x.arc(0, 0, s * 0.3, d > 0 ? Math.PI * 1.1 : Math.PI * 0.1, d > 0 ? Math.PI * 1.85 : Math.PI * 0.85); x.stroke(); const a = d > 0 ? Math.PI * 1.85 : Math.PI * 0.85; const px = Math.cos(a) * s * 0.3, py = Math.sin(a) * s * 0.3; x.beginPath(); x.moveTo(px + Math.cos(a + 1.2) * s * 0.18, py + Math.sin(a + 1.2) * s * 0.18); x.lineTo(px + Math.cos(a + 2.6) * s * 0.02, py + Math.sin(a + 2.6) * s * 0.02); x.lineTo(px + Math.cos(a - 0.6) * s * 0.16, py + Math.sin(a - 0.6) * s * 0.16); x.fill(); }
  } else { star(x, 0, 0, s * 0.42, s * 0.18, 8); x.fill(); }
  x.restore();
}
function flareFace(c) {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const x = cv.getContext('2d');
  x.fillStyle = '#f4f1ea'; rr(x, 2, 2, TW - 4, TH - 4, 20); x.fill();
  const col = c.wild ? '#222' : FLARE.find((f) => f.id === c.color).c;
  x.fillStyle = col; rr(x, 14, 14, TW - 28, TH - 28, 14); x.fill();
  x.save(); x.translate(TW / 2, TH / 2); x.rotate(-0.4); x.scale(1, 1.45);
  if (c.wild) { const q = FLARE.map((f) => f.c); for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 78, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2); x.closePath(); x.fillStyle = q[i]; x.fill(); } }
  else { x.beginPath(); x.arc(0, 0, 78, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); }
  x.restore();
  flareSymbol(x, c, TW / 2, TH / 2, 120, c.wild ? '#fff' : col);
  if (c.wild) { x.save(); x.shadowColor = '#000'; x.shadowBlur = 6; flareSymbol(x, c, TW / 2, TH / 2, 120, '#fff'); x.restore(); }
  flareSymbol(x, c, 44, 48, 46, '#fff');
  x.save(); x.translate(TW - 44, TH - 48); x.rotate(Math.PI); flareSymbol(x, c, 0, 0, 46, '#fff'); x.restore();
  return cv;
}
function backFace(deck) {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const x = cv.getContext('2d');
  if (deck === 'flare') {
    x.fillStyle = '#f4f1ea'; rr(x, 2, 2, TW - 4, TH - 4, 20); x.fill();
    x.fillStyle = '#1e1e22'; rr(x, 14, 14, TW - 28, TH - 28, 14); x.fill();
    x.fillStyle = '#e8a628'; star(x, TW / 2, TH / 2 - 10, 70, 26, 8); x.fill();
    x.fillStyle = '#c23a22'; star(x, TW / 2, TH / 2 - 10, 34, 14, 8); x.fill();
    x.fillStyle = '#e8a628'; x.font = 'bold 34px Arial, sans-serif'; x.textAlign = 'center'; x.fillText('FLARE', TW / 2, TH - 58);
  } else {
    x.fillStyle = '#f2efe6'; rr(x, 2, 2, TW - 4, TH - 4, 18); x.fill();
    x.save(); rr(x, 16, 16, TW - 32, TH - 32, 10); x.clip();
    x.fillStyle = '#26324f'; x.fillRect(0, 0, TW, TH);
    x.strokeStyle = '#33426e'; x.lineWidth = 9; for (let i = -TH; i < TW + TH; i += 22) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i - TH, TH); x.stroke(); }
    x.restore();
    x.fillStyle = '#f2efe6'; x.beginPath(); x.arc(TW / 2, TH / 2, 40, 0, Math.PI * 2); x.fill();
    icon(x, 'gear', TW / 2, TH / 2, 56, '#26324f');
  }
  return cv;
}
const matCache = new Map();
function texMat(key, make) {
  if (matCache.has(key)) return matCache.get(key);
  const tex = new THREE.CanvasTexture(make());
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
  matCache.set(key, m);
  return m;
}
// a card can print its own face (c.face() -> canvas, cached by c.key): the tabletop games' decks
const faceMat = (c) => c.face ? texMat('x' + c.key, c.face) : c.suit ? texMat(`h${c.suit}${c.rank}`, () => havenFace(c)) : texMat(`f${c.wild ? 'w' : c.color}${c.kind}${c.n ?? ''}`, () => flareFace(c));
const GEO = new THREE.PlaneGeometry(CW, CH);

// ---- orientations
const _e = new THREE.Euler(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);
// lying flat: face up or down, its top pointing along `spin` (0 = away from the officer, toward −z)
export function flatQ(faceUp, spin = 0) { return new THREE.Quaternion().setFromAxisAngle(Y, spin).multiply(_qa.setFromEuler(_e.set(faceUp ? -Math.PI / 2 : Math.PI / 2, 0, faceUp ? 0 : Math.PI))); }

// ================================================================================================
export class CardTable {
  // L: the apartment layout (table centre tX, tZ, top); deck: 'haven' | 'flare'
  constructor(sc, L, deck) {
    this.sc = sc; this.L = L; this.deck = deck;
    this.cards = [];
    // deck: 'haven' | 'flare', or { key, back() -> canvas } for a deck of its own
    this.backMat = typeof deck === 'object' ? texMat('back' + deck.key, deck.back) : texMat('back' + deck, () => backFace(deck));
    this.scale = (typeof deck === 'object' && deck.scale) || 1;
    this.top = L.top + 0.009; // just above a tablecloth
    this.hand = []; this.raised = new Set(); this.glow = new Set(); this.hover = null;
    this.fans = new Map(); // character -> cards
    this.off = sc.on((dt) => this.update(dt));
    this.extras = [];
  }
  at(dx, dz, h = 0) { return new THREE.Vector3(this.L.tX + dx, this.top + h, this.L.tZ + dz); }
  make(c, pos, q) {
    const g = new THREE.Group();
    const f = new THREE.Mesh(GEO, faceMat(c)); f.position.z = 0.0003;
    const b = new THREE.Mesh(GEO, this.backMat); b.rotation.y = Math.PI; b.position.z = -0.0003;
    g.add(f, b);
    g.userData.card = c; f.userData.card = c; b.userData.card = c;
    if (this.scale !== 1) g.scale.setScalar(this.scale);
    c.mesh = g; c.front = f;
    g.position.copy(pos); g.quaternion.copy(q || flatQ(false));
    c.goal = { p: g.position.clone(), q: g.quaternion.clone() };
    this.sc.add(g);
    this.cards.push(c);
    return c;
  }
  // where a card belongs: a fixed spot, or a function returning [position, quaternion]
  send(c, p, q, { speed = 9, sound = true } = {}) { c.goalFn = null; c.goal = { p: p.clone(), q: q.clone() }; c.speed = speed; if (sound) this.swish(); }
  sendFn(c, fn, speed = 9) { c.goalFn = fn; c.speed = speed; }
  swish() { const t = performance.now(); if (t - (this._sw || 0) < 60) return; this._sw = t; audio.burst({ dur: 0.06, freq: 2600 + Math.random() * 800, type: 'highpass', gain: 0.1 }); }
  snap() { audio.burst({ dur: 0.07, freq: 900, gain: 0.2 }); }
  // ---- piles: stacked flat on the table, a little messy
  pile(pos, { faceUp = false, spin = 0, mess = 0.05, spread = 0 } = {}) {
    const T = this;
    const P = { pos, faceUp, spin, cards: [], jit: [],
      layout(speed) {
        this.cards.forEach((c, i) => {
          this.jit[i] ??= [(Math.random() - 0.5) * mess, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread];
          const [js, jx, jz] = this.jit[i];
          T.send(c, pos.clone().add(new THREE.Vector3(jx, i * 0.0006, jz)), flatQ(this.faceUp, spin + js), { speed, sound: false });
        });
      },
      push(...cs) { this.cards.push(...cs); this.layout(); T.swish(); },
      bottom(...cs) { this.cards.unshift(...cs); this.jit.unshift(...cs.map(() => null)); this.jit = this.jit.map((j) => j); this.layout(); },
      pop() { const c = this.cards.pop(); this.jit.length = this.cards.length; return c; },
      get topCard() { return this.cards[this.cards.length - 1]; },
    };
    return P;
  }
  // ---- the officer's hand, held up in front of the view
  setHand(cards) { this.hand = cards; }
  handSlot(i, n) {
    const cam = this.sc.H.engine.camera;
    return () => {
      cam.updateMatrixWorld();
      const step = Math.min(0.11, 1.0 / Math.max(1, n)), th = (i - (n - 1) / 2) * step, R = 0.2;
      const c = this.hand[i];
      const hov = this.hover === c;
      const lift = (this.raised.has(c) ? 0.022 : 0) + (hov ? 0.035 : 0) + (this.glow.has(c) ? 0.03 : 0);
      // the card under the pointer comes forward, in front of its neighbours, so all of it can be read
      const local = new THREE.Vector3(Math.sin(th) * (R + lift), -0.36 + Math.cos(th) * (R + lift), -0.33 + i * 0.0009 + (hov ? 0.04 : 0));
      const p = local.applyMatrix4(cam.matrixWorld);
      const q = cam.getWorldQuaternion(new THREE.Quaternion()).multiply(_qb.setFromAxisAngle(new THREE.Vector3(0, 0, 1), -th)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.12));
      return [p, q];
    };
  }
  layoutHand() { const n = this.hand.length; this.hand.forEach((c, i) => this.sendFn(c, this.handSlot(i, n), 12)); }
  // ---- what someone at the table holds: a fan in front of their chest, backs to the officer
  fan(ch) { if (!this.fans.has(ch)) this.fans.set(ch, []); return this.fans.get(ch); }
  layoutFan(ch) {
    const cs = this.fan(ch), n = cs.length, sc = this.sc;
    cs.forEach((c, i) => this.sendFn(c, () => {
      // between the hands, or in the one hand left holding them while the other gestures
      const busy = ch.animator.busyHands?.() || [];
      const l = sc.hand(ch, -1), r = sc.hand(ch, 1);
      const m = busy.includes('left') && !busy.includes('right') ? r : busy.includes('right') && !busy.includes('left') ? l : l.add(r).multiplyScalar(0.5);
      const yaw = ch.root.rotation.y, fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const base = new THREE.Quaternion().setFromAxisAngle(Y, yaw + Math.PI).multiply(_qa.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.35));
      const step = Math.min(0.13, 1.1 / Math.max(1, n)), th = (i - (n - 1) / 2) * step, R = 0.075;
      const local = new THREE.Vector3(-Math.sin(th) * R, Math.cos(th) * R - 0.03, -i * 0.0008);
      const p = m.addScaledVector(fwd, 0.07).add(local.applyQuaternion(base));
      const q = base.clone().multiply(_qb.setFromAxisAngle(new THREE.Vector3(0, 0, 1), th));
      return [p, q];
    }, 10));
  }
  // ---- picking things with the pointer (or the arrow keys and Enter)
  // cards (which lift as the pointer comes over them) and other things: { obj, value }
  pick(cards, extra = [], opts = {}) {
    const items = cards.map((c) => ({ obj: c.mesh, value: c, hover: (on) => { if (on) this.hover = c; else if (this.hover === c) this.hover = null; } }));
    for (const x of extra) items.push({ obj: x.obj, value: x.value, hover: x.hover });
    return this.sc.pick(items, opts).then((v) => { this.hover = null; return v; });
  }
  // an invisible patch over a spot on the table to click (a pile, an empty place)
  spotHit(pos, w = CW * 1.6, d = CH * 1.4) {
    // low and flat: a tall box catches a slanting look meant for whatever lies just beyond it
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    m.position.copy(pos).add(new THREE.Vector3(0, 0.004, 0)); m.renderOrder = -1;
    this.sc.add(m); this.extras.push(m);
    return m;
  }
  // a little round marker on the table (Flare's colour, a chip to pick a colour with)
  chip(pos, color, r = 0.022) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.008, 20), new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.25 }));
    m.position.copy(pos).add(new THREE.Vector3(0, 0.004, 0));
    this.sc.add(m); this.extras.push(m);
    return m;
  }
  // a thump on the table: everything on it jumps a little
  jolt(amp = 1) {
    for (const c of this.cards) {
      if (c.goalFn || !c.mesh.parent) continue;
      c.mesh.position.y += (0.008 + Math.random() * 0.014) * amp;
      c.mesh.position.x += (Math.random() - 0.5) * 0.006 * amp;
      c.mesh.rotateZ((Math.random() - 0.5) * 0.15 * amp);
    }
    this.snap();
  }
  update(dt) {
    for (const c of this.cards) {
      if (!c.mesh.parent) continue;
      let p, q;
      if (c.goalFn) [p, q] = c.goalFn(); else ({ p, q } = c.goal);
      if (this.hover === c && !c.goalFn) p = p.clone().add(new THREE.Vector3(0, 0.012, 0));
      const k = 1 - Math.exp(-dt * (c.speed || 9));
      // a little arc for anything travelling across the table
      const far = c.mesh.position.distanceTo(p);
      c.mesh.position.lerp(p, k);
      if (!c.goalFn && far > 0.05) c.mesh.position.y += Math.min(0.03, far * 0.25) * k;
      c.mesh.quaternion.slerp(q, k);
    }
  }
  dispose() { this.off(); for (const c of this.cards) this.sc.remove(c.mesh); for (const m of this.extras) this.sc.remove(m); this.cards = []; this.extras = []; }
}
