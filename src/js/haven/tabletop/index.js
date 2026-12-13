// Games night: the games on offer, and a session at a table. The boxes come out on the table and
// you pick one by clicking it; for a two-player game you pick your opponent by clicking them (they
// swap seats to sit across from you), and the rest watch. After each game the boxes come out
// again, with a card to call it a night.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { V, TableTalk, makePlayers, chooseSeats, seatEveryone, hitBox, canvasOf, line, Table } from './kit.js';
import { profileOf } from '../personal.js';
import { toneOf } from '../talk.js';
import { fresh } from '../../speech/fresh.js';
import { playStandoff, playScrounge, playFlare } from '../cardgames.js';
import { playFourDown } from './fourdown.js';
import { playSiege } from './siege.js';
import { playFiveBones } from './fivebones.js';
import { playCallout } from './callout.js';
import { playClimb } from './climb.js';
import { playShelved } from './shelved.js';
import { playLikeness } from './likeness.js';

// an older card game, played against whoever sits across: sc.ch is its opponent
const classic = (fn) => async (sc, T, players) => {
  const prev = sc.ch;
  sc.ch = players[1].ch;
  try {
    const res = await fn(sc, T.cardLayout(players[1].seat));
    return { won: res.won, winner: res.won === true ? players[0] : res.won === false ? players[1] : null };
  } finally { sc.ch = prev; }
};
export const GAMES = [
  { id: 'flare', name: 'Flare', blurb: 'Match the colour or symbol; the first out of cards wins. Down to one card? Press Space to call "Last light!"', min: 2, max: 6, color: '#c0432a',
    play: async (sc, T, players) => { const res = await playFlare(sc, T.cardLayout(), players.slice(1).map((p) => p.ch)); return { won: res.won, winner: res.won ? players[0] : players.find((p) => p.ch === res.winner) || null }; } },
  { id: 'climb', name: 'Climb', blurb: 'Build the piles from 1 to 12 and empty your stack first.', min: 2, max: 6, color: '#7a2a1a', play: playClimb },
  { id: 'shelved', name: 'Shelved', blurb: 'Swap cards into your rack until it rises from left to right.', min: 2, max: 4, color: '#21463c', play: playShelved },
  { id: 'fivebones', name: 'Five Bones', blurb: 'Five dice, three rolls, thirteen boxes to fill.', min: 1, max: 6, color: '#1f5a3a', play: playFiveBones },
  { id: 'callout', name: 'Callout', blurb: 'Mark the called numbers; five in a line and ring the bell.', min: 2, max: 6, color: '#7a3aa0', play: playCallout },
  { id: 'likeness', name: 'Likeness', blurb: 'The judge picks the thing that best fits the word.', min: 3, max: 6, color: '#5d9a3a', play: playLikeness },
  { id: 'fourdown', name: 'Four Down', blurb: 'Drop discs; four in a row wins. Two players.', duel: true, color: '#2f5fa8', play: playFourDown },
  { id: 'siege', name: 'Siege', blurb: 'The old game of kings and towers. Two players.', duel: true, color: '#3a2618', play: playSiege },
  { id: 'standoff', name: 'Standoff', blurb: 'Flip cards; the higher takes both. Two players.', duel: true, color: '#26324f', play: classic(playStandoff) },
  { id: 'scrounge', name: 'Scrounge', blurb: 'Ask for ranks and collect sets of four. Two players.', duel: true, color: '#56626e', play: classic(playScrounge) },
];
export const gamesFor = (n) => GAMES.filter((g) => (g.duel ? n >= 2 : n >= g.min && n <= g.max));

// ---- the boxes on the table
function boxTex(g) {
  return canvasOf(512, 256, (x, W, H) => {
    x.fillStyle = g.color; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,240,210,.85)'; x.lineWidth = 10; x.strokeRect(14, 14, W - 28, H - 28);
    x.fillStyle = '#fff4dc'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `bold ${g.name.length > 9 ? 70 : 84}px Georgia, serif`; x.fillText(g.name.toUpperCase(), W / 2, H / 2 - (g.duel ? 14 : 0));
    if (g.duel) { x.font = 'italic 34px Georgia, serif'; x.fillText('for two', W / 2, H / 2 + 56); }
  });
}
// a small flat card on the table with a word or two on it
function tableCard(sc, T, pos, lines, hover) {
  const me = T.seats[0];
  const t = new THREE.CanvasTexture(canvasOf(256, 160, (x, W, H) => { x.fillStyle = '#f4eee0'; x.fillRect(0, 0, W, H); x.fillStyle = '#5a3a20'; x.font = 'italic bold 36px Georgia'; x.textAlign = 'center'; lines.forEach((l, k) => x.fillText(l, W / 2, 66 + k * 46 - (lines.length - 2) * 23)); }));
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.004, 0.065), [0, 0, 1, 0, 0, 0].map((k) => (k ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }) : new THREE.MeshStandardMaterial({ color: 0xe8e2d4 }))));
  m.position.copy(pos).add(V(0, 0.002, 0)); m.rotation.y = me.spin; sc.add(m);
  return { obj: m, hover: (on) => { m.position.y = T.top + 0.002 + (on ? 0.015 : 0); if (on) sc.hint(hover); } };
}
const CHOOSE = '__theyChoose';
async function pickGame(sc, T, list, { allowDone = false, theyChoose = false } = {}) {
  const me = T.seats[0];
  const objs = [];
  const n = list.length + (allowDone ? 1 : 0) + (theyChoose ? 1 : 0);
  const cols = Math.min(n, T.hw > 0.6 ? 6 : 4), rows = Math.ceil(n / cols);
  const w = 0.15, d = 0.075;
  const items = [];
  const spot = (k) => { const c = k % cols, r = Math.floor(k / cols); return T.mid.clone().add(V((c - (cols - 1) / 2) * (w + 0.025) + (me.pos.x - T.x) * (T.hw > 0.6 ? 0.5 : 0), 0, (r - (rows - 1) / 2) * (d + 0.03) + 0.05)); };
  list.forEach((g, k) => {
    const t = new THREE.CanvasTexture(boxTex(g)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const side = new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.7 });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, d), [side, side, new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.25 }), side, side, side]);
    m.position.copy(spot(k)).add(V(0, 0.0175, 0)); m.rotation.y = me.spin; sc.add(m); objs.push(m);
    items.push({ obj: m, value: g, hover: (on) => { m.position.y = T.top + 0.0175 + (on ? 0.02 : 0); if (on) sc.hint(`<b>${g.name}</b>: ${g.blurb}`); } });
  });
  let k = list.length;
  if (theyChoose) { const c = tableCard(sc, T, spot(k++), ['You lot', 'choose'], 'Leave it to the others: they pick the next game.'); objs.push(c.obj); items.push({ obj: c.obj, value: CHOOSE, hover: c.hover }); }
  if (allowDone) { const c = tableCard(sc, T, spot(k++), ['Call it', 'a night'], 'Call it a night: put the games away.'); objs.push(c.obj); items.push({ obj: c.obj, value: null, hover: c.hover }); }
  await sc.cam(null, T.mid.clone().add(V((me.pos.x - T.x) * (T.hw > 0.6 ? 0.5 : 0), 0, 0.05)), { secs: 0.7 });
  const g = await sc.pick(items, { hint: allowDone ? 'Another game? Click a box, or one of the cards.' : theyChoose ? 'Pick a game (click its box), or leave it to the others.' : 'Pick a game: click its box.' });
  sc.hint('');
  for (const o of objs) sc.remove(o);
  audio.burst({ dur: 0.2, freq: 1200, type: 'highpass', gain: 0.1 });
  return g;
}
// for a game of two: click who you'd like to play; they come and sit across from you
async function pickOpponent(sc, T, players) {
  const res = players.slice(1);
  if (res.length === 1) return res[0];
  const hits = res.map((p) => { const h = hitBox(sc, p.ch.root.position.clone().add(V(0, 0.95, 0)), 0.5, 0.9, 0.5); return { obj: h, value: p, hover: (on) => { if (on) { sc.hint(`Play against <b>${p.name}</b>`); p.ch.face.flash('happy', 0.5, 1); } } }; });
  await sc.cam(null, T.mid.clone().setY(1.05), { secs: 0.6 });
  const p = await sc.pick(hits, { hint: 'A game for two: click who you want to play.' });
  for (const h of hits) sc.remove(h.obj);
  return p;
}
// two people swap chairs (or one takes an empty one across the table)
async function swapSeats(sc, a, seatB, b) {
  const seatA = a.seat;
  const go = (p, s) => { const back = s.pos.clone().addScaledVector(s.in, -0.3); return sc.walkTo(p.ch, back.x, back.z, { face: s.yaw }).then(() => sc.sit(p.ch, s.pos, s.yaw, s.seatH)); };
  const moves = [go(a, seatB)];
  if (b) moves.push(sleep(400).then(() => go(b, seatA)));
  await Promise.race([Promise.all(moves), sleep(9000)]);
  a.seat = seatB; if (b) b.seat = seatA;
  if (!a.ch.seated) sc.sit(a.ch, seatB.pos, seatB.yaw, seatB.seatH);
  if (b && !b.ch.seated) sc.sit(b.ch, seatA.pos, seatA.yaw, seatA.seatH);
}

// ---- people coming and going between games
const SAY = {
  join: { shy: ['Um... is there room for one more?', 'Could I... join in?', 'Mind if I sit with you?'], bold: ['Deal me in!', 'Room for one more? Good!', 'Ooh, games! Shove up!'], gruff: ['...Mind if I sit?', 'I\'ll play.', 'Got a spare seat?'] },
  welcome: { shy: ['Oh! Of course.', 'Sure... sit down.'], bold: ['Grab a seat!', 'The more the merrier!'], gruff: ['Sit.', '...Fine.'] },
  leave: { shy: ['I think I\'ll stop here... thank you, everyone.', 'I\'m a bit tired... I\'ll watch for a while.'], bold: ['That\'s me done. Have fun!', 'I\'m out. Don\'t miss me too much!'], gruff: ['Enough for me.', 'I\'m done.'] },
  leaveGrudge: { shy: ['Oh... I\'ll, um, sit this one out.', 'I\'ll let someone else play...'], bold: ['Oh, {name}\'s here. I\'ll take a break.', 'Right, that\'s my cue.'], gruff: ['Not with {name}.', 'Hm. I\'ll pass.'] },
  takeSpot: { shy: ['{name}... could I maybe have a turn?', 'Um, {name}? Would you mind if I played?'], bold: ['Budge up, {name}, my turn!', '{name}! You\'ve had your fun. My go!'], gruff: ['{name}. My turn.', 'Up, {name}. I\'m playing.'] },
  giveSpot: { shy: ['Oh! Sure, go ahead.', 'Of course... here.'], bold: ['Fine, fine, it\'s yours!', 'All yours. Go get them.'], gruff: ['...Take it.', 'Hm. Fine.'] },
  choose: { shy: ['Um... how about {game}?', 'Could we play {game}?'], bold: ['{game}! Obviously!', 'Let\'s play {game}!'], gruff: ['{game}.', '...{game}. Get the box out.'] },
};
const tone = (ch) => (ch?.resident ? toneOf(ch.resident) : 'shy');
const sayLine = (sc, ch, pool, fill = {}) => {
  const text = fresh(pool[tone(ch)] || pool.shy).replace(/\{(\w+)\}/g, (_, k) => fill[k] ?? '');
  return sc.talk(ch, text);
};
const tie = (sc, a, b) => {
  const ra = a?.resident, rb = b?.resident;
  if (!ra || !rb) return null;
  const R = sc.H.game.residents || [];
  const k = profileOf(ra, R).ties.find((t) => t.id === rb.id)?.kind || profileOf(rb, R).ties.find((t) => t.id === ra.id)?.kind;
  return k === 'sameDay' ? 'friend' : k || null;
};
// a stool pulled up for the seats at the table's ends (once per session)
function stoolFor(sc, s) {
  if (!s.stool || s._stool) return;
  s._stool = sc.add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, s.seatH - 0.01, 14), new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.7 })));
  s._stool.position.set(s.pos.x, (s.seatH - 0.01) / 2, s.pos.z);
}
async function walkToSeat(sc, ch, s) {
  stoolFor(sc, s);
  sc.cast.add(ch);
  const back = s.pos.clone().addScaledVector(s.in, -0.3);
  await Promise.race([sc.walkTo(ch, back.x, back.z, { face: s.yaw }), sleep(9000)]);
  sc.sit(ch, s.pos, s.yaw, s.seatH);
}
// somewhere to wander off to: a free spot in the room, away from this table
function wanderSpot(sc, T) {
  const P = sc.P, { W = 8, D = 8 } = P.size || {};
  for (let k = 0; k < 20; k++) {
    const p = V((Math.random() - 0.5) * (W - 1.5), 0, (Math.random() - 0.5) * (D - 1.5));
    if (Math.hypot(p.x - T.x, p.z - T.z) < 2.2) continue;
    const q = P.standNear ? P.standNear(p, 0.3) : p;
    if (q && Math.hypot(q.x - T.x, q.z - T.z) >= 2) return q;
  }
  return P.standNear ? P.standNear(V(T.x + 2.5, 0, T.z), 0.3) : V(T.x + 2.5, 0, T.z);
}
async function walkAway(sc, T, ch) {
  const to = wanderSpot(sc, T);
  const done = sc.walkTo(ch, to.x, to.z, { face: Math.atan2(T.x - to.x, T.z - to.z) });
  sleep(12000).then(() => { if (ch.animator.walking) { ch.animator.walking = false; ch.root.position.set(to.x, 0, to.z); } });
  return done;
}
// between games: someone may get up, someone watching may come over, or ask for a turn
async function shuffleRoster(sc, T, players, pool, maxPlayers) {
  const seated = players.filter((p) => p.ch);
  const free = T.seats.filter((s) => !players.some((p) => p.seat === s));
  const order = T.seats.length === 6 ? [2, 3, 5, 1, 4] : [2, 1];
  const nextSeat = () => order.map((i) => T.seats.find((s) => s.i === i)).find((s) => s && free.includes(s));
  const watchers = pool().filter((c) => c.resident && !players.some((p) => p.ch === c) && !c.lying);
  const left = new Set(); // whoever got up this round doesn't sit straight back down
  const leave = async (p, pool2 = SAY.leave, fill) => {
    left.add(p.ch);
    await sayLine(sc, p.ch, pool2, fill);
    players.splice(players.indexOf(p), 1);
    free.push(p.seat);
    walkAway(sc, T, p.ch);
  };
  const join = async (ch, seat) => {
    await sayLine(sc, ch, SAY.join);
    const host = seated.find((p) => players.includes(p) && tie(sc, p.ch, ch) === 'friend') || seated.find((p) => players.includes(p));
    if (host && Math.random() < 0.6) sayLine(sc, host.ch, SAY.welcome);
    free.splice(free.indexOf(seat), 1);
    const p = { ch, name: sc.name(ch).split(' ')[0], seat };
    players.push(p);
    await walkToSeat(sc, ch, seat);
    return p;
  };
  let changed = false;
  const roll = Math.random();
  // someone asks for a player's seat
  if (watchers.length && seated.length && roll < 0.2) {
    const ch = watchers[Math.floor(Math.random() * watchers.length)];
    const p = seated[Math.floor(Math.random() * seated.length)];
    sc.cast.add(ch);
    const near = p.seat.pos.clone().addScaledVector(p.seat.in, -0.65).add(p.seat.right.clone().multiplyScalar(0.4));
    await Promise.race([sc.walkTo(ch, near.x, near.z, { face: p.seat.yaw + Math.PI }), sleep(9000)]);
    await sayLine(sc, ch, SAY.takeSpot, { name: p.name });
    await sayLine(sc, p.ch, SAY.giveSpot);
    const seat = p.seat;
    left.add(p.ch);
    players.splice(players.indexOf(p), 1);
    walkAway(sc, T, p.ch);
    await sleep(500);
    players.push({ ch, name: sc.name(ch).split(' ')[0], seat });
    await walkToSeat(sc, ch, seat);
    changed = true;
  } else if (seated.length > 1 && roll < 0.45) {
    // someone has had enough (sooner if they're sat with someone they can't stand)
    const p = seated[Math.floor(Math.random() * seated.length)];
    await leave(p);
    changed = true;
  }
  // someone who's been watching wants in (friends of the players more often)
  const watching = watchers.filter((c) => !left.has(c) && !players.some((p) => p.ch === c));
  if (watching.length && players.length < maxPlayers && free.length) {
    const want = watching.map((c) => ({ c, w: 0.22 + 0.2 * players.filter((p) => tie(sc, p.ch, c) === 'friend').length }));
    const pick = want.find((x) => Math.random() < x.w);
    if (pick && nextSeat()) {
      const p = await join(pick.c, nextSeat());
      changed = true;
      // someone at the table with a grudge against the newcomer gets up
      const sour = players.find((q) => q.ch && q !== p && tie(sc, q.ch, p.ch) === 'grudge');
      if (sour && players.filter((q) => q.ch).length > 1 && Math.random() < 0.6) await leave(sour, SAY.leaveGrudge, { name: p.name });
    }
  }
  // nobody left to play with: whoever's watching comes over
  if (!players.some((p) => p.ch) && watching.length) {
    const c = watching.find((x) => !players.some((p) => p.ch === x));
    if (c && nextSeat()) { await join(c, nextSeat()); changed = true; }
  }
  // play goes round the table from the officer
  players.sort((a, b) => (a.me ? -1 : b.me ? 1 : a.seat.i - b.seat.i));
  return changed;
}

// A session at a table: seat everyone (unless they're already sat), then game after game.
// opts: { first: a game id to start with, seated: true if everyone is already in their chairs,
//         seats: the seats they're in, onGame(result, game, players) after each game,
//         pool(): the people in the room who might come and go between games }
export async function tableSession(sc, T, chars, opts = {}) {
  const seats = opts.seats || chooseSeats(T, chars.length + 1);
  if (!opts.seated) await seatEveryone(sc, T, seats, chars);
  for (const s of seats) if (s.stool) s._stool = true; // seatEveryone brought these stools
  const players = makePlayers(sc, seats, chars);
  // while it isn't your turn, look around
  sc.freeLook = true;
  sc.H.ui.toast('While the others play, drag with the mouse (or hold the right button, or use the arrow keys) to look around. The view stays put; press C to let it follow the game again.', '', 7);
  // the seat across the table from the officer
  const across = T.seats.length === 6 ? T.seats[2] : T.seats[T.seats.length - 1];
  const results = [];
  let next = opts.first ? GAMES.find((g) => g.id === opts.first) : null;
  for (let k = 0; k < 12; k++) {
    if (k > 0 && opts.pool) await shuffleRoster(sc, T, players, opts.pool, Math.min(6, T.seats.length));
    if (!players.some((p) => p.ch)) { sc.H.ui.toast('Everyone has wandered off. Time to pack up.', '', 4); break; }
    const list = gamesFor(players.length);
    let g = next || (await pickGame(sc, T, list, { allowDone: k > 0, theyChoose: players.length > 1 }));
    next = null;
    let chooser = null;
    if (g === CHOOSE) {
      // the others talk it over and someone names one
      const res = players.filter((p) => p.ch);
      chooser = res[Math.floor(Math.random() * res.length)];
      g = list[Math.floor(Math.random() * list.length)];
      await sayLine(sc, chooser.ch, SAY.choose, { game: g.name });
    }
    if (!g) break;
    let ps = players;
    if (g.duel) {
      // a game for two: whoever chose it takes you on; otherwise you pick
      const pickedOpp = chooser || (players.filter((p) => p.ch).length === 1 ? players.find((p) => p.ch) : await pickOpponent(sc, T, players));
      if (pickedOpp.seat !== across) {
        const there = players.find((p) => p.seat === across);
        await swapSeats(sc, pickedOpp, across, there);
      }
      ps = [players[0], pickedOpp, ...players.filter((p) => p !== players[0] && p !== pickedOpp)];
    }
    const B = new TableTalk(sc, T, ps);
    const mark = sc.props.length;
    let res = { won: null, winner: null };
    try { res = (await g.play(sc, T, ps, B)) || res; } catch (e) { console.warn('table game', g.id, e); }
    // clear the table of whatever the game left
    for (const o of sc.props.splice(mark)) sc.remove(o);
    sc.hint('');
    results.push({ game: g.id, ...res });
    opts.onGame?.(res, g, ps);
    await sleep(600);
  }
  sc.freeLook = false;
  return results;
}
export { Table };
export { line };
