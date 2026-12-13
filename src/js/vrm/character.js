// A fully set-up character instance built from a VRM + model config + look.
import * as THREE from 'three';
import { loadVRM } from './loader.js';
import { convertMaterial, patchMaterial, BLANK_TEXTURE, applyFabric, defaultFabric, isSeeThrough } from './materials.js';
import { applyExpressionConfig } from './expressions.js';
import { uvDensity } from './fabricTextures.js';
import { Surface } from './fx.js';
import { paintDamp, paintTears } from './damp.js';
import { applyBodyShape } from './shape.js';
import { Animator, Face } from './pose.js';

// skin detail layer (body UVs), drawn between the skin and the underwear
let skinLayerTex = null;
function skinLayer() {
  if (!skinLayerTex) {
    skinLayerTex = new THREE.TextureLoader().load('../assets/underwear/skin-layer.webp');
    skinLayerTex.flipY = false; skinLayerTex.colorSpace = THREE.SRGBColorSpace; skinLayerTex.anisotropy = 4;
  }
  return skinLayerTex;
}

// One shared base skin texture (VRoid body UVs) for every character's body; the
// skin tone tints it. It replaces each model's own body texture, which may have
// underwear painted on.
let baseSkinTex = null;
function baseSkin() {
  if (!baseSkinTex) {
    baseSkinTex = new THREE.TextureLoader().load('../assets/skin/body-base.webp');
    baseSkinTex.flipY = false; baseSkinTex.colorSpace = THREE.SRGBColorSpace; baseSkinTex.anisotropy = 8;
  }
  return baseSkinTex;
}
// Face and hair textures of every loaded model, so a random visitor can borrow
// another model's brows, lashes, eye lines, irises, eye shine, face or hair.
// slot -> Map(modelId -> { tex, age })
export const TEX_POOL = new Map();
const SLOT_RE = /_(FaceBrow|FaceEyeline|FaceEyelash|EyeIris|EyeHighlight|HairBack|Hair|Face)_\d/i;
const SLOT_ROLES = ['faceSkin', 'hair', 'eyeIris', 'eyeHighlight', 'faceDetail'];
// Whole-part material and colour settings from the workshop ("Body, hair & eyes"):
// cfg.roleLook[group] = { fabric, color }. Hair, eyes and face details follow their texture,
// so a visitor who borrows another model's hair also gets that model's hair material.
export const ROLE_GROUP = { hair: 'hair', bodySkin: 'skin', faceSkin: 'skin', eyeIris: 'eyes', eyeWhite: 'sclera', faceDetail: 'face' };
const ROLE_COLOR = new Set(['hair', 'skin', 'eyes']);
export function texSlotOf(name, role) {
  if (!SLOT_ROLES.includes(role)) return null;
  const m = SLOT_RE.exec(name || '');
  return m ? m[1].toLowerCase() : null;
}
export function prepareModel(loaded, cfg) {
  baseSkin();
  if (!loaded) return;
  // what this model lent before goes (its sharing settings may have changed since)
  for (const donors of TEX_POOL.values()) donors.delete(loaded.model.id);
  for (const p of loaded.parts) {
    const mc = cfg?.materials?.[p.key];
    const role = mc?.role || p.role;
    const slot = texSlotOf(p.name, role);
    const tex = p.src.map || p.src.uniforms?.map?.value;
    // a texture set not to be shared (workshop) stays this model's own, e.g. a custom hair material
    if (!slot || !tex?.image || mc?.lend === false) continue;
    if (!TEX_POOL.has(slot)) TEX_POOL.set(slot, new Map());
    // several materials in one slot (two hair materials): the first that may be shared stands for it
    if (TEX_POOL.get(slot).has(loaded.model.id)) continue;
    // a texture carries the material / colour its own model sets for that part (see roleLook)
    // a model switched off for random visitors lends nothing either (see lender)
    TEX_POOL.get(slot).set(loaded.model.id, { tex, age: cfg?.age, sex: cfg?.sex, look: cfg?.roleLook || null, lends: cfg?.enabled !== false });
  }
}
// another model's texture for this slot, if that model still lends to visitors
export function lender(slot, id) {
  const d = TEX_POOL.get(slot)?.get(id);
  return d && d.lends !== false ? d : null;
}


const ANCHORS = { top: 'chest', outer: 'chest', bottom: 'hips', onepiece: 'spine', socks: 'leftLowerLeg', shoes: 'leftFoot', gloves: 'leftHand', hat: 'head', accessory: 'upperChest' };

// UV centre and radius of each eye's iris (split by which side of the face)
function irisLayout(g) {
  const pos = g.attributes.position, uv = g.attributes.uv;
  const sides = [[], []];
  const used = new Set(g.index ? g.index.array : []);
  for (const i of used) sides[pos.getX(i) > 0 ? 0 : 1].push(i);
  const fit = (ids) => {
    if (!ids.length || !uv) return { c: new THREE.Vector2(0.5, 0.5), r: new THREE.Vector2(0.5, 0.5) };
    let a = [Infinity, Infinity], b = [-Infinity, -Infinity];
    for (const i of ids) { const u = uv.getX(i), v = uv.getY(i); a = [Math.min(a[0], u), Math.min(a[1], v)]; b = [Math.max(b[0], u), Math.max(b[1], v)]; }
    return { c: new THREE.Vector2((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), r: new THREE.Vector2(Math.max(1e-3, (b[0] - a[0]) / 2), Math.max(1e-3, (b[1] - a[1]) / 2)) };
  };
  const L = fit(sides[0]), R = fit(sides[1].length ? sides[1] : sides[0]);
  return { c0: L.c, r0: L.r, c1: R.c, r1: R.r };
}

const setSRGB = (color, rgb) => color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);

export class Character {
  static async create(model, cfg, look, opts = {}) {
    const c = new Character();
    await c._build(model, cfg, look, opts);
    return c;
  }

  async _build(model, cfg, look, opts) {
    const loaded = await loadVRM(model);
    this.model = model;
    this.cfg = cfg;
    this.look = look;
    this.opts = opts;
    this.vrm = loaded.vrm;
    this.gltf = loaded.gltf;
    this.analysis = loaded.analysis;
    this.root = new THREE.Group();
    this.root.name = 'character:' + model.id;
    this.root.add(this.vrm.scene);
    const scale = look.scale || 1;
    this.vrm.scene.scale.setScalar(scale);
    this.heightM = this.analysis.height * scale;
    this.items = new Map();
    this.clothSurf = new Map();
    this.skinMats = [];
    this.hairMats = [];
    this.hairMeshes = [];
    // shared by all of this character's materials: shower line / bath level, skin radiation glow
    this.waterU = { hvWashLine: { value: 100 }, hvBathLevel: { value: -100 } };
    this.skinRad = { value: 0 };
    // sweat / soiling levels (0..1) and blush, shared by this character's skin and cloth materials
    this.dampSkin = { hvSweat: { value: 0 }, hvSoil: { value: 0 }, hvBlush: { value: 0 }, hvTear: { value: 0 }, hvTearWet: { value: 0 } };
    this.tears = { level: 0, run: 0, wet: 0, until: 0, t: 0 }; // crying (see cry())
    this.dampCloth = { hvSweat: { value: 0 }, hvSoil: { value: 0 } };
    this.wetAll = 0;
    this.irisMats = [];
    this.scleraMats = [];
    this.browMats = [];
    this.materialsByKey = {};
    this.pieceMeshes = new Map();
    this.ownedMaterials = [];
    this.ownedGeometries = [];
    this.layerState = { cond: 1, fx: 1, uw: 1 };
    this.hairWet = 0;
    this.floating = false;

    // humanoid name per skeleton bone index
    const humanOf = new Map();
    for (const name of Object.keys(this.vrm.humanoid.humanBones)) {
      const node = this.vrm.humanoid.getRawBoneNode(name);
      if (node) humanOf.set(node, name);
    }
    const boneNamesFor = (mesh) => mesh.skeleton ? mesh.skeleton.bones.map((b) => {
      let n = b;
      while (n && !humanOf.has(n)) n = n.parent;
      return n ? humanOf.get(n) : null;
    }) : null;

    // this visitor's build (hips / bust / biceps), baked into the bind pose of every mesh
    this._lookInit = look; // per-item fabric overrides are read while splitting the clothes
    if (look.shape) applyBodyShape(this.vrm, loaded.parts, look.shape, this.analysis.height);
    const fxOn = opts.fx !== false;
    let t0 = performance.now();
    for (const part of loaded.parts) {
      if (performance.now() - t0 > 6) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
      const mc = cfg.materials[part.key] || { role: part.role, visible: true, colorSlot: 'fixed' };
      const role = mc.role || part.role;
      const mesh = part.mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      let mat = convertMaterial(part.src, role);
      if (role === 'bodySkin' && part.src.map !== undefined) mat.map = baseSkin();
      // a texture borrowed from another model (same VRoid UV layout)
      // (unless this material is set to keep its own texture: workshop, 'Use shared textures')
      const borrows = mc.borrow !== false;
      const tslot = borrows && look.texFrom && mat.map ? texSlotOf(part.name, role) : null;
      const donor = tslot && look.texFrom[tslot] !== model.id ? lender(tslot, look.texFrom[tslot]) : null;
      if (donor) mat.map = donor.tex;
      const grp = ROLE_GROUP[role];
      // all hair (back layer included) follows whoever lent the front strands
      const hairFrom = grp === 'hair' && borrows && look.texFrom?.hair && look.texFrom.hair !== model.id ? lender('hair', look.texFrom.hair) : null;
      const rl = grp ? ((grp === 'hair' ? (hairFrom ? hairFrom.look : cfg.roleLook) : grp !== 'skin' && donor ? donor.look : cfg.roleLook) || {})[grp] : null;
      part.src.dispose();
      mesh.material = mat;
      this.ownedMaterials.push(mat);
      this.materialsByKey[part.key] = { mat, mesh, role, part, fixedColor: rl && ROLE_COLOR.has(grp) && Array.isArray(rl.color) ? rl.color : null, roleFabric: rl?.fabric && rl.fabric !== 'default' ? rl.fabric : null };
      mesh.visible = mc.visible !== false;

      if (role === 'bodySkin' || role === 'faceSkin') {
        const surf = new Surface(mesh, boneNamesFor(mesh));
        const big = role === 'bodySkin';
        const q = opts.lowRes ? 0.5 : 1;
        surf.addLayer('fx', Math.round((big ? 512 : 256) * q));
        surf.addLayer('cond', Math.round((big ? 1024 : 512) * q), true);
        surf.addLayer('glow', Math.round((big ? 256 : 128) * q));
        const u = {
          hvFx: { value: surf.layers.fx.tex }, hvCond: { value: surf.layers.cond.tex }, hvGlow: { value: surf.layers.glow.tex },
          hvFxOn: { value: fxOn ? 1 : 0 }, hvCondOn: { value: 1 }, hvMakeup: { value: new THREE.Color(1, 0.85, 0.75) }, hvWetAll: { value: 0 },
        };
        if (big) { u.hvUw = { value: opts.uwTexture || BLANK_TEXTURE }; u.hvUwOn = { value: opts.uwTexture ? 1 : 0 }; u.hvSkinLayer = { value: skinLayer() }; }
        Object.assign(u, this.waterU, { hvRad: this.skinRad, hvDamp: { value: BLANK_TEXTURE } }, this.dampSkin);
        patchMaterial(mat, 'skin', u);
        this.skinMats.push(mat);
        if (big) this.surfBody = surf; else this.surfFace = surf;
        surf.role = role;
      } else if (role === 'hair') {
        patchMaterial(mat, 'hair', { hvHairWet: { value: 0 }, ...this.waterU });
        this.hairMats.push(mat);
        this.hairMeshes.push(mesh);
      } else if (role === 'eyeIris') {
        this.irisMats.push(mat);
        const e = irisLayout(mesh.geometry);
        patchMaterial(mat, 'iris', { hvEyeC0: { value: e.c0 }, hvEyeC1: { value: e.c1 }, hvEyeR0: { value: e.r0 }, hvEyeR1: { value: e.r1 }, hvPupil: { value: 1 } });
      }
      else if (role === 'eyeWhite') this.scleraMats.push(mat);
      else if (role === 'faceDetail' && /Brow/i.test(part.name)) this.browMats.push(mat);
      else if (role === 'cloth' || role === 'other') this._splitCloth(part, mat, mc, boneNamesFor(mesh));
    }

    // a whole-part material (skin, hair, eyes...): the game's own shader layers stay on top of it
    for (const info of Object.values(this.materialsByKey)) {
      if (!info.roleFabric || !info.mat.isMeshPhysicalMaterial) continue;
      const m = info.mat, keep = { transparent: m.transparent, depthWrite: m.depthWrite, alphaTest: m.alphaTest, side: m.side };
      applyFabric(m, info.roleFabric);
      // soft hair tips and lashes keep their own blending unless the new material is itself see-through
      if (!isSeeThrough(info.roleFabric)) Object.assign(m, keep);
      else m.side = keep.side;
      m.needsUpdate = true;
    }
    this.applyColors(look);
    this.chestDepth = this._measureChestDepth();
    try { applyExpressionConfig(this.vrm, cfg.expressions); } catch (e) { console.warn('expression config', e); }
    this.animator = new Animator(this.vrm);
    // sobbing and wiping the eyes come with real tears
    this.animator.onGesture = (n) => { if (n === 'sob') this.cry(0.95, 7); else if (n === 'wipeEyes') this.cry(0.6, 4.5); };
    this.face = new Face(this.vrm);
    this.springBase = [];
    if (this.vrm.springBoneManager) {
      for (const j of this.vrm.springBoneManager.joints) {
        const name = (j.bone?.name || '') + ' ' + (j.bone?.parent?.name || '');
        const hair = /hair|ahoge|bang|fringe|pony|braid|twin|tail_?hair|kami/i.test(name) && !/bust|breast|chest|skirt/i.test(name);
        this.springBase.push({ j, hair, s: { ...j.settings, gravityDir: j.settings.gravityDir.clone() } });
      }
    }
    this.vrm.update(0);
  }

  // override: { groups, itemCfg } for a grafted garment (fitted from another model; not in this model's config)
  _splitCloth(part, baseMat, mc, boneNames, override = null) {
    const mesh = part.mesh;
    const pieces = override ? [] : this.analysis.pieces.filter((p) => p.matKey === part.key);
    const surf = new Surface(mesh, boneNames);
    const q = this.opts.lowRes ? 0.5 : 1;
    surf.addLayer('ov', Math.round(512 * q), true);
    surf.addLayer('glow', Math.round(256 * q));
    this.clothSurf.set(part.key, surf);
    const groups = new Map();
    for (const p of pieces) {
      const pc = this.cfg.pieces[p.id] || { item: 'loose', colorSlot: 'item', visible: true };
      const it = this.cfg.items[pc.item] || { name: 'Item', category: 'fixed', slot: 'fixed' };
      const slot = pc.colorSlot && pc.colorSlot !== 'item' ? pc.colorSlot : it.slot || 'A';
      let fabric = pc.fabric && pc.fabric !== 'item' ? pc.fabric : it.fabric || defaultFabric(it.category);
      // a garment remade in another fabric (bought at the Haven market); lenses and fixed parts stay as they are
      const fo = this._lookInit?.itemFabric?.[pc.item];
      if (fo && (!pc.fabric || pc.fabric === 'item') && slot !== 'fixed') fabric = fo;
      const key = this.opts.workshop ? p.id : `${pc.item}|${slot}|${fabric}`;
      if (!groups.has(key)) groups.set(key, { itemId: pc.item, slot, fabric, tris: [], pieceIds: [], visible: pc.visible !== false && mc.visible !== false });
      const g = groups.get(key);
      for (const t of p.tris) g.tris.push(t);
      g.pieceIds.push(p.id);
      if (pc.visible === false) g.visible = false;
    }
    if (override) for (const g of override.groups) groups.set(g.itemId + '|' + g.slot, g);
    const src = mesh.geometry;
    const index = src.index.array;
    for (const g of groups.values()) {
      if (this.opts.hiddenItems?.includes(g.itemId)) continue; // premade character chose not to wear it
      const idx = new (index.constructor)(g.tris.length * 3);
      g.tris.forEach((t, k) => { idx[k * 3] = index[t * 3]; idx[k * 3 + 1] = index[t * 3 + 1]; idx[k * 3 + 2] = index[t * 3 + 2]; });
      const geom = new THREE.BufferGeometry();
      for (const [n, a] of Object.entries(src.attributes)) geom.setAttribute(n, a);
      for (const [n, arr] of Object.entries(src.morphAttributes)) geom.morphAttributes[n] = arr;
      geom.morphTargetsRelative = src.morphTargetsRelative;
      geom.setIndex(new THREE.BufferAttribute(idx, 1));
      geom.boundingSphere = src.boundingSphere;
      const mat = baseMat.clone();
      mat.userData = { ...baseMat.userData, uvDensity: uvDensity(src, g.tris) };
      applyFabric(mat, g.fabric);
      patchMaterial(mat, 'cloth', { hvOverlay: { value: surf.layers.ov.tex }, hvGlow: { value: surf.layers.glow.tex }, hvOverlayOn: { value: 1 }, hvHighlight: { value: 0 }, hvClothWet: { value: 0 }, hvWetDark: { value: 0 }, hvWetSheer: { value: 0 }, ...this.waterU, hvRad: { value: 0 }, hvDamp: { value: BLANK_TEXTURE }, hvCut: { value: BLANK_TEXTURE }, hvSweat: this.dampCloth.hvSweat, hvSoil: this.dampCloth.hvSoil });
      // which fabrics show wet patches (sweat / soaking) at all
      mat.userData.hv.hvWetDark.value = ['cotton', 'knit', 'denim', 'silk', 'sheer', 'sheerThick'].includes(g.fabric) ? 1 : 0;
      const sm = new THREE.SkinnedMesh(geom, mat);
      sm.bind(mesh.skeleton, mesh.bindMatrix);
      sm.morphTargetInfluences = mesh.morphTargetInfluences;
      sm.morphTargetDictionary = mesh.morphTargetDictionary;
      sm.castShadow = sm.receiveShadow = true;
      sm.frustumCulled = false;
      sm.renderOrder = mesh.renderOrder;
      sm.name = mesh.name + ':' + g.itemId;
      sm.visible = g.visible;
      sm.userData.slot = g.slot;
      sm.userData.fabric = g.fabric;
      sm.userData.itemId = g.itemId;
      sm.userData.pieceIds = g.pieceIds;
      sm.userData.tris = Uint32Array.from(g.tris); // triangle ids in the source mesh (for painting just this part)
      sm.userData.matKey = part.key;
      mesh.parent.add(sm);
      this.ownedMaterials.push(mat);
      this.ownedGeometries.push(geom);
      const itemCfg = override?.itemCfg || this.cfg.items[g.itemId] || { name: 'Item', category: 'fixed' };
      if (!this.items.has(g.itemId)) {
        this.items.set(g.itemId, { id: g.itemId, name: itemCfg.name, category: itemCfg.category, pockets: itemCfg.pockets, meshes: [], tris: new Map(), removed: false, anchor: ANCHORS[itemCfg.category] || 'chest' });
      }
      const item = this.items.get(g.itemId);
      item.meshes.push(sm);
      if (!item.tris.has(part.key)) item.tris.set(part.key, []);
      const arr = item.tris.get(part.key);
      for (const t of g.tris) arr.push(t);
      for (const pid of g.pieceIds) this.pieceMeshes.set(pid, sm);
      if (itemCfg.category === 'underwear') sm.visible = false;
    }
    for (const item of this.items.values()) for (const [k, v] of item.tris) if (Array.isArray(v)) item.tris.set(k, Uint32Array.from(v));
    mesh.visible = false;
    mesh.userData.hvHiddenSource = true;
  }

  applyColors(look) {
    this.look = look;
    const skin = look.skin || [1, 0.85, 0.75];
    for (const m of this.skinMats) { setSRGB(m.color, skin); m.userData.hv.hvMakeup.value.setRGB(skin[0] * 1.03, skin[1] * 1.02, skin[2] * 0.98, THREE.SRGBColorSpace); }
    const hair = look.hair || [0.3, 0.2, 0.12];
    for (const m of this.hairMats) setSRGB(m.color, hair);
    const hairFixed = Object.values(this.materialsByKey).find((i) => i.role === 'hair' && i.fixedColor)?.fixedColor;
    for (const m of this.browMats) setSRGB(m.color, (hairFixed || hair).map((v) => v * 0.75));
    for (const m of this.irisMats) setSRGB(m.color, look.eye || [0.4, 0.25, 0.15]);
    for (const m of this.scleraMats) setSRGB(m.color, look.sclera || [1, 0.98, 0.96]);
    for (const info of Object.values(this.materialsByKey)) {
      if (!info.fixedColor) continue;
      setSRGB(info.mat.color, info.fixedColor);
      if (info.mat.userData.hv?.hvMakeup) { const c = info.fixedColor; info.mat.userData.hv.hvMakeup.value.setRGB(c[0] * 1.03, c[1] * 1.02, c[2] * 0.98, THREE.SRGBColorSpace); }
    }
    for (const [key, info] of Object.entries(this.materialsByKey)) {
      const mc = this.cfg.materials[key];
      if (!mc || info.role === 'cloth' || info.role === 'other') continue;
      if (['bodySkin', 'faceSkin', 'hair', 'eyeIris', 'eyeWhite'].includes(info.role)) continue;
      if (mc.colorSlot && mc.colorSlot !== 'fixed') setSRGB(info.mat.color, this.slotColor(mc.colorSlot, info.mat));
    }
    this.root.traverse((o) => {
      if (!o.isSkinnedMesh || !o.userData.slot) return;
      const ic = o.userData.slot !== 'fixed' && look.itemColor?.[o.userData.itemId]?.[o.userData.slot]; // {slot: rgb} per garment
      const c = ic || this.slotColor(o.userData.slot, o.material);
      setSRGB(o.material.color, c);
      // sheen takes on the cloth's own colour so dark fabric doesn't glow white
      if (o.material.sheenColor) setSRGB(o.material.sheenColor, c.map((v) => Math.min(1, v * 0.8 + 0.12)));
    });
  }

  slotColor(slot, mat) {
    const L = this.look;
    switch (slot) {
      case 'skin': return L.skin || [1, 0.85, 0.75];
      case 'hair': return L.hair || [0.3, 0.2, 0.1];
      case 'eye': return L.eye || [0.4, 0.3, 0.2];
      case 'fixed': { const c = mat?.userData?.baseColor; return c ? [c.r, c.g, c.b].map((v) => Math.pow(v, 1 / 2.2)) : [1, 1, 1]; }
      default: return (L.slots && (L.slots[slot] || Object.values(L.slots)[0])) || [0.6, 0.6, 0.6]; // a borrowed garment may use a slot this body has no colour for
    }
  }

  // Wear a garment fitted from another model (see fitter.js). fitted: fitOutfit(...).meshes for one item.
  // It becomes an ordinary item: paintable, washable, removable, burnable.
  graftItem(id, itemCfg, fitted, srcCh, { fabric = null } = {}) {
    const boneNames = (() => {
      const humanOf = new Map();
      for (const name of Object.keys(this.vrm.humanoid.humanBones)) { const node = this.vrm.humanoid.getRawBoneNode(name); if (node) humanOf.set(node, name); }
      return (mesh) => mesh.skeleton.bones.map((b) => { let n = b; while (n && !humanOf.has(n)) n = n.parent; return n ? humanOf.get(n) : null; });
    })();
    const parent = this.surfBody.mesh.parent;
    fitted.forEach((fm, k) => {
      const key = `graft:${id}:${k}`;
      const base = (srcCh.materialsByKey[fm.userData.srcMatKey]?.mat || fm.fitMaterial).clone();
      base.userData = { ...base.userData };
      delete base.userData.hv;
      this.ownedMaterials.push(base);
      this.ownedGeometries.push(fm.geometry);
      fm.material = base;
      fm.name = key;
      parent.add(fm);
      this.materialsByKey[key] = { mat: base, mesh: fm, role: 'cloth', part: { key, mesh: fm }, graft: true };
      const tris = [...Array(fm.geometry.index.count / 3).keys()];
      const slot = fm.userData.slot || 'A';
      const fab = fabric && slot !== 'fixed' ? fabric : fm.userData.fabric || defaultFabric(itemCfg.category);
      this._splitCloth({ key, mesh: fm }, base, { visible: true }, boneNames(fm), {
        itemCfg, groups: [{ itemId: id, slot, fabric: fab, tris, pieceIds: [], visible: true }],
      });
    });
    const it = this.items.get(id);
    if (it) it.graft = true;
    this.applyColors(this.look);
    return it;
  }

  // take a grafted garment off for good (a tailor's try-on that wasn't bought)
  ungraftItem(id) {
    const it = this.items.get(id);
    if (!it?.graft) return;
    for (const m of it.meshes) {
      m.removeFromParent();
      const key = m.userData.matKey, info = this.materialsByKey[key];
      if (info) { info.mesh.removeFromParent(); info.mesh.geometry.dispose(); info.mat.dispose(); delete this.materialsByKey[key]; }
      m.geometry.dispose(); m.material.dispose();
      this.clothSurf.get(key)?.dispose(); this.clothSurf.delete(key);
    }
    this.items.delete(id);
  }

  // restyle one garment at runtime (market try-ons): another fabric, another colour (null = its usual colour)
  setItemFabric(id, fabric) {
    const it = this.items.get(id);
    if (!it) return;
    for (const m of it.meshes) {
      if (m.userData.slot === 'fixed' || m.material.userData.fabric === 'glass') continue;
      applyFabric(m.material, fabric);
      m.userData.fabric = fabric;
      m.material.userData.wetBlend = false; // applyFabric left it in its dry state
      m.material.userData.dryAlphaTest = m.material.alphaTest;
      this._wetMat(m.material, it.wet || 0);
    }
  }
  setItemColor(id, slots) {
    const ic = { ...(this.look.itemColor || {}) };
    if (slots) ic[id] = slots; else delete ic[id];
    this.applyColors({ ...this.look, itemColor: ic });
  }
  // the colour slots a garment uses, most-covering first
  itemSlots(id) {
    const n = new Map();
    for (const m of this.items.get(id)?.meshes || []) { const s = m.userData.slot; if (s && s !== 'fixed') n.set(s, (n.get(s) || 0) + (m.geometry.index?.count || 1)); }
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  }
  itemFabric(id) { return this.items.get(id)?.meshes.find((m) => m.userData.slot !== 'fixed')?.userData.fabric || 'cotton'; }

  setItemVisible(id, v) {
    const it = this.items.get(id);
    if (!it) return;
    for (const m of it.meshes) m.visible = v;
    it.removed = !v;
  }
  setLayers({ cond, fx, uw, overlay } = {}) {
    for (const m of this.skinMats) {
      const u = m.userData.hv;
      if (cond !== undefined) u.hvCondOn.value = cond;
      if (fx !== undefined) u.hvFxOn.value = fx;
      if (uw !== undefined && u.hvUwOn) u.hvUwOn.value = uw;
    }
    if (overlay !== undefined) for (const it of this.items.values()) for (const m of it.meshes) m.material.userData.hv.hvOverlayOn.value = overlay;
  }
  setUnderwearTexture(tex) {
    for (const m of this.skinMats) if (m.userData.hv.hvUw) { m.userData.hv.hvUw.value = tex || BLANK_TEXTURE; m.userData.hv.hvUwOn.value = tex ? 1 : 0; }
  }
  // 1 = normal pupils, < 1 constricted (bright light in the eyes)
  setPupil(v) { for (const m of this.irisMats) if (m.userData.hv?.hvPupil) m.userData.hv.hvPupil.value = v; }
  lookAt(obj) { if (this.vrm.lookAt) { this.vrm.lookAt.target = obj; this.vrm.lookAt.autoUpdate = !!obj; if (!obj) this.vrm.lookAt.reset?.(); } }
  // Wet clothing: cloth fabrics darken; light soft cloth (cotton) becomes see-through.
  setClothWet(w) {
    this.clothWet = w;
    for (const it of this.items.values()) { it.wet = w; for (const m of it.meshes) this._wetMat(m.material, w); }
  }
  // one garment soaked by the hose while still being worn
  setItemWet(id, w) {
    const it = this.items.get(id);
    if (!it) return;
    it.wet = w;
    for (const m of it.meshes) this._wetMat(m.material, w);
  }
  _wetMat(mat, w) {
    const CLOTH = ['cotton', 'knit', 'denim', 'silk', 'sheer', 'sheerThick'];
    const u = mat.userData.hv;
    if (!u?.hvClothWet) return;
    const fab = mat.userData.fabric || 'cotton';
    u.hvClothWet.value = w;
    u.hvWetDark.value = CLOTH.includes(fab) ? 1 : 0;
    u.hvWetSheer.value = fab === 'cotton' ? 1 : 0;
    const seeThrough = w > 0.01 && fab === 'cotton';
    if (seeThrough !== !!mat.userData.wetBlend) {
      mat.userData.wetBlend = seeThrough;
      if (mat.userData.dryAlphaTest === undefined) mat.userData.dryAlphaTest = mat.alphaTest;
      mat.transparent = seeThrough || isSeeThrough(fab);
      mat.alphaTest = seeThrough ? 0.02 : mat.userData.dryAlphaTest;
      mat.needsUpdate = true;
    }
  }

  // radiation scanner glow: body (irradiated) and individual garments (radioactive dust)
  setRadiation(body, itemIds = []) {
    this.skinRad.value = body ? 1 : 0;
    for (const it of this.items.values()) for (const m of it.meshes) if (m.material.userData.hv?.hvRad) m.material.userData.hv.hvRad.value = itemIds.includes(it.id) ? 1 : 0;
  }
  // world height of the shower's water line (wet above it) / the bath water (wet below it)
  setWashLine(y) { this.waterU.hvWashLine.value = y; }
  setBathLevel(y) { this.waterU.hvBathLevel.value = y; }

  setWetAll(v) { this.wetAll = v; for (const m of this.skinMats) m.userData.hv.hvWetAll.value = v; }

  // ---- sweat, soiling, blush (painted lazily the first time any of them is needed) ----
  ensureDamp() {
    if (this._damp || !this.surfBody) return;
    this._damp = true;
    const q = this.opts.lowRes ? 0.5 : 1;
    for (const S of [this.surfBody, this.surfFace]) {
      if (!S) continue;
      S.addLayer('damp', Math.round((S === this.surfFace ? 512 : 256) * q)); // the face: fine enough for thin tear tracks
      paintDamp(this, S, { face: S === this.surfFace });
    }
    for (const m of this.skinMats) {
      const S = m === this.surfBody.mesh.material ? this.surfBody : m === this.surfFace?.mesh.material ? this.surfFace : null;
      if (S) m.userData.hv.hvDamp.value = S.layers.damp.tex;
    }
    for (const [key, S] of this.clothSurf) {
      S.addLayer('damp', Math.round(256 * q));
      paintDamp(this, S, { cloth: true });
      for (const it of this.items.values()) for (const mm of it.meshes) if (mm.userData.matKey === key && mm.material.userData.hv?.hvDamp) mm.material.userData.hv.hvDamp.value = S.layers.damp.tex;
    }
  }
  // tears and holes in a garment: a mask in its UV space (created the first time anything is torn)
  ensureCut(key) {
    const S = this.clothSurf.get(key);
    if (!S) return null;
    if (!S.layers.cut) {
      S.addLayer('cut', Math.round(1024 * (this.opts.lowRes ? 0.5 : 1)));
      for (const it of this.items.values()) for (const mm of it.meshes) if (mm.userData.matKey === key && mm.material.userData.hv?.hvCut) mm.material.userData.hv.hvCut.value = S.layers.cut.tex;
    }
    return S.layers.cut;
  }
  // skin and clothes soak separately (washing clears the skin, laundering the clothes)
  setSweat(skin, cloth = skin) { if (skin > 0 || cloth > 0) this.ensureDamp(); this.dampSkin.hvSweat.value = skin; this.dampCloth.hvSweat.value = cloth; }
  setSoil(skin, cloth = skin) { if (skin > 0 || cloth > 0) this.ensureDamp(); this.dampSkin.hvSoil.value = skin; this.dampCloth.hvSoil.value = cloth; }
  setBlush(v) { if (v > 0) this.ensureDamp(); this.dampSkin.hvBlush.value = v; }
  // crying: tears well up and run down the cheeks (streaks stay wet and dry slowly), the eyes
  // glisten, and drops fall from the jaw. intensity 0..1, for `secs` seconds.
  cry(intensity = 0.8, secs = 5) {
    this.ensureDamp();
    if (this.surfFace && !this._tearEnds) this._tearEnds = paintTears(this, this.surfFace);
    const T = this.tears;
    T.level = Math.max(T.level, intensity);
    T.until = Math.max(T.until, T.t + secs);
  }
  get crying() { return this.tears.t < this.tears.until ? this.tears.level : 0; }
  updateTears(dt) {
    const T = this.tears;
    T.t += dt;
    const on = T.t < T.until;
    if (!on && T.run <= 0 && T.wet <= 0 && !this._eyeWet) return;
    // the tear runs down over a couple of seconds; the streak stays wet, then dries over ~40 s
    if (on) { T.run = Math.min(1, T.run + dt * 0.45 * (0.5 + T.level)); T.wet = Math.min(1, T.wet + dt * 1.5); }
    else { T.wet = Math.max(0, T.wet - dt / 40); if (T.wet <= 0) T.run = 0; }
    this.dampSkin.hvTear.value = T.run;
    // the tears wash a clean line through dirt, makeup and blood as they run
    const F = this.surfFace, P = on && F?._tearPath, fx = F?.layers.fx;
    if (P && fx) {
      let any = false;
      for (const s of P) {
        if (s.done || s.u > T.run) continue;
        s.done = true; any = true;
        F.paint('fx', s.p, s.r, (i, t) => { const f = t < 0.6 ? 0.1 : 0.1 + 0.9 * (t - 0.6) / 0.4; fx.data[i] *= f; fx.data[i + 1] *= f; fx.data[i + 2] *= f; });
      }
      if (any) F.flush();
    }
    this.dampSkin.hvTearWet.value = T.wet;
    // glistening eyes: glossier and brighter while crying, easing back afterwards
    const want = on ? T.level : 0;
    this._eyeWet = (this._eyeWet || 0) + (want - (this._eyeWet || 0)) * Math.min(1, dt * (on ? 2 : 0.4));
    if (this._eyeWet < 0.002 && !on) this._eyeWet = 0;
    for (const m of [...this.irisMats, ...this.scleraMats]) {
      if (m.userData.baseRough == null) { m.userData.baseRough = m.roughness ?? 0.5; m.userData.baseEnv = m.envMapIntensity ?? 1; }
      if (m.roughness != null) m.roughness = m.userData.baseRough + (0.02 - m.userData.baseRough) * this._eyeWet;
      m.envMapIntensity = m.userData.baseEnv * (1 + 2.6 * this._eyeWet);
      if (m.emissive) m.emissiveIntensity = 0.06 * this._eyeWet, m.emissive.setRGB(0.6, 0.7, 0.8);
    }
  }
  get sweat() { return this.dampSkin.hvSweat.value; }
  get soil() { return this.dampSkin.hvSoil.value; }
  setHairWet(w) {
    this.hairWet = w;
    for (const m of this.hairMats) m.userData.hv.hvHairWet.value = w;
    this._applySprings();
  }
  // wind (world-space x/z push, roughly 0..1.5): hair and skirts lean with it, on top of their usual settings
  setWind(wx, wz) {
    if (this.floating || !this.springBase.length) return;
    const w = this.hairWet || 0;
    for (const { j, s, hair } of this.springBase) {
      const k = (hair ? 1 : 0.65) * (1 - w * 0.6);
      const p = hair ? s.gravityPower + w * 1.3 : s.gravityPower;
      const gx = s.gravityDir.x * p + wx * k, gy = s.gravityDir.y * p, gz = s.gravityDir.z * p + wz * k;
      const len = Math.hypot(gx, gy, gz) || 1e-6;
      j.settings.gravityDir.set(gx / len, gy / len, gz / len);
      j.settings.gravityPower = len;
    }
  }
  setFloating(f) { this.floating = f; this.animator.floatMode = f; this._applySprings(); }
  _applySprings() {
    const w = this.hairWet;
    for (const { j, s, hair } of this.springBase) {
      // in the tanks every physics bone floats; out of them only hair soaks up water
      if (this.floating) {
        j.settings.gravityDir.set(0, 1, 0);
        j.settings.gravityPower = hair ? 0.06 : 0.03;
        j.settings.dragForce = Math.min(0.92, s.dragForce + (hair ? 0.45 : 0.55));
        j.settings.stiffness = s.stiffness * (hair ? 0.35 : 0.5);
        continue;
      }
      if (!hair) { j.settings.gravityDir.copy(s.gravityDir); j.settings.gravityPower = s.gravityPower; j.settings.dragForce = s.dragForce; j.settings.stiffness = s.stiffness; continue; }
      if (false) {
        j.settings.gravityDir.set(0, 1, 0);
        j.settings.gravityPower = 0.06;
        j.settings.dragForce = Math.min(0.9, s.dragForce + 0.45);
        j.settings.stiffness = s.stiffness * 0.35;
      } else {
        j.settings.gravityDir.copy(s.gravityDir);
        j.settings.gravityPower = s.gravityPower + w * 1.1 + w * 0.2;
        j.settings.dragForce = Math.min(0.92, s.dragForce + w * 0.3);
        j.settings.stiffness = s.stiffness * (1 - 0.65 * w);
      }
    }
  }

  // How far the front of the chest (incl. worn tops) sticks out past the chest bone.
  _measureChestDepth() {
    const chest = this.vrm.humanoid.getRawBoneNode('upperChest') || this.vrm.humanoid.getRawBoneNode('chest');
    if (!chest) return 0.12;
    this.vrm.scene.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.vrm.scene.matrixWorld).invert();
    const c = chest.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    const lim = { body: 0, top: 0 };
    const v = new THREE.Vector3();
    const scan = (geom, key) => {
      const p = geom.attributes.position;
      for (let i = 0; i < p.count; i += 2) {
        v.fromBufferAttribute(p, i);
        if (Math.abs(v.y - (c.y - 0.06)) < 0.12 && Math.abs(v.x - c.x) < 0.14) lim[key] = Math.max(lim[key], v.z - c.z);
      }
    };
    if (this.surfBody) scan(this.surfBody.geometry, 'body');
    for (const it of this.items.values()) if (['top', 'outer', 'onepiece'].includes(it.category)) for (const m of it.meshes) scan(m.geometry, 'top');
    this.chestDepthBody = lim.body;
    this.chestDepthClothed = Math.max(lim.body, lim.top);
    return this.chestDepthClothed;
  }

  // Static snapshot of an item as currently posed, centred, in model units.
  // Shares the item's materials so colours, stains and fabric carry over.
  snapshotItem(id) {
    const it = this.items.get(id);
    if (!it) return null;
    this.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.vrm.scene.matrixWorld).invert();
    const group = new THREE.Group();
    const v = new THREE.Vector3();
    const box = new THREE.Box3();
    const meshes = [];
    for (const m of it.meshes) {
      const src = m.geometry;
      const idx = src.index.array;
      const remap = new Map();
      const used = [];
      for (const i of idx) if (!remap.has(i)) { remap.set(i, used.length); used.push(i); }
      const pos = new Float32Array(used.length * 3);
      const uvSrc = src.attributes.uv;
      const uv = uvSrc ? new Float32Array(used.length * 2) : null;
      used.forEach((oi, ni) => {
        m.getVertexPosition(oi, v);
        v.applyMatrix4(m.matrixWorld).applyMatrix4(inv);
        pos[ni * 3] = v.x; pos[ni * 3 + 1] = v.y; pos[ni * 3 + 2] = v.z;
        box.expandByPoint(v);
        if (uv) { uv[ni * 2] = uvSrc.getX(oi); uv[ni * 2 + 1] = uvSrc.getY(oi); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const ni = new Uint32Array(idx.length);
      for (let k = 0; k < idx.length; k++) ni[k] = remap.get(idx[k]);
      g.setIndex(new THREE.BufferAttribute(ni, 1));
      g.computeVertexNormals();
      meshes.push(new THREE.Mesh(g, m.material));
    }
    const c = box.getCenter(new THREE.Vector3());
    for (const mm of meshes) { mm.geometry.translate(-c.x, -c.y, -c.z); group.add(mm); }
    group.userData.size = box.getSize(new THREE.Vector3()).multiplyScalar(this.look.scale || 1);
    group.userData.scale = this.look.scale || 1;
    return group;
  }

  bone(name) { return this.vrm.humanoid.getRawBoneNode(name) || this.vrm.humanoid.getRawBoneNode('hips'); }
  boneWorld(name, target = new THREE.Vector3()) { return this.bone(name).getWorldPosition(target); }

  update(dt) {
    this.animator.talking = this.face.time < this.face.talkUntil;
    // clearance for folded arms depends on what is currently worn
    const clothed = [...this.items.values()].some((it) => !it.removed && ['top', 'outer', 'onepiece'].includes(it.category));
    const depth = (clothed ? this.chestDepthClothed : this.chestDepthBody) ?? 0.12;
    this.animator.frontOffset = Math.max(0, depth - 0.1);
    this.animator.update(dt);
    this.face.update(dt);
    this.updateTears(dt);
    this.vrm.update(dt);
    this.surfBody?.flush();
    this.surfFace?.flush();
    for (const s of this.clothSurf.values()) s.flush();
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of this.ownedMaterials) m.dispose();
    for (const g of this.ownedGeometries) g.dispose();
    this.vrm.scene.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.surfBody?.dispose(); this.surfFace?.dispose();
    for (const s of this.clothSurf.values()) s.dispose();
    // textures in materials.map are shared per model; only own textures disposed
    if (this.opts.uwTexture) this.opts.uwTexture.dispose();
  }
}
