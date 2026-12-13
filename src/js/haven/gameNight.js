// Games at the Library's reading tables with whoever's there (a mixin on Haven), and Games Night:
// a separate mode from the main menu where the officer spends an evening at the tables with
// residents from the save. Games Night reads how everyone feels about the officer and about each
// other, but changes none of it and saves nothing.
import * as THREE from 'three';
import { el, sexed } from '../util.js';
import { Scene } from './activities.js';
import { libraryTable } from './tabletop/kit.js';
import { tableSession } from './tabletop/index.js';
import { bandOf, toneOf } from './talk.js';
import { fresh } from '../speech/fresh.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const INVITE = {
  yes: { shy: ['Oh... a game? Okay, I\'d like that.', 'Me too? Um... yes, please.'], bold: ['A game? Count me in!', 'Ooh! Deal me in!'], gruff: ['...Fine. One game.', 'Hm. Sure.'] },
  no: { shy: ['Um... I\'d rather not. Sorry.', 'Not tonight... sorry.'], bold: ['With you? Pass.', 'No thanks, officer.'], gruff: ['No.', 'Not with you.'] },
  gather: { shy: ['Shall we... sit together?', 'Over here, everyone...'], bold: ['Everyone grab a chair!', 'Right! To the table!'], gruff: ['Sit. Let\'s play.', '...Table. Now.'] },
};
const MAX = 5;

export const GameNight = {
  // choose who's asked to play (a short list; only the setting up uses a window)
  pickPlayers(chars) {
    return new Promise((res) => {
      const me = this.player.pos;
      const list = chars.slice().sort((a, b) => a.root.position.distanceTo(me) - b.root.position.distanceTo(me));
      const on = new Set(list.slice(0, MAX));
      const boxes = list.map((ch) => {
        const r = ch.resident, att = this.game.attitudeLabel((r.favor ?? 0) + (r.affection || 0) * 2, r.admire);
        const cb = el('input', { type: 'checkbox', checked: on.has(ch), onchange: (e) => { if (e.target.checked && on.size >= MAX) { e.target.checked = false; return; } e.target.checked ? on.add(ch) : on.delete(ch); } });
        return el('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, cb, el('span', {}, ch.knownName), el('span', { class: 'muted' }, `(${att})`));
      });
      let done = false;
      const m = this.ui.modal(el('div', { class: 'col', style: { width: '340px' } },
        el('p', { class: 'muted' }, `Ask who's here to play (up to ${MAX}). Anyone who doesn't care for you may say no.`),
        ...boxes,
        el('div', { class: 'row' },
          el('button', { class: 'primary', onclick: () => { done = true; m.close(); res([...on]); } }, 'Ask them'),
          el('button', { onclick: () => { done = true; m.close(); res(null); } }, 'Never mind'))), { title: 'Games at the table', onClose: () => { if (!done) res(null); } });
    });
  },

  async openGameTable(i) {
    if (this.busy) return;
    const t = this.place.gameTables?.[i];
    if (!t) return;
    const here = this.chars.filter((c) => c.resident && !c.lying);
    if (!here.length) { this.ui.toast('Nobody you know is here to play with. Try again when the Library is busier.', 'warn', 5); return; }
    const asked = this.gameNight ? here : await this.pickPlayers(here);
    if (!asked?.length) return;
    // the ones who don't care for the officer may say no
    const say = (ch, pool) => this.game.say(ch, sexed(fresh(pool[toneOf(ch.resident)] || pool.shy), ch.resident.spec.sex));
    const yes = [];
    for (const ch of asked) {
      const cold = bandOf(ch.resident) === 'cold';
      if (cold && Math.random() < 0.6 && !this.gameNight) say(ch, INVITE.no);
      else { yes.push(ch); if (asked.length <= 3 || Math.random() < 0.4) say(ch, INVITE.yes); }
    }
    if (!yes.length) { this.ui.toast('Nobody wants to play right now.', 'warn', 4); return; }
    await this.playAtTable(t, yes);
  },

  async playAtTable(t, chars) {
    const sc = new Scene(this, chars[0]);
    const T = libraryTable(t.x, t.z);
    sc.clearArea(V(t.x, 0, t.z), 1.15, 0.55, 0.79);
    // anyone else sitting at this table makes room
    for (const c of this.chars) {
      if (chars.includes(c) || !c.resident || c.lying) continue;
      if (Math.hypot(c.root.position.x - t.x, c.root.position.z - t.z) > 1.9) continue;
      sc.cast.add(c);
      const to = this.place.standNear(V(t.x + (c.root.position.x > t.x ? 1 : -1) * 2.3, 0, t.z + (c.root.position.z > t.z ? 1.5 : -1.5)), 0.3);
      sc.walkTo(c, to.x, to.z);
    }
    const lead = chars[0];
    this.game.say(lead, sexed(fresh(INVITE.gather[toneOf(lead.resident)] || INVITE.gather.shy), lead.resident.spec.sex));
    let games = 0;
    const bonded = (this.gameBonds ||= new Map());
    await tableSession(sc, T, chars, {
      onGame: (res, g, ps) => {
        games++;
        if (this.gameNight) return; // games night: nothing changes
        this.minutes = Math.min(this.minutes + 25, 24 * 60 + 60);
        this.passTime?.(0);
        // a good evening brings people closer (a little, and only so much in a day)
        for (const p of ps) {
          if (!p.ch?.resident) continue;
          const r = p.ch.resident, k = (bonded.get(r.id) || 0);
          if (k >= 3) continue;
          bonded.set(r.id, k + 1);
          this.bond(r, res.winner === p && toneOf(r) !== 'gruff' ? 2 : 1);
        }
      },
    });
    await sc.end();
    if (games && !this.gameNight) this.ui.toast(`Games at the Library with ${chars.map((c) => c.knownName.split(' ')[0]).join(', ')}. ${'♥'.repeat(Math.min(3, games))}`, 'ok', 4);
    this.updateHUD();
  },

  // Games Night from the main menu: an evening in the Library with the chosen residents
  async startGameNight(residents) {
    this.gameNight = true;
    this.forceList = residents;
    this.setupDay({ evening: true });
    await this.enter('library', null);
    this.ui.toast('Games Night. Nothing tonight changes your save: play as much as you like. Leave by the door to go back to the main menu.', '', 7);
    const chars = residents.map((r) => this.chars.find((c) => c.resident === r)).filter(Boolean);
    if (chars.length) await this.playAtTable(this.place.gameTables[0], chars);
    return this.done;
  },
};
