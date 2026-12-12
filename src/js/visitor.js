// Visitor generation (pure data, seeded) and 3D instantiation/painting.
import * as THREE from 'three';
import { RNG, clamp } from './util.js';
import { SKIN_TONES, HAIR_NATURAL, HAIR_OLD, HAIR_DYED, EYE_COLORS, SCLERA, DISCOLOR_COLORS, clothColor, eyeChoices, hairChoices, skinChoices, nearestSkinIdx, nearestName, allEyes, allHair } from './palettes.js';
import { FIRST_F, FIRST_M, LAST, ORIGINS, OCCUPATIONS, PURPOSES, TRAIT_PURPOSES } from './data.js';
import { WEAPONS, SUBSTANCES, BENIGN, OBJECTS } from './objects.js';
import { chooseUnderwear, composeUnderwear, impressionOf, findUnderwear, IMPRESSIONS } from './vrm/underwear.js';
import { rollBodyShape } from './vrm/shape.js';
import { rollBodyExtras, attachBodyExtras } from './vrm/bodyExtras.js';
import { Character, TEX_POOL } from './vrm/character.js';
import { removableItems } from './vrm/modelConfig.js';
import { applyGrafts } from './vrm/grafts.js';
import * as FX from './vrm/fx.js';
import { paintMeshDamage } from './clothDamage.js';
import { PERSONALITIES, PERSONALITY_WEIGHTS } from './personality.js';
import { pickMotive } from './interrogation.js';

export const CURRENT_YEAR = 2058;

// Cooperative time slicing so heavy CPU work never blocks a frame for long.
export function slicer(budgetMs = 6) {
  let t0 = performance.now();
  return async () => {
    if (performance.now() - t0 < budgetMs) return;
    await new Promise((r) => setTimeout(r, 0));
    t0 = performance.now();
  };
}
export const PROBLEMS = ['invalidPortrait', 'invalidName', 'invalidDetails', 'forgedSeal', 'weapon', 'substance', 'contaminatedClothing', 'discoloredSclera', 'discoloredSkin', 'biteMarks', 'radiation', 'fixedPupils'];
export const PROBLEM_LABEL = {
  invalidPortrait: 'Portrait does not match', invalidName: 'Name does not match', invalidDetails: 'Card details do not match', forgedSeal: 'Forged card (UV seal)',
  weapon: 'Carrying a weapon', substance: 'Carrying an unknown substance', contaminatedClothing: 'Contaminated clothing',
  discoloredSclera: 'Discoloured eyes', discoloredSkin: 'Discoloured skin', biteMarks: 'Bite marks', radiation: 'Irradiated', fixedPupils: 'Unresponsive pupils (early infection)',
  parasites: 'Burrowed parasite ticks',
};
export const ID_PROBLEMS = ['invalidPortrait', 'invalidName', 'invalidDetails', 'forgedSeal'];
export const INFECTION_PROBLEMS = ['discoloredSclera', 'discoloredSkin', 'biteMarks', 'radiation', 'fixedPupils', 'parasites'];

// 50% clean, 0.1% everything, otherwise a decaying number of problems.
// Contaminated clothing doesn't count toward those odds: it is a common extra on top.
// tools: the player's equipment levels. Problems nobody could detect with that kit are left out
// (a problem with at least one way to spot it still appears).
export function rollProblems(rng, tools = null) {
  const core = PROBLEMS.filter((p) => p !== 'contaminatedClothing' && !(p === 'forgedSeal' && tools && tools.id < 1));
  const r = rng.next();
  let out;
  if (r < 0.5) out = [];
  else if (r < 0.501) return PROBLEMS.filter((p) => p === 'contaminatedClothing' || core.includes(p));
  else {
    const ks = [];
    for (let k = 1; k < core.length; k++) ks.push([k, Math.pow(0.48, k - 1)]);
    const k = rng.weighted(ks);
    const pool = core.map((p) => [p, p === 'radiation' ? 1.3 : 1]);
    out = [];
    while (out.length < k && pool.length) {
      const pick = rng.weighted(pool);
      out.push(pick);
      pool.splice(pool.findIndex(([p]) => p === pick), 1);
    }
  }
  if (rng.chance(0.35)) out.push('contaminatedClothing');
  return out;
}

const pickW = (rng, list) => rng.weighted(list);
function lookFor(rng, sex, age) {
  // the player's own colours join the built-in ones (see palettes.js)
  const hairE = age === 'old' && rng.chance(0.75) ? pickW(rng, HAIR_OLD) : rng.chance(0.07) ? pickW(rng, HAIR_DYED) : pickW(rng, hairChoices());
  const eyeE = pickW(rng, eyeChoices());
  const skinE = pickW(rng, skinChoices());
  const j = (c, a) => c.map((v) => clamp(v + rng.float(-a, a)));
  return {
    skinIdx: nearestSkinIdx(skinE.rgb), skinName: skinE.name || null,
    skin: j(skinE.rgb, skinE.custom ? 0.008 : 0.02),
    hair: j(hairE.rgb, 0.03), hairName: hairE.name,
    eye: j(eyeE.rgb, 0.03), eyeName: eyeE.name,
    sclera: SCLERA.normal,
  };
}
function clothSlots(rng, cfg) {
  const slots = {};
  const catOfSlot = {};
  for (const it of Object.values(cfg.items)) if (it.slot && !catOfSlot[it.slot]) catOfSlot[it.slot] = it.category;
  for (const s of ['A', 'B', 'C', 'D']) slots[s] = clothColor(rng, catOfSlot[s] || 'top');
  slots.dark = clothColor(rng, 'shoes').map((v) => v * 0.6);
  slots.light = [rng.float(0.75, 0.95), rng.float(0.75, 0.95), rng.float(0.72, 0.92)];
  return slots;
}
function dateStr(y, m, d) { return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }
function ageRange(age) { return age === 'old' ? [58, 79] : age === 'adult' ? [30, 52] : [18, 32]; }

// adult stature, independent of the avatar's own height (rare very short/tall people included)
export function randomHeightCm(rng, sex, age) {
  const male = sex === 'male';
  let h = rng.gauss(male ? 176 : 163, male ? 8.5 : 7.5);
  if (rng.chance(0.04)) h += rng.gauss(0, 12); // the odd outlier
  if (age === 'old') h -= rng.float(1, 5);
  return Math.round(Math.max(138, Math.min(208, h)));
}

// For each face/hair texture slot, sometimes use another model's texture. Faces
// only come from the same age group and sex (no wrinkles on the young, no lipstick
// on men); the rest from anyone.
function rollTextures(rng, ownId, age, sex) {
  // every feature is drawn at random from every model that has one (the visitor's own model is
  // just one of the options); faces only come from models of the same age group and sex.
  // Back hair (the scalp layer) stays the model's own; front hair strands are shared.
  const out = {};
  for (const [slot, donors] of TEX_POOL) {
    if (slot === 'hairback') continue;
    const pool = [...donors].filter(([id, d]) => (id === ownId || d.lends !== false) && (slot !== 'face' || (d.age === age && d.sex === sex)));
    if (pool.length < 2) continue;
    out[slot] = rng.pick(pool)[0];
  }
  return out;
}

// models: [{ entry, cfg, height }]
export function generateVisitor(seed, models, opts = {}) {
  const rng = new RNG(seed);
  const enabled = models.filter((m) => m.cfg.enabled !== false);
  const pm = opts.premade || null;
  const modelId = pm?.modelId || opts.modelId;
  // a premade keeps its own model even when that model is switched off for random visitors
  const M = modelId ? (pm ? models : enabled).find((m) => m.entry.id === modelId) || enabled[0] : rng.pick(enabled);
  const cfg = M.cfg;
  const sex = cfg.sex;
  const tools = opts.tools || null;
  const canUV = !tools || tools.light >= 2, canGeiger = !tools || tools.geiger >= 1;
  const problems = new Set(opts.problems || rollProblems(rng, tools));
  // height is drawn for the person, not the avatar: the model is scaled to fit it
  const target = pm?.heightCm || randomHeightCm(rng, sex, cfg.age);
  const scale = target / (M.height * 100);
  const heightCm = Math.round(M.height * scale * 100);
  const look = { ...lookFor(rng, sex, cfg.age), slots: clothSlots(rng, cfg), scale };
  // build: its own random stream so existing visitors' other rolls don't shift
  if (!pm) look.shape = rollBodyShape(new RNG((seed ^ 0x5b0d) >>> 0), sex);
  // face and hair textures borrowed from any loaded model (own stream, like the build)
  if (!pm) look.texFrom = rollTextures(new RNG((seed ^ 0x7e11) >>> 0), M.entry.id, cfg.age, sex);
  // styles bought for residents at the Haven tailor turn up on new visitors of the same body now and then
  const styles = !pm && opts.clothingPool?.[M.entry.id];
  if (styles?.length) {
    const srng = new RNG((seed ^ 0x7a11) >>> 0);
    const byItem = {};
    for (const st of styles) if (st.graft ? enabled.some((m) => m.entry.id === st.graft.src) : cfg.items?.[st.itemId]) (byItem[st.itemId] ||= []).push(st);
    const taken = new Set(); // one borrowed garment per kind of clothing
    for (const [itemId, list] of Object.entries(byItem)) {
      if (!srng.chance(0.3)) continue;
      const st = srng.pick(list);
      if (st.graft) {
        // a garment from another model's wardrobe, approved as a good fit: it takes the place of this body's own
        if (taken.has(st.graft.category)) continue;
        taken.add(st.graft.category);
        const replaces = Object.entries(cfg.items).filter(([id, it]) => it.category === st.graft.category && !(pm?.hidden || []).includes(id)).map(([id]) => id);
        (look.grafts ||= []).push({ id: itemId, src: st.graft.src, item: st.graft.item, fabric: st.fabric || null, replaces });
      } else if (st.fabric) (look.itemFabric ||= {})[itemId] = st.fabric;
      if (st.color) (look.itemColor ||= {})[itemId] = st.color;
    }
  }
  if (pm) {
    // the player's choices; names for the ID card come from the nearest palette colour
    Object.assign(look, { skin: pm.look.skin, hair: pm.look.hair, eye: pm.look.eye, slots: { ...look.slots, ...pm.look.slots } });
    // names follow the current palettes, so renamed or newly added custom colours apply
    look.eyeName = nearestName(allEyes(), pm.look.eye) || pm.look.eyeName || look.eyeName;
    look.hairName = nearestName(allHair(), pm.look.hair) || pm.look.hairName || look.hairName;
    look.skinIdx = nearestSkinIdx(look.skin);
  }
  const underwear = chooseUnderwear(rng, sex);
  const first = pm?.first || rng.pick(sex === 'male' ? FIRST_M : FIRST_F);
  const last = pm?.last || rng.pick(LAST);
  const [a0, a1] = ageRange(cfg.age);
  const age = rng.int(a0, a1);
  const dob = dateStr(CURRENT_YEAR - age - (rng.chance(0.5) ? 1 : 0), rng.int(1, 12), rng.int(1, 28));
  const origin = rng.pick(ORIGINS);
  const idNo = `FCR-${rng.int(10, 99)}${String.fromCharCode(65 + rng.int(0, 25))}-${rng.int(1000, 9999)}-${rng.int(100, 999)}`;
  const issued = dateStr(rng.int(2036, 2044), rng.int(1, 12), rng.int(1, 28));
  const identity = { first, last, dob, age, origin, occupation: rng.pick(OCCUPATIONS), sex };
  const card = {
    first, last, dob, sex, heightCm: heightCm + rng.int(-2, 2), eyeName: look.eyeName, origin, idNo, issued,
    seal: 'valid', portrait: { modelId: M.entry.id, look: { ...look, sclera: SCLERA.normal } },
  };
  const personality = pm?.personality && PERSONALITIES[pm.personality] ? pm.personality : new RNG((seed ^ 0x9e75) >>> 0).weighted(PERSONALITY_WEIGHTS);
  // reasons for coming: sometimes one in their own voice
  const pr = new RNG((seed ^ 0x7a2) >>> 0);
  const purpose = TRAIT_PURPOSES[personality] && pr.chance(0.4) ? pr.pick(TRAIT_PURPOSES[personality]) : rng.pick(PURPOSES);
  const answers = { name: `${first} ${last}`, dob, origin, purpose };
  const details = {};

  if (problems.has('invalidPortrait')) {
    // how the portrait is wrong: one colour that doesn't match the face in front of you,
    // another model wearing the visitor's colours, or (rarely) a different person entirely
    const sameSex = enabled.filter((m) => m.cfg.sex === sex && m.entry.id !== M.entry.id);
    const variant = rng.weighted([['hair', 3], ['skin', 3], ['eyes', 2.5], ...(sameSex.length ? [['model', 3], ['person', 1]] : [])]);
    const pl = { ...look, sclera: SCLERA.normal };
    let modelId = M.entry.id;
    const far = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    if (variant === 'hair') {
      let h, tries = 0;
      do { h = pickW(rng, hairChoices().concat(HAIR_DYED, HAIR_OLD)); } while ((far(h.rgb, look.hair) < 0.55 || h.name === look.hairName) && tries++ < 40);
      pl.hair = h.rgb; pl.hairName = h.name;
    } else if (variant === 'skin') {
      const n = SKIN_TONES.length;
      const idx = look.skinIdx < n / 2 ? Math.min(n - 1, look.skinIdx + rng.int(3, 4)) : Math.max(0, look.skinIdx - rng.int(3, 4));
      pl.skin = SKIN_TONES[idx][0]; pl.skinIdx = idx;
    } else if (variant === 'eyes') {
      let e, tries = 0;
      do { e = pickW(rng, eyeChoices()); } while ((far(e.rgb, look.eye) < 0.45 || e.name === look.eyeName) && tries++ < 40);
      pl.eye = e.rgb; pl.eyeName = e.name;
    } else if (variant === 'model') {
      const other = rng.pick(sameSex);
      modelId = other.entry.id;
      pl.slots = clothSlots(rng, other.cfg);
    } else {
      const other = rng.pick(sameSex);
      modelId = other.entry.id;
      Object.assign(pl, lookFor(rng, sex, other.cfg.age), { slots: clothSlots(rng, other.cfg), sclera: SCLERA.normal });
    }
    card.portrait = { modelId, look: pl };
    details.portrait = variant;
  }
  if (problems.has('invalidName')) {
    if (rng.chance(0.5)) answers.name = `${rng.pick(sex === 'male' ? FIRST_M : FIRST_F)} ${last}`;
    else answers.name = `${first} ${rng.pick(LAST)}`;
    if (answers.name === `${first} ${last}`) answers.name = `${first} ${last === 'Voss' ? 'Vance' : 'Voss'}`;
    details.name = answers.name;
  }
  if (problems.has('invalidDetails')) {
    const v = rng.pick(['height', 'eyes', 'dob', 'sex']);
    details.details = v;
    if (v === 'height') card.heightCm = heightCm + (rng.chance(0.5) ? 1 : -1) * rng.int(14, 26);
    if (v === 'eyes') { let e; do { e = pickW(rng, eyeChoices()); } while (e.name === look.eyeName || (look.eyeName.includes('Brown') && e.name.includes('Brown'))); card.eyeName = e.name; }
    if (v === 'dob') { const y = Number(dob.slice(0, 4)) + (rng.chance(0.5) ? 1 : -1) * rng.int(3, 9); answers.dob = dateStr(y, rng.int(1, 12), rng.int(1, 28)); }
    if (v === 'sex') card.sex = sex === 'male' ? 'female' : 'male';
  }
  if (problems.has('forgedSeal')) { card.seal = rng.pick(['missing', 'star5', 'misspelled', 'idmismatch']); details.seal = card.seal; }

  // pockets
  const replaced = (look.grafts || []).flatMap((g) => g.replaces || []);
  const items = removableItems(cfg).filter((it) => !(pm?.hidden || []).includes(it.id) && !replaced.includes(it.id));
  for (const g of look.grafts || []) { const src = models.find((m) => m.entry.id === g.src)?.cfg.items?.[g.item]; if (src) items.push({ id: g.id, ...src }); }
  const pocketItems = items.filter((i) => i.pockets);
  const anyItems = pocketItems.length ? pocketItems : items;
  const pockets = {};
  const put = (type) => { if (!anyItems.length) return; const it = rng.pick(anyItems); (pockets[it.id] = pockets[it.id] || []).push({ type, bad: OBJECTS[type].bad }); };
  if (problems.has('weapon')) put(rng.pick(WEAPONS));
  if (problems.has('substance')) put(rng.pick(SUBSTANCES));
  // everyday belongings: most visitors carry a thing or two
  for (const it of pocketItems) {
    if (!rng.chance(0.4)) continue;
    const n = rng.chance(0.25) ? 2 : 1;
    for (let k = 0; k < n; k++) (pockets[it.id] = pockets[it.id] || []).push({ type: rng.pick(BENIGN), bad: false });
  }

  // clothing
  const clothing = {};
  for (const it of items) clothing[it.id] = it.category === 'shoes' ? (rng.chance(0.6) ? 'mud' : 'none') : rng.chance(0.28) ? 'mud' : 'none';
  if (problems.has('contaminatedClothing') && items.length) {
    const n = Math.min(items.length, rng.weighted([[1, 6], [2, 3], [3, 1]]));
    // only contamination the player has some way of seeing
    const kinds = [['bio', 3], ['chem', 1.5], ['lice', 1.5], ...(canUV ? [['bioUV', 2.5]] : []), ...(canGeiger ? [['rad', 3]] : [])];
    for (const it of rng.shuffle(items).slice(0, n)) clothing[it.id] = rng.weighted(kinds);
  }

  // body
  const allProblems = problems.size === PROBLEMS.length;
  const body = {
    dirt: rng.float(0.45, 1), blood: rng.chance(0.25), grime: rng.float(0.3, 0.8),
    discolor: [], makeup: false, sclera: 'normal', bites: [], burns: [], rad: 0, decoys: [],
    discolorColor: rng.pick(DISCOLOR_COLORS),
  };
  const REG_SKIN = ['forearm', 'upperArm', 'neck', 'thigh', 'calf', 'back', 'abdomen', 'shoulder'];
  if (problems.has('discoloredSkin')) {
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) body.discolor.push(rng.pick(REG_SKIN));
    body.makeup = allProblems || rng.chance(0.55);
  }
  if (problems.has('discoloredSclera')) body.sclera = rng.pick(['yellow', 'red', 'grey', 'black']);
  if (problems.has('biteMarks')) {
    const n = rng.chance(0.3) ? 2 : 1;
    for (let i = 0; i < n; i++) body.bites.push(rng.pick(['forearm', 'hand', 'shoulder', 'calf', 'neck', 'upperArm', 'thigh']));
    body.bitesFaded = canUV && rng.chance(0.45); // old, healed-over bites: barely visible, but they still fluoresce under UV
  }
  if (problems.has('radiation')) {
    body.rad = rng.float(1.5, 4.5);
    // without a Geiger counter, only visibly burned cases turn up
    if (!canGeiger || rng.chance(0.3)) { const n = rng.int(1, 2); for (let i = 0; i < n; i++) body.burns.push(rng.pick(['forearm', 'upperArm', 'back', 'thigh', 'calf', 'abdomen', 'hand'])); }
  }
  // found only after stripping: a package taped to the skin, parasite ticks (own random stream)
  body.extras = rollBodyExtras(seed, problems, clothing);
  if (pm) body.extras.concealed = null; // premade characters can pick up ticks, but smuggle nothing they weren't given
  const infected = INFECTION_PROBLEMS.some((p) => problems.has(p));
  if (rng.chance(infected ? 0.25 : 0.5)) {
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) body.decoys.push({ type: rng.weighted([['cut', 3], ['bruise', 3], ['tattoo', 1]]), region: rng.pick(['forearm', 'upperArm', 'thigh', 'calf', 'shoulder', 'back']) });
  }

  // interrogation outcome
  const idLie = ID_PROBLEMS.filter((p) => problems.has(p));
  let dangerous = false, motive = null, motiveKind = null;
  if (idLie.length) {
    let p = 0.35 + (problems.has('forgedSeal') ? 0.2 : 0) + (problems.has('invalidPortrait') ? 0.15 : 0) + (problems.has('weapon') ? 0.25 : 0);
    dangerous = rng.chance(clamp(p, 0, 0.9));
    const mo = pickMotive(rng, idLie, dangerous);
    motive = mo.verdict; motiveKind = mo.id;
  }
  const severity = (problems.has('fixedPupils') ? 1 : 0) + (problems.has('discoloredSkin') ? 1 : 0) + (problems.has('discoloredSclera') ? 1 : 0) + body.bites.length + (body.rad > 3 ? 1 : 0);
  const cureDays = infected ? clamp(1 + Math.ceil(severity * 0.8) + rng.int(0, 1), 2, 5) : 0;

  const nervous = idLie.length || problems.has('weapon') || problems.has('substance') || (infected && rng.chance(0.6)) ? rng.float(0.3, 0.9) : rng.float(0, 0.2);
  // sweat and (for the terrified) soiling: tendencies, and what already happened on the way here
  const br = new RNG((seed ^ 0x51e7) >>> 0);
  const Pn = PERSONALITIES[personality]?.nervous || 0;
  const hiding = idLie.length > 0 || problems.has('weapon') || problems.has('substance') || infected;
  const coward = !!PERSONALITIES[personality]?.coward;
  let sweatProne = br.chance(0.35) ? br.float(0.45, 1) : br.float(0.05, 0.3);
  if (coward) sweatProne = Math.max(sweatProne, br.float(0.75, 1));
  const fear0 = clamp(Pn * 0.55 + nervous * 0.35 + (hiding ? 0.2 : 0) + (coward ? 0.2 : 0), 0, 1);
  const soilProne = coward ? br.chance(0.85) : br.chance(0.15 + Pn * 0.45);
  const moisture = {
    sweatProne: +sweatProne.toFixed(2),
    sweat: br.chance(0.12 + sweatProne * 0.2) ? +br.float(0.25, 0.7).toFixed(2) : 0, // a long, hot walk
    fear: +fear0.toFixed(2),
    soilProne,
    // only someone already terrified arrives like that
    soil: soilProne && fear0 >= 0.7 && br.chance(coward ? 0.4 : 0.3) ? +br.float(coward ? 0.75 : 0.55, coward ? 1 : 0.9).toFixed(2) : 0,
  };
  const feel = underwearFeel(underwear, sex, personality, seed);
  const { damage, bloody } = rollClothDamage(seed, items, body);

  return {
    id: 'v' + seed.toString(36), seed, modelId: M.entry.id, sex, age: cfg.age, scale, heightCm, look, underwear, moisture, uwFeel: feel,
    identity, card, answers, details, problems: [...problems], pockets, clothing, body, damage, bloody,
    interrogation: idLie.length ? { dangerous, motive, kind: motiveKind } : null,
    // everyone has a personality; premade characters keep the one they were given
    personality,
    premade: pm ? { id: pm.id, personality: pm.personality, voice: pm.voice, hidden: pm.hidden || [], say: pm.say || null } : null,
    cureDays, nervous,
  };
}

// torn and bloodied clothes (own random stream, so the rest of a visitor stays as it was).
// Blood is far likelier on someone who is bleeding, and on clothes that are torn.
const TEARABLE = ['top', 'bottom', 'outer', 'onepiece', 'socks', 'gloves', 'hat', 'accessory'];
function rollClothDamage(seed, items, body) {
  const r = new RNG((seed ^ 0x7ea2) >>> 0);
  const damage = {}, bloody = {};
  const bleeding = body.blood || (body.bites.length > 0 && !body.bitesFaded);
  const nicked = body.decoys.some((d) => d.type === 'cut'); // a small cut: now and then it bled onto something
  const rough = r.chance(0.2); // someone who has been through it: several things torn
  for (const it of items) {
    if (!TEARABLE.includes(it.category)) continue;
    if (r.chance(rough ? 0.65 : 0.15)) {
      const d = { tatters: r.weighted([[0, 2], [1, 4], [2, 3], [3, 1]]), holes: r.weighted([[0, 3], [1, 4], [2, 2], [3, 1]]) };
      if (!d.tatters && !d.holes) d.holes = 1;
      damage[it.id] = d;
    }
    const covers = ['top', 'bottom', 'onepiece', 'outer'].includes(it.category);
    const p = (bleeding ? (covers ? 0.6 : 0.25) : nicked ? (covers ? 0.12 : 0.04) : 0.02) + (damage[it.id] ? (bleeding ? 0.2 : 0.07) : 0);
    if (r.chance(p)) bloody[it.id] = +r.float(0.45, 1).toFixed(2);
  }
  return { damage, bloody };
}

export function correctOutcome(spec) {
  const p = new Set(spec.problems);
  return {
    tank: INFECTION_PROBLEMS.some((x) => p.has(x)),
    interrogate: ID_PROBLEMS.some((x) => p.has(x)),
    dangerous: !!spec.interrogation?.dangerous,
  };
}

// ---- 3D instantiation ---------------------------------------------------------
const REGIONS = {
  forearm: { bones: ['leftLowerArm', 'rightLowerArm'] },
  upperArm: { bones: ['leftUpperArm', 'rightUpperArm'] },
  hand: { bones: ['leftHand', 'rightHand'] },
  neck: { bones: ['neck'] },
  shoulder: { bones: ['leftShoulder', 'rightShoulder', 'leftUpperArm', 'rightUpperArm'], filter: (p, n) => n.y > 0.3 },
  chest: { bones: ['chest', 'upperChest'], filter: (p, n) => n.z > 0.3 },
  abdomen: { bones: ['spine', 'hips'], filter: (p, n) => n.z > 0.4 },
  back: { bones: ['chest', 'upperChest', 'spine'], filter: (p, n) => n.z < -0.4 },
  thigh: { bones: ['leftUpperLeg', 'rightUpperLeg'] },
  calf: { bones: ['leftLowerLeg', 'rightLowerLeg'] },
  foot: { bones: ['leftFoot', 'rightFoot', 'leftToes', 'rightToes'] },
};

function sampleRegion(surf, rng, region) {
  const r = REGIONS[region] || REGIONS.forearm;
  return surf.sampleVertex(rng, r.bones, r.filter) || surf.sampleVertex(rng);
}

export async function paintBody(ch, spec) {
  const tick = slicer();
  const B = ch.surfBody, F = ch.surfFace;
  if (!B) return;
  const rng = new RNG((spec.seed ^ 0x5eed) >>> 0);
  const b = spec.body;
  // where the body bleeds (blood soaks through whatever covers it)
  ch.wounds = new Map();
  // conditions first (cond layer)
  for (const reg of b.discolor) { const v = sampleRegion(B, rng, reg); if (v) { { FX.paintDiscolor(B, v.p, v.n, rng.float(0.07, 0.12), b.discolorColor, rng.int(1, 999)); await tick(); } if (b.makeup) { FX.paintMakeup(B, v.p, v.n, 0.15); await tick(); } } }
  if (b.discolor.length && F && rng.chance(0.5)) {
    let top = -1e9; for (let i = 1; i < F.bindPos.length; i += 3) if (F.bindPos[i] > top) top = F.bindPos[i];
    const v = F.sampleVertex(rng, null, (p, n) => n.z > 0.2 && p.y < top - 0.12);
    if (v) { { FX.paintDiscolor(F, v.p, v.n, 0.035, b.discolorColor, rng.int(1, 999)); await tick(); } if (b.makeup) { FX.paintMakeup(F, v.p, v.n, 0.05); await tick(); } }
  }
  b.bites.forEach((reg, i) => { const v = sampleRegion(B, rng, reg); if (v) { FX.paintBite(B, v.p, v.n, rng.float(0.9, 1.25), rng, true, b.bitesFaded ? 0.18 : 1); if (!b.bitesFaded) ch.wounds.set('bite' + i, { p: v.p, n: v.n, r: 0.035 }); } });
  await tick();
  for (const reg of b.burns) { const v = sampleRegion(B, rng, reg); if (v) { FX.paintBurn(B, v.p, v.n, rng.float(0.04, 0.08), rng.int(1, 999)); await tick(); } }
  await paintDecoys(ch, spec, tick);
  // washable dirt
  const dirt = b.dirt;
  for (let i = 0; i < 7; i++) { const v = sampleRegion(B, rng, rng.pick(['foot', 'calf', 'calf', 'foot'])); if (v) { FX.paintDirt(B, v.p, v.n, rng.float(0.08, 0.16), dirt * rng.float(0.6, 1), rng.int(1, 999)); await tick(); } }
  for (let i = 0; i < 4; i++) { const v = sampleRegion(B, rng, rng.pick(['hand', 'forearm'])); if (v) { FX.paintDirt(B, v.p, v.n, rng.float(0.06, 0.12), dirt * rng.float(0.5, 0.9), rng.int(1, 999)); await tick(); } }
  for (let i = 0; i < 6; i++) { const v = B.sampleVertex(rng); if (v) { FX.paintDirt(B, v.p, v.n, rng.float(0.05, 0.12), dirt * rng.float(0.25, 0.7), rng.int(1, 999)); await tick(); } }
  for (let i = 0; i < 4; i++) { const v = B.sampleVertex(rng); if (v) { FX.paintGrime(B, v.p, v.n, rng.float(0.15, 0.28), b.grime * 0.6, rng.int(1, 999)); await tick(); } }
  if (F) for (let i = 0; i < 3; i++) { const v = F.sampleVertex(rng, null, (p, n) => n.z > 0.4); if (v) { FX.paintDirt(F, v.p, v.n, rng.float(0.02, 0.04), dirt * 0.7, rng.int(1, 999)); await tick(); } }
  if (b.blood) {
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) { const v = sampleRegion(B, rng, rng.pick(['forearm', 'hand', 'chest', 'thigh', 'abdomen'])); if (v) { const r = rng.float(0.025, 0.05); FX.paintBlood(B, v.p, v.n, r, 1, rng.int(1, 999), rng); ch.wounds.set('blood' + i, { p: v.p, n: v.n, r }); await tick(); } }
    if (F && rng.chance(0.4)) { const v = F.sampleVertex(rng, null, (p, n) => n.z > 0.4); if (v) { FX.paintBlood(F, v.p, v.n, 0.015, 1, rng.int(1, 99), rng); await tick(); } }
  }
  ch.applyColors({ ...ch.look, sclera: SCLERA[b.sclera] || SCLERA.normal });
  ch.surfBody.flush(); ch.surfFace?.flush();
  ch.initialDirt = measureDirt(ch);
}

// harmless marks (cuts, bruises, tattoos); each has its own seed so a cure can repaint them in place
async function paintDecoys(ch, spec, tick) {
  const B = ch.surfBody;
  for (let i = 0; i < spec.body.decoys.length; i++) {
    const d = spec.body.decoys[i];
    const rng = new RNG((spec.seed ^ (0xdec0 + i * 7919)) >>> 0);
    const v = sampleRegion(B, rng, d.region);
    if (!v) continue;
    if (d.type === 'cut') { FX.paintCut(B, v.p, v.n, rng.float(0.03, 0.06), rng); ch.wounds?.set('cut' + i, { p: v.p, n: v.n, r: 0.025 }); }
    else if (d.type === 'bruise') FX.paintBruise(B, v.p, v.n, rng.float(0.03, 0.06), rng.int(1, 99));
    else FX.paintTattoo(B, v.p, v.n, rng.float(0.03, 0.05), rng.int(1, 99));
    if (tick) await tick();
  }
}

// a patient leaving the cure tank: infection / radiation marks gone, skin scrubbed clean,
// eyes back to normal. Tattoos and other harmless marks stay.
export async function cureCharacter(ch, spec) {
  spec.cured = true;
  for (const S of [ch.surfBody, ch.surfFace]) {
    if (!S) continue;
    for (const k of ['cond', 'glow']) if (S.layers[k]) { S.layers[k].data.fill(0); S.layers[k].dirty = true; }
    const fx = S.layers.fx;
    if (fx) { const d = fx.data; for (let i = 0; i < d.length; i += 4) { d[i] = 0; d[i + 1] = 0; d[i + 2] = 0; } fx.dirty = true; }
  }
  if (ch.surfBody) await paintDecoys(ch, spec);
  ch.applyColors({ ...ch.look, sclera: SCLERA.normal });
  ch.surfBody?.flush(); ch.surfFace?.flush();
  ch.initialDirt = measureDirt(ch);
}

export function measureDirt(ch) {
  let dirt = 0, makeup = 0;
  for (const s of [ch.surfBody, ch.surfFace]) {
    if (!s) continue;
    const d = s.layers.fx.data;
    for (let i = 0; i < d.length; i += 4) { dirt += d[i] + d[i + 1]; makeup += d[i + 2]; }
  }
  return { dirt, makeup };
}

// rough size of a set of triangles (bind pose bounding-box diagonal, metres)
function trisExtent(surf, tris) {
  const P = surf.bindPos;
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
  const step = Math.max(1, Math.floor(tris.length / 400));
  for (let k = 0; k < tris.length; k += step) for (let j = 0; j < 3; j++) {
    const v = surf.vi(tris[k], j) * 3;
    x0 = Math.min(x0, P[v]); x1 = Math.max(x1, P[v]); y0 = Math.min(y0, P[v + 1]); y1 = Math.max(y1, P[v + 1]); z0 = Math.min(z0, P[v + 2]); z1 = Math.max(z1, P[v + 2]);
  }
  return Math.hypot(x1 - x0, y1 - y0, z1 - z0);
}

// pick triangles by surface area, so big flat parts (lenses, panels) get their fair share
function areaSampler(surf, tris) {
  const P = surf.bindPos, cdf = new Float64Array(tris.length);
  let acc = 0;
  for (let k = 0; k < tris.length; k++) {
    const a = surf.vi(tris[k], 0) * 3, b = surf.vi(tris[k], 1) * 3, c = surf.vi(tris[k], 2) * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    acc += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5 + 1e-9;
    cdf[k] = acc;
  }
  return (rng) => {
    const r = rng.next() * acc;
    let lo = 0, hi = tris.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cdf[mid] < r) lo = mid + 1; else hi = mid; }
    // stamp at the triangle's centre (a corner could sit on the frame edge)
    const t = tris[lo], v0 = surf.vi(t, 0), v1 = surf.vi(t, 1), v2 = surf.vi(t, 2), N = surf.normals;
    const avg = (arr, o) => (arr[v0 * 3 + o] + arr[v1 * 3 + o] + arr[v2 * 3 + o]) / 3;
    return { v: v0, p: new THREE.Vector3(avg(P, 0), avg(P, 1), avg(P, 2)), n: new THREE.Vector3(avg(N, 0), avg(N, 1), avg(N, 2)).normalize() };
  };
}

export async function paintClothing(ch, spec, { washed = false, clean = false } = {}) {
  // clean: laundered long since (Haven residents): no wear, dirt or contamination, but a tear
  // stays torn and a bloodstain fades without ever quite washing out
  if (clean && !Object.keys(spec.damage || {}).length && !Object.keys(spec.bloody || {}).length) return;
  const tick = slicer();
  const rng = new RNG((spec.seed ^ 0xc10) >>> 0);
  for (const it of ch.items.values()) {
    const kind = spec.clothing[it.id] || 'none';
    // paint each part on its own: clear lenses get their own (smaller) marks so they always show
    for (const mesh of it.meshes) {
      const tris = mesh.userData.tris;
      const surf = ch.clothSurf.get(mesh.userData.matKey);
      if (!surf || !tris?.length) continue;
      // a lens: the glass fabric, or any see-through part of a pair of glasses
      const lens = mesh.userData.fabric === 'glass' || (/glass|spectacle|goggle|megane/i.test(it.name) && mesh.material.opacity < 0.6);
      const size = trisExtent(surf, tris);
      const pick = areaSampler(surf, tris);
      const k = Math.min(1, Math.max(0.15, size / 0.45)); // marks shrink on small items
      if (clean) { if (!lens) { paintMeshDamage(ch, it, mesh, pick, spec, { washed: true }); await tick(); } continue; }
      if (!washed && !lens) for (let i = 0; i < 4; i++) { const v = pick(rng); { FX.paintWear(surf, v.p, v.n, rng.float(0.12, 0.22) * k, rng.int(1, 999), tris); await tick(); } }
      const stamps = async (n, fn, r0, r1) => {
        if (lens) n = Math.max(2, Math.ceil(n * 0.75));
        for (let i = 0; i < n; i++) { const v = pick(rng); fn(surf, v.p, v.n, rng.float(r0, r1) * (lens ? Math.min(0.5, k * 1.6) : k), rng.int(1, 999), tris); await tick(); }
      };
      if (kind === 'mud' && !washed) await stamps(rng.int(2, 5), FX.paintMud, 0.05, 0.12);
      if (kind === 'bio') await stamps(rng.int(3, 5), FX.paintSlime, 0.05, 0.11);
      if (kind === 'bioUV') await stamps(rng.int(3, 6), FX.paintUVStain, 0.05, 0.1);
      if (kind === 'chem') await stamps(rng.int(2, 4), FX.paintChem, 0.05, 0.1);
      if (kind === 'lice') await stamps(rng.int(3, 5), FX.paintLice, 0.12, 0.2);
      // tears, holes and blood (own random stream per part; laundering fades blood but can't mend a tear)
      if (!lens) { paintMeshDamage(ch, it, mesh, pick, spec, { washed }); await tick(); }
    }
  }
  for (const s of ch.clothSurf.values()) s.flush();
}

export async function buildVisitorCharacter(spec, modelsById, { lowRes = false, fx = true, cleanClothes = false } = {}) {
  const M = modelsById[spec.modelId];
  const uwCanvas = await composeUnderwear(spec.underwear, lowRes ? 1024 : 2048);
  const uwTex = new THREE.CanvasTexture(uwCanvas);
  uwTex.flipY = false; uwTex.colorSpace = THREE.SRGBColorSpace; uwTex.anisotropy = 8;
  const hidden = [...(spec.premade?.hidden || []), ...(spec.look.grafts || []).flatMap((g) => g.replaces || [])];
  const ch = await Character.create(M.entry, M.cfg, spec.look, { uwTexture: uwTex, lowRes, fx, hiddenItems: hidden.length ? hidden : undefined });
  if (spec.look.grafts?.length) await applyGrafts(ch, spec.look.grafts, modelsById);
  await paintBody(ch, spec);
  await paintClothing(ch, spec, { washed: !!spec.cured, clean: cleanClothes });
  if (spec.cured) await cureCharacter(ch, spec);
  attachBodyExtras(ch, spec);
  ch.spec = spec;
  const PT = PERSONALITIES[spec.personality || spec.premade?.personality];
  ch.animator.setPersonality(new RNG((spec.seed ^ 0xa11) >>> 0), Math.max(spec.nervous || 0, PT?.nervous || 0));
  if (PT) {
    Object.assign(ch.animator.personality, { styles: PT.styles.slice(), gesture: PT.gesture, idle: PT.idle || {}, pace: PT.pace || 1, kind: spec.personality || spec.premade?.personality });
    ch.animator.armStyle = PT.styles[0];
  }
  return ch;
}

// how someone feels about their own underwear: usually what it typically says, sometimes their own view
export function underwearFeel(underwear, sex, personality, seed) {
  const ur = new RNG((seed ^ 0x0f3e) >>> 0);
  const feel = {};
  const own = (typical) => {
    if (!ur.chance(0.25)) return typical;
    const lean = { shy: 'embarrassing', nervous: 'embarrassing', coward: 'embarrassing', proud: 'sexy', cheerful: 'cute', chatty: 'silly', grumpy: 'plain', stoic: 'plain', weary: 'plain', polite: 'elegant', flirt: 'sexy', energetic: 'cute', drunk: 'silly', tsundere: 'embarrassing', competitive: 'plain', hothead: 'plain' }[personality];
    return lean && ur.chance(0.5) ? lean : ur.pick(IMPRESSIONS.map(([v]) => v));
  };
  for (const part of ['bottom', 'bra']) {
    const u = underwear[part];
    if (!u) continue;
    let typical = impressionOf(part === 'bra' ? 'bras' : 'bottoms', findUnderwear(part === 'bra' ? 'bras' : 'bottoms', u.name || u.file), sex);
    if (u.print) { const pi = impressionOf('prints', findUnderwear('prints', u.print.file), sex); if (pi && pi !== 'none') typical = pi; }
    feel[part] = { typical, own: own(typical) };
  }
  return feel;
}

// a fresh set for another day (the same all day, different the next)
export function dailyUnderwear(spec, day) {
  const seed = ((spec.seed ^ Math.imul(day + 1, 0x9e3779b1)) >>> 0);
  const underwear = chooseUnderwear(new RNG(seed), spec.sex);
  return { underwear, uwFeel: underwearFeel(underwear, spec.sex, spec.personality, seed) };
}
