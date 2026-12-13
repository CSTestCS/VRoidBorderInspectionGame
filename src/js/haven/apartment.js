// Residents' apartments. Each room is built from the resident it belongs to: personality sets the
// palette and the mood of the place, their hobby, job, family, favourite food and past leave things
// lying about, and whatever they are hiding is hidden somewhere in it. Everything is derived from
// the resident's seed, so a room looks the same every visit and no two rooms are alike.
import * as THREE from 'three';
import { Place, signTex } from './place.js';
import { RNG, sexed } from '../util.js';
import { OBJECTS } from '../objects.js';
import { profileOf } from './personal.js';
import { toneOf } from './talk.js';
import { tierOf } from './hangout.js';
import { thingName } from './cases.js';

const SEAT = 0.46;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const nameOf = (r) => `${r.spec.card.first} ${r.spec.card.last}`;

// wall / accent colours by personality (jittered per resident)
const PALETTE = {
  cheerful: [[0xf4d35e, 0xee964b], [0xf6bd60, 0xf28482], [0xa8e6cf, 0xff8b94]],
  friendly: [[0xe9c46a, 0x2a9d8f], [0xf1dca7, 0xd08c60], [0xcbe4b4, 0xe76f51]],
  chatty: [[0xffcad4, 0x9d8189], [0xf7d6e0, 0x5d4e6d], [0xfde2e4, 0xbcd4e6]],
  shy: [[0xdde5f0, 0xb8c0ff], [0xe8dff5, 0xfce1e4], [0xd8e2dc, 0xffcad4]],
  nervous: [[0xe0e1dd, 0x778da9], [0xd6ccc2, 0x9a8c98], [0xedede9, 0xa3b18a]],
  coward: [[0xd9d9d9, 0x6b705c], [0xcfd8dc, 0x8d99ae], [0xe5e5e5, 0x9c89b8]],
  calm: [[0xcad2c5, 0x52796f], [0xe9edc9, 0x588157], [0xd8e2dc, 0x7f9c96]],
  polite: [[0xf0ead2, 0x6c584c], [0xede0d4, 0x7f5539], [0xe6ccb2, 0x9c6644]],
  proud: [[0x6d2e46, 0xd4af37], [0x2b2d42, 0xc9a227], [0x5f0f40, 0xfb8b24]],
  stoic: [[0x8d8d8d, 0x3d405b], [0xa3a3a3, 0x2f3e46], [0x9a9a8a, 0x354f52]],
  grumpy: [[0x7f7f6a, 0x5e503f], [0x8a817c, 0x463f3a], [0x6b705c, 0x3f4238]],
  suspicious: [[0x4a4e69, 0x9a8c98], [0x3c3f41, 0x7a7d7d], [0x52525b, 0x8b8c89]],
  weary: [[0xb7b7a4, 0x6b705c], [0xa5a58d, 0x7d6b5d], [0xc2b8a3, 0x6f5e53]],
  hothead: [[0x9b2226, 0x3d3d3d], [0x7f3b2b, 0x2b2b2b], [0xae2012, 0x463f3a]],
  energetic: [[0x80ed99, 0xff9f1c], [0xffbf69, 0x2ec4b6], [0x9bf6ff, 0xff70a6]],
  drunk: [[0x8d6e63, 0x5d4037], [0xa1887f, 0x6d4c41], [0x9c7a5b, 0x4e342e]],
  flirt: [[0xffc2d1, 0xb5179e], [0xe0aaff, 0x7b2cbf], [0xffb3c6, 0xc9184a]],
  competitive: [[0x1d3557, 0xe63946], [0x283618, 0xdda15e], [0x14213d, 0xfca311]],
  tsundere: [[0xffd6e0, 0x6a4c93], [0xe9edc9, 0xff8fab], [0xcdb4db, 0x3a3a5a]],
};

// which tools give away something hidden, and how
export const STASH_KIND = (type) => {
  const o = OBJECTS[type];
  if (!o) return 'paper';
  if (o.kind === 'weapon') return 'metal';
  if (type === 'vial' || type === 'spores') return 'rad';
  return 'residue';
};

// residents at home this part of the day, and who has a friend round
export function homeState(residents, sched, dayKey, ti) {
  const out = new Set(Object.values(sched).flat().map((r) => r.id));
  const home = residents.filter((r) => !r.gone && !(r.away && r.away > dayKey) && !out.has(r.id));
  const friendOf = new Map(), visiting = new Map();
  for (const h of home) {
    if (visiting.has(h.id) || friendOf.has(h.id)) continue;
    const rng = new RNG(((h.spec.seed ^ Math.imul(dayKey + 3, 0x45d9f3b) ^ (ti * 977)) >>> 0));
    if (!rng.chance(0.32)) continue;
    const P = profileOf(h, residents);
    const pals = P.ties.filter((t) => t.kind !== 'grudge').map((t) => home.find((o) => o.id === t.id)).filter((o) => o && !friendOf.has(o.id) && !visiting.has(o.id));
    if (!pals.length) continue;
    const f = rng.pick(pals);
    friendOf.set(h.id, f.id); visiting.set(f.id, h.id);
  }
  return { home: new Set(home.map((r) => r.id)), friendOf, visiting };
}

// ------------------------------------------------------------------------------------------------
export function buildApartment(scene, r, residents, { home = true, dayKey = 0, ti = 0 } = {}) {
  const P = new Place(scene);
  const s = r.spec, pers = s.personality || 'calm';
  const rng = new RNG(((s.seed || 1) * 2246822519 ^ 0xa9a7) >>> 0);
  const prof = profileOf(r, residents);
  P.id = 'apt:' + r.id;
  P.indoor = true;
  P.apt = r;
  P.looks = []; // { mesh, title, text, learn: [key, note] }
  P.searchables = []; // { mesh, name, stash? }
  P.dark = !home;
  const W = rng.float(5.2, 6.8), D = rng.float(5.2, 6.6), H = 2.75;
  const flip = rng.chance(0.5) ? 1 : -1;
  P.size = { W, D, H, flip };
  const tidy = { nervous: 1, polite: 1, calm: 0.8, stoic: 0.9, proud: 0.9, suspicious: 0.6, shy: 0.7, cheerful: 0.5, friendly: 0.5, chatty: 0.3, coward: 0.6, grumpy: 0.25, weary: 0.1, hothead: 0.35, energetic: 0.3, drunk: 0.05, flirt: 0.55, competitive: 0.8, tsundere: 0.85 }[pers] ?? 0.5;

  // ---- materials
  const [wallC, accentC] = rng.pick(PALETTE[pers] || PALETTE.calm);
  const jit = (c, a = 0.05) => new THREE.Color(c).offsetHSL(rng.float(-a, a), rng.float(-a, a), rng.float(-a, a));
  const wallMat = P.mat('aptwall', 'plaster', [2, 1], { color: jit(wallC) });
  const accent = P.std({ color: jit(accentC), roughness: 0.75 });
  const floorKind = rng.pick(['wood', 'wood', 'tiles', 'carpet']);
  const floorMat = floorKind === 'carpet' ? P.std({ color: jit(rng.pick([0x6b5b4b, 0x4a5a6a, 0x7a5a5a, 0x5a6a4a])), roughness: 0.95 }) : P.mat('aptfloor', floorKind === 'tiles' ? 'tiles' : 'planks', [3, 3], floorKind === 'tiles' ? { color: jit(0xd8d2c4) } : {});
  const wood = P.mat('aptwood', 'wood', [1, 1], { color: jit(rng.pick([0x8a6a4a, 0x6a4a32, 0xa07850, 0x5a3a28])) });
  const dark = P.std({ color: 0x2a2624, roughness: 0.6 });
  const metal = P.std({ color: 0x8a8d90, metalness: 0.7, roughness: 0.35 });
  const cloth = (c) => P.std({ color: jit(c, 0.04), roughness: 0.95 });
  const paper = P.std({ color: 0xeee6d2, roughness: 0.9 });

  // ---- shell: floor, ceiling, four walls (a door gap in the south wall)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorMat); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; P.group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), P.std({ color: 0xe8e4dc, roughness: 0.95 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; P.group.add(ceil);
  P.wall(-W / 2, -D / 2, W / 2, -D / 2, H, wallMat);
  P.wall(-W / 2, -D / 2, -W / 2, D / 2, H, wallMat);
  P.wall(W / 2, -D / 2, W / 2, D / 2, H, wallMat);
  const doorX = flip * (W / 2 - 1.1);
  P.wall(-W / 2, D / 2, doorX - 0.55, D / 2, H, wallMat);
  P.wall(doorX + 0.55, D / 2, W / 2, D / 2, H, wallMat);
  P.box(1.1, H - 2.2, 0.25, wallMat, doorX, 2.2 + (H - 2.2) / 2, D / 2);
  // skirting in the accent colour
  P.box(W, 0.1, 0.04, accent, 0, 0.05, -D / 2 + 0.14, { cast: false });
  const door = P.box(1.0, 2.15, 0.06, P.std({ color: jit(0x5a3d2b), roughness: 0.7 }), doorX, 1.08, D / 2 + 0.02);
  P.exit(door, 'Leave the apartment', 'square');
  P.spawn = { pos: new THREE.Vector3(doorX, 0, D / 2 - 0.8), yaw: 0 };
  P.arrive = { square: P.spawn };
  // nervous people lock up: extra bolts, a chair wedged under the handle
  if (pers === 'nervous' || pers === 'coward' || pers === 'suspicious') {
    for (let i = 0; i < (pers === 'suspicious' ? 4 : 3); i++) P.box(0.1, 0.04, 0.04, metal, doorX + 0.38, 0.9 + i * 0.22, D / 2 - 0.03, { cast: false });
  }

  // ---- windows on the north wall: daylight comes in here (lit from outside even with the lamps off)
  const nWin = W > 6 ? 2 : 1;
  P.winLights = []; P.windowXs = [];
  for (let i = 0; i < nWin; i++) {
    const wx = nWin === 1 ? -flip * W * 0.12 : (i - 0.5) * W * 0.45;
    P.windowXs.push(wx);
    P.box(1.25, 1.15, 0.05, P.windowMat(false), wx, 1.55, -D / 2 + 0.14, { cast: false });
    P.box(1.4, 0.06, 0.22, wood, wx, 0.95, -D / 2 + 0.22);
    P.box(0.05, 1.15, 0.06, wood, wx, 1.55, -D / 2 + 0.17, { cast: false });
    // curtains
    const cc = cloth(rng.pick([accentC, 0xe8dcc8, 0x8a2a2a, 0x2a3a6a, 0xd8c0a0]));
    for (const sx of [-0.78, 0.78]) P.box(0.3, 1.6, 0.05, cc, wx + sx, 1.5, -D / 2 + 0.2, { cast: false });
    const L = new THREE.SpotLight(0xdde8ff, 0, 12, 0.9, 0.7, 1.2);
    L.position.set(wx, 2.2, -D / 2 - 0.6);
    L.target.position.set(wx * 0.5, 0, D * 0.15);
    L.castShadow = i === 0; if (L.castShadow) { L.shadow.mapSize.set(512, 512); L.shadow.bias = -0.002; }
    P.group.add(L, L.target);
    P.winLights.push(L);
  }
  P.windowGlow = (k, color) => { for (const L of P.winLights) { L.intensity = k * 9; L.color.copy(color); } };

  // ---- lamps: a ceiling light and a bedside lamp (off when nobody's home)
  P.lamp(0, H - 0.12, 0, { color: rng.pick([0xffd9a0, 0xffe6c0, 0xfff1dc]), intensity: 5, distance: 10, shadow: true, bulbR: 0.12 });

  // ---- bed against the side wall, at the window end
  const bedX = flip * (W / 2 - 0.85), bedZ = -D / 2 + 1.25;
  const messy = rng.chance(1 - tidy);
  P.box(1.4, 0.32, 2.05, wood, bedX, 0.2, bedZ, { collide: true });
  const sheets = cloth(rng.pick([0xf0ece4, 0xe6eef4, 0xf4e8ec, 0xeae6d8]));
  P.box(1.32, 0.14, 1.95, sheets, bedX, 0.43, bedZ);
  const blanket = cloth(rng.pick([accentC, 0x6a2a3a, 0x2a4a6a, 0x5a6a3a, 0xc89a5a, 0x9a7ab0, 0xe0a0b0]));
  const bl = P.box(1.36, 0.06, messy ? 1.0 : 1.3, blanket, bedX + (messy ? flip * -0.1 : 0), 0.52, bedZ + (messy ? 0.4 : 0.3), { ry: messy ? rng.float(-0.3, 0.3) : 0 });
  P.box(0.55, 0.12, 0.35, sheets, bedX, 0.56, bedZ - 0.75);
  P.box(1.4, 0.8, 0.08, wood, bedX, 0.4, bedZ - 1.02);
  const bedSpot = { pos: new THREE.Vector3(bedX - flip * 0.62, 0, bedZ + 0.2), yaw: flip > 0 ? -Math.PI / 2 : Math.PI / 2, pose: 'sit', seatH: 0.5, tag: 'bed' };
  P.spots.push(bedSpot);
  P.searchables.push({ mesh: bl, name: 'under the bed', where: 'bed' });
  // nightstand with a lamp
  const nsX = bedX - flip * 0.15, nsZ = bedZ - 1.45 + 0.05;
  const ns = P.box(0.45, 0.5, 0.4, wood, flip * (W / 2 - 0.3), 0.25, bedZ + 1.35, { collide: true });
  P.lamp(flip * (W / 2 - 0.3), 0.78, bedZ + 1.35, { color: 0xffc98a, intensity: 1.6, distance: 4, bulbR: 0.07 });
  P.cyl(0.11, 0.14, 0.16, accent, flip * (W / 2 - 0.3), 0.84, bedZ + 1.35, { seg: 12 });
  P.searchables.push({ mesh: ns, name: 'the nightstand drawer', where: 'nightstand' });
  void nsX; void nsZ;

  // ---- dresser on the opposite wall from the bed (custom underwear goes in here)
  const drX = -flip * (W / 2 - 0.3), drZ = -D / 2 + 1.0;
  const dresser = P.box(0.5, 0.95, 1.1, wood, drX, 0.48, drZ, { collide: true });
  for (let i = 0; i < 3; i++) { P.box(0.02, 0.24, 0.95, P.std({ color: jit(0x5a3d2b), roughness: 0.6 }), drX + flip * 0.26, 0.2 + i * 0.29, drZ, { cast: false }); P.box(0.04, 0.03, 0.12, metal, drX + flip * 0.28, 0.2 + i * 0.29, drZ, { cast: false }); }
  P.dresser = dresser;
  P.exit(dresser, `${s.card.first}'s dresser`, 'dresser');
  P.searchables.push({ mesh: dresser, name: 'the dresser drawers', where: 'dresser' });
  // a mirror over it, for the vain and the careful
  if (['proud', 'cheerful', 'polite', 'chatty'].includes(pers) || rng.chance(0.3)) P.box(0.04, 0.9, 0.6, P.std({ color: 0xc8d0d8, metalness: 0.95, roughness: 0.05 }), drX + flip * 0.23, 1.55, drZ, { cast: false });

  // ---- table and two chairs (where they eat, play cards, have tea)
  const tX = -flip * (W / 2 - 1.3), tZ = D * 0.12;
  P.box(1.0, 0.05, 0.8, wood, tX, 0.74, tZ, { collide: true });
  for (const [lx, lz] of [[-0.42, -0.32], [0.42, -0.32], [-0.42, 0.32], [0.42, 0.32]]) P.box(0.05, 0.72, 0.05, wood, tX + lx, 0.36, tZ + lz);
  const chair = (cz, yaw) => {
    const g = new THREE.Group(); g.position.set(tX, 0, cz); g.rotation.y = yaw; P.group.add(g);
    P.box(0.45, 0.05, 0.45, wood, 0, SEAT - 0.03, 0, { parent: g });
    P.box(0.45, 0.5, 0.05, wood, 0, SEAT + 0.25, -0.21, { parent: g });
    for (const [lx, lz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]]) P.box(0.04, SEAT - 0.05, 0.04, wood, lx, (SEAT - 0.05) / 2, lz, { parent: g });
    P.spot(tX, cz, yaw, 'sit', { seatH: SEAT, table: true, tag: 'chair' });
  };
  chair(tZ - 0.74, 0); chair(tZ + 0.74, Math.PI);
  // a tablecloth for the homely
  if (['polite', 'friendly', 'cheerful', 'calm'].includes(pers)) P.box(0.9, 0.01, 0.7, cloth(rng.pick([0xf4f0e6, 0xe8c8c8, 0xc8d8e8])), tX, 0.77, tZ, { cast: false });

  // ---- kitchenette: a counter, a stove and a cupboard (their favourite food is in it)
  const kX = -flip * (W / 2 - 0.35), kZ = D / 2 - 1.1;
  const counter = P.box(0.6, 0.9, 1.4, P.std({ color: jit(0xd8d0c0), roughness: 0.5 }), kX, 0.45, kZ, { collide: true });
  P.box(0.6, 0.04, 1.4, P.std({ color: 0x3a3a3a, roughness: 0.4 }), kX, 0.92, kZ);
  P.cyl(0.12, 0.12, 0.03, dark, kX, 0.955, kZ - 0.3, { seg: 16 });
  P.cyl(0.12, 0.12, 0.03, dark, kX, 0.955, kZ + 0.05, { seg: 16 });
  const cup = P.box(0.35, 0.6, 1.2, P.std({ color: jit(0xcfc6b4), roughness: 0.6 }), kX + flip * 0.12, 1.85, kZ, { cast: false });
  P.searchables.push({ mesh: cup, name: 'the kitchen cupboard', where: 'cupboard' });
  P.looks.push({ mesh: counter, title: 'Kitchen corner', text: `A small stove and a cupboard. Inside, carefully rationed: ${prof.food}. More of it than anything else.`, learn: ['food', `Loves ${prof.food}`] });

  // ---- bookshelf or open shelves along the south wall
  const shX = flip * (W / 2 - 1.7) * (doorX > 0 ? -1 : 1) * 0.2, shZ = D / 2 - 0.25;
  const shelf = P.box(1.3, 1.6, 0.32, wood, shX, 0.8, shZ, { collide: true });
  const books = Math.round(rng.float(2, 10) * (/read|book|library|letter|diary/.test(prof.hobby) ? 2 : 1));
  for (let i = 0; i < Math.min(18, books); i++) {
    const row = i % 3, k = Math.floor(i / 3);
    P.box(0.06, rng.float(0.2, 0.28), 0.2, P.std({ color: new THREE.Color().setHSL(rng.float(0, 1), 0.4, 0.35), roughness: 0.8 }), shX - 0.55 + k * 0.08 + rng.float(0, 0.02), 0.32 + row * 0.5, shZ - 0.02, { cast: false });
  }
  P.looks.push({ mesh: shelf, title: 'Shelves', text: books > 10 ? `Crammed with salvaged books, spines cracked from rereading. A well-thumbed one lies open: ${s.card.first} reads a lot.` : books > 4 ? 'A few books, a candle stub, odds and ends.' : 'Nearly bare. A couple of books nobody has opened.' });

  // ---- rug, plants, pictures: the personality of the place
  P.box(rng.float(1.6, 2.4), 0.012, rng.float(1.2, 1.8), cloth(rng.pick([accentC, 0x8a3a2a, 0x3a5a7a, 0x9a8a5a, 0x6a4a6a])), rng.float(-0.4, 0.4), 0.006, rng.float(-0.3, 0.6), { cast: false, ry: rng.float(-0.1, 0.1) });
  const plants = Math.round({ cheerful: 4, calm: 4, friendly: 3, polite: 2, shy: 2, chatty: 2, tsundere: 3, energetic: 2, flirt: 2 }[pers] ?? rng.int(0, 1)) + (/seedling|flower|garden/.test(prof.hobby) ? 3 : 0);
  const leaf = P.std({ color: jit(0x4a7a3a, 0.08), roughness: 0.8 });
  for (let i = 0; i < plants; i++) {
    const px = rng.float(-W / 2 + 0.5, W / 2 - 0.5), pz = -D / 2 + 0.35;
    P.cyl(0.1, 0.08, 0.18, P.std({ color: jit(0xb05a3a), roughness: 0.8 }), px, 0.09 + (i % 2 ? 0.95 : 0), pz, { seg: 10 });
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.float(0.13, 0.22), 0), leaf); bush.position.set(px, 0.3 + (i % 2 ? 0.95 : 0), pz); bush.castShadow = true; P.group.add(bush);
  }
  // framed pictures / posters on the walls
  const frames = { chatty: 4, friendly: 3, cheerful: 3, shy: 2, polite: 2, proud: 2, flirt: 4, competitive: 3, energetic: 2 }[pers] ?? rng.int(0, 2);
  for (let i = 0; i < frames; i++) {
    const fx = rng.float(-W / 2 + 0.8, W / 2 - 0.8);
    const fc = new THREE.Color().setHSL(rng.float(0, 1), rng.float(0.2, 0.6), rng.float(0.3, 0.7));
    P.box(rng.float(0.35, 0.7), rng.float(0.3, 0.6), 0.03, P.std({ color: fc, roughness: 0.6 }), fx, rng.float(1.5, 1.9), D / 2 - 0.14, { cast: false });
  }
  // a family photograph on the nightstand (tells you about who they had)
  const photo = P.box(0.16, 0.2, 0.03, P.std({ color: 0xd8c8a8, roughness: 0.5 }), flip * (W / 2 - 0.3) - flip * 0.1, 0.62, bedZ + 1.25, { ry: flip > 0 ? -1.2 : 1.2, cast: false });
  P.looks.push({ mesh: photo, title: 'A photograph', text: /lost|died|killed|nobody/i.test(prof.family) ? `An old photograph, creased and soft from handling. ${s.card.first} with people who aren't here any more.` : `A photograph of ${s.card.first} with family. Someone's written on the back: "${/sister|brother|cousin/.test(prof.family) ? 'come find us' : 'we\'ll see you soon'}."`, learn: ['family', `Family: ${prof.family.replace(/^([A-Z])/, (c) => c.toLowerCase())}`] });

  // ---- personality touches
  const touch = {
    shy: () => { const b = P.box(0.22, 0.22, 0.16, cloth(rng.pick([0xe8c8a8, 0xf0d0e0, 0xc8d8f0])), bedX - flip * 0.2, 0.62, bedZ - 0.55); P.looks.push({ mesh: b, title: 'A stuffed toy', text: 'A worn stuffed bear, propped against the pillow. One ear has been sewn back on more than once.' }); },
    proud: () => { const t = P.cyl(0.06, 0.09, 0.3, P.std({ color: 0xd4af37, metalness: 0.9, roughness: 0.25 }), drX, 1.1, drZ - 0.3, { seg: 12 }); P.looks.push({ mesh: t, title: 'A trophy', text: 'A tarnished trophy, polished on one side only: the side that faces the room.' }); },
    weary: () => { for (let i = 0; i < 4; i++) P.cyl(0.035, 0.04, 0.24, P.std({ color: 0x3a6a3a, roughness: 0.2, transparent: true, opacity: 0.7 }), tX + rng.float(-0.3, 0.3), 0.89, tZ + rng.float(-0.25, 0.25), { seg: 8 }); const l = P.box(0.6, 0.25, 0.5, cloth(0x6a6a7a), rng.float(-0.5, 0.5), 0.12, D / 2 - 0.9); P.looks.push({ mesh: l, title: 'A pile of laundry', text: 'Clothes in a heap. Some of it has been there for a while.' }); },
    polite: () => { const t = P.cyl(0.08, 0.07, 0.12, P.std({ color: 0xf4f0f0, roughness: 0.2 }), tX + 0.2, 0.83, tZ, { seg: 14 }); P.looks.push({ mesh: t, title: 'A tea set', text: 'A chipped porcelain teapot with matching cups, set out as if guests were expected.' }); },
    cheerful: () => { for (let i = 0; i < 9; i++) P.box(0.16, 0.18, 0.01, P.std({ color: new THREE.Color().setHSL(i / 9, 0.7, 0.6), side: THREE.DoubleSide }), -W / 2 + 0.6 + i * (W - 1.2) / 8, H - 0.3, -D / 2 + 0.2, { cast: false }); },
    suspicious: () => { const b = P.box(1.0, 0.7, 0.02, P.std({ color: 0xb08a5a, roughness: 0.9 }), 0, 1.6, D / 2 - 0.14, { cast: false }); P.looks.push({ mesh: b, title: 'A corkboard', text: 'Notes pinned up with string between them: who comes and goes from the gate, at what time. The Haven, watched.' }); },
    grumpy: () => { const d = P.cyl(0.22, 0.22, 0.04, P.std({ color: 0x2a2a2a, roughness: 0.8 }), -flip * (W / 2 - 0.14), 1.6, -0.6, { seg: 20 }); d.rotation.z = Math.PI / 2; P.looks.push({ mesh: d, title: 'A dartboard', text: 'A dartboard. There\'s a scrap of paper pinned to the bullseye; you can\'t read the name, the darts have shredded it.' }); },
    calm: () => { for (let i = 0; i < 3; i++) P.cyl(0.03, 0.03, rng.float(0.08, 0.18), P.std({ color: 0xf4ecd8, emissive: home ? 0x331a00 : 0, roughness: 0.6 }), tX + rng.float(-0.3, 0.3), 0.83, tZ + rng.float(-0.2, 0.2), { seg: 8 }); },
    nervous: () => { P.looks.push({ mesh: door, title: 'The door', text: 'Three extra bolts, all fitted from the inside. Someone here sleeps badly.' }); },
    coward: () => { P.looks.push({ mesh: door, title: 'The door', text: 'Extra bolts and a chair-shaped scuff on the floor: something gets wedged under the handle at night.' }); },
    stoic: () => {},
    hothead: () => { const b = P.box(0.3, 0.3, 0.02, P.std({ color: 0xd8cfc0, roughness: 0.9 }), -flip * (W / 2 - 0.13), 1.4, 0.4, { ry: Math.PI / 2, cast: false }); P.looks.push({ mesh: b, title: 'A patched wall', text: 'A square of fresh plaster at fist height, not quite the same colour as the rest. There\'s another one lower down.' }); },
    energetic: () => { const r = P.cyl(0.25, 0.25, 0.02, P.std({ color: 0x3a7a3a, roughness: 0.7 }), bedX + flip * 0.6, 0.01, bedZ + 1.1, { seg: 20 }); P.looks.push({ mesh: r, title: 'A skipping rope and a worn mat', text: 'An exercise mat worn through in the middle, a skipping rope coiled on top, and a list on the wall: push-ups, laps, a number crossed out and beaten every day.' }); },
    drunk: () => { for (let i = 0; i < 5; i++) P.cyl(0.035, 0.04, 0.26, P.std({ color: rng.pick([0x2a5a2a, 0x5a3a1a, 0x8a6a2a]), roughness: 0.15, transparent: true, opacity: 0.8 }), rng.float(-W / 3, W / 3), 0.13, rng.float(-D / 3, D / 3), { seg: 8 }); const j = P.cyl(0.16, 0.18, 0.4, P.std({ color: 0x8a6a4a, roughness: 0.8 }), tX - 0.35, 0.2, tZ + 0.45, { seg: 12 }); P.looks.push({ mesh: j, title: 'A brewing crock', text: 'A covered crock that smells powerfully of fermenting fruit. Empty bottles are scattered around the room, a few rolled under the bed.' }); },
    flirt: () => { const m = P.box(0.5, 0.7, 0.03, P.std({ color: 0xd8dde4, metalness: 0.9, roughness: 0.05 }), drX, 1.45, drZ - 0.28, { cast: false }); P.looks.push({ mesh: m, title: 'A mirror', text: 'A big mirror with lipstick notes tucked around the frame: names, times, little hearts. Some are crossed out.' }); },
    competitive: () => { const b = P.box(0.6, 0.5, 0.02, P.std({ color: 0x2a3a2a, roughness: 0.9 }), -flip * (W / 2 - 0.13), 1.5, -0.4, { ry: Math.PI / 2, cast: false }); P.looks.push({ mesh: b, title: 'A tally board', text: 'A chalkboard of scores: cards, races, arm-wrestling, darts, every win marked with a tick. The losses have been rubbed out.' }); },
    tsundere: () => { const b = P.box(0.2, 0.2, 0.15, cloth(rng.pick([0xf0c8d8, 0xc8d8f0])), bedX - flip * 0.25, 0.62, bedZ - 0.55); P.looks.push({ mesh: b, title: 'A plush rabbit', text: 'A plush rabbit, carefully half-hidden under the pillow, as if someone shoved it there in a hurry when you knocked.' }); },
    friendly: () => {},
    chatty: () => { const l = P.box(0.3, 0.02, 0.22, paper, tX - 0.2, 0.775, tZ + 0.1, { cast: false }); P.looks.push({ mesh: l, title: 'Letters', text: 'Half-written letters, crossed out and started again. Every one begins with "You won\'t believe what happened in here...".' }); },
  }[pers];
  touch?.();

  // ---- hobby, from what they told (or would tell) you
  const H_ = prof.hobby;
  const hobbyProp = (mesh, text) => P.looks.push({ mesh, title: cap(H_.replace(/[,.].*$/, '')), text, learn: ['likes', `Enjoys ${H_}`] });
  const surf = (x, z) => [x, 0.8, z];
  if (/knit|mending/.test(H_)) hobbyProp(P.cyl(0.18, 0.15, 0.2, cloth(0xb08a5a), bedX - flip * 0.9, 0.1, bedZ + 1.1, { seg: 12 }), 'A basket of yarn and half a scarf on the needles.');
  else if (/card/.test(H_)) hobbyProp(P.box(0.09, 0.03, 0.13, P.std({ color: 0xc82a2a }), ...surf(tX - 0.1, tZ - 0.1)), 'A deck of cards, soft at the corners, laid out for patience.');
  else if (/chess/.test(H_)) hobbyProp(P.box(0.36, 0.03, 0.36, P.std({ color: 0xe8e0c8 }), ...surf(tX, tZ)), 'A chessboard mid-game. Both sides are being played by the same person.');
  else if (/whittl|carv/.test(H_)) hobbyProp(P.box(0.3, 0.06, 0.2, wood, ...surf(tX + 0.2, tZ - 0.15)), 'Little carved animals in a row, and a drift of wood shavings.');
  else if (/draw/.test(H_)) hobbyProp(P.box(0.5, 0.7, 0.03, paper, -flip * 0.2, 1.4, -D / 2 + 0.16), 'Charcoal sketches pinned to the wall: faces, mostly. One of them looks a lot like you.');
  else if (/radio/.test(H_)) hobbyProp(P.box(0.3, 0.18, 0.15, dark, ...surf(tX, tZ - 0.2)), 'A radio, opened up, its insides spread across the table.');
  else if (/seedling|flower|garden/.test(H_)) hobbyProp(P.box(0.5, 0.08, 0.3, wood, 0, 1.0, -D / 2 + 0.25), 'Seed trays on the windowsill, each row carefully labelled.');
  else if (/star/.test(H_)) hobbyProp(P.cyl(0.04, 0.05, 0.8, metal, -flip * W * 0.12, 1.0, -D / 2 + 0.5, { seg: 10 }), 'A home-made telescope pointed at the window.');
  else if (/fish/.test(H_)) hobbyProp(P.cyl(0.015, 0.015, 2.0, wood, flip * (W / 2 - 0.15), 1.0, 0.8, { seg: 6 }), 'A fishing rod leaning in the corner, the line tangled.');
  else if (/cook/.test(H_)) hobbyProp(P.cyl(0.16, 0.14, 0.18, metal, kX, 1.05, kZ + 0.4, { seg: 14 }), 'A big pot, scrubbed clean. Enough for a dozen people.');
  else if (/diary|letter/.test(H_)) hobbyProp(P.box(0.15, 0.03, 0.2, P.std({ color: 0x6a2a3a }), flip * (W / 2 - 0.3), 0.52, bedZ + 1.35), 'A notebook full of small handwriting. You don\'t read it. ...Much.');
  else if (/knife|sharpen/.test(H_)) hobbyProp(P.box(0.2, 0.03, 0.05, metal, ...surf(tX, tZ)), 'A whetstone and a row of kitchen knives, every one razor-sharp.');
  else if (/meditat/.test(H_)) hobbyProp(P.box(0.7, 0.02, 1.2, cloth(0x6a8a6a), 0, 0.01, 0.2), 'A thin mat on the floor, worn smooth where someone kneels every day.');
  else if (/bath/.test(H_)) hobbyProp(P.box(0.4, 0.12, 0.3, cloth(0xe8e8f0), drX, 1.0, drZ + 0.3), 'A stack of towels, and a jar of bath salts, nearly empty.');
  else if (/sleep/.test(H_)) hobbyProp(P.box(0.55, 0.12, 0.35, sheets, bedX, 0.66, bedZ - 0.6), 'Three pillows. Four, actually.');
  else hobbyProp(P.box(0.25, 0.1, 0.2, accent, ...surf(tX + 0.25, tZ + 0.1)), `Things for ${H_}, kept close at hand.`);

  // ---- their old job and where they came from
  P.looks.push({ mesh: P.box(0.25, 0.18, 0.18, metal, drX, 1.04, drZ + 0.35, { cast: false }), title: 'Work things', text: `Tools of a ${prof.job}'s trade, kept oiled and ready. Old habits.`, learn: ['job', `Was a ${prof.job}`] });
  const pc = P.box(0.16, 0.11, 0.01, P.std({ color: 0xe8d8b0 }), tX + flip * 0.9, 1.5, D / 2 - 0.14, { cast: false });
  P.looks.push({ mesh: pc, title: 'A postcard', text: `A faded postcard from ${prof.origin}, pinned by the door.`, learn: ['origin', `From ${prof.origin}`] });

  // ---- whatever they're hiding
  const reformed = r.chance?.genuine && r.chance.settled;
  const smuggled = !reformed && (r.flags?.contraband || []).length ? r.flags.contraband : [];
  let stash = null;
  if (smuggled.length) stash = { kind: 'smuggling', what: smuggled[0], tool: STASH_KIND(smuggled[0]), text: `Hidden inside: ${smuggled.map(thingName).join(', ')}. More than anyone would need for themselves.` };
  else if (r.flags?.falseId) stash = { kind: 'impostor', tool: 'paper', text: `Tucked away: an old ID card with ${s.card.first}'s face on it, and somebody else's name.` };
  else if (r.flags?.dangerous) stash = { kind: 'violence', tool: 'metal', text: 'Wrapped in a rag: a blade with dark stains in the grooves. The rag is stained too.' };
  if (stash) {
    const at = rng.pick(P.searchables);
    at.stash = stash;
    P.stash = { ...stash, mesh: at.mesh, where: at.name };
    // a UV-reactive smear on the outside (only shows under the UV lamp)
    if (stash.tool === 'residue') {
      const wp = new THREE.Vector3(); at.mesh.getWorldPosition(wp);
      const smear = new THREE.Mesh(new THREE.CircleGeometry(0.14, 10), new THREE.MeshBasicMaterial({ color: 0xb46aff, transparent: true, opacity: 0, depthWrite: false }));
      smear.position.copy(wp); smear.position.y = Math.max(0.03, wp.y * 0.4);
      smear.position.x -= Math.sign(wp.x || 1) * 0.36; smear.rotation.y = Math.sign(wp.x || 1) * Math.PI / 2 * -1;
      P.group.add(smear);
      P.stash.smear = smear;
    }
  }
  // every searchable thing can be gone through
  for (const sc of P.searchables) P.exit(sc.mesh, `Search ${sc.name}`, 'search:' + sc.where);
  for (let i = 0; i < P.looks.length; i++) P.exit(P.looks[i].mesh, `Look at: ${P.looks[i].title.toLowerCase()}`, 'look:' + i);

  // a standing spot by the window and one by the kitchen
  P.spot(-flip * W * 0.12, -D / 2 + 0.9, Math.PI, 'stand', { tag: 'window' });
  P.spot(kX + flip * 0.75, kZ, flip > 0 ? -Math.PI / 2 : Math.PI / 2, 'stand', { tag: 'kitchen' });
  // a sign on the door outside is never seen; the room's name goes in the HUD
  P.title = `${s.card.first}'s apartment`;
  void signTex; void sexed; void nameOf; void toneOf; void tierOf;
  return P;
}

// ------------------------------------------------------------------------------------------------
// Things to do together, unlocked as you grow closer (tier index from hangout.tierOf)
export const ACTIVITIES = [
  { id: 'tea', tier: 1, label: (r) => `Have a cup of tea with ${r.spec.card.first}`, min: 25, bond: 1 },
  { id: 'window', tier: 1, label: () => 'Look out of the window together', min: 15, bond: 1 },
  { id: 'talk', tier: 2, label: () => 'Sit and talk for a while', min: 0, bond: 0, hangout: true },
  { id: 'cards', tier: 2, label: () => 'Play cards or a board game', min: 40, bond: 2 },
  { id: 'cook', tier: 3, label: (r, P) => `Cook ${P.food} together`, min: 60, bond: 2 },
  { id: 'photos', tier: 3, label: () => 'Look through old photographs', min: 30, bond: 2, learn: 'family' },
  { id: 'hair', tier: 4, label: (r) => `Brush ${sexed('{their}', r.spec.sex)} hair`, min: 20, bond: 2 },
  { id: 'dance', tier: 4, label: () => 'Dance to the radio', min: 25, bond: 2 },
  { id: 'nap', tier: 5, label: () => 'Lie down together for a while', min: 60, bond: 3 },
];
export const ACT_LINES = {
  tea: { shy: ["I'll put the kettle on... How do you take it?", "It's not very good tea. But it's warm."], bold: ["Tea! Finally, a guest with taste.", "Sit, sit. I make the best tea in the Haven. Allegedly."], gruff: ["...Kettle's on.", "...Sugar's gone. Hope you don't mind."] },
  teaEnd: { shy: ["That was nice... thank you for staying.", "We should do this again. If you want."], bold: ["See? Best tea in the Haven.", "Same time next week, officer?"], gruff: ["...Good tea. Good company.", "...Not bad."] },
  window: { clear: ["Look how far you can see today.", "The light comes in just right in here."], cloudy: ["Grey again. I don't mind it.", "Clouds like that remind me of home."], rain: ["I love listening to it on the glass.", "Rain makes the Haven sound so quiet."], wind: ["Hear it howl? Glad we're in here.", "The wind gets in under the door sometimes."], fog: ["You can't even see the wall. Like the world ended at the window.", "Fog days feel like hiding."], snow: ["Snow... it covers everything. Even the bad parts.", "I used to catch it on my tongue."], storm: ["...Stay a bit? Until it passes?", "The thunder doesn't scare me. Much."] },
  cards: { shy: ["Um... I should warn you, I'm terrible at this.", "Go easy on me?"], bold: ["Prepare to lose, officer.", "Loser makes the next pot of tea."], gruff: ["...Deal.", "...No cheating."] },
  cardsWin: { shy: ["I won? I WON! Oh— sorry. Ehehe.", "Beginner's luck..."], bold: ["Ha! Pay up!", "Never doubt me."], gruff: ["...Hm. Good game.", "...Again."] },
  cardsLose: { shy: ["You're really good at this...", "Again? Please?"], bold: ["Rematch. Now.", "You cheated. ...Didn't you?"], gruff: ["...Hm. You win.", "...Lucky."] },
  cook: { shy: ["Could you stir while I chop? ...Thank you.", "It smells like home..."], bold: ["Chef's orders: you're on vegetables.", "This is going to be amazing. Trust me."], gruff: ["...Don't burn it.", "...Pass the salt."] },
  cookEnd: { shy: ["It's... really good. We made this.", "Thank you for cooking with me."], bold: ["Perfection. We're opening a restaurant.", "Best meal I've had in years!"], gruff: ["...Good. Real good.", "...Better with two."] },
  photos: { shy: ["This is my... my family. Before.", "I don't show these to anyone..."], bold: ["Look at this haircut! I was a disaster.", "That's my old street. It's gone now."], gruff: ["...That's them.", "...Long time ago."] },
  hair: { shy: ["N-no one's done that since I was little...", "...That feels nice. Don't stop."], bold: ["Ooh. You're spoiling me.", "Careful, I might get used to this~"], gruff: ["...Hm. ...That's nice.", "...Don't tell anyone."] },
  dance: { shy: ["I don't know how to dance... show me?", "D-don't laugh at me!"], bold: ["Finally, a partner who can keep up!", "Turn it up!"], gruff: ["...One song.", "...If you step on my foot, you're out."] },
  nap: { shy: ["J-just for a little while... okay?", "...You're warm."], bold: ["Scoot over. You're hogging the pillow.", "Five more minutes. Then ten more."], gruff: ["...Quiet. Sleeping.", "...Stay."] },
  napEnd: { shy: ["I fell asleep... sorry. I haven't slept that well in ages.", "...Thank you for staying."], bold: ["Best nap of my life. Don't tell anyone I said that.", "Mm. Five more minutes?"], gruff: ["...Slept well.", "...Thanks."] },
  generic: { shy: ["That was nice... thank you.", "I liked that."], bold: ["Fun! Let's do it again.", "You're good company, officer."], gruff: ["...That was alright.", "...Good."] },
};
// what a resident says when the officer goes through their things while they're there
export const SNOOP = {
  ok: { shy: ["Oh... are you looking for something?", "It's a bit messy, sorry..."], bold: ["Find anything interesting?", "Help yourself, I guess."], gruff: ["...Looking for something?", "...Careful with that."] },
  upset: { shy: ["Wh-what are you doing? That's my things...", "Please don't go through my drawers..."], bold: ["Hey! Do you mind?!", "Excuse me, that's private!"], gruff: ["Out of my things.", "Hands off."] },
  caught: { shy: ["N-no! That's not— I can explain!", "Please... please don't..."], bold: ["That's— that's not mine!", "Okay, okay. Let's talk about this."], gruff: ["...Put that back.", "...You didn't see that."] },
};
// coming home a resident's front door: a welcome by how they feel about you
export const WELCOME = {
  warm: { shy: ["Oh! You came to visit? Come in, come in...", "H-hi! Sorry, I wasn't expecting anyone. I'm not even dressed properly..."], bold: ["Officer! Get in here.", "Look who it is! Excuse the mess. And the outfit."], gruff: ["...Oh. It's you. Come in.", "...Door's open. Come in."] },
  ok: { shy: ["Um... hello? Is something wrong?", "Oh! I— I'm not dressed..."], bold: ["Officer? House call, huh?", "Didn't expect you. Come in, I suppose."], gruff: ["...What is it.", "...Can I help you?"] },
  cold: { shy: ["...What do you want?", "Please... can you come back later?"], bold: ["Seriously? You came to my HOME?", "What now?"], gruff: ["...Get out.", "...You've got some nerve."] },
};
export const DRESSER_GIFT = { shy: ["You... you picked this for me? I'll wear it. ...Don't tell anyone.", "It's really pretty... Thank you."], bold: ["Ooh, you've got taste. I'll wear it next time I see you~", "Picking out my underwear now, officer? Bold."], gruff: ["...Fine. I'll wear it.", "...Hm. Not bad."] };
export const WORE_GIFT = { shy: ["I'm wearing the... the thing you left in my dresser. ...Just so you know.", "I found what you left me. I'm... wearing it today."], bold: ["Guess what I'm wearing today~ That's right. Your little present.", "Found your gift. I've got it on right now."], gruff: ["...I found what you left. It fits.", "...Wearing it. Don't make it weird."] };
