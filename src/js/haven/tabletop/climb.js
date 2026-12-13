// Climb: everyone has a stack of cards in front of them with the top one turned up. Build the
// four piles in the middle up from 1 to 12, playing from your hand, your stack, or the tops of
// your four discard piles; a full pile is cleared away. Rope cards are wild. End your turn by
// putting a card from your hand on one of your discard piles. First to clear their stack wins.
// Click a card to play it, then the pile to put it on.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { CardTable, shuffle, rr, TW, TH } from '../cards3d.js';
import { V, thinkTime, line, chat, chance, residentsOf, temperOf } from './kit.js';
import { styleOf } from '../banter.js';

const COL = (n) => (n <= 4 ? '#2a6ab0' : n <= 8 ? '#3a8a3a' : '#b8342a');
function face(c) {
  return () => {
    const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const x = cv.getContext('2d');
    x.fillStyle = '#fbf8ef'; rr(x, 2, 2, TW - 4, TH - 4, 18); x.fill(); x.strokeStyle = '#c9c2ae'; x.lineWidth = 3; x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (c.wild) {
      x.fillStyle = '#d8a428'; rr(x, 18, 18, TW - 36, TH - 36, 12); x.fill();
      x.strokeStyle = '#7a4a10'; x.lineWidth = 10; x.beginPath();
      for (let k = 0; k <= 12; k++) { const t = k / 12; x.lineTo(TW / 2 + Math.sin(t * Math.PI * 4) * 30, 60 + t * (TH - 150)); } x.stroke();
      x.fillStyle = '#5a3008'; x.font = 'bold 50px Arial'; x.fillText('ROPE', TW / 2, TH - 60);
    } else {
      x.fillStyle = COL(c.n); x.font = 'bold 150px Arial'; x.fillText(String(c.n), TW / 2, TH / 2 + 6);
      x.font = 'bold 40px Arial'; x.fillText(String(c.n), 36, 40);
      x.save(); x.translate(TW - 36, TH - 40); x.rotate(Math.PI); x.fillText(String(c.n), 0, 0); x.restore();
      x.strokeStyle = COL(c.n); x.lineWidth = 6; rr(x, 14, 14, TW - 28, TH - 28, 12); x.stroke();
    }
    return cv;
  };
}
const DECK = { key: 'climb', back: () => {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const x = cv.getContext('2d');
  x.fillStyle = '#f2efe6'; rr(x, 2, 2, TW - 4, TH - 4, 18); x.fill();
  x.fillStyle = '#7a2a1a'; rr(x, 16, 16, TW - 32, TH - 32, 12); x.fill();
  x.strokeStyle = '#e8c070'; x.lineWidth = 6; for (let k = 0; k < 6; k++) { x.beginPath(); x.moveTo(40, TH - 50 - k * 48); x.lineTo(TW - 40, TH - 50 - k * 48); x.stroke(); }
  x.beginPath(); x.moveTo(60, 40); x.lineTo(60, TH - 40); x.moveTo(TW - 60, 40); x.lineTo(TW - 60, TH - 40); x.stroke();
  x.fillStyle = '#e8c070'; x.font = 'bold 44px Georgia'; x.textAlign = 'center'; x.fillText('CLIMB', TW / 2, TH / 2 + 14);
  return cv;
} };
export function climbDeck() {
  const d = [];
  for (let n = 1; n <= 12; n++) for (let k = 0; k < 10; k++) d.push({ n, key: 'c' + n, face: null });
  for (let k = 0; k < 14; k++) d.push({ wild: true, n: 0, key: 'cw' });
  for (const c of d) c.face = face(c);
  return shuffle(d);
}
// ---- rules
export const fits = (c, top) => c.wild || c.n === top + 1;
// the resident's plan for a turn: a list of [source, pile] plays (sources: 'stock' | 'hand:i' | 'disc:k')
export function aiTurn(st, how = {}) {
  // st: { stock: [..top last], hand: [...], disc: [[..],..], piles: [top, ...] } (tops are values 0..11)
  // how: { spite, risk } from their temperament, nextTop: the next player's stack card (to block it)
  const plays = [];
  let blocked = false;
  const val = (c, pile) => (c.wild ? st.piles[pile] + 1 : c.n);
  const play = (src, pile) => {
    const c = src === 'stock' ? st.stock.pop() : src.startsWith('hand') ? st.hand.splice(+src.slice(5), 1)[0] : st.disc[+src.slice(5)].pop();
    st.piles[pile] = val(c, pile);
    plays.push([src, pile, c]);
    if (st.piles[pile] === 12) st.piles[pile] = 0;
  };
  for (let guard = 0; guard < 60; guard++) {
    const stock = st.stock[st.stock.length - 1];
    if (!stock) break;
    // 1. the stack's top
    const sp = stock.wild ? st.piles.indexOf(Math.max(...st.piles)) : st.piles.findIndex((t) => t + 1 === stock.n);
    if (sp >= 0) { play('stock', sp); continue; }
    // 2. a natural card from a discard top or the hand that fits a pile still below the stack card
    let done = false;
    const srcs = [...st.disc.map((d, k) => (d.length ? ['disc:' + k, d[d.length - 1]] : null)).filter(Boolean), ...st.hand.map((c, i) => ['hand:' + i, c])];
    for (const [src, c] of srcs) {
      if (c.wild) continue;
      const pile = st.piles.findIndex((t) => fits(c, t) && t + 1 < stock.n);
      if (pile >= 0) { play(src, pile); done = true; break; }
    }
    if (done) continue;
    // 3. wild cards to bridge the gap to the stack card
    const wilds = st.hand.map((c, i) => (c.wild ? i : -1)).filter((i) => i >= 0);
    const gapPile = st.piles.map((t, k) => [k, stock.n - 1 - t]).filter(([, g]) => g > 0 && g <= wilds.length).sort((a, b) => a[1] - b[1])[0];
    if (gapPile) { play('hand:' + wilds[0], gapPile[0]); continue; }
    // 4. otherwise, anything natural from the discards (frees them up)
    for (const [src, c] of srcs) { if (c.wild || !src.startsWith('disc')) continue; const pile = st.piles.findIndex((t) => fits(c, t)); if (pile >= 0) { play(src, pile); done = true; break; } }
    if (done) continue;
    // 5. the spiteful build past the pile the next player's stack card would go on
    const nt = how.nextTop;
    if (!blocked && nt && !nt.wild && Math.random() < (how.spite || 0)) {
      blocked = true;
      const k = st.piles.findIndex((t) => t + 1 === nt.n);
      const card = k >= 0 && srcs.find(([, c]) => !c.wild && c.n === nt.n);
      if (card) { play(card[0], k); plays[plays.length - 1].block = true; continue; }
    }
    // 6. the bold empty their hand onto the piles to draw fresh cards next turn
    if (Math.random() < (how.risk || 0) * 0.5) {
      const h = st.hand.map((c, i) => ['hand:' + i, c]).find(([, c]) => !c.wild && st.piles.some((t) => fits(c, t)));
      if (h) { play(h[0], st.piles.findIndex((t) => fits(h[1], t))); continue; }
    }
    break;
  }
  return plays;
}
export function aiDiscard(hand, disc) {
  // throw away the highest natural card; onto a pile it continues downward, or an empty one
  const order = hand.map((c, i) => [c, i]).sort((a, b) => (a[0].wild ? -1 : a[0].n) - (b[0].wild ? -1 : b[0].n));
  const [c, i] = order[order.length - 1];
  const top = (d) => (d.length ? d[d.length - 1].n || 13 : null);
  let k = disc.findIndex((d) => top(d) === c.n);
  if (k < 0) k = disc.findIndex((d) => top(d) != null && top(d) > c.n && top(d) - c.n <= 2);
  if (k < 0) k = disc.findIndex((d) => !d.length);
  if (k < 0) k = disc.map((d) => top(d)).indexOf(Math.max(...disc.map((d) => top(d))));
  return [i, k];
}

const L = {
  stock: { warm: ['Off the stack! Down to {n}!', 'And another off my stack!'], shy: ['Oh! My stack card fits...', 'One less... {n} to go.'], proud: ['Stack card. {n} left.', 'Down again.'], cool: ['Stack. {n} left.', 'Mm.'], sour: ['About time. Stack card.', 'Finally.'] },
  done: { warm: ['A full climb! Twelve!', 'Up to twelve! Clear it!'], shy: ['That\'s twelve... it goes away now?'], proud: ['Twelve. Cleared.'], cool: ['Twelve.'], sour: ['Twelve. Next.'] },
  stuck: { warm: ['Nothing! Nothing fits!', 'Ugh, I just have to discard.'], shy: ['Um... I can\'t play anything.', 'I\'ll just... discard.'], proud: ['I shall wait.', 'Patience.'], cool: ['Pass. Discard.'], sour: ['Useless hand.', 'Nothing. Great.'] },
  blocked: { warm: ['Hey! I needed that pile!', 'You took my spot!'], shy: ['Oh... I needed that one...'], proud: ['How petty.'], cool: ['Hm. Blocked.'], sour: ['Oh, you did that on purpose.'] },
};

export async function playClimb(sc, T, players, B) {
  const me = players[0];
  const CT = new CardTable(sc, { tX: T.x, tZ: T.z, top: T.top - 0.009, flip: 1 }, DECK);
  const n = players.length;
  const STOCK = n <= 2 ? 12 : n <= 4 ? 10 : 8;
  const deck = climbDeck();
  const stoolRight = players.some((p) => p.seat.stool && p.seat.edge.x > T.x);
  const drawAt = T.at(stoolRight || T.hw > 0.6 ? -0.27 : 0.27, 0);
  for (const c of deck) CT.make(c, drawAt, null);
  const draw = CT.pile(drawAt, { mess: 0.05 }); draw.push(...deck);
  const used = CT.pile(T.at(stoolRight || T.hw > 0.6 ? 0.29 : -0.29, 0.0), { faceUp: true, mess: 0.4 });
  const piles = [0, 1, 2, 3].map((k) => CT.pile(T.at(-0.135 + k * 0.09, 0), { faceUp: true, mess: 0.05 }));
  const tops = [0, 0, 0, 0];
  // click spots no wider than the gap between piles, so a click lands on the pile it's over
  const pileHits = piles.map((p) => CT.spotHit(p.pos, 0.086));
  // each player's stack and discard piles in front of them
  const S = players.map((p) => {
    // the stack sits beyond the discards, toward the middle: in view while you look at the build piles
    const stock = CT.pile(p.seat.at(0.015, 0.235), { mess: 0.04, spin: p.seat.spin });
    const disc = [0, 1, 2, 3].map((k) => CT.pile(p.seat.at(-0.105 + k * 0.08, 0.11), { faceUp: true, mess: 0.05, spin: p.seat.spin }));
    const hand = p.me ? [] : CT.fan(p.ch);
    return { p, stock, disc, hand, discHits: p.me ? disc.map((d) => CT.spotHit(d.pos, 0.077)) : null };
  });
  CT.setHand(S[0].hand);
  // the top of each stack is turned face up
  const turnTop = (s) => { const c = s.stock.topCard; if (c) { const i = s.stock.cards.length - 1; s.stock.jit[i] = [0, 0, 0]; CT.send(c, s.stock.pos.clone().add(V(0, i * 0.0006 + 0.001, 0)), s.p.seat.flatQ(true)); } };
  const deal = async () => {
    for (let k = 0; k < STOCK; k++) for (const s of S) { s.stock.push(draw.pop()); await sleep(25); }
    for (const s of S) turnTop(s);
  };
  const refill = async (s) => {
    while (s.hand.length < 5) {
      if (!draw.cards.length) { const back = shuffle(used.cards.splice(0)); used.jit = []; draw.jit = []; draw.push(...back); if (!back.length) break; await sleep(300); }
      s.hand.push(draw.pop());
      if (s.p.me) { sortHand(); CT.layoutHand(); } else CT.layoutFan(s.p.ch);
      CT.swish(); await sleep(90);
    }
  };
  const sortHand = () => S[0].hand.sort((a, b) => (a.wild ? 99 : a.n) - (b.wild ? 99 : b.n));
  // put a card on a build pile (from wherever it was)
  const build = async (s, c, k) => {
    const v = c.wild ? tops[k] + 1 : c.n;
    c.climbVal = v;
    piles[k].push(c);
    tops[k] = v;
    CT.snap();
    if (v === 12) {
      await sleep(500);
      if (s.p.ch) line(sc, s.p.ch, L.done);
      const cs = piles[k].cards.splice(0); piles[k].jit = [];
      used.push(...cs);
      tops[k] = 0;
      audio.good();
    }
  };
  const take = (s, src) => {
    if (src === 'stock') { const c = s.stock.pop(); turnTop(s); return c; }
    if (src.startsWith('disc')) return s.disc[+src.slice(5)].pop();
    const i = +src.slice(5); const c = s.hand.splice(i, 1)[0];
    if (s.p.me) CT.layoutHand(); else CT.layoutFan(s.p.ch);
    return c;
  };
  await sc.cam(null, T.mid.clone().lerp(me.seat.at(0, 0.1), 0.35), { secs: 0.8 });
  await deal();
  B.ev(players[1]?.ch, 'start', { force: true });
  for (const s of S.slice(1)) sc.anim(s.p.ch, 'holdCards', 1, 9999);
  let winner = null, hints = 0;
  for (let turn = 0; turn < 400 && !winner; turn++) {
    const s = S[turn % n];
    await refill(s);
    if (s.p.me) {
      // play until a card goes on a discard pile
      let ended = false;
      while (!ended && !winner) {
        const stockTop = s.stock.topCard;
        const srcCards = [...s.hand, ...(stockTop ? [stockTop] : []), ...s.disc.map((d) => d.topCard).filter(Boolean)];
        const canPlay = (c) => tops.some((t) => fits(c, t));
        CT.raised = new Set(s.hand.filter(canPlay));
        CT.layoutHand();
        const c = await CT.pick(srcCards, [], { hint: hints++ < 2 ? 'Your turn: click a card to play (your hand, your stack\'s top, or a discard top). End by putting a hand card on one of your discard piles.' : stockTop && canPlay(stockTop) ? 'Your stack card fits!' : '' });
        CT.raised = new Set();
        const src = c === stockTop ? 'stock' : s.hand.includes(c) ? 'hand:' + s.hand.indexOf(c) : 'disc:' + s.disc.findIndex((d) => d.topCard === c);
        CT.glow = new Set([c]); CT.layoutHand();
        // where to?
        const targets = piles.map((p, k) => (fits(c, tops[k]) ? { obj: pileHits[k], value: { pile: k } } : null)).filter(Boolean);
        if (src.startsWith('hand')) targets.push(...S[0].discHits.map((h, k) => ({ obj: h, value: { disc: k } })));
        const back = { obj: c.mesh, value: { cancel: true } };
        if (!targets.length) { sc.hint('That card doesn\'t fit anywhere.'); await sleep(900); CT.glow = new Set(); CT.layoutHand(); continue; }
        const t = await sc.pick([...targets, back], { hint: src.startsWith('hand') ? 'Click a middle pile to play it, or one of your discard piles to end your turn (click the card again to change your mind).' : 'Click a middle pile to play it on.' });
        CT.glow = new Set(); CT.layoutHand();
        if (t.cancel) continue;
        const card = take(s, src);
        if (t.pile != null) {
          await build(s, card, t.pile);
          if (src === 'stock') { B.watch(me, true, { chance: 0.3 }); if (s.stock.cards.length <= 2 && s.stock.cards.length) for (const q of residentsOf(players)) if (B.ev(q.ch, 'playerNear', { chance: 0.4 })) break; }
          if (!s.stock.cards.length) winner = me;
          if (!s.hand.length && !winner) await refill(s);
        } else { s.disc[t.disc].push(card); ended = true; }
      }
    } else {
      const ch = s.p.ch;
      await sleep(thinkTime(ch, 900));
      if (chance(0.15)) B.ev(ch, 'think', { chance: 0.6 });
      let any = false;
      for (let round = 0; round < 3 && !winner; round++) {
        const st = { stock: s.stock.cards.slice(), hand: s.hand.slice(), disc: s.disc.map((d) => d.cards.slice()), piles: tops.slice() };
        const nextS = S[(S.indexOf(s) + 1) % S.length];
        const plays = aiTurn(st, { ...temperOf(ch), nextTop: nextS.stock.topCard });
        if (!plays.length) break;
        for (const play of plays) {
          const [src, k, card] = play;
          // the plan was made on copies: find the same card where it is now
          const real = src === 'stock' ? s.stock.topCard : src.startsWith('hand') ? card : s.disc[+src.slice(5)].topCard;
          if (real !== card || !fits(card, tops[k])) break;
          const from = src.startsWith('hand') ? 'hand:' + s.hand.indexOf(card) : src;
          sc.anim(ch, 'playCard');
          await sleep(thinkTime(ch, 420));
          take(s, from);
          await build(s, card, k);
          any = true;
          // built past the pile someone needed, on purpose: they notice
          if (play.block) { if (nextS.p.ch) { await sleep(400); chat(sc, nextS.p.ch, L.blocked); } else if (chance(0.6)) B.ev(ch, 'tease', { other: 'officer', chance: 1 }); }
          if (src === 'stock') {
            if (chance(0.45)) chat(sc, ch, L.stock, { n: s.stock.cards.length });
            if (s.stock.cards.length <= 2 && s.stock.cards.length) B.ev(ch, 'nearWin', { chance: 0.5 });
            B.watch(s.p, true, { chance: 0.2 });
          }
          if (!s.stock.cards.length) { winner = s.p; break; }
        }
        if (s.hand.length) break;
        await refill(s);
      }
      if (winner) break;
      if (!any && chance(0.4)) chat(sc, ch, L.stuck);
      await sleep(thinkTime(ch, 500));
      const [i, k] = aiDiscard(s.hand, s.disc.map((d) => d.cards));
      sc.anim(ch, 'playCard');
      const card = take(s, 'hand:' + i);
      await sleep(250);
      s.disc[k].push(card);
    }
    await sleep(300);
  }
  sc.hint('');
  for (const s of S.slice(1)) sc.stopAnim(s.p.ch, 'holdCards');
  if (winner?.me) audio.good();
  await sleep(800);
  await B.finale(winner);
  await sleep(1800);
  CT.dispose();
  return { winner, won: winner ? winner.me : null };
}
