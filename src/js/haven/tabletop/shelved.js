// Shelved: ten cards stand in a rack in front of you, in the order they were dealt. Take the top
// of the discard pile or a card from the deck and swap it for one in your rack (or throw a deck
// card straight away). First to have the whole rack rising, lowest on the left, calls "Shelved!".
// Click the deck or the discard pile, then a card in your rack (or the discard pile again).
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { CardTable, shuffle, rr, TW, TH } from '../cards3d.js';
import { V, thinkTime, line, chat, chance, residentsOf, temperOf } from './kit.js';
import { styleOf } from '../banter.js';

export const deckSize = (n) => (n <= 2 ? 40 : n === 3 ? 50 : 60);
export const sorted = (rack) => rack.every((c, i) => !i || rack[i - 1] < c);
// how many in a row are already rising (the longest run), for a tie-break
export const runOf = (rack) => { let best = 1, cur = 1; for (let i = 1; i < rack.length; i++) { cur = rack[i] > rack[i - 1] ? cur + 1 : 1; best = Math.max(best, cur); } return best; };
const target = (i, N) => ((i + 0.5) * N) / 10;
// where a card would do the most good: [slot, gain]
export function bestSlot(rack, v, N) {
  let best = -1, gain = -1e9;
  for (let i = 0; i < 10; i++) {
    const before = Math.abs(rack[i] - target(i, N)), after = Math.abs(v - target(i, N));
    // keep the order: a card shouldn't be lower than a good card to its left
    let g = before - after;
    if (i > 0 && v < rack[i - 1] && Math.abs(rack[i - 1] - target(i - 1, N)) < N / 20) g -= N / 8;
    if (i < 9 && v > rack[i + 1] && Math.abs(rack[i + 1] - target(i + 1, N)) < N / 20) g -= N / 8;
    if (g > gain) { gain = g; best = i; }
  }
  return [best, gain];
}
// the deciding: take the discard? keep the drawn card?
export const wantsDiscard = (rack, v, N, care = 1) => bestSlot(rack, v, N)[1] > N / (8 * care);
export const keepsDrawn = (rack, v, N, care = 1) => bestSlot(rack, v, N)[1] > N / (25 * care);
const CARE = { shy: 0.8, warm: 0.9, cool: 1.3, proud: 1.1, sour: 1.0 };

function face(n, N) {
  return () => {
    const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const x = cv.getContext('2d');
    const hue = 200 - (n / N) * 180;
    x.fillStyle = '#fbf8ef'; rr(x, 2, 2, TW - 4, TH - 4, 16); x.fill();
    x.fillStyle = `hsl(${hue},55%,42%)`; rr(x, 12, 12, TW - 24, 92, 10); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 76px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), TW / 2, 60);
    x.fillStyle = `hsl(${hue},55%,35%)`; x.font = 'bold 120px Arial'; x.fillText(String(n), TW / 2, TH / 2 + 50);
    // a little bar showing where the number falls between 1 and N
    x.fillStyle = '#ddd'; x.fillRect(30, TH - 40, TW - 60, 12); x.fillStyle = `hsl(${hue},55%,42%)`; x.fillRect(30, TH - 40, (TW - 60) * n / N, 12);
    return cv;
  };
}
const DECK = { key: 'shelf', scale: 0.8, back: () => {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const x = cv.getContext('2d');
  x.fillStyle = '#f2efe6'; rr(x, 2, 2, TW - 4, TH - 4, 16); x.fill();
  x.fillStyle = '#21463c'; rr(x, 14, 14, TW - 28, TH - 28, 10); x.fill();
  x.fillStyle = '#d8c08a'; for (let k = 0; k < 5; k++) x.fillRect(40, 60 + k * 54, TW - 80, 10);
  x.font = 'bold 40px Georgia'; x.textAlign = 'center'; x.fillText('SHELVED', TW / 2, TH - 40);
  return cv;
} };

const L = {
  shelved: { warm: ['SHELVED! All in order!', 'Shelved! Look, look!'], shy: ['Um... shelved? I think I\'m shelved!', 'Shelved...!'], proud: ['Shelved. Neat and tidy, like me.', 'Shelved.'], cool: ['Shelved.', '...Shelved.'], sour: ['Shelved! Ha!', 'SHELVED. Finally.'] },
  take: { warm: ["Ooh, I'll take that {n}!", 'Thanks for the {n}!'], shy: ['Can I... have the {n}?', 'Oh, a {n}. Mine.'], proud: ['A {n}. Generous of you.', 'I will take that.'], cool: ['The {n}.', 'Mine.'], sour: ['Ha. The {n}.', 'Thanks, sucker.'] },
  bad: { warm: ['Useless!', 'Ew, no.'], shy: ['...No.', 'Not that one...'], proud: ['Beneath me.', 'No.'], cool: ['No.', 'Pass.'], sour: ['Trash.', 'Ugh.'] },
};

export async function playShelved(sc, T, players, B) {
  const me = players[0], n = players.length, N = deckSize(n);
  const CT = new CardTable(sc, { tX: T.x, tZ: T.z, top: T.top - 0.009, flip: 1 }, DECK);
  const cards = shuffle(Array.from({ length: N }, (_, k) => ({ v: k + 1, key: `s${N}_${k + 1}`, face: face(k + 1, N) })));
  const drawAt = T.at(-0.06, 0), discAt = T.at(0.06, 0);
  for (const c of cards) CT.make(c, drawAt, null);
  const draw = CT.pile(drawAt, { mess: 0.05 }); draw.push(...cards);
  const disc = CT.pile(discAt, { faceUp: true, mess: 0.15 });
  const drawHit = CT.spotHit(drawAt), discHit = CT.spotHit(discAt);
  // a rack for each player: a wooden bar with ten slots, at their edge of the table
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.6 });
  const SP = 0.052;
  const R = players.map((p) => {
    // the officer's rack sits further in, so all ten slots fit in view from their chair
    const dep = p.me ? 0.24 : 0.08;
    const g = new THREE.Group(); g.position.copy(p.seat.at(0, dep)); g.quaternion.copy(p.seat.faceQ()); sc.add(g);
    const base = new THREE.Mesh(new THREE.BoxGeometry(SP * 10 + 0.03, 0.02, 0.06), wood); base.position.y = 0.01; g.add(base);
    const back = new THREE.Mesh(new THREE.BoxGeometry(SP * 10 + 0.03, 0.04, 0.012), wood); back.position.set(0, 0.03, -0.026); back.rotation.x = -0.25; g.add(back);
    // slot i stands i steps to the owner's right of their leftmost slot, leaning back; residents'
    // cards face them, so the officer sees the backs
    const slot = (i) => [p.seat.at((i - 4.5) * SP, dep, 0.048), p.seat.faceQ(0.25)];
    return { p, g, rack: [], slot };
  });
  const seat = (r, i, c) => { r.rack[i] = c; const [p, q] = r.slot(i); CT.send(c, p, q, { sound: false }); };
  const values = (r) => r.rack.map((c) => c.v);
  await sc.cam(null, T.mid.clone().lerp(me.seat.at(0, 0.24), 0.6), { secs: 0.8 });
  // deal: each card into the next slot from the right, in the order dealt
  for (let i = 9; i >= 0; i--) for (const r of R) { seat(r, i, draw.pop()); CT.swish(); await sleep(45); }
  disc.push(draw.pop());
  B.ev(players[1]?.ch, 'start', { force: true });
  let winner = null, hints = 0;
  const swap = async (r, i, c, who) => {
    const old = r.rack[i];
    if (who) { sc.anim(who, 'playCard'); await sleep(250); }
    seat(r, i, c);
    await sleep(250);
    disc.push(old);
    CT.snap();
  };
  const reshuffle = () => { const top = disc.pop(); const back = shuffle(disc.cards.splice(0)); disc.jit = []; disc.push(top); draw.jit = []; draw.push(...back); };
  for (let turn = 0; turn < n * 45 && !winner; turn++) {
    const r = R[turn % n];
    if (!draw.cards.length) reshuffle();
    if (r.p.me) {
      const v = await sc.pick([{ obj: drawHit, value: 'draw' }, { obj: disc.topCard.mesh, value: 'disc' }, { obj: discHit, value: 'disc' }], { hint: hints++ < 2 ? 'Your turn: take the top of the discard pile, or a card from the deck. Get your rack rising from left to right.' : '' });
      let c;
      if (v === 'disc') c = disc.pop();
      else { c = draw.pop(); CT.send(c, me.seat.at(0, 0.12, 0.17), me.seat.faceQ(0.7)); await sleep(300); }
      CT.glow = new Set([c]);
      CT.sendFn(c, () => [me.seat.at(0, 0.12, 0.17), me.seat.faceQ(0.7)], 9);
      const items = r.rack.map((x, i) => ({ obj: x.mesh, value: i }));
      if (v === 'draw') items.push({ obj: discHit, value: 'throw' }, { obj: disc.topCard?.mesh, value: 'throw' });
      const t = await sc.pick(items.filter((x) => x.obj), { hint: v === 'draw' ? `A ${c.v}. Click a card in your rack to swap it in, or the discard pile to throw it away.` : `Click a card in your rack to swap the ${c.v} in.` });
      CT.glow = new Set();
      c.goalFn = null;
      if (t === 'throw') { disc.push(c); CT.snap(); }
      else await swap(r, t, c, null);
      if (sorted(values(r))) winner = me;
      else if (runOf(values(r)) >= 7) for (const q of residentsOf(players)) if (B.ev(q.ch, 'playerNear', { chance: 0.25 })) break;
    } else {
      const ch = r.p.ch, care = CARE[styleOf(ch)] || 1, tp = temperOf(ch);
      await sleep(thinkTime(ch, 900));
      const top = disc.topCard;
      // temperament: the bold gamble on the deck, the careful take the card they can see, and the
      // spiteful take (or keep) a card the next player is waiting for
      const nextR = R[(R.indexOf(r) + 1) % R.length];
      const theyWant = (v) => wantsDiscard(values(nextR), v, N, 1.2);
      const denies = (v) => bestSlot(values(r), v, N)[1] > 0 && theyWant(v) && chance(tp.spite * 0.7);
      if (top && (wantsDiscard(values(r), top.v, N, care * (1.3 - tp.risk * 0.6)) || denies(top.v))) {
        const [i] = bestSlot(values(r), top.v, N);
        if (chance(0.3)) chat(sc, ch, L.take, { n: top.v });
        sc.anim(ch, 'reachOut', 1);
        await sleep(300);
        await swap(r, i, disc.pop(), ch);
      } else {
        sc.anim(ch, 'playCard');
        const c = draw.pop();
        CT.send(c, r.p.seat.at(0, 0.25, 0.1), r.p.seat.faceQ(0.6));
        await sleep(thinkTime(ch, 800));
        if (keepsDrawn(values(r), c.v, N, care) || denies(c.v)) { const [i] = bestSlot(values(r), c.v, N); await swap(r, i, c, ch); }
        else { if (chance(0.15)) chat(sc, ch, L.bad); disc.push(c); CT.snap(); }
      }
      if (sorted(values(r))) winner = r.p;
      else if (runOf(values(r)) >= 8) B.ev(ch, 'nearWin', { chance: 0.3 });
    }
    await sleep(250);
  }
  sc.hint('');
  if (!winner) {
    // nobody got there: the longest rising run wins
    const runs = R.map((r) => runOf(values(r))), best = Math.max(...runs);
    if (runs.filter((x) => x === best).length === 1) winner = R[runs.indexOf(best)].p;
  }
  if (winner && !winner.me) { line(sc, winner.ch, L.shelved); sc.anim(winner.ch, 'cheer'); }
  else if (winner) { audio.good(); sc.H.ui.subtitle('You', 'Shelved!', 2); }
  // everyone turns their rack round to show it
  await sleep(1000);
  for (const r of R.slice(1)) r.rack.forEach((c, i) => { const [p] = r.slot(i); CT.send(c, p, r.p.seat.flatQ(true)); });
  await sleep(800);
  await B.finale(winner);
  await sleep(1800);
  CT.dispose();
  for (const r of R) sc.remove(r.g);
  return { winner, won: winner ? winner.me : null };
}
