// A day off inside the Haven: walk its places, find the residents you let in, talk to them.
// The day runs Morning -> Afternoon -> Evening -> Night; moving to another place takes you into
// the next part of the day. Going home ends the day off and starts the next shift.
import { HavenLife } from './life.js';
import { AptMode } from './aptMode.js';
import { JailMode, buildCell, imprison, inmatesOf, jailOf, progressOf } from './jail.js';
import { Activities } from './activities.js';
import { GameNight } from './gameNight.js';
import { WORE_GIFT } from './apartment.js';
import * as THREE from 'three';
import { RNG, el, clamp, sleep, sexed } from '../util.js';
import { keys as KB, K, keyName } from '../keys.js';
import { stripActions } from '../emotes.js';
import { audio } from '../audio.js';
import { buildVisitorCharacter, dailyUnderwear, underwearFeel } from '../visitor.js';
import { applyGraft, graftId } from '../vrm/grafts.js';
import { Sky, TIMES, TIME_LABEL, WEATHERS, WEATHER_LABEL, WET_WEATHER } from './sky.js';
import { placeAtRest } from '../beds.js';
import { LOCATIONS, buildLocation } from './locations.js';
import { scheduleResidents } from './residents.js';
import { sincerityOf, advanceHaven, openCases, nextClue, rumourLine, nothingLine, deflectLine, ACCUSE, SPARE_ASK, BOUNTIES, caseTitle, caseHead, caseCrime, caseThing, SICK } from './cases.js';
import { QUESTIONS, askAbout, knownHTML } from './personal.js';
import { tierOf, heartsHTML, pickTopics, shuffleAnswers, react, CONFESS, CONFESS_YES, CONFESS_NO, SWEET_GREET, COMPLIMENT } from './hangout.js';
import { tasteOf, judge, fabricsFor, priceOf, COLORS, FABRIC_NAME, THANKS, GRUDGING } from './tailor.js';
import { exposureOf, shameOf, noticedLine, caughtLine, politeLine, aboutLine, officerNote, isFlirty } from './exposure.js';
import { memoryLine, missingLine, missingItems, bandOf, toneOf } from './talk.js';
import { greetLine, settleLine, byeLine, likeLine, helloBackLine, newsLine, gossipLine, liveTopic } from '../speech/haven.js';
import { profileOf } from './personal.js';
import { fresh } from '../speech/fresh.js';

const pickL = fresh; // the line heard least recently (speech/fresh.js)
const faceYaw = (from, to) => Math.atan2(to.x - from.x, to.z - from.z); // a character at `from` facing `to`
const lookYaw = (from, to) => Math.atan2(-(to.x - from.x), -(to.z - from.z)); // the officer's camera yaw
const hipHeight = (ch) => ch.animator.hipsRest.y * (ch.vrm.scene.scale.x || 1);
// how a hangout starts (anywhere, or at a particular place) and how it ends (by how it went)
const HANG_OPEN = {
  any: {
    shy: ["It's peaceful here, isn't it?", "I'm glad you asked me. Really.", "I don't usually... do this. Sit with people. It's nice.", "Um. So. Hi. Again."],
    bold: ["So! Officer. Tell me things.", "Finally, some decent company.", "Right, you've got me for a couple of hours. Make it count.", "I was hoping you'd ask."],
    gruff: ["Good spot.", "Quiet. I like it.", "...Alright. I've got time.", "Sit, then."],
  },
  meal: {
    shy: ["This is nice... thank you for the food.", "I haven't eaten with anyone in a long time.", "It smells so good. Thank you."],
    bold: ["Free food and good company. Perfect.", "You're paying, so I'm getting dessert.", "Now this is a proper day off!"],
    gruff: ["Food's better with company. Don't tell anyone I said that.", "...Thanks for the meal.", "Hot food. Can't argue with that."],
  },
  square: { shy: ["I like listening to the fountain."], bold: ["Best seat in the Haven!"], gruff: ["Busy today. Doesn't bother me here."] },
  gardens: { shy: ["The flowers are out. Look."], bold: ["Smell that? Actual growing things!"], gruff: ["Good soil here. Someone cares for it."] },
  rampart: { shy: ["It's a little windy... but the view's worth it."], bold: ["You can see forever from up here!"], gruff: ["Good place to think."] },
  bathhouse: { shy: ["The water's so warm..."], bold: ["Ahh. This is the life."], gruff: ["...Needed this."] },
  library: { shy: ["We have to whisper here. I like that."], bold: ["Don't tell the librarian I'm loud."], gruff: ["Quiet in here. Good."] },
  workshop: { shy: ["Everyone here is so busy. I like watching."], bold: ["Smell that? Hot metal and sawdust!"], gruff: ["Honest work going on here."] },
  reservoir: { shy: ["The water's so calm today."], bold: ["Bet I can skip a stone further than you."], gruff: ["Nice and still out here."] },
};
const HANG_BYE = {
  warm: {
    shy: ["Thank you for today. I mean it.", "Can we do this again sometime? Soon?", "I'll be thinking about this all week.", "*squeezes your hand quickly, then lets go* Bye..."],
    bold: ["That was fun! Same time next week?", "You're good company, officer. The best.", "Don't you dare skip your next day off.", "Best afternoon I've had in ages!"],
    gruff: ["...That was alright. More than alright.", "Good talk. Come find me again.", "I enjoyed that. Don't tell anyone.", "...Thanks. I mean it."],
  },
  ok: {
    shy: ["That was nice. Thank you.", "I should go... but thank you.", "See you around?"],
    bold: ["Not bad, officer. Not bad.", "Right! Places to be. See you!", "We should do this again."],
    gruff: ["Good talk.", "Alright. See you.", "Hm. That was fine."],
  },
  cool: {
    shy: ["I... should probably go now.", "Um. Thanks for the time, I guess.", "Maybe another day..."],
    bold: ["Well! That happened.", "I'm off. See you around, I suppose.", "Bit awkward, huh? Never mind."],
    gruff: ["I'm going.", "That's enough for today.", "...Right. Bye."],
  },
};

// What a resident wears today. Everything they own (what they kept from the checkpoint plus what
// was bought for them) is in their wardrobe; each day they pick one garment of each kind. A dress or
// jumpsuit does instead of pants or a skirt. Accessories are all worn. The pick is fixed for the day.
function dailyOutfit(r, ch, dayKey, prefer = null) {
  const owned = [...new Set([...(r.wardrobe || []), ...r.wearing])].filter((id) => ch.items.has(id) && !(r.burned || []).includes(id) && !(r.lost || []).includes(id));
  r.wardrobe = owned;
  if (!prefer && r.outfitPick?.day === dayKey) return r.outfitPick.ids.filter((id) => owned.includes(id));
  const cat = (id) => ch.items.get(id).category;
  const by = {};
  for (const id of owned) (by[cat(id)] ||= []).push(id);
  // the outfit they arrived in had a dress over trousers: then the two go together
  const layered = (r.spec.layered ??= r.wearing.some((id) => ch.items.get(id)?.category === 'onepiece') && r.wearing.some((id) => ch.items.get(id)?.category === 'bottom'));
  const rng = new RNG(((r.spec.seed ^ Math.imul(dayKey + 7, 0x2c1b3c6d)) >>> 0));
  const pick = (list) => (prefer && list.includes(prefer) ? prefer : rng.pick(list));
  const ids = [];
  let dress = false;
  if (by.onepiece?.length && by.bottom?.length && !layered) dress = prefer ? cat(prefer) === 'onepiece' || (cat(prefer) !== 'bottom' && rng.chance(0.5)) : rng.chance(by.onepiece.length / (by.onepiece.length + by.bottom.length));
  else dress = !!by.onepiece?.length;
  for (const [c, list] of Object.entries(by)) {
    if (c === 'accessory') { ids.push(...list); continue; }
    if (c === 'onepiece' && !dress) continue;
    if (c === 'bottom' && dress && !layered) continue;
    ids.push(pick(list));
  }
  r.outfitPick = { day: dayKey, ids };
  return ids;
}

// how far the hip joint sits above the seat: people rest on the backs of their thighs, which lie
// below the hip sockets by half the thigh's thickness (measured on this body, in metres)
const _bm = new THREE.Matrix4();
function seatOffset(ch) {
  if (ch._seatOff != null) return ch._seatOff;
  let off = 0.11;
  const S = ch.surfBody, mesh = S?.mesh;
  const bp = (name) => {
    const node = ch.vrm.humanoid.getRawBoneNode(name), i = node && mesh?.skeleton ? mesh.skeleton.bones.indexOf(node) : -1;
    if (i < 0) return null;
    return new THREE.Vector3().setFromMatrixPosition(_bm.copy(mesh.skeleton.boneInverses[i]).invert()).applyMatrix4(_bm.copy(mesh.bindMatrix).invert());
  };
  const hips = bp('hips'), lu = bp('leftUpperLeg'), ru = bp('rightUpperLeg');
  if (hips && lu && ru && S.vertBone) {
    const legY = (lu.y + ru.y) / 2, P = S.bindPos;
    let z0 = Infinity, z1 = -Infinity;
    for (const v of S.usedVerts) {
      const b = S.vertBone[v];
      if (b !== 'leftUpperLeg' && b !== 'rightUpperLeg') continue;
      const y = P[v * 3 + 1];
      if (y < legY - 0.17 || y > legY - 0.07) continue;
      z0 = Math.min(z0, P[v * 3 + 2]); z1 = Math.max(z1, P[v * 3 + 2]);
    }
    const thigh = z1 > z0 ? (z1 - z0) / 2 : 0.07;
    off = clamp(hips.y - legY + thigh, 0.06, 0.24);
  }
  return (ch._seatOff = off * (ch.vrm.scene.scale.x || 1));
}

// The day off runs on a clock (minutes since midnight). Walking around passes time
// slowly, moving between places takes a short walk, and spending time with someone
// takes a couple of hours. The part of the day (and so who is where) follows the clock.
const DAY_START = 8 * 60, DAY_END = 24 * 60;
const MINUTES_PER_SECOND = 0.25; // about 4 real minutes per game hour
const TRAVEL_MINUTES = 20, HANGOUT_MINUTES = 120;
const slotOf = (m) => (m < 12 * 60 ? 0 : m < 17 * 60 ? 1 : m < 21 * 60 ? 2 : 3);
const clockText = (m) => { const h = Math.floor(m / 60) % 24, mm = Math.floor(m % 60); return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; };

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
    this.setupDay();
    advanceHaven(this.game, this.dayKey); // what happened in the Haven since the last day off
    await this.enter('square', null);
    this.showBulletin();
    this.ui.toast(`Day off. ${WEATHER_LABEL[this.weathers[0]]} ${TIME_LABEL[TIMES[0]].toLowerCase()}, 08:00; you have until midnight. Walk the Haven and see how the people you let in are getting on.`, '', 7);
    return this.done;
  }

  // the day's weather and clock, the Haven's own scene, and the officer's controls
  setupDay({ evening = false } = {}) {
    const g = this.game;
    this.dayKey = g.day;
    const rng = new RNG((g.day * 2654435761) >>> 0);
    // one weather for the day, sometimes changing in the evening
    const base = rng.weighted([['clear', 3], ['cloudy', 2], ['rain', 2], ['wind', 1.5], ['fog', 1], ['snow', 0.8], ['storm', 0.8]]);
    // the weather can turn later in the day (snow only on a cold day, storms only when it was already grey)
    this.weathers = TIMES.map((t, i) => (i >= 2 && rng.chance(0.3) ? rng.pick(WEATHERS.filter((w) => (w !== 'snow' || base === 'snow') && (w !== 'storm' || ['rain', 'cloudy', 'wind'].includes(base)))) : base));
    this.minutes = evening ? 19 * 60 : DAY_START;
    this.ti = slotOf(this.minutes); // part of the day the current place was built for
    this.talked = new Set();
    this.hungOut = new Set(); // residents already spent time with today
    this.complimented = new Set();
    this.rumoured = new Set(); // asked for gossip today
    this.cluesFound = new Set(); // clue props examined today
    this.exposureSeen = new Set(); // residents who already reacted to the officer seeing them in underwear
    this.politeDone = new Set();
    this.learnedToday = new Set(); // personal facts learned on this day off
    this.clock = 0;
    this.companion = null; // a resident following the officer (to the tailor)
    this.scene = new THREE.Scene();
    this.sky = new Sky(this.scene);
    this.sky.onThunder = (far) => this.thunder(far);
    this._saved = { scene: g.scene, world: this.player.world, tools: this.player.toolGroup.visible, tool: this.player.tool, exposure: this.engine.renderer.toneMappingExposure, onModal: this.ui.onModalChange };
    g.active = false;
    this.player.world = null;
    this.player.setTool('hand');
    this.player.toolGroup.visible = false;
    this._saved.toolbar = this.ui.toolbarEl.style.display;
    this.ui.toolbarEl.style.display = 'none'; // no checkpoint tools on a day off
    this.ui.onModalChange = () => this.onModalChange();
    this._key = (e) => this.onKey(e);
    window.addEventListener('keydown', this._key);
    this._click = () => { if (!this.ui.modalOpen && !g.paused && this.active && !this.inScene) this.player.lock(); };
    this.engine.renderer.domElement.addEventListener('click', this._click);
    this._plc = () => this.onPointerLockChange();
    document.addEventListener('pointerlockchange', this._plc);
    this.raycaster = new THREE.Raycaster();
    this.unhook = this.engine.add((dt) => this.update(dt));
    this.done = new Promise((res) => { this._finish = res; });
  }

  get time() { return TIMES[this.ti]; }
  get weather() { return this.weathers[this.ti]; }

  // build a place and fill it with whoever is there at this time of day
  async enter(id, from) {
    const comp = this.companion?.resident || null; // comes along to the next place
    const seq = this._enterSeq = (this._enterSeq || 0) + 1; // a newer enter() supersedes this one
    this.active = false;
    this.player.enabled = false;
    this.ui.prompt('');
    const aptR = id.startsWith('apt:') ? this.game.residents.find((r) => 'apt:' + r.id === id) : null;
    const cellR = id.startsWith('cell:') ? this.game.residents.find((r) => 'cell:' + r.id === id) : null;
    const title = aptR ? `${aptR.spec.card.first}'s apartment` : cellR ? `${cellR.spec.card.first}'s cell` : LOCATIONS[id].name;
    this.app.loading(`${title} · ${TIME_LABEL[this.time]}`, 0.1);
    this.game.moments.reset();
    this.clearPlace();
    const P = aptR ? this.buildApt(aptR, from) : cellR ? buildCell(this.scene, cellR, this.dayKey) : buildLocation(id, this.scene);
    if (!aptR) this.aptInfo = null;
    this.aptTools(!!aptR);
    this.place = P;
    this.player.world = P;
    P.scene = this.scene;
    this.sky.set(this.time, this.weather, { indoor: P.indoor, renderer: this.engine.renderer, scene: this.scene });
    P.setLamps(P.indoor ? 1 : this.sky.lampLevel);
    P.setWindows(this.sky.windowColor, this.time === 'night', P.indoor);
    this.aptLight();
    const wet = !P.indoor && WET_WEATHER.includes(this.weather);
    // snow settles on the ground
    if (!P.indoor && this.weather === 'snow') {
      const snowMat = P.std({ color: 0xf4f6f8, roughness: 0.9, transparent: true, opacity: 0.72, depthWrite: false });
      for (const m of P.snowGround || []) { const sm = new THREE.Mesh(m.geometry, snowMat); sm.position.copy(m.position); sm.position.y += 0.015; sm.rotation.copy(m.rotation); sm.receiveShadow = true; P.group.add(sm); }
    }
    for (const pd of P.puddles) pd.material.opacity = wet ? 0.75 : 0;
    this.engine.setScene(this.scene);
    const at = (from && (P.arrive?.[from] || (from.startsWith('apt:') && P.arrive?.complex) || (from.startsWith('cell:') && P.arrive?.jail))) || P.spawn;
    this.player.teleport(at.pos, at.yaw, -0.05);
    // residents
    const sched = scheduleResidents(this.game.residents, this.dayKey, this.time, this.weather);
    const here = aptR || cellR ? [] : (this.forceList && id === 'library' ? this.forceList : this.forceAll ? this.game.residents.filter((r) => !r.gone && !(r.away > this.dayKey)).slice(0, 6) : sched[id] || []).filter((r) => r !== comp).slice(0, comp ? 5 : 6); // forceAll: testing
    if (aptR) { await this.fillApt(P, seq); if (seq !== this._enterSeq) return; }
    if (cellR) { try { await this.fillCell(P, seq); } catch (e) { console.warn('inmate', e); } if (seq !== this._enterSeq) return; }
    const spots = P.spots.slice();
    const srng = new RNG((this.dayKey * 31 + this.ti * 7 + id.length) >>> 0);
    let n = 0;
    for (const r of here) {
      this.app.loading(`${title} · ${TIME_LABEL[this.time]}`, 0.2 + (0.75 * n++) / Math.max(1, here.length));
      // in the rain, outdoors, people take shelter if they can
      let pool = spots.filter((sp) => (sp.pose === 'lie') === !!(r.away && r.away > this.dayKey)); // patients in beds, visitors on their feet
      if (!pool.length) pool = spots;
      if (wet || (this.weather === 'snow' && !P.indoor)) { const sh = pool.filter((s) => s.shelter); if (sh.length && srng.chance(0.8)) pool = sh; }
      if (!pool.length) break;
      const spot = pool[Math.floor(srng.next() * pool.length)];
      spots.splice(spots.indexOf(spot), 1);
      try { await this.placeResident(r, spot, wet && !spot.shelter, seq, !P.indoor && this.weather === 'snow' && !spot.shelter); } catch (e) { console.warn('resident', e); }
      if (seq !== this._enterSeq) return;
    }
    this.placeClues(P, id, seq);
    // whoever is walking with the officer comes along, a step behind
    if (comp) {
      const back = new THREE.Vector3(Math.sin(at.yaw), 0, Math.cos(at.yaw)).multiplyScalar(1.3);
      const pos = at.pos.clone().add(back).add(new THREE.Vector3(Math.cos(at.yaw), 0, -Math.sin(at.yaw)).multiplyScalar(0.5));
      P.collide(pos, 0.3);
      try {
        const ch = await this.placeResident(comp, { pos, yaw: faceYaw(pos, at.pos), pose: 'stand' }, false, seq);
        if (seq !== this._enterSeq) return;
        this.companion = ch;
      } catch (e) { console.warn('companion', e); }
    }
    this.app.doneLoading();
    this.updateHUD();
    this.active = true;
    if (!this.ui.modalOpen) this.player.enabled = true;
    if (aptR) this.aptWelcome();
  }

  async placeResident(r, spot, soaked, seq = this._enterSeq, cold = false, { atHome = false } = {}) {
    // clothes bought at the tailor: remade in another fabric or colour
    const cu = r.custom || {};
    const spec = Object.keys(cu).length ? { ...r.spec, look: { ...r.spec.look,
      itemFabric: { ...(r.spec.look.itemFabric || {}), ...Object.fromEntries(Object.entries(cu).filter(([, v]) => v.fabric).map(([k, v]) => [k, v.fabric])) },
      itemColor: { ...(r.spec.look.itemColor || {}), ...Object.fromEntries(Object.entries(cu).filter(([, v]) => v.color).map(([k, v]) => [k, v.color])) } } } : r.spec;
    let spec2 = r.grafts?.length ? { ...spec, look: { ...spec.look, grafts: [...(spec.look.grafts || []), ...r.grafts] } } : spec;
    // once you've got to know them, they're no longer stuck in what they wore at the gate: a different set each day
    const metDay = r.firstMetDay ?? (r.met ? r.lastMet : null);
    if (metDay != null && this.dayKey > metDay) spec2 = { ...spec2, ...dailyUnderwear(r.spec, this.dayKey) };
    // what the officer left in their dresser, worn on the next day off
    const du = r.designedUw;
    if (du && this.dayKey > du.setDay && (du.wornDay == null || du.wornDay === this.dayKey)) {
      du.wornDay = this.dayKey;
      spec2 = { ...spec2, underwear: du.underwear, uwFeel: underwearFeel(du.underwear, r.spec.sex, r.spec.personality, r.spec.seed ^ this.dayKey) };
    }
    r.todayFeel = spec2.uwFeel;
    // washed at the checkpoint: no blood or dirt on the skin. Clothes they kept are still torn, and a
    // bloodstain fades in the wash but stays; anything new or remade at the tailor is whole and clean.
    const keep = (m) => Object.fromEntries(Object.entries(m || {}).filter(([id]) => r.wearing.includes(id) && !cu[id] && !(r.grafts || []).some((g) => g.id === id)));
    spec2 = { ...spec2, body: { ...spec2.body, blood: false, dirt: 0, grime: 0 }, damage: keep(spec2.damage), bloody: keep(spec2.bloody) };
    // residents' clothes have been laundered (or are new from the tailor): never the state they arrived in
    const ch = await buildVisitorCharacter(spec2, this.game.modelsById, { lowRes: true, cleanClothes: true });
    r.wearing = dailyOutfit(r, ch, this.dayKey);
    const bathing = this.place?.bath && !spot.bed;
    for (const it of ch.items.values()) if (!['underwear', 'fixed'].includes(it.category)) ch.setItemVisible(it.id, !bathing && r.wearing.includes(it.id));
    // at home: underwear, maybe a top and socks
    const homeVis = atHome ? this.homeOutfit(r, ch) : null;
    for (const e of ch.bodyExtras || []) e.obj.visible = false;
    ch.knownName = `${r.spec.card.first} ${r.spec.card.last}`;
    ch.resident = r;
    ch.havenSpot = spot;
    ch.face.attitude = clamp(((r.favor ?? 0) + (r.affection || 0) * 2) / 100, -1, 1);
    const band = bandOf(r);
    ch.face.setBase(band === 'warm' ? { happy: 0.25 } : band === 'cold' ? { angry: 0.15, sad: 0.15 } : {});
    ch.root.position.copy(spot.pos);
    ch.root.rotation.y = spot.yaw;
    ch.homeYaw = spot.yaw;
    ch.turnTarget = null;
    if (spot.pose === 'lie' && spot.bed) {
      placeAtRest(ch, spot.bed);
      ch.seated = true; ch.lying = true;
    } else if (spot.pose === 'sit') {
      ch.animator.sitDrop = hipHeight(ch) - (spot.seatH || 0.46) - seatOffset(ch);
      ch.animator.setPose('sit', true);
      ch.seated = true;
    } else ch.animator.setPose('idle', true);
    // sickness and injuries show
    if (r.flags.infected && (r.sev || 0) >= 2) { ch.setSweat(Math.min(0.85, 0.12 * r.sev)); ch.face.setBase({ sad: Math.min(0.6, 0.1 * r.sev) }); }
    if (r.hurt && this.dayKey - r.hurt < 4) ch.face.setBase({ sad: 0.4 });
    // the weather on them
    if (bathing) { ch.setWetAll(0.55); ch.setHairWet(0.6); ch.setBlush(['shy', 'nervous', 'polite'].includes(r.spec.personality) ? 0.35 : 0.12); }
    else if (soaked) { ch.setWetAll(0.75); ch.setHairWet(0.8); ch.setClothWet(0.7); }
    else if (WET_WEATHER.includes(this.weather)) ch.setHairWet(0.2);
    if (cold) ch.animator.shiver = 0.35;
    // underwear on show: they know it, and it shows in how they stand
    ch.exposed = ch.lying ? null : exposureOf(homeVis ? { ...r, wearing: homeVis } : r, ch, bathing);
    ch.shame = ch.exposed ? shameOf(r, ch.exposed) * (homeVis ? 0.55 : 1) : 0; // their own home: less to mind
    if (ch.exposed && homeVis) ch.exposed.home = true;
    ch.baseBlush = bathing ? (['shy', 'nervous', 'polite'].includes(r.spec.personality) ? 0.35 : 0.12) : 0;
    if (ch.exposed) {
      ch.baseBlush = Math.max(ch.baseBlush, ch.shame * 0.45);
      ch.setBlush(ch.baseBlush);
      if (!ch.seated && ch.shame > 0.3) { ch.animator.armStyle = ch.exposed.bra ? 'hug' : 'modest'; ch.animator.styleLock = true; }
      if (ch.shame > 0.55) ch.animator.lookWeight = 0.3; // can't quite meet your eyes
    }
    if (seq !== this._enterSeq) { ch.dispose(); return null; } // the officer already moved on
    this.scene.add(ch.root);
    for (let i = 0; i < 4; i++) ch.update(1 / 30);
    this.chars.push(ch);
    return ch;
  }

  clearPlace() {
    this.companion = null;
    for (const ch of this.chars) { this.scene.remove(ch.root); ch.dispose(); }
    this.chars = [];
    this.place?.dispose();
    this.place = null;
  }

  updateHUD() {
    const left = DAY_END - this.minutes;
    const lt = left <= 0 ? 'Past midnight: time to head home' : left < 60 ? `${Math.ceil(left)} min until midnight` : `${Math.floor(left / 60)} h ${Math.floor(left % 60)} min until midnight`;
    this._hudMin = Math.floor(this.minutes);
    if (this.gameNight) {
      this.ui.dayInfo(`<b>GAMES NIGHT</b><br>${clockText(this.minutes)} · ${this.place.title || LOCATIONS[this.place.id].name}<br><span class="muted">Nothing tonight is saved</span>`);
      this.ui.objective('Walk up to a reading table and press <kbd>E</kbd> to play with whoever\'s here. The door takes you back to the main menu.');
      return;
    }
    this.ui.dayInfo(`<b>DAY OFF</b> · after day ${this.dayKey}<br>${clockText(this.minutes)} · ${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}<br>${this.place.title || LOCATIONS[this.place.id].name}<br><span class="muted">${lt}</span>`);
    const n = this.chars.length;
    if (this.companion) { this.ui.objective(`${this.companion.knownName} is walking with you. Take ${sexed('{them}', this.companion.resident.spec.sex)} to the <b>tailor's stall</b> in the Market Square (east side).`); return; }
    const oc = openCases(this.game).length;
    const cases = oc ? `<br><span class="bad">${oc} open case${oc > 1 ? 's' : ''}</span> <span class="muted">(notice board in the Canteen · notebook: <kbd>${keyName(KB.idcard)}</kbd>)</span>` : '';
    if (this.place.cell) {
      const nm = this.place.cell.spec.card.first;
      this.ui.objective(`${nm} is behind the bars. Press <kbd>E</kbd> near ${nm} to talk; the guard's ledger is on the desk.` + cases);
      return;
    }
    if (this.place.apt) {
      const nm = this.place.title.replace(/'s apartment$/, '');
      this.ui.objective((n ? `${nm} is home. Press <kbd>E</kbd> near ${nm} to talk or do something together; the hotbar works here.` : `${nm} isn't home. Look around, search furniture with <kbd>E</kbd>, and use your tools (hotbar).`) + cases);
      return;
    }
    this.ui.objective((n ? `${n} of your residents ${n > 1 ? 'are' : 'is'} here. Walk up and press <kbd>E</kbd> to talk.` : 'Nobody you know is here right now. Try somewhere else (moving on takes time).') + cases);
  }

  // ---------------------------------------------------------------- input
  onKey(e) {
    if (!this.active || this.game.paused) return;
    const top = this.ui.topModal;
    if (!top && this.ui.choicePrompt?.keys?.(e) === true) return;
    if (!top && this.inScene) { if (e.code === 'Escape') this.app.pause(); else this.sceneKey?.(e); return; }
    if (top) { if (e.code === 'Escape') { e.preventDefault(); this.ui.closeTop(); } else top.keys?.(e); return; }
    if (e.code === KB.interact) this.interact();
    else if (e.code === KB.idcard && !this.busy) this.openNotebook();
    else if (this.place?.apt) this.aptKey(e);
  }
  // the officer's notebook: every case, what's been learned, and what still needs doing
  openNotebook() {
    const g = this.game;
    const cases = openCases(g), R = g.residents || [];
    const who = (id) => R.find((r) => r.id === id);
    const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    // a page of a pocket notebook: ruled, a margin, written by hand
    let h = `<div class="nb-head"><span class="nb-title">Case notes</span><span class="nb-date">Day ${this.dayKey}</span></div>`;
    h += '<h4>Open cases</h4>';
    if (!cases.length) h += '<p class="nb-quiet">Nothing open. The Haven is quiet.</p>';
    for (const c of cases) {
      const ready = c.clues.length >= c.need;
      h += `<div class="nb-case${ready ? ' ready' : ''}"><div class="nb-case-head"><span class="nb-box">${ready ? '!' : ''}</span>${esc(caseHead(c))} <span class="nb-aside">(day ${c.opened})</span></div>`;
      if (c.kind === 'smuggling') h += `<div>Contraband: <u>${esc(caseThing(c))}</u></div>`;
      if (c.victim && who(c.victim)) h += `<div>Victim: ${esc(who(c.victim).spec.card.first + ' ' + who(c.victim).spec.card.last)}</div>`;
      h += c.clues.length ? `<div>Suspect: ${c.clues.map((x) => `<span class="nb-clue">${esc(x)}</span>`).join(', ')}</div>` : '<div class="nb-aside">No leads yet: ask around, look around, search apartments.</div>';
      if (c.notes?.length) h += `<div>Found: ${c.notes.map(esc).join('; ')}</div>`;
      h += ready ? '<div class="nb-ready">Enough to accuse the right person!</div>' : `<div class="nb-aside">Evidence ${'&#9632;'.repeat(c.clues.length)}${'&#9633;'.repeat(Math.max(0, c.need - c.clues.length))} ${c.clues.length}/${c.need}</div>`;
      if (c.wrong) h += `<div class="nb-wrong">Accused the wrong person${c.wrong > 1 ? ` &times;${c.wrong}` : ''}. Careful.</div>`;
      h += '</div>';
    }
    const closed = (g.cases || []).filter((c) => c.status !== 'open').slice(-8).reverse();
    if (closed.length) {
      h += '<h4>Closed</h4>';
      for (const c of closed) {
        const s = who(c.suspect), name = s ? `${s.spec.card.first} ${s.spec.card.last}` : '?';
        const how = { solved: `${name} arrested`, spared: s?.chance ? `${name} given one more chance${s.chance.settled ? (s.chance.genuine ? ': kept their word' : ': broke it') : ''}` : `settled quietly with ${name}`, failed: 'never solved', closed: 'closed' }[c.status];
        h += `<div class="nb-closed"><s>${esc(caseHead(c))}</s> &mdash; ${esc(how)}</div>`;
      }
    }
    const held = inmatesOf(g);
    if (held.length) {
      h += '<h4>Holding cells</h4>';
      for (const r of held) { jailOf(r, g); const pr = progressOf(r); h += `<div class="nb-note">${esc(r.spec.card.first + ' ' + r.spec.card.last)}${r.jail.kind === 'refuge' ? ' <span class="nb-aside">(refuge)</span>' : ''} &mdash; ${pr.label.toLowerCase()} ${pr.reform}%</div>`; }
    }
    const notes = (g.notebook || []).slice(-12).reverse();
    if (notes.length) { h += '<h4>Notes</h4>'; for (const n of notes) h += `<div class="nb-note"><span class="nb-aside">Day ${n.day}:</span> ${esc(n.text)}</div>`; }
    const page = el('div', { class: 'nb-page' }); page.innerHTML = h;
    const box = el('div', { class: 'notebook' }, el('div', { class: 'nb-rings' }, ...Array.from({ length: 9 }, () => el('i'))), page);
    const m = this.ui.modal(box, { cls: 'notebook-modal' });
    m.keys = (e) => { if (e.code === KB.idcard) m.close(); };
  }
  onModalChange() {
    const open = this.ui.modalOpen;
    this.player.enabled = !open && !this.game.paused && this.active && !this.inScene;
    clearTimeout(this._relock);
    if (open) { this.player.unlock(); return; }
    this._relock = setTimeout(() => { if (!this.ui.modalOpen && !this.game.paused && this.active && !this.inScene) this.player.lock(); }, 120);
  }
  onPointerLockChange() {
    if (!this.active) return;
    if (!this.player.locked && !this.ui.modalOpen && !this.game.paused && !this.inScene) this.app.pause();
    if (this.player.locked && (this.ui.modalOpen || this.game.paused)) { this.player.unlock(); return; }
    if (this.player.locked && !this.inScene) this.player.enabled = true;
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
      if (ch.lying) { const hp = ch.boneWorld('hips'), hd = ch.boneWorld('head'); a.copy(hp); b.copy(hd); }
      else { a.copy(ch.root.position).y += 0.3; b.copy(ch.root.position).y += h; }
      const dist2 = seg.distanceSqToSegment(a, b, pr, ps);
      const t = pr.distanceTo(o);
      if (dist2 < 0.3 * 0.3 && t < 3 && (!best || t < best.distance)) best = { distance: t, label: `Talk to ${ch.knownName} <span class="muted">(${this.game.attitudeLabel((ch.resident.favor ?? 0) + (ch.resident.affection || 0) * 2, ch.resident.admire)})</span>`, action: () => this.talk(ch) };
    }
    this.raycaster.set(o, d); this.raycaster.far = 3.2;
    const hits = this.raycaster.intersectObjects(this.place.exits.map((x) => x.mesh), false);
    if (hits.length && (!best || hits[0].distance < best.distance)) {
      const exs = this.place.exits.filter((x) => x.mesh === hits[0].object);
      const ex = exs[0];
      const act = (x) => () => (x.to === 'complex' ? this.openComplex() : x.to === 'jail' ? this.openJail() : x.to === 'ledger' ? this.cellLedger() : this.place.cell && x.to.startsWith('look:') ? this.cellLook(+x.to.slice(5)) : x.to === 'dresser' || x.to.startsWith('look:') || x.to.startsWith('search:') ? this.aptAction(x) : this.travel(x.to));
      // in an apartment: one thing can be looked at, searched, or used
      if (this.place.apt && exs.length > 1) {
        best = { distance: hits[0].distance, label: exs.map((x) => this.aptLabel(x)).join(' · '), action: () => {
          const m = this.ui.modal(el('div', { class: 'col', style: { width: '320px' } }, ...exs.map((x) => el('button', { onclick: () => { m.close(); act(x)(); } }, x.label.replace(/<[^>]+>/g, '')))), { title: 'What do you do?' });
        } };
        return best;
      }
      if (this.place.cell || ex.to === 'jail') { best = { distance: hits[0].distance, label: ex.label, action: act(ex) }; return best; }
      if (this.place.apt || ex.to === 'complex') { best = { distance: hits[0].distance, label: this.place.apt ? this.aptLabel(ex) : ex.label, action: act(ex) }; return best; }
      best = ex.to === 'board' ? { distance: hits[0].distance, label: ex.label, action: () => this.openBoard() }
        : ex.to.startsWith('game:') ? { distance: hits[0].distance, label: ex.label, action: () => this.openGameTable(+ex.to.slice(5)) }
        : ex.to.startsWith('clue:') ? { distance: hits[0].distance, label: ex.label, action: () => this.examineClue(ex) }
        : ex.to === 'tailor'
        ? { distance: hits[0].distance, label: this.companion ? `Shop for ${this.companion.knownName} at the tailor's` : 'Tailor <span class="muted">(clothes made to measure)</span>', action: () => this.openTailor() }
        : { distance: hits[0].distance, label: ex.label, action: () => this.travel(ex.to) };
    }
    return best;
  }

  // ---------------------------------------------------------------- frame
  update(dt) {
    if (!this.place) return;
    if (this.active && !this.game.paused) this.player.update(dt);
    this.game.moments.update(dt);
    const P = this.place;
    this.sky.update(dt, this.player.pos);
    P.update(dt, this.sky);
    const wind = this.sky.wind;
    const cam = this.engine.camera;
    for (const ch of this.chars) {
      if (ch === this.companion) this.follow(ch, dt);
      if (ch.turnTarget != null && !ch.animator.walking) {
        let diff = ch.turnTarget - ch.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ch.root.rotation.y += diff * Math.min(1, dt * 3);
      }
      const wb = 1.6 * (P.windBoost || 1);
      if (!P.indoor && !ch.lying) ch.setWind(wind.x * wb, wind.y * wb);
      const far = this.player.pos.distanceTo(ch.root.position) > 14;
      ch._acc = (ch._acc || 0) + dt;
      if (!far || ch._acc > 0.2) { ch.update(Math.min(ch._acc, 0.25)); ch._acc = 0; }
      // look at the officer when nearby
      const near = this.player.pos.distanceTo(ch.root.position) < 3.2;
      if (near !== !!ch._looking) { ch._looking = near; ch._glancing = 0; ch.lookAt(near ? cam : null); ch.animator.lookTarget = near ? cam : null; }
      if (this.active && !this.ui.modalOpen && !this.game.paused) this.exposureTick(ch, dt, near, cam);
    }
    this.clock += dt;
    this.aptTick();
    // greetings, overheard chats, stretches and shivers
    try { (this.life || (this.life = new HavenLife(this))).tick(dt); } catch (e) { if (!this._lifeErr) { this._lifeErr = true; console.warn('haven life', e); } }
    if (this.active && !this.game.paused && !this.busy) this.passTime(dt * MINUTES_PER_SECOND);
    if (this.ui.modalOpen && this.hover) { this.hover = null; this.ui.prompt(''); }
    if (this.active && !this.game.paused && !this.ui.modalOpen && !this.inScene) {
      const prev = this.hover;
      this.hover = this.findHover();
      if (prev?.label !== this.hover?.label) this.ui.prompt(this.hover ? `<kbd>E</kbd> ${this.hover.label}` : '');
      if (this.player.mouse.left && this.player.enabled && !this._clickLatch) { this._clickLatch = true; this.interact(); }
      if (!this.player.mouse.left) this._clickLatch = false;
    }
  }

  // ---------------------------------------------------------------- talking
  // what the line builders need to know about the day (speech/haven.js)
  speechCtx() {
    const g = this.game;
    return { dayKey: this.dayKey, weather: this.weather, time: this.time, place: this.place, residents: g.residents || [], news: g.havenNews || [], profile: (r) => profileOf(r, g.residents || []) };
  }
  talk(ch) {
    if (this.place?.cell && this.place.cell === ch.resident) return this.cellTalk(ch);
    const r = ch.resident, g = this.game;
    const ctx = { day: this.dayKey, weather: this.weather, indoor: this.place.indoor, time: this.time };
    if (!ch.seated) ch.turnTarget = Math.atan2(this.player.pos.x - ch.root.position.x, this.player.pos.z - ch.root.position.z);
    // the talk box only holds the choices: what they say shows as subtitles
    const add = () => {};
    const speak = (text) => { text = sexed(text, ch.resident?.spec?.sex || ch.spec?.sex); add(ch.knownName, text); g.say(ch, text); };
    const whisper = (text) => { add(ch.knownName, text); g.say(ch, text, undefined, null, { emotion: 'whisper' }); }; // gossip is said quietly
    const asked = new Set();
    const first = !this.talked.has(r.id);
    const opts = el('div', { class: 'row', style: { flexWrap: 'wrap' } });
    const ask = (key, label, fn) => {
      const b = el('button', { onclick: () => { if (asked.has(key)) return; asked.add(key); b.disabled = true; add('You', label, 'muted'); fn(); if (first) this.bond(r, 1); } }, label);
      opts.append(b);
    };
    const exposedOther = this.chars.find((o) => o !== ch && o.exposed && !o.exposed.bath && o.resident.id !== r.id);
    ask('settle', '"How are you settling in?"', () => speak(exposedOther && !ch.exposed && Math.random() < 0.4 ? aboutLine(r, exposedOther.knownName, exposedOther.resident?.spec?.sex) : settleLine(r, this.speechCtx())));
    // what's going on in their life: something new most days
    ask('news', '"What\'s new with you?"', () => {
      const sc = this.speechCtx();
      const line = bandOf(r) !== 'cold' ? newsLine(r, sc) || (Math.random() < 0.6 && gossipLine(r, sc)) : null;
      speak(line || settleLine(r, sc));
    });
    // at home: things to do together
    if (this.place.apt === r) this.aptActivityButtons(ch, opts, add, speak, () => m.close());
    // wearing what the officer left in their dresser
    if (r.designedUw?.wornDay === this.dayKey && !r.designedUw.told) {
      r.designedUw.told = true;
      setTimeout(() => { speak(pickL(WORE_GIFT[toneOf(r)])); this.blushFor(ch, 1, 5); ch.face.flash('happy', 0.5, 2.5); }, 2400);
    }
    if (ch.exposed && !ch.exposed.bath && !this.politeDone.has(r.id)) ask('polite', '"Sorry. I\'ll keep my eyes up."', () => {
      this.politeDone.add(r.id);
      speak(isFlirty(r, ch.exposed) ? pickL(["Aw. You don't have to, you know.", "So proper! Cute."]) : politeLine(r, ch.shame));
      this.bond(r, ch.shame > 0.5 ? 2 : 1); hearts.innerHTML = heartsHTML(r);
      ch.face.flash('happy', 0.4, 2);
    });
    ask('gate', '"About the checkpoint…"', () => {
      const line = memoryLine(r);
      speak(line);
      if (/underwear|pants|accident|what I had on/i.test(line)) { this.blushFor(ch, 0.9, 5); ch.face.flash('sad', 0.4, 2); }
    });
    if (missingItems(r).length) ask('clothes', '"You\'re missing some clothes."', () => { speak(missingLine(r)); if (r.spec.sex !== 'male' || missingItems(r).length > 1) ch.setBlush(0.6); });
    if (ch !== this.companion && !this.place.apt) {
      const lacking = missingItems(r).length > 0;
      const b = el('button', { onclick: () => {
        add('You', lacking ? '"Come with me to the tailor. I\'ll buy you something to wear."' : '"Come with me to the tailor. I\'ll buy you something new."', 'muted');
        const t = toneOf(r), band = bandOf(r);
        speak(band === 'cold' ? pickL(["...Fine. If you're paying.", "Hmph. Don't expect a thank-you yet."]) : pickL({ shy: ["R-really? You'd do that? ...Okay.", "Oh! I... yes. Thank you."], bold: ["Shopping? With you? Lead the way!", "Ha! You don't have to ask twice."], gruff: ["...You'd do that? Alright.", "Huh. Fine. Lead on."] }[t]));
        if (band !== 'cold') ch.face.flash('happy', 0.6, 2);
        this.startFollow(ch);
        opts.replaceChildren();
        setTimeout(() => m.close(), 1400);
      } }, lacking ? '"Come with me to the tailor. I\'ll buy you something."' : '"Come to the tailor with me. My treat."');
      opts.append(b);
    }
    if (ch === this.companion) opts.append(el('button', { onclick: () => { add('You', '"Never mind, you can go."', 'muted'); speak(pickL(["Oh. Okay.", "Alright then.", "Maybe another time."])); this.stopFollow(); } }, '"Never mind, you can go."'));
    // gossip: what other residents have noticed
    if (!this.rumoured.has(r.id)) ask('rumour', '"Heard anything unusual lately?"', () => {
      this.rumoured.add(r.id);
      const cs = openCases(g).filter((c) => c.clues.length < c.desc.length);
      const mine = cs.find((c) => c.suspect === r.id);
      if (mine) { speak(deflectLine(r)); ch.face.flash('surprised', 0.5, 1.5); return; }
      const others = cs.filter((c) => c.suspect !== r.id);
      if (!others.length || Math.random() > 0.55 + (r.affection || 0) * 0.012) { const gl = Math.random() < 0.6 && gossipLine(r, this.speechCtx()); if (gl) whisper(gl); else speak(nothingLine(r)); return; }
      const c = others[Math.floor(Math.random() * others.length)];
      const d = nextClue(c);
      whisper(rumourLine(c, d, g));
      this.ui.toast(`Clue (${caseTitle(c)}): ${d}.`, 'warn', 5);
    });
    // illness they carried in
    if (r.flags.infected && (r.sev || 0) >= 1) ask('sick', '"You don\'t look well."', () => {
      speak(pickL(SICK));
      opts.append(el('button', { onclick: (e) => {
        e.target.disabled = true;
        add('You', '"Let me take you to the clinic. Now."', 'muted');
        r.away = this.dayKey + 2; this.bond(r, 3);
        if (!r.memories.includes('clinic')) r.memories.push('clinic');
        g.moments.clinicRelief(ch);
        this.ui.toast(`${ch.knownName} goes to the Haven clinic for treatment (back in two days).`, 'ok', 5);
        ch.leaveAfterTalk = true;
      } }, '"Let me take you to the clinic. Now."'));
    });
    // accusations: whoever you think is behind an open case
    for (const c of openCases(g).filter((c) => c.clues.length)) {
      ask('accuse:' + c.id, `"I know about the ${caseTitle(c)}."`, () => this.accuse(ch, c, { add, speak, opts, refresh: () => { hearts.innerHTML = heartsHTML(r); } }));
    }
    if (!this.complimented.has(r.id)) ask('compliment', '"You look nice today."', () => {
      this.complimented.add(r.id);
      const hi = tierOf(r).i >= 3 || bandOf(r) === 'warm';
      if (hi) {
        this.bond(r, 1);
        // a flirt answers in kind; everyone else gets flustered
        const M = g.moments;
        if (toneOf(r) === 'bold' && (r.affection || 0) >= 12 && Math.random() < 0.6) { speak(pickL(COMPLIMENT.hi.bold)); M.flirt(ch); }
        else M.bashful(ch, 'compliment');
      } else speak(pickL(COMPLIMENT.lo[toneOf(r)]));
      hearts.innerHTML = heartsHTML(r);
    });
    // spending time together: once you know each other a little
    if (tierOf(r).i >= 2 && bandOf(r) !== 'cold' && !this.hungOut.has(r.id) && !ch.lying && !this.place.clinic) {
      const meal = this.place.id === 'canteen';
      const sitLine = { square: '"Sit with me by the fountain for a while?"', gardens: '"Sit with me in the garden for a while?"', rampart: '"Keep me company up here for a while?"', bathhouse: '"Mind if I join you for a soak?"', library: '"Read with me for a while?"', workshop: '"Take a break with me?"', reservoir: '"Sit by the water with me for a while?"' }[this.place.id] || '"Spend some time with me?"';
      const label = r.romance === 'together' ? (meal ? '"Have dinner with me?" (8 cr)' : '"Spend some time with me?"') : meal ? '"Let me buy you a meal." (8 cr)' : sitLine;
      opts.append(el('button', { disabled: meal && g.credits < 8, onclick: () => {
        add('You', label.replace(/ \(8 cr\)/, ''), 'muted');
        speak(pickL({ shy: ["I'd... like that. Yes.", "Oh! Okay... yes."], bold: ["Thought you'd never ask!", "Absolutely."], gruff: ["...Sure. Why not.", "Alright."] }[toneOf(r)]));
        ch.face.flash('happy', 0.6, 2);
        opts.replaceChildren();
        setTimeout(() => { m.close(); this.hangout(ch, meal); }, 1200);
      } }, label));
    }
    // getting to know them: a second row of personal questions
    const personal = el('div', { class: 'row', style: { flexWrap: 'wrap', display: 'none', marginTop: '4px' } });
    const known = el('div', { style: { flexBasis: '100%' } }); known.innerHTML = knownHTML(r);
    personal.append(known);
    for (const [key, label] of QUESTIONS) {
      const b = el('button', { onclick: () => {
        b.disabled = true;
        add('You', label, 'muted');
        const res = askAbout(r, key, g.residents);
        speak(res.line);
        if (res.refused) { ch.face.flash('angry', 0.4, 1.5); return; }
        if (res.note && !this.learnedToday.has(r.id + key)) { this.learnedToday.add(r.id + key); if (this.learnedToday.size % 3 === 0) this.bond(r, 1); hearts.innerHTML = heartsHTML(r); }
        known.innerHTML = knownHTML(r);
      } }, label);
      personal.append(b);
    }
    opts.append(el('button', { onclick: (e) => { const open = personal.style.display === 'none'; personal.style.display = open ? 'flex' : 'none'; e.target.textContent = sexed(open ? 'Ask about {them} ▴' : 'Ask about {them}…', r.spec.sex); } }, sexed('Ask about {them}…', r.spec.sex)));
    ask('chat', '"Just wanted to say hello."', () => {
      if (bandOf(r) === 'warm' && (r.affection || 0) >= 3) { speak(likeLine(r, this.speechCtx())); ch.setBlush(0.5); ch.face.flash('happy', 0.6, 2.5); }
      else speak(helloBackLine(r, this.speechCtx()));
      if (first) this.bond(r, 1);
    });
    const hearts = el('div'); hearts.innerHTML = heartsHTML(r);
    const content = el('div', {}, hearts, opts, personal,
      el('div', { class: 'row' }, el('button', { class: 'primary', onclick: () => m.close() }, 'Goodbye')));
    const m = this.ui.modal(content, {
      title: ch.knownName, corner: true,
      onClose: () => {
        const bye = byeLine(r, this.speechCtx());
        g.say(ch, bye);
        if (!ch.seated) setTimeout(() => { ch.turnTarget = ch.homeYaw; }, 2500);
        if (ch.leaveAfterTalk) setTimeout(() => this.removeChar(ch), 2600);
        if (first && r.firstMetDay == null) r.firstMetDay = r.met ? (r.lastMet ?? this.dayKey) : this.dayKey;
        r.met = (r.met || 0) + (first ? 1 : 0);
        r.lastMet = this.dayKey;
        this.talked.add(r.id);
      },
    });
    // a sweetheart, or a close friend not seen for days, may come and throw their arms around you
    const away = r.lastMet != null ? this.dayKey - r.lastMet : 0;
    const M = g.moments;
    if (r.romance === 'together' && !ch.seated && !ch.lying && Math.random() < 0.45) { ch.setBlush(0.4); M.joy(ch, 'sweet', { strength: 1 }); }
    else if (r.spec?.fond?.hug && r.greetedDay !== this.dayKey && !ch.seated && !ch.lying && bandOf(r) !== 'cold') { r.greetedDay = this.dayKey; M.joy(ch, 'greet', { strength: 1 }); }
    else if (!first && bandOf(r) === 'warm' && (r.affection || 0) >= 22 && away >= 2 && !ch.seated && !ch.lying && Math.random() < 0.7) M.joy(ch, 'reunion', { strength: 0.9 });
    else {
      speak(r.romance === 'together' ? pickL(SWEET_GREET[toneOf(r)]) : greetLine(r, this.speechCtx()));
      if (r.romance === 'together') ch.setBlush(0.4);
      ch.face.flash(bandOf(r) === 'cold' ? 'angry' : 'happy', 0.4, 1.8);
    }
  }
  blushFor(ch, v, secs) {
    ch.setBlush(Math.max(v, ch.baseBlush || 0));
    clearTimeout(ch._blushT);
    ch._blushT = setTimeout(() => ch.setBlush(ch.baseBlush || 0), secs * 1000);
  }

  // underwear on show: reacting when the officer walks up, catching the officer staring, and
  // other residents glancing over (and saying something) when someone nearby is half-dressed
  exposureTick(ch, dt, near, cam) {
    const r = ch.resident, g = this.game;
    const camPos = cam.getWorldPosition(this._cp || (this._cp = new THREE.Vector3()));
    const dir = cam.getWorldDirection(this._cd || (this._cd = new THREE.Vector3()));
    const angleTo = (p) => dir.angleTo(p.clone().sub(camPos));
    const ex = ch.exposed;
    if (ex && near && !this.busy) {
      const head = ch.boneWorld('head');
      // the first time today the officer comes close enough to see
      if (!this.exposureSeen.has(r.id) && camPos.distanceTo(head) < 2.8 && angleTo(head) < 0.7) {
        this.exposureSeen.add(r.id);
        const bathNote = ex.bath && this._bathNoted !== this.place;
        if (!ex.bath || bathNote) this.ui.toast(officerNote(ch.knownName, ex, r.spec.sex), '', 5);
        if (ex.bath) this._bathNoted = this.place;
        if (!ex.bath || ch.shame > 0.2 || Math.random() < 0.4) {
          g.say(ch, noticedLine(r, ex, ch.shame));
          this.blushFor(ch, 0.35 + ch.shame * 0.6, 4);
          if (isFlirty(r, ex)) ch.face.flash('happy', 0.6, 2);
          else { ch.face.flash(ch.shame > 0.5 ? 'sad' : 'surprised', 0.3 + ch.shame * 0.5, 2.5); if (ch.shame > 0.5 && !ch.lying) ch.animator.play('lookDown'); }
        }
      }
      // staring: the view lingers on their underwear, not their face
      const parts = [];
      if (ex.bottom) parts.push(ch.boneWorld('hips').add(new THREE.Vector3(0, -0.06, 0)));
      if (ex.bra) parts.push(ch.boneWorld('chest'));
      const onPart = parts.some((p) => angleTo(p) < 0.16 && camPos.distanceTo(p) < 3);
      if (onPart && angleTo(head) > 0.2) ch._stare = (ch._stare || 0) + dt;
      else ch._stare = Math.max(0, (ch._stare || 0) - dt * 0.6);
      if (ch._stare > 1.6 && this.clock - (ch._caughtAt ?? -99) > 25) {
        ch._caughtAt = this.clock; ch._stare = 0;
        const flirt = isFlirty(r, ex) || r.romance === 'together';
        g.say(ch, caughtLine(r, ex), undefined, null, { interrupt: true });
        this.blushFor(ch, 0.7 + ch.shame * 0.3, 5);
        if (flirt) ch.face.flash('happy', 0.5, 2);
        else {
          ch.face.flash(toneOf(r) === 'shy' ? 'sad' : 'angry', 0.6, 2.5);
          r.favor = (r.favor ?? 0) - (ex.bath ? 1 : 3);
          this.bond(r, -1);
          if (!ch.seated) { ch.animator.armStyle = ex.bra ? 'hug' : 'modest'; ch.animator.styleLock = true; }
        }
        this.ui.toast(flirt ? `${ch.knownName} noticed you looking, and doesn't seem to mind.` : `${ch.knownName} caught you staring.`, flirt ? '' : 'warn', 3);
      }
    }
    // bystanders: a look over at whoever is walking about in their underwear
    if (ex || near || ch.lying || this.place.bath) return;
    ch._glanceT = (ch._glanceT ?? 4 + Math.random() * 8) - dt;
    if (ch._glancing > 0) {
      ch._glancing -= dt;
      if (ch._glancing <= 0) { ch.lookAt(null); ch.animator.lookTarget = null; }
      return;
    }
    if (ch._glanceT > 0) return;
    ch._glanceT = 7 + Math.random() * 10;
    const dist = (o) => o.root.position.distanceTo(ch.root.position);
    const other = this.chars.filter((o) => o !== ch && o.exposed && dist(o) < 14).sort((a, b) => dist(a) - dist(b))[0];
    if (!other || Math.random() > 0.5) return;
    const h = other.bone('head');
    ch.lookAt(h); ch.animator.lookTarget = h; ch._glancing = 2.2;
    // (not while a game or an activity is going on: no remarks about someone's underwear over the cards)
    if (!this.inScene && Math.random() < 0.15 && this.player.pos.distanceTo(ch.root.position) < 10) g.say(ch, aboutLine(r, other.knownName, other.resident?.spec?.sex));
    else if (['shy', 'nervous', 'polite'].includes(r.spec.personality)) this.blushFor(ch, 0.25, 2.5);
  }

  // affection grows a little with every first conversation of a day off
  bond(r, v) { if (this.gameNight) return; r.affection = clamp((r.affection || 0) + v, -20, 60); }

  // thunder after a lightning flash; people nearby flinch
  thunder(far) {
    if (!this.place) return;
    const k = this.place.indoor ? 0.45 : 1;
    audio.burst({ dur: 2.2 + far * 1.5, freq: 110 - far * 40, type: 'lowpass', gain: (0.9 - far * 0.5) * k, attack: 0.02 + far * 0.2 });
    audio.burst({ dur: 0.35, freq: 400, type: 'lowpass', gain: (0.5 - far * 0.4) * k });
    if (far < 0.4) for (const ch of this.chars) if (Math.random() < 0.6) {
      ch.face.flash('surprised', 0.6, 1.2);
      // a close crack makes the jumpy ones yelp, mid-sentence or not
      const tone = toneOf(ch.resident);
      if (far < 0.2 && this.player.pos.distanceTo(ch.root.position) < 8 && Math.random() < (tone === 'shy' ? 0.6 : 0.25)) {
        ch.animator.play('flinchHead');
        this.game.say(ch, pickL(tone === 'shy' ? ['Eek!', 'Ah!', 'Wah!'] : tone === 'bold' ? ['Whoa!', 'Ha— jeez!'] : ['...Hm!', 'Tch.']), undefined, null, { interrupt: true, emotion: 'surprised' });
      }
    }
  }

  // ---------------------------------------------------------------- consequences and cases
  removeChar(ch) {
    if (this.companion === ch) this.stopFollow();
    this.scene.remove(ch.root); ch.dispose();
    this.chars = this.chars.filter((c) => c !== ch);
    this.updateHUD();
  }
  newsHTML(items) {
    return items.map((n) => `<div class="${n.kind || ''}" style="margin:4px 0">${n.day ? `<span class="muted">Day ${n.day}:</span> ` : ''}${n.text}</div>`).join('');
  }
  showBulletin() {
    const g = this.game;
    const fresh = (g.havenNews || []).filter((n) => n.day > (g.newsSeen ?? 0));
    g.newsSeen = this.dayKey;
    if (g.havenNews?.length > 60) g.havenNews = g.havenNews.slice(-60);
    if (!fresh.length) return;
    const box = el('div', { style: { width: '520px', maxHeight: '420px', overflow: 'auto' } });
    box.innerHTML = `<p class="muted">What happened in the Haven since your last day off:</p>${this.newsHTML(fresh)}`;
    if (openCases(g).length) box.append(el('p', { class: 'muted' }, 'Open cases are pinned to the notice board in the Canteen. Ask around: residents notice things.'));
    this.ui.modal(box, { title: 'Haven Bulletin' });
  }
  openBoard() {
    const g = this.game, box = el('div', { style: { width: '560px', maxHeight: '460px', overflow: 'auto' } });
    const cases = openCases(g);
    let h = '<h4>Open cases</h4>';
    if (!cases.length) h += '<p class="muted">None. The Haven is quiet.</p>';
    for (const c of cases) {
      h += `<div style="margin:6px 0 10px"><b>${caseHead(c)}</b> <span class="muted">(since day ${c.opened})</span><br>`;
      h += c.clues.length ? `What people have noticed: <i>${c.clues.join('; ')}</i>.` : '<span class="muted">No leads yet. Ask residents if they\'ve heard anything.</span>';
      h += c.clues.length >= c.need ? '<br><span class="ok">Enough to make an accusation stick, if you find the right person.</span></div>' : `<br><span class="muted">Evidence: ${c.clues.length} of the ${c.need} needed to make an accusation stick.</span></div>`;
    }
    const closed = (g.cases || []).filter((c) => c.status !== 'open').slice(-5);
    if (closed.length) { h += '<h4>Closed</h4>'; for (const c of closed) h += `<div class="muted">${caseHead(c)}: ${{ solved: 'solved', spared: 'settled quietly', failed: 'never solved', closed: 'closed' }[c.status]}</div>`; }
    h += `<h4>Recent news</h4>${this.newsHTML((g.havenNews || []).slice(-8).reverse()) || '<p class="muted">Nothing yet.</p>'}`;
    box.innerHTML = h;
    this.ui.modal(box, { title: 'Notice board' });
  }
  // clue props: something dropped somewhere, a different place and time for each case and day
  placeClues(P, id, seq) {
    for (const c of openCases(this.game)) {
      if (c.clues.length >= c.desc.length || this.cluesFound.has(c.id)) continue;
      const rng = new RNG((this.dayKey * 977 + c.opened * 31 + c.kind.length) >>> 0);
      const where = rng.pick(['square', 'canteen']), when = rng.int(0, TIMES.length - 1);
      if (where !== id || when !== this.ti || seq !== this._enterSeq) continue;
      const spots = P.spots.filter((s) => s.pose === 'stand');
      const sp = rng.pick(spots);
      const look = { smuggling: [0x8a6a3a, `A torn parcel that held ${caseThing(c)}`], impostor: [0xe8e0c8, 'A scrap of paper with a name crossed out'], violence: [0x6a2a24, 'A bloodied rag'] }[c.kind];
      const m = P.box(0.28, 0.04, 0.2, P.std({ color: look[0], roughness: 0.8, emissive: look[0], emissiveIntensity: 0.25 }), sp.pos.x + rng.float(-0.6, 0.6), 0.02, sp.pos.z + rng.float(-0.6, 0.6), { ry: rng.float(0, 6) });
      m.userData.caseId = c.id; m.userData.what = look[1];
      P.exit(m, `Examine: ${look[1].toLowerCase()}`, 'clue:' + c.id);
    }
  }
  examineClue(ex) {
    const c = (this.game.cases || []).find((x) => 'clue:' + x.id === ex.to);
    ex.mesh.visible = false;
    this.place.exits = this.place.exits.filter((x) => x !== ex);
    if (!c) return;
    this.cluesFound.add(c.id);
    const d = nextClue(c);
    audio.good();
    this.ui.modal(el('div', { style: { width: '440px' } }, el('p', {}, `${ex.mesh.userData.what}.`), d ? el('p', {}, 'It tells you something about whoever is behind ', el('b', {}, 'the ' + caseTitle(c)), `: ${d}.`) : el('p', { class: 'muted' }, 'Nothing you didn\'t already know.')), { title: 'Evidence' });
  }
  accuse(ch, c, { add, speak, opts, refresh }) {
    const r = ch.resident, g = this.game, tone = toneOf(r);
    if (c.suspect !== r.id) {
      speak(pickL(ACCUSE.wrong[tone]));
      ch.face.flash(tone === 'shy' ? 'sad' : 'angry', 0.8, 3);
      // the shy are wounded; the hot-headed see red
      if (tone === 'shy') { if (Math.random() < 0.7) g.moments.hurt(ch); }
      else if (g.moments.temperCheck(ch, 0.3)) g.moments.outburst(ch, 'accused');
      this.bond(r, -6); r.favor = (r.favor ?? 0) - 10; c.wrong++;
      refresh();
      this.ui.toast(`Wrong person. ${ch.knownName} won't forget that.`, 'bad');
      return;
    }
    if (c.clues.length < c.need) {
      speak(pickL(ACCUSE.deny[tone]));
      ch.face.flash('angry', 0.5, 2);
      c.need = Math.min(c.desc.length, c.need + 1); this.bond(r, -3); refresh();
      this.ui.toast(sexed('Not enough evidence. {They} knows you suspect {them} now: you\'ll need more to make it stick.', r?.spec?.sex), 'warn', 6);
      return;
    }
    speak(pickL(ACCUSE.confess[c.kind]));
    ch.face.flash('sad', 0.8, 4);
    g.moments.confession(ch);
    const turnIn = () => {
      c.status = 'solved';
      imprison(r, { kind: 'arrested', day: this.dayKey, crime: c.kind, thing: c.kind === 'smuggling' ? caseThing(c) : null, victim: c.victim || null });
      g.credits += BOUNTIES[c.kind];
      g.havenNews.push({ day: this.dayKey, text: `${ch.knownName} was arrested for ${caseCrime(c)} and is being held in the cells off the Market Square. The Council paid you ${BOUNTIES[c.kind]} cr.`, kind: 'ok' });
      this.ui.toast(`Case closed. Bounty: +${BOUNTIES[c.kind]} cr.`, 'ok', 5);
      ch.leaveAfterTalk = true;
      opts.replaceChildren();
    };
    // one more chance: the sincere stop for good, the manipulators carry on behind your back
    const giveChance = (genuine) => {
      c.status = 'spared'; r.spared = true; r.chance = { day: this.dayKey, genuine };
      if (genuine || c.kind !== 'smuggling') { r.flags.contraband = []; r.flags.falseId = false; if (c.kind === 'violence') r.flags.dangerous = false; }
      this.bond(r, genuine ? 6 : 2); refresh();
      opts.replaceChildren();
    };
    const sincere = (r.sincere ??= sincerityOf(r));
    opts.replaceChildren(
      el('button', { class: 'primary', onclick: async () => {
        add('You', '"I\'m turning you in to the Watch."', 'muted');
        // a smuggler begs for one more chance (once): a real plea or a performance
        if (c.kind === 'smuggling' && !r.chance) {
          opts.replaceChildren();
          for (let k = 0; k < 40 && g.moments.busy(ch); k++) await new Promise((res) => setTimeout(res, 150));
          await g.moments.plea(ch, sincere);
          opts.replaceChildren(
            el('button', { class: 'primary', onclick: () => { add('You', '"No. You had your chance when you brought it in."', 'muted'); turnIn(); g.moments.pleaAnswer(ch, sincere, false).then(() => g.moments.arrested(ch)); } }, '"No. I\'m turning you in."'),
            el('button', { onclick: () => { add('You', '"One chance. Stop today, or next time I won\'t listen."', 'muted'); giveChance(sincere); g.moments.pleaAnswer(ch, sincere, true); } }, '"One chance. Stop, today."'));
          return;
        }
        turnIn();
        g.moments.arrested(ch);
      } }, '"I\'m turning you in to the Watch."'),
      el('button', { onclick: () => {
        add('You', `"${sexed(SPARE_ASK[c.kind], r.spec.sex)}."`.replace(/^"(.)/, (x, a) => '"' + a), 'muted');
        const genuine = c.kind !== 'smuggling' || sincere;
        giveChance(genuine);
        if (genuine) g.moments.joy(ch, 'spared', { strength: 0.85 }); else g.moments.pleaAnswer(ch, false, true);
      } }, sexed(SPARE_ASK[c.kind], r.spec.sex)));
  }

  // ---------------------------------------------------------------- spending time together
  async hangout(ch, meal) {
    const P = this.place, r = ch.resident, g = this.game;
    r.together = { day: this.dayKey, id: meal ? 'meal' : 'hangout' };
    this.hungOut.add(r.id);
    if (this.companion === ch) this.stopFollow();
    this.busy = true;
    await this.engine.fadeTo(1);
    // a free seat (a table in the canteen), and the officer's place beside or across from it
    const taken = (sp) => this.chars.some((c) => c !== ch && c.root.position.distanceTo(sp.pos) < 0.5);
    const seats = P.spots.filter((sp) => sp.pose === 'sit' && (!P.indoor || sp.table || P.bath) && !sp.counter && !taken(sp));
    seats.sort((a, b) => a.pos.distanceTo(ch.root.position) - b.pos.distanceTo(ch.root.position));
    const seat = seats.find((sp) => {
      const other = this.partnerSeat(sp, P);
      return other && !this.chars.some((c) => c !== ch && c.root.position.distanceTo(other) < 0.5);
    }) || seats[0];
    const saved = { eye: this.player.eye };
    if (seat) {
      ch.root.position.copy(seat.pos);
      ch.root.rotation.y = seat.yaw; ch.homeYaw = seat.yaw; ch.turnTarget = null;
      ch.animator.walking = false;
      ch.animator.sitDrop = hipHeight(ch) - (seat.seatH || 0.46) - seatOffset(ch);
      ch.animator.setPose('sit', true);
      ch.seated = true;
      // the other half of the bench or across the table; otherwise standing in front of them, clear of things
      const me = this.partnerSeat(seat, P) || P.standNear(seat.pos.clone().add(new THREE.Vector3(Math.sin(seat.yaw), 0, Math.cos(seat.yaw)).multiplyScalar(1.1)));
      this.player.eye = P.indoor ? 1.22 : 1.12;
      const head = seat.pos.clone(); head.y = 1.0;
      this.player.teleport(me, lookYaw(me, seat.pos), -0.12);
    }
    this.player.enabled = false;
    for (let i = 0; i < 6; i++) ch.update(1 / 30);
    await this.engine.fadeTo(0);
    this.engine.fade = 0;
    if (meal) g.credits -= 8;
    const tone = toneOf(r);
    let gained = meal ? 2 : 1;
    const log = el('div', { class: 'dialog-log', style: { maxHeight: '260px' } });
    const hearts = el('div'); hearts.innerHTML = heartsHTML(r);
    const opts = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
    const add = (who, text, cls = '') => { log.append(el('div', { class: cls }, el('b', {}, who + ': '), stripActions(text))); log.scrollTop = 1e6; };
    const speak = (text) => { text = sexed(text, ch.resident?.spec?.sex || ch.spec?.sex); add(ch.knownName, text); g.say(ch, text); };
    const content = el('div', { style: { width: '400px' } }, hearts, log, opts);
    let done = null;
    const finished = new Promise((res) => { done = res; });
    const m = this.ui.modal(content, { title: meal ? `A meal with ${ch.knownName}` : `Time with ${ch.knownName}`, side: true, closable: false, onClose: () => done() });
    const topics = pickTopics(r, (r.affection || 0) >= 12 ? 4 : 3, { place: P.id, weather: this.weather, time: this.time, meal });
    // what's going on in their life comes up too: new every few days (speech/haven.js)
    const live = liveTopic(r, this.speechCtx());
    if (live) topics.splice(Math.min(1, topics.length), topics.length > 2 ? 1 : 0, { t: live, i: null });
    speak(meal ? pickL(HANG_OPEN.meal[tone]) : pickL([...HANG_OPEN.any[tone], ...(HANG_OPEN[P.id]?.[tone] || [])]));
    const round = (k) => {
      if (k >= topics.length) return ending();
      const { t, i } = topics[k];
      setTimeout(() => {
        speak(t.say);
        if (i != null) (r.topics ||= []).includes(i) || r.topics.push(i);
        opts.replaceChildren(...shuffleAnswers(t).map(([style, text]) => el('button', { style: { textAlign: 'left' }, onclick: () => {
          opts.replaceChildren();
          add('You', text, 'muted');
          setTimeout(() => {
            const re = react(r, style);
            speak(re.line);
            gained += re.delta;
            if (re.blush) { ch.setBlush(re.blush); setTimeout(() => ch.setBlush(r.romance === 'together' ? 0.3 : 0), 4500); }
            ch.face.flash(re.mood, 0.6, 2.5);
            this.bond(r, re.delta);
            hearts.innerHTML = heartsHTML(r);
            round(k + 1);
          }, 700);
        } }, text)));
      }, k ? 1400 : 900);
    };
    const ending = () => {
      this.bond(r, meal ? 2 : 1);
      r.hangouts = (r.hangouts || 0) + 1;
      hearts.innerHTML = heartsHTML(r);
      // a confession, once they've fallen for you
      if (!r.romance && (r.affection || 0) >= 35 && bandOf(r) === 'warm') {
        setTimeout(() => {
          speak(CONFESS[tone]);
          ch.setBlush(1.6);
          ch.face.flash('surprised', 0.4, 2);
          opts.replaceChildren(
            el('button', { onclick: () => { add('You', '"I feel the same way."', 'muted'); r.romance = 'together'; this.bond(r, 5); hearts.innerHTML = heartsHTML(r); setTimeout(() => { speak(pickL(CONFESS_YES[tone])); ch.face.flash('happy', 1, 5); ch.setBlush(1.2); finale(); }, 700); } }, '"I feel the same way."'),
            el('button', { onclick: () => { add('You', '"I care about you. But as a friend."', 'muted'); r.romance = 'friends'; this.bond(r, -3); hearts.innerHTML = heartsHTML(r); setTimeout(() => { speak(pickL(CONFESS_NO[tone])); ch.face.flash('sad', 0.8, 4); ch.setBlush(0.4); finale(); }, 700); } }, '"I care about you. But as a friend."'));
        }, 1600);
        return;
      }
      setTimeout(() => { speak(pickL(HANG_BYE[gained > 3 ? 'warm' : gained >= 1 ? 'ok' : 'cool'][tone])); finale(); }, 1500);
    };
    const finale = () => {
      const net = gained;
      opts.replaceChildren(el('div', { class: net > 2 ? 'ok' : net < 0 ? 'bad' : 'muted' }, net > 4 ? 'That went really well.' : net > 1 ? 'A pleasant time together.' : net >= 0 ? 'A quiet, slightly awkward time.' : 'That didn\'t go well.'),
        el('button', { class: 'primary', onclick: () => m.close() }, 'Continue'));
    };
    round(0);
    await finished;
    // time passes
    this.player.eye = saved.eye;
    this.minutes = Math.min(DAY_END + 60, this.minutes + HANGOUT_MINUTES);
    if (this.minutes >= DAY_END) {
      this.ui.toast(`It's late. You walk ${ch.knownName} home, then head home yourself.`, '', 6);
      await this.engine.fadeTo(1);
      this.busy = false;
      this.finish();
      this.engine.fade = 0;
      return;
    }
    // the officer gets up: standing in front of where they sat together, not inside the bench or table
    const where = seat ? seat.pos.clone().add(new THREE.Vector3(Math.sin(seat.yaw), 0, Math.cos(seat.yaw)).multiplyScalar(1.1)) : this.player.pos.clone();
    const yaw = seat ? lookYaw(where, seat.pos) : this.player.yaw;
    await this.engine.fadeTo(1);
    this.ti = slotOf(this.minutes);
    await this.enter(P.id, null);
    const stand = this.place.standNear(where);
    this.player.teleport(stand, seat ? lookYaw(stand, seat.pos) : yaw, -0.05);
    await this.engine.fadeTo(0);
    this.engine.fade = 0;
    this.busy = false;
    this.ui.toast(`Time flies. ${clockText(this.minutes)} · ${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}`);
  }
  // where the officer sits: the other half of a bench, or across the table
  partnerSeat(sp, P) {
    if (sp.table) return sp.pos.clone().add(new THREE.Vector3(Math.sin(sp.yaw), 0, Math.cos(sp.yaw)).multiplyScalar(1.48));
    const o = P.spots.find((q) => q !== sp && q.pose === 'sit' && !q.table && !q.counter && q.pos.distanceTo(sp.pos) < 1.2 && Math.abs(q.yaw - sp.yaw) < 0.01);
    return o ? o.pos.clone() : null;
  }

  // ---------------------------------------------------------------- walking together
  startFollow(ch) {
    if (this.companion && this.companion !== ch) this.stopFollow();
    this.companion = ch;
    if (ch.seated) { ch.seated = false; ch.animator.sitDrop = 0; ch.animator.setPose('idle'); }
    ch.turnTarget = null;
    this.updateHUD();
  }
  stopFollow() {
    const ch = this.companion;
    if (!ch) return;
    this.companion = null;
    ch.animator.walking = false;
    ch.homeYaw = ch.root.rotation.y;
    this.updateHUD();
  }
  // keep a step behind the officer, a little to one side
  follow(ch, dt) {
    if (ch.fitting) return;
    const p = ch.root.position, pl = this.player.pos;
    const f = this.player.forward(new THREE.Vector3()); f.y = 0; f.normalize();
    const tx = pl.x - f.x * 1.25 + f.z * 0.55, tz = pl.z - f.z * 1.25 - f.x * 0.55;
    const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
    const toPl = Math.hypot(pl.x - p.x, pl.z - p.z);
    const an = ch.animator;
    if ((an.walking && dist > 0.3 && toPl > 1.05) || (!an.walking && toPl > 2.3)) {
      if (!an.walking) { an.clipName = ch.resident.spec.sex === 'male' ? 'male' : 'female'; an.walking = true; }
      const speed = clamp(dist * 1.1, 0.8, 2.8);
      an.walkSpeed = speed;
      let diff = Math.atan2(dx, dz) - ch.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ch.root.rotation.y += diff * Math.min(1, dt * 6);
      const step = Math.min(dist, speed * dt * (Math.abs(diff) > 1.2 ? 0.3 : 1));
      p.x += (dx / dist) * step; p.z += (dz / dist) * step;
      this.place.collide(p, 0.28);
      ch.turnTarget = null;
    } else {
      if (an.walking) an.walking = false;
      ch.turnTarget = Math.atan2(pl.x - p.x, pl.z - p.z);
    }
  }

  // ---------------------------------------------------------------- the tailor
  openTailor() {
    const ch = this.companion, T = this.place.tailor;
    if (!ch) {
      this.ui.toast('The tailor makes clothes to measure, in any fabric or colour. Bring a resident along: ask them while you talk.', '', 6);
      return;
    }
    if (ch.root.position.distanceTo(this.player.pos) > 6) { this.ui.toast(`Wait for ${ch.knownName} to catch up.`); return; }
    const r = ch.resident, g = this.game;
    // what can be bought: replacements for what they lost, or something new in place of (or a restyle of) what they wear
    const tailorable = (id) => { const it = ch.items.get(id); return it && !['underwear', 'fixed'].includes(it.category); };
    const tabList = () => [...missingItems(r).filter((id) => ch.items.has(id)), ...r.wearing.filter(tailorable)];
    const isMissing = (id) => missingItems(r).includes(id);
    const missing = tabList();
    if (!missing.length) { this.stopFollow(); return; }
    // the customer steps up to be fitted; the officer stands back to look
    ch.fitting = true;
    ch.animator.walking = false;
    ch.root.position.copy(T.fit);
    ch.root.rotation.y = faceYaw(T.fit, T.view);
    ch.turnTarget = ch.root.rotation.y;
    this.player.teleport(T.view, lookYaw(T.view, T.fit) - 0.22, -0.12);
    const taste = tasteOf(r);
    const cross = !!this.app.settings.crossFit;
    const models = g.models.filter((M) => M.entry.id !== r.spec.modelId);
    const modelName = (id) => { const M = g.modelsById[id]; return M ? M.cfg.name || M.entry.name : id; };
    const orig = {}; // fabric each shown garment was made in
    const origColor = {}; // colour each was in (a restyle from an earlier visit)
    const keep = (id) => { if (!(id in orig)) { orig[id] = ch.itemFabric(id); origColor[id] = ch.look?.itemColor?.[id] || null; } };
    for (const id of missing) keep(id);
    const say = (text) => { line.textContent = `${ch.knownName}: "${text}"`; g.say(ch, text); };
    // cur: the missing garment being replaced; shown: what is on them now (cur itself, or a borrowed garment)
    // alt: another garment from their own model's wardrobe made in its place
    let cur = null, shown = null, borrowed = null, alt = null, fabric = null, color = null, react = 0, fitting = false;
    const line = el('div', { class: 'dialog-log', style: { minHeight: '44px' } });
    const body = el('div');
    const credits = el('div', { class: 'muted' });
    const tabs = el('div', { class: 'row', style: { flexWrap: 'wrap' } });
    const content = el('div', { style: { width: '380px' } }, line, tabs, body, credits);
    const approvalKey = (b) => `${b.src}:${b.item}>${r.spec.modelId}`;
    const takeOff = () => {
      if (!shown) return;
      if (borrowed) ch.ungraftItem(shown);
      else { ch.setItemFabric(shown, orig[shown]); ch.setItemColor(shown, origColor[shown] || null); ch.setItemVisible(shown, r.wearing.includes(shown)); }
      shown = null;
      if (cur && r.wearing.includes(cur)) ch.setItemVisible(cur, true);
    };
    // the kind of garment on show (any kind can replace what was lost)
    const categoryOf = () => ch.items.get(shown)?.category || ch.items.get(cur).category;
    const tryOn = (comment = true) => {
      if (!shown) return;
      // something else tried in place of a garment they're wearing: that one comes off meanwhile
      if (cur && shown !== cur && r.wearing.includes(cur)) ch.setItemVisible(cur, false);
      ch.setItemVisible(shown, true);
      ch.setItemFabric(shown, fabric);
      ch.setItemColor(shown, color ? { [ch.itemSlots(shown)[0]]: color } : origColor[shown] || null);
      clearTimeout(react);
      if (!comment) return; // just laid out on the counter: no comment yet
      react = setTimeout(() => {
        const j = judge(r, taste, categoryOf(), fabric, orig[shown], color);
        say(j.line);
        if (j.blush) { ch.setBlush(j.blush); setTimeout(() => ch.setBlush(0), 4000); }
        ch.face.flash(j.score >= 1 ? 'happy' : j.score <= -2 ? (taste.tone === 'shy' ? 'sad' : 'angry') : 'surprised', 0.5, 2);
      }, 450);
    };
    // another model's garment, fitted to this body
    const borrow = async (b) => {
      if (fitting) return;
      if (r.wearing.includes(graftId(b.src, b.item))) { this.ui.toast(`${ch.knownName} already has one of those.`); return; }
      fitting = true;
      takeOff();
      body.replaceChildren(el('p', { class: 'muted' }, `Fitting ${b.name} from ${modelName(b.src)}…`));
      await sleep(30);
      let it = null;
      try { it = await applyGraft(ch, { id: graftId(b.src, b.item), src: b.src, item: b.item }, g.modelsById); } catch (e) { console.warn(e); }
      fitting = false;
      if (!it) { this.ui.toast('The tailor could not make that one fit.', 'warn'); borrowed = null; select(cur, false); return; }
      borrowed = b; alt = null; shown = it.id; orig[shown] = ch.itemFabric(shown); fabric = orig[shown]; color = null;
      if (!r.names[shown]) r.names[shown] = it.name;
      tryOn();
      render();
    };
    const own = () => { if (fitting) return; takeOff(); borrowed = null; alt = null; shown = cur; fabric = orig[cur]; color = null; tryOn(); render(); };
    // another of their own model's garments, of any kind, made new
    const ownAlt = (id) => {
      if (fitting) return;
      takeOff(); borrowed = null; alt = id; shown = id;
      keep(id);
      fabric = orig[id]; color = null; tryOn(); render();
    };
    const judgeFit = (b, v) => {
      g.fitApprovals[approvalKey(b)] = v;
      if (v === 'bad') { this.ui.toast(`Noted: ${b.name} doesn't fit ${modelName(r.spec.modelId)} bodies. It won't be offered again.`); own(); return; }
      this.ui.toast(`Approved: ${b.name} fits ${modelName(r.spec.modelId)} bodies.`, 'ok');
      render();
    };
    const render = () => {
      const it = ch.items.get(shown);
      if (!it) return;
      const cat = categoryOf();
      const price = priceOf(cat, fabric, !!color) + (borrowed ? 5 : 0);
      const verdict = borrowed ? g.fitApprovals[approvalKey(borrowed)] : 'good';
      credits.innerHTML = `Your credits: <b class="${g.credits >= price ? 'ok' : 'bad'}">${g.credits}</b>`;
      const kids = [];
      // which garment: their own, remade; anything else from their own wardrobe; or (with
      // cross-model clothing on) anything from another model's wardrobe. Any kind of garment will do.
      {
        const mine = [...ch.items.values()].filter((x) => x.id !== cur && !['underwear', 'fixed'].includes(x.category) && !x.id.startsWith('x_') && !r.wearing.includes(x.id));
        const opts = [];
        if (cross) for (const M of models) for (const [iid, ic] of Object.entries(M.cfg.items || {})) {
          if (['underwear', 'fixed'].includes(ic.category)) continue;
          const b = { src: M.entry.id, item: iid, name: ic.name };
          const v = g.fitApprovals[approvalKey(b)];
          if (v === 'bad') continue;
          opts.push({ b, label: `${ic.name} (${ic.category}) · ${modelName(M.entry.id)}${v === 'good' ? ' ✓' : ''}` });
        }
        const sel = el('select', { onchange: (e) => { const v = e.target.value; if (v === 'own') own(); else if (v.startsWith('m:')) ownAlt(v.slice(2)); else borrow(opts[Number(v)].b); } },
          el('option', { value: 'own', selected: !borrowed && !alt }, sexed(isMissing(cur) ? `{Their} own ${ch.items.get(cur).name} (remade)` : `{Their} ${r.names?.[cur] || ch.items.get(cur).name}, restyled`, r.spec.sex)),
          mine.length ? el('optgroup', { label: sexed('{Their} own wardrobe', r.spec.sex) }, ...mine.map((x) => el('option', { value: 'm:' + x.id, selected: alt === x.id }, `${r.names?.[x.id] || x.name} (${x.category})`))) : null,
          opts.length ? el('optgroup', { label: 'Other wardrobes' }, ...opts.map((o, i) => el('option', { value: String(i), selected: borrowed && borrowed.src === o.b.src && borrowed.item === o.b.item }, o.label))) : null);
        kids.push(el('div', { class: 'muted' }, 'Garment'), sel);
        if (!cross) kids.push(el('div', { class: 'muted', style: { fontSize: '12px' } }, 'Turn on cross-model clothing in Settings to also pick from other models\' wardrobes.'));
        if (borrowed) {
          kids.push(el('div', { style: { margin: '6px 0' } },
            verdict === 'good' ? el('span', { class: 'ok' }, '✓ You approved this fit.')
              : el('div', {}, el('div', { class: 'muted' }, sexed('Fitted from another body. Does it look right on {them}? Only approved fits can be bought.', r.spec.sex)),
                el('div', { class: 'row' }, el('button', { class: 'primary', onclick: () => judgeFit(borrowed, 'good') }, '✓ Looks right'), el('button', { onclick: () => judgeFit(borrowed, 'bad') }, '✗ Doesn\'t fit')))));
        }
      }
      const fab = el('div', { class: 'row', style: { flexWrap: 'wrap', gap: '4px' } }, ...fabricsFor(cat, orig[shown]).map((f) =>
        el('button', { class: f === fabric ? 'primary' : '', onclick: () => { fabric = f; tryOn(); render(); } }, (f === orig[shown] ? '★ ' : '') + FABRIC_NAME[f])));
      const sw = (name, rgb) => el('button', { title: name, class: 'swatch' + ((rgb === color) ? ' on' : ''), style: { width: '30px', height: '30px', padding: 0, border: rgb === color ? '3px solid #fff' : '1px solid #555', background: rgb ? `rgb(${rgb.map((v) => Math.round(v * 255)).join(',')})` : 'repeating-linear-gradient(45deg,#666 0 4px,#999 4px 8px)' }, onclick: () => { color = rgb; tryOn(); render(); } });
      const cols = el('div', { class: 'row', style: { flexWrap: 'wrap', gap: '4px' } }, sw('Its usual colour', null), ...COLORS.map(([n, c]) => sw(n, c)));
      body.replaceChildren(
        el('h4', {}, it.name, el('span', { class: 'muted' }, ` · ${cat}${borrowed ? ' · from ' + modelName(borrowed.src) : ''}`)),
        ...kids,
        el('div', { class: 'muted', style: { marginTop: '6px' } }, 'Fabric (★ = what it was made of)'), fab,
        el('div', { class: 'muted', style: { marginTop: '6px' } }, 'Colour (striped = its usual colour)'), cols,
        el('div', { class: 'row', style: { marginTop: '10px' } },
          el('button', { class: 'primary', disabled: g.credits < price || verdict !== 'good', onclick: () => buy(price) }, `Buy · ${price} cr`)),
      );
    };
    const select = (id, comment = false) => {
      if (fitting) return;
      takeOff();
      borrowed = null;
      borrowed = null; alt = null;
      cur = id; shown = id; fabric = orig[id]; color = null;
      tryOn(comment); renderTabs(); render();
    };
    const renderTabs = () => tabs.replaceChildren(...tabList().map((id) =>
      el('button', { class: id === cur ? 'primary' : '', title: isMissing(id) ? 'Lost at the checkpoint' : 'Something new in place of this, or this one restyled', onclick: () => select(id) }, (isMissing(id) ? '✗ ' : '') + (r.names?.[id] || ch.items.get(id).name))));
    const buy = (price) => {
      const j = judge(r, taste, categoryOf(), fabric, orig[shown], color);
      g.credits -= price;
      // the garment bought takes the place of the one being replaced; if it is one of their
      // own lost garments, that one is what got replaced, and the other is still to get
      const gone = alt && missingItems(r).includes(alt) ? alt : cur;
      r.burned = (r.burned || []).filter((x) => x !== gone);
      r.lost = (r.lost || []).filter((x) => x !== gone);
      // something new in place of a garment they still have: that one goes back in the wardrobe
      // (they now own both, and choose between them from day to day; today it's the new one)
      if (!r.wearing.includes(shown)) r.wearing.push(shown);
      const before = new Set(r.wearing);
      r.wearing = dailyOutfit(r, ch, this.dayKey, shown);
      for (const id of before) if (!r.wearing.includes(id)) ch.setItemVisible(id, false);
      for (const id of r.wearing) ch.setItemVisible(id, true);
      // unchanged fabric or colour keeps whatever restyle it had before
      const prev = r.custom?.[shown] || {};
      const colorMap = color ? { [ch.itemSlots(shown)[0]]: color } : prev.color || null;
      const newFabric = fabric !== orig[shown] ? fabric : prev.fabric || null;
      (r.custom ||= {})[shown] = { fabric: newFabric, color: colorMap };
      if (borrowed) (r.grafts ||= []).push({ id: shown, src: borrowed.src, item: borrowed.item });
      if (!r.memories.includes('gift')) r.memories.push('gift');
      r.gifts = (r.gifts || 0) + 1;
      this.bond(r, j.score >= 0 ? 3 + Math.round(j.score) : 1);
      // a new style for this body: future visitors may turn up wearing it
      if (borrowed || fabric !== orig[shown] || color) {
        const pool = (g.clothingPool[r.spec.modelId] ||= []);
        const entry = { itemId: shown, fabric: newFabric, color: colorMap, ...(borrowed ? { graft: { src: borrowed.src, item: borrowed.item, category: categoryOf() } } : {}) };
        if (!pool.some((x) => JSON.stringify(x) === JSON.stringify(entry))) pool.push(entry);
      }
      const name = r.names?.[shown] || 'clothes';
      cur = null; shown = null; borrowed = null; alt = null; // bought: it stays on
      clearTimeout(react);
      // a garment they love: a little celebration right there at the fitting
      if (j.score >= 1) { line.textContent = ''; g.moments.joy(ch, 'gift', { inPlace: true, strength: bandOf(r) === 'warm' ? 0.8 : 0.5 }); }
      else { say(pickL((j.score >= 0 ? THANKS : GRUDGING)[taste.tone])); ch.face.flash(j.score >= 0 ? 'happy' : 'sad', 0.7, 3); }
      if (j.score >= 1 && bandOf(r) === 'warm') { ch.setBlush(0.6); setTimeout(() => ch.setBlush(0), 4000); }
      audio.good();
      this.ui.toast(`Bought ${name} for ${ch.knownName} (−${price} cr).`, 'ok');
      const left = missingItems(r).filter((id) => ch.items.has(id));
      if (left.length) select(left[0]);
      else { renderTabs(); body.replaceChildren(el('p', {}, r.burned?.length || r.lost?.length ? `${ch.knownName} has everything the tailor can make now.` : `Anything else? Pick another of ${ch.knownName}'s garments above, or press Done.`)); credits.innerHTML = `Your credits: <b>${g.credits}</b>`; }
    };
    const m = this.ui.modal(content, {
      title: `Tailor · fitting ${ch.knownName}`, side: true,
      onClose: () => {
        takeOff();
        clearTimeout(react);
        ch.fitting = false;
        this.stopFollow();
        ch.homeYaw = ch.root.rotation.y;
      },
    });
    content.append(el('div', { class: 'row', style: { marginTop: '8px' } }, el('button', { onclick: () => m.close() }, 'Done')));
    say(taste.tone === 'shy' ? 'So... what do you think would suit me?' : taste.tone === 'bold' ? 'Alright, dress me up!' : 'Go on then. Pick something.');
    select(missing[0]);
  }

  // ---------------------------------------------------------------- moving around
  async travel(to) {
    if (this.gameNight) {
      if (await this.ui.confirm('Games Night', 'Call it a night and go back to the main menu?', 'Back to the menu', 'Stay')) this.finish();
      return;
    }
    if (to === 'home') {
      const ok = await this.ui.confirm('Go home', 'End your day off and get some sleep? Your next shift starts in the morning.', 'Go home');
      if (ok) this.finish();
      return;
    }
    if (this.minutes >= DAY_END) {
      const ok = await this.ui.confirm('It\'s late', 'It is past midnight. Head home and end your day off?', 'Go home', 'Stay a while');
      if (ok) this.finish();
      return;
    }
    this.busy = true;
    audio.step?.();
    await this.engine.fadeTo(1);
    const from = this.place.id;
    this.minutes = Math.min(DAY_END, this.minutes + TRAVEL_MINUTES);
    this.ti = slotOf(this.minutes);
    try { await this.enter(to, from); } catch (e) {
      console.error('enter', to, e);
      // never leave the officer stuck behind the loading screen: fall back to the square
      if (to !== 'square') { try { await this.enter('square', from); } catch (e2) { console.error('enter square', e2); } }
      this.app.doneLoading();
      this.active = !!this.place;
      if (this.place && !this.ui.modalOpen) this.player.enabled = true;
    }
    await this.engine.fadeTo(0);
    this.engine.fade = 0;
    this.busy = false;
    this.ui.toast(`${clockText(this.minutes)} · ${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}`);
  }

  // the clock runs on while the officer is out; the light changes with the part of the day
  passTime(min) {
    const before = this.minutes;
    this.minutes += min;
    if (before < DAY_END && this.minutes >= DAY_END) this.ui.toast('It\'s past midnight. Time to head home soon: use any exit.', 'warn', 6);
    const slot = slotOf(this.minutes);
    if (slot !== this.ti && this.place) {
      // the people here stay put until the officer moves on; only the sky and lamps change
      this.ti = slot;
      const P = this.place;
      this.sky.set(this.time, this.weather, { indoor: P.indoor, renderer: this.engine.renderer, scene: this.scene });
      P.setLamps(P.indoor ? 1 : this.sky.lampLevel);
      P.setWindows(this.sky.windowColor, this.time === 'night', P.indoor);
      this.aptLight();
      this.ui.toast(`${clockText(this.minutes)} · ${TIME_LABEL[this.time]} · ${WEATHER_LABEL[this.weather]}`);
    }
    if (Math.floor(this.minutes) !== this._hudMin && this.place) this.updateHUD();
  }

  finish() {
    this.dispose();
    this._finish?.();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    try { this.aptTools(false); } catch {}
    this.unhook?.();
    window.removeEventListener('keydown', this._key);
    this.engine.renderer.domElement.removeEventListener('click', this._click);
    document.removeEventListener('pointerlockchange', this._plc);
    this.ui.prompt('');
    this.game.moments.reset();
    this.clearPlace();
    this.sky.dispose();
    this.engine.fade = 0;
    const g = this.game, s = this._saved;
    this.player.world = s.world;
    this.player.toolGroup.visible = s.tools;
    this.ui.toolbarEl.style.display = s.toolbar || '';
    this.engine.renderer.toneMappingExposure = s.exposure;
    this.ui.onModalChange = s.onModal;
    this.engine.setScene(s.scene);
  }
}
Object.assign(Haven.prototype, AptMode, JailMode, Activities, GameNight);
export { hipHeight, seatOffset, lookYaw };
