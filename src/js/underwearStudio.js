// Underwear Studio: browse the built-in underwear and prints on a model, import new
// textures (2048px body-UV maps, like the built-in ones), and choose what visitors wear.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { el, hex, fromHex } from './util.js';
import { pickImageFiles } from './platform.js';
import { Character } from './vrm/character.js';
import { getManifest, composeUnderwear, isEnabled, setEnabled, wornBy, importUnderwear, updateCustomUnderwear, removeCustomUnderwear, urlOf, IMPRESSIONS, PRINT_IMPRESSIONS, impressionOf, setImpression } from './vrm/underwear.js';

const KINDS = [['bottoms', 'Bottoms'], ['bras', 'Bras'], ['prints', 'Prints']];

export class UnderwearStudio {
  constructor(app) {
    this.app = app;
    this.ui = app.ui;
    this.root = el('div', { id: 'workshop', class: 'uw-studio' });
    this.list = el('div', { class: 'ws-list' });
    this.view = el('div', { class: 'ws-view' });
    this.panel = el('div', { class: 'ws-panel' });
    this.root.append(this.list, this.view, this.panel);
    this.kind = 'bottoms';
    this.sel = { bottoms: null, bras: null, prints: null };
    this.color = [0.06, 0.06, 0.07];
    this.printColor = [0.95, 0.4, 0.6];
    this.buildSeq = 0;
  }

  get models() { return this.app.activeModels(); }

  async open() {
    document.body.append(this.root);
    const r = new THREE.WebGLRenderer({ antialias: true });
    r.setPixelRatio(Math.min(1.5, devicePixelRatio));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.view.append(r.domElement);
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b2024);
    this.scene.environment = this.app.engine.envMap;
    this.scene.environmentIntensity = 0.55;
    const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(1.5, 3, 2.5); this.scene.add(key);
    this.scene.add(new THREE.HemisphereLight(0xe6eeff, 0x40362e, 0.6));
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.1); rim.position.set(-2, 2, -2); this.scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(2.5, 64), new THREE.MeshStandardMaterial({ color: 0x30363b, roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2; this.scene.add(floor);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
    this.camera.position.set(0, 1.0, 2.3);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(0, 0.95, 0);
    this.controls.enableDamping = true;
    this.modelSel = el('select', { onchange: () => this.rebuild() }, this.models.map((m) => el('option', { value: m.entry.id }, `${m.cfg.name || m.entry.name} (${m.cfg.sex})`)));
    this.view.append(el('div', { class: 'ws-toolbar' }, this.modelSel,
      el('button', { onclick: () => this.frame('hips') }, 'Hips'), el('button', { onclick: () => this.frame('chest') }, 'Chest'), el('button', { onclick: () => this.frame('body') }, 'Full body'),
      el('button', { onclick: () => { this.turn = !this.turn; } }, 'Turn around')));
    this.view.append(el('div', { class: 'ws-hint' }, 'Drag to orbit · right-drag to pan · wheel to zoom. Textures are 2048 px maps on the VRoid body UVs, like the built-in ones.'));
    this.resize = () => { const w = this.view.clientWidth, h = this.view.clientHeight; r.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); };
    window.addEventListener('resize', this.resize);
    this.resize();
    this.clock = new THREE.Clock();
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, this.clock.getDelta());
      this.controls.update();
      if (this.ch) { this.ch.root.rotation.y += ((this.turn ? Math.PI : 0) - this.ch.root.rotation.y) * Math.min(1, dt * 4); this.ch.update(dt); }
      r.render(this.scene, this.camera);
    };
    loop();
    const m = getManifest();
    this.sel.bottoms = m.bottoms.find((e) => e.recolor) || m.bottoms[0];
    this.sel.bras = m.bras.find((e) => e.recolor) || m.bras[0];
    this.renderList();
    this.renderPanel();
    await this.rebuild();
  }

  close() {
    this.running = false;
    window.removeEventListener('resize', this.resize);
    this.ch?.dispose();
    this._uwTex?.dispose();
    this.renderer.dispose();
    this.root.remove();
  }

  leave() { this.close(); this.app.toMenu(); }

  frame(what) {
    if (!this.ch) return;
    if (what === 'body') { this.controls.target.set(0, this.ch.heightM * 0.55, 0); this.camera.position.set(0, this.ch.heightM * 0.65, 3.2); return; }
    const b = this.ch.boneWorld(what === 'hips' ? 'hips' : 'chest');
    this.controls.target.copy(b); this.camera.position.set(b.x, b.y + 0.05, b.z + 0.9);
  }

  // the outfit shown on the model: selected bottom + bra (bras only on a female model), with colour / print
  spec() {
    const M = this.models.find((m) => m.entry.id === this.modelSel.value) || this.models[0];
    const female = M?.cfg.sex !== 'male';
    const layer = (e) => (e ? { file: e.file, color: e.recolor ? this.color : [1, 1, 1], print: e.recolor && this.sel.prints ? { file: this.sel.prints.file, color: this.printColor } : null } : null);
    return { bottom: layer(this.sel.bottoms), bra: female ? layer(this.sel.bras) : null };
  }

  async rebuild() {
    const M = this.models.find((m) => m.entry.id === this.modelSel.value) || this.models[0];
    if (!M) return;
    const seq = ++this.buildSeq;
    const look = { skin: [0.93, 0.78, 0.68], hair: [0.25, 0.17, 0.1], eye: [0.35, 0.25, 0.15], scale: 1, slots: { A: [0.4, 0.4, 0.45], B: [0.3, 0.3, 0.3], C: [0.7, 0.7, 0.7], D: [0.1, 0.1, 0.1], dark: [0.05, 0.05, 0.05], light: [0.9, 0.9, 0.9] } };
    const tex = new THREE.CanvasTexture(await composeUnderwear(this.spec(), 2048));
    tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    if (!this.ch || this.ch.model.id !== M.entry.id) {
      const ch = await Character.create(M.entry, M.cfg, look, { uwTexture: tex, fx: false });
      if (seq !== this.buildSeq) { ch.dispose(); return; }
      this.ch?.dispose();
      this.ch = ch;
      for (const it of ch.items.values()) if (!['underwear', 'fixed'].includes(it.category)) ch.setItemVisible(it.id, false);
      ch.animator.setPose('idle', true);
      this.scene.add(ch.root);
    } else if (seq === this.buildSeq) {
      this.ch.setUnderwearTexture(tex);
    }
    if (this._uwTex && this._uwTex !== tex) this._uwTex.dispose();
    this._uwTex = tex;
  }
  refresh() { clearTimeout(this._rb); this._rb = setTimeout(() => this.rebuild(), 120); }

  renderList() {
    const L = this.list, m = getManifest();
    L.innerHTML = '';
    L.append(el('div', { class: 'logo', style: { fontSize: '22px', letterSpacing: '3px', textAlign: 'left' } }, 'UNDERWEAR', el('span', { style: { fontSize: '12px', letterSpacing: '6px' } }, 'STUDIO')));
    L.append(el('div', { class: 'row', style: { display: 'flex', gap: '6px', margin: '12px 0', flexWrap: 'wrap' } },
      KINDS.map(([k, label]) => el('button', { class: this.kind === k ? 'primary' : '', onclick: () => { this.kind = k; this.renderList(); } }, label)),
      el('button', { onclick: () => this.leave() }, 'Back')));
    L.append(el('button', { style: { width: '100%', marginBottom: '8px' }, onclick: () => this.importNew() }, `Import ${this.kind === 'prints' ? 'print mask' : this.kind === 'bras' ? 'bra' : 'bottom'} (.png)…`));
    if (this.kind === 'prints') L.append(el('div', { class: 'ws-model' + (!this.sel.prints ? ' active' : ''), onclick: () => { this.sel.prints = null; this.renderList(); this.renderPanel(); this.refresh(); } }, 'No print', el('small', {}, 'plain colour')));
    for (const e of m[this.kind]) {
      const active = this.sel[this.kind] === e;
      const impL = (sx) => (IMPRESSIONS.find(([v]) => v === impressionOf(this.kind, e, sx)) || [0, 'No change'])[1].toLowerCase();
      const w = this.kind === 'prints' ? 'both' : wornBy(this.kind, e);
      const feel = this.kind === 'prints' ? impL('female') : w === 'both' ? `${impL('female')} / ${impL('male')}` : impL(w);
      const sub = this.kind === 'prints' ? `${e.custom ? 'imported mask' : 'built-in mask'} · ${feel}` : `${e.custom ? 'imported' : 'built-in'} · ${e.recolor ? 'recolourable' : 'fixed colours'} · ${({ both: 'everyone', female: 'women', male: 'men' })[w]} · ${feel}`;
      L.append(el('div', { class: 'ws-model' + (active ? ' active' : '') + (isEnabled(e) ? '' : ' off'), onclick: () => { this.sel[this.kind] = e; this.renderList(); this.renderPanel(); this.refresh(); } },
        e.label || e.name, el('small', {}, sub + (isEnabled(e) ? '' : ' · disabled'))));
    }
    L.append(el('p', { class: 'muted', style: { fontSize: '12px', lineHeight: 1.5 } }, 'Underwear and bras are 2048×2048 PNGs laid out on the VRoid body texture (transparent elsewhere). A plain dark piece can be recoloured: the game tints it per visitor and can lay a print over it. Prints are masks: only their white parts take the print colour.'));
  }

  renderPanel() {
    const P = this.panel, kind = this.kind;
    P.innerHTML = '';
    const field = (label, input) => el('div', { class: 'ws-field' }, el('label', {}, label), input);
    P.append(el('h3', {}, 'Preview'));
    P.append(field('Colour', el('input', { type: 'color', value: hex(this.color), oninput: (e) => { this.color = fromHex(e.target.value); this.refresh(); } })));
    P.append(field('Print colour', el('input', { type: 'color', value: hex(this.printColor), oninput: (e) => { this.printColor = fromHex(e.target.value); this.refresh(); } })));
    P.append(el('p', { class: 'muted', style: { fontSize: '12px' } }, 'The selected bottom, bra and print are shown together. Fixed-colour pieces ignore the colours.'));
    const e = this.sel[kind];
    if (!e) return;
    P.append(el('h3', {}, e.label || e.name));
    if (kind === 'prints') P.append(el('img', { src: urlOf('prints', e), style: { width: '100%', background: '#000', borderRadius: '4px' } }));
    P.append(field('Appears on visitors', el('label', {}, el('input', { type: 'checkbox', checked: isEnabled(e), onchange: async (ev) => { await setEnabled(e, ev.target.checked); this.renderList(); } }), ' enabled')));
    // how wearing it typically feels when it's seen (sets the visitor's reaction when it's exposed)
    const who = kind === 'prints' ? 'both' : wornBy(kind, e);
    const opts = kind === 'prints' ? PRINT_IMPRESSIONS : IMPRESSIONS;
    const imp = (sex, label) => field(label, el('select', { onchange: async (ev) => { await setImpression(kind, e, sex, ev.target.value); this.renderList(); } },
      opts.map(([v, l]) => el('option', { value: v, selected: impressionOf(kind, e, sex === 'male' ? 'male' : 'female') === v }, l))));
    P.append(el('h3', {}, 'Impression'));
    if (who === 'both' && kind !== 'prints') { P.append(imp('female', 'On women')); P.append(imp('male', 'On men')); }
    else P.append(imp(who === 'male' ? 'male' : kind === 'prints' ? 'any' : 'female', kind === 'prints' ? 'Makes a piece feel' : 'Typically feels'));
    P.append(el('p', { class: 'muted', style: { fontSize: '12px' } }, 'How wearers usually feel when this is seen: it shapes their emotions and what they say when it\'s exposed, depending on their personality. Some visitors have their own opinion of what they\'re wearing.'));
    if (e.custom) {
      P.append(field('Name', el('input', { value: e.label, oninput: (ev) => { clearTimeout(this._nt); this._nt = setTimeout(async () => { await updateCustomUnderwear(kind, e, { label: ev.target.value || 'Untitled' }); this.renderList(); }, 400); } })));
      if (kind !== 'prints') {
        P.append(field('Colours', el('select', { onchange: async (ev) => { await updateCustomUnderwear(kind, e, { recolor: ev.target.value === 'recolor' }); this.renderList(); this.refresh(); } },
          el('option', { value: 'recolor', selected: e.recolor }, 'Recolour per visitor (dark base)'), el('option', { value: 'fixed', selected: !e.recolor }, 'Keep the texture\'s colours'))));
        P.append(field('Worn by', el('select', { onchange: async (ev) => { await updateCustomUnderwear(kind, e, { sexes: ev.target.value }); this.renderList(); } },
          ['both', 'female', 'male'].map((v) => el('option', { value: v, selected: (e.sexes || 'both') === v }, { both: 'Everyone', female: 'Women', male: 'Men' }[v])))));
      }
      P.append(el('button', { class: 'danger', style: { marginTop: '10px' }, onclick: async () => {
        if (!(await this.ui.confirm('Delete', `Delete ${e.label}?`, 'Delete'))) return;
        await removeCustomUnderwear(kind, e);
        this.sel[kind] = getManifest()[kind][0] || null;
        this.renderList(); this.renderPanel(); this.refresh();
      } }, 'Delete'));
    } else {
      P.append(el('p', { class: 'muted' }, `Built-in · ${e.recolor ? 'recoloured per visitor' : 'fixed colours'}${kind !== 'prints' ? ` · worn by ${({ both: 'everyone', female: 'women', male: 'men' })[wornBy(kind, e)]}` : ''}.`));
    }
  }

  async importNew() {
    const files = await pickImageFiles();
    let last = null;
    for (const f of files) {
      try { last = await importUnderwear(this.kind, f); } catch (err) { this.ui.toast(`Could not import ${f.name}: ${err.message}`, 'bad', 5); }
    }
    if (!last) return;
    this.sel[this.kind] = last;
    this.ui.toast(`Imported ${files.length} texture${files.length > 1 ? 's' : ''}.`, 'good');
    this.renderList(); this.renderPanel(); this.refresh();
  }
}
