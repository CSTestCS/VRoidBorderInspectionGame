// Application entry: loading, menus, settings, and switching between modes.
import { DIALOGS, dk, setDk, setDialogKeys, getDialogKeys, dpad, setDpad, setDialogPad, getDialogPad } from './dialogKeys.js';
import { Engine } from './engine.js';
import { UI } from './ui.js';
import { el, $, sleep } from './util.js';
import { listAllModels, storeGet, storeSet, quit, isNative, toggleFullscreen } from './platform.js';
import { initUnderwear } from './vrm/underwear.js';
import { loadVRM } from './vrm/loader.js';
import { prepareModel } from './vrm/character.js';
import { GLOBAL_UNIFORMS } from './vrm/materials.js';
import { loadWalkClips } from './vrm/pose.js';
import { resolveConfig } from './vrm/modelConfig.js';
import { Game } from './game.js';
import { Tutorial, makeTutorialVisitor } from './tutorial.js';
import { Workshop } from './workshop.js';
import { CharacterCreator, loadPremades, loadCustomColors } from './creator.js';
import { UnderwearStudio } from './underwearStudio.js';
import { loadPron } from './pron.js';
import { setVoiceBaseChance } from './voice.js';
import { MAX_LEVELS } from './upgrades.js';
import { openPronunciation } from './pronEditor.js';
import { openRulebook } from './rulebook.js';
import { audio } from './audio.js';
import { ACTIONS, keys as KB, setKeys, keyName } from './keys.js';
import { GamepadInput, PAD_ACTIONS, pad, setPad, padName } from './gamepad.js';

class App {
  constructor() {
    this.ui = new UI();
    this.configs = {};
    this.models = [];
    this.game = null;
    this.tutorial = null;
    this.settings = { quality: 'high', sensitivity: 1, invertY: false, volume: 0.8, sfx: 1, voice: 1, water: 0.7, ambience: 0.8, voiceMode: 'speech', keys: {}, crouchMode: 'toggle', zoomMode: 'toggle', blush: 1, crossFit: false, voiceBases: 0.25 };
  }

  loading(text, frac) {
    $('#loading').classList.remove('hidden');
    $('#loading-text').textContent = text;
    if (frac != null) $('#loading-bar').style.width = Math.round(frac * 100) + '%';
  }
  doneLoading() { $('#loading').classList.add('hidden'); }

  async boot() {
    this.loading('Starting…', 0.02);
    this.settings = { ...this.settings, ...((await storeGet('settings')) || {}) };
    setKeys(this.settings.keys);
    setDialogKeys(this.settings.dialogKeys);
    setDialogPad(this.settings.dialogPad);
    this.applyUiScale();
    setPad(this.settings.pad);
    this.gamepad = new GamepadInput(this);
    this.gamepad.lookSpeed = this.settings.padLook ?? 2.6;
    GLOBAL_UNIFORMS.hvBlushGain.value = this.settings.blush ?? 1;
    audio.voiceMode = this.settings.voiceMode;
    setVoiceBaseChance(this.settings.voiceBases ?? 0.25);
    audio.setVolume(this.settings.volume);
    audio.setLevels({ sfx: this.settings.sfx, voice: this.settings.voice, water: this.settings.water, ambience: this.settings.ambience });
    this.engine = new Engine($('#viewport'), { quality: this.settings.quality });
    this.loading('Loading underwear catalogue…', 0.05);
    await initUnderwear();
    try { this.builtinDefaults = await (await fetch('../assets/models/builtin-config.json')).json(); } catch { this.builtinDefaults = {}; }
    await loadWalkClips();
    this.premades = await loadPremades();
    await loadCustomColors();
    await loadPron();
    this.configs = (await storeGet('modelConfigs')) || {};
    await this.loadModels();
    this.doneLoading();
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !this.game && this.ui.modalOpen) this.ui.closeTop(); });
    document.addEventListener('mousedown', () => audio.ensure(), { once: true });
    this.toMenu();
  }

  async loadModels() {
    const entries = await listAllModels();
    this.models = [];
    let i = 0;
    for (const entry of entries) {
      this.loading(`Analysing model: ${entry.name}`, 0.1 + 0.85 * (i++ / entries.length));
      try {
        const pre = await loadVRM(entry);
        pre.vrm.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
        const saved = this.configs[entry.id] || (entry.builtin ? this.builtinDefaults[entry.id] : null);
        const cfg = resolveConfig(entry, pre.analysis, saved);
        prepareModel(pre, cfg);
        this.models.push({ entry, cfg, height: pre.analysis.height });
      } catch (e) {
        console.error('Model failed', entry, e);
        this.ui.toast(`Could not load model ${entry.name}: ${e.message}`, 'bad', 8);
      }
    }
    this.modelsChanged = false;
  }

  activeModels() { return this.models.filter((m) => m.cfg.enabled !== false); }

  async toMenu() {
    this.stopGame();
    this.workshop = null;
    this.ui.showHUD(false);
    this.ui.closeAll();
    if (this.modelsChanged) { await this.loadModels(); this.doneLoading(); }
    const save = await storeGet('save');
    const btns = el('div', { class: 'menu' },
      save ? el('button', { class: 'primary', onclick: () => this.startGame({ save }) }, `Continue (Day ${save.day})`) : null,
      el('button', { class: save ? '' : 'primary', onclick: () => this.newGame(!!save) }, 'New Game'),
      save?.residents?.some((r) => !r.gone) ? el('button', { onclick: () => this.gameNightSetup(save) }, 'Games Night') : null,
      el('button', { onclick: () => this.openWorkshop() }, 'Model Workshop (import .vrm)'),
      el('button', { onclick: () => this.openCreator() }, 'Premade Characters'),
      el('button', { onclick: () => this.openUnderwear() }, 'Underwear Studio'),
      el('button', { onclick: () => openPronunciation(this.ui) }, 'Pronunciation & Emphasis'),
      el('button', { onclick: () => openRulebook(this.ui) }, 'Procedures Manual'),
      el('button', { onclick: () => this.openSettings() }, 'Settings'),
      isNative ? el('button', { onclick: () => quit() }, 'Quit') : null);
    const screen = el('div', { class: 'screen' }, el('div', {},
      el('div', { class: 'logo' }, 'HAVEN', el('span', {}, 'CHECKPOINT')),
      el('div', { style: { display: 'flex', justifyContent: 'center' } }, btns),
      el('div', { class: 'menu-foot' }, `${this.activeModels().length} visitor model(s) active · Identify. Strip. Decontaminate. Inspect. Decide.`)));
    this.ui.screen(screen);
  }

  // Games Night: pick who comes along from the save (their feelings carry over; nothing is saved)
  gameNightSetup(save) {
    const jailed = new Set((save.residents || []).filter((r) => r.jail && !r.jail.released && !r.jail.out).map((r) => r.id));
    const list = (save.residents || []).filter((r) => !r.gone && !(r.away > save.day) && !jailed.has(r.id));
    if (!list.length) { this.ui.toast('None of your residents are free tonight.', 'warn'); return; }
    const on = new Set();
    const warmth = (r) => (r.favor ?? 0) + (r.affection || 0) * 2;
    list.sort((a, b) => warmth(b) - warmth(a));
    const count = el('span', { class: 'muted' }, '0 / 5');
    const go = el('button', { class: 'primary', disabled: true, onclick: () => { m.close(); this.startGameNight(save, [...on]); } }, 'Start Games Night');
    const rows = list.map((r) => {
      const cb = el('input', { type: 'checkbox', onchange: (e) => {
        if (e.target.checked && on.size >= 5) { e.target.checked = false; return; }
        e.target.checked ? on.add(r.id) : on.delete(r.id);
        count.textContent = `${on.size} / 5`; go.disabled = !on.size;
      } });
      const w = warmth(r), feel = r.admire || w >= 45 ? 'fond of you' : w <= -35 ? 'cold toward you' : 'neutral';
      return el('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, cb, el('span', {}, `${r.spec.card.first} ${r.spec.card.last}`), el('span', { class: 'muted' }, `(${feel})`));
    });
    const m = this.ui.modal(el('div', { class: 'col', style: { width: '380px' } },
      el('p', {}, 'An evening at the Library\'s tables with residents from your game: cards, dice and board games. Pick up to five to invite.'),
      el('p', { class: 'muted' }, 'They remember you and each other as they do in your game, but nothing tonight changes how anyone feels, and nothing is saved.'),
      el('div', { class: 'col', style: { maxHeight: '45vh', overflow: 'auto' } }, ...rows),
      el('div', { class: 'row' }, go, count)), { title: 'Games Night' });
  }

  async startGameNight(save, ids) {
    this.ui.screen(null);
    this.loading('Setting out the games…', 0.3);
    await sleep(30);
    const data = JSON.parse(JSON.stringify(save)); // a copy: nothing tonight touches the save
    this.game = new Game(this);
    this.game.models = this.activeModels();
    this.game.modelsById = Object.fromEntries(this.models.map((m) => [m.entry.id, m]));
    await this.game.init();
    const g = this.game;
    g.noSave = true;
    g.day = data.day || 1;
    g.residents = data.residents || [];
    g.cases = data.cases || []; g.havenNews = data.havenNews || []; g.notebook = data.notebook || [];
    g.clothingPool = data.clothingPool || {}; g.fitApprovals = data.fitApprovals || {};
    this.ui.showHUD(true);
    this.doneLoading();
    this.engine.start();
    const chosen = ids.map((id) => g.residents.find((r) => r.id === id)).filter(Boolean);
    await g.startGameNight(chosen);
    if (this.game === g) this.toMenu();
  }

  async newGame(hasSave) {
    if (!this.activeModels().length) { this.ui.toast('No visitor models are enabled. Open the Model Workshop.', 'bad'); return; }
    if (hasSave && !(await this.ui.confirm('New game', 'Start a new game? Your saved progress will be overwritten.', 'Start new game'))) return;
    const m = this.ui.modal(el('div', {},
      el('p', {}, 'The tutorial walks you through one complete visitor: ID check, clothing, contraband, washing, body inspection, tanks and interrogation. It takes about 10 minutes.'),
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: () => { m.close(); this.startGame({ tutorial: true }); } }, 'Play tutorial'),
        el('button', { onclick: () => { m.close(); this.startGame({ tutorial: false }); } }, 'Skip tutorial'))), { title: 'Tutorial' });
  }

  async startGame({ tutorial = false, save = null } = {}) {
    this.ui.screen(null);
    this.loading('Preparing the checkpoint…', 0.3);
    await sleep(30);
    this.game = new Game(this);
    this.game.models = this.activeModels();
    this.game.modelsById = Object.fromEntries(this.models.map((m) => [m.entry.id, m]));
    await this.game.init();
    this.ui.showHUD(true);
    if (save) await this.game.load(save);
    else if (tutorial) {
      await storeSet('save', null);
      // training uses the full equipment; the real job starts with the basic kit
      this.game.owned = { ...MAX_LEVELS };
      await this.game.startDay(1, { preset: [makeTutorialVisitor(this.activeModels())] });
      this.game.ui.dayInfo('<b>TRAINING SHIFT</b>');
      this.tutorial = new Tutorial(this.game, (choice) => {
        this.tutorial = null;
        this.game.resetForNewGame();
        if (choice === 'day1') this.game.startDay(1);
        else { this.game.save(1); this.toMenu(); }
      });
    } else {
      await storeSet('save', null);
      await this.game.startDay(1);
    }
    this.doneLoading();
    this.engine.start();
    this.ui.toast('Click to look around. Tab = procedures manual.', '', 6);
  }

  stopGame() {
    this.tutorial?.destroy();
    this.tutorial = null;
    if (this.game) { this.game.destroy(); this.game = null; }
    this.paused = false;
    this.engine?.stop();
    this.ui.screen(null);
  }

  pause() {
    if (!this.game || this.paused) return;
    this.paused = true;
    this.game.paused = true;
    this.game.player.enabled = false;
    const resume = () => { this.paused = false; this.game.paused = false; this.ui.screen(null); const acting = this.game.haven?.inScene; this.game.player.enabled = !acting; if (!acting) this.game.player.lock(); };
    const screen = el('div', { class: 'screen', style: { background: 'rgba(0,0,0,.6)' } }, el('div', {},
      el('div', { class: 'logo', style: { fontSize: '40px' } }, 'PAUSED'),
      el('div', { class: 'menu' },
        el('button', { class: 'primary', onclick: resume }, 'Resume'),
        el('button', { onclick: () => openRulebook(this.ui) }, 'Procedures Manual'),
        el('button', { onclick: () => this.openSettings() }, 'Settings'),
        el('button', { onclick: async () => { if (await this.ui.confirm('Quit to menu', 'The game saves after every visitor you finish and at the end of each day. A visitor still being processed will be lost.', 'Quit')) this.toMenu(); } }, 'Quit to main menu'))));
    screen.addEventListener('keydown', (e) => { if (e.code === 'Escape') resume(); });
    this.ui.screen(screen);
    this._pauseKey = (e) => { if (e.code === 'Escape' && this.paused && !this.ui.modalOpen) { resume(); window.removeEventListener('keydown', this._pauseKey); } };
    setTimeout(() => window.addEventListener('keydown', this._pauseKey), 200);
  }

  applyUiScale() { document.documentElement.style.setProperty('--ui-scale', String(this.settings.uiScale ?? 1)); }

  openSettings() {
    const s = this.settings;
    const save = async () => {
      await storeSet('settings', s);
      audio.setVolume(s.volume);
      audio.voiceMode = s.voiceMode;
      audio.setLevels({ sfx: s.sfx, voice: s.voice, water: s.water, ambience: s.ambience });
      if (this.game) { this.game.player.sensitivity = s.sensitivity; this.game.player.invertY = s.invertY; this.game.player.crouchToggle = s.crouchMode !== 'hold'; this.game.player.zoomToggle = s.zoomMode !== 'hold'; this.game.player.baseFov = s.fov ?? 70; }
    };
    const row = (label, input) => el('div', { class: 'ws-field', style: { gridTemplateColumns: '170px 1fr' } }, el('label', {}, label), input);
    const m = this.ui.modal(el('div', { style: { width: '460px' } },
      row('Graphics quality', el('select', { onchange: (e) => { s.quality = e.target.value; this.engine.settings.quality = s.quality; this.engine.applyQuality(); save(); } },
        ['low', 'medium', 'high'].map((q) => el('option', { value: q, selected: s.quality === q }, q)))),
      row('Field of view', (() => {
        const out = el('span', { class: 'muted', style: { marginLeft: '8px', minWidth: '44px', display: 'inline-block' } }, `${s.fov ?? 70}°`);
        const inp = el('input', { type: 'range', min: 50, max: 110, step: 1, value: s.fov ?? 70, oninput: (e) => { s.fov = Number(e.target.value); out.textContent = `${s.fov}°`; save(); } });
        return el('div', { style: { display: 'flex', alignItems: 'center' } }, inp, out);
      })()),
      row('Interface size', (() => {
        const out = el('span', { class: 'muted', style: { marginLeft: '8px', minWidth: '44px', display: 'inline-block' } }, `${Math.round((s.uiScale ?? 1) * 100)}%`);
        // applied when the slider is let go, so the slider doesn't move under the pointer while dragging
        const inp = el('input', { type: 'range', min: 0.7, max: 1.6, step: 0.05, value: s.uiScale ?? 1,
          oninput: (e) => { out.textContent = `${Math.round(Number(e.target.value) * 100)}%`; },
          onchange: (e) => { s.uiScale = Number(e.target.value); this.applyUiScale(); save(); } });
        return el('div', { style: { display: 'flex', alignItems: 'center' } }, inp, out);
      })()),
      row('Mouse sensitivity', el('input', { type: 'range', min: 0.2, max: 3, step: 0.05, value: s.sensitivity, oninput: (e) => { s.sensitivity = Number(e.target.value); save(); } })),
      row('Blush intensity', (() => {
        // curved: fine steps around normal, up to 40x at the far end
        const out = el('span', { class: 'muted', style: { marginLeft: '8px', minWidth: '44px', display: 'inline-block' } });
        const show = () => { out.textContent = (s.blush ?? 1).toFixed(s.blush < 10 ? 2 : 0) + '×'; };
        const inp = el('input', { type: 'range', min: 0, max: 1, step: 0.005, value: Math.sqrt((s.blush ?? 1) / 40), oninput: (e) => { s.blush = 40 * Number(e.target.value) ** 2; GLOBAL_UNIFORMS.hvBlushGain.value = s.blush; show(); save(); } });
        show();
        return el('div', { style: { display: 'flex', alignItems: 'center' } }, inp, out);
      })()),
      row('Cross-model clothing', el('label', { title: 'Experimental. At the Haven tailor, residents can try on garments from other models\' wardrobes, fitted to their body. You judge each fit; only fits you approve can be bought, and bought ones can turn up on new visitors.' },
        el('input', { type: 'checkbox', checked: !!s.crossFit, onchange: (e) => { s.crossFit = e.target.checked; save(); } }), el('span', { class: 'muted', style: { marginLeft: '6px' } }, 'Experimental: Haven tailor can fit other models\' clothes'))),
      row('Invert mouse Y', el('input', { type: 'checkbox', checked: s.invertY, onchange: (e) => { s.invertY = e.target.checked; save(); } })),
      row('Master volume', el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.volume, oninput: (e) => { s.volume = Number(e.target.value); save(); } })),
      row('Effects', el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.sfx, oninput: (e) => { s.sfx = Number(e.target.value); save(); } })),
      row('Voices', el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.voice, oninput: (e) => { s.voice = Number(e.target.value); save(); } })),
      row('Water / hose', el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.water, oninput: (e) => { s.water = Number(e.target.value); save(); } })),
      row('Ambience', el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s.ambience, oninput: (e) => { s.ambience = Number(e.target.value); save(); } })),
      row('Visitor voices', el('select', { onchange: (e) => { s.voiceMode = e.target.value; save(); } },
        el('option', { value: 'speech', selected: s.voiceMode === 'speech' }, 'Speak the lines'),
        el('option', { value: 'babble', selected: s.voiceMode === 'babble' }, 'Gibberish babble'))),
      row('Recorded voice bases', el('select', { title: 'Voice bases are the sound of recorded speakers, used as the starting layer of a synthesized voice. Characters you make can always pick one; this is how often random visitors start from one.', onchange: (e) => { s.voiceBases = Number(e.target.value); setVoiceBaseChance(s.voiceBases); save(); } },
        ...[[0, 'Random visitors: never'], [0.25, 'Random visitors: sometimes'], [0.5, 'Random visitors: often'], [1, 'Random visitors: always']].map(([v, t]) => el('option', { value: v, selected: (s.voiceBases ?? 0.25) === v }, t)))),
      row('Pronunciation', el('button', { onclick: () => openPronunciation(this.ui) }, 'Words & emphasis…')),
      row('Crouch', el('select', { onchange: (e) => { s.crouchMode = e.target.value; save(); } }, el('option', { value: 'toggle', selected: s.crouchMode !== 'hold' }, 'Toggle'), el('option', { value: 'hold', selected: s.crouchMode === 'hold' }, 'Hold'))),
      row('Zoom', el('select', { onchange: (e) => { s.zoomMode = e.target.value; save(); } }, el('option', { value: 'toggle', selected: s.zoomMode !== 'hold' }, 'Toggle'), el('option', { value: 'hold', selected: s.zoomMode === 'hold' }, 'Hold'))),
      row('Controls', el('button', { onclick: () => this.openControls() }, 'Keyboard & gamepad bindings…')),
      row('Controller', (() => {
        // live status: which controllers the game can see and the last input read from them
        const out = el('span', { class: 'muted', style: { fontSize: '13px' } });
        const show = () => {
          if (out.isConnected) out._seen = true;
          else if (out._seen) { clearInterval(t); return; }
          const g = this.gamepad;
          out.textContent = g.names.length ? `${g.names.join(', ')}${g.lastInput ? ` · last input: ${g.lastInput}` : ''}` : 'None detected. Connect it, then press any button on it (controllers stay hidden until a button is pressed).';
        };
        const t = setInterval(show, 250);
        show();
        return out;
      })()),
      row('Gamepad look speed', el('input', { type: 'range', min: 0.8, max: 5, step: 0.1, value: s.padLook ?? 2.6, oninput: (e) => { s.padLook = Number(e.target.value); this.gamepad.lookSpeed = s.padLook; save(); } })),
      row('Fullscreen', el('button', { onclick: () => toggleFullscreen() }, 'Toggle (F11)')),
      el('div', { class: 'row' }, el('button', { onclick: () => m.close() }, 'Close'))), { title: 'Settings' });
  }

  openControls() {
    const s = this.settings;
    let waiting = null;
    const list = el('div');
    let padWaiting = null;
    const savePad = () => { s.pad = { ...pad }; storeSet('settings', s); };
    const draw = () => {
      list.innerHTML = '';
      list.append(el('div', { class: 'ws-field', style: { gridTemplateColumns: '220px 120px 120px' } }, el('label', {}, ''), el('b', {}, 'Keyboard'), el('b', {}, 'Gamepad')));
      const ids = [...new Set([...ACTIONS.map(([id]) => id), ...PAD_ACTIONS.map(([id]) => id)])];
      for (const id of ids) {
        const label = ACTIONS.find((a) => a[0] === id)?.[1] || PAD_ACTIONS.find((a) => a[0] === id)[1];
        const hasKey = ACTIONS.some((a) => a[0] === id), hasPad = PAD_ACTIONS.some((a) => a[0] === id);
        const kb = hasKey ? el('button', { style: { minWidth: '110px' }, onclick: () => { waiting = id; padWaiting = null; draw(); } }, waiting === id ? 'Press a key…' : keyName(KB[id])) : el('span', { class: 'muted' }, 'mouse');
        const pb = hasPad ? el('button', { style: { minWidth: '110px' }, onclick: () => {
          padWaiting = id; waiting = null; draw();
          this.gamepad.capture = (b) => {
            // one action per button: whatever had it gives it up
            for (const [o, v] of Object.entries(pad)) if (v === b && o !== id) pad[o] = null;
            pad[id] = b; padWaiting = null; savePad(); draw();
          };
        } }, padWaiting === id ? 'Press a button…' : padName(pad[id])) : el('span', { class: 'muted' }, 'left stick');
        const clash = hasKey && ACTIONS.some(([o]) => o !== id && KB[o] === KB[id]);
        list.append(el('div', { class: 'ws-field', style: { gridTemplateColumns: '220px 120px 120px' } }, el('label', { class: clash ? 'warn' : '' }, label + (clash ? ' (conflict)' : '')), kb, pb));
      }
    };
    // the options of each inspection / assignment dialog: one key each, any key allowed
    const dlg = el('div');
    let dWaiting = null, dPadWaiting = null;
    const drawDialogs = () => {
      dlg.innerHTML = '';
      dlg.append(el('h4', { style: { margin: '14px 0 4px' } }, 'Dialog options'),
        el('p', { class: 'muted', style: { fontSize: '12px' } }, 'Each dialog box has its own keys and gamepad buttons. Any key or button can be used, even one bound above: these menus take over while they are open. With no button set, move to an option on the gamepad and press A.'));
      for (const d of DIALOGS) {
        const box = el('details', { style: { margin: '4px 0' } }, el('summary', {}, d.name));
        for (const [o, label] of d.opts) {
          const w = dWaiting && dWaiting[0] === d.id && dWaiting[1] === o;
          const pw = dPadWaiting && dPadWaiting[0] === d.id && dPadWaiting[1] === o;
          box.append(el('div', { class: 'ws-field', style: { gridTemplateColumns: '220px 120px 120px' } }, el('label', {}, label),
            el('button', { style: { minWidth: '110px' }, onclick: (e) => { e.stopPropagation(); dWaiting = [d.id, o]; dPadWaiting = null; waiting = null; drawDialogs(); } }, w ? 'Press a key…' : keyName(dk(d.id, o))),
            el('button', { style: { minWidth: '110px' }, title: 'Gamepad button for this option (none: move to it and press A). Press the same button again to clear it.', onclick: (e) => {
              e.stopPropagation(); dPadWaiting = [d.id, o]; dWaiting = null; waiting = null; drawDialogs();
              this.gamepad.capture = (b) => {
                setDpad(d.id, o, dpad(d.id, o) === b ? null : b);
                s.dialogPad = getDialogPad(); storeSet('settings', s);
                dPadWaiting = null; drawDialogs();
              };
            } }, pw ? 'Press a button…' : padName(dpad(d.id, o)))));
        }
        if ((dWaiting && dWaiting[0] === d.id) || (dPadWaiting && dPadWaiting[0] === d.id)) box.open = true;
        dlg.append(box);
      }
    };
    const onKey = (e) => {
      if (dWaiting) {
        e.preventDefault(); e.stopPropagation();
        if (e.code !== 'Escape') { setDk(dWaiting[0], dWaiting[1], e.code); s.dialogKeys = getDialogKeys(); storeSet('settings', s); }
        dWaiting = null; drawDialogs(); return;
      }
      if (!waiting) return;
      e.preventDefault(); e.stopPropagation();
      if (e.code !== 'Escape') { KB[waiting] = e.code; s.keys = { ...KB }; storeSet('settings', s); }
      waiting = null; draw();
    };
    window.addEventListener('keydown', onKey, true);
    draw();
    drawDialogs();
    const m = this.ui.modal(el('div', { style: { width: '460px' } },
      el('p', { class: 'muted' }, 'Click an action, then press the new key or gamepad button (Esc cancels a key). Arrow keys always move; right mouse always zooms. On a gamepad the left stick moves and the right stick looks; in menus the D-pad or left stick moves between buttons, A selects and B goes back.'),
      list,
      dlg,
      el('div', { class: 'row' },
        el('button', { onclick: () => { setKeys({}); s.keys = {}; setPad({}); s.pad = {}; setDialogKeys({}); s.dialogKeys = {}; setDialogPad({}); s.dialogPad = {}; storeSet('settings', s); draw(); drawDialogs(); } }, 'Reset to defaults'),
        el('button', { class: 'primary', onclick: () => m.close() }, 'Done'))),
      { title: 'Controls', onClose: () => { window.removeEventListener('keydown', onKey, true); this.gamepad.capture = null; } });
  }

  async openUnderwear() {
    if (!this.activeModels().length) { this.ui.toast('No visitor models are enabled. Open the Model Workshop.', 'bad'); return; }
    this.ui.screen(null);
    this.underwear = new UnderwearStudio(this);
    await this.underwear.open();
  }

  async openCreator() {
    if (!this.activeModels().length) { this.ui.toast('No visitor models are enabled. Open the Model Workshop.', 'bad'); return; }
    this.ui.screen(null);
    this.creator = new CharacterCreator(this);
    await this.creator.open();
  }

  async openWorkshop() {
    this.ui.screen(null);
    this.workshop = new Workshop(this);
    await this.workshop.open();
  }
}

const app = new App();
window.havenApp = app;
app.boot().catch((e) => {
  console.error(e);
  app.loading('Failed to start: ' + e.message);
});
