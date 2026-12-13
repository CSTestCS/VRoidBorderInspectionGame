// Siege: chess, on a board laid between two players, with turned wooden pieces. Click one of
// your pieces and the squares it can reach light up; click one to move there. (A recruit that
// reaches the far side becomes a queen.) Everyone else at the table watches.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { V, Movers, hitBox, marker, thinkTime, line, chat, chance, canvasOf } from './kit.js';
import { styleOf } from '../banter.js';

// ================================================================================================
// rules: a 64-square array, index = rank * 8 + file; white pieces upper case
const KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const KG = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const white = (p) => p && p === p.toUpperCase();
const sideOf = (p) => (p ? (white(p) ? 'w' : 'b') : null);
export function startPos() {
  const b = Array(64).fill(null);
  const back = 'RNBQKBNR';
  for (let f = 0; f < 8; f++) { b[f] = back[f]; b[8 + f] = 'P'; b[48 + f] = 'p'; b[56 + f] = back[f].toLowerCase(); }
  return { b, turn: 'w', castle: { K: true, Q: true, k: true, q: true }, ep: -1, half: 0, plies: 0, seen: new Map() };
}
const fr = (i) => [i & 7, i >> 3];
const on = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
export function attacked(b, sq, by) {
  const [f, r] = fr(sq);
  const isBy = (p, t) => p && sideOf(p) === by && p.toLowerCase() === t;
  const pr = by === 'w' ? r - 1 : r + 1;
  for (const df of [-1, 1]) if (on(f + df, pr) && isBy(b[pr * 8 + f + df], 'p')) return true;
  for (const [a, c] of KN) if (on(f + a, r + c) && isBy(b[(r + c) * 8 + f + a], 'n')) return true;
  for (const [a, c] of KG) if (on(f + a, r + c) && isBy(b[(r + c) * 8 + f + a], 'k')) return true;
  for (const [dirs, kinds] of [[DIAG, 'bq'], [ORTH, 'rq']]) for (const [a, c] of dirs) {
    for (let k = 1; k < 8; k++) {
      const x = f + a * k, y = r + c * k; if (!on(x, y)) break;
      const p = b[y * 8 + x]; if (!p) continue;
      if (sideOf(p) === by && kinds.includes(p.toLowerCase())) return true;
      break;
    }
  }
  return false;
}
const kingSq = (b, side) => b.indexOf(side === 'w' ? 'K' : 'k');
export const inCheck = (s, side = s.turn) => attacked(s.b, kingSq(s.b, side), side === 'w' ? 'b' : 'w');
// every move ignoring whether it leaves the king in check
function pseudo(s) {
  const out = [], b = s.b, me = s.turn, them = me === 'w' ? 'b' : 'w';
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (!p || sideOf(p) !== me) continue;
    const [f, r] = fr(i), t = p.toLowerCase();
    const add = (to, extra = {}) => out.push({ from: i, to, p, cap: b[to], ...extra });
    if (t === 'p') {
      const dir = me === 'w' ? 1 : -1, start = me === 'w' ? 1 : 6, last = me === 'w' ? 7 : 0;
      const one = (r + dir) * 8 + f;
      if (on(f, r + dir) && !b[one]) {
        add(one, r + dir === last ? { promo: me === 'w' ? 'Q' : 'q' } : {});
        const two = (r + 2 * dir) * 8 + f;
        if (r === start && !b[two]) add(two, { double: true });
      }
      for (const df of [-1, 1]) {
        if (!on(f + df, r + dir)) continue;
        const to = (r + dir) * 8 + f + df;
        if (b[to] && sideOf(b[to]) === them) add(to, r + dir === last ? { promo: me === 'w' ? 'Q' : 'q' } : {});
        else if (to === s.ep) add(to, { epCap: r * 8 + f + df, cap: b[r * 8 + f + df] });
      }
    } else if (t === 'n' || t === 'k') {
      for (const [a, c] of t === 'n' ? KN : KG) { if (!on(f + a, r + c)) continue; const to = (r + c) * 8 + f + a; if (!b[to] || sideOf(b[to]) === them) add(to); }
      if (t === 'k') {
        const row = me === 'w' ? 0 : 56, ks = me === 'w' ? 'K' : 'k', qs = me === 'w' ? 'Q' : 'q';
        if (i === row + 4 && !attacked(b, i, them)) {
          if (s.castle[ks] && !b[row + 5] && !b[row + 6] && !attacked(b, row + 5, them) && !attacked(b, row + 6, them)) add(row + 6, { castle: [row + 7, row + 5] });
          if (s.castle[qs] && !b[row + 3] && !b[row + 2] && !b[row + 1] && !attacked(b, row + 3, them) && !attacked(b, row + 2, them)) add(row + 2, { castle: [row, row + 3] });
        }
      }
    } else {
      for (const [a, c] of t === 'b' ? DIAG : t === 'r' ? ORTH : [...DIAG, ...ORTH]) {
        for (let k = 1; k < 8; k++) {
          const x = f + a * k, y = r + c * k; if (!on(x, y)) break;
          const to = y * 8 + x;
          if (!b[to]) { add(to); continue; }
          if (sideOf(b[to]) === them) add(to);
          break;
        }
      }
    }
  }
  return out;
}
export function make(s, m) {
  const b = s.b.slice();
  b[m.to] = m.promo || m.p; b[m.from] = null;
  if (m.epCap != null) b[m.epCap] = null;
  if (m.castle) { b[m.castle[1]] = b[m.castle[0]]; b[m.castle[0]] = null; }
  const castle = { ...s.castle };
  if (m.p === 'K') castle.K = castle.Q = false;
  if (m.p === 'k') castle.k = castle.q = false;
  for (const [sq, k] of [[0, 'Q'], [7, 'K'], [56, 'q'], [63, 'k']]) if (m.from === sq || m.to === sq) castle[k] = false;
  return { b, turn: s.turn === 'w' ? 'b' : 'w', castle, ep: m.double ? (m.from + m.to) / 2 : -1, half: m.cap || m.p.toLowerCase() === 'p' ? 0 : s.half + 1, plies: s.plies + 1, seen: s.seen };
}
export function legal(s) { return pseudo(s).filter((m) => !inCheck(make(s, m), s.turn)); }
const key = (s) => s.b.map((p) => p || '.').join('') + s.turn;
// 'mate' | 'stalemate' | 'draw' | null
export function outcome(s) {
  if (!legal(s).length) return inCheck(s) ? 'mate' : 'stalemate';
  if (s.half >= 100 || s.plies >= 240) return 'draw';
  const left = s.b.filter((p) => p && !'Kk'.includes(p));
  if (!left.length || (left.length === 1 && 'NnBb'.includes(left[0]))) return 'draw';
  if ((s.seen.get(key(s)) || 0) >= 3) return 'draw';
  return null;
}
export const remember = (s) => s.seen.set(key(s), (s.seen.get(key(s)) || 0) + 1);

// ---- a simple searcher: material, a little positional sense, a few plies deep
const VAL = { p: 100, n: 310, b: 325, r: 500, q: 900, k: 20000 };
const CENTER = (i) => { const [f, r] = fr(i); return 3.5 - Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5)); };
function score(s) {
  let v = 0;
  for (let i = 0; i < 64; i++) {
    const p = s.b[i]; if (!p) continue;
    const t = p.toLowerCase(), w = white(p) ? 1 : -1, [, r] = fr(i);
    let x = VAL[t];
    if (t === 'n' || t === 'b') x += CENTER(i) * 8;
    if (t === 'p') x += (white(p) ? r - 1 : 6 - r) * 7 + (CENTER(i) > 2 ? 10 : 0);
    if (t === 'k' && s.plies < 60) x += (white(p) ? (r === 0 ? 15 : -15) : (r === 7 ? 15 : -15));
    v += w * x;
  }
  return s.turn === 'w' ? v : -v;
}
function search(s, depth, a, beta, qd = 2) {
  if (depth <= 0) {
    // look a little further at captures, so a piece isn't left hanging
    const stand = score(s);
    if (qd <= 0 || stand >= beta) return stand;
    if (stand > a) a = stand;
    const caps = pseudo(s).filter((m) => m.cap).sort((x, y) => VAL[y.cap.toLowerCase()] - VAL[x.cap.toLowerCase()]);
    for (const m of caps) {
      if (m.cap.toLowerCase() === 'k') return 50000;
      const v = -search(make(s, m), 0, -beta, -a, qd - 1);
      if (v >= beta) return v;
      if (v > a) a = v;
    }
    return a;
  }
  const ms = pseudo(s).sort((x, y) => (y.cap ? VAL[y.cap.toLowerCase()] : 0) - (x.cap ? VAL[x.cap.toLowerCase()] : 0));
  let best = -1e9, any = false;
  for (const m of ms) {
    if (m.cap?.toLowerCase() === 'k') return 50000 + depth;
    const n = make(s, m);
    if (inCheck(n, s.turn)) continue;
    any = true;
    const v = -search(n, depth - 1, -beta, -a, qd);
    if (v > best) best = v;
    if (v > a) a = v;
    if (a >= beta) break;
  }
  if (!any) return inCheck(s) ? -40000 - depth : 0;
  return best;
}
// pick a move: `depth` plies, `noise` centipawns of whim, `slip` chance of a careless move
// bias(move, after): a player's taste in moves, in centipawns (see BIAS)
export function chooseMove(s, depth = 2, noise = 20, slip = 0, bias = null) {
  const ms = legal(s);
  if (Math.random() < slip) { const quiet = ms.filter((m) => !m.cap); return (quiet.length ? quiet : ms)[Math.floor(Math.random() * (quiet.length || ms.length))]; }
  let best = -1e9, out = ms[0];
  for (const m of ms) {
    const after = make(s, m);
    const v = -search(after, depth - 1, -1e9, 1e9) + Math.random() * noise + (bias ? bias(m, after) : 0);
    if (v > best) { best = v; out = m; }
  }
  return out;
}
const DEPTH = { shy: 2, warm: 2, cool: 3, proud: 3, sour: 2 };
const NOISE = { shy: 40, warm: 30, cool: 12, proud: 18, sour: 25 };
const SLIP = { shy: 0.08, warm: 0.06, cool: 0.02, proud: 0.03, sour: 0.05 };
// how each kind likes to play: the proud attack (checks, the queen out early), the sour trade
// pieces off whenever they can, the shy avoid trades and tuck the king away, the warm love a
// flashy rider jump and a check; the cool just calculate
const castles = (m) => m.p.toLowerCase() === 'k' && Math.abs((m.to % 8) - (m.from % 8)) === 2;
const BIAS = {
  proud: (m, a) => (inCheck(a) ? 35 : 0) + (m.cap ? 15 : 0) + (m.p.toLowerCase() === 'q' ? 12 : 0),
  sour: (m, a) => (m.cap ? 40 : 0) + (inCheck(a) ? 20 : 0),
  shy: (m) => (m.cap ? -30 : 0) + (castles(m) ? 45 : 0) + (m.p.toLowerCase() === 'q' ? -15 : 0),
  warm: (m, a) => (m.p.toLowerCase() === 'n' ? 22 : 0) + (inCheck(a) ? 15 : 0),
};

// ================================================================================================
// the pieces: turned on a lathe
const PROFILE = {
  p: [[0.42, 0], [0.42, 0.08], [0.3, 0.12], [0.18, 0.3], [0.14, 0.5], [0.24, 0.56], [0.14, 0.62], [0.2, 0.72], [0.22, 0.82], [0.17, 0.92], [0, 0.96]],
  r: [[0.45, 0], [0.45, 0.08], [0.33, 0.14], [0.27, 0.3], [0.25, 0.72], [0.34, 0.78], [0.34, 1.0], [0, 1.0]],
  b: [[0.44, 0], [0.44, 0.08], [0.3, 0.14], [0.2, 0.35], [0.16, 0.62], [0.27, 0.68], [0.15, 0.74], [0.24, 0.92], [0.18, 1.08], [0.08, 1.16], [0.06, 1.22], [0, 1.24]],
  q: [[0.46, 0], [0.46, 0.08], [0.32, 0.14], [0.22, 0.4], [0.17, 0.76], [0.3, 0.82], [0.18, 0.88], [0.3, 1.18], [0.2, 1.22], [0.1, 1.3], [0, 1.34]],
  k: [[0.47, 0], [0.47, 0.08], [0.33, 0.14], [0.23, 0.42], [0.18, 0.82], [0.31, 0.88], [0.19, 0.94], [0.3, 1.22], [0, 1.26]],
  n: [[0.45, 0], [0.45, 0.08], [0.32, 0.14], [0.26, 0.36], [0.3, 0.42], [0, 0.44]],
};
const pieceGeo = new Map();
function pieceMesh(p, S, mat) {
  const t = p.toLowerCase();
  const g = new THREE.Group();
  if (!pieceGeo.has(t)) pieceGeo.set(t, new THREE.LatheGeometry(PROFILE[t].map(([x, y]) => new THREE.Vector2(x, y)), 20));
  const body = new THREE.Mesh(pieceGeo.get(t), mat); g.add(body);
  if (t === 'n') {
    // a horse's head and neck, leaning forward
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.62, 0.26), mat); neck.position.set(0, 0.72, 0.02); neck.rotation.x = -0.25; g.add(neck);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.52), mat); head.position.set(0, 0.98, 0.2); head.rotation.x = 0.35; g.add(head);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 6), mat); ear.position.set(0, 1.14, -0.02); g.add(ear);
  }
  if (t === 'k') { const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.08), mat); c1.position.y = 1.4; const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.08), mat); c2.position.y = 1.44; g.add(c1, c2); }
  if (t === 'q') { const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), mat); ball.position.y = 1.38; g.add(ball); }
  if (t === 'r') for (let k = 0; k < 4; k++) { const n = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), mat); n.position.set(Math.cos(k * Math.PI / 2) * 0.26, 1.06, Math.sin(k * Math.PI / 2) * 0.26); g.add(n); }
  g.scale.setScalar(S * 0.82);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const NAME = { p: 'recruit', n: 'rider', b: 'seer', r: 'tower', q: 'queen', k: 'king' };
const L = {
  check: { warm: ['Check! Hehe.', 'Check, officer!'], shy: ['Um... check?', 'Check... sorry.'], proud: ['Check.', 'Check. Do try to keep up.'], cool: ['Check.'], sour: ['Check. Squirm.'] },
  inCheck: { warm: ['Eek! Okay, okay...', 'Whoa, wait—'], shy: ['Oh no...', 'Ah... um...'], proud: ['A minor inconvenience.', 'Hm. Bold.'], cool: ['Hm.', 'I see it.'], sour: ['Tch.', 'Cute.'] },
  takeBig: { warm: ['Got your {piece}!', 'Mine! Your {piece} is mine!'], shy: ['Oh! I took your {piece}...', "Sorry... I'm taking the {piece}."], proud: ['Your {piece}, officer. Thank you.', 'I will be keeping this {piece}.'], cool: ['Your {piece}.', 'Taking the {piece}.'], sour: ['Ha. Bye, {piece}.', 'Shouldn\'t have left the {piece} there.'] },
  lostBig: { warm: ['Nooo, my {piece}!', 'Hey! I liked that {piece}!'], shy: ['My {piece}...', 'Oh... not the {piece}...'], proud: ['A sacrifice. Obviously.', 'I meant to do that.'], cool: ['...Didn\'t see that.', 'Hm. The {piece}.'], sour: ['Oh, come ON.', 'You sneak.'] },
  mated: { warm: ['Checkmate?! Aw, well played!'], shy: ["That's... checkmate? You're really good..."], proud: ['...Checkmate. Fine. Rematch. Now.'], cool: ['Mate. Well played.'], sour: ['...Checkmate. Fine.'] },
  mates: { warm: ['Checkmate! I did it!'], shy: ['Is that... checkmate? I won?'], proud: ['Checkmate. As foretold.'], cool: ['Checkmate.'], sour: ['Checkmate. Ha!'] },
  draw: { warm: ['A draw! We both win!'], shy: ['A draw... that\'s nice, isn\'t it?'], proud: ['A draw. Hmph.'], cool: ['Draw.'], sour: ['A draw. Fine.'] },
};

export async function playSiege(sc, T, players, B) {
  const me = players[0], op = players[1], opp = op.ch;
  const mine = chance(0.5) ? 'w' : 'b', theirs = mine === 'w' ? 'b' : 'w';
  const mid = me.seat.edge.clone().lerp(op.seat.edge, 0.5);
  const S = 0.045, M = new Movers(sc);
  const g = new THREE.Group(); g.position.copy(mid); g.rotation.y = me.seat.spin; sc.add(g);
  // the board: wood, with squares printed on it
  const tex = new THREE.CanvasTexture(canvasOf(512, 512, (x, w) => {
    x.fillStyle = '#3a2618'; x.fillRect(0, 0, w, w);
    const m = 24, q = (w - 2 * m) / 8;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) { x.fillStyle = (r + f) % 2 ? '#e8d6b0' : '#8a5a34'; x.fillRect(m + f * q, m + r * q, q, q); }
    x.strokeStyle = '#c9a060'; x.lineWidth = 2; x.strokeRect(m - 3, m - 3, w - 2 * m + 6, w - 2 * m + 6);
  }));
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const bw = S * 8 + 0.045;
  const board = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.016, bw), [0, 0, 1, 0, 0, 0].map((k) => k ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }) : new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.6 })));
  board.position.y = 0.008; board.receiveShadow = true; g.add(board);
  const TOP = 0.016;
  // (dark squares are at even file+rank from white's side; the officer's own pieces sit nearest)
  const local = (i) => { const [f, r] = fr(i); return mine === 'w' ? V((f - 3.5) * S, TOP, (3.5 - r) * S) : V((3.5 - f) * S, TOP, (r - 3.5) * S); };
  const mats = { w: new THREE.MeshStandardMaterial({ color: 0xeadfc4, roughness: 0.45 }), b: new THREE.MeshStandardMaterial({ color: 0x2e211b, roughness: 0.4 }) };
  const hot = new THREE.MeshStandardMaterial({ color: 0xeadfc4, roughness: 0.45, emissive: 0x4a7a3a, emissiveIntensity: 0.6 });
  let s = startPos();
  remember(s);
  const meshes = new Map(); // square -> mesh
  const place = (i, p) => {
    const m = pieceMesh(p, S, mats[sideOf(p)]);
    m.position.copy(local(i));
    // knights look at the other side of the board
    if (p.toLowerCase() === 'n') m.rotation.y = (sideOf(p) === mine ? Math.PI : 0);
    m.userData.p = p; g.add(m); meshes.set(i, m);
    return m;
  };
  for (let i = 0; i < 64; i++) if (s.b[i]) place(i, s.b[i]);
  // flat on the board: a tall box would catch a slanting look on the square in front of the one meant
  const squares = Array.from({ length: 64 }, (_, i) => { const h = hitBox(sc, V(), S, 0.002, S); g.add(h); h.position.copy(local(i)).add(V(0, 0.001, 0)); return h; });
  const taken = { w: [], b: [] }; // pieces each side has taken, lined up beside the board on their right
  const capture = (i, bySide) => {
    const m = meshes.get(i); if (!m) return;
    meshes.delete(i);
    const k = taken[bySide].length++;
    const side = bySide === mine ? 1 : -1;
    const spot = V(side * (bw / 2 + 0.03 + (k >= 8 ? 0.035 : 0)), TOP - 0.016, side * ((k % 8) - 3.5) * S * -0.85);
    M.go(m, spot, null, { speed: 5, hop: 0.08 });
  };
  const doMove = async (m, who) => {
    const piece = meshes.get(m.from);
    if (m.cap) capture(m.epCap ?? m.to, s.turn);
    meshes.delete(m.from);
    if (who) { sc.anim(who, 'reachOut', 1); await sleep(380); }
    await M.go(piece, local(m.to), null, { speed: 5, hop: m.p.toLowerCase() === 'n' ? 0.07 : 0.035 });
    meshes.set(m.to, piece);
    if (m.castle) { const rook = meshes.get(m.castle[0]); meshes.delete(m.castle[0]); await M.go(rook, local(m.castle[1]), null, { speed: 6, hop: 0.05 }); meshes.set(m.castle[1], rook); }
    if (m.promo) { g.remove(piece); meshes.delete(m.to); place(m.to, m.promo); audio.good(); }
    audio.burst({ dur: 0.06, freq: 520, gain: 0.35 });
    s = make(s, m); remember(s);
  };
  await sc.cam(null, g.localToWorld(V(0, 0, 0.02)), { secs: 0.8 });
  line(sc, opp, mine === 'w' ? { warm: 'You have the light pieces, so you start!', shy: 'You go first... light moves first.', proud: 'Light moves first. Go on.', cool: 'You\'re light. Your move.', sour: 'Light starts. Go.' } : { warm: 'I have light, so I start!', shy: 'I... start, I think? Light goes first.', proud: 'Light moves first. Watch and learn.', cool: 'I\'m light. I\'ll start.', sour: 'I start. Pay attention.' });
  B.ev(opp, 'start', { chance: 0.5 });
  await sleep(1400);
  let end = null, hints = 0;
  const markers = [];
  const clearMarks = () => { for (const m of markers.splice(0)) g.remove(m); };
  for (let guard = 0; guard < 400 && !(end = outcome(s)); guard++) {
    if (s.turn === mine) {
      const ms = legal(s);
      const from = new Set(ms.map((m) => m.from));
      if (inCheck(s)) sc.hint('Check! Get your king out of it.');
      let chosen = null, sel = null;
      while (!chosen) {
        const pieces = [...from].map((i) => ({ obj: meshes.get(i), value: { sel: i }, hover: (o) => meshes.get(i)?.traverse((x) => { if (x.isMesh) x.material = o ? hot : mats[mine]; }) }));
        const targets = sel != null ? ms.filter((m) => m.from === sel).map((m) => ({ obj: squares[m.to], value: { move: m } })) : [];
        const v = await sc.pick([...targets, ...pieces], { hint: sel == null ? (hints++ < 2 ? 'Your move: click one of your pieces to see where it can go.' : '') : 'Click a lit square to move there, or another piece.' });
        for (const i of from) meshes.get(i)?.traverse((x) => { if (x.isMesh) x.material = mats[mine]; });
        clearMarks();
        if (v.move) chosen = v.move;
        else {
          sel = v.sel;
          meshes.get(sel)?.traverse((x) => { if (x.isMesh) x.material = hot; });
          for (const m of ms.filter((x) => x.from === sel)) { const mk = marker(sc, V(), m.cap ? 0xff7a5a : 0x7cff9a, S * 0.3); g.add(mk); mk.position.copy(local(m.to)).add(V(0, 0.002, 0)); markers.push(mk); }
        }
      }
      for (const i of from) meshes.get(i)?.traverse((x) => { if (x.isMesh) x.material = mats[mine]; });
      sc.hint('');
      const big = chosen.cap && 'nbrq'.includes(chosen.cap.toLowerCase());
      await doMove(chosen, null);
      if (big) { chat(sc, opp, L.lostBig, { piece: NAME[chosen.cap.toLowerCase()] }); B.result(opp, false, chosen.cap.toLowerCase() === 'q'); B.watch(me, true, { chance: 0.4 }); }
      if (inCheck(s) && legal(s).length) { await sleep(300); line(sc, opp, L.inCheck); }
    } else {
      const st = styleOf(opp);
      await sleep(thinkTime(opp, 1200));
      if (chance(0.2)) B.ev(opp, 'think', { chance: 0.8 });
      await sleep(80);
      const m = chooseMove(s, DEPTH[st] || 2, NOISE[st] || 25, s.plies < 6 ? 0 : SLIP[st] || 0.04, BIAS[st]);
      await sleep(thinkTime(opp, 500));
      const big = m.cap && 'nbrq'.includes(m.cap.toLowerCase());
      await doMove(m, opp);
      if (big) { chat(sc, opp, L.takeBig, { piece: NAME[m.cap.toLowerCase()] }); B.result(opp, true, m.cap.toLowerCase() === 'q'); B.watch(op, true, { chance: 0.35 }); }
      else if (inCheck(s) && legal(s).length) line(sc, opp, L.check);
    }
    await sleep(250);
  }
  sc.hint('');
  clearMarks();
  let winner = null;
  if (end === 'mate') {
    winner = s.turn === mine ? op : me;
    await sleep(500);
    line(sc, opp, winner === me ? L.mated : L.mates);
    B.result(opp, winner === op, true);
    audio.good();
  } else line(sc, opp, L.draw);
  await sleep(2200);
  await B.finale(winner);
  await sleep(1800);
  M.dispose(); sc.remove(g); for (const h of squares) sc.remove(h);
  void theirs;
  return { winner, won: winner ? winner.me : null };
}
