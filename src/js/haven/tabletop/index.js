// Games night: the games on offer, and a session at a table. The boxes come out on the table and
// you pick one by clicking it; for a two-player game you pick your opponent by clicking them (they
// swap seats to sit across from you), and the rest watch. After each game the boxes come out
// again, with a card to call it a night.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { V, TableTalk, makePlayers, chooseSeats, seatEveryone, hitBox, canvasOf, line, Table } from './kit.js';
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
  { id: 'flare', name: 'Flare', blurb: 'Match the colour or symbol; the first out of cards wins.', min: 2, max: 6, color: '#c0432a',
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
async function pickGame(sc, T, list, { allowDone = false } = {}) {
  const me = T.seats[0];
  const objs = [];
  const n = list.length + (allowDone ? 1 : 0);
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
  if (allowDone) {
    const t = new THREE.CanvasTexture(canvasOf(256, 160, (x, W, H) => { x.fillStyle = '#f4eee0'; x.fillRect(0, 0, W, H); x.fillStyle = '#5a3a20'; x.font = 'italic bold 36px Georgia'; x.textAlign = 'center'; x.fillText('Call it', W / 2, 66); x.fillText('a night', W / 2, 112); }));
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.004, 0.065), [0, 0, 1, 0, 0, 0].map((k) => (k ? new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }) : new THREE.MeshStandardMaterial({ color: 0xe8e2d4 }))));
    m.position.copy(spot(list.length)).add(V(0, 0.002, 0)); m.rotation.y = me.spin; sc.add(m); objs.push(m);
    items.push({ obj: m, value: null, hover: (on) => { m.position.y = T.top + 0.002 + (on ? 0.015 : 0); if (on) sc.hint('Call it a night: put the games away.'); } });
  }
  await sc.cam(null, T.mid.clone().add(V((me.pos.x - T.x) * (T.hw > 0.6 ? 0.5 : 0), 0, 0.05)), { secs: 0.7 });
  const g = await sc.pick(items, { hint: allowDone ? 'Another game? Click a box (or the card to call it a night).' : 'Pick a game: click its box.' });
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

// A session at a table: seat everyone (unless they're already sat), then game after game.
// opts: { first: a game id to start with, seated: true if everyone is already in their chairs,
//         seats: the seats they're in, onGame(result, game, players) after each game }
export async function tableSession(sc, T, chars, opts = {}) {
  const seats = opts.seats || chooseSeats(T, chars.length + 1);
  if (!opts.seated) await seatEveryone(sc, T, seats, chars);
  const players = makePlayers(sc, seats, chars);
  // the seat across the table from the officer
  const across = T.seats.length === 6 ? T.seats[2] : T.seats[T.seats.length - 1];
  const results = [];
  let next = opts.first ? GAMES.find((g) => g.id === opts.first) : null;
  for (let k = 0; k < 12; k++) {
    const g = next || (await pickGame(sc, T, gamesFor(players.length), { allowDone: k > 0 }));
    next = null;
    if (!g) break;
    let ps = players;
    if (g.duel) {
      const opp = await pickOpponent(sc, T, players);
      if (opp.seat !== across) {
        const there = players.find((p) => p.seat === across);
        await swapSeats(sc, opp, across, there);
      }
      ps = [players[0], opp, ...players.filter((p) => p !== players[0] && p !== opp)];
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
  return results;
}
export { Table };
export { line };
