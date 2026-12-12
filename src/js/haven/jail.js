// The Haven's holding cells. Residents the officer turns in are locked up here rather than vanishing;
// they can be visited, talked to and, over days, rehabilitated until they can be let back out.
// The rehabilitation the officer sees is what the inmate shows: the sincere change for real, the
// manipulative put on a good show (the guard's ledger hints at the difference) and may slip back
// into old habits once they're out. Visitors denied at the gate can also beg to be locked up here
// rather than face the wasteland; they're held as refugees until trusted enough to live inside.
import * as THREE from 'three';
import { Place, signTex } from './place.js';
import { RNG, el, sexed } from '../util.js';
import { audio } from '../audio.js';
import { drawCardFront } from '../idcard.js';
import { sincerityOf, openCase, caseThing } from './cases.js';
import { heartsHTML } from './hangout.js';
import { jailGreet, jailHolding, jailRemorse, jailGift, jailEncourage, jailLecture, jailRelease, jailNotYet, jailBye, jailRefuge, jailMood } from '../speech/jail.js';

const nameOf = (r) => `${r.spec.card.first} ${r.spec.card.last}`;
const clamp100 = (v) => Math.max(0, Math.min(100, v));
const GIFT_COST = 5;
// days that must be served before release is possible, whatever the progress
const MIN_DAYS = { arrested: 4, refuge: 2 };

export const isInmate = (r) => !!r && (r.gone === 'arrested' || r.gone === 'held') && !(r.jail && r.jail.out != null);
export const inmatesOf = (game) => (game.residents || []).filter(isInmate);

// lock someone up (or pick up the record of someone arrested before the cells existed)
export function imprison(r, { kind = 'arrested', day = 0, crime = 'other', thing = null, victim = null } = {}) {
  r.sincere ??= sincerityOf(r);
  r.gone = kind === 'refuge' ? 'held' : 'arrested';
  r.goneDay = day;
  r.jail = { kind, since: day, crime, thing, victim, reform: kind === 'refuge' ? 25 : 0, real: kind === 'refuge' ? 40 : 0, mood: kind === 'refuge' ? 65 : 40, visits: 0, lastVisit: null, done: {}, out: null };
  return r.jail;
}
export function jailOf(r, game) {
  if (r.jail) return r.jail;
  const c = (game.cases || []).filter((x) => x.suspect === r.id && x.status === 'solved').at(-1);
  return imprison(r, { kind: 'arrested', day: r.goneDay ?? game.day ?? 0, crime: c?.kind || 'other', thing: c ? caseThing(c) : null, victim: c?.victim || null });
}

const news = (game, day, text, kind = '') => (game.havenNews ||= []).push({ day, text, kind });

// a day passes in the cells (and for those let out on trust)
export function jailDaily(game, day, rng) {
  for (const r of game.residents || []) {
    if (isInmate(r)) {
      const j = jailOf(r, game);
      if (day <= j.since) continue;
      const visited = j.lastVisit === day - 1 || j.lastVisit === day;
      j.mood = clamp100(j.mood + (visited ? 2 : -6) + (r.spec.personality === 'energetic' || r.spec.personality === 'hothead' ? -2 : 0));
      // time does some of the work; a will to change does more
      j.reform = clamp100(j.reform + (j.mood >= 50 ? 2 : 1) + (j.kind === 'refuge' ? 2 : 0));
      j.real = clamp100(j.real + (r.sincere ? 2 : 0) + (j.kind === 'refuge' ? 2 : 0));
      if (j.mood <= 12 && !j.lowNews) { j.lowNews = day; news(game, day, `The guard at the cells says ${nameOf(r)} has stopped eating. Nobody's been to visit.`, 'bad'); }
      if (j.mood > 30) j.lowNews = null;
      continue;
    }
    // out on trust: those who changed stay out of trouble; the ones who put on a show slip back
    const p = r.parole;
    if (p && !p.settled && !r.gone && day >= p.day + 3 + (rng.next() < 0.5 ? 1 : 0)) {
      p.settled = day;
      if (p.genuine) { news(game, day, `${nameOf(r)} has kept out of trouble since leaving the cells. The Watch is satisfied.`, 'ok'); continue; }
      const kind = p.crime === 'other' ? 'smuggling' : p.crime;
      const extra = kind === 'smuggling' ? { thing: p.thing || 'contraband', things: [...(r.flags.contraband?.length ? r.flags.contraband : ['contraband'])], relapse: true } : { relapse: true };
      if (kind === 'smuggling' && !r.flags.contraband?.length) r.flags.contraband = extra.things;
      const c = openCase(game, kind, r, day, extra);
      if (!c) continue;
      c.desc = [`${nameOf(r)}, again`, ...c.desc]; c.clues = [c.desc[0]]; c.need = 1;
      if (kind === 'violence') {
        const pool = (game.residents || []).filter((o) => o !== r && !o.gone && !(o.away > day));
        if (pool.length) { const v = rng.pick(pool); v.hurt = day; c.victim = v.id; if (!v.memories.includes('attacked')) v.memories.push('attacked'); }
      }
      news(game, day, kind === 'smuggling' ? `${(c.thing || 'contraband').replace(/^./, (x) => x.toUpperCase())} is changing hands again, and people are saying ${nameOf(r)} is back at it.` : kind === 'violence' ? `Someone was attacked again. Witnesses say it looked like ${nameOf(r)}, barely out of the cells.` : `${nameOf(r)}'s new papers don't add up either. The records office has reopened the file.`, 'bad');
    }
  }
}

// what the officer sees on the cell door: progress and how they're holding up
export function progressOf(r) {
  const j = r.jail;
  return { reform: Math.round(j.reform), mood: jailMood(j), label: j.kind === 'refuge' ? 'Trust' : 'Rehabilitation' };
}
const bar = (v) => `${'▮'.repeat(Math.round(v / 10))}${'▯'.repeat(10 - Math.round(v / 10))} ${Math.round(v)}%`;
const MOOD_TEXT = { low: 'struggling', ok: 'getting by', good: 'in good spirits' };

// the guard's notes: what the inmate is like when the officer isn't there (a hint at sincerity)
function ledgerText(r, day) {
  const j = r.jail, served = day - j.since;
  const rng = new RNG(((r.spec.seed || 1) ^ day * 131) >>> 0);
  const out = [`Held since day ${j.since} (${served} day${served === 1 ? '' : 's'}). ${j.kind === 'refuge' ? 'Not charged: asked to be held, turned away at the gate.' : `Charge: ${({ smuggling: `smuggling ${j.thing || 'contraband'}`, impostor: 'false papers', violence: 'assault' })[j.crime] || 'unspecified'}.`}`];
  out.push(`Visits from you: ${j.visits || 0}.`);
  if ((j.visits || 0) < 2 && j.kind !== 'refuge') out.push(rng.pick(['Keeps to the bunk. Hard to read yet.', 'Quiet so far. Too early to say.']));
  else if (j.kind === 'refuge') out.push(rng.pick(['Sleeps a lot. First proper sleep in weeks, by the look of it.', 'Jumps at noises from outside. Calmer every day.', 'Asks about the Haven constantly. Wants to be useful.']));
  else if (r.sincere) out.push(rng.pick(['Same in the dark as in daylight: quiet, sorry, keeps the cell clean.', 'Asked me for paper to write an apology. Didn\'t ask me to deliver it.', 'Polite to the night guard too. That\'s the real test.']));
  else out.push(rng.pick(['All smiles when you visit. Different story when you\'ve gone.', 'Asked me twice how long until your next visit. Rehearses, I think.', 'Called me a few things after you left last time. Charming to you, though.']));
  return out;
}

// ------------------------------------------------------------------------------------------------
// the cell: a corridor for the visitor, bars, and a bare room behind them
export function buildCell(scene, r, dayKey = 0) {
  const P = new Place(scene);
  const rng = new RNG(((r.spec.seed || 1) * 1597334677 ^ 0x7e11) >>> 0);
  P.id = 'cell:' + r.id;
  P.indoor = true;
  P.cell = r;
  P.looks = [];
  const W = 4.4, H = 2.8, back = -3.3, front = 2.8;
  const concrete = P.mat('cellwall', 'concrete', [2, 1], { color: 0x9d9a92 });
  const floorMat = P.mat('cellfloor', 'concrete', [3, 3], { color: 0x6e6b66 });
  const iron = P.std({ color: 0x2c2f33, metalness: 0.75, roughness: 0.4 });
  const wood = P.mat('cellwood', 'wood', [1, 1], { color: 0x6a4e36 });
  const cloth = (c) => P.std({ color: c, roughness: 0.95 });
  const D = front - back;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.z = (front + back) / 2; floor.receiveShadow = true; P.group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), P.std({ color: 0x8a8780, roughness: 0.95 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (front + back) / 2); P.group.add(ceil);
  P.wall(-W / 2, back, W / 2, back, H, concrete);
  P.wall(-W / 2, back, -W / 2, front, H, concrete);
  P.wall(W / 2, back, W / 2, front, H, concrete);
  P.wall(-W / 2, front, -0.6, front, H, concrete);
  P.wall(0.6, front, W / 2, front, H, concrete);
  P.box(1.2, H - 2.2, 0.25, concrete, 0, 2.2 + (H - 2.2) / 2, front);
  const door = P.box(1.0, 2.15, 0.08, P.std({ color: 0x3a3f44, metalness: 0.6, roughness: 0.5 }), 0, 1.08, front + 0.02);
  P.exit(door, 'Leave the cells', 'square');
  P.spawn = { pos: new THREE.Vector3(0, 0, front - 0.8), yaw: 0 };
  P.arrive = { square: P.spawn };

  // the bars, floor to ceiling, with a locked door in them
  for (let x = -W / 2 + 0.12; x < W / 2 - 0.05; x += 0.14) P.cyl(0.016, 0.016, H, iron, x, H / 2, 0, { seg: 6 });
  for (const y of [0.05, 1.1, H - 0.06]) P.box(W, 0.05, 0.05, iron, 0, y, 0, { cast: false });
  P.box(0.06, 2.1, 0.08, iron, -0.55, 1.05, 0.03); P.box(0.06, 2.1, 0.08, iron, 0.55, 1.05, 0.03);
  const lock = P.box(0.14, 0.2, 0.1, P.std({ color: 0x5a4a2a, metalness: 0.8, roughness: 0.35 }), 0.45, 1.05, 0.08);
  P.colliders.push([-W / 2, W / 2, -0.08, 0.08]);

  // inside: a bunk, a bucket and a basin, a slit of a window
  const bunkX = -W / 2 + 0.45, bunkZ = back + 1.25;
  P.box(0.8, 0.42, 2.0, wood, bunkX, 0.21, bunkZ, { collide: true });
  const mattress = P.box(0.76, 0.1, 1.94, cloth(rng.pick([0x6a6a5a, 0x5a5e66, 0x7a6e5a])), bunkX, 0.47, bunkZ);
  P.box(0.7, 0.06, 1.0, cloth(rng.pick([0x4a5a6a, 0x6a4a3a, 0x5a6a4a])), bunkX, 0.54, bunkZ + 0.4, { ry: rng.float(-0.15, 0.15) });
  P.box(0.4, 0.1, 0.3, cloth(0xd8d4c8), bunkX, 0.56, bunkZ - 0.75);
  P.spots.push({ pos: new THREE.Vector3(bunkX + 0.34, 0, bunkZ + 0.25), yaw: Math.PI / 2, pose: 'sit', seatH: 0.52, tag: 'bunk' });
  P.spot(0.7, -0.6, 0, 'stand', { tag: 'bars' });
  P.cyl(0.17, 0.15, 0.34, P.std({ color: 0x6a6e70, metalness: 0.5, roughness: 0.5 }), W / 2 - 0.35, 0.17, back + 0.4, { seg: 14, collide: true });
  P.box(0.45, 0.1, 0.32, P.std({ color: 0xc8c8c0, roughness: 0.3 }), W / 2 - 0.3, 0.85, back + 1.3, { ry: Math.PI / 2 });
  P.box(0.5, 0.32, 0.06, P.windowMat(false), 0.6, 2.25, back + 0.14, { cast: false });
  for (let i = -2; i <= 2; i++) P.box(0.02, 0.32, 0.03, iron, 0.6 + i * 0.1, 2.25, back + 0.18, { cast: false });
  // tally marks scratched on the wall by the bunk, one for every day served
  const served = r.jail ? Math.max(0, dayKey - r.jail.since) : 0;
  const scratch = P.std({ color: 0xd8d4cc, roughness: 1 });
  for (let i = 0; i < Math.min(served, 40); i++) {
    const grp = Math.floor(i / 5), k = i % 5;
    const x0 = back + 0.6 + grp * 0.2;
    if (k < 4) P.box(0.005, 0.12, 0.012, scratch, -W / 2 + 0.13, 1.25, x0 + k * 0.03, { cast: false });
    else { const m = P.box(0.005, 0.15, 0.012, scratch, -W / 2 + 0.13, 1.25, x0 + 0.045, { cast: false }); m.rotation.x = 1.0; }
  }
  // something of their own: refugees brought nothing, the others were allowed a little
  const own = P.box(0.18, 0.04, 0.24, P.std({ color: 0xe8e0c8, roughness: 0.9 }), bunkX, 0.53, bunkZ - 0.35, { ry: 0.3, cast: false });
  P.looks.push({ mesh: own, title: r.jail?.kind === 'refuge' ? 'A scrap of map' : 'Letters', text: r.jail?.kind === 'refuge' ? `A hand-drawn map of the road ${r.spec.card.first} came in on, with the last stretch scribbled out hard enough to tear the paper.` : r.sincere ? `Pages of an unfinished letter. Every attempt starts "I'm sorry" and gets no further than a few lines before it's crossed out.` : `A letter addressed to the Council, asking for early release. Neatly written, very flattering about you, and not a word about what ${sexed('{they}', r.spec.sex)} did.` });

  // the visitor's side: a stool, the guard's ledger, a lamp
  P.box(0.36, 0.45, 0.36, wood, -W / 2 + 0.5, 0.22, 1.4, { collide: true });
  const desk = P.box(0.7, 0.75, 0.45, wood, W / 2 - 0.45, 0.375, 1.6, { collide: true });
  const ledger = P.box(0.32, 0.04, 0.24, P.std({ color: 0x5a2a20, roughness: 0.7 }), W / 2 - 0.45, 0.77, 1.6, { cast: false });
  P.exit(ledger, 'Read the guard\'s ledger', 'ledger');
  P.exit(desk, 'Read the guard\'s ledger', 'ledger');
  const sign = P.box(1.4, 0.32, 0.04, P.std({ map: signTex(['HOLDING CELLS'], { w: 384, h: 90, font: 'bold 40px Georgia, serif', bg: '#2a2a2e', fg: '#e8e0c8' }) }), 0, 2.45, front - 0.15, { ry: Math.PI, cast: false });
  void sign; void lock;
  for (let i = 0; i < P.looks.length; i++) P.exit(P.looks[i].mesh, `Look at: ${P.looks[i].title.toLowerCase()}`, 'look:' + i);
  P.lamp(0, H - 0.12, 1.4, { color: 0xffe2b0, intensity: 4.5, distance: 8, shadow: true, bulbR: 0.08 });
  P.lamp(-0.4, H - 0.12, back + 1.5, { color: 0xffd090, intensity: 3, distance: 6, bulbR: 0.06 });
  P.title = `${r.spec.card.first}'s cell`;
  return P;
}

// ------------------------------------------------------------------------------------------------
// methods mixed into Haven
export const JailMode = {
  // the cells' directory: everyone held, by ID card
  openJail() {
    const g = this.game, R = inmatesOf(g);
    if (!R.length) { this.ui.toast('The holding cells are empty.'); return; }
    const grid = el('div', { class: 'complex-grid' });
    let m = null;
    for (const r of R) {
      const j = jailOf(r, g), pr = progressOf(r);
      const img = el('img', { class: 'complex-card-img', alt: `ID card: ${nameOf(r)}` });
      const paint = (portrait) => { try { img.src = drawCardFront(r.spec, portrait, null).toDataURL('image/jpeg', 0.85); } catch (e) { console.warn('card', e); } };
      if (r.portrait) { const im = new Image(); im.onload = () => paint(im); im.src = r.portrait; } paint(null);
      const status = j.kind === 'refuge' ? ['home', `Refuge · ${pr.label} ${pr.reform}%`] : ['out', `${pr.label} ${pr.reform}%`];
      grid.append(el('button', { class: 'complex-card', title: `${nameOf(r)} — ${status[1]}`, onclick: () => { m.close(); this.travel('cell:' + r.id); } },
        img, el('span', { class: 'complex-status ' + status[0] }, el('i'), status[1]),
        j.mood === undefined ? null : el('span', { class: 'complex-new' }, `Day ${this.dayKey - j.since + 1}`)));
    }
    m = this.ui.modal(el('div', {}, el('p', { class: 'muted' }, 'The holding cells. Everyone held here, by their card. Pick a cell to visit.'), el('div', { class: 'complex-list' }, grid)), { title: 'Holding cells', cls: 'complex-modal' });
  },

  // the inmate sits on the bunk when low, waits at the bars when glad of the company
  async fillCell(P, seq) {
    const r = P.cell, j = jailOf(r, this.game);
    const spot = P.spots.find((s) => s.tag === (jailMood(j) === 'low' ? 'bunk' : rngPick(['bunk', 'bars'], r, this.dayKey)));
    await this.placeResident(r, spot, false, seq);
  },

  cellLook(i) {
    const L = this.place.looks[i];
    if (L) this.ui.modal(el('div', { style: { width: '420px' } }, el('p', {}, L.text)), { title: L.title });
  },
  cellLedger() {
    const r = this.place.cell, pr = progressOf(r), j = r.jail;
    const body = el('div', { style: { width: '440px' } },
      ...ledgerText(r, this.dayKey).map((t) => el('p', {}, t)),
      el('p', {}, `${pr.label}: `, el('b', {}, bar(j.reform))),
      el('p', { class: 'muted' }, `Spirits: ${MOOD_TEXT[pr.mood]}.`));
    this.ui.modal(body, { title: 'The guard\'s ledger' });
  },

  // talking through the bars
  cellTalk(ch) {
    const r = ch.resident, g = this.game, j = jailOf(r, g), refuge = j.kind === 'refuge';
    const sc = this.speechCtx();
    const speak = (text) => g.say(ch, sexed(text, r.spec.sex));
    j.done = { [this.dayKey]: j.done?.[this.dayKey] || [] };
    const today = j.done[this.dayKey];
    const first = !today.length && j.lastVisit !== this.dayKey;
    if (first) { j.visits = (j.visits || 0) + 1; j.lastVisit = this.dayKey; j.mood = clamp100(j.mood + 6); }
    const opts = el('div', { class: 'row', style: { flexWrap: 'wrap' } });
    const status = el('div', { class: 'muted', style: { margin: '2px 0 6px' } });
    const hearts = el('div');
    const refresh = () => {
      const pr = progressOf(r);
      status.innerHTML = `${pr.label}: <b>${bar(j.reform)}</b> · ${MOOD_TEXT[pr.mood]}`;
      hearts.innerHTML = heartsHTML(r);
    };
    const ask = (key, label, fn, { disabled = false } = {}) => {
      const b = el('button', { disabled: disabled || today.includes(key), onclick: () => { if (today.includes(key)) return; today.push(key); b.disabled = true; fn(); refresh(); } }, label);
      opts.append(b);
    };
    const gain = (reform, real, mood) => { j.reform = clamp100(j.reform + reform); j.real = clamp100(j.real + real); j.mood = clamp100(j.mood + mood); };
    ask('holding', '"How are you holding up?"', () => { speak(jailHolding(r, sc)); gain(1, 0, 4); });
    if (refuge) {
      ask('road', '"Tell me about the road here."', () => { speak(jailRefuge(r, sc)); gain(8, 6, 5); this.bond(r, 1); });
    } else {
      ask('remorse', '"Let\'s talk about what you did."', () => {
        speak(jailRemorse(r, sc));
        // the manipulative say it beautifully; it changes nothing underneath
        if (r.sincere) { gain(10, 12, -2); ch.face.flash('sad', 0.6, 3); ch.animator.play('lookDown'); } else { gain(12, 2, 2); ch.face.flash('happy', 0.3, 1.5); ch.animator.play('nod'); }
      });
      ask('lecture', '"You need to take this seriously."', () => {
        speak(jailLecture(r, sc));
        gain(5, r.sincere ? 6 : 0, -8);
        r.favor = (r.favor ?? 0) - 3;
        if (g.moments.temperCheck?.(ch, 0.15)) g.moments.outburst(ch, 'accused');
      });
    }
    ask('gift', `"I brought you something." (${GIFT_COST} cr)`, () => {
      g.credits -= GIFT_COST;
      speak(jailGift(r, sc));
      gain(2, 1, 15); this.bond(r, 2);
      ch.face.flash('happy', 0.7, 2.5);
      audio.good?.();
    }, { disabled: g.credits < GIFT_COST });
    ask('encourage', '"Keep this up and you\'ll be out soon."', () => { speak(jailEncourage(r, sc)); gain(4, r.sincere ? 2 : 0, jailMood(j) === 'low' ? 12 : 6); });
    // letting them out: once they've served long enough and shown enough
    const served = this.dayKey - j.since;
    const relBtn = el('button', { class: 'primary', onclick: async () => {
      const canGo = served >= MIN_DAYS[j.kind] && j.reform >= 100;
      if (!canGo) {
        speak(jailNotYet(r, sc));
        this.ui.toast(served < MIN_DAYS[j.kind] ? `Too soon: the Council wants at least ${MIN_DAYS[j.kind]} days served.` : `${j.kind === 'refuge' ? 'Not trusted' : 'Not rehabilitated'} enough yet (${Math.round(j.reform)}%). Keep visiting.`, 'warn', 5);
        relBtn.disabled = true;
        return;
      }
      const ok = await this.ui.confirm(refuge ? 'Let them into the Haven' : 'Recommend release', refuge ? `Vouch for ${nameOf(r)} so ${sexed('{they}', r.spec.sex)} can live in the Haven as a resident?` : `Sign ${nameOf(r)}'s release? If ${sexed('{they}', r.spec.sex)} hasn't really changed, it'll be on you.`, refuge ? 'Let them in' : 'Release');
      if (!ok) return;
      speak(jailRelease(r, sc));
      g.moments.joy?.(ch, 'spared', { strength: 0.9 });
      this.releaseInmate(r);
      opts.replaceChildren(el('div', { class: 'ok' }, refuge ? `${r.spec.card.first} is a resident of the Haven now.` : `${r.spec.card.first} is free to go.`));
      ch.leaveAfterTalk = true;
    } }, refuge ? 'Vouch for them: let them live in the Haven' : 'Recommend release');
    opts.append(relBtn);
    refresh();
    const content = el('div', {}, hearts, status, opts, el('div', { class: 'row' }, el('button', { class: 'primary', onclick: () => m.close() }, 'Goodbye')));
    const m = this.ui.modal(content, {
      title: ch.knownName, corner: true,
      onClose: () => {
        g.say(ch, jailBye(r, this.speechCtx()));
        if (ch.leaveAfterTalk) setTimeout(() => this.removeChar(ch), 2600);
        if (!this.talked.has(r.id)) r.met = (r.met || 0) + 1;
        r.lastMet = this.dayKey;
        this.talked.add(r.id);
      },
    });
    if (first) { speak(jailGreet(r, sc)); ch.face.flash(jailMood(j) === 'low' ? 'sad' : 'happy', 0.4, 1.8); }
  },

  releaseInmate(r) {
    const g = this.game, j = r.jail, day = this.dayKey;
    j.out = day;
    r.gone = null; r.goneDay = null;
    if (j.kind === 'refuge') {
      // a resident now, from today: whatever they were hiding at the gate comes in with them
      r.day = day; r.how = 'refuge';
      g.havenNews.push({ day, text: `${nameOf(r)}, held in the cells since being turned away at the gate, has been let into the Haven on your word.`, kind: 'ok' });
      (g.notebook ||= []).push({ day, text: `Vouched for ${nameOf(r)}: let into the Haven from the holding cells.` });
      return;
    }
    const genuine = j.real >= 50;
    r.parole = { day, genuine, crime: j.crime, thing: j.thing };
    r.spared = true;
    if (genuine) { r.flags.contraband = []; r.flags.falseId = false; r.flags.dangerous = false; }
    g.havenNews.push({ day, text: `${nameOf(r)} has been released from the holding cells on your recommendation.`, kind: 'ok' });
    (g.notebook ||= []).push({ day, text: `Signed ${nameOf(r)}'s release from the holding cells.` });
  },
};
function rngPick(arr, r, day) { return new RNG(((r.spec.seed || 1) ^ day * 7349) >>> 0).pick(arr); }
