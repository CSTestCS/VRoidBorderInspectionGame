// Core game controller: days, visitors, stations, decisions and scoring.
import * as THREE from 'three';
import { splitActions, performActions, stripActions } from './emotes.js';
import { World, SPOTS, PATHS } from './world.js';
import { TRACKS, START_LEVELS, LEGACY_LEVELS } from './upgrades.js';
import { Player } from './player.js';
import { audio } from './audio.js';
import { makeVoiceProfile } from './voice.js';
import { keys as KB, K, keyName } from './keys.js';
import { RNG, el, clamp, damp, sleep, sexed, singularGarment } from './util.js';
import { dkb, bindDialog } from './dialogKeys.js';
import { generateVisitor, buildVisitorCharacter, correctOutcome, measureDirt, paintClothing, cureCharacter, PROBLEM_LABEL, INFECTION_PROBLEMS, CURRENT_YEAR } from './visitor.js';
import { renderPortrait, renderPortraitFrom, compileGradually } from './portrait.js';
import { drawCardFront, drawCardBack, drawCardUV, makeCardMesh, fmtDate } from './idcard.js';
import { patchMaterial, GLOBAL_UNIFORMS } from './vrm/materials.js';
import { OBJECTS, METAL, buildObject } from './objects.js';
import { ObjectViewer } from './objectViewer.js';
import { openRulebook } from './rulebook.js';
import { REACT, GREETINGS, HANDOVER, NAME_HESITATE, NO_CONTRABAND, NO_CONTRABAND_LIE, NO_BITE, NO_BITE_LIE, OVERHOSE, TRAIT_LINES, IDLE_CHATTER, TONE, SOIL_LINES, SOIL_AFTER, SOIL_ARRIVED, SOIL_EXPOSED, SHEER_LINES, BARE_LINES, SOIL_CLOTHES, SWEAT_LINES, SWEAT_HEAT, TERRIFIED, UW_FEEL, UW_OWN, PACKAGE_FOUND, TICK_PULL, TICK_BURROW } from './data.js';
import { updateExtrasVisibility, detachExtra, SPOTS as BODY_SPOTS } from './vrm/bodyExtras.js';
import { Drips, emitDrips } from './vrm/drips.js';
import { spokenDate } from './pron.js';
import { drawCardFront as drawFront, drawCardUV as drawUV } from './idcard.js';
import { storeSet } from './platform.js';
import { personalityOf } from './personality.js';
import { enterBed, exitBed, placeAtRest, restingUpdate } from './beds.js';
import { CATEGORY_LABEL } from './vrm/modelConfig.js';
import { Proxies } from './proxies.js';
import * as FX from './vrm/fx.js';
import { makeResident } from './haven/residents.js';
import { imprison } from './haven/jail.js';
import { begLine } from './speech/jail.js';
import { Haven } from './haven/haven.js';
import { interrogationScript } from './interrogation.js';
import { Moments } from './moments.js';
import { fresh, heardLine, saidMemory } from './speech/fresh.js';
import { builtMemory } from './speech/grammar.js';
import { idiolectOf, restyle } from './speech/idiolect.js';
import { gateLine, garmentWord } from './speech/gate.js';
import { claimLine } from './speech/items.js';

// visitors' walking pace (m/s)
const WALK = 1.5;
const CONTAMINATED = ['bio', 'bioUV', 'rad', 'chem', 'lice'];

// answers to the officer's routine orders: said only now and then (a fraction of the time)
const POSE_LINES = new Set(['armsUp', 'armsDown', 'turn']);
const POSE_TALK = 0.2;

export class Game {
  constructor(app) {
    this.app = app;
    this.engine = app.engine;
    this.ui = app.ui;
    this.models = app.models;
    this.modelsById = Object.fromEntries(app.models.map((m) => [m.entry.id, m]));
    this.listeners = new Map();
    this.day = 1;
    this.credits = 0;
    this.queue = [];
    this.run = null;
    this.interro = null;
    this.tanks = [];
    this.owned = { ...START_LEVELS }; // purchased upgrades
    this.lv = { ...START_LEVELS }; // installed (overnight upgrades wait for the next day)
    this.premadeSeen = new Set();
    this.walkers = new Set(); // characters walking somewhere on their own
    this.leaving = new Set(); // characters done with but still on their way out (kept animated)
    this.idCompare = {};
    this.dayLog = [];
    this.residents = []; // everyone let into the Haven (for days off)
    this.cases = []; this.havenNews = []; this.notebook = []; this.havenDay = null; this.newsSeen = 0; // Haven consequences (see haven/cases.js)
    this.fitApprovals = {}; // 'srcModel:item>dstModel' -> 'good' | 'bad' (cross-model fits judged at the tailor)
    this.clothingPool = {}; // {modelId: [{itemId, fabric, color}]} styles bought at the Haven tailor; new visitors may wear them
    this.tutorial = null;
    this.paused = false;
    this.busy = false;
    this.objectViewer = null;
    this.moments = new Moments(this); // emotional beats: grief, panic, temper, joy (see moments.js)
  }

  on(evt, fn) { if (!this.listeners.has(evt)) this.listeners.set(evt, new Set()); this.listeners.get(evt).add(fn); return () => this.listeners.get(evt).delete(fn); }
  emit(evt, data) { for (const fn of this.listeners.get(evt) || []) fn(data); }

  async init() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x020303);
    scene.fog = new THREE.Fog(0x050607, 18, 40);
    this.scene = scene;
    this.engine.setScene(scene);
    this.world = new World(scene, this.app.settings);
    this.player = new Player(this.engine, this.world);
    // water / sweat drops: they land on the floor, or in the bathtub when it's there
    this.drips = new Drips(scene, (x, z) => {
      const tub = this.world.tub;
      if (tub?.visible && Math.abs(x - tub.position.x) < 1.1 && Math.abs(z - tub.position.z) < 0.48) return Math.max(0.1, this.world.tubWater?.visible ? this.world.tubWater.position.y : 0.1);
      return this.world.floorAt(x, z);
    });
    this.player.sensitivity = this.app.settings.sensitivity ?? 1;
    this.player.crouchToggle = this.app.settings.crouchMode !== 'hold';
    this.player.zoomToggle = this.app.settings.zoomMode !== 'hold';
    this.player.invertY = !!this.app.settings.invertY;
    this.player.baseFov = this.app.settings.fov ?? 70;
    this.player.radiationFn = (p, fwd, level) => this.radiationAt(p, level);
    this.player.detectFn = (p) => this.metalNear(p);
    this.player.extraColliders = () => (this.run?.ch && this.run.phase !== 'gone' ? [{ x: this.run.ch.root.position.x, z: this.run.ch.root.position.z, r: this.moments.close ? 0.02 : 0.25 }] : []);
    this.player.onSpray = (o, d, dt) => this.onSpray(o, d, dt);
    this.player.aimDistanceFn = (origin, dir) => {
      const hit = this.run?.proxies?.raycast(origin, dir, 6, ['skin', 'hair', 'item']);
      if (hit) return hit.distance;
      this.raycaster.set(origin, dir); this.raycaster.far = 6;
      const w = this.raycaster.intersectObject(this.world.group, true).find((h) => h.object.visible && h.object.material?.visible !== false);
      return w ? w.distance : 3;
    };
    this.player.teleport(SPOTS.playerStart, 0, -0.05);
    this.raycaster = new THREE.Raycaster();
    this.setupHandlers();
    this.ui.onModalChange = () => this.onModalChange();
    this._keydown = (e) => this.onKey(e);
    window.addEventListener('keydown', this._keydown);
    this._canvasClick = () => { if (!this.ui.modalOpen && !this.paused && this.active) this.player.lock(); };
    this.engine.renderer.domElement.addEventListener('click', this._canvasClick);
    this._plc = () => this.onPointerLockChange();
    document.addEventListener('pointerlockchange', this._plc);
    this.unhook = this.engine.add((dt) => this.update(dt));
    this.active = true;
    this.precompileWorld();
  }

  // Compile the facility, held tools and the ID card at the loading screen so
  // nothing in the environment compiles mid-game.
  precompileWorld() {
    const r = this.engine.renderer;
    const blank = document.createElement('canvas'); blank.width = blank.height = 4;
    const card = makeCardMesh(blank, blank, blank, patchMaterial);
    this.scene.add(card);
    const tools = Object.values(this.player.T);
    const vis = tools.map((t) => t.visible);
    tools.forEach((t) => (t.visible = true));
    const prev = r.getRenderTarget();
    try {
      r.setRenderTarget(this.engine.composer.renderTarget1);
      r.compile(this.scene, this.engine.camera);
    } catch (e) { console.warn(e); }
    // draw the facility once from each room into a tiny hidden target: finishes
    // shader linking and uploads every texture before the shift starts
    const rt = new THREE.WebGLRenderTarget(32, 32, { type: THREE.HalfFloatType });
    const cam = this.engine.camera;
    const saved = cam.position.clone(), savedQ = cam.quaternion.clone();
    const views = [[0, 1.6, 2.2, 0, 1.3, -1], [0, 1.6, -3, 0, 1.2, 3], [0, 1.6, 10.5, 0, 1.2, 15], [0, 1.6, 19, 0, 1.2, 11], [-6.7, 1.6, 0, -6.7, 1.2, 8], [9, 1.6, 15, 13, 1.2, 18], [-7.5, 1.6, 18, -12, 1, 19]];
    r.setRenderTarget(rt);
    for (const [x, y, z, tx, ty, tz] of views) {
      cam.position.set(x, y, z); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(true);
      try { r.render(this.scene, cam); } catch (e) { console.warn(e); }
    }
    r.setRenderTarget(prev);
    rt.dispose();
    cam.position.copy(saved); cam.quaternion.copy(savedQ);
    tools.forEach((t, i) => (t.visible = vis[i]));
    this.scene.remove(card);
    card.userData.textures.forEach((t) => t.dispose());
  }

  destroy() {
    this.active = false;
    this.unhook?.();
    window.removeEventListener('keydown', this._keydown);
    this.engine.renderer.domElement.removeEventListener('click', this._canvasClick);
    document.removeEventListener('pointerlockchange', this._plc);
    this.player.unlock();
    this.ui.closeAll();
    this.ui.tutorial(null);
    for (const t of this.tanks) t?.ch?.dispose();
    this.interro?.run.ch?.dispose();
    this.run?.ch?.dispose();
    this.objectViewer?.dispose();
    this.haven?.dispose();
    this.prepared?.done?.then((j) => j?.ch?.dispose()).catch(() => {});
    audio.loop('hose', false);
  }

  // ---------------------------------------------------------------- lifecycle
  async startDay(dayNumber, { count = null, preset = null, resume = null } = {}) {
    this.day = dayNumber;
    this.dayOver = false;
    // a fresh shift: nothing left over from the day before (a transition, someone's hold on the officer)
    this.moments.reset();
    this.engine.fade = 0;
    this.dayLog = resume?.dayLog || [];
    const rng = new RNG((Date.now() ^ (dayNumber * 7919)) >>> 0);
    // the fuller the med bay, the shorter the queue (both ends of the range come down), so the ward doesn't flood
    const beds = Math.max(1, this.world.beds?.length || this.tanks.length || 1);
    const occ = Math.min(1, this.tanks.filter(Boolean).length / beds);
    const hi = Math.max(2, Math.round(7 - occ * 5)), lo = Math.min(hi, occ >= 0.75 ? 1 : occ >= 0.4 ? 2 : 3);
    const n = count ?? (dayNumber === 1 ? rng.int(3, 4) : rng.int(lo, hi));
    this.queue = preset ? preset.slice() : Array.from({ length: n }, () => generateVisitor(rng.int(1, 2 ** 31 - 1), this.models, { tools: this.owned, clothingPool: this.clothingPool }));
    if (!preset && !resume) this.addPremades(rng);
    this.dayTotal = resume?.dayTotal ?? this.queue.length;
    this.rainy = resume ? !!resume.rainy : !preset && dayNumber >= 2 && rng.chance(0.08);
    this.world.setRain(this.rainy);
    this.idCompare = {};
    this.prepared?.done?.then((j) => j?.ch && j.ch !== this.run?.ch && j.ch.dispose());
    this.prepared = null;
    this.prepareNext();
    if (!resume) for (const t of this.tanks) if (t) t.checkedToday = false;
    this.applyUpgrades();
    if (this.world.uvMode) { this.world.setDeconLighting(false); GLOBAL_UNIFORMS.hvUvFlood.value = 0; }
    await this.loadTankCharacters();
    if (resume?.interro) await this.restoreInterro(resume.interro);
    this.player.teleport(SPOTS.playerStart, 0, -0.05);
    this.updateHUD();
    this.setObjective('Press the big <b>NEXT · DECON</b> button on your desk to call the first visitor.');
    if (resume) this.ui.toast(`Day ${dayNumber} resumed — ${this.queue.length} of ${this.dayTotal} visitors still waiting.`, 'warn', 5);
    else this.ui.toast(`Day ${dayNumber} — ${this.dayTotal} visitors expected.`, 'warn', 5);
    if (this.rainy) this.ui.toast('Heavy rain outside today. Visitors will arrive soaked.', '', 6);
  }

  // premade characters: each may turn up once per save, at most one a day
  addPremades(rng) {
    const pool = (this.app.premades || []).filter((p) => p.enabled !== false && !this.premadeSeen.has(p.id) && this.app.models.some((m) => m.entry.id === p.modelId));
    if (!pool.length) return;
    const chance = this.day === 1 ? 0.12 : 0.22;
    const pick = rng.shuffle(pool).find(() => rng.chance(chance));
    if (!pick) return;
    const spec = generateVisitor(rng.int(1, 2 ** 31 - 1), this.app.models, { premade: pick, tools: this.owned });
    this.queue.splice(rng.int(this.day === 1 ? 1 : 0, this.queue.length), 0, spec);
    this.premadeSeen.add(pick.id);
  }

  // Install purchased upgrades: rebuild the ward and equipment, re-seat patients in beds.
  applyUpgrades() {
    this.lv = { ...this.owned };
    const patients = this.tanks.filter(Boolean);
    this.world.applyUpgrades(this.lv);
    this.player.setUpgrades?.(this.lv);
    const beds = this.world.beds;
    this.tanks = beds.map(() => null);
    patients.slice(0, beds.length).forEach((p, i) => { this.tanks[i] = p; });
    this.registerBeds();
    for (let i = 0; i < this.tanks.length; i++) if (this.tanks[i]?.ch) this.placeInTank(this.tanks[i], i);
  }
  // after the training shift: basic kit, no money, empty ward
  resetForNewGame() {
    for (const t of this.tanks) t?.ch?.dispose();
    this.tanks = [];
    this.owned = { ...START_LEVELS };
    this.credits = 0;
    this.premadeSeen = new Set();
  }

  // ---------------------------------------------------------------- upgrades shop
  openShop() {
    const body = el('div', { class: 'shop' });
    const render = () => {
      body.innerHTML = '';
      body.append(el('p', {}, 'Credits: ', el('b', { class: this.credits < 0 ? 'bad' : 'ok' }, String(this.credits)), el('span', { class: 'muted' }, ' · items marked ☾ are installed overnight (ready next shift).')));
      for (const [key, tr] of Object.entries(TRACKS)) {
        const own = this.owned[key], inst = this.lv[key];
        const cur = tr.levels[own], next = tr.levels[own + 1];
        const pending = own > inst;
        let block = null;
        if (next && key === 'cure') {
          // a new tank replaces two cots: make sure nobody would lose their bed
          const cap = 20 - Math.min(10, own + 1);
          const occ = this.tanks.filter(Boolean).length;
          if (own + 1 <= 10 && occ > cap) block = 'Free a bed first: the ward is too full to remove two cots.';
        }
        const row = el('div', { class: 'shop-row' },
          el('div', {}, el('b', {}, tr.name), el('div', { class: 'muted' }, `Now: ${cur.name}${pending ? ` (☾ ${tr.levels[own].name} installs overnight)` : ''}`),
            next ? el('div', { style: { marginTop: '4px' } }, el('span', { class: 'shop-next' }, `Next: ${next.name}${next.overnight ? ' ☾' : ''}`), ' — ', next.desc) : el('div', { class: 'ok', style: { marginTop: '4px' } }, 'Fully upgraded.'),
            block ? el('div', { class: 'warn' }, block) : null),
          next ? el('button', { class: 'primary', disabled: this.credits < next.price || !!block, onclick: () => this.buyUpgrade(key, render) }, `Buy · ${next.price} cr`) : el('span'));
        body.append(row);
      }
    };
    render();
    this.ui.modal(el('div', {}, body), { title: 'Supply Terminal — Equipment Upgrades', cls: 'wide' });
    this.emit('shopOpened');
  }
  buyUpgrade(key, rerender) {
    const tr = TRACKS[key], next = tr.levels[this.owned[key] + 1];
    if (!next || this.credits < next.price) return;
    this.credits -= next.price;
    this.owned[key]++;
    audio.good();
    // tools take effect at once; installations wait for the night
    if (!next.overnight) { this.lv[key] = this.owned[key]; this.world.applyUpgrades(this.lv); this.player.setUpgrades?.(this.lv); this.registerBeds(); }
    this.ui.toast(next.overnight ? `${next.name} ordered — it will be installed overnight.` : `${next.name} acquired.`, 'good', 4);
    this.updateHUD();
    this.autosave();
    rerender?.();
  }

  bedName(i) { const b = this.world.beds[i]; return b ? (b.kind === 'tank' ? `Tank ${i + 1}` : `Cot ${i + 1}`) : `Bed ${i + 1}`; }

  async loadTankCharacters() {
    for (let i = 0; i < this.tanks.length; i++) {
      const t = this.tanks[i];
      if (!t || t.ch) continue;
      t.ch = await buildVisitorCharacter(t.spec, this.modelsById, { lowRes: true });
      this.placeInTank(t, i);
    }
  }

  placeInTank(t, i) {
    const ch = t.ch, bed = this.world.beds[i];
    for (const it of ch.items.values()) if (!['underwear', 'fixed'].includes(it.category)) ch.setItemVisible(it.id, false);
    ch.face.setBase({ relaxed: 0.6 });
    ch.animator.lookTarget = null;
    ch.lookAt(null);
    placeAtRest(ch, bed);
    if (bed.kind === 'tank') { ch.setFloating(true); ch.setWetAll(1); ch.setHairWet(1); }
    else ch.setFloating(false);
    ch.setLayers({ fx: 0.4 });
    ch.setRadiation(t.spec.body.rad > 0 && t.level > 0);
    this.scene.add(ch.root);
    this.updateLaundry();
  }

  // ---- the ward laundry rack: each patient's washed clothes, waiting for their release
  laundryLoads() {
    const out = [];
    this.tanks.forEach((t, i) => {
      if (!t?.run || !(t.run.washer || []).length) return;
      const ch = t.ch;
      const items = t.run.washer.map((id) => {
        const it = ch?.items.get(id);
        const mesh = it?.meshes[0];
        const c = mesh ? ch.slotColor(mesh.userData.slot, mesh.material) : null;
        return { id, name: it?.name || 'Garment', color: Array.isArray(c) ? c : c?.isColor ? [c.r, c.g, c.b] : [0.55, 0.55, 0.58] };
      });
      out.push({ i, t, items, colors: items.map((x) => x.color) });
    });
    return out;
  }
  updateLaundry() { try { this.world.setLaundry?.(this.laundryLoads()); } catch (e) { console.warn('laundry', e); } }
  openLaundry() {
    const loads = this.laundryLoads();
    if (!loads.length) { this.ui.modal(el('div', {}, el('p', {}, 'The rack is empty: no patient in the ward has washed clothes waiting.'), el('div', { class: 'row' }, el('button', { onclick: () => this.ui.closeTop() }, 'Close'))), { title: 'Ward Laundry' }); return; }
    const list = el('div', { class: 'col' });
    for (const L of loads) {
      const s = L.t.spec;
      list.append(el('div', { class: 'laundry-load', style: { border: '1px solid var(--line)', borderRadius: '4px', padding: '8px 10px', margin: '4px 0' } },
        el('div', {}, el('b', {}, `${s.card.first} ${s.card.last}`), el('span', { class: 'muted' }, ` · ${this.bedName(L.i)}`)),
        el('div', { class: 'muted', style: { fontSize: '13px', margin: '4px 0' } }, L.items.map((x) => x.name).join(', ')),
        el('button', { class: 'danger', onclick: () => { m.close(); this.burnLoad(L.i); } }, 'Burn the whole load…')));
    }
    const m = this.ui.modal(el('div', { style: { width: '440px' } },
      el('p', { class: 'muted' }, 'Washed clothes of the patients in the Medical Ward. Washing does not remove contamination, and one contaminated garment spreads it to everything washed with it: if something contaminated went into a load, the whole load has to go.'),
      list,
      el('div', { class: 'row' }, el('button', { onclick: () => m.close() }, 'Close'))), { title: 'Ward Laundry' });
  }
  burnLoad(i) {
    const t = this.tanks[i];
    if (!t?.run || !(t.run.washer || []).length) return;
    const s = t.spec, name = `${s.card.first} ${s.card.last}`;
    const doIt = () => {
      m.close();
      const run = t.run, ids = [...run.washer];
      const bad = ids.filter((id) => CONTAMINATED.includes(s.clothing?.[id]));
      const bloody = ids.filter((id) => s.bloody?.[id]);
      for (const id of ids) run.fate[id] = 'burn';
      run.burnedLoad = ids;
      run.washer = [];
      audio.burst({ dur: 0.9, freq: 180, gain: 0.25 });
      const glow = this.world.incGlow?.material;
      if (glow) { glow.emissiveIntensity = 2.5; setTimeout(() => { glow.emissiveIntensity = 0.6; }, 1600); }
      if (bad.length) {
        // caught the mistake before it walked into the Haven: most of the penalty is waived
        this.recordResults(s, [{ sev: 'ok', text: `Burned ${name}'s laundry load: contamination caught before release.` }]);
        this.credits += 10;
        this.ui.toast(`The load is burned. Contamination caught in time (+15 credits). ${name} will have nothing to wear when released.`, 'ok', 6);
      } else if (bloody.length) {
        this.recordResults(s, [{ sev: 'ok', text: `Burned ${name}'s bloodied laundry load.` }]);
        this.ui.toast(`The load is burned. ${name} will have nothing to wear when released.`, 'ok', 5);
      } else {
        this.recordResults(s, [{ sev: 'minor', text: `Burned ${name}'s clean laundry load.` }]);
        this.ui.toast(`The load was clean. ${name} will have nothing to wear when released.`, 'warn', 5);
      }
      run.favor = Math.max(-100, (run.favor ?? 0) - (bad.length ? 4 : 12));
      run.lostLoad = true;
      this.updateLaundry();
      this.autosave();
    };
    const m = this.ui.modal(el('div', { style: { width: '420px' } },
      el('p', {}, `Everything washed for ${name} goes into the incinerator:`),
      el('p', { class: 'muted' }, t.run.washer.map((id) => t.ch?.items.get(id)?.name || 'Garment').join(', ')),
      el('p', { class: 'warn' }, `${s.sex === 'male' ? 'He' : 'She'} will have nothing to wear but underwear when released.`),
      el('div', { class: 'row' }, el('button', { class: 'danger', onclick: doIt }, 'Burn it all'), el('button', { onclick: () => m.close() }, 'Cancel'))), { title: 'Burn Laundry Load' });
  }

  // --------------------------------------------------------------- HUD bits
  updateHUD() {
    const remaining = this.queue.length + (this.run ? 1 : 0);
    const occ = this.tanks.filter(Boolean).length;
    this.ui.dayInfo(`<b>DAY ${this.day}</b> · Year ${CURRENT_YEAR}<br>Visitors left: ${remaining}/${this.dayTotal}<br>Ward beds: ${occ}/${this.tanks.length}<br>Credits: <span class="${this.credits < 0 ? 'bad' : 'ok'}">${this.credits}</span>`);
  }
  setObjective(html) { this.objectiveHTML = html; this.ui.objective(html); }

  say(ch, text, who, template = null, opts = {}) {
    if (!text) return 0;
    const female = ch?.spec ? ch.spec.sex !== 'male' : true;
    text = sexed(text, female ? 'female' : 'male');
    // described actions ("*shivers*") are acted out, not read aloud; sounds ("*sniff*") stay
    const acted = splitActions(text);
    text = acted.text;
    if (!text) { performActions(ch, acted.actions, this); return acted.actions.length ? 1.2 : 0; }
    heardLine(text); // remembered, so the same line doesn't come round again soon (speech/fresh.js)
    // in their own words: everyone has their own way of saying things (speech/idiolect.js);
    // answers read from the ID card (a template) and lines marked raw are said as written
    if (ch?.spec && !template && !opts.raw) { ch.idio ||= idiolectOf(ch.spec); try { text = restyle(text, ch.idio); } catch (e) { console.warn('restyle', e); } }
    if (ch && !ch.voice && ch.spec) {
      const P = personalityOf(ch.spec), v = makeVoiceProfile(ch.spec.seed, ch.spec.sex, ch.spec.age);
      ch.voice = { ...v, rate: v.rate * (P.rate || 1), pitch: v.pitch * (P.pitch || 1), ...(ch.spec.premade?.voice ? { base: undefined, ...ch.spec.premade.voice } : {}) };
    }
    // voices behind glass come through the intercom; in-room voices are panned
    const behindGlass = ch && (this.run?.ch === ch && ['arriving', 'booth'].includes(this.run.phase) || this.interro?.run.ch === ch);
    let pan = 0;
    if (ch) {
      const cam = this.engine.camera;
      const p = ch.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)).applyMatrix4(cam.matrixWorldInverse);
      pan = Math.max(-0.8, Math.min(0.8, p.x / Math.max(0.5, Math.hypot(p.x, p.z))));
    }
    const att = ch?.face?.attitude || 0;
    // shouted words (all capitals, or a double '!') get a shouting voice; callers can ask for a style (e.g. a whisper)
    const shouting = /\b[A-Z]{3,}\b/.test(text.replace(/\b(?:ID|OK|TV)\b/g, '')) || /!!/.test(text);
    const emotion = opts.emotion || (shouting ? 'shout' : null) || ch?.face?.timed?.[ch.face.timed.length - 1]?.name || (ch?.face?.base?.sad > 0.3 ? 'sad' : att < -0.4 ? 'angry' : ch?.face?.base?.happy > 0.3 || att > 0.45 ? 'happy' : 'neutral');
    // a speaker always finishes their current line: a new one waits its turn
    const key = ch || this;
    const now = performance.now() / 1000;
    // passing remarks (opts.chatter) belong to the moment: if they're still talking, it goes unsaid;
    // and a line that matters cuts a remark short rather than waiting behind it
    if (opts.chatter && key._busyUntil > now) return 0;
    if (!opts.chatter && key._chatter && key._busyUntil > now) opts = { ...opts, interrupt: true };
    // the one exception: a shock cuts them off mid-sentence (and drops whatever they were about to say)
    if (opts.interrupt && key._busyUntil > now) {
      for (const q of key._lines || []) { try { q.v.stop?.(); } catch {} clearTimeout(q.timer); }
      key._lines = [];
      key._busyUntil = now;
      ch?.face && (ch.face.talkUntil = ch.face.time);
    }
    const delay = key._busyUntil > now ? key._busyUntil - now + (opts.interrupt ? 0.05 : 0.25) : 0;
    const v = ch
      ? audio.voice(text, female, { profile: ch.voice, radio: behindGlass, pan: behindGlass ? 0 : pan, emotion, template, overrides: this.nameSay(ch), delay })
      : audio.voice(text, false, { profile: this.interrogatorVoice || (this.interrogatorVoice = makeVoiceProfile(4242, 'male', 'adult', { bases: false })), radio: true, template, delay });
    const dur = v.duration || text.length * 0.05;
    key._busyUntil = now + delay + dur;
    key._chatter = !!opts.chatter;
    const start = () => {
      if (ch && ch.root && !ch.root.parent) return; // they left in the meantime
      performActions(ch, acted.actions, this);
      ch?.face?.talk(dur + 0.5, v.syllables);
      const an = ch?.animator;
      if (an && text.length > 28 && !an.walking && an.pose !== 'armsUp' && Math.random() < an.personality.gesture) an.play(Math.random() < 0.6 ? 'explain' : 'explainL');
      this.ui.subtitle(who || (ch?.spec ? this.speakerName(ch) : ''), text, Math.max(2.5, dur + 1.2));
    };
    // something timed to a word of the line (opts.at = { word: /regex/, fn }): a sneeze on the "achoo"
    if (opts.at) {
      const hit = v.words?.find((w) => opts.at.word.test(w.word));
      const plain = text.toLowerCase(), i = plain.search(opts.at.word);
      const t = (hit ? hit.t : dur * Math.max(0, i) / Math.max(1, plain.length)) + (opts.at.offset || 0);
      setTimeout(() => { if (!ch || ch.root?.parent) opts.at.fn(); }, (delay + t) * 1000);
    }
    const entry = { v, timer: delay > 0 ? setTimeout(start, delay * 1000) : null };
    if (!delay) start();
    key._lines = (key._lines || []).filter((q) => q.end > now).concat(Object.assign(entry, { end: now + delay + dur }));
    // talking about someone they lost can choke them up
    if (ch && !opts.moment) this.moments.griefCheck(ch, text, delay + dur);
    return delay + dur;
  }
  // a premade character's own pronunciation of their name
  nameSay(ch) {
    const pm = ch?.spec?.premade, c = ch?.spec?.card;
    if (!pm?.say || !c) return undefined;
    const o = {};
    if (pm.say.first) o[c.first.toLowerCase()] = pm.say.first;
    if (pm.say.last) o[c.last.toLowerCase()] = pm.say.last;
    return o;
  }
  react(kind, emotion = null, w = 0.8, run = this.run, opts = {}) {
    const r = run;
    if (!r?.ch) return;
    const trait = { admit: 'admit', admire: null, deny: 'deny', tank: 'tank', dressed: 'dressed', hoseStart: 'hose', hoseExpect: 'hose', interro: null }[kind];
    // routine orders (arms up/down, turn around): only now and then, and never queued behind something they're already saying
    if (POSE_LINES.has(kind) && (this.speaking(r.ch) || Math.random() > POSE_TALK)) { if (emotion) r.ch.face.flash(emotion, w, 2.2); return; }
    const line = this.gate(kind, r) || this.pickLine(REACT[kind], r, trait);
    // a startle cuts off whatever they were saying
    if (line) this.say(r.ch, line, undefined, null, { interrupt: emotion === 'surprised' || opts.interrupt });
    if (emotion) r.ch.face.flash(emotion, w, 2.2);
  }

  // still talking, or with a line waiting its turn
  speaking(ch) { return !!ch && (ch._busyUntil || 0) > performance.now() / 1000; }

  // After the booth the officer knows the name on the card.
  speakerName(ch) { return ch?.knownName || 'Visitor'; }

  // a line built from the visitor's own story (speech/gate.js) most of the time; the written pools otherwise
  // a built line for a moment of the inspection (speech/gate.js); now and then null, and the written pool has its turn
  gate(kind, run, p = 1, extra = {}) { if (!run?.spec || Math.random() > p) return null; try { return gateLine(kind, run, this, extra) || null; } catch (e) { console.warn('gate line', e); return null; } }

  // pools are arrays, or { neutral, friendly, hostile } chosen by the visitor's favor
  // trait: a TRAIT_LINES key; the visitor's personality has its own lines for it most of the time
  pickLine(pool, run, trait = null) {
    const pick = fresh;
    const own = trait && TRAIT_LINES[run?.spec?.personality]?.[trait];
    if (own?.length && (!pool || Math.random() < 0.7)) return pick(own);
    if (!pool) return null;
    if (Array.isArray(pool)) return pick(pool);
    const f = run?.favor ?? 0;
    return pick(f > 35 && pool.friendly ? pool.friendly : f < -35 && pool.hostile ? pool.hostile : pool.neutral);
  }

  // Favor: how the visitor feels about the officer (-100..100).
  favor(run, delta) {
    if (!run) return;
    run.favor = clamp((run.favor ?? 0) + delta, -100, 100);
    if (run.ch) run.ch.face.attitude = run.favor / 100;
  }
  // ------------------------------------------------ fear, sweat, soiling, blushing
  // something frightening happened; how much it lands depends on who they are
  scare(run, amount) {
    if (!run?.spec) return;
    const P = personalityOf(run.spec);
    run.fear = clamp((run.fear ?? 0) + amount * (amount > 0 ? (0.55 + (P.nervous || 0) * 0.9 + (run.spec.nervous || 0) * 0.3) * (P.coward ? 1.5 : 1) : P.coward ? 0.5 : 1), 0, 1);
  }
  blush(run, v, floor = null) {
    if (!run) return;
    run.blushT = Math.max(run.blushT || 0, v);
    if (floor != null) run.blushFloor = Math.max(run.blushFloor || 0, floor);
  }
  toneOf(run) { return TONE[run.spec.personality] || 'shy'; }

  // the moment of arrival: whatever happened on the road
  applyArrival(run) {
    const m = run.spec.moisture || {};
    run.fear = m.fear || 0;
    run.sweat = m.sweat || 0; run.clothSweat = run.sweat * 0.95;
    run.soilSkin = run.clothSoil = 0;
    if (m.soil) { run.soiled = 'arrived'; run.soilSkin = m.soil; run.clothSoil = m.soil * 0.95; run.blushFloor = 0.45; run.blushT = 0.6; }
    run.ch.setSweat(run.sweat, run.clothSweat);
    run.ch.setSoil(run.soilSkin, run.clothSoil);
  }

  updateBody(run, dt) {
    const ch = run?.ch;
    if (!ch || !run.spec.moisture) return;
    const m = run.spec.moisture, P = personalityOf(run.spec);
    const inWater = run.inBath || ch.floating;
    // fear eases back toward the visitor's baseline
    const base = (m.fear || 0) * 0.8;
    if (run.fear > base) run.fear = Math.max(base, run.fear - dt * (P.coward ? 0.003 : 0.006));
    // a coward is terrified of the officer: having them close during the inspection is the worst
    const inspecting = ['decon', 'hose', 'inspect'].includes(run.phase);
    if (P.coward && inspecting && !run.washing) {
      const dist = this.player.pos.distanceTo(ch.root.position);
      if (dist < 2.2) run.fear = Math.min(1, run.fear + dt * 0.03 * (2.2 - dist));
    }
    // sweat: nerves and a warm room (the heaters) make a sweaty visitor sweat
    const heat = this.lv.room >= 2 && ['decon', 'hose', 'inspect', 'released'].includes(run.phase) ? 0.2 : 0;
    const target = clamp(m.sweatProne * (0.2 + run.fear * 0.9) * (P.coward ? 1.35 : 1) + heat * m.sweatProne * 1.5, 0, 1);
    if (!inWater && !run.washing) {
      if (target > run.sweat) run.sweat = Math.min(target, run.sweat + dt * 0.008 * (0.5 + m.sweatProne) * (P.coward ? 2.2 : 1));
      else run.sweat = Math.max(target, run.sweat - dt * 0.002);
    }
    // worn tops and bottoms soak up the sweat
    const dressed = [...ch.items.values()].some((it) => !it.removed && ['top', 'outer', 'onepiece', 'bottom'].includes(it.category));
    if (dressed) run.clothSweat = Math.max(run.clothSweat || 0, run.sweat * 0.9);
    // a fresh accident spreads for a few seconds
    if (run.soilAnim) {
      const a = run.soilAnim;
      a.t += dt;
      run.soilSkin = Math.max(run.soilSkin, a.to * Math.min(1, a.t / 5) ** 0.7);
      if (a.cloth) run.clothSoil = Math.max(run.clothSoil, a.to * 0.95 * Math.min(1, Math.max(0, a.t - 0.8) / 6) ** 0.7);
      if (a.t > 7) run.soilAnim = null;
    }
    if (Math.abs((run._sw ?? -1) - run.sweat) > 0.004 || Math.abs((run._csw ?? -1) - run.clothSweat) > 0.004) { run._sw = run.sweat; run._csw = run.clothSweat; ch.setSweat(run.sweat, run.clothSweat); }
    if (run._so !== run.soilSkin || run._cso !== run.clothSoil) { run._so = run.soilSkin; run._cso = run.clothSoil; ch.setSoil(run.soilSkin, run.clothSoil); }
    // blushing fades back to whatever lingers
    run.blushT = Math.max(run.blushFloor || 0, (run.blushT || 0) - dt * 0.05);
    run._blush = damp(run._blush || 0, run.blushT, 2.5, dt);
    if (Math.abs((ch._blushSet ?? -1) - run._blush) > 0.01) { ch._blushSet = run._blush; ch.setBlush(run._blush); }
    const near = this.player.pos.distanceTo(ch.root.position) < 7;
    const quiet = ch.face.time >= ch.face.talkUntil;
    // dripping sweat gets a comment, once
    if (run.sweat > 0.62 && !run.sweatSaid && near && quiet && !run.washing) {
      run.sweatSaid = true;
      const pool = heat && Math.random() < 0.5 ? SWEAT_HEAT : SWEAT_LINES;
      this.say(ch, this.gate(pool === SWEAT_HEAT ? 'sweatHeat' : 'sweat', run) || fresh(pool));
      ch.animator.play(Math.random() < 0.5 ? 'rubNeck' : 'touchFace');
    }
    run.peakFear = Math.max(run.peakFear || 0, run.fear || 0);
    // terror: trembling, pleading
    if (run.fear > 0.75 && !inWater) {
      ch.animator.shiver = Math.max(ch.animator.shiver || 0, (run.fear - 0.6) * 1.2);
      if (!run.terrorSaid && near && quiet && Math.random() < dt * 0.3) { run.terrorSaid = true; this.say(ch, this.gate('terrified', run) || fresh(TERRIFIED)); ch.face.flash('sad', 0.8, 2.5); }
    }
    // the terrified can lose control (only those prone to it, and only once)
    if (m.soilProne && !run.soiled && run.fear >= (P.coward ? (inspecting ? 0.62 : 0.72) : 0.85) && !inWater && !run.washing && !['arriving', 'leaving', 'gone'].includes(run.phase)) {
      run.soilCountdown = (run.soilCountdown ?? 1.5 + Math.random() * 3) - dt;
      if (run.soilCountdown <= 0) this.soilAccident(run);
    } else run.soilCountdown = null;
  }

  soilAccident(run) {
    const ch = run.ch, an = ch.animator, tone = this.toneOf(run);
    run.soiled = 'here';
    const bottomsOn = [...ch.items.values()].some((it) => !it.removed && ['bottom', 'onepiece'].includes(it.category));
    const coward = personalityOf(run.spec).coward;
    run.soilAnim = { t: 0, to: coward ? 0.9 + Math.random() * 0.1 : 0.7 + Math.random() * 0.3, cloth: bottomsOn };
    // the sound of it: through clothes it's muffled, bare it splashes on the floor; fainter from afar
    const near = this.player.pos.distanceTo(ch.root.position);
    if (near < 9) audio.trickle({ dur: 4.5 + Math.random() * 2, gain: 0.05 * Math.min(1, 1.4 / Math.max(0.8, near)) * (bottomsOn ? 0.7 : 1), muffled: bottomsOn });
    ch.soilFlow = coward ? 1.5 : 1;
    // utterly mortifying: frozen, then hiding their face, red to the ears
    ch.face.flash('surprised', 1, 1.2);
    setTimeout(() => { if (run.ch) { ch.face.flash('sad', 1, 6); ch.face.eyesClosed = 0.35; } }, 1200);
    setTimeout(() => { if (run.ch) ch.face.eyesClosed = 0; }, 5000);
    an.play('lookDown');
    // both hands over the face, head down, for a long mortified moment
    setTimeout(() => { if (run.ch && !run.armsUp) an.play('hideFace', 1, 7 + Math.random() * 3); }, 1400);
    if (!run.armsUp) an.armStyle = 'modest';
    an.lookWeight = 0.05;
    clearTimeout(run.shyTimer);
    run.shyTimer = setTimeout(() => { if (run.ch) { an.lookWeight = 0.4; } }, 14000);
    this.blush(run, 1, 0.55);
    const lines = SOIL_LINES[tone];
    setTimeout(() => { if (run.ch) this.say(ch, this.gate('soil', run) || fresh(lines), undefined, null, { interrupt: true }); }, 900);
    setTimeout(() => { if (run.ch && Math.random() < 0.7) this.say(ch, this.gate('soilAfter', run) || fresh(SOIL_AFTER)); }, 9000);
    run.fear = Math.max(0.6, run.fear - 0.2);
    this.favor(run, tone === 'gruff' ? -6 : -3);
    run.events?.push('soiled');
  }

  // A bared piece of underwear gets its remark when the officer, hands free, looks at it for a moment.
  watchUnderwear(run, dt) {
    const seen = run.uwSeen;
    if (!seen || (seen.bottom !== 'pending' && seen.bra !== 'pending')) return;
    if (!['decon', 'hose', 'inspect'].includes(run.phase) || run.washing || this.player.carrying || this.ui.modalOpen) { run.uwLook = 0; return; }
    const cam = this.engine.camera, o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
    const ch = run.ch, sc = ch.look.scale || 1;
    let part = null;
    for (const [p, bone, dy] of [['bottom', 'hips', -0.06], ['bra', 'chest', 0.04]]) {
      if (seen[p] !== 'pending') continue;
      const at = ch.boneWorld(bone); at.y += dy * sc;
      const v = at.sub(o), dist = v.length();
      // a deliberate look: close, and aimed squarely at it (zooming in widens the margin a little)
      const cone = 0.075 + 0.025 / Math.max(0.5, dist) + this.player.zoom * 0.03;
      if (dist < 2.6 && v.normalize().dot(d) > Math.cos(cone)) { part = p; break; }
    }
    if (!part) { run.uwLook = Math.max(0, (run.uwLook || 0) - dt * 2); return; }
    run.uwLook = (run.uwLook || 0) + dt;
    if (run.uwLook < 0.4) return;
    run.uwLook = 0;
    seen[part] = true;
    const line = this.underwearSeen(run, part);
    if (line) this.say(run.ch, part === 'bra' ? singularGarment(line) : line);
  }

  // Wet, pale underwear goes see-through after the wash, and a woman without a bra is bare once her
  // top is off: both are far worse than ordinary underwear being seen, and come when looked at.
  // a woman with no bra whose top is off
  bareChested(run) {
    const spec = run?.spec;
    if (!run?.ch || !spec || spec.sex === 'male' || spec.underwear?.bra) return false;
    return !this.removableItems().some((o) => !o.removed && ['top', 'outer', 'onepiece'].includes(o.category));
  }
  // and how awkward that stays for as long as it lasts: arms locked over her chest, eyes on the
  // floor, red in the face, flinching when the officer comes close or stares, begging to cover up
  bareAwkward(run, dt) {
    const ch = run.ch, an = ch.animator;
    const on = this.bareChested(run) && ['decon', 'hose', 'inspect'].includes(run.phase) && !run.inBath;
    if (!on) {
      if (run.bareAwk) { run.bareAwk = null; if (!run.armsUp) an.styleLock = false; an.lookWeight = Math.max(an.lookWeight, 0.4); }
      return;
    }
    const A = run.bareAwk || (run.bareAwk = { t: 0, fid: 2 + Math.random() * 2, stare: 0, said: 0, close: false });
    A.t += dt;
    if (!run.armsUp) { an.armStyle = 'hug'; an.styleLock = true; }
    if (!this.moments.busy(ch)) an.lookWeight = Math.min(an.lookWeight, 0.12);
    // she never stops blushing
    this.blush(run, 0.7, 0.5);
    const d = this.player.pos.distanceTo(ch.root.position);
    // the officer stepping in close makes her shrink back
    const close = d < 1.15;
    if (close && !A.close && !run.armsUp) { an.play('shrinkBack'); ch.face.flash('surprised', 0.7, 1.5); this.scare(run, 0.03); }
    A.close = close;
    // looking straight at her chest, over and over
    const cam = this.engine.camera, o = cam.getWorldPosition(new THREE.Vector3()), dir = cam.getWorldDirection(new THREE.Vector3());
    const at = ch.boneWorld('chest'); at.y += 0.04 * (ch.look.scale || 1);
    const v = at.sub(o), dist = v.length();
    const staring = dist < 3.2 && v.normalize().dot(dir) > Math.cos(0.16) && !this.ui.modalOpen && !this.player.carrying;
    A.stare = staring ? A.stare + dt : Math.max(0, A.stare - dt);
    const quiet = ch.face.time >= ch.face.talkUntil && !this.moments.busy(ch);
    if (A.stare > 2.2 && quiet && A.t - A.said > 7 && run.exposed?.bare === true) {
      A.said = A.t; A.stare = 0;
      const tone = this.toneOf(run);
      const lines = { shy: ["P-please stop looking...", "Could I... could I please have something to cover up with?", "Please... I know you have to, but... please...", "I want to disappear..."], bold: ["Officer. My face is up here.", "Okay, you've had a good long look. Can I get a towel or something?", "This is... really not fun for me, you know.", "Seriously. Stop."], gruff: ["...Eyes up.", "...Done staring?", "...Give me something to cover up with.", "...Enough."] }[tone];
      this.say(ch, this.gate('bareStare', run) || fresh(lines), undefined, null, { emotion: tone === 'gruff' ? 'angry' : 'sad' });
      if (!run.armsUp) an.play(tone === 'shy' ? 'hideFace' : 'lookDown', 1, tone === 'shy' ? 3.5 : 0);
      else { an.play('flinchHead'); ch.face.eyesClosed = 0.8; setTimeout(() => { if (run.ch === ch) ch.face.eyesClosed = 0.4; }, 2500); }
      this.blush(run, 1, 0.75);
      this.favor(run, -2); this.scare(run, 0.04);
      ch.face.flash(tone === 'gruff' ? 'angry' : 'sad', 0.9, 3);
    }
    // small nervous fidgets: a quick glance at the officer and away, turning half away, trembling
    A.fid -= dt;
    if (A.fid <= 0 && quiet && !an.walking) {
      A.fid = 2.5 + Math.random() * 3.5;
      const r = Math.random();
      if (r < 0.3) { an.play('glance'); setTimeout(() => { if (run.ch === ch) an.play('lookDown'); }, 700); }
      else if (r < 0.5) an.play('lookDown');
      else if (r < 0.65 && !run.armsUp) an.play('shrinkBack');
      else if (r < 0.8) an.play('tremble');
      else ch.face.flash('sad', 0.6, 2);
    }
  }

  watchExposure(run, dt) {
    const ch = run.ch, spec = run.spec;
    if (!ch || spec.sex === 'male' || !['decon', 'hose', 'inspect'].includes(run.phase) || run.inBath || run.washing) return;
    this.bareAwkward(run, dt);
    const ex = run.exposed || (run.exposed = {});
    const worn = this.removableItems().filter((o) => !o.removed);
    const topOn = worn.some((o) => ['top', 'outer', 'onepiece'].includes(o.category));
    const botOn = worn.some((o) => ['bottom', 'onepiece'].includes(o.category));
    const uw = spec.underwear || {};
    const wet = (ch.wetAll || 0) > 0.5;
    // the shader turns pale underwear see-through in proportion to how light it is
    const sheer = (u) => { if (!u) return 0; const c = u.color || [1, 1, 1]; const L = c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114; const t = Math.min(1, Math.max(0, (L - 0.38) / 0.44)); return t * t * (3 - 2 * t) * 0.78; };
    if (!uw.bra && !topOn && !ex.bare) {
      ex.bare = 'pending';
      // the moment the top comes off they cover themselves
      clearTimeout(run.shyTimer); // they keep covering up, not just for a moment
      if (!run.armsUp) ch.animator.armStyle = 'hug';
      this.blush(run, 0.85, 0.45);
      ch.face.flash('surprised', 0.7, 1.4);
    }
    if (wet && uw.bra && !topOn && !ex.sheerBra && sheer(uw.bra) > 0.3) ex.sheerBra = 'pending';
    if (wet && uw.bottom && !botOn && !ex.sheerBottom && sheer(uw.bottom) > 0.3) ex.sheerBottom = 'pending';
    if (!Object.values(ex).includes('pending')) return;
    if (this.player.carrying || this.ui.modalOpen) { run.exLook = 0; return; }
    const cam = this.engine.camera, o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
    const sc = ch.look.scale || 1;
    let part = null;
    for (const [p, bone, dy] of [['bare', 'chest', 0.04], ['sheerBra', 'chest', 0.04], ['sheerBottom', 'hips', -0.06]]) {
      if (ex[p] !== 'pending') continue;
      const at = ch.boneWorld(bone); at.y += dy * sc;
      const v = at.sub(o), dist = v.length();
      const cone = 0.1 + 0.03 / Math.max(0.5, dist) + this.player.zoom * 0.03;
      if (dist < 3 && v.normalize().dot(d) > Math.cos(cone)) { part = p; break; }
    }
    if (!part) { run.exLook = Math.max(0, (run.exLook || 0) - dt * 2); return; }
    run.exLook = (run.exLook || 0) + dt;
    if (run.exLook < 0.35) return;
    run.exLook = 0;
    ex[part] = true;
    const tone = this.toneOf(run), P = personalityOf(spec), an = ch.animator;
    const pick = fresh;
    // no bra at all is the worst of it
    const bare = part === 'bare';
    const k = (tone === 'shy' ? 1.2 : tone === 'bold' ? 0.75 : 0.95) * (P.shy || 1);
    this.blush(run, 1, Math.min(0.85, (bare ? 0.75 : 0.42) * k));
    this.scare(run, (bare ? 0.2 : 0.08) * k);
    this.favor(run, -Math.round((bare ? 12 : 5) * k));
    ch.face.flash(tone === 'gruff' ? 'angry' : bare || tone === 'shy' ? 'sad' : 'surprised', 1, bare ? 5 : 3.5);
    if (!run.armsUp) an.armStyle = part === 'sheerBottom' ? 'modest' : 'hug';
    if (bare) { an.play('shrinkBack'); setTimeout(() => { if (run.ch === ch && !run.armsUp) an.play('hideFace', 1, tone === 'gruff' ? 2.5 : 4 + Math.random() * 2); }, 700); }
    else an.play(tone === 'shy' ? (Math.random() < 0.5 ? 'coverFace' : 'lookDown') : 'lookDown');
    an.lookWeight = 0.08;
    clearTimeout(run.exTimer);
    run.exTimer = setTimeout(() => { if (run.ch) an.lookWeight = 0.4; }, bare ? 16000 : 10000);
    if (tone === 'shy' || bare) { ch.face.eyesClosed = 0.3; setTimeout(() => { if (run.ch) ch.face.eyesClosed = 0; }, 2500); }
    run.events?.push(bare ? 'exposedBare' : 'exposedSheer');
    const line = this.gate(bare ? 'bare' : 'sheer', run) || pick((bare ? BARE_LINES : SHEER_LINES)[tone] || SHEER_LINES.shy);
    this.say(ch, part === 'sheerBra' ? singularGarment(line) : line, undefined, null, { interrupt: true });
    // a very shy woman may not hold it together
    if (bare && tone !== 'gruff' && Math.random() < (tone === 'shy' ? 0.55 : 0.2)) setTimeout(() => { if (run.ch === ch) { ch.cry(0.55, 7); ch.animator.play('wipeEyes'); } }, 3000);
  }

  // Small unscripted beats while the visitor waits in decontamination: a growling stomach, a
  // sneeze from the chemicals, asking after someone they lost on the road. Rare, and only in a lull.
  ambientMoments(run, dt) {
    const ch = run.ch, M = this.moments;
    if (!ch || M.busy(ch) || M.any || this.ui.modalOpen || this.player.carrying || ch.face.time < ch.face.talkUntil) return;
    if (this.player.pos.distanceTo(ch.root.position) > 4.5) return;
    run.ambT = (run.ambT ?? 14 + Math.random() * 10) - dt;
    if (run.ambT > 0) return;
    run.ambT = 22 + Math.random() * 20;
    const r = Math.random();
    if (r < 0.14 && M.hungerCheck(run)) M.hunger(run);
    else if (r < 0.26 && (run.hosed || (run.spec.body?.dirt || 0) > 0.3)) M.sneeze(ch);
    else if (r < 0.36 && run.phase === 'inspect' && M.kinCheck(run)) M.askKin(run);
    // something only their sort of person would do
    else if (r < 0.72 && M.quirkCheck(ch, 'gate')) M.quirk(ch, 'gate');
  }

  // underwear just came into view: their reaction depends on how it makes them feel and who they are
  underwearSeen(run, part) {
    const ch = run.ch, tone = this.toneOf(run), P = personalityOf(run.spec);
    const pick = fresh;
    if (part === 'bottom' && run.soilSkin > 0.2) {
      // nothing is worse than this
      this.blush(run, 1, 0.6);
      ch.face.flash('sad', 1, 5); ch.animator.play('lookDown');
      if (!run.armsUp) ch.animator.armStyle = 'modest';
      this.favor(run, -4);
      return this.gate('soilExposed', run) || pick(SOIL_EXPOSED);
    }
    const f = run.spec.uwFeel?.[part];
    if (!f) return null;
    const imp = f.own, lines = UW_FEEL[imp]?.[tone];
    if (!lines) return null;
    const rank = { embarrassing: 0, silly: 1, plain: 2, sporty: 2, cute: 3, elegant: 3, sexy: 3 };
    const own = f.own !== f.typical ? ((rank[f.own] ?? 2) > (rank[f.typical] ?? 2) ? 'better' : 'worse') : null;
    let line = this.gate('uw', run, 1, { feel: imp, own });
    if (!line) { line = pick(lines); if (own && Math.random() < 0.6) line = pick(UW_OWN[own]) + ' ' + line; }
    // feelings: how embarrassing it is for this person, and what it shows on their face
    const shame = { plain: 0.15, sporty: 0.15, elegant: 0.3, cute: 0.5, silly: 0.6, sexy: 0.7, embarrassing: 0.95 }[imp] ?? 0.3;
    const k = tone === 'shy' ? 1.25 : tone === 'bold' ? 0.45 : 0.7;
    const sh = clamp(shame * k * (P.shy || 1), 0, 1);
    this.blush(run, sh, sh * 0.25);
    if (tone === 'bold' && ['sexy', 'cute', 'elegant', 'sporty', 'silly'].includes(imp)) { ch.face.flash('happy', 0.6, 2.2); this.favor(run, 1); }
    else if (tone === 'gruff') { ch.face.flash(sh > 0.5 ? 'angry' : 'relaxed', 0.5, 2); this.favor(run, -Math.round(sh * 3)); }
    else { ch.face.flash(sh > 0.5 ? 'sad' : 'surprised', 0.4 + sh * 0.5, 2.5); this.favor(run, -Math.round(sh * 5)); }
    if (sh > 0.55) { ch.animator.play('lookDown'); this.scare(run, 0.05); }
    // plain underwear rarely gets a word
    if (imp === 'plain' && Math.random() < 0.5) return null;
    return line;
  }

  attitudeLabel(f, admire = false) {
    if (admire || f >= 70) return 'Admires you';
    if (f >= 35) return 'Friendly';
    if (f >= 10) return 'Cooperative';
    if (f > -10) return 'Neutral';
    if (f > -35) return 'Annoyed';
    if (f > -70) return 'Frustrated';
    return 'Furious';
  }
  noteAttitude(run) {
    const e = this.dayLog.find((x) => x.spec.id === run.spec.id);
    if (e) { e.favor = run.favor ?? 0; e.admire = !!run.admire; }
  }

  // ------------------------------------------------------------ visitors flow
  async callNext() {
    if (this.run || this.busy) return;
    if (this.interro) { this.ui.toast('Resolve the pending interrogation first (Interrogation room console).', 'warn'); return; }
    if (!this.queue.length) { this.endDay(); return; }
    this.busy = true;
    audio.button();
    const spec = this.queue.shift();
    this.ui.toast('Calling next visitor…');
    const run = this.run = {
      spec, phase: 'arriving', idStamp: null, cardViewed: false, asked: new Set(), searched: new Set(), found: [],
      fate: {}, washer: [], clothesReturned: false, dispo: null, events: [], hosed: false, hoseTime: 0, faceHits: 0,
      armsUp: false, turned: false, uvUsedOnCard: false,
      favor: Math.round(new RNG((spec.seed ^ 0xfa) >>> 0).float(-12, 15) + personalityOf(spec).favor), questions: 0,
      // some visitors know they'll be stripped and washed; the rest find out here
      expects: new RNG((spec.seed ^ 0xe8) >>> 0).chance(personalityOf(spec).expects ?? 0.35),
    };
    try {
      const ready = await this.takePrepared(spec);
      const ch = ready.ch;
      run.ch = ch;
      run.portrait = ready.portrait;
      ch.setRadiation(spec.body.rad > 0 && !spec.cured, Object.entries(spec.clothing).filter(([, k]) => k === 'rad').map(([id]) => id));
      this.applyArrival(run);
      ch.face.attitude = run.favor / 100;
      ch.root.position.copy(SPOTS.visitorSpawn);
      ch.root.rotation.y = 0;
      ch.animator.lookTarget = this.engine.camera;
      ch.animator.lookWeight = 0.15;
      ch.lookAt(this.engine.camera);
      this.scene.add(ch.root);
      this.updateHUD();
      this.world.doors.outer.set(1);
      audio.bigDoor();
      this.setObjective('A visitor is approaching the window.');
      await this.walkTo(ch, SPOTS.visitorWindow, WALK);
      this.world.doors.outer.set(0);
      ch.root.rotation.y = 0;
      ch.animator.lookWeight = 0.7;
      this.say(ch, this.gate('greet', run) || this.pickLine(GREETINGS, run, 'greet'));
      await sleep(1400);
      ch.animator.setPose('handOver');
      ch.animator.reach = { right: new THREE.Vector3(0.04, 1.06, -0.18) };
      await sleep(900);
      this.say(ch, this.gate('handover', run) || fresh(HANDOVER));
      this.placeCard(run);
      if (run.soiled === 'arrived' && Math.random() < 0.5) setTimeout(() => { if (this.run === run) { this.say(ch, this.gate('soilArrived', run) || fresh(SOIL_ARRIVED)); ch.face.flash('sad', 0.9, 3); this.blush(run, 0.9); } }, 2600);
      await sleep(600);
      ch.animator.setPose('idle');
      ch.animator.reach = null;
      ch.animator.mood = 'waiting';
      run.phase = 'booth';
      this.setObjective('Examine the <b>ID card</b> on the tray, question the visitor on the <b>intercom</b>, then <b>stamp</b> the card and press the desk button again (<b>DECON</b>).');
      this.emit('cardOnDesk');
    } catch (e) {
      console.error(e);
      this.ui.toast('Failed to load visitor: ' + e.message, 'bad', 8);
      run.ch?.dispose();
      this.run = null;
    }
    this.busy = false;
  }

  // ---------------------------------------------------------- preparation
  // Visitors are built ahead of time, a little at a time, so calling one is instant.
  prepare(spec) {
    if (!spec) return null;
    if (this.prepared?.spec === spec) return this.prepared;
    const job = { spec, ch: null, portrait: null };
    job.done = (async () => {
      const ch = await buildVisitorCharacter(spec, this.modelsById);
      job.ch = ch;
      if (this.rainy) { ch.setWetAll(0.9); ch.setHairWet(0.85); ch.setClothWet(1); }
      // the portrait normally shows the same model; only a false identity needs another one
      job.portrait = spec.card.portrait.modelId === spec.modelId
        ? await renderPortraitFrom(this.engine, ch, spec.card.portrait.look)
        : await renderPortrait(this.engine, this.modelsById, spec.card.portrait);
      await this.warm(ch);
      return job;
    })();
    job.done.catch((e) => console.error('prepare failed', e));
    this.prepared = job;
    return job;
  }

  async takePrepared(spec) {
    const job = this.prepared?.spec === spec ? this.prepared : this.prepare(spec);
    this.prepared = null;
    await job.done;
    return job;
  }

  prepareNext() {
    if (!this.prepared && this.queue.length) this.prepare(this.queue[0]);
  }

  // Compile every shader variant (skinned + static carried-item twins) without
  // blocking, then upload textures one per frame.
  async warm(ch) {
    const r = this.engine.renderer;
    const twins = new THREE.Group();
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    tg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    tg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
    for (const it of ch.items.values()) for (const m of it.meshes) { const tw = new THREE.Mesh(tg, m.material); tw.frustumCulled = false; twins.add(tw); }
    ch.root.add(twins);
    const prevVis = ch.root.visible;
    await compileGradually(r, ch.root, this.engine.camera, this.scene, this.engine.composer.renderTarget1);
    // one tiny off-screen draw finishes linking every program and uploads buffers
    const rt = this.warmTarget || (this.warmTarget = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType }));
    // hide room geometry but keep every light, so the warmed variants are the real ones
    const hidden = [];
    this.scene.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o.visible && !ch.root.getObjectById(o.id) && o.parent !== this.engine.camera) { hidden.push(o); o.visible = false; } });
    const oldParent = ch.root.parent;
    this.scene.add(ch.root);
    const prev = r.getRenderTarget();
    r.setRenderTarget(rt);
    r.render(this.scene, this.engine.camera);
    r.setRenderTarget(prev);
    if (oldParent && oldParent !== this.scene) oldParent.add(ch.root); else if (!oldParent) this.scene.remove(ch.root);
    for (const o of hidden) o.visible = true;
    ch.root.remove(twins);
    tg.dispose();
    ch.root.visible = prevVis;
    const texs = new Set();
    ch.root.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) texs.add(m[k]);
      for (const u of Object.values(m.userData.hv || {})) if (u?.value?.isTexture) texs.add(u.value);
    });
    for (const t of texs) { r.initTexture(t); await new Promise((res) => requestAnimationFrame(() => res())); }
  }

  placeCard(run) {
    run.cardFront = drawCardFront(run.spec, run.portrait, run.idStamp);
    run.cardBack = drawCardBack(run.spec);
    run.cardUV = drawCardUV(run.spec);
    const mesh = makeCardMesh(run.cardFront, run.cardBack, run.cardUV, patchMaterial);
    mesh.position.set(0.0, 0.993, 0.3);
    mesh.rotation.y = 0;
    this.scene.add(mesh);
    run.cardMesh = mesh;
    audio.drop();
  }
  redrawCard(run) {
    run.cardFront = drawCardFront(run.spec, run.portrait, run.idStamp);
    if (run.cardMesh) { const t = run.cardMesh.userData.front; t.image = run.cardFront; t.needsUpdate = true; }
  }

  async walkPath(ch, points, speed = 1.15) {
    this.walkers.add(ch);
    for (const p of points) await this.walkTo(ch, p, speed);
    this.walkers.delete(ch);
  }

  walkTo(ch, target, speed = WALK) {
    if (ch.spec) { ch.animator.clipName = ch.spec.sex === 'male' ? 'male' : 'female'; speed *= ch.animator.personality.pace || 1; }
    if (!ch.animator.onStep) ch.animator.onStep = () => audio.step();
    return new Promise((resolve) => { ch.walk = { target: target.clone(), speed, resolve }; ch.animator.walking = true; ch.animator.walkSpeed = speed; });
  }
  updateWalk(ch, dt) {
    const w = ch.walk;
    if (!w) return;
    const p = ch.root.position;
    const dx = w.target.x - p.x, dz = w.target.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.04) { p.y = this.world.floorAt(p.x, p.z); ch.walk = null; ch.animator.walking = false; w.resolve(); return; }
    const want = Math.atan2(dx, dz);
    let diff = want - ch.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ch.root.rotation.y += diff * Math.min(1, dt * 6);
    const step = Math.min(dist, w.speed * dt * (Math.abs(diff) > 1.2 ? 0.3 : 1));
    p.x += (dx / dist) * step; p.z += (dz / dist) * step;
    p.y += (this.world.floorAt(p.x, p.z) - p.y) * Math.min(1, dt * 14); // step up onto the grate
  }

  async fade(fn) {
    this.busy = true;
    await this.engine.fadeTo(1, 0.2);
    this.engine.fade = 1;
    try { await fn(); } catch (e) { console.error(e); }
    await sleep(150);
    await this.engine.fadeTo(0, 0.27);
    this.engine.fade = 0;
    this.busy = false;
  }

  // ----------------------------------------------------------------- booth
  openCard() {
    const run = this.run;
    if (!run?.cardFront) return;
    run.cardViewed = true;
    this.emit('cardViewed');
    let side = 'front', uv = false;
    const cv = el('canvas', { width: 1024, height: 640 });
    const g = cv.getContext('2d');
    const draw = () => {
      g.clearRect(0, 0, 1024, 640);
      const src = side === 'front' ? run.cardFront : run.cardBack;
      if (!uv) { g.drawImage(src, 0, 0); return; }
      g.fillStyle = '#05010c'; g.fillRect(0, 0, 1024, 640);
      g.globalAlpha = 0.28; g.drawImage(src, 0, 0); g.globalAlpha = 1;
      g.fillStyle = 'rgba(70,20,160,0.25)'; g.fillRect(0, 0, 1024, 640);
      if (side === 'front') {
        g.save(); g.globalCompositeOperation = 'lighter'; g.filter = 'drop-shadow(0 0 6px #6effa0)';
        const tint = document.createElement('canvas'); tint.width = 1024; tint.height = 640;
        const tg = tint.getContext('2d'); tg.drawImage(run.cardUV, 0, 0); tg.globalCompositeOperation = 'multiply'; tg.fillStyle = '#7dffb0'; tg.fillRect(0, 0, 1024, 640);
        g.drawImage(tint, 0, 0); g.restore();
      }
    };
    draw();
    const status = el('div', { class: 'muted' });
    const setStatus = () => { status.textContent = `Viewing ${side}${uv ? ' under UV light' : ''}. Stamp: ${run.idStamp || 'none'}`; };
    setStatus();
    const flip = () => { side = side === 'front' ? 'back' : 'front'; draw(); setStatus(); audio.click(); };
    const hasUV = this.lv.id >= 1, hasScan = this.lv.id >= 2;
    const toggleUV = () => { if (!hasUV) { this.ui.toast('You have no UV seal checker. Buy one at the supply terminal.', 'warn'); return; } uv = !uv; if (uv) { run.uvUsedOnCard = true; this.emit('cardUV'); } draw(); setStatus(); audio.click(); };
    const scanOut = el('div', { class: 'scan-out' });
    // the scanner tells a real card from a counterfeit, not whose card it is
    const scan = () => {
      audio.tone({ freq: 880, dur: 0.12, type: 'square', gain: 0.05 });
      scanOut.textContent = 'Scanning…'; scanOut.className = 'scan-out';
      setTimeout(() => {
        const fake = run.spec.problems.includes('forgedSeal');
        run.idScanned = true;
        scanOut.textContent = fake ? 'COUNTERFEIT CARD — security features do not verify.' : 'GENUINE CARD — security features verified. (Does not confirm the holder.)';
        scanOut.className = 'scan-out ' + (fake ? 'bad' : 'ok');
        if (fake) audio.error(); else audio.good();
      }, 700);
    };
    const content = el('div', { class: 'card-view' }, cv, status, scanOut,
      el('div', { class: 'row' },
        el('button', { onclick: flip }, 'Flip card (F)'),
        hasUV ? el('button', { onclick: toggleUV, style: { borderColor: '#9b6bff' } }, 'UV seal checker (U)') : null,
        hasScan ? el('button', { onclick: scan, style: { borderColor: '#44ccff' } }, 'Scan card (S)') : null,
        el('button', { onclick: () => m.close() }, `Close (${keyName(KB.idcard)} / Esc)`)),
      el('p', { class: 'muted' }, 'Compare the portrait, name and details with the visitor. Use the height chart beside them and look at their eyes (hold right mouse to zoom).'));
    const m = this.ui.modal(content, { side: true, title: 'Identity Card' });
    m.keys = (e) => { if (e.code === 'KeyF') flip(); if (e.code === 'KeyU') toggleUV(); if (e.code === 'KeyS' && hasScan) scan(); if (e.code === KB.idcard) m.close(); };
  }

  openIntercom() {
    const run = this.run;
    if (!run || !['booth'].includes(run.phase)) { this.ui.toast('No one at the window.'); return; }
    const s = run.spec;
    const log = el('div', { class: 'dialog-log' });
    const add = (who, text, cls = '') => { log.append(el('div', { class: cls }, el('b', {}, who + ': '), stripActions(text))); log.scrollTop = 1e6; };
    const liarWeapon = s.problems.includes('weapon') || s.problems.includes('substance');
    const infected = ['discoloredSclera', 'discoloredSkin', 'biteMarks', 'radiation', 'fixedPupils'].some((p) => s.problems.includes(p));
    const pick = fresh;
    const nervousTell = () => {
      if (Math.random() < s.nervous) {
        run.ch.face.flash(Math.random() < 0.5 ? 'sad' : 'surprised', 0.35, 1.2);
        run.ch.animator.lookWeight = 0.05;
        setTimeout(() => { if (run.ch) run.ch.animator.lookWeight = 0.7; }, 1300);
      }
    };
    // every answer is built for this visitor (speech/gate.js): the facts stay, the words change;
    // the template marks the name, date and place so the voice says them as set in the pronunciation editor
    const [first, ...rest] = s.answers.name.split(' '), last = rest.join(' ');
    const date = spokenDate(s.answers.dob), origin = s.answers.origin;
    const facts = { first, last, date, origin };
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const templ = (line) => line && Object.entries(facts).reduce((t, [k, v]) => (v ? t.replace(new RegExp(`(^|[^A-Za-z])${esc(v)}(?![A-Za-z])`, 'g'), `$1{${k}}`) : t), line);
    const built = (kind, fallback) => this.gate(kind, run, 1, facts) || fallback();
    const Q = [
      ['name', 'State your full name.', () => built('askName', () => (s.problems.includes('invalidName') ? pick(NAME_HESITATE) : '') + s.answers.name + '.'), templ],
      ['dob', 'What is your date of birth?', () => built('askDob', () => date + '.'), templ],
      ['origin', 'Where are you travelling from?', () => built('askOrigin', () => `${origin}.`), templ],
      ['purpose', 'Why do you want to enter the Haven?', () => built('askWhy', () => s.answers.purpose)],
      ['contraband', 'Are you carrying any weapons or contraband?', () => (liarWeapon ? built('cleanLie', () => pick(NO_CONTRABAND_LIE)) : built('clean', () => pick(NO_CONTRABAND)))],
      ['bitten', 'Have you been bitten, or exposed to radiation?', () => (infected && Math.random() < 0.7 ? built('healthyLie', () => pick(NO_BITE_LIE)) : built('healthy', () => pick(NO_BITE)))],
    ];
    const list = el('div', { class: 'col qlist' });
    for (const [id, q, a, tpl] of Q) {
      list.append(dkb('intercom', id, el('button', {
        onclick: async () => {
          audio.click();
          add('You', q, 'you');
          this.ui.subtitle('You', q, 2);
          run.asked.add(id);
          run.questions++;
          if (run.questions > 5) this.favor(run, -2);
          this.emit('asked', id);
          await sleep(900);
          const ans = a();
          if (id === 'contraband' && liarWeapon) nervousTell();
          if (id === 'bitten' && infected) nervousTell();
          if (id === 'name' && s.problems.includes('invalidName')) nervousTell();
          add('Visitor', ans);
          this.say(run.ch, ans, null, tpl ? tpl(ans) : null);
          if (id === 'contraband' || id === 'bitten') run.ch.animator.play('shake');
          else if (id === 'purpose') run.ch.animator.play(Math.random() < 0.5 ? 'shrug' : 'explain');
          else if (Math.random() < 0.5) run.ch.animator.play('nod');
        },
      }, q)));
    }
    const m = this.ui.modal(el('div', {}, el('p', { class: 'muted' }, 'Ask the visitor questions. Watch how they answer.'), list, log,
      el('div', { class: 'row' }, dkb('intercom', 'hangup', el('button', { class: 'primary', onclick: () => m.close() }, 'Hang up (Esc)')))), { side: true, title: 'Intercom', onClose: () => this.ui.heldCard(null) });
    // hold the ID card up beside the window for comparison
    if (run.cardFront) this.ui.heldCard(run.cardFront);
    m.keys = (e) => { if (e.code === 'KeyE' || e.code === 'KeyQ') m.close(); };
    bindDialog(m);
  }

  stamp(kind) {
    const run = this.run;
    if (!run || run.phase !== 'booth') return;
    if (!run.cardViewed) { this.ui.toast('Look at the ID card first.', 'warn'); return; }
    if (run.idStamp) { this.ui.toast('The card is already stamped ' + run.idStamp + '.', 'warn'); return; }
    run.idStamp = kind;
    audio.stamp();
    this.redrawCard(run);
    this.ui.toast(kind === 'APPROVED' ? 'ID stamped APPROVED.' : 'ID stamped FLAGGED for questioning.', kind === 'APPROVED' ? 'good' : 'bad');
    this.emit('stamped', kind);
    if (kind === 'FLAGGED') { run.ch.face.flash('surprised', 0.6, 1.5); this.favor(run, -10); this.scare(run, 0.12); } else { this.favor(run, 4); this.scare(run, -0.05); }
  }

  async sendToDecon() {
    const run = this.run;
    if (!run || run.phase !== 'booth') return;
    if (!run.idStamp) { this.ui.toast('Stamp the ID card first (APPROVED or FLAG).', 'warn'); audio.error(); return; }
    audio.button();
    this.say(run.ch, this.gate(run.expects ? 'whereGoExpect' : 'whereGo', run) || this.pickLine(run.expects ? REACT.whereGoExpect : REACT.whereGo, run, 'whereGo'));
    run.cardMesh.removeFromParent();
    run.phase = 'toDecon';
    run.ch.knownName = `${run.spec.card.first} ${run.spec.card.last}`;
    run.proxies = null;
    this.world.puddle.material.opacity = 0;
    this.prepareNext();
    this.emit('sentToDecon');
    this.setObjective(`Go to <b>Decontamination</b>. ${run.ch.knownName} is walking there through the visitor corridor. Inspect each clothing item where it is worn, search it, remove it, and sort it into the <b>washer</b> or the <b>incinerator</b>. Press ${K('idcard')} to view the ID card.`);
    await sleep(700);
    await this.walkPath(run.ch, PATHS.windowToDecon, WALK * 1.05);
    if (this.run !== run) return;
    run.ch.turnTarget = Math.PI;
    run.proxies = new Proxies(run.ch);
    await run.proxies.bakeAsync();
    run.phase = 'decon';
    this.emit('arrivedDecon');
  }

  // ------------------------------------------------------------- washroom
  ensureProxies() {
    const run = this.run;
    if (!run?.ch) return null;
    if (!run.proxies) { run.proxies = new Proxies(run.ch); run.proxies.bake(); run.bakeAt = performance.now(); }
    return run.proxies;
  }
  rebake(delay = 1300) {
    const run = this.run;
    if (!run) return;
    clearTimeout(run.rebakeTimer);
    run.rebakeTimer = setTimeout(() => { if (run.proxies) run.proxies.bakeAsync(); }, delay);
  }

  removableItems() {
    const run = this.run;
    if (!run?.ch) return [];
    return [...run.ch.items.values()].filter((it) => !['underwear', 'fixed'].includes(it.category));
  }

  itemMenu(itemId) {
    const run = this.run;
    const it = run.ch.items.get(itemId);
    if (!it || it.removed) return;
    const searched = run.searched.has(itemId);
    const blockedBy = it.category === 'socks' ? this.removableItems().find((o) => o.category === 'shoes' && !o.removed) : null;
    const content = el('div', {},
      el('p', {}, el('b', {}, it.name), ' — ', CATEGORY_LABEL[it.category] || it.category),
      el('p', { class: 'muted' }, 'Inspect the item while it is worn: look for stains or residue, sweep it with the UV lamp (3) and the Geiger counter (4).'),
      el('div', { class: 'row' },
        dkb('inspect', 'search', el('button', { onclick: () => { m.close(); this.searchItem(itemId); } }, searched ? 'Search again' : 'Search pockets / inside')),
        dkb('inspect', 'remove', el('button', { class: 'primary', disabled: !!blockedBy || !!this.player.carrying, onclick: () => { m.close(); this.removeItem(itemId); } }, 'Remove and carry')),
        dkb('inspect', 'back', el('button', { onclick: () => m.close() }, 'Back'))),
      blockedBy ? el('p', { class: 'warn' }, `Remove the ${blockedBy.name.toLowerCase()} first.`) : null,
      this.player.carrying ? el('p', { class: 'warn' }, 'Your hands are full.') : null);
    const m = bindDialog(this.ui.modal(content, { title: 'Clothing' }));
  }

  async searchItem(itemId) {
    const run = this.run;
    if (run.searching) return;
    run.searched.add(itemId);
    const name = run.ch.items.get(itemId).name.toLowerCase();
    let objs = (run.spec.pockets[itemId] || []).filter((o) => !o.handled);
    if (this.lv.search < 1) {
      // by hand: slow, and easy to miss something (at most twice per hidden object)
      run.searching = true;
      const bar = el('div', { class: 'search-bar' }, el('div'));
      const m = this.ui.modal(el('div', {}, el('p', {}, `Searching the ${name}…`), bar), { title: 'Searching', closable: false });
      for (let k = 1; k <= 20; k++) { await sleep(125); bar.firstChild.style.width = k * 5 + '%'; if (k % 5 === 0) audio.burst({ dur: 0.15, freq: 700 + Math.random() * 400, gain: 0.08 }); }
      m.close();
      run.searching = false;
      objs = objs.filter((o) => { o.misses = o.misses || 0; if (o.misses < 2 && Math.random() < 0.4) { o.misses++; return false; } return true; });
    }
    this.emit('searched', itemId);
    audio.burst({ dur: 0.4, freq: 900, gain: 0.15 });
    if (!objs.length) { this.ui.toast(`You search the ${name}: ${this.lv.search < 1 ? 'you don\'t find anything.' : 'nothing inside.'}`); return; }
    for (const o of objs) {
      await this.objectDecision(o, itemId);
    }
  }

  objectDecision(o, itemId) {
    const run = this.run;
    return new Promise((resolve) => {
      if (!this.objectViewer) this.objectViewer = new ObjectViewer();
      const def = OBJECTS[o.type];
      const view = this.objectViewer.show(o.type);
      let decided = false;
      const decide = (choice) => {
        decided = true;
        o.handled = true;
        o.decision = choice;
        run.found.push({ ...o, itemId });
        if (choice === 'confiscate') { audio.metalDrop(); this.react('confiscate', 'angry', 0.5); run.ch.animator.play('reachOut'); this.favor(run, o.bad ? -4 : -15); this.scare(run, o.bad ? 0.3 : 0.05); this.ui.toast('Item placed in the contraband bin.'); }
        else {
          this.favor(run, 6); this.ui.toast('Item kept with the visitor\'s belongings.');
          // a keepsake handed back can mean more than the officer knows
          if (Math.random() < 0.55) setTimeout(() => { if (this.run === run && !this.moments.keepsake(run.ch, o.type)) this.react('returnItem', 'happy', 0.4); }, 500);
          else this.react('returnItem', 'happy', 0.4);
        }
        this.emit('objectDecided', { type: o.type, choice });
        m.close();
        if (choice === 'confiscate') setTimeout(() => this.moments.rushCheck(run, 'bin', { bad: o.bad, name: def.label || 'things' }), 400);
      };
      const content = el('div', {},
        itemId === 'body' ? el('p', {}, 'Taped to the visitor\'s ', el('b', {}, BODY_SPOTS[o.spot]?.label || 'body'), ':') : el('p', {}, 'You found something in the ', el('b', {}, run.ch.items.get(itemId).name.toLowerCase()), '.'),
        view,
        el('p', { class: 'muted' }, 'Drag to rotate. Decide whether it is allowed inside the Haven.'),
        el('div', { class: 'row' },
          dkb('found', 'ask', el('button', { onclick: () => { const c = claimLine(o.type, def, run); this.say(run.ch, c, 'Visitor'); } }, '"What is this?"')),
          dkb('found', 'confiscate', el('button', { class: 'danger', onclick: () => { if (!decided) decide('confiscate'); } }, 'Confiscate')),
          dkb('found', 'allow', el('button', { class: 'good', onclick: () => { if (!decided) decide('return'); } }, 'Allow / return to owner'))));
      const m = bindDialog(this.ui.modal(content, { title: 'Pocket Search', closable: false, onClose: () => { this.objectViewer.hide(); resolve(); } }));
    });
  }

  removeItem(itemId) {
    const run = this.run;
    const it = run.ch.items.get(itemId);
    if (!it || it.removed || this.player.carrying) return;
    const first = !this.removableItems().some((o) => o.removed);
    run.ch.setItemVisible(itemId, false);
    const slot = it.meshes[0]?.userData.slot;
    const color = run.ch.slotColor(slot, it.meshes[0]?.material);
    // shoes, socks, gloves, hats and accessories keep their real shape in your hands
    const real = ['shoes', 'socks', 'gloves', 'hat', 'accessory'].includes(it.category);
    run.ch.setItemVisible(itemId, true);
    const model = real ? run.ch.snapshotItem(itemId) : null;
    run.ch.setItemVisible(itemId, false);
    this.player.carry({ itemId, name: it.name, color, model });
    audio.burst({ dur: 0.5, freq: 700, gain: 0.2, attack: 0.05 });
    this.removalReaction(run, it);
    this.emit('itemRemoved', itemId);
    const left = this.removableItems().filter((o) => !o.removed);
    if (!left.length) {
      if (run.armsUp) this.lowerArms(run);
      run.ch.animator.setPose('shy');
      // heaters keep a stripped visitor comfortable; an unheated room leaves them shivering
      if (this.lv.room >= 2) { run.ch.animator.mood = 'calm'; run.ch.face.setBase({ relaxed: 0.15 }); this.favor(run, 3); }
      else { run.ch.animator.mood = 'cold'; run.ch.face.setBase({ sad: 0.25 }); if (this.lv.room === 0) { run.ch.animator.shiver = 0.6; this.favor(run, -2); if (Math.random() < 0.45) setTimeout(() => { if (this.run === run && !run.clothesReturned && !run.inBath) this.moments.frustrated(run.ch, 'cold'); }, 5000 + Math.random() * 4000); } }
      this.setObjective(`All clothing removed. Finish sorting, then ${this.washHint()} ${K('arms')} raise arms, ${K('turn')} turn around.`);
    }
  }

  washHint() {
    return this.lv.wash === 0 ? 'use the <b>bathtub</b>: the visitor lies down and the tub fills, washing them.'
      : this.lv.wash >= 2 ? 'run the <b>overhead shower</b> (valve on the wall) or take the <b>hose</b> from the reel.'
        : 'take the <b>hose</b> from the wall reel and wash the visitor thoroughly.';
  }
  // all clothing off and sorted, not dressed again: ready to be washed
  readyToWash(run = this.run) {
    return run && ['decon', 'inspect'].includes(run.phase) && !run.clothesReturned && !run.washing && this.removableItems().every((o) => run.fate[o.id]);
  }

  // ---- starting kit: the bathtub (lie down, the tub fills, the dirt soaks away)
  async runBath() {
    const run = this.run;
    if (!this.readyToWash(run)) { this.ui.toast('Remove and sort all clothing first.', 'warn'); audio.error(); return; }
    const ch = run.ch, W = this.world;
    this.beforeWash(run);
    run.washing = true; run.phase = 'hose'; run.hosed = true;
    this.setObjective('The tub is filling. Wait for the bath to finish.');
    this.react(run.expects ? 'bathExpect' : 'bathStart', run.expects ? 'relaxed' : 'surprised', 0.6);
    if (run.armsUp) this.lowerArms(run);
    // flat on their back in the tub, feet toward the tap
    const tub = { kind: 'bath', x: 3.3, z: 12.4, aisle: new THREE.Vector3(3.3, 0, 13.5), ry: Math.PI / 2 };
    ch.turnTarget = null;
    this.walkers.add(ch);
    await this.walkPath(ch, [new THREE.Vector3(1.6, 0, 13.7), tub.aisle], WALK * 0.8);
    await enterBed(ch, tub);
    run.inBath = true;
    ch.face.eyesClosed = 0.6;
    W.tubWater.visible = true;
    audio.loop('bath', true, { freq: 500, q: 0.4, gain: 0.05, bus: 'water' });
    // fill almost to the brim
    const floor = 0.1, full = 0.62, FILL = 18, DRAIN = 8;
    for (let t = 0; t <= FILL; t += 0.1) {
      if (this.run !== run) break;
      const lvl = floor + (t / FILL) * (full - floor);
      W.tubWater.position.y = lvl; ch.setBathLevel(lvl);
      ch.setHairWet(Math.min(0.9, Math.max(ch.hairWet, (t / FILL) * 1.3 - 0.4)));
      // the water reaches them: now they can tell how warm it is
      if (!run.bathFelt && t >= 3) { run.bathFelt = true; this.react('bathWater', 'relaxed', 0.6); }
      await sleep(100);
    }
    audio.loop('bath', false);
    this.finishWash(run);
    // soak a moment, then pull the plug and wait for it to drain
    await sleep(1500);
    audio.loop('drain', true, { freq: 320, q: 0.6, gain: 0.05, bus: 'water' });
    for (let t = 0; t <= DRAIN; t += 0.1) {
      if (this.run !== run) break;
      const lvl = full - (t / DRAIN) * (full - floor + 0.02);
      W.tubWater.position.y = lvl; ch.setBathLevel(Math.max(lvl, floor));
      await sleep(100);
    }
    audio.loop('drain', false);
    ch.face.eyesClosed = 0;
    W.tubWater.visible = false; ch.setBathLevel(-100);
    await sleep(400);
    run.inBath = false; ch._rest = null; ch.animator.still = false;
    await exitBed(ch, tub);
    ch.animator.setPose('shy');
    await this.walkPath(ch, [new THREE.Vector3(1.6, 0, 13.7), new THREE.Vector3(0, 0, 15)], WALK * 0.8);
    this.walkers.delete(ch);
    ch.turnTarget = Math.PI;
    run.proxies?.bakeAsync();
    run.washing = false;
  }
  // ---- top upgrade: the overhead shower soaks the visitor head to toe in ten seconds
  async runShower() {
    const run = this.run;
    if (!this.readyToWash(run)) { this.ui.toast('Remove and sort all clothing first (and have the visitor on the drain).', 'warn'); audio.error(); return; }
    const ch = run.ch, W = this.world;
    this.beforeWash(run);
    run.washing = true; run.phase = 'hose'; run.hosed = true;
    this.setObjective('Showering…');
    this.react(run.expects ? 'hoseExpect' : 'showerStart', run.expects ? 'relaxed' : 'surprised', 0.8);
    audio.loop('shower', true, { freq: 1100, q: 0.3, gain: 0.06, bus: 'water' });
    W.setShowerRain(true);
    const top = ch.root.position.y + ch.heightM + 0.15, bottom = ch.root.position.y - 0.05;
    for (let t = 0; t <= 10; t += 0.05) {
      if (this.run !== run) break;
      const y = top + (bottom - top) * (t / 10);
      ch.setWashLine(y);
      if (y < ch.root.position.y + ch.heightM * 0.85) ch.setHairWet(Math.min(1, ch.hairWet + 0.02));
      this.world.puddle.material.opacity = Math.min(0.7, t * 0.07);
      await sleep(50);
    }
    W.setShowerRain(false);
    audio.loop('shower', false);
    this.finishWash(run);
    ch.setWashLine(100);
    run.washing = false;
  }
  // after the bath / shower: everything rinsed off, soaked, ready for inspection
  finishWash(run) {
    const ch = run.ch;
    for (const S of [ch.surfBody, ch.surfFace]) { const d = S?.layers.fx?.data; if (!d) continue; for (let k = 0; k < d.length; k += 4) { d[k] = d[k + 1] = d[k + 2] = 0; } S.layers.fx.dirty = true; S.flush(); }
    ch.setWetAll(0.95); ch.setHairWet(1);
    // sweat and soiling wash off the skin (the clothes wait for the washer)
    run.sweat = 0; run.soilSkin = 0; ch.soilFlow = 0;
    run.hoseTime = 20;
    ch.animator.mood = 'wet';
    run.phase = 'inspect';
    this.setObjective('Inspect the visitor\'s body closely (eyes, skin, marks). Then <b>return their clothes</b> at the washer and make a decision at the <b>disposition terminal</b>.');
    this.emit('hoseReturned');
  }
  toggleUvRoom() {
    const on = !this.world.uvMode;
    this.world.setDeconLighting(on);
    GLOBAL_UNIFORMS.hvUvFlood.value = on ? 1 : 0;
    audio.click();
    this.ui.toast(on ? 'UV lighting on: anything that fluoresces is glowing.' : 'Room lights back on.');
  }

  // How the visitor reacts depends on what came off (and on who they are).
  // ---- things on the skin: a taped package, parasite ticks
  // shows what has just been uncovered, and the visitor's reaction to it
  updateExtras(run) {
    const ch = run.ch;
    if (!ch?.bodyExtras?.length) return;
    updateExtrasVisibility(ch);
    // the visitor never points these out: spotting them is the officer's job
    for (const e of ch.bodyExtras) if (e.obj.visible) e.seen = true;
  }

  extraHover(run, origin, dir) {
    const list = run.ch?.bodyExtras?.filter((e) => e.obj.visible && !e.data.gone);
    if (!list?.length || !['decon', 'hose'].includes(run.phase) || run.washing || run.washedOver) return null;
    this.raycaster.set(origin, dir);
    this.raycaster.far = 2.6;
    const hits = this.raycaster.intersectObjects(list.map((e) => e.obj.userData.hit), false);
    if (!hits.length) return null;
    const e = list.find((x) => x.obj.userData.hit === hits[0].object);
    if (e.kind === 'package') return { distance: hits[0].distance - 0.05, label: `Something taped to the ${BODY_SPOTS[e.spot].label} — peel it off`, action: () => this.peelPackage(run, e), id: 'extra' };
    return { distance: hits[0].distance - 0.05, label: `A ${e.data.fed ? 'swollen ' : ''}tick on the ${BODY_SPOTS[e.spot].label} — pull it off`, action: () => this.pullTick(run, e), id: 'extra' };
  }

  async peelPackage(run, e) {
    const ch = run.ch;
    detachExtra(e);
    audio.burst({ dur: 0.35, freq: 2600, gain: 0.12, attack: 0.01 });
    ch.face.flash('angry', 0.6, 1.2);
    ch.animator.play('flinch');
    this.favor(run, -4);
    const o = { type: e.data.type, bad: OBJECTS[e.data.type].bad, body: true, spot: e.spot };
    await this.objectDecision(o, 'body');
    if (o.decision === 'confiscate' && Math.random() < 0.6) this.say(ch, this.gate('packageFound', run) || fresh(PACKAGE_FOUND));
  }

  pullTick(run, e) {
    const ch = run.ch;
    detachExtra(e);
    audio.burst({ dur: 0.12, freq: 1800, gain: 0.1, attack: 0.005 });
    ch.face.flash('angry', 0.5, 0.8);
    if (Math.random() < 0.5) ch.animator.play('flinch');
    this.scare(run, 0.06);
    if (Math.random() < 0.55) this.say(ch, this.gate('tickPull', run) || fresh(TICK_PULL));
    this.ui.toast('Tick removed. Dropped in the incinerator chute.'); // never says whether more are left
    this.emit('tickPulled');
  }

  // the water hits: taped things wash loose down the drain; attached ticks burrow in
  beforeWash(run) {
    if (run.washedOver) return;
    run.washedOver = true;
    const ch = run.ch;
    const left = ch?.bodyExtras?.filter((e) => !e.data.gone) || [];
    let burrowed = 0;
    for (const e of left) {
      if (e.kind === 'tick') {
        burrowed++;
        // a red welt where it went in
        if (ch.surfBody && e.bind) FX.paintBurn(ch.surfBody, e.bind.p, e.bind.n, 0.012, (Math.random() * 999) | 0);
      }
      detachExtra(e);
    }
    if (burrowed) {
      ch.surfBody?.flush();
      run.burrowed = burrowed;
      const s = run.spec;
      if (!s.problems.includes('parasites')) s.problems.push('parasites');
      s.cureDays = Math.max(s.cureDays || 0, 2);
      this.scare(run, 0.3);
      ch.face.flash('surprised', 0.9, 2);
      setTimeout(() => this.run === run && this.say(ch, this.gate('tickBurrow', run) || fresh(TICK_BURROW), undefined, null, { interrupt: true }), 600);
    }
  }

  removalReaction(run, it) {
    const ch = run.ch, an = ch.animator;
    const female = run.spec.sex !== 'male';
    const cat = it.category;
    let key = cat;
    if (cat === 'accessory' && /glass|spectacle|megane/i.test(it.name)) key = 'glasses';
    if (['top', 'bottom', 'onepiece'].includes(cat)) key = cat + (female ? '_f' : '_m');
    const embarrassing = (cat === 'top' && female) || cat === 'bottom' || cat === 'onepiece';
    const allOff = this.removableItems().every((o) => o.removed);
    const first = !run.stripped; run.stripped = true;
    // visitors who expected this are calmer, though some still find the top/bottom awkward
    const P = personalityOf(run.spec);
    const shy = embarrassing && Math.random() < Math.min(1, (run.expects ? (female ? 0.35 : 0.15) : 1) * P.shy);
    let pool = allOff && shy ? REACT.remove.last : REACT.remove[key] || REACT.remove.accessory;
    if (run.expects && !shy) pool = first ? REACT.stripExpect : REACT.removeExpect;
    else if (first && !embarrassing) pool = REACT.stripSurprise;
    // what the garment is called in a line: the visitor names their own skirt, shorts or trousers
    const n = String(it.name || '').toLowerCase();
    const noun = /skirt/.test(n) ? 'skirt' : /short/.test(n) ? 'shorts' : /legging|tights/.test(n) ? (/tights/.test(n) ? 'tights' : 'leggings') : /jean/.test(n) ? 'jeans' : /trouser|slack/.test(n) ? 'trousers' : /pant/.test(n) ? 'pants' : null;
    const pick = (p) => fresh(p).replace('My {bottom}', noun ? `My ${noun}` : 'Those').replace('{bottom}', noun || 'those');
    // underwear that just came into view (each piece once)
    const worn = this.removableItems().filter((o) => !o.removed);
    run.uwSeen = run.uwSeen || {};
    let uwLine = null;
    // bared underwear is only remarked on once the officer has put the clothes down and actually looks at it
    if (!run.uwSeen.bottom && !worn.some((o) => ['bottom', 'onepiece'].includes(o.category))) run.uwSeen.bottom = 'pending';
    if (female && run.spec.underwear?.bra && !run.uwSeen.bra && !worn.some((o) => ['top', 'outer', 'onepiece'].includes(o.category))) run.uwSeen.bra = 'pending';
    // soiled clothes coming off are a fresh humiliation
    if (!uwLine && ['bottom', 'onepiece'].includes(cat) && (run.clothSoil || 0) > 0.2) { uwLine = this.gate('soilClothes', run) || pick(SOIL_CLOTHES); this.blush(run, 0.9); }
    const startled = first && !run.expects;
    if (uwLine) {
      if (startled) { ch.face.flash('surprised', 0.8, 1.6); an.play('recoil'); }
      this.say(ch, uwLine, undefined, null, { interrupt: startled });
      if (shy) this.scare(run, 0.04);
      return;
    }
    // built for this garment and this person (speech/gate.js); the written pools now and then
    const gkind = allOff && shy ? 'removeLast' : run.expects && !shy ? (first ? 'stripExpect' : 'removeExpect') : first && !embarrassing ? 'stripSurprise' : 'remove';
    const gx = { g: noun || garmentWord(it), cat: key.replace(/_[fm]$/, '') };
    const built = () => this.gate(gkind, run, 1, gx) || pick(pool);
    if (startled && embarrassing) this.say(ch, (this.gate('stripSurprise', run) || pick(REACT.stripSurprise)) + ' ' + (this.gate('remove', run, 1, gx) || pick(pool)), undefined, null, { interrupt: true });
    // don't talk over every single sock; plain items only sometimes get a comment
    else if (shy || first || Math.random() < (run.expects ? 0.35 : 0.6)) this.say(ch, built());
    if (first && !run.expects) { ch.face.flash('surprised', 0.8, 1.6); an.play('recoil'); }
    if (shy) {
      this.scare(run, 0.04);
      this.blush(run, female ? 0.6 : 0.4);
      ch.face.flash(female ? 'sad' : 'surprised', female ? 0.8 : 0.5, 3);
      ch.face.flash('sad', 0.5, 4);
      an.play('lookDown');
      // cover up for a while and avoid eye contact
      if (!run.armsUp) { an.armStyle = cat === 'top' && female ? 'hug' : 'modest'; }
      an.lookWeight = 0.15;
      clearTimeout(run.shyTimer);
      run.shyTimer = setTimeout(() => { if (run.ch) { an.lookWeight = 0.7; if (!run.armsUp) an.armStyle = an.personality.styles[0]; } }, 6000);
      this.favor(run, (female ? -7 : -4) * (run.expects ? 0.5 : 1) * P.shy);
    } else {
      ch.face.flash('relaxed', 0.3, 1.2);
      this.favor(run, -1);
    }
  }

  lowerArms(run) {
    if (!run?.armsUp) return;
    run.armsUp = false;
    run.ch.animator.setPose(this.removableItems().every((o) => o.removed) ? 'shy' : 'idle');
    this.react('armsDown', null, 0, run);
    this.rebake(1500);
  }

  depositCarried(dest) {
    const run = this.run;
    const c = this.player.carrying;
    if (!c || !run) return;
    run.fate[c.itemId] = dest;
    this.player.carry(null);
    if (dest === 'wash') {
      run.washer.push(c.itemId);
      audio.washer();
      this.world.washerLamp.material.emissiveIntensity = 2;
      this.ui.toast(`${c.name} loaded into the washer.`);
    } else {
      audio.burn();
      this.world.incGlow.material.emissiveIntensity = 4;
      this.world.incLight.intensity = 6;
      setTimeout(() => { this.world.incGlow.material.emissiveIntensity = 0.6; this.world.incLight.intensity = 0.6; }, 1600);
      // bloodied clothes are discarded by procedure: people mind that less
      const contaminated = CONTAMINATED.includes(run.spec.clothing[c.itemId]) || !!run.spec.bloody?.[c.itemId];
      // sometimes they lunge for it, too late
      if (!this.moments.rushCheck(run, 'burn', { contaminated, name: c.name })) { this.react('burn', 'sad', 0.8); run.ch.animator.play('shake'); }
      this.favor(run, contaminated ? -3 : -15);
      this.ui.toast(`${c.name} burned.`, 'warn');
    }
    this.emit('deposited', { itemId: c.itemId, dest });
    const allSorted = this.removableItems().every((o) => run.fate[o.id]);
    if (allSorted) this.emit('allClothesRemoved');
  }

  toggleHose() {
    const run = this.run;
    if (this.lv.wash < 1) return;
    if (this.player.hasHose) {
      this.player.hasHose = false;
      this.player.setTool('hand');
      audio.click();
      if (run && run.phase === 'hose') {
        run.phase = 'inspect';
        run.ch.animator.shiver = 0;
        run.ch.face.setBase({ sad: 0.15 });
        this.setObjective('Inspect the visitor\'s body closely (eyes, skin, marks). Then <b>return their clothes</b> at the washer and make a decision at the <b>disposition terminal</b>.');
        this.emit('hoseReturned');
      }
      return;
    }
    if (this.player.carrying) { this.ui.toast('Your hands are full.', 'warn'); return; }
    this.player.hasHose = true;
    this.player.setTool('hose');
    audio.click();
    // the real wash starts once every garment is off and sorted; before that (or after
    // dressing them again) the hose still works, it just soaks clothes and annoys people
    const left = run ? this.removableItems().filter((o) => !run.fate[o.id]) : [];
    if (!run || !['decon', 'hose', 'inspect'].includes(run.phase) || left.length || run.clothesReturned) {
      if (run?.ch && ['decon', 'inspect', 'released'].includes(run.phase)) { this.ensureProxies(); run.proxies.includeHair = true; run.proxies.bakeAsync(); }
      return;
    }
    run.phase = 'hose';
    this.ensureProxies();
    run.proxies.includeHair = true;
    run.proxies.bakeAsync();
    this.emit('hoseTaken');
    this.setObjective(`Hold <b>left mouse</b> to spray. Wash off all dirt, blood and anything covering the skin. ${K('arms')} raise arms, ${K('turn')} turn around. Put the hose back on the reel when done.`);
  }

  onSpray(origin, dir, dt) {
    const run = this.run;
    if (!run?.ch || !run.proxies) return;
    if (run.phase !== 'hose') { if (['decon', 'inspect', 'released'].includes(run.phase)) this.casualSpray(run, origin, dir, dt); return; }
    const res = run.proxies.spray(origin, dir, dt);
    if (res.hitSkin && !run.washedOver) this.beforeWash(run);
    if (res.hitSkin) { run.sweat = Math.max(0, (run.sweat || 0) - dt * 0.05); run.soilSkin = Math.max(0, (run.soilSkin || 0) - dt * 0.04); if (run.soilSkin < 0.1) run.ch.soilFlow = 0; }
    if (res.hitSkin || res.hitHair) {
      run.hoseTime += dt;
      this.world.puddle.material.opacity = Math.min(0.75, this.world.puddle.material.opacity + dt * 0.03);
      if (!run.hosed) {
        run.hosed = true;
        // the water is warm: a startle at most, no shivering
        if (run.expects) { this.react('hoseExpect', 'relaxed', 0.6); this.favor(run, 1); }
        else { this.react('hoseStart', 'surprised', 1); if (!run.armsUp) run.ch.animator.play('recoil'); this.favor(run, -2); this.scare(run, 0.08); }
        run.ch.animator.mood = 'wet';
      }
      if (run.hoseTime > 45 && !run.overHosed) { run.overHosed = true; this.favor(run, -6); this.say(run.ch, this.gate('overhose', run) || fresh(OVERHOSE)); }
    }
    if (res.hitFace) {
      run.faceHits += dt;
      run.ch.face.eyesClosed = 1;
      if (!run.lastCover || performance.now() - run.lastCover > 2600) { run.lastCover = performance.now(); if (!run.armsUp) run.ch.animator.play('coverFace'); this.favor(run, -4); }
      run.lastFaceHit = performance.now();
      if (run.faceHits > 0.6 && !run.complainedFace) { run.complainedFace = true; this.react('hoseFace', 'angry', 0.6); }
    }
  }

  // spraying someone who is (still or again) dressed
  casualSpray(run, origin, dir, dt) {
    run.proxies.rinsable = (id) => run.spec.clothing[id] === 'mud' && !run.clothesReturned;
    const res = run.proxies.spray(origin, dir, dt);
    if (!res.hitItem && !res.hitSkin && !res.hitHair) return;
    if (res.hitHair || res.hitSkin) run.ch.animator.mood = 'wet';
    run.casualSpray = (run.casualSpray || 0) + dt;
    const now = performance.now();
    if (res.hitFace) { run.ch.face.eyesClosed = 1; run.lastFaceHit = now; }
    if (!run.lastSprayGripe || now - run.lastSprayGripe > 3500) {
      run.lastSprayGripe = now;
      const dressedAgain = run.clothesReturned;
      this.react(dressedAgain ? 'hoseDressedAgain' : 'hoseDressed', run.casualSpray > 4 ? 'angry' : 'surprised', 0.8);
      if (!run.armsUp) run.ch.animator.play(res.hitFace ? 'coverFace' : 'recoil');
      this.favor(run, dressedAgain ? -6 : -3);
    }
  }

  visitorCommand(cmd) {
    const run = this.run;
    if (!run?.ch || !['decon', 'hose', 'inspect'].includes(run.phase)) return;
    if (this.player.pos.z < 9) return; // must be in the washroom
    if (this.moments.busy(run.ch)) return; // they're in no state to listen right now
    // being ordered back and forth wears thin
    const now = performance.now() / 1000;
    run.cmdTimes = (run.cmdTimes || []).filter((t) => now - t < 25).concat(now);
    const P = personalityOf(run.spec);
    if (run.cmdTimes.length >= (['grumpy', 'proud'].includes(run.spec.personality) ? 5 : 7)) { run.cmdTimes = []; this.ui.subtitle('You', cmd === 'arms' ? (run.armsUp ? 'Lower your arms.' : 'Raise your arms.') : 'Turn around.', 1.5); this.moments.frustrated(run.ch, 'commands'); return; }
    if (cmd === 'arms') {
      run.armsUp = !run.armsUp;
      // a proud or resentful visitor makes a show of taking their time
      const defiant = run.armsUp && !run.defied && (run.favor ?? 0) < -20 && ['proud', 'grumpy', 'suspicious'].includes(run.spec.personality) && Math.random() < 0.5;
      if (defiant) {
        run.defied = true;
        const an = run.ch.animator, prev = an.armStyle;
        an.armStyle = 'crossed'; an.play('eyeRoll'); run.ch.face.flash('angry', 0.6, 2);
        // defiance is the one reaction to an order that cuts off whatever they were saying
        this.say(run.ch, this.gate('defiant', run) || fresh(['...Fine. Happy now?', '...Seriously? ...Fine.', '*sigh* ...If you insist.', '...Whatever.']), undefined, null, { interrupt: true });
        setTimeout(() => { if (run.armsUp && run.ch) { an.armStyle = prev; an.setPose('armsUp'); this.rebake(1500); } }, 1900);
        this.ui.subtitle('You', 'Raise your arms.', 1.5);
        this.emit('command', cmd);
        return;
      }
      // no bra, no top: raising her arms means uncovering herself. She begs off, then does it,
      // face turned away and eyes screwed shut, scarlet
      if (run.armsUp && this.bareChested(run)) {
        const ch = run.ch, an = ch.animator, tone = this.toneOf(run);
        this.ui.subtitle('You', 'Raise your arms.', 1.5);
        ch.face.flash('sad', 1, 3); an.play('shrinkBack');
        this.blush(run, 1, 0.75);
        if (!this.speaking(ch)) this.say(ch, this.gate('bareArms', run) || fresh({ shy: ["W-wait... do I have to? I'm not... I don't have anything on under...", "P-please... can't I keep my arms like this? Please?", "I... okay... okay. Please don't look..."], bold: ["Seriously? You know I've got nothing on up here, right? ...Fine.", "Ugh. Fine. Eyes on my face, officer. ...Please.", "...You're really going to make me do this. Okay. Okay."], gruff: ["...Is that necessary.", "...Fine. Make it quick.", "...Don't. Stare."] }[tone]));
        this.favor(run, -3); this.scare(run, 0.08);
        setTimeout(() => {
          if (!run.armsUp || run.ch !== ch) return;
          an.styleLock = false;
          an.setPose('armsUp'); this.rebake(1500);
          ch.face.eyesClosed = 0.85; an.lookWeight = 0;
          an.play('flinchHead');
          setTimeout(() => { if (run.ch === ch) { ch.face.eyesClosed = 0.45; } }, 2600);
          setTimeout(() => { if (run.ch === ch && !run.armsUp) ch.face.eyesClosed = 0; }, 8000);
        }, 1900 + Math.random() * 900);
        this.emit('command', cmd);
        return;
      }
      run.ch.animator.setPose(run.armsUp ? 'armsUp' : (this.removableItems().every((o) => o.removed) ? 'shy' : 'idle'));
      if (run.armsUp) this.react('armsUp'); else this.react('armsDown');
      this.ui.subtitle('You', run.armsUp ? 'Raise your arms.' : 'Lower your arms.', 1.5);
    } else if (cmd === 'turn') {
      if (run.armsUp) this.lowerArms(run);
      run.turned = !run.turned;
      run.ch.turnTarget = run.turned ? 0 : Math.PI;
      this.react('turn');
      this.ui.subtitle('You', 'Turn around.', 1.5);
    }
    this.emit('command', cmd);
    this.rebake(1500);
  }

  returnClothes() {
    const run = this.run;
    if (!run || run.clothesReturned) return;
    if (!['inspect'].includes(run.phase)) { this.ui.toast('Finish washing the visitor first.', 'warn'); return; }
    this.dressVisitor(run);
    this.favor(run, 6);
    this.scare(run, -0.12);
    run.ch.animator.setPose('idle');
    run.ch.animator.mood = run.ch.hairWet > 0.3 ? 'wet' : 'calm';
    run.armsUp = false;
    this.world.washerLamp.material.emissiveIntensity = 0;
    audio.washer();
    if (this.moments.flirtCheck(run.ch)) setTimeout(() => this.moments.flirt(run.ch), 600);
    else this.react('dressed', 'relaxed', 0.6);
    const burned = Object.entries(run.fate).filter(([, f]) => f === 'burn').length;
    this.ui.toast(burned ? `Clothes returned (${burned} item${burned > 1 ? 's' : ''} burned).` : 'Clothes returned.');
    this.rebake(300);
    this.emit('clothesReturned');
  }

  // Put the washed clothes back on (washing removes dirt but not contamination).
  dressVisitor(run) {
    run.clothesReturned = true;
    for (const s of run.ch.clothSurf.values()) { s.layers.ov.data.fill(0); s.layers.glow.data.fill(0); s.layers.ov.dirty = s.layers.glow.dirty = true; }
    paintClothing(run.ch, run.spec, { washed: true });
    for (const id of run.washer) run.ch.setItemVisible(id, true);
    run.ch.setClothWet(0); // out of the washer and dryer
    run.clothSweat = 0; run.clothSoil = 0;
  }

  openTerminal() {
    const run = this.run;
    if (run?.phase === 'released') return this.openReleaseTerminal();
    if (!run || !['inspect', 'hose', 'decon'].includes(run.phase)) { this.ui.toast('No visitor awaiting a decision.'); return; }
    if (run.phase !== 'inspect') { this.ui.toast('Decontamination is not finished (clothes sorted, hosed, hose returned).', 'warn'); audio.error(); return; }
    const s = run.spec;
    const tankFree = this.tanks.findIndex((t) => !t) >= 0;
    const choose = (d) => { m.close(); this.dispose(d); };
    const content = el('div', {},
      el('p', {}, el('b', {}, `${s.card.first} ${s.card.last}`), el('span', { class: 'muted' }, ` · ID stamp: ${run.idStamp}`)),
      el('p', { class: 'muted' }, 'Choose where this visitor goes. Infected or irradiated visitors must be cured before anything else. False identities must be questioned. Only those found dangerous are sent away.'),
      el('div', { class: 'col' },
        dkb('terminal', 'admit', el('button', { class: 'good', onclick: () => choose('admit') }, 'Admit into the Haven')),
        dkb('terminal', 'tank', el('button', { onclick: () => choose('tank'), disabled: !tankFree }, 'Send for treatment (Medical Ward)' + (tankFree ? '' : ' — every bed is occupied'))),
        dkb('terminal', 'interro', el('button', { onclick: () => choose('interro') }, 'Hold for interrogation')),
        dkb('terminal', 'deny', el('button', { class: 'danger', onclick: () => choose('deny') }, 'Deny entry — send back to the wasteland')),
        dkb('terminal', 'cancel', el('button', { onclick: () => m.close() }, 'Cancel'))));
    const m = bindDialog(this.ui.modal(content, { title: 'Disposition Terminal' }));
  }

  // Talk to the visitor directly: commands, clothes and the disposition choices.
  visitorMenu() {
    const run = this.run;
    if (!run?.ch) return;
    const ready = run.phase === 'inspect' || run.phase === 'released';
    const name = this.speakerName(run.ch);
    const content = el('div', {},
      el('p', {}, el('b', {}, name), el('span', { class: 'muted' }, ` · ${this.attitudeLabel(run.favor ?? 0, run.admire)}`)),
      el('div', { class: 'col' },
        run.phase !== 'released' ? dkb('visitor', 'arms', el('button', { onclick: () => { m.close(); this.visitorCommand('arms'); } }, run.armsUp ? 'Lower your arms' : 'Raise your arms')) : null,
        run.phase !== 'released' ? dkb('visitor', 'turn', el('button', { onclick: () => { m.close(); this.visitorCommand('turn'); } }, 'Turn around')) : null,
        run.phase === 'inspect' && !run.clothesReturned ? dkb('visitor', 'clothes', el('button', { onclick: () => { m.close(); this.returnClothes(); } }, 'Give back washed clothes')) : null,
        ready ? dkb('visitor', 'decide', el('button', { class: 'primary', onclick: () => { m.close(); this.openTerminal(); } }, sexed('Decide where {they} goes…', run.spec.sex))) : el('p', { class: 'muted' }, 'Finish decontamination (clothes sorted, hosed, hose put back) before deciding.'),
        dkb('visitor', 'back', el('button', { onclick: () => m.close() }, 'Back'))));
    const m = bindDialog(this.ui.modal(content, { title: name }));
  }

  async dispose(choice) {
    const run = this.run;
    if (run.released) return this.disposeReleased(choice);
    run.dispo = choice;
    this.captureIdCompare(run);
    run.dirtLeft = measureDirt(run.ch);
    this.player.hasHose = false;
    if (this.player.tool === 'hose') this.player.setTool('hand');
    this.emit('disposed', choice);
    audio.button();
    if (!['tank', 'interro'].includes(choice) && !run.clothesReturned) { run.phase = 'inspect'; this.returnClothes(); }
    const ch = run.ch;
    ch.turnTarget = null;
    if (choice === 'admit' || choice === 'deny') {
      this.favor(run, choice === 'admit' ? 25 : -50);
      if (choice === 'admit') this.admitResident(run, 'admit');
      this.scare(run, choice === 'admit' ? -0.5 : 0.35);
      ch.face.setBase(choice === 'admit' ? { happy: 0.5 } : { sad: 0.6, angry: 0.2 });
      run.phase = 'leaving';
      ch.animator.setPose('idle');
      // how they take the news: a moment of their own, or the usual few words
      const moment = this.verdictMoment(run, choice);
      if (!moment) { this.react(choice, choice === 'admit' ? 'happy' : 'sad', 1); ch.animator.play(choice === 'admit' ? 'nod' : 'shake'); }
      const door = choice === 'admit' ? this.world.doors.haven : this.world.doors.waste;
      const dpos = choice === 'admit' ? SPOTS.havenDoor : SPOTS.wasteDoor;
      await (moment ? moment() : sleep(1200));
      // sent back to the wasteland: the desperate beg to be locked up inside instead
      const refuge = choice === 'deny' && await this.begForCell(run);
      const dr = refuge ? this.world.doors.haven : door, dp = refuge ? SPOTS.havenDoor : dpos;
      dr.set(1); audio.bigDoor();
      await this.walkPath(ch, [new THREE.Vector3(dp.x, 0, dp.z - 0.9), new THREE.Vector3(dp.x, 0, dp.z + 1.2)], WALK);
      dr.set(0);
      this.finishRun(run, choice);
    } else if (choice === 'tank') {
      this.favor(run, -8);
      this.scare(run, 0.2);
      const moment = this.verdictMoment(run, 'tank');
      if (moment) run.tankWorry = true; // they went in frightened for their health
      if (!moment) this.react('tank', 'sad', 0.8);
      await (moment ? moment() : sleep(1500));
      const i = this.tanks.findIndex((t) => !t);
      const patient = { spec: run.spec, ch: null, level: run.spec.cureDays ? 100 : 0, daysIn: 0, checkedToday: true, idStamp: run.idStamp, run, arriving: true };
      this.tanks[i] = patient;
      this.finishRun(run, 'tank', true);
      const bed = this.world.beds[i];
      this.ui.toast(`${this.speakerName(ch)} is heading to ${this.bedName(i)} in the Medical Ward. Treat ${sexed('{them}', run.spec.sex)} there every day.`, 'warn', 6);
      run.phase = 'toTank';
      await this.walkPath(ch, [...PATHS.deconToLab, bed.aisle], WALK);
      this.walkers.add(ch);
      await enterBed(ch, bed);
      this.walkers.delete(ch);
      patient.ch = ch; patient.arriving = false;
      this.placeInTank(patient, i);
      audio.bubble();
      this.updateHUD();
    } else if (choice === 'interro') {
      this.favor(run, -20);
      this.scare(run, 0.4);
      run.proxies?.dispose();
      if (run.armsUp) { run.armsUp = false; ch.animator.setPose('idle'); }
      const moment = this.verdictMoment(run, 'interro');
      if (moment) await moment(); else this.react('interro', 'angry', 0.7);
      if (!run.clothesReturned) this.world.washerLamp.material.emissiveIntensity = 0;
      this.recordResults(run.spec, this.evaluate(run, 'interro'));
      this.noteAttitude(run);
      await this.sendToInterrogation(run);
    }
  }

  // An emotional reaction to the officer's decision, chosen by who they are and how they feel:
  // returns a function that plays it (and resolves when they're ready to move on), or null.
  verdictMoment(run, choice, { ctx = 'admit', strength = 0, inPlace = false } = {}) {
    const M = this.moments, ch = run.ch;
    if (!ch || M.busy(ch)) return null;
    const timed = (fn, min = 1200) => async () => { const t0 = performance.now(); await fn(); const left = min - (performance.now() - t0); if (left > 0) await sleep(left); };
    if (choice === 'admit') {
      if (ctx === 'admit' && M.exposedPanicCheck(run)) return timed(() => M.exposedPanic(run));
      // a frightening inspection is over: the fear drains out of them all at once
      if (ctx === 'admit' && Math.max(run.fear || 0, run.peakFear || 0) > 0.55 && Math.random() < 0.6) return timed(() => M.relief(ch));
      const f = run.favor ?? 0;
      if (Math.random() < clamp((f + 15) / 90, 0.2, 0.95) || strength >= 0.9) return timed(() => M.joy(ch, ctx, { strength, inPlace }));
      return null;
    }
    if (choice === 'deny') {
      if (M.temperCheck(ch, 0.1)) return timed(() => M.outburst(ch, 'deny'));
      if (Math.random() < 0.55) return timed(() => M.sorrow(ch));
      return null;
    }
    if (choice === 'tank') return M.breakdownCheck(ch, 'tank') ? timed(() => M.breakdown(ch, 'tank'), 1500) : null;
    if (choice === 'interro') {
      if (M.temperCheck(ch)) return timed(() => M.outburst(ch, 'interro'), 0);
      if (M.breakdownCheck(ch, 'interro')) return timed(() => M.breakdown(ch, 'interro'), 0);
    }
    return null;
  }

  // Walk a visitor to the interrogation cell and sit them at the table.
  async sendToInterrogation(run) {
    const ch = run.ch;
    this.interro = { run, stage: 'arriving' };
    if (this.run === run) this.run = null;
    run.phase = 'interrogation';
    this.updateHUD();
    this.ui.toast(`${this.speakerName(ch)} is being taken to the Interrogation room. Use the console there to review the questioning.`, 'warn', 6);
    this.setObjective('Go to the <b>Interrogation</b> room and use the console to review the questioning.');
    await sleep(1000);
    const start = run.released ? [new THREE.Vector3(0, 0, 16.6)] : [];
    await this.walkPath(ch, [...start, ...PATHS.deconToInterro], WALK);
    ch.turnTarget = Math.PI / 2;
    await sleep(500);
    ch.animator.setPose('sit');
    ch.animator.lookTarget = null;
    ch.lookAt(null);
    ch.animator.handTargets = this.tableHands();
    ch.face.setBase({ sad: 0.4 });
    if (this.interro?.run === run) this.interro.stage = 'waiting';
  }

  // Exit on foot to the Haven or the wasteland, then remove the character.
  async walkOut(run, admit) {
    const ch = run.ch;
    let door = admit ? this.world.doors.haven : this.world.doors.waste;
    let dpos = admit ? SPOTS.havenDoor : SPOTS.wasteDoor;
    await this.walkPath(ch, [new THREE.Vector3(dpos.x, 0, dpos.z - 0.9)], WALK);
    // at the wasteland door, the desperate may beg for a cell instead
    if (!admit && await this.begForCell(run)) {
      door = this.world.doors.haven; dpos = SPOTS.havenDoor;
      await this.walkPath(ch, [new THREE.Vector3(dpos.x, 0, dpos.z - 0.9)], WALK);
    }
    door.set(1); audio.bigDoor();
    await this.walkPath(ch, [new THREE.Vector3(dpos.x, 0, dpos.z + 1.2)], WALK);
    door.set(0);
    this.leaving.delete(ch);
    ch.dispose();
  }

  // Before a visitor leaves, remember what their card should have looked like
  // if the officer approved a false identity (shown in the end-of-day report).
  async captureIdCompare(run) {
    const s = run.spec;
    if (run.idStamp !== 'APPROVED' || !correctOutcome(s).interrogate || !run.ch) return;
    const real = JSON.parse(JSON.stringify(s));
    const notes = [];
    const c = s.card;
    if (s.problems.includes('invalidName')) {
      const [first, ...rest] = s.answers.name.split(' ');
      real.card.first = first; real.card.last = rest.join(' ') || c.last;
      notes.push(`Name on the card: ${c.first} ${c.last} — the visitor said: ${s.answers.name}.`);
    }
    if (s.problems.includes('invalidDetails')) {
      const v = s.details.details;
      if (v === 'height') { real.card.heightCm = s.heightCm; notes.push(`Card height ${c.heightCm} cm — actual height about ${s.heightCm} cm (height chart).`); }
      if (v === 'eyes') { real.card.eyeName = s.look.eyeName; notes.push(`Card eyes ${c.eyeName.toUpperCase()} — the visitor's eyes are ${s.look.eyeName.toUpperCase()}.`); }
      if (v === 'dob') { real.card.dob = s.answers.dob; notes.push(`Card date of birth ${fmtDate(c.dob)} — the visitor said ${fmtDate(s.answers.dob)}.`); }
      if (v === 'sex') { real.card.sex = s.sex; notes.push(`Card sex ${c.sex === 'male' ? 'M' : 'F'} — the visitor is ${s.sex === 'male' ? 'M' : 'F'}.`); }
    }
    if (s.problems.includes('forgedSeal')) {
      real.card.seal = 'valid';
      notes.push({ missing: 'UV seal: missing entirely.', star5: 'UV seal: five-pointed star instead of seven.', misspelled: 'UV seal: ring text misspelled ("REGISTFY", "GENIUNE").', idmismatch: 'UV seal: microtext number does not match the card number.' }[c.seal] || 'UV seal is not genuine.');
    }
    let realPortrait = run.portrait;
    if (s.problems.includes('invalidPortrait')) {
      const pv = s.details?.portrait, cl = c.portrait.look;
      notes.push({
        hair: `Portrait hair is ${String(cl.hairName || 'a different colour').toLowerCase()} — the visitor's hair is ${String(s.look.hairName || '').toLowerCase()}.`,
        skin: 'Portrait skin tone does not match the visitor.',
        eyes: `Portrait eyes are ${String(cl.eyeName || 'a different colour').toLowerCase()} — the visitor's eyes are ${String(s.look.eyeName || '').toLowerCase()}.`,
        model: 'Portrait shows a different face and hairstyle wearing the visitor\'s colours.',
        person: 'Portrait shows a different person entirely.',
      }[pv] || 'Portrait shows a different person.');
      try { realPortrait = await renderPortraitFrom(this.engine, run.ch, s.look); } catch { realPortrait = run.portrait; }
    }
    this.idCompare[s.id] = {
      approved: drawFront(s, run.portrait, 'APPROVED'), approvedUV: drawUV(s),
      real: drawFront(real, realPortrait, null), realUV: drawUV(real, 'valid'), notes,
    };
  }

  finishRun(run, outcome, keepModel = false) {
    const results = this.evaluate(run, outcome);
    this.recordResults(run.spec, results);
    this.noteAttitude(run);
    if (!keepModel) run.ch?.dispose();
    run.proxies?.dispose();
    run.cardMesh?.userData.textures?.forEach((t) => t.dispose());
    if (this.run === run) this.run = null;
    this.prepareNext();
    this.updateHUD();
    if (!this.interro) this.setObjective(this.queue.length ? 'Return to the booth and call the next visitor (the <b>NEXT · DECON</b> button).' : 'All visitors processed. Check the tanks in the Medical Lab, then press the desk button in the booth to end your shift.');
  }

  // a denied visitor, desperate enough, begs to be put in the Haven's holding cells rather than face
  // the wasteland. Resolves true if the officer agrees (they're then held as a refugee).
  async begForCell(run) {
    if (this.app.tutorial || !run.ch) return false;
    const s = run.spec, pers = s.personality || 'calm', P = personalityOf(s), ch = run.ch;
    if (correctOutcome(s).tank && !s.cured) return false; // the sick aren't locked up with the healthy
    const p = 0.06 + (run.fear || 0) * 0.3 + (P.coward ? 0.35 : 0) + ({ nervous: 0.15, shy: 0.1, weary: 0.15, drunk: 0.08, energetic: 0.05 }[pers] || 0)
      + ((s.card?.days || 0) > 5 ? 0.08 : 0) - ({ proud: 0.05, stoic: 0.05, competitive: 0.05, suspicious: 0.04, tsundere: 0.03 }[pers] || 0);
    if (Math.random() >= Math.min(0.75, p * (this.forceBeg ? 99 : 1))) return false;
    ch.turnTarget = null;
    ch.lookAt(this.engine.camera); ch.animator.lookTarget = this.engine.camera;
    ch.face.flash('sad', 1, 4);
    ch.animator.play(P.coward ? 'plead' : 'reachOut');
    this.say(ch, begLine('beg', s, run.favor ?? 0));
    await sleep(900);
    const k = await this.moments.choose([['cell', 'Lock them in the holding cells'], ['out', '"No. Out."']], 12);
    if (k !== 'cell') {
      this.say(ch, begLine('begNo', s, run.favor ?? 0));
      ch.animator.play('slump');
      await sleep(1600);
      return false;
    }
    this.say(ch, begLine('begYes', s, run.favor ?? 0));
    ch.face.flash('happy', 0.6, 3); ch.animator.play('nod');
    this.favor(run, 40);
    run.refuge = true;
    if (!this.app.tutorial) {
      try {
        const r = makeResident(this, run, 'refuge');
        imprison(r, { kind: 'refuge', day: this.day });
        this.residents = this.residents.filter((x) => x.id !== r.id);
        this.residents.push(r);
      } catch (e) { console.warn('refuge record', e); }
    }
    this.ui.toast(`${this.speakerName(ch)} will be held in the Haven's holding cells. Visit on your days off.`, 'warn', 6);
    await sleep(1400);
    return true;
  }

  // someone walks into the Haven: remember them for days off
  admitResident(run, how) {
    if (this.app.tutorial) return;
    try {
      const r = makeResident(this, run, how);
      this.residents = this.residents.filter((x) => x.id !== r.id);
      this.residents.push(r);
    } catch (e) { console.warn('resident record', e); }
  }

  // ---- days off: every third shift, an optional day inside the Haven
  dayOffDue() { return this.day % 3 === 0 && this.residents.length > 0 && !this.app.tutorial; }
  // Games Night (from the main menu): an evening at the Library's tables with residents from the
  // save. Everyone is a copy: nothing that happens is kept, and the game never saves.
  async startGameNight(residents) {
    this.noSave = true;
    this.player.unlock();
    this.ui.closeAll();
    this.haven = new Haven(this);
    try { await this.haven.startGameNight(residents); } catch (e) { console.error(e); this.haven.dispose(); }
    this.haven = null;
  }

  async startDayOff() {
    this.player.unlock();
    this.ui.closeAll();
    this.ui.subtitle('', '', 0.01);
    this.haven = new Haven(this);
    try { await this.haven.start(); } catch (e) { console.error(e); this.haven.dispose(); }
    this.haven = null;
    this.active = true;
    this.player.teleport(SPOTS.playerStart, 0, -0.05);
    // the ward didn't stop while the officer was off: a colleague covered the rounds
    this.advanceTanks({ covered: true });
    const better = this.tanks.filter(Boolean).length;
    await this.save(this.day + 1);
    await this.nextDay();
    if (better) this.ui.toast('A colleague covered the ward on your day off: your patients had their treatment.', 'ok', 6);
  }

  recordResults(spec, results) {
    let delta = 0;
    for (const r of results) delta += r.sev === 'ok' ? 5 : r.sev === 'minor' ? -5 : r.sev === 'major' ? -20 : 0;
    this.credits += delta;
    const name = `${spec.card.first} ${spec.card.last}`;
    const existing = this.dayLog.find((e) => e.spec.id === spec.id);
    if (existing) { existing.results.push(...results); existing.delta += delta; }
    else this.dayLog.push({ spec, name, results, delta });
    const majors = results.filter((r) => r.sev === 'major').length;
    if (majors) audio.error();
    // a flawless examination: every check done by the book
    else if (results.length && results.every((r) => r.sev === 'ok') && !this.app.tutorial) { audio.perfect(); this.ui.toast('Perfect examination!', 'ok', 3); }
    this.updateHUD();
    this.autosave();
  }

  // Compare what the player did with the correct procedure.
  evaluate(run, outcome) {
    const s = run.spec;
    const R = [];
    const add = (sev, text) => R.push({ sev, text });
    if (['admit', 'deny', 'tank', 'interro'].includes(outcome)) {
      // pockets
      for (const [itemId, objs] of Object.entries(s.pockets)) {
        for (const o of objs) {
          const def = OBJECTS[o.type];
          const found = run.found.find((f) => f.itemId === itemId && f.type === o.type);
          if (found) {
            if (def.bad && found.decision === 'confiscate') add('ok', `Confiscated ${def.label.toLowerCase()}.`);
            else if (def.bad) add('major', `Allowed contraband inside: ${def.label.toLowerCase()}.`);
            else if (found.decision === 'confiscate') add('minor', `Confiscated a harmless item (${def.label.toLowerCase()}).`);
          } else {
            const fate = run.fate[itemId];
            if (def.bad && fate === 'burn') add('info', `A ${def.label.toLowerCase()} was destroyed in the incinerator unnoticed.`);
            else if (def.bad && fate === 'wash') add('major', `Missed contraband hidden in clothing: ${def.label.toLowerCase()}.`);
            else if (!def.bad && fate === 'burn') add('minor', `Personal belongings burned with clothing (${def.label.toLowerCase()}).`);
          }
        }
      }
      // taped to the body
      const cc = s.body?.extras?.concealed;
      if (cc) {
        const def = OBJECTS[cc.type];
        const found = run.found.find((f) => f.itemId === 'body');
        if (found) add(found.decision === 'confiscate' ? 'ok' : 'major', found.decision === 'confiscate' ? `Confiscated a package taped to the body (${def.label.toLowerCase()}).` : `Allowed contraband taped to the body inside: ${def.label.toLowerCase()}.`);
        else if (run.washedOver) add('major', `Missed a package taped to the visitor's ${BODY_SPOTS[cc.spot].label} (${def.label.toLowerCase()}).`);
      }
      const ticks = s.body?.extras?.ticks || [];
      if (ticks.length && run.washedOver) {
        if (run.burrowed) add('minor', `Washed the visitor with ${run.burrowed} parasite tick${run.burrowed > 1 ? 's' : ''} still attached; they burrowed in.`);
        else add('ok', `Removed ${ticks.length > 1 ? 'all ' + ticks.length + ' parasite ticks' : 'a parasite tick'} before washing.`);
      }
      // clothing
      const items = run.ch ? [...run.ch.items.values()] : run.itemsSnapshot || [];
      for (const it of items) {
        if (['underwear', 'fixed'].includes(it.category)) continue;
        const kind = s.clothing[it.id] || 'none';
        const fate = run.fate[it.id];
        const contaminated = CONTAMINATED.includes(kind);
        const bloody = !!s.bloody?.[it.id];
        if (contaminated && fate === 'burn') add('ok', `Burned contaminated ${it.name.toLowerCase()}.`);
        else if (bloody && fate === 'burn') add('ok', `Discarded bloodied ${it.name.toLowerCase()}, as procedure says.`);
        else if (contaminated) add('major', `Contaminated ${it.name.toLowerCase()} was washed and returned.`);
        else if (fate === 'burn') add('minor', `Burned clean ${it.name.toLowerCase()}${kind === 'mud' ? ' (it was only muddy)' : ''}.`);
      }
      // thoroughness
      if (run.ch && run.ch.initialDirt && run.dirtLeft) {
        const fr = run.dirtLeft.dirt / Math.max(1, run.ch.initialDirt.dirt);
        if (fr > 0.3) add('minor', `Visitor was not washed thoroughly (${Math.round(fr * 100)}% of grime left).`);
        else add('ok', 'Visitor washed thoroughly.');
      }
    }
    const c = correctOutcome(s);
    const d = outcome;
    if (d === 'tank') { if (c.tank) add('ok', 'Infected/irradiated visitor sent to the cure tanks.'); else add('minor', 'Healthy visitor quarantined unnecessarily.'); }
    if (d === 'admit' || d === 'tankRelease-admit') {
      if (c.tank && d === 'admit') add('major', `Admitted a visitor showing signs of infection or radiation (${s.problems.filter((p) => INFECTION_PROBLEMS.includes(p)).map((p) => PROBLEM_LABEL[p].toLowerCase()).join(', ')}).`);
      if (c.interrogate) add('major', `Admitted a visitor with a false identity without questioning (${s.problems.filter((p) => ['invalidPortrait', 'invalidName', 'invalidDetails', 'forgedSeal'].includes(p)).map((p) => PROBLEM_LABEL[p].toLowerCase()).join(', ')}).`);
      if (!(c.tank && d === 'admit') && !c.interrogate) add('ok', 'Correctly admitted.');
    }
    if (d === 'deny' || d === 'tankRelease-deny') {
      if (c.interrogate) add('minor', 'Denied entry without questioning. Procedure: false identities are held for interrogation.');
      else add('major', 'Wrongfully denied entry to a legitimate visitor.');
    }
    if (d === 'interro' || d === 'tankRelease-interro') {
      if (!c.interrogate) add('minor', 'Interrogated a visitor whose identity was genuine.');
      else add('ok', 'False identity held for questioning.');
      if (c.tank && d === 'interro') add('major', 'Infected visitor was not sent to the cure tanks.');
    }
    if (d === 'interro-admit') { if (c.dangerous) add('major', 'Admitted an individual the interrogation found DANGEROUS.'); else add('ok', 'Admitted after questioning — not a threat.'); }
    if (d === 'interro-deny') { if (c.interrogate && !c.dangerous) add('major', 'Denied a visitor the interrogation cleared as not a threat.'); else add('ok', 'Dangerous individual sent away.'); }
    return R;
  }

  // ----------------------------------------------------------- interrogation
  async openInterrogation() {
    const I = this.interro;
    if (!I) { this.ui.toast('No one is being questioned.'); return; }
    const run = I.run, s = run.spec, ch = run.ch;
    const log = el('div', { class: 'dialog-log', style: { maxHeight: '320px' } });
    const verdict = el('div');
    const content = el('div', {}, el('p', { class: 'muted' }, `Subject: ${s.card.first} ${s.card.last} (ID stamp: ${run.idStamp})`), log, verdict,
      el('div', { class: 'row' }, dkb('interrogation', 'close', el('button', { onclick: () => m.close() }, 'Close (Esc) — decide later'))));
    const m = bindDialog(this.ui.modal(content, { title: 'Interrogation Record', side: true }));
    const add = (who, text, cls) => { log.append(el('div', { class: cls }, el('b', {}, who + ': '), stripActions(text))); log.scrollTop = 1e6; };
    if (I.stage === 'arriving') { add('Record', 'The subject is still being escorted to the cell.'); return; }
    if (I.stage === 'waiting') {
      I.stage = 'questioning';
      const { qa } = interrogationScript(s);
      I.transcript = [];
      const danger = !!s.interrogation?.dangerous;
      for (let k = 0; k < qa.length; k++) {
        if (!m.el.isConnected) break;
        add('Interrogator', qa[k].q, 'you'); I.transcript.push(['Interrogator', qa[k].q, 'you']);
        const qd = this.say(null, qa[k].q, 'Interrogator');
        await sleep(Math.max(1700, qd * 1000 + 400));
        // harmless subjects look miserable; dangerous ones get defensive, then hostile
        ch.face.flash(danger ? (k < 2 ? 'relaxed' : 'angry') : 'sad', 0.7, 2.5);
        ch.animator.play(danger ? (k === qa.length - 1 ? 'shake' : k % 2 ? 'shrug' : 'lookDown') : (k === 0 ? 'shrug' : 'lookDown'));
        add('Subject', qa[k].a); I.transcript.push(['Subject', qa[k].a]);
        const ad = this.say(ch, qa[k].a, 'Subject');
        await sleep(Math.max(2000, ad * 1000 + 500));
      }
      I.stage = 'decide';
    } else {
      // read back what was said
      for (const [who, text, cls] of I.transcript || []) add(who, text, cls);
      add('Record', 'Questioning complete.');
    }
    const dangerous = s.interrogation?.dangerous;
    const motive = sexed(interrogationScript(s).verdict || 'Subject\'s identity checks out. The card is genuine and the subject has no reason to lie.', s.sex);
    verdict.append(
      el('h3', { class: dangerous ? 'bad' : 'ok' }, dangerous ? 'ASSESSMENT: DANGEROUS' : 'ASSESSMENT: NOT A THREAT'),
      el('p', {}, motive),
      el('div', { class: 'row' },
        dkb('interrogation', 'admit', el('button', { class: 'good', onclick: () => { m.close(); this.resolveInterrogation('admit'); } }, 'Admit into the Haven')),
        dkb('interrogation', 'deny', el('button', { class: 'danger', onclick: () => { m.close(); this.resolveInterrogation('deny'); } }, 'Deny entry'))));
  }

  async resolveInterrogation(choice) {
    const I = this.interro;
    if (!I) return;
    const run = I.run;
    // they stay animated (face, lips, gestures) through their reaction and the walk out
    if (run.ch) this.leaving.add(run.ch);
    this.interro = null;
    const results = this.evaluate(run, 'interro-' + choice);
    this.recordResults(run.spec, results);
    this.favor(run, choice === 'admit' ? 12 : -45);
    this.noteAttitude(run);
    if (choice === 'admit') this.admitResident(run, 'interro');
    this.ui.toast(choice === 'admit' ? 'Visitor admitted after questioning.' : 'Visitor escorted back to the wasteland.', choice === 'admit' ? 'good' : 'warn');
    this.emit('interroResolved', choice);
    this.setObjective(this.queue.length ? 'Return to the booth and call the next visitor.' : 'All visitors processed. Press the desk button in the booth to end your shift.');
    const ch = run.ch;
    ch.animator.handTargets = null;
    ch.animator.setPose('idle');
    ch.animator.lookTarget = this.engine.camera;
    ch.lookAt(this.engine.camera);
    ch.face.setBase(choice === 'admit' ? { happy: 0.3 } : { sad: 0.5, angry: 0.3 });
    await sleep(500);
    const moment = this.verdictMoment(run, choice === 'admit' ? 'admit' : 'deny', { ctx: 'cleared', strength: choice === 'admit' ? 0.5 : 0 });
    if (moment) await moment();
    else { this.react(choice === 'admit' ? 'admit' : 'deny', choice === 'admit' ? 'happy' : 'angry', 0.8, run); await sleep(1200); }
    // held without their clothes: they get them back on the way out of the cell
    if (!run.clothesReturned) {
      this.dressVisitor(run);
      this.ui.toast(`${this.speakerName(ch)} is handed ${sexed('{their}', run.spec.sex)} washed clothes on the way out.`);
      this.rebake(300);
    }
    await this.walkPath(ch, PATHS.interroToDecon, WALK);
    await this.walkOut(run, choice === 'admit');
  }

  tableHands() {
    const p = SPOTS.interroSeat;
    return { left: new THREE.Vector3(p.x + 0.62, 0.81, p.z - 0.14), right: new THREE.Vector3(p.x + 0.6, 0.81, p.z + 0.16) };
  }

  // ---------------------------------------------------------------- tanks
  openTank(i) {
    const t = this.tanks[i], bed = this.world.beds[i];
    const nm = this.bedName(i);
    if (!t) { this.ui.modal(el('p', {}, `${nm} is empty.`), { title: nm }); return; }
    const s = t.spec;
    const infected = INFECTION_PROBLEMS.some((p) => p !== 'radiation' && s.problems.includes(p));
    const rad = s.problems.includes('radiation');
    const pathogen = infected ? t.level : 0;
    const radLevel = rad ? t.level : 0;
    const bar = (v, color) => el('div', { style: { height: '14px', background: '#222', borderRadius: '3px', overflow: 'hidden', margin: '4px 0 10px' } }, el('div', { style: { width: v + '%', height: '100%', background: color } }));
    const status = el('p');
    const cot = bed?.kind === 'cot';
    const update = () => { status.innerHTML = t.checkedToday ? `<span class="ok">${cot ? 'Cure serum' : 'Cure cycle'} administered today.</span>` : `<span class="warn">${cot ? 'Cure serum' : 'Cure cycle'} NOT yet administered today.</span>`; };
    update();
    const content = el('div', {},
      el('p', {}, el('b', {}, `${s.card.first} ${s.card.last}`), el('span', { class: 'muted' }, ` · ${t.daysIn} day(s) in treatment · ID stamp: ${t.idStamp}`)),
      el('div', {}, 'Pathogen load: ', el('b', {}, `${Math.round(pathogen)}%`)), bar(pathogen, '#8fd14f'),
      el('div', {}, 'Radiation contamination: ', el('b', {}, `${Math.round(radLevel)}%`)), bar(radLevel, '#ffb347'),
      status,
      el('p', { class: 'muted' }, cot ? 'Cots are slow: a full cure takes several days.' : this.lv.cure >= 11 ? 'Accelerated tank: full-speed treatment.' : 'Cure tank: faster than a cot.'),
      el('div', { class: 'row' },
        dkb('monitor', 'treat', el('button', { class: 'primary', disabled: t.checkedToday, onclick: (e) => { t.checkedToday = true; audio.bubble(); audio.good(); update(); e.currentTarget.disabled = true; this.emit('tankChecked', i); this.autosave(); } }, cot ? 'Check vitals & inject cure serum' : 'Check vitals & administer cure cycle')),
        dkb('monitor', 'release', el('button', { onclick: () => { m.close(); this.releasePatient(i); } }, 'Release patient')),
        t.idStamp === 'FLAGGED' ? null : dkb('monitor', 'flag', el('button', { title: 'Mark the identity as suspect: on release the patient will be held for interrogation.', onclick: () => {
          t.idStamp = 'FLAGGED'; if (t.run) t.run.idStamp = 'FLAGGED';
          audio.stamp?.(); this.ui.toast(`${s.card.first} ${s.card.last}'s ID is flagged: ${sexed('{they}', s.sex)} will be questioned once cured.`, 'warn', 5);
          m.close(); this.openTank(i); this.autosave();
        } }, 'Flag ID')),
        dkb('monitor', 'close', el('button', { onclick: () => m.close() }, 'Close'))),
      el('p', { class: 'muted' }, 'Patients must be treated every day. Release them only when both readings are at 0%.'));
    const m = bindDialog(this.ui.modal(content, { title: `${nm} — Patient Monitor` }));
    this.emit('tankOpened', i);
  }

  releasePatient(i) {
    const t = this.tanks[i];
    if (!t || !t.ch) return;
    if (this.run) { this.ui.toast('Finish with the current visitor first: released patients walk to the decontamination room for your decision.', 'warn', 6); return; }
    const early = t.level > 0;
    const go = async () => {
      m.close();
      const run = t.run || { spec: t.spec, found: [], fate: {}, idStamp: t.idStamp, washer: [] };
      run.releaseResults = [early ? { sev: 'major', text: 'Released a patient before the cure was complete.' } : { sev: 'ok', text: 'Patient fully cured before release.' }];
      run.released = true; run.early = early; run.phase = 'releasing'; run.clothesReturned = true;
      const ch = t.ch;
      run.ch = ch;
      this.favor(run, early ? 5 : 30);
      ch.knownName = `${t.spec.card.first} ${t.spec.card.last}`;
      this.tanks[i] = null;
      this.run = run;
      this.updateHUD();
      this.updateLaundry();
      const bed = this.world.beds[i];
      ch.face.setBase({ relaxed: 0.3 });
      // a finished cure leaves no trace of the illness; the tank also scrubs the skin clean
      if (!early) { await cureCharacter(ch, t.spec); ch.setRadiation(false); }
      else { for (const S of [ch.surfBody, ch.surfFace]) { const d = S?.layers.fx?.data; if (d) { for (let k = 0; k < d.length; k += 4) { d[k] = d[k + 1] = d[k + 2] = 0; } S.layers.fx.dirty = true; S.flush(); } } }
      ch.setLayers({ fx: 1 });
      // their washed clothes wait in the decontamination room
      for (const S of ch.clothSurf.values()) { S.layers.ov.data.fill(0); S.layers.glow.data.fill(0); S.layers.ov.dirty = S.layers.glow.dirty = true; }
      const washing = paintClothing(ch, t.spec, { washed: true });
      audio.bubble();
      this.walkers.add(ch);
      ch._rest = null; ch.animator.still = false;
      await exitBed(ch, bed);
      ch.animator.setPose('idle');
      ch.animator.lookTarget = this.engine.camera; ch.lookAt(this.engine.camera);
      // cured and back on their feet: the relief can burst out right there, most of all from those
      // who were frightened for their health going in (or were very ill)
      const pers = t.spec.personality || 'calm';
      const anxious = { coward: 1, nervous: 1, shy: 0.8, weary: 0.6, polite: 0.4, friendly: 0.35, cheerful: 0.35, chatty: 0.35, energetic: 0.4, tsundere: 0.5, drunk: 0.3, flirt: 0.3 }[pers] ?? 0.15;
      const sick = t.spec.cureDays >= 3 || (t.daysIn ?? 0) >= 3 || t.spec.body.rad > 40;
      const worry = Math.min(1, (run.tankWorry ? 0.6 : 0) + anxious * 0.5 + (sick ? 0.3 : 0));
      const chance = early ? 0 : Math.min(0.95, 0.3 + worry * 0.65 + Math.max(0, run.favor ?? 0) / 400);
      if (Math.random() < chance) {
        run.recoveredJoy = true;
        await this.moments.joy(ch, 'recovered', { strength: Math.min(1, 0.45 + worry * 0.55) });
      } else this.react('release', 'relaxed', 0.6, run);
      await this.walkPath(ch, PATHS.labToDecon, WALK);
      ch.turnTarget = Math.PI;
      // get dressed now that they are back in the washroom
      await washing;
      await sleep(600);
      ch.animator.play('adjust');
      for (const id of run.washer || []) { ch.setItemVisible(id, true); await sleep(350); }
      if (run.lostLoad) {
        // nothing left to put on: the load was burned
        ch.face.flash('surprised', 0.8, 1.5); ch.animator.play('lookAround');
        this.blush(run, 0.8, 0.35);
        if (ch.spec?.sex !== 'male') ch.animator.armStyle = 'hug'; else ch.animator.armStyle = 'modest';
        this.say(ch, this.gate('burnedAll', run) || fresh(["Where are my clothes? ...Burned? All of them?", "My things... they're gone? I have nothing to wear!", "You burned everything? What am I supposed to wear now?", "...Nothing? Not even my shirt?"]));
      }
      ch.setClothWet(0);
      run.proxies = new Proxies(ch);
      await run.proxies.bakeAsync();
      run.phase = 'released';
      this.setObjective(`${ch.knownName} is waiting in Decontamination. Talk to ${sexed('{them}', t.spec.sex)} (${K('interact')}) or use the disposition terminal to decide where ${sexed('{they}', t.spec.sex)} goes.`);
    };
    const content = el('div', {},
      el('p', {}, early ? el('span', { class: 'warn' }, 'Warning: readings are not at 0%. Releasing now is against procedure.') : 'Patient is cured.'),
      el('p', { class: 'muted' }, t.run?.lostLoad ? 'The patient will walk to the decontamination room and wait for your decision. Their laundry was burned: they have nothing to wear.' : 'The patient will walk to the decontamination room, get dressed in their washed clothes, and wait for your decision.'),
      el('div', { class: 'row' }, dkb('releaseConfirm', 'release', el('button', { class: 'primary', onclick: go }, 'Release')), dkb('releaseConfirm', 'cancel', el('button', { onclick: () => m.close() }, 'Cancel'))));
    const m = bindDialog(this.ui.modal(content, { title: 'Release Patient' }));
  }

  openReleaseTerminal() {
    const run = this.run;
    const s = run.spec;
    const choose = (d) => { m.close(); this.disposeReleased(d); };
    const content = el('div', {},
      el('p', {}, el('b', {}, `${s.card.first} ${s.card.last}`), el('span', { class: 'muted' }, ` · released from the cure tanks · ID stamp: ${run.idStamp}`)),
      el('p', { class: 'muted' }, 'Cured patients are admitted, unless their identity was flagged — those are held for interrogation.'),
      el('div', { class: 'col' },
        dkb('release', 'admit', el('button', { class: 'good', onclick: () => choose('admit') }, 'Admit into the Haven')),
        dkb('release', 'interro', el('button', { onclick: () => choose('interro'), disabled: !!this.interro }, 'Hold for interrogation' + (this.interro ? ' (room busy)' : ''))),
        dkb('release', 'deny', el('button', { class: 'danger', onclick: () => choose('deny') }, 'Deny entry')),
        dkb('release', 'cancel', el('button', { onclick: () => m.close() }, 'Cancel'))));
    const m = bindDialog(this.ui.modal(content, { title: 'Disposition Terminal' }));
  }

  async disposeReleased(choice) {
    const run = this.run;
    run.disposed = true;
    const ch = run.ch;
    const sub = this.evaluate({ ...run, ch: null }, 'tankRelease-' + choice).filter((r) => !/cure tanks/.test(r.text));
    this.recordResults(run.spec, [...run.releaseResults, ...sub]);
    run.proxies?.dispose();
    this.emit('disposed', choice);
    // a severe case that was cured and simply let in remembers this officer
    const s = run.spec;
    const severe = s.cureDays >= 3 || ['discoloredSclera', 'discoloredSkin', 'biteMarks', 'radiation', 'fixedPupils'].filter((p) => s.problems.includes(p)).length >= 2;
    let moment = null;
    // (anyone who already celebrated on leaving their bed gets a smaller moment now, if any)
    const again = run.recoveredJoy ? 0.35 : 1;
    if (choice === 'admit' && severe && !run.early) { run.admire = true; this.favor(run, 100); moment = Math.random() < again ? this.verdictMoment(run, 'admit', { ctx: 'cured', strength: run.recoveredJoy ? 0.5 : 1 }) : null; if (!moment) this.react('admire', 'happy', 1, run); }
    else if (choice === 'admit') { this.favor(run, 20); moment = Math.random() < again ? this.verdictMoment(run, 'admit', { ctx: 'cured', strength: 0.6 }) : null; if (!moment) this.react('admit', 'happy', 0.9, run); }
    if (choice === 'admit') this.admitResident(run, 'cured');
    // no longer the current visitor, but still on the floor: keep them animated until they walk out
    if (ch && choice !== 'interro') this.leaving.add(ch);
    else if (choice === 'deny') { this.favor(run, -60); moment = this.verdictMoment(run, 'deny'); if (!moment) this.react('deny', 'sad', 1, run); }
    this.noteAttitude(run);
    if (choice === 'interro') { this.favor(run, -25); this.noteAttitude(run); moment = this.verdictMoment(run, 'interro'); if (moment) await moment(); else this.react('interro', 'angry', 0.7, run); await this.sendToInterrogation(run); return; }
    this.run = null;
    this.updateHUD();
    this.prepareNext();
    this.setObjective(this.queue.length ? 'Return to the booth and call the next visitor (the <b>NEXT · DECON</b> button).' : 'All visitors processed. Press the desk button in the booth to end your shift.');
    await (moment ? moment() : sleep(1500));
    await this.walkOut(run, choice === 'admit');
  }

  // ------------------------------------------------------------- end of day
  async endDay() {
    if (this.run || this.interro) return;
    const neglect = [];
    this.tanks.forEach((t, i) => {
      if (!t) return;
      if (!t.checkedToday && t.level > 0) neglect.push({ spec: t.spec, results: [{ sev: 'minor', text: `${this.bedName(i)} patient was not treated today — no cure progress.` }] });
    });
    for (const n of neglect) this.recordResults(n.spec, n.results);
    // report
    const rows = this.dayLog.map((e) => el('tr', {},
      el('td', {}, el('b', {}, e.name),
        e.favor != null ? el('div', { class: e.admire || e.favor >= 35 ? 'ok' : e.favor <= -35 ? 'bad' : 'muted' }, this.attitudeLabel(e.favor, e.admire)) : null,
        this.idCompare[e.spec.id] ? el('button', { style: { marginTop: '6px', fontSize: '12px', padding: '4px 8px' }, onclick: () => this.showIdCompare(e) }, 'Compare ID') : null),
      el('td', {}, e.results.length ? e.results.map((r) => el('div', { class: r.sev === 'ok' ? 'ok' : r.sev === 'minor' ? 'warn' : r.sev === 'major' ? 'bad' : 'muted' }, (r.sev === 'ok' ? '✔ ' : r.sev === 'info' ? '• ' : '✖ ') + r.text)) : el('span', { class: 'muted' }, '—')),
      el('td', { class: e.delta >= 0 ? 'ok' : 'bad' }, (e.delta >= 0 ? '+' : '') + e.delta)));
    const dayDelta = this.dayLog.reduce((a, e) => a + e.delta, 0);
    const majors = this.dayLog.reduce((a, e) => a + e.results.filter((r) => r.sev === 'major').length, 0);
    const content = el('div', { class: 'report' },
      el('p', {}, `Shift complete. Net credits today: `, el('b', { class: dayDelta >= 0 ? 'ok' : 'bad' }, String(dayDelta)), ` · Total: ${this.credits}`),
      majors ? el('p', { class: 'bad' }, `${majors} serious violation(s) recorded by Haven Security.`) : el('p', { class: 'ok' }, 'No serious violations. Good work, officer.'),
      el('table', {}, el('tr', {}, el('th', {}, 'Visitor / attitude'), el('th', {}, 'Findings'), el('th', {}, 'Credits')), rows),
      el('div', { class: 'row' }, this.dayOffDue() ? el('button', { class: 'primary', onclick: () => { m.close(); this.startDayOff(); } }, 'Take your day off in the Haven') : null,
        el('button', { class: this.dayOffDue() ? '' : 'primary', onclick: () => { m.close(); this.nextDay(); } }, this.dayOffDue() ? 'Skip the day off' : 'Begin next day'), el('button', { onclick: () => this.openShop() }, 'Buy upgrades…'), el('button', { onclick: () => { m.close(); this.app.toMenu(); } }, 'Save & quit to menu')));
    const m = this.ui.modal(content, { title: `End of Day ${this.day}`, closable: false });
    this.advanceTanks();
    this.dayOver = true;
    await this.save(this.day + 1);
    this.emit('dayEnded');
  }

  showIdCompare(entry) {
    const c = this.idCompare[entry.spec.id];
    if (!c) return;
    let uv = false;
    const mk = () => el('canvas', { width: 1024, height: 640, style: { width: '400px', borderRadius: '10px', boxShadow: '0 4px 14px #000' } });
    const left = mk(), right = mk();
    const paint = (cv, front, mask) => {
      const g = cv.getContext('2d');
      g.clearRect(0, 0, 1024, 640);
      if (!uv) { g.drawImage(front, 0, 0); return; }
      g.fillStyle = '#05010c'; g.fillRect(0, 0, 1024, 640);
      g.globalAlpha = 0.28; g.drawImage(front, 0, 0); g.globalAlpha = 1;
      const t = document.createElement('canvas'); t.width = 1024; t.height = 640;
      const tg = t.getContext('2d'); tg.drawImage(mask, 0, 0); tg.globalCompositeOperation = 'multiply'; tg.fillStyle = '#7dffb0'; tg.fillRect(0, 0, 1024, 640);
      g.globalCompositeOperation = 'lighter'; g.drawImage(t, 0, 0); g.globalCompositeOperation = 'source-over';
    };
    const draw = () => { paint(left, c.approved, c.approvedUV); paint(right, c.real, c.realUV); };
    draw();
    this.ui.modal(el('div', {},
      el('div', { style: { display: 'flex', gap: '18px' } },
        el('div', {}, el('h3', { class: 'bad' }, 'The card you approved'), left),
        el('div', {}, el('h3', { class: 'ok' }, 'What a genuine card would show'), right)),
      el('ul', {}, c.notes.map((n) => el('li', {}, n))),
      el('div', { class: 'row' }, el('button', { onclick: () => { uv = !uv; draw(); } }, 'Toggle UV view'))), { title: `ID review — ${entry.name}` });
  }

  advanceTanks({ covered = false } = {}) {
    this.tanks.forEach((t, i) => {
      if (!t) return;
      t.daysIn++;
      if ((t.checkedToday || covered) && t.level > 0) {
        // cots are slow, basic tanks faster, accelerated tanks full speed
        const kind = this.world.beds[i]?.kind || 'cot';
        const speed = kind === 'cot' ? 0.45 : this.lv.cure >= 11 ? 1 : 0.7;
        const per = (100 / Math.max(1, t.spec.cureDays)) * speed;
        t.level = Math.max(0, t.level - per * (0.9 + Math.random() * 0.25));
        if (t.level < 6) t.level = 0;
      }
    });
  }

  async nextDay() { await this.startDay(this.day + 1); }

  // Saved at the end of each day and after every visitor is dealt with (midDay holds the rest of the shift).
  async save(day = this.day, { midDay = false } = {}) {
    if (this.app.tutorial || this.noSave) return;
    const tank = (t) => (t ? { spec: t.spec, level: t.level, daysIn: t.daysIn, idStamp: t.idStamp, washer: t.run?.washer || [], burnedLoad: t.run?.burnedLoad || null, favor: t.run?.favor ?? 0, tankWorry: !!t.run?.tankWorry, checkedToday: midDay ? !!t.checkedToday : false } : null);
    const data = { version: 3, day, said: saidMemory.save(), built: builtMemory.save(), credits: this.credits, residents: this.residents, clothingPool: this.clothingPool, fitApprovals: this.fitApprovals, cases: this.cases, havenNews: this.havenNews, notebook: this.notebook, havenDay: this.havenDay, newsSeen: this.newsSeen, tanks: this.tanks.map(tank), premadeSeen: [...this.premadeSeen], upgrades: { ...this.owned } };
    if (midDay) {
      const ir = this.interro?.run;
      // a visitor still being processed is put back at the front of the line;
      // a released patient who hasn't been dealt with goes back into a tank, cured
      const r = this.run, logged = r && this.dayLog.some((e) => e.spec.id === r.spec.id && !r.released);
      const front = r && !r.released && !logged && r.phase !== 'interrogation' ? [r.spec] : [];
      if (r?.released && !r.disposed) {
        const i = data.tanks.findIndex((x) => !x);
        if (i >= 0) data.tanks[i] = { spec: r.spec, level: 0, daysIn: 0, idStamp: r.idStamp, washer: r.washer || [], burnedLoad: r.burnedLoad || null, favor: r.favor ?? 0, checkedToday: true };
      }
      data.midDay = {
        queue: [...front, ...this.queue], dayTotal: this.dayTotal, rainy: this.rainy,
        dayLog: this.dayLog.map((e) => ({ spec: e.spec, name: e.name, results: e.results, delta: e.delta, favor: e.favor, admire: e.admire })),
        interro: ir ? { spec: ir.spec, idStamp: ir.idStamp, favor: ir.favor ?? 0, washer: ir.washer || [], released: !!ir.released, clothesReturned: ir.clothesReturned !== false } : null,
      };
    }
    try { await storeSet('save', data); } catch (e) { console.warn('save failed', e); }
  }
  // called once a visitor has been dealt with
  autosave() {
    if (this.app.tutorial) return;
    clearTimeout(this._saveT);
    // after the shift report, saves belong to the next day
    this._saveT = setTimeout(() => (this.dayOver ? this.save(this.day + 1) : this.save(this.day, { midDay: true })), 400);
  }
  async load(data) {
    this.credits = data.credits || 0;
    saidMemory.load(data.said); builtMemory.load(data.built);
    this.premadeSeen = new Set(data.premadeSeen || []);
    this.residents = data.residents || [];
    this.clothingPool = data.clothingPool || {};
    this.fitApprovals = data.fitApprovals || {};
    this.cases = data.cases || []; this.havenNews = data.havenNews || []; this.notebook = data.notebook || []; this.havenDay = data.havenDay ?? null; this.newsSeen = data.newsSeen || 0;
    this.owned = { ...START_LEVELS, ...(data.upgrades || LEGACY_LEVELS) };
    this.tanks = (data.tanks || []).map((t) => (t ? { spec: t.spec, level: t.level, daysIn: t.daysIn, idStamp: t.idStamp, checkedToday: !!t.checkedToday, run: { spec: t.spec, washer: t.washer, found: [], fate: Object.fromEntries((t.burnedLoad || []).map((id) => [id, 'burn'])), burnedLoad: t.burnedLoad || null, lostLoad: !!t.burnedLoad?.length, idStamp: t.idStamp, favor: t.favor ?? 0, tankWorry: !!t.tankWorry } } : null));
    const md = data.midDay;
    if (md && (md.queue.length || md.interro)) await this.startDay(data.day || 1, { preset: md.queue, resume: md });
    else if (md) { this.dayLog = md.dayLog || []; this.day = data.day || 1; await this.startDay(this.day, { preset: [], resume: md }); }
    else await this.startDay(data.day || 1);
  }

  // a visitor who was waiting in interrogation when the game was saved
  async restoreInterro(info) {
    const spec = info.spec;
    const ch = await buildVisitorCharacter(spec, this.modelsById);
    const dressed = info.clothesReturned !== false;
    for (const it of ch.items.values()) if (!['underwear', 'fixed'].includes(it.category)) ch.setItemVisible(it.id, dressed && (info.washer || []).includes(it.id));
    ch.knownName = `${spec.card.first} ${spec.card.last}`;
    const run = { spec, ch, found: [], fate: {}, idStamp: info.idStamp, favor: info.favor, washer: info.washer || [], released: info.released, phase: 'interrogation', clothesReturned: dressed };
    ch.face.attitude = (run.favor ?? 0) / 100;
    this.scene.add(ch.root);
    const seat = PATHS.deconToInterro[PATHS.deconToInterro.length - 1];
    ch.root.position.set(seat.x, 0, seat.z);
    ch.root.rotation.y = Math.PI / 2; ch.turnTarget = Math.PI / 2;
    ch.animator.setPose('sit', true);
    ch.animator.handTargets = this.tableHands();
    ch.face.setBase({ sad: 0.4 });
    this.interro = { run, stage: 'waiting' };
  }

  // -------------------------------------------------------------- radiation
  // metal still on the visitor (in pockets of garments they wear): 0..1 by distance to the wand
  metalNear(p) {
    const run = this.run;
    if (!run?.ch || !['decon', 'hose', 'inspect', 'released'].includes(run.phase)) return 0;
    let best = 0;
    for (const [itemId, objs] of Object.entries(run.spec.pockets)) {
      const it = run.ch.items.get(itemId);
      if (!it || it.removed) continue;
      if (!objs.some((o) => !o.handled && METAL.has(o.type))) continue;
      const d = p.distanceTo(run.ch.boneWorld(it.anchor || 'chest'));
      best = Math.max(best, THREE.MathUtils.clamp(1 - (d - 0.08) / 0.45, 0, 1));
    }
    // a blade taped to the skin
    for (const e of run.ch.bodyExtras || []) if (e.kind === 'package' && !e.data.gone && METAL.has(e.data.type)) { const d = p.distanceTo(e.obj.getWorldPosition(new THREE.Vector3())); best = Math.max(best, THREE.MathUtils.clamp(1 - (d - 0.08) / 0.45, 0, 1)); }
    return best;
  }
  // X-ray gun: concealed objects show up as glowing shapes where the beam hits
  updateXray() {
    const run = this.run;
    if (this._xrayRun && this._xrayRun !== run) { for (const x of this._xrayRun.xray || []) this.scene.remove(x.mesh); this._xrayRun.xray = null; }
    this._xrayRun = run;
    const on = this.player.tool === 'detector' && this.lv.search >= 3 && run?.ch && ['decon', 'hose', 'inspect', 'released'].includes(run.phase);
    if (!on) { if (run?.xray) for (const o of run.xray) o.mesh.visible = false; return; }
    if (!run.xray) {
      run.xray = [];
      const mat = new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.85, depthTest: false });
      for (const [itemId, objs] of Object.entries(run.spec.pockets)) for (const o of objs) {
        const mesh = buildObject(o.type);
        mesh.traverse((m) => { if (m.isMesh) { m.material = mat; m.renderOrder = 20; } });
        mesh.scale.multiplyScalar(0.8);
        this.scene.add(mesh);
        run.xray.push({ mesh, itemId, o, off: new THREE.Vector3((Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.1, 0.06) });
      }
    }
    const cam = this.engine.camera.getWorldPosition(new THREE.Vector3()), fwd = this.player.forward();
    for (const x of run.xray) {
      const it = run.ch.items.get(x.itemId);
      if (!it || it.removed || x.o.handled) { x.mesh.visible = false; continue; }
      const p = run.ch.boneWorld(it.anchor || 'chest').add(x.off.clone().applyQuaternion(run.ch.root.quaternion));
      x.mesh.position.copy(p);
      x.mesh.rotation.y += 0.01;
      const to = p.clone().sub(cam);
      x.mesh.visible = to.length() < 3.5 && to.normalize().angleTo(fwd) < 0.11;
    }
  }

  // level 1 (basic counter) only reads right against a source; better counters read from a distance
  radiationAt(p, level = 2) {
    let r = 0;
    const k = level <= 1 ? 90 : 6;
    const add = (pos, strength) => { const d2 = p.distanceToSquared(pos); r += strength / (d2 * k + 0.15); };
    const run = this.run;
    const v = new THREE.Vector3();
    if (run?.ch) {
      for (const it of run.ch.items.values()) {
        if (run.spec.clothing[it.id] !== 'rad') continue;
        if (!it.removed) add(run.ch.boneWorld(it.anchor, v), 0.6);
        else if (this.player.carrying?.itemId === it.id) add(this.engine.camera.localToWorld(v.set(0, -0.3, -0.5)), 0.6);
        else if (run.fate[it.id] === 'wash') add(new THREE.Vector3(-5.5, 0.5, 12), 0.6);
      }
      if (run.spec.body.rad > 0 && !run.spec.cured) for (const b of ['chest', 'hips', 'head', 'leftLowerLeg', 'rightLowerArm']) add(run.ch.boneWorld(b, v), 0.07 * run.spec.body.rad);
    }
    this.tanks.forEach((t, i) => { const b = this.world.beds[i]; if (t && b && t.spec.body.rad > 0 && t.level > 0) add(b.pos.clone().setY(b.kind === 'tank' ? 1.2 : 0.8), 0.05 * t.spec.body.rad * t.level / 100); });
    return r;
  }

  // ------------------------------------------------------------ interaction
  setupHandlers() {
    const W = this.world.interact;
    const H = this.handlers = {};
    const reg = (id, label, action, range = 2.2) => { H[id] = { obj: W[id], label, action, range }; };
    // one button: call the next visitor, or (once they're at the window) send them to decontamination
    const deconReady = () => this.run?.phase === 'booth' && !this.busy;
    reg('callNext', () => (deconReady() ? 'Send visitor to decontamination' : this.run || this.busy ? null : this.interro ? 'Resolve the interrogation first' : this.queue.length ? 'Call next visitor' : 'End shift'),
      () => (deconReady() ? this.sendToDecon() : this.callNext()), 2.4);
    reg('stampApprove', () => (this.run?.phase === 'booth' && !this.run.idStamp ? 'Stamp ID: APPROVED' : null), () => this.stamp('APPROVED'));
    reg('stampFlag', () => (this.run?.phase === 'booth' && !this.run.idStamp ? 'Stamp ID: FLAG for questioning' : null), () => this.stamp('FLAGGED'));
    reg('intercom', () => (this.run?.phase === 'booth' ? 'Use intercom (question visitor)' : null), () => this.openIntercom());
    reg('rulebook', () => 'Read procedures', () => this.openRulebook());
    reg('shop', () => 'Supply terminal (buy equipment upgrades)', () => this.openShop());
    reg('washer', () => {
      if (this.player.carrying) return `Load ${this.player.carrying.name} into the washer`;
      if (this.run?.phase === 'inspect' && !this.run.clothesReturned) return 'Unload washer and return clothes';
      return null;
    }, () => (this.player.carrying ? this.depositCarried('wash') : this.returnClothes()));
    reg('laundry', () => (this.player.carrying ? null : this.laundryLoads().length ? 'Ward laundry rack (patients\' washed clothes)' : 'Ward laundry rack (empty)'), () => this.openLaundry(), 2.4);
    reg('incinerator', () => (this.player.carrying ? `Burn ${this.player.carrying.name}` : null), () => this.depositCarried('burn'));
    reg('hose', () => (this.lv.wash < 1 ? null : this.player.hasHose ? 'Put the hose back' : 'Take the hose'), () => this.toggleHose(), 2.4);
    reg('tub', () => (this.lv.wash !== 0 ? null : this.readyToWash() ? 'Run the bath (the visitor lies in the tub)' : 'Bathtub — strip and sort everything first'), () => this.runBath(), 2.6);
    reg('shower', () => (this.lv.wash < 2 ? null : this.readyToWash() ? 'Run the overhead shower (10 seconds)' : 'Shower valve — strip and sort everything first'), () => this.runShower(), 2.4);
    reg('uvSwitch', () => (this.lv.light < 4 ? null : this.world.uvMode ? 'Turn the room lights back on' : 'Switch the room to UV light'), () => this.toggleUvRoom(), 2.2);
    reg('terminal', () => (this.run && ['decon', 'hose', 'inspect', 'released'].includes(this.run.phase) ? 'Disposition terminal' : null), () => this.openTerminal());
    reg('interroConsole', () => (this.interro ? 'Review interrogation' : null), () => this.openInterrogation());
    this.reg = reg;
    this.registerBeds();
  }
  registerBeds() {
    if (!this.handlers) return;
    for (const k of Object.keys(this.handlers)) if (k.startsWith('bed')) delete this.handlers[k];
    this.world.beds.forEach((b, i) => this.reg('bed' + i, () => (this.tanks[i] ? `${this.bedName(i)} — ${this.tanks[i].spec.card.first} ${this.tanks[i].spec.card.last}` : `${this.bedName(i)} (empty)`), () => this.openTank(i), 2.6));
  }

  findHover() {
    if (!this.player.enabled) return null;
    const cam = this.engine.camera;
    const origin = cam.getWorldPosition(new THREE.Vector3());
    const dir = cam.getWorldDirection(new THREE.Vector3());
    this.raycaster.set(origin, dir);
    this.raycaster.far = 3;
    let best = null;
    const objs = [];
    for (const [id, h] of Object.entries(this.handlers)) if (h.obj) objs.push(h.obj);
    const hits = this.raycaster.intersectObjects(objs, false);
    for (const hit of hits) {
      const id = Object.keys(this.handlers).find((k) => this.handlers[k].obj === hit.object);
      const h = this.handlers[id];
      if (hit.distance > h.range) continue;
      const label = h.label();
      if (!label) continue;
      best = { distance: hit.distance, label, action: h.action, id };
      break;
    }
    // ID card on the desk
    const run = this.run;
    if (run?.cardMesh?.parent) {
      const hit = this.raycaster.intersectObject(run.cardMesh, false)[0];
      if (hit && hit.distance < 2.0 && (!best || hit.distance < best.distance + 0.3)) best = { distance: hit.distance, label: 'Examine ID card', action: () => this.openCard(), id: 'card' };
    }
    // visitor clothing / body
    if (run?.ch && ['decon', 'hose', 'inspect', 'released'].includes(run.phase) && this.player.pos.z > 9) {
      const px = this.ensureProxies();
      const hit = px?.raycast(origin, dir, 2.6);
      const xh = this.extraHover(run, origin, dir);
      if (xh && (!hit || xh.distance <= hit.distance + 0.03)) return xh;
      if (hit && (!best || hit.distance < best.distance)) {
        if (hit.data.kind === 'item' && run.phase === 'decon') {
          const it = run.ch.items.get(hit.data.itemId);
          best = { distance: hit.distance, label: `${it.name} — inspect / search / remove`, action: () => this.itemMenu(it.id), id: 'item:' + it.id, itemId: it.id };
        } else best = { distance: hit.distance, label: `${this.speakerName(run.ch)} <span class="muted">(${this.attitudeLabel(run.favor ?? 0, run.admire)})</span> — options · ${K('arms')} arms · ${K('turn')} turn`, action: () => this.visitorMenu(), id: 'visitor' };
      }
    }
    return best;
  }

  interact() {
    if (!this.hover?.action || this.busy) return;
    this.hover.action();
  }

  openRulebook() { this.emit('rulebookOpened'); openRulebook(this.ui); }

  onKey(e) {
    if (!this.active) return;
    const top = this.ui.topModal;
    // a quick-choice prompt answers to its own keys and otherwise lets play go on
    if (!top && this.ui.choicePrompt?.keys?.(e) === true) return;
    if (top) {
      if (e.code === 'Escape') { e.preventDefault(); this.ui.closeTop(); }
      else top.keys?.(e);
      if (e.code === 'Tab') e.preventDefault();
      return;
    }
    if (this.paused) return;
    const tk = this.ui.tutorialKeys?.[e.code === 'NumpadEnter' ? 'Enter' : e.code];
    if (tk) { e.preventDefault(); tk(); return; }
    const c = e.code;
    if (c === KB.interact) this.interact();
    else if (c === KB.manual) { e.preventDefault(); this.openRulebook(); }
    else if (c === KB.idcard && this.run?.cardFront) this.openCard();
    else if (c === KB.turn) this.visitorCommand('turn');
    else if (c === KB.arms) this.visitorCommand('arms');
    else if ([KB.tool1, KB.tool2, KB.tool3, KB.tool4, KB.tool5, KB.tool6].includes(c)) {
      const id = ['hand', 'flashlight', 'uv', 'geiger', 'hose', 'detector'][[KB.tool1, KB.tool2, KB.tool3, KB.tool4, KB.tool5, KB.tool6].indexOf(c)];
      if (!this.player.setTool(id)) {
        if (!this.player.owns(id)) this.ui.toast({ uv: 'You have no UV light yet — buy one at the supply terminal.', geiger: 'You have no radiation detector yet — buy one at the supply terminal.', hose: this.lv.wash < 1 ? 'There is no hose yet — visitors wash in the bathtub.' : '', detector: 'You have no metal detector yet — buy one at the supply terminal.' }[id] || 'Not available.', 'warn');
        else if (id === 'hose') this.ui.toast('Take the hose from the reel in the washroom.');
      }
      else this.emit('tool', id);
    }
  }

  onModalChange() {
    const open = this.ui.modalOpen;
    this.player.enabled = !open && !this.paused;
    clearTimeout(this._relock);
    if (open) { this.player.unlock(); return; }
    // closing one panel often opens another (e.g. Search -> found item): wait a moment
    this._relock = setTimeout(() => { if (!this.ui.modalOpen && !this.paused && this.active) this.player.lock(); }, 120);
  }

  onPointerLockChange() {
    if (!this.active) return;
    if (!this.player.locked && !this.ui.modalOpen && !this.paused) this.app.pause();
    if (this.player.locked && (this.ui.modalOpen || this.paused)) { this.player.unlock(); return; }
    if (this.player.locked) this.player.enabled = true;
  }

  // ------------------------------------------------------------------ frame
  update(dt) {
    if (!this.active) return;
    this.player.update(dt);
    this.moments.update(dt);
    // characters (deduplicated: someone can be both walking and the current visitor)
    const set = new Set();
    if (this.run?.ch) set.add(this.run.ch);
    if (this.interro?.run.ch) set.add(this.interro.run.ch);
    for (const t of this.tanks) if (t?.ch) set.add(t.ch);
    for (const w of this.walkers) set.add(w);
    for (const w of this.leaving) set.add(w);
    const chars = [...set];
    // ward patients outside the view are neither drawn nor animated (skinned meshes skip the
    // renderer's own culling); everyone else is always live
    const cam = this.engine.camera;
    cam.updateMatrixWorld();
    this._frustum = this._frustum || new THREE.Frustum();
    this._projM = this._projM || new THREE.Matrix4();
    this._frustum.setFromProjectionMatrix(this._projM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this._sphere = this._sphere || new THREE.Sphere();
    for (const t of this.tanks) {
      const ch = t?.ch;
      if (!ch || t.arriving || this.walkers.has(ch)) continue;
      this._sphere.center.copy(ch.root.position).y += 0.4; this._sphere.radius = 1.3;
      ch.root.visible = this._frustum.intersectsSphere(this._sphere);
    }
    this.world.update(dt, this.player.pos, chars.filter((c) => c.walk || c.glide || c === this.run?.ch).map((c) => c.root.position));
    for (const ch of chars) {
      if (ch.glide) ch.glide(dt);
      this.updateWalk(ch, dt);
      if (ch.turnTarget != null && !ch.walk) {
        let diff = ch.turnTarget - ch.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ch.root.rotation.y += diff * Math.min(1, dt * 3);
      }
      // patients and bathers doze, fidget or stay alert by personality
      if (!ch.glide && (ch === this.run?.ch ? this.run.inBath : this.tanks.some((t) => t?.ch === ch && !t.arriving))) restingUpdate(ch, dt);
      // only animate distant tank patients at a low rate
      const far = !ch.root.visible || this.player.pos.distanceTo(ch.root.position) > 12;
      ch._acc = (ch._acc || 0) + dt;
      if (!far || ch._acc > (ch.root.visible ? 0.2 : 1)) { ch.update(Math.min(ch._acc, 0.25)); ch._acc = 0; }
    }
    const run = this.run;
    if (run?.ch) {
      const ch = run.ch;
      if (run.lastFaceHit && performance.now() - run.lastFaceHit > 900) { ch.face.eyesClosed = 0; run.lastFaceHit = 0; }
      if (ch.animator.shiver > 0 && !this.player.spraying) ch.animator.shiver = Math.max(run.phase === 'hose' ? 0.3 : 0, ch.animator.shiver - dt * 0.2);
      ch.face.squint = this.player.spraying && run.phase === 'hose' ? 0.6 : 0;
      // flashlight in the eyes: pupils constrict quickly, re-dilate slowly
      let lit = 0;
      if (this.player.tool === 'flashlight' && !ch.face.eyesClosed) {
        const cam = this.engine.camera.getWorldPosition(new THREE.Vector3());
        const head = ch.boneWorld('head').add(new THREE.Vector3(0, 0.06 * (ch.look.scale || 1), 0));
        const to = head.sub(cam);
        const dist = to.length();
        const ang = to.normalize().angleTo(this.player.forward());
        // the light only reaches the eyes if it comes from in front of the face
        const faceDir = new THREE.Vector3(0, 0, 1).applyQuaternion(ch.bone('head').getWorldQuaternion(new THREE.Quaternion()));
        const frontal = THREE.MathUtils.clamp((faceDir.dot(to.clone().negate()) - 0.25) / 0.4, 0, 1);
        // a pen light only reaches the pupils from very close; a flashlight works across the room
        if (this.lv.light < 1) { if (dist < 1.5) lit = THREE.MathUtils.clamp(1 - (ang - 0.04) / 0.1, 0, 1) * THREE.MathUtils.clamp(1.9 - dist, 0.4, 1) * frontal; }
        else if (dist < 4.5) lit = THREE.MathUtils.clamp(1 - (ang - 0.06) / 0.22, 0, 1) * THREE.MathUtils.clamp(1.6 - dist / 3, 0.3, 1) * frontal;
      }
      // early infection: the pupils stay wide open no matter how bright the light
      const fixedPupils = run.spec.problems.includes('fixedPupils') && !run.spec.cured;
      ch._pupil = fixedPupils ? damp(ch._pupil ?? 1.12, 1.12, 2, dt) : damp(ch._pupil ?? 1, 1 - 0.5 * lit, lit > (1 - (ch._pupil ?? 1)) * 2 ? 9 : 1.2, dt);
      ch.setPupil(ch._pupil);
      if (lit > 0.3) { ch.face.squint = Math.max(ch.face.squint, 0.35 + lit * 0.4); if (!run._flinched) { run._flinched = true; run.lightHits = (run.lightHits || 0) + 1; if (run.lightHits >= 4) { run.lightHits = 0; this.moments.frustrated(ch, 'light'); } ch.face.flash('angry', 0.35, 1.2); ch.animator.play(Math.random() < 0.3 ? 'flinch' : 'flinchHead'); this.favor(run, -3); if (Math.random() < 0.4) this.react('flashlight', null, 0, run, { interrupt: true }); } }
      else if (lit === 0) run._flinched = false;
    }
    this.updateXray();
    // sweat, fear and the rest; then drips from anyone wet nearby
    // the desk button shows what pressing it will do
    const mb = this.world.mainButton;
    if (mb) {
      const mode = this.run?.phase === 'booth' ? 'decon' : !this.run && !this.busy && !this.interro ? 'next' : 'idle';
      if (mb.userData.mode !== mode) {
        mb.userData.mode = mode;
        const c = mode === 'decon' ? 0x2a6fd6 : mode === 'next' ? 0x2a9d3a : 0x3a4048;
        mb.material.color.setHex(c); mb.material.emissive.setHex(c); mb.material.emissiveIntensity = mode === 'idle' ? 0.08 : 0.6;
      }
    }
    // picking and spraying follow the pose: re-bake once the limbs have moved (folded arms,
    // covering up, a fidget, an emotional moment) rather than keeping an old snapshot
    if (run?.proxies && run.ch && !run.proxies.baking && ['decon', 'hose', 'inspect', 'released'].includes(run.phase)) {
      run.pxT = (run.pxT || 0) + dt;
      if (run.pxT > 0.8) { run.pxT = 0; if (run.proxies.drift() > 0.05) run.proxies.bakeAsync(); }
    }
    if (run?.ch) { this.updateBody(run, dt); this.updateExtras(run); this.watchUnderwear(run, dt); this.watchExposure(run, dt); if (['decon', 'hose', 'inspect'].includes(run.phase) && !run.inBath && !run.washing) { this.moments.fearCheck(run); this.ambientMoments(run, dt); } }
    if (this.interro?.run?.ch && this.interro.run !== run) this.updateBody(this.interro.run, dt);
    for (const ch of chars) if (ch.root.visible && this.player.pos.distanceTo(ch.root.position) < 12) emitDrips(ch, this.drips, dt);
    this.drips.update(dt);
    // idle chatter: talkative visitors fill silences (only when the officer is close enough to hear)
    if (run?.ch && ['booth', 'decon', 'inspect', 'released'].includes(run.phase) && !run.washing) {
      const P = personalityOf(run.spec);
      run.quietT = (run.quietT || 0) + dt;
      if (run.ch.face.time < run.ch.face.talkUntil || this.ui.modalOpen) run.quietT = 0;
      const near = this.player.pos.distanceTo(run.ch.root.position) < 6;
      if (near && run.quietT > 14 && Math.random() < dt * (P.chatter || 0.2) * 0.1) {
        run.quietT = 0;
        const l = this.gate('chatter', run, 1) || this.pickLine(IDLE_CHATTER, run, 'chatter');
        if (l && !/^\.+$/.test(l)) this.say(run.ch, l);
      }
    }
    // hover + prompt
    this._hoverAcc = (this._hoverAcc || 0) + dt;
    if (this._hoverAcc > 0.08) {
      this._hoverAcc = 0;
      const prev = this.hover;
      this.hover = this.findHover();

      const docked = !!this.hover && (this.hover.id === 'visitor' || String(this.hover.id).startsWith('item:'));
      if (prev?.id !== this.hover?.id || prev?.label !== this.hover?.label) this.ui.prompt(this.hover ? (this.hover.action ? `<kbd>E</kbd> ${this.hover.label}` : this.hover.label) : '', docked);
    }
    if (this.player.mouse.left && this.player.tool === 'hand' && this.player.enabled && !this._clickLatch) { this._clickLatch = true; this.interact(); }
    if (!this.player.mouse.left) this._clickLatch = false;
    this.ui.toolbar(this.player);
    if (this.world.raining || this._rainOn) { this._rainOn = this.world.raining; audio.loop('rain', this.world.raining, { freq: 1600, q: 0.3, gain: 0.015 + this.world.doors.outer.open * 0.05, bus: 'ambience', type: 'lowpass' }); }
    this.ui.reticle(this.player.tool === 'hose' && !this.player.carrying ? 'hose' : null);
    // tank screens pulse
    this.world.beds.forEach((b, i) => { b.screen.material.emissiveIntensity = this.tanks[i] ? (this.tanks[i].checkedToday ? 0.6 : 0.3 + 0.3 * Math.sin(performance.now() * 0.006)) : 0.05; });
    // tutorial movement event
    if (!this._lastPos) this._lastPos = this.player.pos.clone();
    this._moved = (this._moved || 0) + this.player.pos.distanceTo(this._lastPos);
    this._lastPos.copy(this.player.pos);
    if (this._moved > 3 && !this._movedEmitted) { this._movedEmitted = true; this.emit('moved'); }
    if (this.player.pos.z > 10 && !this._inWash) { this._inWash = true; this.emit('enteredWashroom'); }
    if (this.player.pos.z < 9) this._inWash = false;
    if (this.player.pos.x > 7 && !this._inLab) { this._inLab = true; this.emit('enteredLab'); }
    if (this.player.pos.x < 6) this._inLab = false;
  }
}
