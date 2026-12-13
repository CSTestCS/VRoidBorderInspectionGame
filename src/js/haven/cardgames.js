// Card games played at a resident's kitchen table with real cards: piles on the table, fans held in
// front of the other players, and the officer's own hand held up in front of the view. You play by
// clicking cards (your hand, a pile); the only thing on screen is what you hold.
//  Standoff: flip your top card against theirs; the higher takes both. A tie is a standoff: three
//            cards face down, one up, winner takes the lot.
//  Scrounge: ask for a rank by picking a card of it in your hand; "Scrounge!" means take one from
//            the messy pile. Four of a rank make a set, laid out in front of you. Most sets wins.
//  Flare:    match the colour or symbol on the pile. Hold skips the next player, Turn back reverses,
//            Supply drop makes the next player draw two, a Flare names the colour, a Big flare does
//            that and makes the next player draw four. Call "Last light!" (Space) on your last card.
import * as THREE from 'three';
import { sleep } from '../util.js';
import { audio } from '../audio.js';
import { CardTable, flatQ, havenDeck, flareDeck, shuffle, rankName, fits, colourName, FLARE } from './cards3d.js';
import { Banter, temperOf } from './banter.js';
import { bandOf } from './talk.js';
import { fresh } from '../speech/fresh.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const pick = fresh; // the line heard least recently (speech/fresh.js)
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// game lines that aren't about how it's going (by tone: shy / bold / gruff)
const GL = {
  standoff: { shy: ['A— a standoff...', 'Oh no, a standoff!'], bold: ['Standoff! Here we go!', 'Ooh, standoff! Winner takes all!'], gruff: ['...Standoff.', '...Here we go.'] },
  scrounge: { shy: ['Um... scrounge?', 'Sorry! Scrounge!'], bold: ['Scrounge! Ha!', 'Nope. Scrounge, officer.'], gruff: ['...Scrounge.', 'Go scrounge.'] },
  give: { shy: ['Oh... here.', "You knew, didn't you?"], bold: ['How did you know?!', 'Ugh. Take them.'], gruff: ['...Here.', '...Hmph.'] },
  got: { shy: ['Thank you!', 'Ehehe...'], bold: ['Hand them over!', 'Knew it!'], gruff: ['...Good.', '...Thanks.'] },
  lucky: { shy: ['Oh! I drew one!', 'Lucky...!'], bold: ['Ha! Straight from the pile!', 'The deck loves me.'], gruff: ['...Hm. Lucky.'] },
  set: { shy: ['A set! I made a set!', 'Four of them...!'], bold: ['Four of a kind. Beat that.', 'Another set for me!'], gruff: ['...Set.', '...That makes a set.'] },
  ask: { shy: ['Um... any {r}?', 'Do you have... {r}?'], bold: ['Got any {r}? Hand them over.', '{R}. Gimme.'], gruff: ['...{R}.', 'Any {r}.'] },
};
const gl = (sc, ch, key, r = '') => sc.say(ch, pick(GL[key][sc.tone(ch)] || GL[key].shy).replaceAll('{r}', r).replaceAll('{R}', r && cap(r)));
const you = (sc, text, secs = 2.2) => sc.H.ui.subtitle('You', text, secs);

// a card taken up in someone's hand on its way somewhere
function viaHand(T, sc, c, ch, faceUp = false) {
  T.sendFn(c, () => [sc.hand(ch, 1).add(V(0, 0.03, 0)), flatQ(faceUp, ch.root.rotation.y)], 13);
  return sleep(330);
}
// people notice where the officer's eyes (pointer) linger
function watchPeek(sc, T, banter, chars) {
  let t = 0, cool = 0;
  return sc.on((dt) => {
    cool -= dt;
    const fans = chars.flatMap((ch) => T.fan(ch).map((c) => c.mesh));
    const h = fans.length && performance.now() - sc.ptr.moved < 1500 ? sc.hit(fans) : null;
    t = h ? t + dt : Math.max(0, t - dt * 2);
    if (h && t > 1.4 && cool <= 0) {
      let o = h.object; while (o && !o.userData.card?.mesh) o = o.parent;
      const owner = chars.find((ch) => T.fan(ch).some((c) => c.mesh === o));
      if (owner) { banter.ev(owner, 'cheat', { force: true }); sc.anim(owner, 'holdCards', 1, 9999); }
      t = 0; cool = 20;
    }
  });
}

// ================================================================================================
// Standoff
export async function playStandoff(sc, L) {
  const ch = sc.ch;
  const T = new CardTable(sc, L, 'haven'), B = new Banter(sc, T);
  const deck = shuffle(havenDeck());
  const src = T.pile(T.at(0, 0.02), { mess: 0.05 });
  for (const c of deck) T.make(c, T.at(0, 0.02), flatQ(false));
  src.push(...deck);
  const mine = T.pile(T.at(0.25, 0.17), { mess: 0.08 }), theirs = T.pile(T.at(-0.25, -0.17), { mess: 0.08, spin: Math.PI });
  // deal, one each
  await sleep(400);
  sc.anim(ch, 'playCard', 1, 4);
  for (let k = 0; src.cards.length; k++) { (k % 2 ? theirs : mine).push(src.pop()); await sleep(45); }
  await sleep(300);
  B.ev(ch, 'start', { force: true });
  const myHit = T.spotHit(mine.pos);
  const ROUNDS = 16;
  const B0 = (l) => T.at(0.07 + l * 0.085, 0.07), T0 = (l) => T.at(-0.07 - l * 0.085, -0.07);
  for (let round = 1; round <= ROUNDS && mine.cards.length && theirs.cards.length; round++) {
    const battle = [];
    let lvl = 0, a, b;
    const flipBoth = async (hint) => {
      await T.pick([mine.topCard], [{ obj: myHit, value: 1 }], { hint });
      a = mine.pop(); b = null;
      if (a) { T.send(a, B0(lvl).add(V(0, 0.003, 0)), flatQ(true, (Math.random() - 0.5) * 0.15)); battle.push(a); }
      // they flip theirs: up into the hand, down on the table
      sc.anim(ch, 'playCard');
      await sleep(120);
      b = theirs.pop();
      if (b) { await viaHand(T, sc, b, ch, true); T.send(b, T0(lvl).add(V(0, 0.003, 0)), flatQ(true, Math.PI + (Math.random() - 0.5) * 0.15)); battle.push(b); }
      T.snap();
      await sleep(450);
    };
    await flipBoth(round === 1 ? 'Click your pile to flip your top card. Higher card takes both.' : null);
    while (a && b && a.rank === b.rank) {
      gl(sc, ch, 'standoff'); sc.flash(ch, 'surprised', 0.8); sc.anim(ch, 'leanIn');
      const n = Math.min(3, mine.cards.length - 1, theirs.cards.length - 1);
      if (n < 0) break;
      lvl++;
      for (let k = 0; k < n; k++) {
        const x = mine.pop(), y = theirs.pop();
        T.send(x, B0(lvl).add(V((k - 1) * 0.012, 0.0006 * k, -0.01)), flatQ(false, (k - 1) * 0.1)); battle.push(x);
        T.send(y, T0(lvl).add(V(-(k - 1) * 0.012, 0.0006 * k, 0.01)), flatQ(false, Math.PI + (k - 1) * 0.1)); battle.push(y);
        await sleep(160);
      }
      await flipBoth('Standoff! Three down, one up: click your pile.');
    }
    if (!a || !b) break;
    const iWin = a.rank > b.rank, big = battle.length > 2;
    await sleep(250);
    // sweep the battle to the winner's pile (under it)
    const to = iWin ? mine : theirs;
    if (!iWin) sc.anim(ch, 'reachOut');
    shuffle(battle);
    to.bottom(...battle);
    T.snap();
    B.result(ch, !iWin, big);
    if (big && iWin) audio.good();
    if (round % 4 === 2) B.ev(ch, 'idle', { chance: 0.4 });
    if (mine.cards.length >= 38) B.ev(ch, 'playerNear', { chance: 0.4 });
    else if (theirs.cards.length >= 38) B.ev(ch, 'nearWin', { chance: 0.4 });
    await sleep(500);
  }
  sc.hint('');
  const res = { won: mine.cards.length === theirs.cards.length ? null : mine.cards.length > theirs.cards.length, score: `${mine.cards.length}–${theirs.cards.length}` };
  await sleep(600);
  T.dispose();
  return res;
}

// ================================================================================================
// Scrounge
export async function playScrounge(sc, L) {
  const ch = sc.ch;
  const T = new CardTable(sc, L, 'haven'), B = new Banter(sc, T);
  const all = shuffle(havenDeck());
  for (const c of all) T.make(c, T.at(0, -0.04), flatQ(false));
  const stock = T.pile(T.at(0, -0.04), { mess: 3, spread: 0.16 });
  stock.push(...all);
  await sleep(500);
  const me = [], them = T.fan(ch);
  const sets = { me: [], them: [] };
  const asked = new Set(); // ranks the officer's asked for (so holds)
  const sortHand = () => { me.sort((x, y) => x.rank - y.rank || x.suit.localeCompare(y.suit)); T.setHand(me); T.layoutHand(); };
  const drawTo = (who) => {
    const c = stock.pop(); if (!c) return null;
    if (who === 'me') { me.push(c); sortHand(); } else { them.push(c); T.layoutFan(ch); }
    T.swish();
    return c;
  };
  for (let k = 0; k < 7; k++) { drawTo('me'); await sleep(70); drawTo('them'); await sleep(70); }
  sc.anim(ch, 'holdCards', 1, 9999);
  B.ev(ch, 'start', { force: true });
  const off = watchPeek(sc, T, B, [ch]);
  const setSpot = (who, k) => who === 'me' ? T.at(-0.36 + k * 0.09, 0.17) : T.at(0.36 - k * 0.09, -0.29);
  const collect = (who) => {
    const h = who === 'me' ? me : them, made = [];
    for (let r = 2; r <= 14; r++) {
      const four = h.filter((c) => c.rank === r);
      if (four.length < 4) continue;
      for (const c of four) h.splice(h.indexOf(c), 1);
      const k = sets[who].length;
      sets[who].push(r); made.push(r);
      four.forEach((c, i) => T.send(c, setSpot(who, k).add(V((i - 1.5) * 0.012, i * 0.0006, 0)), flatQ(true, (who === 'me' ? 0 : Math.PI) + (i - 1.5) * 0.08)));
      T.snap();
    }
    if (made.length) { if (who === 'me') sortHand(); else T.layoutFan(ch); }
    return made;
  };
  collect('me'); collect('them');
  let turn = 'me', rounds = 0;
  while (sets.me.length + sets.them.length < 13 && rounds++ < 200) {
    if (turn === 'me') {
      if (!me.length && !drawTo('me')) { turn = 'them'; if (!them.length) break; continue; }
      const c = await T.pick(me, [], { hint: rounds < 3 ? 'Your turn: click a card in your hand to ask for that rank.' : null });
      const rank = c.rank;
      asked.add(rank);
      you(sc, `Got any ${rankName(rank, true)}?`);
      await sleep(700);
      if (Math.random() < 0.4) B.ev(ch, 'think', { chance: 0.5 });
      await sleep(500);
      const got = them.filter((x) => x.rank === rank);
      if (got.length) {
        gl(sc, ch, 'give'); B.react(ch, false);
        for (const x of got) { them.splice(them.indexOf(x), 1); T.layoutFan(ch); await viaHand(T, sc, x, ch, false); me.push(x); sortHand(); }
        T.snap();
        if (got.length > 1) B.result(ch, false, got.length > 2);
      } else {
        gl(sc, ch, 'scrounge'); sc.anim(ch, sc.tone(ch) === 'gruff' ? 'shake' : 'giggle');
        await sleep(600);
        if (stock.cards.length) {
          const d = await T.pick(stock.cards, [], { hint: 'Scrounge! Take a card from the pile.' });
          const at = stock.cards.indexOf(d);
          stock.cards.splice(at, 1); stock.jit.splice(at, 1); stock.layout();
          me.push(d); sortHand(); T.swish();
          if (d.rank === rank) { you(sc, 'Ha! Just what I wanted.'); audio.good(); B.ev(ch, 'bad', { chance: 0.6 }); }
          else turn = 'them';
        } else turn = 'them';
      }
      const made = collect('me');
      if (made.length) { audio.good(); you(sc, `A set of ${rankName(made[0], true)}.`); B.result(ch, false, true); }
      if (sets.me.length >= 5 && sets.me.length > sets.them.length + 1) B.ev(ch, 'playerNear', { chance: 0.3 });
      await sleep(500);
    } else {
      if (!them.length && !drawTo('them')) { turn = 'me'; if (!me.length) break; continue; }
      await sleep(700);
      if (Math.random() < 0.3) B.ev(ch, 'think', { chance: 0.7 });
      else if (Math.random() < 0.15) B.ev(ch, 'idle', { chance: 0.7 });
      await sleep(600);
      // ask for something the officer's shown they hold, else what they hold most of
      const held = [...new Set(them.map((x) => x.rank))];
      const known = held.filter((r) => asked.has(r));
      const rank = known.length && Math.random() < 0.8 ? pick(known) : held.sort((x, y) => them.filter((c) => c.rank === y).length - them.filter((c) => c.rank === x).length || Math.random() - 0.5)[0];
      sc.anim(ch, 'leanIn');
      const d = gl(sc, ch, 'ask', rankName(rank, true));
      await sleep(Math.min(1600, d * 1000));
      const mineOf = me.filter((x) => x.rank === rank);
      if (mineOf.length) {
        for (const x of mineOf) T.glow.add(x);
        T.layoutHand();
        await T.pick(mineOf, [], { hint: `Hand over your ${rankName(rank, mineOf.length > 1)}: click ${mineOf.length > 1 ? 'one' : 'it'}.` });
        T.glow.clear();
        for (const x of mineOf) { me.splice(me.indexOf(x), 1); them.push(x); }
        asked.delete(rank);
        sortHand(); T.layoutFan(ch); T.snap();
        gl(sc, ch, 'got');
        B.result(ch, true, mineOf.length > 1);
      } else {
        await sleep(500);
        you(sc, pick(['Scrounge!', 'Nope. Scrounge.', 'Go scrounge.']));
        await sleep(700);
        sc.anim(ch, 'playCard');
        const c = drawTo('them');
        await sleep(400);
        if (c && c.rank === rank) { gl(sc, ch, 'lucky'); sc.flash(ch, 'happy', 0.8); sc.anim(ch, 'fistPump'); }
        else { turn = 'me'; if (Math.random() < 0.3) B.react(ch, false); }
      }
      const made = collect('them');
      if (made.length) { gl(sc, ch, 'set'); sc.anim(ch, 'cheer'); B.result(ch, true, false); }
      if (sets.them.length >= 5 && sets.them.length > sets.me.length + 1) B.ev(ch, 'nearWin', { chance: 0.4 });
      await sleep(500);
    }
  }
  off();
  sc.hint('');
  sc.stopAnim(ch, 'holdCards');
  // the fan goes down on the table
  them.splice(0).forEach((c, i) => { c.goalFn = null; T.send(c, T.at(-0.1 + i * 0.02, -0.2), flatQ(true, Math.PI)); });
  const res = { won: sets.me.length === sets.them.length ? null : sets.me.length > sets.them.length, score: `${sets.me.length}–${sets.them.length} sets` };
  await sleep(900);
  T.dispose();
  return res;
}

// ================================================================================================
// Flare: chars are the other players, in seating order after the officer
export async function playFlare(sc, L, chars) {
  const T = new CardTable(sc, L, 'flare'), B = new Banter(sc, T);
  const deckCards = flareDeck();
  for (const c of deckCards) T.make(c, T.at(-0.1, -0.03), flatQ(false));
  const draw = T.pile(T.at(-0.1, -0.03), { mess: 0.06 });
  draw.push(...deckCards);
  const disc = T.pile(T.at(0.05, -0.03), { faceUp: true, mess: 0.7 });
  const P = [{ me: true, name: 'You', hand: [] }, ...chars.map((ch) => ({ ch, name: sc.name(ch), hand: T.fan(ch) }))];
  T.setHand(P[0].hand);
  const lay = (p) => { if (p.me) T.layoutHand(); else T.layoutFan(p.ch); };
  const order = (c) => (c.wild ? 9 : FLARE.findIndex((f) => f.id === c.color)) * 100 + (c.kind === 'num' ? c.n : 20 + ['hold', 'turn', 'drop2', 'flare', 'big'].indexOf(c.kind));
  const sortMine = () => P[0].hand.sort((a, b) => order(a) - order(b));
  const take = async (p, n, gap = 110) => {
    const got = [];
    for (let k = 0; k < n; k++) {
      if (!draw.cards.length) {
        // the pile (all but the top) shuffled back into the deck
        const t = disc.pop(); const back = shuffle(disc.cards.splice(0));
        disc.jit = []; disc.push(t);
        draw.jit = []; draw.push(...back);
        await sleep(400);
      }
      const c = draw.pop();
      if (!c) break;
      p.hand.push(c); got.push(c);
      if (p.me) sortMine();
      lay(p); T.swish();
      await sleep(gap);
    }
    return got;
  };
  for (let k = 0; k < 7; k++) for (const p of P) await take(p, 1, 40);
  for (const ch of chars) sc.anim(ch, 'holdCards', 1, 9999);
  let top = draw.pop();
  while (top.kind !== 'num') { draw.cards.unshift(top); draw.jit = []; draw.layout(); top = draw.pop(); }
  disc.push(top);
  let cur = top.color, dir = 1, i = 0, called = false;
  const chip = T.chip(T.at(0.17, -0.03), FLARE.find((f) => f.id === cur).c);
  const setCur = (id) => { cur = id; const c = FLARE.find((f) => f.id === id).c; chip.material.color.set(c); chip.material.emissive.set(c); };
  const drawHit = T.spotHit(draw.pos);
  const base = V(L.tX + L.flip * 0.25, 0.86, L.tZ - 0.36);
  let focus = base.clone();
  sc.track(() => focus, 1.2);
  B.ev(chars[0], 'start', { force: true });
  if (chars[1]) setTimeout(() => B.ev(chars[1], 'start', { force: true }), 2200);
  const off = watchPeek(sc, T, B, chars);
  // Space: "Last light!", or catching someone who forgot to say it
  let catchWin = null;
  sc.onKey = (e) => {
    if (e.code !== 'Space') return;
    e.preventDefault();
    if (catchWin) { catchWin(); return; }
    // on your turn with two cards left, or just after playing down to one (before anyone notices)
    if (P[i].me && (P[0].hand.length === 2 || (P[0].hand.length === 1 && graceOpen)) && !called) { called = true; you(sc, 'Last light!'); audio.button(); graceOpen?.(); }
  };
  let graceOpen = null;
  // the one rule with a key to it: said once at the start, and again whenever it matters
  sc.hint('Flare: match the colour or symbol. When you play down to one card, press <b>Space</b> to call "Last light!", or draw two.');
  setTimeout(() => sc.hint(''), 6500);
  const chooseColour = async (p) => {
    if (!p.me) {
      const n = Object.fromEntries(FLARE.map((f) => [f.id, p.hand.filter((c) => c.color === f.id).length]));
      return FLARE.map((f) => f.id).sort((a, b) => n[b] - n[a] || Math.random() - 0.5)[0];
    }
    const chips = FLARE.map((f, k) => ({ obj: T.chip(T.at(-0.15 + k * 0.1, 0.12), f.c, 0.028), value: f.id }));
    chips.forEach((x) => { x.hover = (on) => x.obj.scale.setScalar(on ? 1.25 : 1); });
    const id = await sc.pick(chips, { hint: 'Name the colour: click a chip.' });
    for (const x of chips) sc.remove(x.obj);
    return id;
  };
  const aiPick = (p, next) => {
    const t = disc.topCard;
    const ok = p.hand.filter((c) => fits(c, t, cur));
    if (!ok.length) return null;
    const plain = ok.filter((c) => !c.wild), act = plain.filter((c) => c.kind !== 'num');
    if (next.hand.length <= 2 && (act.length || ok.some((c) => c.kind === 'big'))) return act[0] || ok.find((c) => c.kind === 'big');
    // temperament: the spiteful hit the next player whenever they can (the officer, if they don't
    // care for them), the bold throw their big cards early, the careful hold their action cards back
    const tp = temperOf(p.ch);
    const hits = ok.filter((c) => c.kind === 'drop2' || c.kind === 'big' || c.kind === 'hold');
    const grudge = next.me ? bandOf(p.ch.resident) === 'cold' : false;
    if (hits.length && Math.random() < tp.spite * (grudge ? 1 : 0.6)) return hits[0];
    if (Math.random() < tp.risk * 0.35) { const big = ok.find((c) => c.kind === 'big' || c.kind === 'flare'); if (big) return big; }
    if (tp.risk < 0.3) { const nums = plain.filter((c) => c.kind === 'num'); if (nums.length) return nums[Math.floor(Math.random() * nums.length)]; }
    if (plain.length) return plain.sort((a, b) => (b.kind !== 'num') - (a.kind !== 'num') || Math.random() - 0.5)[Math.random() < 0.7 ? plain.length - 1 : 0];
    return ok.find((c) => c.kind === 'flare') || ok[0];
  };
  const playOut = async (p, card) => {
    p.hand.splice(p.hand.indexOf(card), 1);
    if (p.ch) { sc.anim(p.ch, 'playCard'); lay(p); await viaHand(T, sc, card, p.ch, true); }
    disc.push(card); lay(p); T.snap();
  };
  let winner = null, hints = 0;
  for (let guard = 0; guard < 400 && !winner; guard++) {
    const p = P[i], next = P[(i + dir + P.length) % P.length];
    focus = p.me ? base.clone() : base.clone().lerp(sc.head(p.ch), 0.3);
    let card = null;
    if (p.me) {
      const ok = p.hand.filter((c) => fits(c, disc.topCard, cur));
      T.raised = new Set(ok); T.layoutHand();
      const lastHint = p.hand.length === 2 && ok.length && !called ? ' Press <b>Space</b> to call "Last light!" before you play.' : '';
      const v = await T.pick(ok, [{ obj: drawHit, value: 'draw' }], { hint: (hints++ < 2 ? 'Your turn: play a raised card (it matches the colour or symbol), or click the deck to draw.' : ok.length ? '' : 'Nothing fits: click the deck to draw.') + lastHint });
      T.raised = new Set();
      if (v !== 'draw') card = v;
      else {
        const [c] = await take(p, 1);
        if (c && fits(c, disc.topCard, cur)) {
          T.raised = new Set([c]); T.layoutHand();
          const w = await T.pick([c], [{ obj: drawHit, value: 'keep' }], { hint: 'It fits: click it to play it, or the deck to keep it.' });
          T.raised = new Set();
          if (w !== 'keep') card = c;
        }
        T.layoutHand();
      }
      if (card) await playOut(p, card);
    } else {
      await sleep(700 + Math.random() * 600);
      if (Math.random() < 0.18) B.ev(p.ch, 'think', { chance: 0.8 });
      else if (Math.random() < 0.08) B.ev(p.ch, 'idle', { chance: 0.8 });
      await sleep(300 + Math.random() * 500);
      card = aiPick(p, next);
      if (card) await playOut(p, card);
      else {
        sc.anim(p.ch, 'playCard');
        const [c] = await take(p, 1);
        if (Math.random() < 0.4) B.react(p.ch, false);
        if (c && fits(c, disc.topCard, cur)) { await sleep(500); card = c; await playOut(p, c); }
      }
    }
    let skip = false;
    if (card) {
      if (card.wild) { setCur(await chooseColour(p)); if (!p.me) sc.say(p.ch, `${colourName(cur)}.`); }
      else setCur(card.color);
      if (card.kind === 'hold') { skip = true; if (next.ch) B.react(next.ch, false); else if (p.ch) B.ev(p.ch, 'hitOther', { chance: 0.4 }); }
      if (card.kind === 'turn') { dir = -dir; if (P.length === 2) skip = true; audio.tone({ freq: 500, dur: 0.12, to: 300 }); }
      if (card.kind === 'drop2' || card.kind === 'big') {
        const n = card.kind === 'big' ? 4 : 2;
        skip = true;
        if (next.ch) {
          await take(next, n);
          if (p.ch) { B.ev(p.ch, 'hitOther', { chance: 0.5 }); await sleep(500); }
          B.ev(next.ch, 'hit', { force: true });
          await B.result(next.ch, false, n > 2);
          if (p.ch && Math.random() < 0.5) setTimeout(() => B.exchange(p.ch, next.ch), 1500);
        } else {
          B.ev(p.ch, 'hitOther', { force: true });
          await take(next, n);
          // the third player enjoys the officer's misfortune
          const other = chars.find((x) => x !== p.ch);
          if (other && Math.random() < 0.4) setTimeout(() => B.ev(other, 'tease', { chance: 1 }), 1800);
        }
      }
      // last light
      if (p.hand.length === 1) {
        if (p.me) {
          if (!called) {
            // a moment to remember before anyone spots it
            sc.hint('One card left! Press <b>Space</b> now: "Last light!"');
            await Promise.race([new Promise((res) => { graceOpen = res; }), sleep(1600)]);
            graceOpen = null; sc.hint('');
          }
          if (!called) {
            const catcher = P.slice(1).find(() => Math.random() < 0.75);
            if (catcher) { await sleep(800); B.ev(catcher.ch, 'caughtYou', { force: true }); await sleep(700); await take(p, 2); }
          }
        } else if (Math.random() < 0.8) B.ev(p.ch, 'last', { force: true });
        else {
          // they forgot: a moment to catch them out
          sc.hint(`${p.name} didn't say it! Space: catch them!`);
          const caught = await Promise.race([new Promise((res) => { catchWin = () => res(true); }), sleep(2600).then(() => false)]);
          catchWin = null; sc.hint('');
          if (caught) { you(sc, `Last light, ${p.name}! You didn't call it!`); await sleep(500); B.ev(p.ch, 'caught', { force: true }); await take(p, 2); }
        }
      } else if (p.hand.length === 2) {
        if (p.ch) B.ev(p.ch, 'nearWin', { chance: 0.4 });
        else for (const ch of chars) if (B.ev(ch, 'playerNear', { chance: 0.35 })) break;
      }
      if (!p.hand.length) winner = p;
    }
    if (p.me) called = false;
    await sleep(250);
    i = (i + dir * (skip ? 2 : 1) + P.length * 4) % P.length;
  }
  off();
  sc.onKey = null; sc._track?.();
  sc.hint('');
  for (const ch of chars) sc.stopAnim(ch, 'holdCards');
  if (winner && !winner.me) { B.ev(winner.ch, 'out', { force: true }); for (const ch of chars) if (ch !== winner.ch) B.result(ch, false, true); }
  else if (winner) for (const ch of chars) B.result(ch, false, true);
  // everyone shows what they had left
  P.slice(1).forEach((p, k) => p.hand.splice(0).forEach((c, j) => T.send(c, T.at(-0.2 + j * 0.025 + k * 0.25, -0.22 + k * 0.08), flatQ(true, Math.PI))));
  await sleep(2400);
  T.dispose();
  return { won: winner ? !!winner.me : null, winner: winner?.ch || null };
}
