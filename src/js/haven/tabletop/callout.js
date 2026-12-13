// Callout: everyone has a card of numbers under the letters H-A-V-E-N. One player draws wooden
// tokens from a bag and calls them; mark them on your card. Five in a line (across, down or
// corner to corner, the middle is free) and you ring the bell and shout "Haven!".
// Click a called number on your card to put a counter on it; click the bell to call it.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { V, Movers, Sheet, counter, hitBox, line, chat, chance, residentsOf, you, rint } from './kit.js';
import { styleOf } from '../banter.js';
import { shuffle } from '../cards3d.js';

export const LET = ['H', 'A', 'V', 'E', 'N'];
export function makeCard() {
  // card[col][row]; the middle is free (0)
  return LET.map((_, c) => shuffle(Array.from({ length: 15 }, (_, k) => c * 15 + k + 1)).slice(0, 5)).map((col, c) => (c === 2 ? col.map((v, r) => (r === 2 ? 0 : v)) : col));
}
export const letterOf = (n) => LET[Math.floor((n - 1) / 15)];
// is there a full line among the marked cells (marked[col][row])
export function hasLine(marked) {
  const m = (c, r) => (c === 2 && r === 2) || marked[c][r];
  for (let k = 0; k < 5; k++) {
    if ([0, 1, 2, 3, 4].every((r) => m(k, r))) return true;
    if ([0, 1, 2, 3, 4].every((c) => m(c, k))) return true;
  }
  return [0, 1, 2, 3, 4].every((k) => m(k, k)) || [0, 1, 2, 3, 4].every((k) => m(k, 4 - k));
}
const SAY_N = (n) => `${letterOf(n)}... ${n}!`;
// how quickly (and how reliably) people keep up with the calls
const PACE = { shy: [1.6, 0.06], warm: [1.0, 0.04], proud: [0.8, 0.03], cool: [1.2, 0.08], sour: [1.1, 0.05] };
const L = {
  call: { warm: ['Next one... {c}', 'Ooh! {c}', '{c}'], shy: ['Um... {c}', '{c}... I think.', '{c}'], proud: ['{c}', 'Pay attention: {c}', '{c}. Keep up.'], cool: ['{c}', '{c}'], sour: ['{c}', '{c} Next.', '{c}'] },
  haven: { warm: ['HAVEN! Haven haven haven!', 'Haven! I got it!'], shy: ['H-Haven! I think... yes! Haven!', 'Haven...!'], proud: ['Haven. Check it, if you must.', 'Haven!'], cool: ['Haven.', '...Haven.'], sour: ['HAVEN! Ha!', 'Haven! Finally!'] },
  close: { warm: ['One more! I need one more!', 'Ooh, so close!'], shy: ['I only need one...', 'Oh... I need one more...'], proud: ['One away. Tremble.', 'Waiting on one.'], cool: ['One to go.'], sour: ['Come ON. One more.', 'Call my number already.'] },
  falseCall: { warm: ["Officer! That's not a line!", 'Hehe, not yet, officer!'], shy: ["Um... that's not... a line...", 'I think you missed one...'], proud: ['Do you need glasses, officer?', 'A false alarm. How embarrassing.'], cool: ['Not a line.', 'Check again.'], sour: ['Nice try. No.', "That's not a line, officer."] },
  missed: { warm: ['Wait, you had that! You had it!', 'Officer! You had a line!'], shy: ['Oh... you had a line too... you didn\'t ring...'], proud: ['You had it and didn\'t call. Tragic.'], cool: ['You had a line, you know.'], sour: ['Ha! You had it and sat on it!'] },
};

export async function playCallout(sc, T, players, B) {
  const M = new Movers(sc), me = players[0];
  const caller = players[1] || null; // the caller plays too
  const over = { done: false, winner: null };
  const called = [], calledSet = new Set();
  // ---- the call board in the middle: every number, a counter on each one called
  const BW = Math.min(0.5, T.hw * 0.75), BD = BW * 0.36;
  const board = new Sheet(sc, BW, BD, 900, (x, W, H) => {
    x.fillStyle = '#efe4c8'; x.fillRect(0, 0, W, H);
    const lw = 70, cw = (W - lw - 12) / 15, rh = (H - 12) / 5;
    for (let r = 0; r < 5; r++) {
      x.fillStyle = ['#a33', '#2a6ab0', '#3a8a3a', '#c08a1a', '#7a3aa0'][r]; x.fillRect(6, 6 + r * rh, lw - 10, rh - 4);
      x.fillStyle = '#fff'; x.font = 'bold 46px Arial'; x.textAlign = 'center'; x.fillText(LET[r], 6 + (lw - 10) / 2, 6 + r * rh + rh * 0.72);
      for (let k = 0; k < 15; k++) { x.fillStyle = '#4a3a28'; x.font = '30px Arial'; x.fillText(String(r * 15 + k + 1), lw + cw * (k + 0.5), 6 + r * rh + rh * 0.68); }
    }
  });
  board.lay(T.mid.clone().add(V(0, 0, 0)), me.seat.spin);
  const boardSpot = (n) => {
    const r = Math.floor((n - 1) / 15), k = (n - 1) % 15, W = board.cv.width, H = board.cv.height, lw = 70, cw = (W - lw - 12) / 15, rh = (H - 12) / 5;
    return board.mesh.localToWorld(V(BW * ((lw + cw * (k + 0.5)) / W - 0.5), 0.004, BD * ((6 + r * rh + rh / 2) / H - 0.5)));
  };
  // the bag the tokens come from, by the caller
  const bag = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshStandardMaterial({ color: 0x6a5a8a, roughness: 1 }));
  bag.scale.set(1, 0.8, 1);
  sc.add(bag);
  const callerSeat = (caller || me).seat;
  bag.position.copy(callerSeat.at(-0.22, 0.12, 0.045));
  // the bell, in reach of everyone
  const bell = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.85, roughness: 0.3 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.035, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), bm); dome.position.y = 0.012; bell.add(dome);
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.012, 18), new THREE.MeshStandardMaterial({ color: 0x2a1a10 })); plinth.position.y = 0.006; bell.add(plinth);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), bm); knob.position.y = 0.05; bell.add(knob);
  bell.position.copy(T.mid.clone().add(V(0, 0, BD / 2 + 0.07)));
  sc.add(bell);
  const bellHit = hitBox(sc, bell.position.clone().add(V(0, 0.03, 0)), 0.1, 0.07, 0.1);
  const ding = () => { audio.tone({ freq: 2100, dur: 0.9, gain: 0.08 }); audio.tone({ freq: 3150, dur: 0.6, gain: 0.04 }); };
  // ---- everyone's card, in front of them
  const P = players.map((p) => {
    const card = makeCard(), marked = card.map(() => [false, false, false, false, false]);
    let hot = null;
    const sh = new Sheet(sc, 0.17, 0.2, 480, (x, W, H) => {
      x.fillStyle = '#fffdf6'; x.fillRect(0, 0, W, H);
      const top = 80, cw = (W - 20) / 5, rh = (H - top - 10) / 5;
      LET.forEach((l, c) => { x.fillStyle = ['#a33', '#2a6ab0', '#3a8a3a', '#c08a1a', '#7a3aa0'][c]; x.fillRect(10 + c * cw + 2, 10, cw - 4, top - 16); x.fillStyle = '#fff'; x.font = 'bold 50px Arial'; x.textAlign = 'center'; x.fillText(l, 10 + c * cw + cw / 2, 62); });
      for (let c = 0; c < 5; c++) for (let r = 0; r < 5; r++) {
        const X = 10 + c * cw, Y = top + r * rh;
        x.fillStyle = hot && hot[0] === c && hot[1] === r ? '#f6e3a0' : '#fffdf6'; x.fillRect(X, Y, cw, rh);
        x.strokeStyle = '#555'; x.lineWidth = 2; x.strokeRect(X, Y, cw, rh);
        x.fillStyle = '#222'; x.textAlign = 'center';
        if (card[c][r] === 0) { x.font = 'bold 22px Arial'; x.fillText('FREE', X + cw / 2, Y + rh * 0.6); }
        else { x.font = 'bold 44px Arial'; x.fillText(String(card[c][r]), X + cw / 2, Y + rh * 0.66); }
      }
    });
    sh.lay(p.seat.at(p.me ? -0.05 : 0, 0.15), p.seat.spin);
    const cellRect = (c, r) => { const W = sh.cv.width, H = sh.cv.height, top = 80, cw = (W - 20) / 5, rh = (H - top - 10) / 5; return [10 + c * cw, top + r * rh, cw, rh]; };
    const spots = p.me ? sh.spots(Array.from({ length: 25 }, (_, k) => cellRect(Math.floor(k / 5), k % 5))) : null;
    const cellPos = (c, r) => { const [X, Y, w, h] = cellRect(c, r); return sh.mesh.localToWorld(V(sh.w * ((X + w / 2) / sh.cv.width - 0.5), 0.004, sh.d * ((Y + h / 2) / sh.cv.height - 0.5))); };
    const chipColor = p.me ? 0xc0392b : [0x2a6ab0, 0x3a8a3a, 0xc08a1a, 0x7a3aa0, 0x1a9a9a][(players.indexOf(p) - 1) % 5];
    const mark = (c, r) => {
      if (marked[c][r]) return;
      marked[c][r] = true;
      const k = counter(chipColor, 0.012, 0.005); sc.add(k);
      k.position.copy(p.me ? me.seat.at(0.18, 0.08, 0.01) : p.seat.at(0.15, 0.05, 0.01));
      M.go(k, cellPos(c, r), null, { speed: 7, hop: 0.03 });
      audio.burst({ dur: 0.04, freq: 1300, gain: 0.12 });
    };
    // a free counter on the middle
    marked[2][2] = true;
    return { p, card, marked, sh, spots, mark, setHot: (h) => { hot = h; sh.redraw(); }, cellPos };
  });
  for (const q of P) { const k = counter(q.p.me ? 0xc0392b : 0x888888, 0.012, 0.005); sc.add(k); k.position.copy(q.cellPos(2, 2)); }
  const where = (q, n) => { for (let c = 0; c < 5; c++) { const r = q.card[c].indexOf(n); if (r >= 0) return [c, r]; } return null; };
  const oneAway = (q) => { for (let c = 0; c < 5; c++) for (let r = 0; r < 5; r++) if (!q.marked[c][r]) { q.marked[c][r] = true; const w = hasLine(q.marked); q.marked[c][r] = false; if (w) return true; } return false; };
  const look = me.seat.at(0, 0.2).lerp(T.mid, 0.4);
  await sc.cam(null, look, { secs: 0.8 });
  if (caller) line(sc, caller.ch, { warm: "I'll call! Everyone ready? Eyes on your cards!", shy: "I'll... call the numbers. Okay. Ready?", proud: 'I shall call. Listen carefully; I will not repeat myself.', cool: "I'll call. Ready.", sour: "I'm calling. Keep up." });
  await sleep(2400);
  // ---- the officer: mark, and ring
  const officer = (async () => {
    const q = P[0];
    let hints = 0;
    while (!over.done) {
      const items = [
        ...q.spots.map((m, k) => ({ obj: m, value: [Math.floor(k / 5), k % 5], hover: (on) => q.setHot(on ? [Math.floor(k / 5), k % 5] : null) })).filter((it) => !q.marked[it.value[0]][it.value[1]]),
        { obj: bellHit, value: 'bell' },
      ];
      const v = await sc.pick(items, { hint: hints++ < 2 ? 'Click a number on your card when it\'s called. A full line? Ring the bell!' : '' });
      if (over.done || v === '__end') break;
      q.setHot(null);
      if (v === 'bell') {
        ding(); you(sc, 'Haven!');
        if (hasLine(q.marked)) { over.done = true; over.winner = me; break; }
        await sleep(700);
        const r = residentsOf(players)[rint(residentsOf(players).length)];
        if (r) chat(sc, r.ch, L.falseCall);
        continue;
      }
      const n = q.card[v[0]][v[1]];
      if (calledSet.has(n)) q.mark(v[0], v[1]);
      else { audio.error?.(); sc.hint(`${letterOf(n)} ${n} hasn't been called.`); await sleep(900); sc.hint(''); }
    }
  })();
  // ---- the others mark as they hear, and call when they can
  const residentMark = async (q, n) => {
    const at = where(q, n);
    if (!at) return;
    const [pace, miss] = PACE[styleOf(q.p.ch)] || [1, 0.05];
    await sleep((500 + Math.random() * 1500) * pace);
    if (over.done) return;
    if (Math.random() < miss) return; // missed it; may notice later
    q.mark(...at);
    if (hasLine(q.marked)) {
      await sleep((300 + Math.random() * 1400) * pace);
      if (over.done) return;
      over.done = true; over.winner = q.p;
      ding(); line(sc, q.p.ch, L.haven); sc.anim(q.p.ch, 'throwHandsUp');
      sc.picking?.done('__end');
    } else if (!q.closeSaid && oneAway(q) && chance(0.5)) { q.closeSaid = true; chat(sc, q.p.ch, L.close); }
  };
  // and now and then someone notices a number they missed
  const recheck = (q) => { for (const n of called) { const at = where(q, n); if (at && !q.marked[at[0]][at[1]] && chance(0.3)) { q.mark(...at); } } };
  const bagOrder = shuffle(Array.from({ length: 75 }, (_, k) => k + 1));
  let i = 0;
  while (!over.done && i < 75) {
    const n = bagOrder[i++];
    // a token out of the bag, up for all to see, then onto the board
    const tok = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 14), new THREE.MeshStandardMaterial({ color: ['#a33', '#2a6ab0', '#3a8a3a', '#c08a1a', '#7a3aa0'][Math.floor((n - 1) / 15)], roughness: 0.4 }));
    sc.add(tok);
    tok.position.copy(bag.position).add(V(0, 0.05, 0));
    if (caller) { sc.anim(caller.ch, 'reachOut', 1); }
    audio.burst({ dur: 0.18, freq: 600, type: 'lowpass', gain: 0.2 });
    await M.go(tok, bag.position.clone().add(V(0, 0.16, 0)), null, { speed: 6, hop: 0 });
    called.push(n); calledSet.add(n);
    if (caller) line(sc, caller.ch, L.call, { c: SAY_N(n) });
    else you(sc, SAY_N(n));
    await M.go(tok, boardSpot(n), null, { speed: 4, hop: 0.05 });
    for (const q of P.slice(1)) { residentMark(q, n); if (chance(0.15)) recheck(q); }
    // a little chatter between calls
    if (chance(0.08)) { const r = residentsOf(players)[rint(residentsOf(players).length)]; if (r) B.ev(r.ch, 'idle', { chance: 0.8 }); }
    const gap = caller ? ({ shy: 5200, warm: 4300, proud: 3700, cool: 4600, sour: 3900 }[styleOf(caller.ch)] || 4300) : 4300;
    for (let t = 0; t < gap && !over.done; t += 100) await sleep(100);
  }
  over.done = true;
  sc.picking?.done('__end');
  await officer;
  sc.hint('');
  const winner = over.winner;
  if (winner && !winner.me && hasLine(P[0].marked.map((col, c) => col.map((m, r) => m || calledSet.has(P[0].card[c][r]))))) {
    await sleep(1400);
    line(sc, residentsOf(players).find((q) => q !== winner)?.ch || winner.ch, L.missed);
  }
  if (winner?.me) audio.good();
  await sleep(1600);
  await B.finale(winner);
  await sleep(1800);
  M.dispose();
  return { winner, won: winner ? winner.me : null };
}
