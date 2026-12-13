// Four Down: a frame of seven slots stood up on the table between two players. Drop a disc in a
// slot; it falls as far as it can. Four of yours in a row (across, up or slanting) wins.
// Click a slot to drop your disc. Everyone else at the table watches and has opinions.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { V, Movers, hitBox, thinkTime, line, chat, chance, canvasOf } from './kit.js';
import { styleOf } from '../banter.js';

export const COLS = 7, ROWS = 6;
// ---- rules (pure, for the AI and tests)
export const emptyBoard = () => Array.from({ length: COLS }, () => []);
export const canDrop = (b, c) => b[c].length < ROWS;
export function winLine(b, c, r) {
  const who = b[c][r];
  if (who == null) return null;
  for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const cells = [[c, r]];
    for (const s of [1, -1]) for (let k = 1; k < 4; k++) { const x = c + dc * k * s, y = r + dr * k * s; if (b[x]?.[y] === who) cells.push([x, y]); else break; }
    if (cells.length >= 4) return cells;
  }
  return null;
}
const full = (b) => b.every((col) => col.length >= ROWS);
// how good a position is for `who` (windows of four with only their discs in them)
function evaluate(b, who) {
  let s = 0;
  const at = (c, r) => (r < b[c].length ? b[c][r] : null);
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    for (const [dc, dr] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const ec = c + dc * 3, er = r + dr * 3;
      if (ec >= COLS || er < 0 || er >= ROWS) continue;
      let mine = 0, theirs = 0;
      for (let k = 0; k < 4; k++) { const v = at(c + dc * k, r + dr * k); if (v === who) mine++; else if (v != null) theirs++; }
      if (mine && !theirs) s += mine === 3 ? 12 : mine === 2 ? 3 : 1;
      else if (theirs && !mine) s -= theirs === 3 ? 14 : theirs === 2 ? 3 : 1;
    }
  }
  for (let r = 0; r < b[3].length; r++) s += b[3][r] === who ? 2 : -2;
  return s;
}
const ORDER = [3, 2, 4, 1, 5, 0, 6];
function negamax(b, who, depth, a, beta) {
  if (depth === 0 || full(b)) return evaluate(b, who);
  let best = -1e9;
  for (const c of ORDER) {
    if (!canDrop(b, c)) continue;
    b[c].push(who);
    const v = winLine(b, c, b[c].length - 1) ? 1000 + depth : -negamax(b, 1 - who, depth - 1, -beta, -a);
    b[c].pop();
    if (v > best) best = v;
    if (best > a) a = best;
    if (a >= beta) break;
  }
  return best;
}
// the column `who` plays: deeper thinkers see further; now and then anyone slips
export function bestColumn(b, who, depth = 4, slip = 0) {
  const moves = ORDER.filter((c) => canDrop(b, c));
  if (Math.random() < slip) return moves[Math.floor(Math.random() * moves.length)];
  let best = -1e9, out = moves[0];
  for (const c of moves) {
    b[c].push(who);
    const v = winLine(b, c, b[c].length - 1) ? 1e6 : -negamax(b, 1 - who, depth - 1, -1e9, 1e9) + Math.random() * 0.5;
    b[c].pop();
    if (v > best) { best = v; out = c; }
  }
  return out;
}
// would dropping here hand `who` a win, or block one?
const winsAt = (b, c, who) => { if (!canDrop(b, c)) return false; b[c].push(who); const w = !!winLine(b, c, b[c].length - 1); b[c].pop(); return w; };
const DEPTH = { shy: 3, warm: 4, cool: 5, proud: 5, sour: 4 };
const SLIP = { shy: 0.12, warm: 0.08, cool: 0.03, proud: 0.05, sour: 0.07 };

const L = {
  block: { warm: ['Nope! Not on my watch.', 'Blocked you!'], shy: ['Um... I saw that one.', 'Sorry... blocked.'], proud: ['Did you think I would miss that?', 'Predictable.'], cool: ['Blocked.', 'Not there.'], sour: ['Nice try.', 'Ha. No.'] },
  threat: { warm: ["Ooh, look what I'm building...", 'Hehe. Watch this.'], shy: ['Oh... is that three?', 'Um... careful...'], proud: ['You see it too, I hope.', 'Three. Your move.'], cool: ['Hm.', 'Your move.'], sour: ["Don't blink.", 'Go on then.'] },
  missed: { warm: ['Oh no, I missed that!', 'Wait, how did I not see that?'], shy: ['Oh... oh no...', "I didn't see it..."], proud: ['...I allowed that.', 'A calculated loss.'], cool: ['...Missed it.', 'Hm. Well played.'], sour: ['Tch. Sneaky.', 'Where did that come from?!'] },
};

export async function playFourDown(sc, T, players, B) {
  const me = players[0], op = players[1], opp = op.ch;
  const mid = me.seat.edge.clone().lerp(op.seat.edge, 0.5);
  const M = new Movers(sc);
  const CELL = 0.05, W = CELL * COLS, H = CELL * ROWS, BASE = 0.035;
  const g = new THREE.Group(); g.position.copy(mid); g.quaternion.copy(me.seat.faceQ()); sc.add(g);
  const blue = new THREE.MeshStandardMaterial({ color: 0x2f5fa8, roughness: 0.45 });
  // the panels: blue, with round holes to see the discs through
  const holes = canvasOf(512, Math.round(512 * H / W), (x, w, h) => {
    x.fillStyle = '#3566b4'; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out';
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) { x.beginPath(); x.arc((c + 0.5) * w / COLS, (r + 0.5) * h / ROWS, (w / COLS) * 0.4, 0, Math.PI * 2); x.fill(); }
  });
  const ht = new THREE.CanvasTexture(holes); ht.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.MeshStandardMaterial({ map: ht, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.45 });
  for (const z of [-0.009, 0.009]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(W, H), pm); p.position.set(0, BASE + H / 2, z); g.add(p); }
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.014, H + 0.06, 0.03), blue); post.position.set(s * (W / 2 + 0.007), (H + 0.06) / 2, 0); g.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.16), blue); foot.position.set(s * (W / 2 + 0.007), 0.006, 0); g.add(foot);
  }
  const rail = new THREE.Mesh(new THREE.BoxGeometry(W, 0.012, 0.03), blue); rail.position.set(0, BASE - 0.006, 0); g.add(rail);
  const colX = (c) => (c - (COLS - 1) / 2) * CELL, rowY = (r) => BASE + (r + 0.5) * CELL;
  const COLOR = [0xd9a21b, 0xc0392b];
  const discGeo = new THREE.CylinderGeometry(CELL * 0.42, CELL * 0.42, 0.012, 24);
  const disc = (who) => { const m = new THREE.Mesh(discGeo, new THREE.MeshStandardMaterial({ color: COLOR[who], roughness: 0.35 })); m.rotation.x = Math.PI / 2; g.add(m); return m; };
  // a little pile of discs for each player, at their side of the frame
  const b = emptyBoard(), discs = emptyBoard();
  const hits = Array.from({ length: COLS }, (_, c) => { const h = hitBox(sc, V(), CELL, H + 0.08, 0.05); g.add(h); h.position.set(colX(c), BASE + (H + 0.08) / 2, 0); return h; });
  const ghost = disc(0); ghost.material = ghost.material.clone(); ghost.material.transparent = true; ghost.material.opacity = 0.45; ghost.visible = false;
  // who's who: 0 the officer, 1 the opponent; the starter is chosen by a coin
  let turn = chance(0.5) ? 0 : 1;
  sc.hint('');
  await sc.cam(null, g.localToWorld(V(0, BASE + H * 0.45, 0)), { secs: 0.8 });
  line(sc, opp, turn ? { warm: "I'll go first!", shy: 'Can I... go first?', proud: 'I will start.', cool: 'Me first.', sour: 'I go first.' } : { warm: 'You start, officer!', shy: 'You go first...', proud: 'Guests first. Go on.', cool: 'Your move.', sour: 'Go on, then.' });
  B.ev(opp, 'start', { chance: 0.6 });
  await sleep(1200);
  let winner = null, moves = 0, win = null, lastMe = 3, ownMoves = 0;
  const drop = async (who, c, from) => {
    const r = b[c].length;
    b[c].push(who);
    const d = disc(who);
    d.position.copy(from || V(colX(c), BASE + H + 0.05, 0));
    if (from) { await M.go(d, V(colX(c), BASE + H + 0.05, 0), null, { speed: 6, hop: 0.03 }); }
    discs[c].push(d);
    await M.go(d, V(colX(c), rowY(r), 0), null, { speed: 9 - r * 0.6, hop: 0 });
    audio.burst({ dur: 0.08, freq: 700 + r * 60, gain: 0.3 });
    return r;
  };
  for (let guard = 0; guard < 60 && !winner; guard++) {
    if (full(b)) break;
    if (turn === 0) {
      const threat = ORDER.filter((c) => winsAt(b, c, 1));
      const items = hits.map((h, c) => ({ obj: h, value: c, hover: (on) => { if (on && canDrop(b, c)) { ghost.visible = true; ghost.position.set(colX(c), BASE + H + 0.05, 0); } else if (!on) ghost.visible = false; } })).filter((it) => canDrop(b, it.value));
      const c = await sc.pick(items, { hint: moves < 2 ? 'Your turn: click a slot to drop your yellow disc. Four in a row wins.' : '' });
      ghost.visible = false;
      const r = await drop(0, c); lastMe = c;
      win = winLine(b, c, r);
      if (win) winner = me;
      else if (threat.length && threat.includes(c)) { B.watch(me, true, { chance: 0.5 }); B.ev(opp, 'bad', { chance: 0.5 }); }
      else if (threat.length) { /* they had a win waiting: the officer didn't block */ }
    } else {
      const st = styleOf(opp);
      await sleep(thinkTime(opp, 900));
      if (chance(0.25)) B.ev(opp, 'think', { chance: 0.7 });
      await sleep(thinkTime(opp, 500));
      const threat = ORDER.filter((c) => winsAt(b, c, 0));
      let c = bestColumn(b, 1, DEPTH[st] || 4, moves < 4 ? 0 : SLIP[st] || 0.06);
      // the opening shows who they are (unless there's a win to take or one to stop): the proud
      // take the middle, the spiteful sit right on top of you, the shy stay close and careful,
      // the warm play wherever looks fun; the cool just calculate
      const forced = ORDER.some((x) => winsAt(b, x, 1)) || threat.length;
      if (!forced && ownMoves < 3) {
        const pref = { proud: [3], sour: [lastMe], shy: [lastMe - 1, lastMe + 1], warm: [2, 3, 4].sort(() => Math.random() - 0.5) }[st];
        // (never a column that hands the officer a win straight after)
        const gives = (x) => { b[x].push(1); const w = ORDER.some((y) => winsAt(b, y, 0)); b[x].pop(); return w; };
        const alt = pref?.find((x) => x >= 0 && x < COLS && canDrop(b, x) && !gives(x));
        if (alt != null && chance(0.75)) c = alt;
      }
      ownMoves++;
      sc.anim(opp, 'reachOut', 1);
      await sleep(350);
      const from = g.worldToLocal(sc.hand(opp, 1));
      const r = await drop(1, c, from);
      win = winLine(b, c, r);
      if (win) winner = op;
      else if (threat.includes(c)) { chat(sc, opp, L.block); B.watch(op, true, { chance: 0.3 }); }
      else if (threat.length) { /* they missed your threat */ }
      else if (ORDER.some((x) => winsAt(b, x, 1)) && chance(0.5)) chat(sc, opp, L.threat);
    }
    moves++;
    turn = 1 - turn;
    await sleep(350);
  }
  // the winning four glow
  if (win) {
    const glow = win.map(([c, r]) => discs[c][r]);
    for (const d of glow) { d.material.emissive = new THREE.Color(d.material.color); d.material.emissiveIntensity = 0.6; }
    audio.good();
  }
  if (winner === op) { await sleep(400); B.result(opp, true, true); }
  else if (winner === me) { line(sc, opp, L.missed); await sleep(1500); B.result(opp, false, true); }
  await sleep(1200);
  await B.finale(winner);
  await sleep(1800);
  M.dispose(); sc.remove(g); for (const h of hits) sc.remove(h);
  return { winner, won: winner ? winner.me : null };
}
