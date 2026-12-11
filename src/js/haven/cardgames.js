// Card games played at a resident's kitchen table, with the Haven's own decks.
//  Standoff: two players flip their top cards and the higher one takes both. A tie is a standoff:
//            three cards face down, one up, winner takes the lot.
//  Scrounge: two players ask each other for a rank, "Scrounge!" means draw from the stock;
//            collect all four of a rank to make a set. Most sets wins.
//  Flare:    three or more players match the colour or symbol on the pile; Hold skips the next
//            player, Turn back reverses play, Supply drop makes the next player draw two, a Flare
//            names the colour and a Big flare does that and makes the next player draw four.
//            Call "Last light!" when you're down to your last card, or be caught and draw two.
// The Haven deck: Gears, Leaves, Drops and Flames; 2-10, Scout, Warden, Elder and Beacon (high).
import { el, sleep } from '../util.js';
import { audio } from '../audio.js';
import { dkb, bindDialog } from '../dialogKeys.js';

export const SUITS = [
  { id: 'gear', name: 'Gears', color: '#56626e' },
  { id: 'leaf', name: 'Leaves', color: '#3c7a38' },
  { id: 'drop', name: 'Drops', color: '#2e6caa' },
  { id: 'flame', name: 'Flames', color: '#c0432a' },
];
const FACE = { 11: ['S', 'Scout'], 12: ['W', 'Warden'], 13: ['E', 'Elder'], 14: ['B', 'Beacon'] };
const WORD = { 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten' };
export const rankLabel = (n) => FACE[n]?.[0] || String(n);
export const rankName = (n, plural = false) => { const w = FACE[n]?.[1] || WORD[n]; return plural ? (n === 6 ? 'sixes' : w + 's') : w; };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const haven = () => SUITS.flatMap((s) => Array.from({ length: 13 }, (_, i) => ({ suit: s.id, rank: i + 2 })));
const flip = () => audio.burst({ dur: 0.05, freq: 2600, type: 'highpass', gain: 0.14 });
const slap = () => audio.burst({ dur: 0.07, freq: 900, gain: 0.22 });

// ---- suit marks
let gearD = '';
for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, r = Math.floor((i + 1) / 2) % 2 ? 9.3 : 6.9; gearD += `${i ? 'L' : 'M'}${(10 + Math.cos(a) * r).toFixed(2)} ${(10 + Math.sin(a) * r).toFixed(2)}`; }
const ICON = {
  gear: `<path fill-rule="evenodd" d="${gearD}Z M12.8 10A2.8 2.8 0 1 0 7.2 10A2.8 2.8 0 1 0 12.8 10Z"/>`,
  leaf: '<path d="M10 1.5C16.5 5.5 16.5 14 10 18.5C3.5 14 3.5 5.5 10 1.5Z"/><path d="M10 4.5V18" stroke="#fff" stroke-width="1" opacity=".6"/>',
  drop: '<path d="M10 1.5C10 1.5 3.8 9.5 3.8 13.2A6.2 6.2 0 0 0 16.2 13.2C16.2 9.5 10 1.5 10 1.5Z"/>',
  flame: '<path d="M10 1C12 6 17 8 15.3 14C14.4 17.2 12.3 19 10 19C7 19 4.2 17 4.2 13.2C4.2 10 7 8.4 7 5C9 7 9.4 9 10 10.5C11.3 7.6 10.6 4.2 10 1Z"/>',
};
export const suitIcon = (suit, size = 18) => `<svg viewBox="0 0 20 20" width="${size}" height="${size}" fill="currentColor">${ICON[suit]}</svg>`;
export function suitCard(c, { small = false, onclick = null, dim = false } = {}) {
  const S = SUITS.find((s) => s.id === c.suit);
  const b = el(onclick ? 'button' : 'div', { class: 'cg-card' + (small ? ' small' : '') + (dim ? ' dim' : '') + (c.rank > 10 ? ' face' : ''), title: `${cap(rankName(c.rank))} of ${S.name}` });
  if (onclick) b.onclick = onclick;
  b.style.color = S.color;
  b.innerHTML = `<span class="cg-tl">${rankLabel(c.rank)}<br>${suitIcon(c.suit, 11)}</span><span class="cg-mid">${c.rank > 10 ? `<b>${rankLabel(c.rank)}</b>` : ''}${suitIcon(c.suit, c.rank > 10 ? 18 : 28)}</span><span class="cg-br">${rankLabel(c.rank)}</span>`;
  return b;
}
const back = (small = false) => el('div', { class: 'cg-card back' + (small ? ' small' : '') });

// a button press as a promise (re-armed each time it's awaited)
const press = (btn) => new Promise((res) => { btn.disabled = false; btn.onclick = () => { btn.disabled = true; res(); }; });

// ---- what people say over cards (by tone: shy / bold / gruff)
const L = {
  standoff: { shy: ['A— a standoff...', 'Oh no, a standoff!'], bold: ['Standoff! Here we go!', 'Ooh, standoff! Winner takes all!'], gruff: ['...Standoff.', '...Here we go.'] },
  bigWin: { shy: ['I got them all! Sorry!', 'Oh! I won that one!'], bold: ['Mine! All mine!', "Read 'em and weep."], gruff: ['...Mine.', '...Hm. Good.'] },
  bigLose: { shy: ['Aw... there go my cards.', "That's so many cards..."], bold: ['No! I had a Warden in there!', 'Unbelievable.'], gruff: ['...Tch.', '...Fine.'] },
  small: { shy: ['Hm...', 'Oh, okay.'], bold: ['Ha!', 'Come on, come on...'], gruff: ['...', 'Hm.'] },
  scrounge: { shy: ['Um... scrounge?', 'Sorry! Scrounge!'], bold: ['Scrounge! Ha!', 'Nope. Scrounge, officer.'], gruff: ['...Scrounge.', 'Go scrounge.'] },
  give: { shy: ['Oh... here.', "You knew, didn't you?"], bold: ['How did you know?!', 'Ugh. Take them.'], gruff: ['...Here.', '...Hmph.'] },
  got: { shy: ['Thank you!', 'Ehehe...'], bold: ['Hand them over!', 'Knew it!'], gruff: ['...Good.', '...Thanks.'] },
  lucky: { shy: ['Oh! I drew one!', 'Lucky...!'], bold: ['Ha! Straight from the stock!', 'The deck loves me.'], gruff: ['...Hm. Lucky.'] },
  set: { shy: ['A set! I made a set!', 'Four of them...!'], bold: ['Four of a kind. Beat that.', 'Another set for me!'], gruff: ['...Set.', '...That makes a set.'] },
  hit: { shy: ['Oh no...', 'Why me...'], bold: ['Seriously?!', "You'll pay for that!"], gruff: ['...Really.', '...Noted.'] },
  hitOther: { shy: ['Sorry!', 'S-sorry...'], bold: ['Ha! Take that!', 'Draw up, friend.'], gruff: ['...Draw.', '...Nothing personal.'] },
  last: { shy: ['L-last light!'], bold: ['Last light! Start sweating!', 'Last light!'], gruff: ['...Last light.'] },
  caughtYou: { shy: ["Um... you didn't say last light..."], bold: ['Ha! You forgot to call it! Draw two!'], gruff: ["...You didn't call it. Draw two."] },
  caught: { shy: ['Ah! I forgot...'], bold: ['Argh! Fine, fine!'], gruff: ['...Tch.'] },
  won: { shy: ['I— I won? Out of cards!'], bold: ["And that's the game!", "Out! I'm out!"], gruff: ['...Out.', '...Game.'] },
};
const line = (sc, ch, key) => sc.say(ch, pick(L[key][sc.tone(ch)] || L[key].shy));

// ================================================================================================
// Standoff
export async function playStandoff(sc) {
  const ch = sc.ch, name = sc.name(ch);
  const deck = shuffle(haven());
  const me = deck.slice(0, 26), them = deck.slice(26);
  const ROUNDS = 16;
  const head = el('div', { class: 'cg-head' });
  const mine = el('div', { class: 'cg-slot' }), theirs = el('div', { class: 'cg-slot' });
  const arena = el('div', { class: 'cg-arena' }, el('div', { class: 'cg-side' }, el('div', { class: 'cg-who' }, name), theirs), el('div', { class: 'cg-vs' }, 'vs'), el('div', { class: 'cg-side' }, el('div', { class: 'cg-who' }, 'You'), mine));
  const log = el('div', { class: 'cg-log' }, 'Flip your top card. The higher card takes both. Beacons are high.');
  const btn = dkb('moment', 'o1', el('button', { class: 'primary' }, 'Flip'));
  const box = el('div', { class: 'cg' }, head, arena, log, el('div', { class: 'row' }, btn));
  const m = sc.panel(box, 'Standoff');
  const show = (slot, cards, downs = 0) => slot.replaceChildren(...Array.from({ length: downs }, () => back(true)), ...cards.map((c) => suitCard(c)));
  const count = (round) => { head.innerHTML = `<span>${name}: <b>${them.length}</b> cards</span><span>Round ${round}/${ROUNDS}</span><span>You: <b>${me.length}</b> cards</span>`; };
  count(0);
  sc.anim(ch, 'holdCards', 1, 999);
  for (let round = 1; round <= ROUNDS && me.length && them.length; round++) {
    btn.firstChild.textContent = 'Flip';
    await press(btn);
    const pile = [];
    let a = me.shift(), b = them.shift(), downs = 0;
    pile.push(a, b);
    flip(); sc.anim(ch, 'playCard');
    show(mine, [a]); show(theirs, [b]);
    while (a.rank === b.rank) {
      log.textContent = `${cap(rankName(a.rank))} and ${rankName(b.rank)}: standoff! Three down, one up.`;
      line(sc, ch, 'standoff'); sc.flash(ch, 'surprised', 0.6);
      const n = Math.min(3, me.length - 1, them.length - 1);
      if (n < 0) break; // someone's out of cards: the rest decide it
      pile.push(...me.splice(0, n), ...them.splice(0, n));
      downs += n;
      btn.firstChild.textContent = 'Break the standoff';
      await press(btn);
      a = me.shift(); b = them.shift();
      if (!a || !b) break;
      pile.push(a, b);
      flip(); sc.anim(ch, 'playCard');
      show(mine, [a], downs); show(theirs, [b], downs);
    }
    const iWin = !b || (a && a.rank > b.rank);
    (iWin ? me : them).push(...shuffle(pile));
    slap();
    if (a && b) log.textContent = iWin ? `Your ${rankName(a.rank)} beats ${sc.their(ch)} ${rankName(b.rank)}. You take ${pile.length}.` : `${sc.their(ch, true)} ${rankName(b.rank)} beats your ${rankName(a.rank)}. ${name} takes ${pile.length}.`;
    if (pile.length > 2) { line(sc, ch, iWin ? 'bigLose' : 'bigWin'); sc.anim(ch, iWin ? 'facepalm' : 'cheer'); sc.flash(ch, iWin ? 'sad' : 'happy', 0.8); }
    else if (Math.random() < 0.25) { line(sc, ch, 'small'); sc.anim(ch, iWin ? 'shrug' : 'giggle'); }
    count(round);
    await sleep(500);
  }
  sc.stopAnim(ch, 'holdCards');
  m.close();
  return { won: me.length === them.length ? null : me.length > them.length, score: `${me.length}–${them.length}` };
}

// ================================================================================================
// Scrounge
export async function playScrounge(sc) {
  const ch = sc.ch, name = sc.name(ch);
  const stock = shuffle(haven());
  const me = stock.splice(0, 7), them = stock.splice(0, 7);
  const sets = { me: [], them: [] };
  const asked = new Set(); // ranks the officer has asked for (so holds)
  const opp = el('div', { class: 'cg-opp' }), mid = el('div', { class: 'cg-mid-row' }), hand = el('div', { class: 'cg-hand' }), mySets = el('div', { class: 'cg-sets' });
  const log = el('div', { class: 'cg-log' });
  const say = (t) => { log.textContent = t; };
  const btn = dkb('moment', 'o1', el('button', { class: 'primary', disabled: true }, '…'));
  const box = el('div', { class: 'cg' }, opp, mid, log, el('div', { class: 'cg-label' }, 'Your hand'), hand, mySets, el('div', { class: 'row' }, btn));
  const m = sc.panel(box, 'Scrounge');
  let picking = null;
  const render = () => {
    opp.replaceChildren(el('div', { class: 'cg-who' }, `${name} · ${them.length} cards`), el('div', { class: 'cg-fan' }, ...them.map(() => back(true))), el('div', { class: 'cg-sets' }, ...sets.them.map((r) => el('span', { class: 'cg-set' }, rankLabel(r)))));
    mid.replaceChildren(el('div', { class: 'cg-stock' }, stock.length ? back() : el('div', { class: 'cg-card empty' }), el('small', {}, `Stock: ${stock.length}`)));
    me.sort((x, y) => x.rank - y.rank || x.suit.localeCompare(y.suit));
    hand.replaceChildren(...me.map((c) => suitCard(c, { onclick: picking ? () => picking(c.rank) : null, dim: !picking })));
    mySets.replaceChildren(...(sets.me.length ? [el('span', { class: 'muted' }, 'Your sets: ')] : []), ...sets.me.map((r) => el('span', { class: 'cg-set' }, rankLabel(r))));
  };
  const collect = (h, who) => {
    const made = [];
    for (let r = 2; r <= 14; r++) if (h.filter((c) => c.rank === r).length === 4) { for (let i = h.length - 1; i >= 0; i--) if (h[i].rank === r) h.splice(i, 1); sets[who].push(r); made.push(r); }
    return made;
  };
  collect(me, 'me'); collect(them, 'them');
  let turn = 'me';
  while (sets.me.length + sets.them.length < 13) {
    if (turn === 'me') {
      if (!me.length) { if (stock.length) me.push(stock.pop()); else { turn = 'them'; if (!them.length) break; continue; } }
      const rank = await new Promise((res) => { picking = (r) => { picking = null; res(r); }; say('Your turn: pick a card to ask for that rank.'); render(); });
      render();
      asked.add(rank);
      say(`You: "Any ${rankName(rank, true)}?"`);
      await sleep(500);
      const got = them.filter((c) => c.rank === rank);
      if (got.length) {
        for (const c of got) them.splice(them.indexOf(c), 1);
        me.push(...got);
        line(sc, ch, 'give'); sc.anim(ch, got.length > 1 ? 'sigh' : 'shrug'); slap();
        say(`${name} hands over ${got.length} ${rankName(rank, got.length > 1)}. Go again.`);
      } else {
        const d = line(sc, ch, 'scrounge'); sc.anim(ch, 'giggle');
        await sleep(Math.min(1800, d * 1000 + 200));
        const c = stock.pop();
        if (c) { me.push(c); flip(); say(`You draw a ${rankName(c.rank)} of ${SUITS.find((s) => s.id === c.suit).name}.${c.rank === rank ? ' Lucky draw: go again.' : ''}`); }
        if (!c || c.rank !== rank) turn = 'them';
      }
      const made = collect(me, 'me');
      if (made.length) { say(`You make a set of ${rankName(made[0], true)}!`); audio.good(); if (Math.random() < 0.5) { sc.anim(ch, 'clap'); } }
      render();
      await sleep(700);
    } else {
      if (!them.length) { if (stock.length) them.push(stock.pop()); else { turn = 'me'; if (!me.length) break; continue; } }
      render();
      await sleep(900);
      // ask for something the officer's shown they hold, else what they hold most of
      const held = [...new Set(them.map((c) => c.rank))];
      const known = held.filter((r) => asked.has(r));
      const rank = known.length && Math.random() < 0.8 ? pick(known) : held.sort((x, y) => them.filter((c) => c.rank === y).length - them.filter((c) => c.rank === x).length || Math.random() - 0.5)[0];
      const d = sc.say(ch, `Got any ${rankName(rank, true)}?`);
      sc.anim(ch, 'tapChin');
      say(`${name}: "Got any ${rankName(rank, true)}?"`);
      await sleep(Math.min(1500, d * 1000));
      const mineOf = me.filter((c) => c.rank === rank);
      btn.firstChild.textContent = mineOf.length ? `Hand over your ${rankName(rank, mineOf.length > 1)}` : '"Scrounge!"';
      await press(btn);
      btn.firstChild.textContent = '…';
      if (mineOf.length) {
        for (const c of mineOf) me.splice(me.indexOf(c), 1);
        them.push(...mineOf);
        asked.delete(rank);
        line(sc, ch, 'got'); sc.flash(ch, 'happy', 0.7); sc.anim(ch, 'bounce'); slap();
        say(`You hand over ${mineOf.length}. ${name} goes again.`);
      } else {
        const c = stock.pop();
        if (c) { them.push(c); flip(); sc.anim(ch, 'playCard'); }
        if (c && c.rank === rank) { line(sc, ch, 'lucky'); sc.flash(ch, 'happy', 0.8); say(`${name} draws the one ${sc.they(ch)} wanted, and goes again.`); }
        else { say(`${name} draws from the stock. Your turn.`); turn = 'me'; }
      }
      const made = collect(them, 'them');
      if (made.length) { line(sc, ch, 'set'); sc.anim(ch, 'cheer'); say(`${name} makes a set of ${rankName(made[0], true)}.`); }
      render();
      await sleep(700);
    }
  }
  m.close();
  return { won: sets.me.length === sets.them.length ? null : sets.me.length > sets.them.length, score: `${sets.me.length}–${sets.them.length} sets` };
}

// ================================================================================================
// Flare
export const FLARE = [
  { id: 'rust', name: 'Rust', c: '#b4532a' },
  { id: 'moss', name: 'Moss', c: '#5d8a38' },
  { id: 'sky', name: 'Sky', c: '#3d84c2' },
  { id: 'ember', name: 'Ember', c: '#d69a1c' },
];
const KIND = { hold: ['⦸', 'Hold'], turn: ['⇄', 'Turn back'], drop2: ['+2', 'Supply drop'], flare: ['✸', 'Flare'], big: ['+4', 'Big flare'] };
const flareName = (c) => c.kind === 'num' ? `${FLARE.find((f) => f.id === c.color).name} ${c.n}` : c.color && c.kind !== 'flare' && c.kind !== 'big' ? `${FLARE.find((f) => f.id === c.color).name} ${KIND[c.kind][1]}` : KIND[c.kind][1];
export function flareCard(c, { small = false, onclick = null, dim = false, hot = false } = {}) {
  const col = c.color ? FLARE.find((f) => f.id === c.color).c : null;
  const b = el(onclick ? 'button' : 'div', { class: 'fl-card' + (small ? ' small' : '') + (dim ? ' dim' : '') + (hot ? ' hot' : '') + (!c.color || c.wild ? ' wild' : ''), title: flareName(c) });
  if (onclick) b.onclick = onclick;
  if (col && !c.wild) b.style.background = col;
  const sym = c.kind === 'num' ? String(c.n) : KIND[c.kind][0];
  b.innerHTML = `<span class="fl-c">${sym}</span><span class="fl-oval">${sym}</span><span class="fl-c br">${sym}</span>`;
  if (c.wild && c.color) b.style.boxShadow = `inset 0 0 0 4px ${FLARE.find((f) => f.id === c.color).c}`;
  return b;
}
function flareDeck() {
  const d = [];
  for (const f of FLARE) {
    d.push({ color: f.id, kind: 'num', n: 0 });
    for (let n = 1; n <= 9; n++) d.push({ color: f.id, kind: 'num', n }, { color: f.id, kind: 'num', n });
    for (const k of ['hold', 'turn', 'drop2']) d.push({ color: f.id, kind: k }, { color: f.id, kind: k });
  }
  for (let i = 0; i < 4; i++) d.push({ color: null, kind: 'flare', wild: true }, { color: null, kind: 'big', wild: true });
  return shuffle(d);
}
const fits = (c, top, cur) => c.kind === 'flare' || c.kind === 'big' || c.color === cur || (c.kind === 'num' ? top.kind === 'num' && c.n === top.n : c.kind === top.kind);

// chars: the other players (characters) in seating order after the officer
export async function playFlare(sc, chars) {
  let draw = flareDeck();
  const pile = [];
  const P = [{ me: true, name: 'You', hand: [] }, ...chars.map((ch) => ({ ch, name: sc.name(ch), hand: [] }))];
  for (let k = 0; k < 7; k++) for (const p of P) p.hand.push(draw.pop());
  let top = draw.pop();
  while (top.kind !== 'num') { draw.unshift(top); top = draw.pop(); }
  pile.push(top);
  let cur = top.color, dir = 1, i = 0, called = false;
  const take = (p, n) => { const got = []; for (let k = 0; k < n; k++) { if (!draw.length) { const t = pile.pop(); draw = shuffle(pile.splice(0).map((c) => (c.wild ? { ...c, color: null } : c))); pile.push(t); } const c = draw.pop(); if (c) { p.hand.push(c); got.push(c); } } return got; };

  const opps = el('div', { class: 'fl-opps' }), table = el('div', { class: 'fl-table' }), hand = el('div', { class: 'cg-hand fl-hand' });
  const log = el('div', { class: 'cg-log' });
  const drawBtn = dkb('moment', 'o1', el('button', {}, 'Draw'));
  const lastBtn = dkb('moment', 'o2', el('button', { class: 'fl-last' }, 'Last light!'));
  const catchBtn = dkb('moment', 'o3', el('button', { class: 'fl-catch', style: { display: 'none' } }, 'Catch them!'));
  const pickRow = el('div', { class: 'row fl-pick', style: { display: 'none' } });
  const box = el('div', { class: 'cg fl' }, opps, table, log, pickRow, el('div', { class: 'cg-label' }, 'Your hand'), hand, el('div', { class: 'row' }, drawBtn, lastBtn, catchBtn));
  const m = sc.panel(box, 'Flare');
  let onPlay = null;
  const say = (t) => { log.textContent = t; };
  const render = () => {
    const me = P[0];
    opps.replaceChildren(...P.slice(1).map((p, k) => el('div', { class: 'fl-opp' + (P[i] === p ? ' turn' : '') }, el('div', { class: 'cg-who' }, `${p.name} · ${p.hand.length}${p.hand.length === 1 ? ' · last light' : ''}`), el('div', { class: 'cg-fan' }, ...p.hand.slice(0, 12).map(() => el('div', { class: 'fl-card back small' }))))));
    const curC = FLARE.find((f) => f.id === cur);
    table.replaceChildren(el('div', { class: 'cg-stock' }, el('div', { class: 'fl-card back' }), el('small', {}, `${draw.length} left`)), flareCard(pile[pile.length - 1]), el('div', { class: 'fl-cur' }, el('span', { class: 'fl-dot', style: { background: curC.c } }), curC.name, el('br'), el('small', {}, dir > 0 ? 'play passes left ↻' : 'play passes right ↺')));
    const mine = P[i] === me && onPlay;
    hand.replaceChildren(...me.hand.map((c, k) => { const ok = mine && fits(c, pile[pile.length - 1], cur); return flareCard(c, { onclick: ok ? () => onPlay(k) : null, dim: mine && !ok, hot: ok }); }));
    drawBtn.disabled = !mine;
    lastBtn.disabled = !(mine && me.hand.length === 2 && !called);
    lastBtn.classList.toggle('on', called);
  };
  lastBtn.onclick = () => { called = true; say('You call "Last light!"'); audio.button(); render(); };
  const chooseColour = (p) => {
    if (!p.me) {
      const n = Object.fromEntries(FLARE.map((f) => [f.id, p.hand.filter((c) => c.color === f.id).length]));
      return Promise.resolve(FLARE.map((f) => f.id).sort((a, b) => n[b] - n[a] || Math.random() - 0.5)[0]);
    }
    return new Promise((res) => {
      pickRow.style.display = '';
      pickRow.replaceChildren(el('span', { class: 'muted' }, 'Name the colour: '), ...FLARE.map((f, k) => dkb('moment', 'o' + (k + 1), el('button', { style: { background: f.c, color: '#fff' }, onclick: () => { pickRow.style.display = 'none'; res(f.id); } }, f.name))));
    });
  };
  const aiPick = (p, next) => {
    const t = pile[pile.length - 1];
    const ok = p.hand.filter((c) => fits(c, t, cur));
    if (!ok.length) return null;
    const plain = ok.filter((c) => !c.wild), act = plain.filter((c) => c.kind !== 'num');
    if (next.hand.length <= 2 && (act.length || ok.some((c) => c.kind === 'big'))) return act[0] || ok.find((c) => c.kind === 'big');
    if (plain.length) return plain.sort((a, b) => (b.kind !== 'num') - (a.kind !== 'num') || Math.random() - 0.5)[Math.random() < 0.7 ? plain.length - 1 : 0];
    return ok.find((c) => c.kind === 'flare') || ok[0];
  };
  let winner = null;
  for (let guard = 0; guard < 400 && !winner; guard++) {
    const p = P[i], next = P[(i + dir + P.length) % P.length];
    render();
    let card = null;
    if (p.me) {
      say('Your turn: play a card that matches the colour or symbol, or draw.');
      const k = await new Promise((res) => { onPlay = res; drawBtn.onclick = () => res(-1); render(); });
      onPlay = null;
      if (k >= 0) card = p.hand.splice(k, 1)[0];
      else {
        const [c] = take(p, 1);
        flip();
        if (c && fits(c, pile[pile.length - 1], cur)) {
          say(`You draw ${flareName(c)}. It fits.`);
          const play = await new Promise((res) => { pickRow.style.display = ''; pickRow.replaceChildren(dkb('moment', 'o1', el('button', { class: 'primary', onclick: () => res(true) }, 'Play it')), dkb('moment', 'o2', el('button', { onclick: () => res(false) }, 'Keep it'))); render(); drawBtn.disabled = true; });
          pickRow.style.display = 'none';
          if (play) card = p.hand.splice(p.hand.indexOf(c), 1)[0];
        } else say(c ? `You draw ${flareName(c)}.` : 'Nothing left to draw.');
      }
    } else {
      await sleep(900 + Math.random() * 700);
      card = aiPick(p, next);
      if (card) p.hand.splice(p.hand.indexOf(card), 1);
      else {
        const [c] = take(p, 1);
        flip();
        say(`${p.name} draws.`);
        if (Math.random() < 0.3) sc.anim(p.ch, 'scratchHead');
        if (c && fits(c, pile[pile.length - 1], cur)) { await sleep(600); card = p.hand.splice(p.hand.indexOf(c), 1)[0]; }
      }
    }
    let skip = false;
    if (card) {
      if (p.ch) sc.anim(p.ch, 'playCard');
      slap();
      if (card.wild) { card = { ...card }; render(); card.color = await chooseColour(p); }
      pile.push(card);
      cur = card.color;
      const who = p.me ? 'You play' : `${p.name} plays`;
      let note = `${who} ${flareName(card)}${card.wild ? ` and name ${FLARE.find((f) => f.id === cur).name}` : ''}.`;
      if (card.kind === 'hold') { skip = true; note += ` ${next.me ? 'You are' : next.name + ' is'} held.`; }
      if (card.kind === 'turn') { dir = -dir; if (P.length === 2) skip = true; note += ' Play turns back.'; }
      if (card.kind === 'drop2' || card.kind === 'big') {
        const n = card.kind === 'big' ? 4 : 2;
        take(next, n); skip = true;
        note += ` ${next.me ? 'You draw' : next.name + ' draws'} ${n}.`;
        if (next.ch) { line(sc, next.ch, 'hit'); sc.anim(next.ch, n > 2 ? 'throwHandsUp' : 'facepalm'); sc.flash(next.ch, 'angry', 0.6); }
        else if (p.ch && Math.random() < 0.6) line(sc, p.ch, 'hitOther');
      }
      say(note);
      // last light
      if (p.hand.length === 1) {
        if (p.me) {
          if (!called) {
            const catcher = P.slice(1).find(() => Math.random() < 0.75);
            if (catcher) { render(); await sleep(900); line(sc, catcher.ch, 'caughtYou'); sc.anim(catcher.ch, 'pointAt'); take(p, 2); say(`${catcher.name} catches you without a "Last light!": draw two.`); }
          }
        } else if (Math.random() < 0.8) { line(sc, p.ch, 'last'); sc.flash(p.ch, 'happy', 0.6); }
        else {
          // they forgot: a moment to catch them out
          render();
          catchBtn.style.display = '';
          const caught = await Promise.race([press(catchBtn).then(() => true), sleep(2600).then(() => false)]);
          catchBtn.style.display = 'none';
          if (caught) { take(p, 2); line(sc, p.ch, 'caught'); sc.anim(p.ch, 'facepalm'); say(`You catch ${p.name} without a "Last light!": ${sc.they(p.ch)} draw${sc.they(p.ch) === 'they' ? '' : 's'} two.`); }
        }
      }
      if (!p.hand.length) winner = p;
    }
    if (p.me) called = false;
    render();
    await sleep(350);
    i = (i + dir * (skip ? 2 : 1) + P.length * 4) % P.length;
  }
  if (winner && !winner.me) { line(sc, winner.ch, 'won'); sc.anim(winner.ch, 'cheer'); sc.flash(winner.ch, 'happy', 1); }
  say(winner ? (winner.me ? 'You play your last card. You win!' : `${winner.name} is out of cards and wins.`) : 'The deck is worn out. Call it a draw.');
  await sleep(1600);
  m.close();
  return { won: winner ? !!winner.me : null, winner: winner?.ch || null };
}
void bindDialog;
