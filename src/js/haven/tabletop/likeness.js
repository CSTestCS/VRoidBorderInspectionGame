// Likeness: each round someone is the judge and turns up a quality card ("Cozy"). Everyone else
// lays a thing from their hand face down for them ("A hot water bottle", "The decon showers"),
// and the judge picks the one that fits best, for whatever reason they like. The winner keeps the
// quality card; the first to collect enough wins.
// Click a card in your hand to play it; when you judge, click the one you like best.
import { sleep } from '../../util.js';
import { audio } from '../../audio.js';
import { CardTable, shuffle, rr, TW, TH } from '../cards3d.js';
import { V, thinkTime, line, chat, chance, pick, you } from './kit.js';
import { styleOf } from '../banter.js';
import { QUALITIES, THINGS, TASTE } from './likenessWords.js';

// ---- judging
export function fitScore(thing, quality, style, noise = 1.2) {
  let s = thing.t.filter((t) => quality.t.includes(t)).length * 2;
  s += thing.t.filter((t) => (TASTE[style] || []).includes(t)).length * 0.6;
  return s + Math.random() * noise;
}
export const target = (n) => Math.max(3, 8 - n);
// how funny a thing is for a quality: a poor literal fit, a naturally ridiculous thing, and the
// player's own sense of humour (the sour like gross, the warm like silly)
const FUNNY = ['silly', 'gross', 'awkward', 'smelly', 'chaos', 'useless', 'broken'];
export function funScore(thing, quality, style, noise = 1.5) {
  const literal = thing.t.filter((t) => quality.t.includes(t)).length;
  return -literal * 1.5 + thing.t.filter((t) => FUNNY.includes(t)).length + thing.t.filter((t) => (TASTE[style] || []).includes(t)).length * 0.8 + Math.random() * noise;
}
// how often each kind plays for a laugh rather than the best fit, and how much a judge of that
// kind rewards a laugh over a fit
const JOKER = { warm: 0.35, shy: 0.06, proud: 0.12, cool: 0.25, sour: 0.4 };
const JUDGE_FUN = { warm: 0.45, shy: 0.15, proud: 0.1, cool: 0.3, sour: 0.5 };
export const judgeScore = (thing, quality, style) => (1 - (JUDGE_FUN[style] ?? 0.3)) * fitScore(thing, quality, style) + (JUDGE_FUN[style] ?? 0.3) * funScore(thing, quality, style);

function wrapText(x, text, maxW) {
  const words = text.split(' '), lines = [];
  let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (x.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  return lines;
}
function face(c) {
  return () => {
    const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const x = cv.getContext('2d'), green = c.kind === 'q';
    x.fillStyle = green ? '#5d9a3a' : '#c0392b'; rr(x, 2, 2, TW - 4, TH - 4, 18); x.fill();
    x.fillStyle = '#fbf8ef'; rr(x, 14, 14, TW - 28, TH - 28, 12); x.fill();
    x.fillStyle = green ? '#2f5a1a' : '#7a1a12'; x.textAlign = 'center'; x.textBaseline = 'middle';
    let size = green ? 56 : 44;
    x.font = `bold ${size}px Georgia, serif`;
    let ls = wrapText(x, c.w, TW - 50);
    while (ls.length > 4 && size > 26) { size -= 4; x.font = `bold ${size}px Georgia, serif`; ls = wrapText(x, c.w, TW - 50); }
    ls.forEach((l, i) => x.fillText(l, TW / 2, TH / 2 + (i - (ls.length - 1) / 2) * size * 1.1));
    x.font = 'italic 20px Georgia, serif'; x.fillStyle = '#888'; x.fillText(green ? 'quality' : 'thing', TW / 2, TH - 36);
    return cv;
  };
}
const back = (green) => () => {
  const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
  const x = cv.getContext('2d');
  x.fillStyle = green ? '#5d9a3a' : '#c0392b'; rr(x, 2, 2, TW - 4, TH - 4, 18); x.fill();
  x.strokeStyle = '#fbf8ef'; x.lineWidth = 8; rr(x, 22, 22, TW - 44, TH - 44, 12); x.stroke();
  x.fillStyle = '#fbf8ef'; x.font = 'bold 40px Georgia'; x.textAlign = 'center'; x.fillText('LIKENESS', TW / 2, TH / 2 + 14);
  return cv;
};

const L = {
  read: { warm: ['{q}! Ooh, {q}...', 'This one is... {q}!'], shy: ['Um... {q}.', 'It says... {q}.'], proud: ['{q}. Impress me.', 'The quality is {q}.'], cool: ['{q}.', 'Okay. {q}.'], sour: ['{q}. Make it good.', '{q}. Go.'] },
  mull: { warm: ['Ooh, these are good...', 'Hmm, hmm, hmm...'], shy: ['Oh, they\'re all nice...', 'This is hard...'], proud: ['Mediocre, all of them.', 'Hm.'], cool: ['Let me think.', 'Hm.'], sour: ['These are terrible.', 'Ugh. Fine.'] },
  pickIt: { warm: ['{t}! Definitely {t}!', 'I have to go with {t}!'], shy: ['I think... {t}?', '{t}... yes, {t}.'], proud: ['{t}. Obviously.', 'The winner is {t}.'], cool: ['{t}.', '{t}. Makes sense.'], sour: ['{t}. The rest were rubbish.', '{t}, I suppose.'] },
  whyFunny: { warm: ["It made me laugh! That's the rule now!", "{t}! I can't stop picturing it!"], shy: ['Sorry... it made me giggle.', "I know it's not really {q}, but... {t}!"], proud: ['Absurd. I approve.', 'Wrong, but magnificently wrong.'], cool: ["It's not {q}. It's funnier.", 'Points for nerve.'], sour: ['It is disgusting and I love it.', "Ha! {t}. Fine, it wins."] },
  why: { warm: ["Because {t} is SO {q}!", "Come on, what's more {q} than {t}?"], shy: ['It just feels... {q}.', "{t} is a bit {q}, isn't it?"], proud: ['If you have to ask, you would not understand.', 'Taste, officer. Taste.'], cool: ['It fits.', 'Simple.'], sour: ['Because I said so.', 'Do not argue with the judge.'] },
  mine: { warm: ['That was mine! Yes!', 'Ha! Mine!'], shy: ['Oh! That was mine...', 'Me... that was me!'], proud: ['Mine, of course.', 'Naturally, mine.'], cool: ['Mine.'], sour: ['Mine. Ha.'] },
  protest: { warm: ['What?! Mine was better!', 'No way! Rigged!'], shy: ['Oh... okay.', 'Mine was {t}...'], proud: ['An outrage. Mine was clearly better.', 'This judge has no taste.'], cool: ['Hm. Fair.'], sour: ['Unbelievable.', 'Rigged judge.'] },
  laugh: { warm: ['Ha! Who played {t}?!', 'Hahaha, {t}!'], shy: ['Hehe... {t}...', 'Pfft... {t}.'], proud: ['{t}? Really?', 'Someone thinks {t} is funny.'], cool: ['...{t}. Huh.'], sour: ['{t}. Who did that.'] },
};

export async function playLikeness(sc, T, players, B) {
  const me = players[0], n = players.length, GOAL = target(n);
  const CG = new CardTable(sc, { tX: T.x, tZ: T.z, top: T.top - 0.009, flip: 1 }, { key: 'likeQ', scale: 1.3, back: back(true) });
  const CR = new CardTable(sc, { tX: T.x, tZ: T.z, top: T.top - 0.009, flip: 1 }, { key: 'likeT', scale: 1.3, back: back(false) });
  const greens = shuffle(QUALITIES.map((q, i) => ({ ...q, kind: 'q', key: 'lq' + i }))).map((c) => ({ ...c, face: face(c) }));
  const reds = shuffle(THINGS.map((q, i) => ({ ...q, kind: 't', key: 'lt' + i }))).map((c) => ({ ...c, face: face(c) }));
  const gAt = T.at(-0.12, 0), rAt = T.at(0.12, 0);
  for (const c of greens) CG.make(c, gAt, null);
  for (const c of reds) CR.make(c, rAt, null);
  const gp = CG.pile(gAt, { mess: 0.05 }); gp.push(...greens);
  const rp = CR.pile(rAt, { mess: 0.05 }); rp.push(...reds);
  const H = players.map((p) => (p.me ? [] : CR.fan(p.ch)));
  CR.setHand(H[0]);
  const won = players.map(() => []);
  const fill = async () => {
    for (let k = 0; k < 7; k++) for (let i = 0; i < n; i++) {
      if (H[i].length >= 7 || !rp.cards.length) continue;
      H[i].push(rp.pop());
      if (players[i].me) CR.layoutHand(); else CR.layoutFan(players[i].ch);
      CR.swish(); await sleep(40);
    }
  };
  await sc.cam(null, T.mid.clone().lerp(me.seat.at(0, 0.1), 0.3), { secs: 0.8 });
  await fill();
  for (const p of players.slice(1)) sc.anim(p.ch, 'holdCards', 1, 9999);
  B.ev(players[1].ch, 'start', { force: true });
  let winner = null, hints = 0;
  for (let round = 0; round < 40 && !winner && gp.cards.length; round++) {
    const ji = (round + 1) % n, judge = players[ji];
    // the quality, turned up in front of the judge
    const q = gp.pop();
    const qAt = judge.seat.at(0, 0.3);
    CG.send(q, qAt, judge.seat.flatQ(true));
    // the officer reads it the right way up when judging; others' face them
    await sleep(500);
    if (judge.me) you(sc, `${q.w}!`); else line(sc, judge.ch, L.read, { q: q.w });
    await sc.cam(null, qAt.clone().lerp(T.mid, 0.5), { secs: 0.6 });
    await sleep(900);
    // everyone else plays a thing, face down, by the judge
    const played = [];
    const lay = (c, from) => { const k = played.length; played.push({ c, from }); CR.send(c, judge.seat.at(-0.2 + k * 0.1, 0.16 + (k % 2) * 0.02), judge.seat.flatQ(false, (Math.random() - 0.5) * 0.3)); CR.swish(); };
    const officerPlays = !judge.me ? (async () => {
      const c = await CR.pick(H[0], [], { hint: hints++ < 2 ? `Play the thing from your hand that's most "${q.w}" (or funniest): click it.` : `"${q.w}": play a card.` });
      H[0].splice(H[0].indexOf(c), 1); CR.layoutHand();
      lay(c, players[0]);
    })() : null;
    const ais = players.map(async (p, i) => {
      if (p.me || i === ji) return;
      await sleep(thinkTime(p.ch, 1400) + Math.random() * 1200);
      const jStyle = judge.me ? 'warm' : styleOf(judge.ch), st = styleOf(p.ch);
      const care = { shy: 1.6, warm: 1.4, proud: 0.9, cool: 0.8, sour: 1.2 }[st] || 1.2;
      // some play for the laugh (more so when the judge is one who laughs), the rest for the fit
      const joke = chance((JOKER[st] ?? 0.2) * (0.6 + (JUDGE_FUN[jStyle] ?? 0.3)));
      const best = H[i].map((c) => [c, joke ? funScore(c, q, st) : fitScore(c, q, jStyle, care * 2)]).sort((a, b) => b[1] - a[1])[0][0];
      if (joke && chance(0.4)) setTimeout(() => sc.anim(p.ch, 'giggle'), 400);
      H[i].splice(H[i].indexOf(best), 1); CR.layoutFan(p.ch);
      sc.anim(p.ch, 'playCard');
      lay(best, p);
    });
    await Promise.all([officerPlays, ...ais]);
    sc.hint('');
    await sleep(600);
    // shuffled, and turned over one by one, read out
    shuffle(played);
    if (!judge.me) sc.anim(judge.ch, 'reachOut', 1);
    for (let k = 0; k < played.length; k++) {
      const { c } = played[k];
      CR.send(c, judge.seat.at(-((played.length - 1) / 2) * 0.115 + k * 0.115, 0.2), judge.me ? me.seat.flatQ(true) : judge.seat.flatQ(true));
      if (judge.me) { /* the officer reads them */ } else { sc.say(judge.ch, c.w + '...'); }
      await sleep(judge.me ? 450 : 1500);
    }
    // a laugh at the oddest one
    const odd = played.map((x) => [x, fitScore(x.c, q, 'warm', 0)]).sort((a, b) => a[1] - b[1])[0][0];
    const laugher = players.find((p, i) => p.ch && i !== ji && odd.from !== p && chance(0.35));
    if (laugher) { chat(sc, laugher.ch, L.laugh, { t: odd.c.w }); sc.anim(laugher.ch, 'giggle'); await sleep(1400); }
    let choice;
    if (judge.me) {
      const v = await CR.pick(played.map((x) => x.c), [], { hint: `You're the judge: click the thing that's most "${q.w}".` });
      choice = played.find((x) => x.c === v);
      you(sc, `${v.w}!`);
    } else {
      if (chance(0.5)) chat(sc, judge.ch, L.mull);
      await sleep(thinkTime(judge.ch, 1800));
      choice = played.map((x) => [x, judgeScore(x.c, q, styleOf(judge.ch))]).sort((a, b) => b[1] - a[1])[0][0];
      CR.glow = new Set([choice.c]);
      CR.send(choice.c, choice.c.goal.p.clone().add(V(0, 0.02, 0)), choice.c.goal.q);
      line(sc, judge.ch, L.pickIt, { t: choice.c.w });
      await sleep(1600);
    }
    sc.hint('');
    const w = choice.from, wi = players.indexOf(w);
    await sleep(500);
    if (w.me) { you(sc, 'That was mine!'); audio.good(); B.watch(w, true, { chance: 0.4 }); }
    else { line(sc, w.ch, L.mine); sc.anim(w.ch, 'fistPump'); }
    // someone might protest, or the judge explains themselves
    const loser = played.find((x) => x !== choice && x.from.ch && chance(0.25));
    // (a pick that doesn't fit at all was for the laugh, and the judge says so)
    const why = choice.c.t.some((t) => q.t.includes(t)) ? L.why : L.whyFunny;
    if (loser) { await sleep(1300); line(sc, loser.from.ch, L.protest, { t: loser.c.w }); if (!judge.me && chance(0.6)) { await sleep(1500); line(sc, judge.ch, why, { t: choice.c.w, q: q.w.toLowerCase() }); } }
    else if (!judge.me && chance(why === L.whyFunny ? 0.8 : 0.3)) { await sleep(1300); chat(sc, judge.ch, why, { t: choice.c.w, q: q.w.toLowerCase() }); }
    // the quality card goes to the winner, the things are cleared away
    won[wi].push(q);
    CG.send(q, w.seat.at(0.2, 0.1 + won[wi].length * 0.004, won[wi].length * 0.002), w.seat.flatQ(true, (Math.random() - 0.5) * 0.4));
    await sleep(800);
    CR.glow = new Set();
    const off = T.at(0.3, 0.02);
    for (const x of played) CR.send(x.c, off.clone().add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04)), w.seat.flatQ(false, Math.random()));
    if (won[wi].length >= GOAL) winner = w;
    else if (won[wi].length === GOAL - 1) { if (w.me) { for (const p of players.slice(1)) if (B.ev(p.ch, 'playerNear', { chance: 0.4 })) break; } else B.ev(w.ch, 'nearWin', { chance: 0.5 }); }
    await sleep(700);
    await fill();
    await sleep(400);
  }
  sc.hint('');
  for (const p of players.slice(1)) sc.stopAnim(p.ch, 'holdCards');
  if (!winner) { const c = won.map((x) => x.length), m = Math.max(...c); if (c.filter((x) => x === m).length === 1) winner = players[c.indexOf(m)]; }
  if (winner?.me) audio.good();
  await sleep(800);
  await B.finale(winner);
  await sleep(1800);
  CG.dispose(); CR.dispose();
  void pick;
  return { winner, won: winner ? winner.me : null };
}
