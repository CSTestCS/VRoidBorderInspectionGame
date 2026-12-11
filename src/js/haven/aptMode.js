// The Haven's apartments, as methods mixed into Haven: the block's directory, entering a room
// (with or without its resident home), its lighting, the officer's tools in there, searching and
// looking around, the dresser, and things to do together.
import * as THREE from 'three';
import { RNG, el, clamp, sexed } from '../util.js';
import { audio } from '../audio.js';
import { keys as KB } from '../keys.js';
import { scheduleResidents } from './residents.js';
import { buildApartment, homeState, ACTIVITIES, ACT_LINES, SNOOP, WELCOME, DRESSER_GIFT } from './apartment.js';
import { evidenceFound } from './cases.js';
import { profileOf } from './personal.js';
import { tierOf, heartsHTML } from './hangout.js';
import { toneOf, bandOf } from './talk.js';
import { getManifest, wornBy, isEnabled } from '../vrm/underwear.js';

const pickL = (a) => a[Math.floor(Math.random() * a.length)];
const nameOf = (r) => `${r.spec.card.first} ${r.spec.card.last}`;
const TOOL_KEYS = ['tool1', 'tool2', 'tool3', 'tool4', 'tool6'];
const TOOL_IDS = { tool1: 'hand', tool2: 'flashlight', tool3: 'uv', tool4: 'geiger', tool6: 'detector' };
const SEARCH_FIND = {
  bed: ['Dust, a lost sock, a hairpin.', 'A box of old shoes. Nothing else.', 'A spare blanket, folded.'],
  nightstand: ['A candle stub, matches, a dog-eared book.', 'Hairpins, a hand mirror, a few coins.', 'Painkillers from the clinic, all properly labelled.'],
  dresser: ['Clothes, folded with care. Underwear in the top drawer.', 'Socks, shirts, a spare towel.', 'Folded clothes, and a sachet of dried lavender.'],
  cupboard: ['Tins, a sack of oats, a jar of honey.', 'Bread wrapped in cloth, dried beans, salt.', 'Mostly empty. A few onions.'],
};

export const AptMode = {
  // ---- the apartment block's directory: everyone, by the day they came in
  openComplex() {
    const g = this.game, R = (g.residents || []).filter((r) => !r.gone);
    if (!R.length) { this.ui.toast('Nobody you let in lives here yet.'); return; }
    const order = R.map((r, i) => ({ r, i })).sort((a, b) => (a.r.day - b.r.day) || (a.i - b.i));
    const box = el('div', { class: 'complex-list', style: { width: '480px', maxHeight: '440px', overflow: 'auto' } });
    let day = null, m = null;
    for (const { r } of order) {
      if (r.day !== day) { day = r.day; box.append(el('h4', { style: { margin: '10px 0 4px' } }, `Arrived on day ${day}`)); }
      const c = r.spec.card;
      box.append(el('button', { class: 'id-row', style: { display: 'flex', width: '100%', textAlign: 'left', gap: '10px', marginBottom: '4px' }, onclick: () => { m.close(); this.travel('apt:' + r.id); } },
        el('span', { style: { fontFamily: 'monospace', opacity: 0.8 } }, `ID ${c.idNo}`),
        el('b', {}, `${c.first} ${c.last}`),
        el('span', { class: 'muted', style: { marginLeft: 'auto' } }, `${c.origin}${r.met ? '' : ' · not met'}`)));
    }
    m = this.ui.modal(el('div', {}, el('p', { class: 'muted' }, 'The block\'s directory. Pick a door to knock on.'), box), { title: 'Apartments' });
  },

  // who is in this apartment right now (cached per visit so a hangout or activity doesn't change it)
  aptPresence(r, from) {
    const id = 'apt:' + r.id;
    if ((from === id || from == null) && this.aptInfo?.id === id) return this.aptInfo; // re-entered after time together
    const sched = scheduleResidents(this.game.residents, this.dayKey, this.time, this.weather);
    const hs = homeState(this.game.residents, sched, this.dayKey, this.ti);
    const home = hs.home.has(r.id) && !hs.visiting.has(r.id);
    const fid = home ? hs.friendOf.get(r.id) : null;
    this.aptInfo = { id, home, friend: fid ? this.game.residents.find((o) => o.id === fid) : null, welcomed: false };
    return this.aptInfo;
  },

  buildApt(r, from) {
    const info = this.aptPresence(r, from);
    return buildApartment(this.scene, r, this.game.residents, { home: info.home, dayKey: this.dayKey, ti: this.ti });
  },

  // place the resident (and a friend) in their own home
  async fillApt(P, seq) {
    const r = P.apt, info = this.aptInfo;
    if (!info?.home) return;
    const spots = P.spots.slice();
    const pref = { morning: ['chair', 'kitchen', 'window'], afternoon: ['window', 'chair', 'bed'], evening: ['bed', 'chair'], night: ['bed'] }[this.time] || ['chair'];
    const take = (tags) => { for (const t of tags) { const i = spots.findIndex((s) => s.tag === t); if (i >= 0) return spots.splice(i, 1)[0]; } return spots.shift(); };
    const hostSpot = info.friend ? take(['chair']) : take(pref);
    await this.placeResident(r, hostSpot, false, seq, false, { atHome: true });
    if (seq !== this._enterSeq) return;
    if (info.friend) { try { await this.placeResident(info.friend, take(['chair', 'bed', 'window']), false, seq); } catch (e) { console.warn('friend', e); } }
  },

  // which clothes someone has on in their own home: underwear, and maybe a top and socks
  homeOutfit(r, ch) {
    const rng = new RNG(((r.spec.seed ^ Math.imul(this.dayKey + 11, 0x2545f491) ^ this.ti) >>> 0));
    const top = rng.chance(0.45), socks = rng.chance(0.4);
    const vis = [];
    for (const it of ch.items.values()) {
      if (['underwear', 'fixed'].includes(it.category)) continue;
      const on = r.wearing.includes(it.id) && ((top && it.category === 'top') || (socks && it.category === 'socks'));
      ch.setItemVisible(it.id, on);
      if (on) vis.push(it.id);
    }
    return vis;
  },

  // ---- light: lamps on when someone is home; otherwise only what comes through the windows
  aptLight() {
    const P = this.place;
    if (!P?.apt) return;
    const t = this.time, w = this.weather;
    const day = ({ morning: 0.75, afternoon: 1, evening: 0.35, night: 0.04 }[t] ?? 0.5) * ({ cloudy: 0.7, rain: 0.5, storm: 0.35, fog: 0.55, snow: 0.85, wind: 0.85 }[w] ?? 1);
    const col = new THREE.Color(t === 'night' ? 0x7d8cc0 : t === 'evening' ? 0xffb27a : 0xe4ecff);
    P.windowGlow(day, col);
    if (P.dark) {
      P.setLamps(0);
      const sky = this.sky;
      sky.hemi.intensity = 0.015 + day * 0.12; sky.hemiBase = sky.hemi.intensity;
      this.scene.environmentIntensity = 0.01 + day * 0.08;
    }
  },

  // ---- the officer's tools work in here
  aptTools(on) {
    const pl = this.player;
    if (on) {
      if (!this._aptSaved) this._aptSaved = { detectFn: pl.detectFn, radiationFn: pl.radiationFn, aimDistanceFn: pl.aimDistanceFn };
      const ray = new THREE.Raycaster();
      pl.aimDistanceFn = (o, d) => { ray.set(o, d); ray.far = 8; const h = this.place ? ray.intersectObject(this.place.group, true)[0] : null; return h ? h.distance : 3; };
      pl.detectFn = (probe) => this.stashSignal(probe, 'metal', 1.3);
      pl.radiationFn = (probe) => 0.02 + this.stashSignal(probe, 'rad', 2.2) * 0.9;
      pl.toolGroup.visible = true;
      this.ui.toolbarEl.style.display = '';
      this.ui._tbKey = null;
    } else if (this._aptSaved) {
      Object.assign(pl, this._aptSaved);
      this._aptSaved = null;
      pl.setTool('hand');
      pl.toolGroup.visible = false;
      this.ui.toolbarEl.style.display = 'none';
    }
  },
  stashSignal(probe, kind, range) {
    const S = this.place?.stash;
    if (!S || S.found || S.tool !== kind) return 0;
    const wp = new THREE.Vector3(); S.mesh.getWorldPosition(wp);
    const d = probe.distanceTo(wp);
    return clamp(1 - d / range, 0, 1) ** 1.5;
  },
  aptKey(e) {
    for (const k of TOOL_KEYS) if (e.code === KB[k]) { this.player.setTool(TOOL_IDS[k]); return true; }
    return false;
  },
  aptTick() {
    const P = this.place;
    if (!P?.apt) return;
    this.ui.toolbar(this.player);
    const S = P.stash;
    if (S?.smear) {
      let k = 0;
      if (this.player.tool === 'uv' && !S.found) {
        const cam = this.engine.camera, o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
        const v = S.smear.position.clone().sub(o), dist = v.length();
        if (dist < 3.2 && v.normalize().dot(d) > Math.cos(0.4)) k = 0.85;
      }
      S.smear.material.opacity += (k - S.smear.material.opacity) * 0.2;
    }
  },
  // the label for a searchable thing: a hint when the flashlight picks out that it's been disturbed
  aptLabel(ex) {
    const S = this.place?.stash;
    if (S && !S.found && ex.mesh === S.mesh && ex.to.startsWith('search:') && this.player.tool === 'flashlight') return `${ex.label} <span class="warn">(scuff marks: it's been moved recently)</span>`;
    return ex.label;
  },

  // the resident who lives here, if they're in
  aptHost() { const P = this.place; return P?.apt ? this.chars.find((c) => c.resident === P.apt) || null : null; },

  // ---- routing an apartment exit
  aptAction(ex) {
    const to = ex.to;
    if (to === 'dresser') return this.openDresser();
    if (to.startsWith('look:')) return this.aptLook(+to.slice(5));
    if (to.startsWith('search:')) return this.aptSearch(to.slice(7));
    return false;
  },

  aptLook(i) {
    const P = this.place, L = P.looks[i], r = P.apt;
    if (!L) return;
    const learned = L.learn && !(r.known || {})[L.learn[0]];
    if (L.learn) { r.known ||= {}; r.known[L.learn[0]] ||= L.learn[1]; }
    this.ui.modal(el('div', { style: { width: '420px' } }, el('p', {}, L.text), learned ? el('p', { class: 'ok' }, `You learned something about ${r.spec.card.first}: ${L.learn[1].charAt(0).toLowerCase() + L.learn[1].slice(1)}.`) : null), { title: L.title });
  },

  aptSearch(where) {
    const P = this.place, r = P.apt, g = this.game;
    const sc = P.searchables.find((s) => s.where === where);
    if (!sc) return;
    this.aptSearched ||= new Set();
    const key = P.id + ':' + where;
    const host = this.aptHost();
    const tone = toneOf(r);
    if (this.aptSearched.has(key)) { this.ui.toast(`You've already been through ${sc.name}.`); return; }
    this.aptSearched.add(key);
    this.minutes += 5;
    // going through someone's things in front of them
    if (host && !(sc.stash)) {
      const close = tierOf(r).i >= 4 || r.romance === 'together';
      this.game.say(host, sexed(pickL((close ? SNOOP.ok : SNOOP.upset)[tone]), r.spec.sex));
      if (!close) { this.bond(r, -2); r.favor = (r.favor ?? 0) - 5; host.face.flash(tone === 'shy' ? 'sad' : 'angry', 0.7, 2); }
    }
    if (sc.stash && !P.stash.found) {
      P.stash.found = true;
      audio.good();
      const what = sc.stash.kind === 'smuggling' ? `${sc.stash.text.replace(/^Hidden inside: /, '').replace(/\. More.*$/, '')} hidden in ${r.spec.card.first}'s ${where}` : `${sc.stash.kind === 'impostor' ? 'false papers' : 'a bloodied blade'} hidden in ${r.spec.card.first}'s ${where}`;
      const c = evidenceFound(g, r, sc.stash.kind, this.dayKey, what);
      (g.notebook ||= []).push({ day: this.dayKey, text: `Searched ${nameOf(r)}'s apartment: ${what}.` });
      if (host) {
        this.game.say(host, sexed(pickL(SNOOP.caught[tone]), r.spec.sex), undefined, null, { interrupt: true });
        host.face.flash('surprised', 1, 2); host.animator.play('shrinkBack');
        this.bond(r, -4);
      }
      const body = el('div', { style: { width: '440px' } }, el('p', {}, `You search ${sc.name}.`), el('p', {}, el('b', {}, sc.stash.text)),
        el('p', { class: 'ok' }, c ? 'Hard evidence. It goes in your notebook, and it\'s enough to accuse them.' : 'It goes in your notebook.'));
      const m = this.ui.modal(body, { title: 'Found something' });
      if (sc.stash.kind === 'smuggling') body.append(el('div', { class: 'row' }, el('button', { onclick: () => { r.flags.contraband = []; r.stashTaken = this.dayKey; this.ui.toast('You take it with you. The trade is cut off, but the case is still open.', 'ok', 5); m.close(); } }, 'Confiscate it'), el('button', { onclick: () => m.close() }, 'Leave it where it is')));
      return;
    }
    this.ui.modal(el('div', { style: { width: '400px' } }, el('p', {}, `You search ${sc.name}.`), el('p', { class: 'muted' }, where === 'cupboard' ? `${pickL(SEARCH_FIND.cupboard)} And ${profileOf(r, this.game.residents).food}, carefully rationed.` : pickL(SEARCH_FIND[where] || ['Nothing of interest.']))), { title: 'Searching' });
  },

  // ---- the dresser: pick out underwear for them to wear on your next day off
  openDresser() {
    const P = this.place, r = P.apt, host = this.aptHost();
    const close = tierOf(r).i >= 5 || r.romance === 'together';
    if (host && !close) { this.ui.toast(`Not with ${r.spec.card.first} standing right there.`, 'warn'); return; }
    const M = getManifest();
    if (!M) { this.ui.toast('The dresser is stuck.'); return; }
    const sex = r.spec.sex;
    const pool = (kind) => M[kind].filter((e) => isEnabled(e) && (wornBy(kind, e) === 'both' || wornBy(kind, e) === sex));
    const cur = r.designedUw?.underwear || r.spec.underwear || {};
    const toHex = (c) => '#' + (c || [1, 1, 1]).map((v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
    const fromHex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const state = {};
    const part = (key, kind, label) => {
      const list = pool(kind);
      const c = cur[key];
      state[key] = c ? { ...c, print: c.print ? { ...c.print } : null } : (key === 'bra' ? null : { file: list[0]?.file, name: list[0]?.name, color: [1, 1, 1], print: null });
      const wrap = el('div', { style: { margin: '6px 0 10px' } }, el('b', {}, label));
      const sel = el('select', { onchange: (e) => { const v = e.target.value; if (v === '') state[key] = null; else { const it = list.find((x) => x.name === v); state[key] = { ...(state[key] || { color: [1, 1, 1], print: null }), file: it.file, name: it.name }; } } },
        ...(key === 'bra' ? [el('option', { value: '' }, 'No bra')] : []),
        ...list.map((x) => el('option', { value: x.name, selected: state[key]?.name === x.name }, x.label || x.name)));
      const col = el('input', { type: 'color', value: toHex(state[key]?.color), oninput: (e) => { if (state[key]) state[key].color = fromHex(e.target.value); } });
      const prints = pool('prints');
      const psel = el('select', { onchange: (e) => { if (!state[key]) return; const v = e.target.value; state[key].print = v ? { file: v, color: state[key].print?.color || [1, 1, 1] } : null; } },
        el('option', { value: '' }, 'No print'), ...prints.map((x) => el('option', { value: x.file, selected: state[key]?.print?.file === x.file }, x.label || x.name)));
      const pcol = el('input', { type: 'color', value: toHex(state[key]?.print?.color), oninput: (e) => { if (state[key]?.print) state[key].print.color = fromHex(e.target.value); } });
      wrap.append(el('div', { class: 'row', style: { gap: '6px', flexWrap: 'wrap' } }, sel, col, psel, pcol));
      return wrap;
    };
    const body = el('div', { style: { width: '460px' } },
      el('p', { class: 'muted' }, `Leave something in ${r.spec.card.first}'s dresser. ${sexed('{They}', r.spec.sex)}'ll wear it the next time you take a day off.`),
      part('bottom', 'bottoms', 'Bottoms'),
      sex !== 'male' ? part('bra', 'bras', 'Bra') : el('span'));
    let m = null;
    body.append(el('div', { class: 'row' },
      el('button', { class: 'primary', onclick: () => {
        if (!state.bottom?.file) { this.ui.toast('Pick the bottoms first.', 'warn'); return; }
        r.designedUw = { underwear: { bottom: state.bottom, bra: sex === 'male' ? null : state.bra, matching: false }, setDay: this.dayKey, wornDay: null };
        (this.game.notebook ||= []).push({ day: this.dayKey, text: `Left a set of underwear in ${nameOf(r)}'s dresser.` });
        m.close();
        if (host) { this.game.say(host, sexed(pickL(DRESSER_GIFT[toneOf(r)]), r.spec.sex)); host.setBlush?.(1.1); host.face.flash('happy', 0.8, 3); this.bond(r, 2); setTimeout(() => host.setBlush?.(host.baseBlush || 0), 6000); }
        else this.ui.toast(`You leave it folded on top of ${r.spec.card.first}'s clothes.`, 'ok');
      } }, 'Leave it in the dresser'),
      el('button', { onclick: () => m.close() }, 'Cancel')));
    m = this.ui.modal(body, { title: `${r.spec.card.first}'s dresser` });
  },

  // ---- things to do together at home
  aptActivityButtons(ch, opts, add, speak, closeTalk) {
    const r = ch.resident, P = this.place;
    if (!P?.apt || r !== P.apt) return;
    const t = tierOf(r).i, prof = profileOf(r, this.game.residents);
    this.aptDone ||= new Set();
    const list = ACTIVITIES.filter((a) => (t >= a.tier || (a.tier >= 5 && r.romance === 'together')) && bandOf(r) !== 'cold' && !this.aptDone.has(r.id + ':' + a.id) && !(a.hangout && this.hungOut.has(r.id)));
    const locked = ACTIVITIES.filter((a) => t < a.tier && !(a.tier >= 5 && r.romance === 'together')).length;
    if (!list.length && !locked) return;
    opts.append(el('button', { onclick: (e) => {
      e.target.remove();
      const box = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', margin: '4px 0 6px' } });
      for (const a of list) box.append(el('button', { style: { textAlign: 'left' }, onclick: () => { closeTalk(); this.runActivity(ch, a); } }, a.label(r, prof)));
      if (locked) box.append(el('div', { class: 'muted', style: { fontSize: '12px' } }, `${locked} more thing${locked > 1 ? 's' : ''} to do together as you get closer.`));
      opts.prepend(box);
    } }, '"What do you feel like doing?"'));
  },

  async runActivity(ch, a) {
    const r = ch.resident, g = this.game, tone = toneOf(r);
    this.aptDone.add(r.id + ':' + a.id);
    if (a.hangout) { this.aptInfo.home = true; return this.hangout(ch, false); }
    const say = (pool) => { const l = pickL(pool[tone] || pool.any || pool.shy || Object.values(pool)[0]); g.say(ch, sexed(l, r.spec.sex)); return l; };
    this.busy = true;
    // opening line, then the time passes
    const open = a.id === 'window' ? ACT_LINES.window[this.weather] || ACT_LINES.window.clear : ACT_LINES[a.id] || ACT_LINES.generic;
    if (a.id === 'window') g.say(ch, pickL(open)); else say(open);
    ch.animator.play(a.id === 'dance' ? 'bounce' : a.id === 'nap' ? 'stretch' : 'nod');
    if (['hair', 'nap', 'dance'].includes(a.id)) { ch.setBlush?.(0.8); }
    await new Promise((res) => setTimeout(res, 2600));
    await this.engine.fadeTo(1);
    this.minutes = Math.min(this.minutes + a.min, 24 * 60 + 60);
    await new Promise((res) => setTimeout(res, 700));
    await this.engine.fadeTo(0);
    this.engine.fade = 0;
    // how it went
    let bond = a.bond;
    if (a.id === 'cards') { const won = Math.random() < 0.5; say(won ? ACT_LINES.cardsWin : ACT_LINES.cardsLose); ch.face.flash(won ? 'happy' : 'surprised', 0.8, 2.5); ch.animator.play(won ? 'cheer' : 'shrug'); }
    else if (a.id === 'cook') { say(ACT_LINES.cookEnd); ch.face.flash('happy', 0.9, 3); ch.animator.play('clap'); }
    else if (a.id === 'nap') { say(ACT_LINES.napEnd); ch.face.flash('happy', 0.7, 4); ch.animator.play('stretch'); }
    else if (a.id === 'photos') { say(ACT_LINES.photos); ch.face.flash('sad', 0.5, 3); const P = profileOf(r, g.residents); r.known ||= {}; r.known.family ||= `Family: ${P.family.replace(/^([A-Z])/, (c) => c.toLowerCase())}`; }
    else if (a.id === 'tea') { say(ACT_LINES.teaEnd); ch.face.flash('happy', 0.6, 2.5); }
    else { say(ACT_LINES.generic); ch.face.flash('happy', 0.8, 3); ch.animator.play('giggle'); }
    if (['hair', 'nap', 'dance'].includes(a.id)) setTimeout(() => ch.setBlush?.(ch.baseBlush || 0), 5000);
    this.bond(r, bond);
    this.ui.toast(`${a.label(r, profileOf(r, g.residents))}. ${'♥'.repeat(Math.max(1, bond))}`, 'ok', 4);
    this.busy = false;
    this.updateHUD();
    void heartsHTML;
  },

  // their welcome at the door (once per visit)
  aptWelcome() {
    const P = this.place, info = this.aptInfo, host = this.aptHost();
    if (!P?.apt || !host || info.welcomed) return;
    info.welcomed = true;
    const r = P.apt, band = bandOf(r);
    this.exposureSeen.add(r.id); // they opened the door like this: no 'don't look at me' moment
    const pool = WELCOME[band === 'warm' ? 'warm' : band === 'cold' ? 'cold' : 'ok'];
    setTimeout(() => {
      if (this.place !== P) return;
      host.lookAt(this.engine.camera); host.animator.lookTarget = this.engine.camera;
      host.animator.play(band === 'warm' ? 'wave' : band === 'cold' ? 'eyeRoll' : 'glance');
      this.game.say(host, sexed(pickL(pool[toneOf(r)]), r.spec.sex));
      if (host.exposed && band !== 'warm') { host.animator.armStyle = host.exposed.bra ? 'hug' : 'modest'; }
    }, 900);
  },
};
