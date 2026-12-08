// A day off inside the Haven: walk its places, find the residents you let in, talk to them.
// The day runs Morning -> Afternoon -> Evening -> Night; moving to another place takes you into
// the next part of the day. Going home ends the day off and starts the next shift.
import * as THREE from 'three';
import { RNG, el, clamp, sleep } from '../util.js';
import { keys as KB, K } from '../keys.js';
import { audio } from '../audio.js';
import { buildVisitorCharacter } from '../visitor.js';
import { Sky, TIMES, TIME_LABEL, WEATHERS, WEATHER_LABEL } from './sky.js';
import { LOCATIONS, buildLocation } from './locations.js';
import { scheduleResidents } from './residents.js';
import { greeting, settleLine, memoryLine, missingLine, byeLine, likeLine, missingItems, bandOf } from './talk.js';

const hipHeight = (ch) => ch.animator.hipsRest.y * (ch.vrm.scene.scale.x || 1);

export class Haven {
  constructor(game) {
    this.game = game;
    this.app = game.app;
    this.engine = game.engine;
    this.ui = game.ui;
    this.player = game.player;
    this.chars = [];
    this.active = false;
  }

  // resolves when the officer goes home
  async start() {
    const g = this.game;
    this.dayKey = g.day;
    const rng = new RNG((g.day * 2654435761) >>> 0);
    // one weather for the day, sometimes changing in the evening
    const base = rng.weighted([['clear', 3], ['cloudy', 2], ['rain', 2], ['wind', 1.5], ['fog', 1]]);
    this.weathers = TIMES.map((t, i) => (i >= 2 && rng.chance(0.3) ? rng.pick(WEATHERS) : base));
    this.ti = 0;
    this.talked = new Set();
    this.scene = new THREE.Scene();
    this.sky = new Sky(this.scene);
    this._saved = { scene: g.scene, world: this.player.world, tools: this.player.toolGroup.visible, tool: this.player.tool, exposure: this.engine.renderer.toneMappingExposure, onModal: this.ui.onModalChange };
    g.active = false;
    this.player.world = null;
    this.player.setTool('hand');
    this.player.toolGroup.visible = false;
    this.ui.onModalChange = () => this.onModalChange();
    this._key = (e) => this.onKey(e);
    window.addEventListener('keydown', this._key);
    this._click = () => { if (!this.ui.modalOpen && !g.paused && this.active) this.player.lock(); };
    this.engine.renderer.domElement.addEventListener('click', this._click);
    this._plc = () => this.onPointerLockChange();
    document.addEventListener('pointerlockchange', this._plc);
    this.raycaster = new THREE.Raycaster();
    this.unhook = this.engine.add((dt) => this.update(dt));
    this.done = new Promise((res) => { this._finish = res; });
    await this.enter('square', null);
    this.ui.toast(`Day off. ${WEATHER_LABEL[this.weathers[0]]} ${TIME_LABEL[TIMES[0]].toLowerCase()}. Walk the Haven and see how the people you let in are getting on.`, '', 7);
    return this.done;
  }

  get time() { return TIMES[this.ti]; }
  get weather() { return this.weathers[this.ti]; }

  // build a place and fill it with whoever is there at this time of day
  async enter(id, from) {
    this.active = false;
    this.player.enabled = false;
    this.ui.prompt('');
    this.app.loading(`${LOCATIONS[id].name} · ${TIME_LABEL[this.time]}`, 0.1);
    this.clearPlace();
    const P = buildLocation(id, this.scene);
    this.place = P;
    this.player.world = P;
    P.scene = this.scene;
    this.sky.set(this.time, this.weather, { indoor: P.indoor, renderer: this.engine.renderer, scene: this.scene });
    P.setLamps(P.indoor ? 1 : this.sky.lampLevel);
    P.setWindows(this.sky.windowColor, this.time === 'night', P.indoor);
    const wet = !P.indoor && this.weather === 'rain';
    for (const pd of P.puddles) pd.material.opacity = wet ? 0.75 : 0;
    this.engine.setScene(this.scene);
    const at = (from && P.arrive?.[from]) || P.spawn;
    this.player.teleport(at.pos, at.yaw, -0.05);
    // residents
    const sched = scheduleResidents(this.game.residents, this.dayKey, this.time, this.weather);
    const here = this.forceAll ? this.game.residents.slice(0, 6) : sched[id]; // forceAll: testing
    const spots = P.spots.slice();
    const srng = new RNG((this.dayKey * 31 + this.ti * 7 + id.length) >>> 0);
    let n = 0;
    for (const r of here) {
      this.app.loading(`${LOCATIONS[id].name} · ${TIME_LABEL[this.time]}`, 0.2 + (0.75 * n++) / Math.max(1, here.length));
      // in the rain, outdoors, people take shelter if they can
      let pool = spots;
      if (wet) { const sh = spots.filter((s) => s.shelter); if (sh.length && srng.chance(0.8)) pool = sh; }
      if (!pool.length) break;
      const spot = pool[Math.floor(srng.next() * pool.length)];
      spots.splice(spots.indexOf(spot), 1);
      try { await this.placeResident(r, spot, wet && !spot.shelter); } catch (e) { console.warn('resident', e); }
    }
    this.app.doneLoading();
    this.updateHUD();
    this.active = true;
    if (!this.ui.modalOpen) this.player.enabled = true;
  }

  async placeResident(r, spot, soaked) {
    const ch = await buildVisitorCharacter(r.spec, this.game.modelsById, { lowRes: true });
    for (const it of ch.items.values()) if (!['underwear', 'fixed'].includes(it.category)) ch.setItemVisible(it.id, r.wearing.includes(it.id));
    for (const e of ch.bodyExtras || []) e.obj.visible = false;
    ch.knownName = `${r.spec.card.first} ${r.spec.card.last}`;
    ch.resident = r;
    ch.face.attitude = clamp(((r.favor ?? 0) + (r.affection || 0) * 2) / 100, -1, 1);
    const band = bandOf(r);
    ch.face.setBase(band === 'warm' ? { happy: 0.25 } : band === 'cold' ? { angry: 0.15, sad: 0.15 } : {});
    ch.root.position.copy(spot.pos);
    ch.root.rotation.y = spot.yaw;
    ch.homeYaw = spot.yaw;
    ch.turnTarget = null;
    if (spot.pose === 'sit') {
      ch.animator.sitDrop = hipHeight(ch) - (spot.seatH || 0.46);
      ch.animator.setPose('sit', true);
      ch.seated = true;
    } else ch.animator.setPose('idle', true);
    // the weather on them
    if (soaked) { ch.setWetAll(0.75); ch.setHairWet(0.8); ch.setClothWet(0.7); }
    else if (this.weather === 'rain') ch.setHairWet(0.2);
    this.scene.add(ch.root);
    for (let i = 0; i < 4; i++) ch.update(1 / 30);
    this.chars.push(ch);
  }

  clearPlace() {
    for (const ch of this.chars) { this.scene.remove(ch.root); ch.dispose(); }
    this.chars = [];
    this.place?.dispose();
    this.place = null;
  }

  updateHUD() {
    const left = TIMES.length - 1 - this.ti;
    this.ui.dayInfo(`<b>DAY OFF</b> · after day ${this.dayKey}<br>${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}<br>${LOCATIONS[this.place.id].name}<br><span class="muted">${left ? left + ' part' + (left > 1 ? 's' : '') + ' of the day left' : 'Last stop of the day'}</span>`);
    const n = this.chars.length;
    this.ui.objective(n ? `${n} of your residents ${n > 1 ? 'are' : 'is'} here. Walk up and press <kbd>E</kbd> to talk.` : 'Nobody you know is here right now. Try somewhere else (moving on takes time).');
  }

  // ---------------------------------------------------------------- input
  onKey(e) {
    if (!this.active || this.game.paused) return;
    if (this.ui.modals.length) { if (e.code === 'Escape') { e.preventDefault(); this.ui.closeTop(); } return; }
    if (e.code === KB.interact) this.interact();
  }
  onModalChange() {
    const open = this.ui.modalOpen;
    this.player.enabled = !open && !this.game.paused && this.active;
    clearTimeout(this._relock);
    if (open) { this.player.unlock(); return; }
    this._relock = setTimeout(() => { if (!this.ui.modalOpen && !this.game.paused && this.active) this.player.lock(); }, 120);
  }
  onPointerLockChange() {
    if (!this.active) return;
    if (!this.player.locked && !this.ui.modalOpen && !this.game.paused) this.app.pause();
    if (this.player.locked && (this.ui.modalOpen || this.game.paused)) { this.player.unlock(); return; }
    if (this.player.locked) this.player.enabled = true;
  }
  interact() { if (this.hover?.action && !this.busy) this.hover.action(); }

  findHover() {
    const cam = this.engine.camera;
    const o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
    let best = null;
    // residents: the view ray against a standing (or seated) body
    const a = new THREE.Vector3(), b = new THREE.Vector3(), pr = new THREE.Vector3(), ps = new THREE.Vector3();
    const seg = new THREE.Ray(o, d);
    for (const ch of this.chars) {
      const h = (ch.resident.spec.scale || 1) * (ch.seated ? 1.2 : 1.6);
      a.copy(ch.root.position).y += 0.3; b.copy(ch.root.position).y += h;
      const dist2 = seg.distanceSqToSegment(a, b, pr, ps);
      const t = pr.distanceTo(o);
      if (dist2 < 0.3 * 0.3 && t < 3 && (!best || t < best.distance)) best = { distance: t, label: `Talk to ${ch.knownName} <span class="muted">(${this.game.attitudeLabel((ch.resident.favor ?? 0) + (ch.resident.affection || 0) * 2, ch.resident.admire)})</span>`, action: () => this.talk(ch) };
    }
    this.raycaster.set(o, d); this.raycaster.far = 3.2;
    const hits = this.raycaster.intersectObjects(this.place.exits.map((x) => x.mesh), false);
    if (hits.length && (!best || hits[0].distance < best.distance)) {
      const ex = this.place.exits.find((x) => x.mesh === hits[0].object);
      best = { distance: hits[0].distance, label: ex.label, action: () => this.travel(ex.to) };
    }
    return best;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (!this.place) return;
    if (this.active && !this.game.paused) this.player.update(dt);
    const P = this.place;
    this.sky.update(dt, this.player.pos);
    P.update(dt, this.sky);
    const wind = this.sky.wind;
    const cam = this.engine.camera;
    for (const ch of this.chars) {
      if (ch.turnTarget != null) {
        let diff = ch.turnTarget - ch.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ch.root.rotation.y += diff * Math.min(1, dt * 3);
      }
      if (!P.indoor) ch.setWind(wind.x * 1.6, wind.y * 1.6);
      const far = this.player.pos.distanceTo(ch.root.position) > 14;
      ch._acc = (ch._acc || 0) + dt;
      if (!far || ch._acc > 0.2) { ch.update(Math.min(ch._acc, 0.25)); ch._acc = 0; }
      // look at the officer when nearby
      const near = this.player.pos.distanceTo(ch.root.position) < 3.2;
      if (near !== !!ch._looking) { ch._looking = near; ch.lookAt(near ? cam : null); ch.animator.lookTarget = near ? cam : null; }
    }
    if (this.active && !this.game.paused && !this.ui.modalOpen) {
      const prev = this.hover;
      this.hover = this.findHover();
      if (prev?.label !== this.hover?.label) this.ui.prompt(this.hover ? `<kbd>E</kbd> ${this.hover.label}` : '');
      if (this.player.mouse.left && this.player.enabled && !this._clickLatch) { this._clickLatch = true; this.interact(); }
      if (!this.player.mouse.left) this._clickLatch = false;
    }
  }

  // ---------------------------------------------------------------- talking
  talk(ch) {
    const r = ch.resident, g = this.game;
    const ctx = { day: this.dayKey, weather: this.weather, indoor: this.place.indoor, time: this.time };
    if (!ch.seated) ch.turnTarget = Math.atan2(this.player.pos.x - ch.root.position.x, this.player.pos.z - ch.root.position.z);
    const log = el('div', { class: 'dialog-log', style: { maxHeight: '300px' } });
    const add = (who, text, cls = '') => { log.append(el('div', { class: cls }, el('b', {}, who + ': '), text)); log.scrollTop = 1e6; };
    const speak = (text) => { add(ch.knownName, text); g.say(ch, text); };
    const asked = new Set();
    const first = !this.talked.has(r.id);
    const opts = el('div', { class: 'row', style: { flexWrap: 'wrap' } });
    const ask = (key, label, fn) => {
      const b = el('button', { onclick: () => { if (asked.has(key)) return; asked.add(key); b.disabled = true; add('You', label, 'muted'); fn(); if (first) this.bond(r, 1); } }, label);
      opts.append(b);
    };
    ask('settle', '"How are you settling in?"', () => speak(settleLine(r, ctx)));
    ask('gate', '"About the checkpoint…"', () => {
      const line = memoryLine(r);
      speak(line);
      if (/underwear|pants|accident|what I had on/i.test(line)) { ch.setBlush(0.9); setTimeout(() => ch.setBlush(0.3), 5000); ch.face.flash('sad', 0.4, 2); }
    });
    if (missingItems(r).length) ask('clothes', '"You\'re missing some clothes."', () => { speak(missingLine(r)); if (r.spec.sex !== 'male' || missingItems(r).length > 1) ch.setBlush(0.6); });
    ask('chat', '"Just wanted to say hello."', () => {
      if (bandOf(r) === 'warm' && (r.affection || 0) >= 3) { speak(likeLine(r)); ch.setBlush(0.5); ch.face.flash('happy', 0.6, 2.5); }
      else speak(byeLine(r) === '...' ? '...' : bandOf(r) === 'cold' ? "Hello. Is that all?" : "Hello to you too!");
      if (first) this.bond(r, 1);
    });
    const content = el('div', { style: { width: '520px' } }, log, opts,
      el('div', { class: 'row' }, el('button', { class: 'primary', onclick: () => m.close() }, 'Goodbye')));
    const m = this.ui.modal(content, {
      title: ch.knownName,
      onClose: () => {
        const bye = byeLine(r);
        g.say(ch, bye);
        if (!ch.seated) setTimeout(() => { ch.turnTarget = ch.homeYaw; }, 2500);
        r.met = (r.met || 0) + (first ? 1 : 0);
        r.lastMet = this.dayKey;
        this.talked.add(r.id);
      },
    });
    speak(greeting(r));
    ch.face.flash(bandOf(r) === 'cold' ? 'angry' : 'happy', 0.4, 1.8);
  }
  // affection grows a little with every first conversation of a day off
  bond(r, v) { r.affection = clamp((r.affection || 0) + v, -20, 50); }

  // ---------------------------------------------------------------- moving around
  async travel(to) {
    if (to === 'home') {
      const ok = await this.ui.confirm('Go home', 'End your day off and get some sleep? Your next shift starts in the morning.', 'Go home');
      if (ok) this.finish();
      return;
    }
    if (this.ti >= TIMES.length - 1) {
      const ok = await this.ui.confirm('It\'s late', 'It is the middle of the night. Head home and end your day off?', 'Go home', 'Stay a while');
      if (ok) this.finish();
      return;
    }
    this.busy = true;
    audio.step?.();
    for (let t = 0; t <= 1; t += 0.1) { this.engine.fade = t; await sleep(16); }
    const from = this.place.id;
    this.ti++;
    await this.enter(to, from);
    for (let t = 1; t >= 0; t -= 0.1) { this.engine.fade = t; await sleep(16); }
    this.engine.fade = 0;
    this.busy = false;
    this.ui.toast(`${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}`);
  }

  finish() {
    this.dispose();
    this._finish?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.unhook?.();
    window.removeEventListener('keydown', this._key);
    this.engine.renderer.domElement.removeEventListener('click', this._click);
    document.removeEventListener('pointerlockchange', this._plc);
    this.ui.prompt('');
    this.clearPlace();
    this.sky.dispose();
    const g = this.game, s = this._saved;
    this.player.world = s.world;
    this.player.toolGroup.visible = s.tools;
    this.engine.renderer.toneMappingExposure = s.exposure;
    this.ui.onModalChange = s.onModal;
    this.engine.setScene(s.scene);
  }
}
