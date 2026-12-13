// Five Bones: five dice and a leather cup. Up to three rolls a turn, keeping what you like
// between them, then write the throw down in one of thirteen boxes on the score pad. Sixty-three
// or more in the top half earns 35 more; five alike is "Bones!" for fifty.
// Click the cup to roll, a die to keep it (or put it back), and a line on the pad to score it.
import * as THREE from 'three';
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { V, Movers, Sheet, die, dieQ, hitBox, thinkTime, line, chat, chance, residentsOf, temperOf } from './kit.js';
import { styleOf } from '../banter.js';

// ---- rules
export const CATS = [
  { id: 'ones', name: 'Ones', face: 1 }, { id: 'twos', name: 'Twos', face: 2 }, { id: 'threes', name: 'Threes', face: 3 },
  { id: 'fours', name: 'Fours', face: 4 }, { id: 'fives', name: 'Fives', face: 5 }, { id: 'sixes', name: 'Sixes', face: 6 },
  { id: 'three', name: 'Three alike' }, { id: 'four', name: 'Four alike' }, { id: 'house', name: 'Full house' },
  { id: 'small', name: 'Short run' }, { id: 'long', name: 'Long run' }, { id: 'bones', name: 'Bones!' }, { id: 'chance', name: 'Anything' },
];
const counts = (d) => { const c = [0, 0, 0, 0, 0, 0, 0]; for (const x of d) c[x]++; return c; };
const sum = (d) => d.reduce((a, b) => a + b, 0);
const run = (c, n) => { for (let s = 1; s + n - 1 <= 6; s++) { let ok = true; for (let k = s; k < s + n; k++) if (!c[k]) ok = false; if (ok) return true; } return false; };
export function scoreOf(cat, d) {
  const c = counts(d), mx = Math.max(...c);
  switch (cat) {
    case 'three': return mx >= 3 ? sum(d) : 0;
    case 'four': return mx >= 4 ? sum(d) : 0;
    case 'house': return (c.includes(3) && c.includes(2)) || mx === 5 ? 25 : 0;
    case 'small': return run(c, 4) ? 30 : 0;
    case 'long': return run(c, 5) ? 40 : 0;
    case 'bones': return mx === 5 ? 50 : 0;
    case 'chance': return sum(d);
    default: { const f = CATS.find((x) => x.id === cat).face; return c[f] * f; }
  }
}
export const upperOf = (card) => CATS.slice(0, 6).reduce((a, x) => a + (card[x.id] ?? 0), 0);
export const totalOf = (card) => Object.values(card).reduce((a, b) => a + b, 0) + (upperOf(card) >= 63 ? 35 : 0);
// what a box is usually worth, so the AI doesn't spend a good one on a poor throw
const EXP = { ones: 2.1, twos: 5.3, threes: 8.6, fours: 12, fives: 15, sixes: 19, three: 15, four: 6, house: 9, small: 13, long: 8, bones: 3, chance: 22 };
function catValue(cat, d, card) {
  const s = scoreOf(cat, d), f = CATS.find((x) => x.id === cat).face;
  let v = s - EXP[cat] * 0.7;
  if (f) { v += (s - 3 * f) * 0.6; if (upperOf(card) < 63 && upperOf(card) + s >= 63) v += 20; }
  if (cat === 'chance' && s < 20) v -= 6;
  return v;
}
export function bestCat(d, card) {
  let best = null, bv = -1e9;
  for (const c of CATS) { if (card[c.id] != null) continue; const v = catValue(c.id, d, card); if (v > bv) { bv = v; best = c.id; } }
  return best;
}
// which dice to keep: try every choice, roll the rest a few dozen times, and see what scores best
export function chooseKeep(d, card, rollsLeft, care = 30) {
  let best = d.map(() => true), bv = -1e9;
  const open = CATS.filter((c) => card[c.id] == null).map((c) => c.id);
  const value = (x) => Math.max(...open.map((c) => catValue(c, x, card)));
  for (let mask = 0; mask < 32; mask++) {
    const keep = d.map((_, i) => !!(mask & (1 << i)));
    let tot = 0;
    const n = mask === 31 ? 1 : care;
    for (let k = 0; k < n; k++) {
      let x = d.map((v, i) => (keep[i] ? v : 1 + Math.floor(Math.random() * 6)));
      if (rollsLeft > 1 && mask !== 31) { const c = counts(x), top = c.indexOf(Math.max(...c)); x = x.map((v) => (v === top ? v : 1 + Math.floor(Math.random() * 6))); }
      tot += value(x);
    }
    if (tot / n > bv) { bv = tot / n; best = keep; }
  }
  return best;
}
const CARE = { shy: 14, warm: 18, cool: 36, proud: 30, sour: 22 };

const L = {
  bones: { warm: ['BONES! Five of them! Five!', 'Bones! Did everyone see that?!'], shy: ['B-bones...? All five...!', 'Oh my... Bones!'], proud: ['Bones. Naturally.', 'Five alike. Bow, please.'], cool: ['...Bones.', 'Huh. Bones.'], sour: ['BONES! HA!', 'Finally! Bones!'] },
  write: { warm: ['Put me down for {n} in {cat}!', '{n} in {cat}, please!'], shy: ['Um... {n} in {cat}?', '{cat}, I think... {n}.'], proud: ['{n} in {cat}. Write it neatly.', '{cat}: {n}.'], cool: ['{cat}. {n}.', '{n}, {cat}.'], sour: ['{n} in {cat}.', '{cat}. {n}. Write it.'] },
  scratch: { warm: ['Ugh, zero in {cat}. Cross it out.', "Scratch {cat}. Don't look at me."], shy: ['...A zero in {cat}. Sorry.', 'Cross out {cat}, please...'], proud: ['A tactical zero in {cat}.', 'Sacrifice {cat}.'], cool: ['Scratch {cat}.', 'Zero. {cat}.'], sour: ['Zero in {cat}. Rigged dice.', 'Cross out {cat}. Ugh.'] },
  blow: { warm: ['Come on, little bones!', '*blows on the dice* For luck!'], shy: ['Please, please...', 'Be nice to me, dice...'], proud: ['Watch closely.', 'Observe.'], cool: ['Here goes.', 'Mm.'], sour: ['Behave, dice.', 'Do NOT do this to me.'] },
};

export async function playFiveBones(sc, T, players, B) {
  const M = new Movers(sc), me = players[0];
  // the tray in the middle (green felt with a wooden rim) and the cup
  const tray = new THREE.Group(); tray.position.copy(T.mid); sc.add(tray);
  const TW = Math.min(0.42, T.hw * 0.7), TD = Math.min(0.3, T.hd * 0.62);
  // the officer's score pad lies right in front of them: on a small table the tray makes room
  const PAD_D = 0.27, PAD_AT = 0.18;
  const room = me.seat.edge.distanceTo(T.mid) - TD / 2 - 0.02 - (PAD_AT + PAD_D / 2);
  if (room < 0) tray.position.addScaledVector(me.seat.in, -room);
  const felt = new THREE.Mesh(new THREE.BoxGeometry(TW, 0.006, TD), new THREE.MeshStandardMaterial({ color: 0x1f5a3a, roughness: 1 })); felt.position.y = 0.003; tray.add(felt);
  const wood = new THREE.MeshStandardMaterial({ color: 0x6a4428, roughness: 0.6 });
  for (const [w, d, x, z] of [[TW + 0.03, 0.015, 0, TD / 2 + 0.0075], [TW + 0.03, 0.015, 0, -TD / 2 - 0.0075], [0.015, TD, TW / 2 + 0.0075, 0], [0.015, TD, -TW / 2 - 0.0075, 0]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(w, 0.025, d), wood); r.position.set(x, 0.0125, z); tray.add(r); }
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.1, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x5a2e1c, roughness: 0.7, side: THREE.DoubleSide }));
  const cupBot = new THREE.Mesh(new THREE.CircleGeometry(0.036, 18), cup.material); cupBot.rotation.x = Math.PI / 2; cupBot.position.y = -0.05; cup.add(cupBot);
  sc.add(cup);
  const cupHit = hitBox(sc, V(), 0.1, 0.12, 0.1); cup.add(cupHit); cupHit.position.set(0, 0, 0);
  const dice = Array.from({ length: 5 }, () => { const m = die(0.03); sc.add(m); return m; });
  const vals = [1, 2, 3, 4, 5];
  const kept = [false, false, false, false, false];
  // the score pad, in front of the officer, a little to the right
  const cards = players.map(() => ({}));
  let hover = null, preview = null;
  const cols = players.length;
  const pad = new Sheet(sc, 0.19, PAD_D, 640, (x, W, H) => {
    x.fillStyle = '#fbf7ea'; x.fillRect(0, 0, W, H);
    const top = 70, rowH = (H - top - 20) / 16, nameW = 210, colW = (W - nameW - 16) / cols;
    x.fillStyle = '#7a1f1f'; x.font = 'bold 34px Georgia, serif'; x.textAlign = 'left'; x.fillText('FIVE BONES', 14, 44);
    x.font = 'bold 26px Georgia, serif'; x.fillStyle = '#333'; x.textAlign = 'center';
    players.forEach((p, i) => x.fillText(p.name.slice(0, 6), nameW + colW * (i + 0.5), top - 6));
    const rows = [...CATS.slice(0, 6).map((c) => c.id), 'bonus', ...CATS.slice(6).map((c) => c.id), 'total'];
    rows.forEach((id, r) => {
      const y = top + r * rowH;
      if (hover === id) { x.fillStyle = 'rgba(240,200,80,.35)'; x.fillRect(4, y, W - 8, rowH); }
      x.strokeStyle = '#b9c6d8'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(8, y + rowH); x.lineTo(W - 8, y + rowH); x.stroke();
      x.fillStyle = id === 'total' || id === 'bonus' ? '#7a1f1f' : '#222'; x.textAlign = 'left'; x.font = `${id === 'total' ? 'bold ' : ''}30px Georgia, serif`;
      x.fillText(id === 'bonus' ? 'Bonus (63+)' : id === 'total' ? 'TOTAL' : CATS.find((c) => c.id === id).name, 14, y + rowH * 0.72);
      x.textAlign = 'center';
      players.forEach((p, i) => {
        const cx = nameW + colW * (i + 0.5), cd = cards[i];
        let v = id === 'bonus' ? (upperOf(cd) >= 63 ? 35 : null) : id === 'total' ? totalOf(cd) : cd[id];
        x.font = 'bold 34px "Segoe Print", "Comic Sans MS", cursive'; x.fillStyle = '#1b2f6e';
        if (v === 0 && id !== 'total') { x.fillText('—', cx, y + rowH * 0.74); return; }
        if (v != null) x.fillText(String(v), cx, y + rowH * 0.74);
        else if (i === 0 && preview && preview[id] != null && id === hover) { x.fillStyle = 'rgba(60,60,60,.7)'; x.fillText(String(preview[id]), cx, y + rowH * 0.74); }
      });
    });
    x.strokeStyle = '#d88'; x.beginPath(); x.moveTo(nameW - 6, top - 30); x.lineTo(nameW - 6, H - 10); x.stroke();
  });
  const padPos = me.seat.at(0, PAD_AT);
  pad.lay(padPos, me.seat.spin);
  const rowsY = (() => { const W = pad.cv.width, H = pad.cv.height, top = 70, rowH = (H - top - 20) / 16; const ids = [...CATS.slice(0, 6).map((c) => c.id), 'bonus', ...CATS.slice(6).map((c) => c.id), 'total']; return ids.map((id, r) => ({ id, rect: [4, top + r * rowH, W - 8, rowH] })); })();
  const rowHits = pad.spots(rowsY.map((r) => r.rect)).map((m, k) => ({ m, id: rowsY[k].id })).filter((r) => CATS.some((c) => c.id === r.id));
  // where things go for a player: the cup in front of them, the dice they keep in a row by it
  // (the officer's cup is to the left of their pad, and what they keep stands in a column to its right)
  const cupAt = (p) => p.seat.at(p.me ? -0.16 : -0.12, 0.1, 0.05);
  const keepAt = (p, i) => (p.me ? p.seat.at(0.135, 0.05 + i * 0.045, 0.015) : p.seat.at(-0.06 + i * 0.032 - 0.06, 0.2, 0.013));
  // each die keeps its own lane across the tray so they never land on each other
  const trayLocal = (i) => { const lane = (TW - 0.08) / 5; return V(-(TW - 0.08) / 2 + lane * (i + 0.5) + (Math.random() - 0.5) * lane * 0.3, 0.006 + 0.015, (Math.random() - 0.5) * (TD - 0.08)); };
  cup.position.copy(cupAt(me));
  dice.forEach((d, i) => { d.position.copy(tray.localToWorld(trayLocal(i))); d.quaternion.copy(dieQ(1 + i, Math.random() * 6)); });
  const rattle = () => { for (let k = 0; k < 6; k++) setTimeout(() => audio.burst({ dur: 0.04, freq: 1800 + Math.random() * 900, gain: 0.15 }), k * 55); };
  const clatter = () => { for (let k = 0; k < 7; k++) setTimeout(() => audio.burst({ dur: 0.05, freq: 1100 + Math.random() * 1200, gain: 0.22 }), 120 + k * 70 + Math.random() * 40); };
  // roll whatever isn't kept: out of the cup, into the tray
  const roll = async (p) => {
    const from = cupAt(p);
    cup.position.copy(from);
    if (p.ch) { sc.anim(p.ch, 'reachOut', 1); await sleep(300); }
    // shake
    for (let k = 0; k < 5; k++) { cup.position.copy(from).add(V((Math.random() - 0.5) * 0.02, 0.03 + Math.random() * 0.02, (Math.random() - 0.5) * 0.02)); await sleep(70); }
    rattle();
    cup.position.copy(from);
    const moves = [];
    dice.forEach((d, i) => {
      if (kept[i]) return;
      vals[i] = 1 + Math.floor(Math.random() * 6);
      d.position.copy(from).add(V(0, 0.04, 0));
      d.quaternion.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      moves.push(M.go(d, tray.localToWorld(trayLocal(i)), dieQ(vals[i], Math.random() * 6), { speed: 3 + Math.random(), hop: 0.07 }));
    });
    clatter();
    await Promise.all(moves);
  };
  const keep = (p, i, on) => {
    kept[i] = on;
    if (!on) M.go(dice[i], tray.localToWorld(trayLocal(i)), dieQ(vals[i], Math.random() * 6), { speed: 7, hop: 0.03 });
    relayKept(p);
    audio.burst({ dur: 0.05, freq: 1500, gain: 0.15 });
  };
  const relayKept = (p) => { let k = 0; dice.forEach((d, j) => { if (kept[j]) M.go(d, keepAt(p, k++), dieQ(vals[j], p.seat.spin), { speed: 8, hop: 0.01 }); }); };
  const gather = async () => { kept.fill(false); await Promise.all(dice.map((d, i) => M.go(d, tray.localToWorld(trayLocal(i)), null, { speed: 6, hop: 0.02 }))); };
  await sc.cam(null, padPos.clone().lerp(tray.position, 0.3), { secs: 0.8 });
  B.ev(players[1]?.ch, 'start', { force: true });
  let hints = 0;
  for (let round = 0; round < CATS.length; round++) {
    for (let pi = 0; pi < players.length; pi++) {
      const p = players[pi], card = cards[pi];
      cup.position.copy(cupAt(p));
      if (p.me) {
        await sc.cam(null, padPos.clone().lerp(tray.position, 0.3), { secs: 0.5 });
        await sc.pick([{ obj: cupHit, value: 1 }], { hint: hints < 2 ? 'Your turn: click the cup to roll.' : '' });
        await roll(p);
        let rolls = 1, scored = null;
        while (!scored) {
          preview = Object.fromEntries(CATS.map((c) => [c.id, scoreOf(c.id, vals)]));
          const items = [
            ...dice.map((d, i) => ({ obj: d, value: { die: i } })),
            ...(rolls < 3 && kept.some((k) => !k) ? [{ obj: cupHit, value: { roll: 1 } }] : []),
            ...rowHits.filter((r) => card[r.id] == null).map((r) => ({ obj: r.m, value: { cat: r.id }, hover: (on) => { if (on) hover = r.id; else if (hover === r.id) hover = null; pad.redraw(); } })),
          ];
          const hint = hints++ < 3 ? `Click dice to keep or put back${rolls < 3 ? `, the cup to roll the rest (${3 - rolls} left)` : ''}, or a line on your score pad to score it.` : rolls < 3 ? `${3 - rolls} roll${rolls === 2 ? '' : 's'} left.` : 'No rolls left: pick a line on your pad.';
          const v = await sc.pick(items, { hint });
          if (v.die != null) { keep(p, v.die, !kept[v.die]); await sleep(120); }
          else if (v.roll) { rolls++; await roll(p); relayKept(p); }
          else scored = v.cat;
        }
        hover = null; preview = null;
        card[scored] = scoreOf(scored, vals);
        audio.burst({ dur: 0.25, freq: 3000, type: 'highpass', gain: 0.08 });
        pad.redraw();
        if (scored === 'bones' && card.bones) { audio.good(); B.watch(p, true, { chance: 1 }); }
        else if (card[scored] >= 25) B.watch(p, true, { chance: 0.35 });
        else if (!card[scored]) B.watch(p, false, { chance: 0.3 });
      } else {
        const ch = p.ch, st = styleOf(ch);
        await sc.cam(null, T.mid.clone().lerp(p.seat.at(0, 0.1), 0.3).setY(T.top + 0.02), { secs: 0.5 });
        if (chance(0.15)) chat(sc, ch, L.blow);
        await sleep(thinkTime(ch, 500));
        await roll(p);
        for (let rolls = 1; rolls < 3; rolls++) {
          let want = chooseKeep(vals, card, 3 - rolls, CARE[st] || 20);
          // temperament: the bold chase Bones from three alike; the careful take a decent score
          // and stop rolling rather than risk it
          const tp = temperOf(ch), counts = [0, 0, 0, 0, 0, 0, 0];
          for (const v of vals) counts[v]++;
          const most = counts.indexOf(Math.max(...counts));
          if (card.bones == null && counts[most] >= 3 && counts[most] < 5 && chance(tp.risk * 0.8)) want = vals.map((v) => v === most);
          else if (tp.risk < 0.3 && chance(1 - tp.risk * 2)) { const c = bestCat(vals, card); if (scoreOf(c, vals) >= 18) break; }
          if (want.every(Boolean)) break;
          await sleep(thinkTime(ch, 700));
          if (chance(0.12)) B.ev(ch, 'think', { chance: 0.6 });
          for (let i = 0; i < 5; i++) if (want[i] !== kept[i]) { kept[i] = want[i]; }
          relayKept(p);
          dice.forEach((d, i) => { if (!kept[i]) M.go(d, tray.localToWorld(trayLocal(i)), null, { speed: 6, hop: 0.01 }); });
          await sleep(500);
          await roll(p);
          relayKept(p);
        }
        await sleep(thinkTime(ch, 600));
        const cat = bestCat(vals, card);
        card[cat] = scoreOf(cat, vals);
        const nm = CATS.find((c) => c.id === cat).name;
        if (cat === 'bones' && card.bones) { line(sc, ch, L.bones); sc.anim(ch, 'cheer'); audio.good(); await sleep(900); B.watch(p, true, { chance: 1 }); }
        else if (card[cat]) line(sc, ch, L.write, { n: card[cat], cat: nm });
        else line(sc, ch, L.scratch, { cat: nm });
        pad.redraw();
        await sleep(1400);
        if (card[cat] >= 25 && cat !== 'bones') B.result(ch, true, card[cat] >= 30);
        else if (!card[cat]) B.result(ch, false, false);
      }
      await gather();
    }
    // halfway: someone looks at the pad and says how it's going
    if (round === 6 || round === 10) {
      const tot = players.map((p, i) => totalOf(cards[i]));
      const lead = players[tot.indexOf(Math.max(...tot))];
      for (const q of residentsOf(players)) { if (q === lead) { B.ev(q.ch, 'nearWin', { chance: 0.6 }); break; } }
      if (lead.me) for (const q of residentsOf(players)) if (B.ev(q.ch, 'playerNear', { chance: 0.4 })) break;
    }
  }
  sc.hint('');
  const tot = players.map((p, i) => totalOf(cards[i]));
  const best = Math.max(...tot);
  const winners = players.filter((p, i) => tot[i] === best);
  const winner = winners.length === 1 ? winners[0] : null;
  await sc.cam(null, padPos, { secs: 0.8 });
  await sleep(1200);
  await B.finale(winner);
  await sleep(1800);
  M.dispose();
  for (const o of [tray, cup, pad.mesh, ...dice]) sc.remove(o);
  return { winner, won: winner ? winner.me : null, score: players.map((p, i) => `${p.name} ${tot[i]}`).join(', ') };
}
