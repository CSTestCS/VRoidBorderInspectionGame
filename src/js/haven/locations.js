// The Haven's places. Each builder fills a Place: geometry, seats and standing spots for residents,
// exits, lamps and windows. Outdoor places get the sky and weather; indoor ones only see it through windows.
import * as THREE from 'three';
import { Place, signTex, stripeTex } from './place.js';
import { RNG } from '../util.js';

export const LOCATIONS = {
  square: { name: 'Market Square', indoor: false, blurb: 'The open heart of the Haven: stalls, a fountain, and everyone passing through.' },
  canteen: { name: 'The Canteen', indoor: true, blurb: 'Long tables, hot soup and gossip. Busy at mealtimes and whenever it rains.' },
};

export function buildLocation(id, scene) {
  const P = new Place(scene);
  P.id = id;
  P.indoor = LOCATIONS[id].indoor;
  if (id === 'square') buildSquare(P);
  else if (id === 'canteen') buildCanteen(P);
  return P;
}

const SEAT = 0.46;

// ---------------------------------------------------------------- Market Square
function buildSquare(P) {
  const rng = new RNG(4401);
  const cob = P.mat('cob', 'cobble', [16, 16]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), cob);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  P.group.add(ground);
  const stone = P.mat('stone', 'concrete', [2, 2], { color: 0xb9b2a6 });
  const wood = P.mat('wood', 'wood', [1, 1]);
  const iron = P.std({ color: 0x23262a, metalness: 0.6, roughness: 0.45 });
  const plasters = [0xd8c8a8, 0xc9b9a0, 0xb8c4c0, 0xd6b8a4, 0xc4ccb0, 0xe0d6c4].map((c, i) => P.mat('pl' + i, 'plaster', [2, 2], { color: c }));
  const brick = P.mat('brick', 'brick', [3, 3]);
  const roof = P.std({ color: 0x4a3a34, roughness: 0.8 });
  const doorMat = P.std({ color: 0x4b2f1e, roughness: 0.7 });

  // buildings: a facade with windows facing the square
  const building = (cx, cz, w, d, h, face, { doorAt = null, gapless = true } = {}) => {
    const m = rng.chance(0.3) ? brick : rng.pick(plasters);
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = face; P.group.add(g);
    // local: the facade looks along +z
    P.box(w, h, d, m, 0, h / 2, 0, { parent: g });
    P.box(w + 0.3, 0.35, d + 0.3, stone, 0, h + 0.17, 0, { parent: g }); // cornice
    P.box(w + 0.2, 0.6, 0.15, stone, 0, 0.3, d / 2 + 0.05, { parent: g }); // plinth
    // a sloped roof
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.01, d * 0.62, w + 0.4, 4, 1), roof);
    r.rotation.z = Math.PI / 2; r.rotation.x = Math.PI / 4; r.scale.set(1, 1, 0.55); r.position.set(0, h + 0.35 + d * 0.2, 0); r.castShadow = true; g.add(r);
    if (rng.chance(0.6)) P.box(0.7, 1.6, 0.7, brick, rng.float(-w / 3, w / 3), h + 1.3, rng.float(-d / 4, d / 4), { parent: g });
    const floors = Math.floor((h - 1) / 3);
    const cols = Math.max(1, Math.floor(w / 1.9));
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * (w / cols);
      if (f === 0 && doorAt != null && Math.abs(x - doorAt) < w / cols / 2) continue;
      const y = 1.7 + f * 3;
      P.box(0.95, 1.45, 0.05, P.windowMat(rng.chance(0.45)), x, y, d / 2 + 0.02, { parent: g, cast: false });
      P.box(1.15, 0.12, 0.2, stone, x, y - 0.8, d / 2 + 0.08, { parent: g });
      if (f > 0 && rng.chance(0.15)) { P.box(1.6, 0.08, 0.7, stone, x, y - 0.85, d / 2 + 0.35, { parent: g }); P.box(1.6, 0.6, 0.04, iron, x, y - 0.55, d / 2 + 0.68, { parent: g }); }
    }
    let door = null;
    if (doorAt != null) {
      door = P.box(1.2, 2.3, 0.08, doorMat, doorAt, 1.15, d / 2 + 0.04, { parent: g });
      P.box(1.5, 0.15, 0.3, stone, doorAt, 2.4, d / 2 + 0.1, { parent: g });
    }
    // awning over the ground floor (shelter from rain)
    if (rng.chance(0.45)) {
      const aw = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, 1.6), P.std({ map: stripeTex(rng.pick(['#8c2f2a', '#2f5d7c', '#3f6b3a', '#b07a2a']), '#e8dcc0', Math.round(w * 2)), side: THREE.DoubleSide, roughness: 0.9 }));
      aw.position.set(0, 2.9, d / 2 + 0.75); aw.rotation.x = -Math.PI / 2 + 0.45; aw.castShadow = true; g.add(aw);
      g.userData.awning = true;
    }
    // collision in world space
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g.children[0]);
    P.colliders.push([bb.min.x, bb.max.x, bb.min.z, bb.max.z]);
    if (g.userData.awning) {
      const n = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), face);
      const c = new THREE.Vector3(0, 0, d / 2 + 0.9).applyMatrix4(g.matrixWorld);
      for (const s of [-1, 1]) {
        const off = new THREE.Vector3(n.z, 0, -n.x).multiplyScalar(s * w * 0.22);
        P.spot(c.x + off.x, c.z + off.z, face, 'stand', { shelter: true });
      }
    }
    return { g, door };
  };
  // north and south rows, west and east rows (a gap in the west row is the lane to the canteen)
  let x = -17;
  for (const w of [6, 5, 7, 6.5, 7.5]) { building(x + w / 2, -17, w, 6, rng.float(7, 12), 0); x += w; }
  x = -17;
  let homeDoor = null;
  for (const w of [7, 6, 6.5, 5, 7.5]) { const b = building(x + w / 2, 17, w, 6, rng.float(7, 11), Math.PI, x > 0 && !homeDoor ? { doorAt: 0 } : {}); if (b.door && !homeDoor) homeDoor = b.door; x += w; }
  building(-19.5, -9.5, 9, 5, 9, Math.PI / 2);
  building(-19.5, 9.5, 9, 5, 10, Math.PI / 2);
  building(19.5, -7, 14, 5, 9.5, -Math.PI / 2);
  building(19.5, 8.5, 9, 5, 8, -Math.PI / 2, { doorAt: 1.5 });
  // the lane west: an archway with a dark passage beyond
  P.box(1.2, 6, 5, brick, -19.5, 3, -2.5 - 0.6, { collide: true });
  P.box(1.2, 6, 5, brick, -19.5, 3, 2.5 + 0.6, { collide: true });
  P.box(1.4, 2, 7.2, brick, -19.5, 5, 0);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.25, 8, 24, Math.PI), stone); arch.position.set(-18.85, 4, 0); arch.rotation.y = Math.PI / 2; P.group.add(arch);
  P.box(6, 6, 0.3, P.std({ color: 0x0a0a0b }), -23, 3, -2); P.box(6, 6, 0.3, P.std({ color: 0x0a0a0b }), -23, 3, 2);
  P.box(0.3, 6, 4, P.std({ color: 0x050506 }), -25, 3, 0);
  P.colliders.push([-26, -20.2, -3, 3].map((v, i) => (i === 1 ? -20.6 : v)));
  const laneSign = P.box(2.2, 0.6, 0.05, P.std({ map: signTex(['← THE CANTEEN']), roughness: 0.7 }), -18.7, 2.6, 0, { ry: Math.PI / 2, cast: false });
  P.exit(laneSign, 'Take the lane to the Canteen', 'canteen');
  const laneTrigger = P.box(0.2, 2.4, 3.2, P.std({ visible: false }), -19.4, 1.2, 0, { cast: false });
  P.exit(laneTrigger, 'Take the lane to the Canteen', 'canteen');
  if (homeDoor) {
    const hp = new THREE.Vector3(); homeDoor.getWorldPosition(hp);
    const plate = P.box(0.7, 0.25, 0.04, P.std({ map: signTex(['HOME'], { w: 256, h: 96, font: 'bold 54px Georgia, serif' }) }), hp.x, 2.05, hp.z - 0.1, { ry: Math.PI, cast: false });
    P.exit(homeDoor, 'Go home (end your day off)', 'home');
    P.exit(plate, 'Go home (end your day off)', 'home');
  }
  // the Haven wall, looming over the rooftops to the north
  const wallMat = P.mat('wall', 'concrete', [12, 3], { color: 0x8d8a84 });
  P.box(110, 22, 3, wallMat, 0, 11, -40, { cast: false });
  for (const tx of [-30, 8, 40]) { P.box(5, 30, 5, wallMat, tx, 15, -40, { cast: false }); P.lamp(tx, 29, -37.2, { color: 0xfff1d0, intensity: 0, bulbR: 0.4, noLight: true }); }

  // fountain
  P.cyl(2.1, 2.2, 0.55, stone, 0, 0.27, 0, { seg: 32, collide: true });
  const water = new THREE.Mesh(new THREE.CircleGeometry(1.95, 32), P.std({ color: 0x3e5866, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.85 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0.47; P.group.add(water);
  P.cyl(0.35, 0.45, 1.8, stone, 0, 0.9, 0);
  P.cyl(0.9, 0.3, 0.25, stone, 0, 1.8, 0);
  P.updaters.push(() => { water.material.color.setHSL(0.55, 0.25, 0.22 + 0.02 * Math.sin(performance.now() / 600)); });

  // benches around the fountain (residents sit facing it)
  const bench = (bx, bz, ry) => {
    const g = new THREE.Group(); g.position.set(bx, 0, bz); g.rotation.y = ry; P.group.add(g);
    P.box(1.9, 0.07, 0.45, wood, 0, SEAT - 0.035, 0, { parent: g });
    P.box(1.9, 0.45, 0.06, wood, 0, SEAT + 0.3, -0.24, { parent: g });
    for (const s of [-0.8, 0.8]) P.box(0.08, SEAT, 0.45, iron, s, SEAT / 2, 0, { parent: g });
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g);
    P.colliders.push([bb.min.x + 0.15, bb.max.x - 0.15, bb.min.z + 0.15, bb.max.z - 0.15]);
    for (const s of [-0.5, 0.5]) { const p = new THREE.Vector3(s, 0, 0.02).applyMatrix4(g.matrixWorld); P.spot(p.x, p.z, ry, 'sit', { seatH: SEAT }); }
  };
  bench(0, 4.6, Math.PI); bench(0, -4.6, 0); bench(4.6, 0, -Math.PI / 2); bench(-4.6, 0, Math.PI / 2);

  // market stalls
  const stall = (sx, sz, ry, colA) => {
    const g = new THREE.Group(); g.position.set(sx, 0, sz); g.rotation.y = ry; P.group.add(g);
    P.box(2.4, 0.9, 0.9, wood, 0, 0.45, 0, { parent: g });
    for (const [a, b] of [[-1.15, -0.4], [1.15, -0.4], [-1.15, 0.9], [1.15, 0.9]]) P.box(0.07, 2.3, 0.07, wood, a, 1.15, b, { parent: g });
    const can = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), P.std({ map: stripeTex(colA, '#efe4cc', 10), side: THREE.DoubleSide, roughness: 0.9 }));
    can.rotation.x = -Math.PI / 2 + 0.2; can.position.set(0, 2.35, 0.25); can.castShadow = true; g.add(can);
    // goods: crates of produce, jars, bolts of cloth
    const goods = [0xb83a2a, 0xd8a12a, 0x5d8a3a, 0x8a4a8a, 0xe0d0a0];
    for (let i = 0; i < 5; i++) {
      const cx = -0.9 + i * 0.45;
      P.box(0.4, 0.16, 0.34, wood, cx, 0.98, -0.05, { parent: g });
      const col = rng.pick(goods);
      for (let k = 0; k < 5; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), P.std({ color: col, roughness: 0.5 })); s.position.set(cx + rng.float(-0.12, 0.12), 1.1, -0.05 + rng.float(-0.1, 0.1)); g.add(s); }
    }
    P.box(0.5, 0.4, 0.5, wood, -1.6, 0.2, 0.3, { parent: g });
    P.box(0.5, 0.4, 0.5, wood, 1.65, 0.2, -0.2, { parent: g });
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g.children[0]);
    P.colliders.push([bb.min.x, bb.max.x, bb.min.z, bb.max.z]);
    // browsing spots in front, under the canopy's edge
    for (const s of [-0.6, 0.6]) { const p = new THREE.Vector3(s, 0, 1.05).applyMatrix4(g.matrixWorld); P.spot(p.x, p.z, ry + Math.PI, 'stand', { shelter: true, tag: 'stall' }); }
  };
  stall(-9.5, -9, 0, '#8c2f2a'); stall(-3.5, -10, 0, '#2f5d7c'); stall(3.5, -10, 0, '#3f6b3a'); stall(9.5, -9, 0, '#b07a2a');
  stall(10.5, 6.5, Math.PI, '#6a3a7a'); stall(-10.5, 7, Math.PI, '#2f5d7c');

  // the tailor: bolts of cloth, a mannequin, made-to-measure clothes (bring someone who needs them)
  {
    const g = new THREE.Group(); g.position.set(14.6, 0, 0.2); g.rotation.y = -Math.PI / 2; P.group.add(g);
    P.box(2.6, 0.92, 0.9, wood, 0, 0.46, 0, { parent: g });
    for (const [a, b] of [[-1.25, -0.45], [1.25, -0.45], [-1.25, 0.95], [1.25, 0.95]]) P.box(0.07, 2.4, 0.07, wood, a, 1.2, b, { parent: g });
    const can = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.7), P.std({ map: stripeTex('#7a2f5c', '#f1e6d2', 12), side: THREE.DoubleSide, roughness: 0.9 }));
    can.rotation.x = -Math.PI / 2 + 0.2; can.position.set(0, 2.45, 0.25); can.castShadow = true; g.add(can);
    const sign = P.box(1.9, 0.45, 0.05, P.std({ map: signTex(['TAILOR · CLOTHES'], { w: 512, h: 120, font: 'bold 52px Georgia, serif' }), roughness: 0.7 }), 0, 2.05, 0.97, { parent: g, cast: false });
    // bolts of cloth lying on the counter, and a rack of them behind
    const cols = [0x8c2f2a, 0x2f5d7c, 0xd8c8a8, 0x3f6b3a, 0x1f1f24, 0xb07a2a, 0x7a2f5c, 0xe8e4dc, 0x4a5a8c];
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.62, 14), P.std({ color: cols[i], roughness: 0.85 })); b.rotation.z = Math.PI / 2; b.position.set(-0.95 + i * 0.38, 1.01, -0.05 + (i % 2) * 0.12); b.castShadow = true; g.add(b); }
    for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.2, 12), P.std({ color: cols[i], roughness: 0.85 })); b.position.set(-1.0 + i * 0.25, 0.6, -0.75); b.rotation.x = 0.12; b.castShadow = true; g.add(b); }
    // a dressmaker's dummy beside the counter
    const dummy = P.std({ color: 0xcdb9a0, roughness: 0.7 });
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), dummy); torso.scale.set(1, 1.7, 0.75); torso.position.set(-1.75, 1.3, 0.55); torso.castShadow = true; g.add(torso);
    const dress = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 0.7, 16, 1, true), P.std({ color: 0x7a2f5c, roughness: 0.8, side: THREE.DoubleSide })); dress.position.set(-1.75, 1.0, 0.55); g.add(dress);
    P.box(0.04, 0.7, 0.04, iron, -1.75, 0.35, 0.55, { parent: g });
    P.box(0.4, 0.03, 0.4, iron, -1.75, 0.015, 0.55, { parent: g });
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g.children[0]);
    P.colliders.push([bb.min.x, bb.max.x, bb.min.z, bb.max.z]);
    const dp = new THREE.Vector3(-1.75, 0, 0.55).applyMatrix4(g.matrixWorld); P.circles.push({ x: dp.x, z: dp.z, r: 0.3 });
    P.exit(sign, 'Tailor', 'tailor');
    P.exit(g.children[0], 'Tailor', 'tailor');
    // where a customer stands to be fitted, and where the officer watches from
    const c = new THREE.Vector3(0.5, 0, 1.25).applyMatrix4(g.matrixWorld);
    const v = new THREE.Vector3(0.3, 0, 3.9).applyMatrix4(g.matrixWorld);
    P.tailor = { fit: c, view: v };
  }

  // lamp posts
  for (const [lx, lz] of [[-7, -4], [7, -4], [-7, 4.5], [7, 4.5], [0, -12], [0, 12.5], [-14, 0], [14.9, -2.7]]) {
    P.cyl(0.07, 0.1, 3.6, iron, lx, 1.8, lz, { seg: 10, collide: true });
    P.box(0.3, 0.35, 0.3, iron, lx, 3.75, lz);
    P.lamp(lx, 3.45, lz, { intensity: 9, distance: 13 });
  }
  // planters with small trees that sway in the wind
  const trees = [];
  for (const [tx, tz] of [[-12, -4], [12, -3], [-12, 4], [12, 3], [-9, 11.2], [11, 11.2]]) {
    P.box(1.1, 0.5, 1.1, stone, tx, 0.25, tz, { collide: true });
    const t = new THREE.Group(); t.position.set(tx, 0.5, tz); P.group.add(t);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.8, 8), P.std({ color: 0x4a3626 })); trunk.position.y = 0.9; trunk.castShadow = true; t.add(trunk);
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), P.std({ color: 0x4f6b34, roughness: 0.9, flatShading: true })); crown.position.y = 2.1; crown.castShadow = true; t.add(crown);
    trees.push(t);
  }
  P.updaters.push((dt, sky) => { const w = sky?.wind; if (!w) return; for (const t of trees) { t.rotation.z = -w.x * 0.08; t.rotation.x = w.y * 0.08; } });
  // standing spots around the square
  for (const [sx, sz, yaw] of [[-2.8, 7.2, 0.4], [3.2, 7.4, -0.3], [-8, 1.5, 1.4], [8.5, -1.2, -1.6], [-1, -6.6, 2.9], [5.6, 2.8, -2.2], [-13.5, -8, 1.2], [13.8, 11.5, -2.4]]) P.spot(sx, sz, yaw, 'stand');
  // puddles that show up in the rain
  for (let i = 0; i < 9; i++) {
    const pd = new THREE.Mesh(new THREE.CircleGeometry(rng.float(0.5, 1.3), 20), P.std({ color: 0x1c2228, roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0 }));
    pd.rotation.x = -Math.PI / 2; pd.scale.set(1, rng.float(0.5, 1), 1); pd.position.set(rng.float(-14, 14), 0.01, rng.float(-12, 12));
    if (Math.hypot(pd.position.x, pd.position.z) < 3) pd.position.x += 5;
    P.group.add(pd); P.puddles.push(pd);
  }
  // the edges of the square (the lane west stays open up to the passage)
  P.colliders.push([-40, 40, -60, -14.1], [-40, 40, 14.1, 60], [17.1, 60, -60, 60], [-60, -17.1, -60, -3], [-60, -17.1, 3, 60]);
  P.spawn = { pos: new THREE.Vector3(6, 0, 12.4), yaw: 0 };
  P.arrive = { canteen: { pos: new THREE.Vector3(-17.6, 0, 0), yaw: -Math.PI / 2 } };
}

// ---------------------------------------------------------------- Canteen
function buildCanteen(P) {
  const rng = new RNG(5501);
  const W = 8.5, D = 6.5, H = 3.7;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('planks', 'planks', [3, 3]));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; P.group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('ceil', 'wood', [4, 4], { color: 0x6a5a4a }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; P.group.add(ceil);
  const plaster = P.mat('pl', 'plaster', [3, 1], { color: 0xe2d4b8 });
  const panel = P.mat('panel', 'wood', [3, 1], { color: 0x8a6a4a });
  const wood = P.mat('wood', 'wood', [1, 1]);
  const dark = P.std({ color: 0x2a2420, roughness: 0.8 });
  const iron = P.std({ color: 0x23262a, metalness: 0.6, roughness: 0.45 });
  // walls with wood panelling below; windows along the north wall
  P.wall(-W, -D, W, -D, H, plaster); P.wall(-W, D, W, D, H, plaster); P.wall(-W, -D, -W, D, H, plaster); P.wall(W, -D, W, D, H, plaster);
  P.box(W * 2, 1.1, 0.06, panel, 0, 0.55, -D + 0.16); P.box(W * 2, 1.1, 0.06, panel, 0, 0.55, D - 0.16);
  P.box(0.06, 1.1, D * 2, panel, -W + 0.16, 0.55, 0); P.box(0.06, 1.1, D * 2, panel, W - 0.16, 0.55, 0);
  for (let i = -3; i <= 3; i += 2) {
    P.box(1.6, 1.7, 0.05, P.windowMat(), i * 2, 2.05, -D + 0.14, { cast: false });
    P.box(1.8, 0.1, 0.25, wood, i * 2, 1.15, -D + 0.2);
    P.box(0.06, 1.7, 0.07, dark, i * 2, 2.05, -D + 0.17); P.box(1.6, 0.06, 0.07, dark, i * 2, 2.05, -D + 0.17);
  }
  // ceiling beams
  for (let x = -W + 1.5; x < W; x += 3) P.box(0.25, 0.3, D * 2, dark, x, H - 0.15, 0, { cast: false });
  // long tables with benches
  const table = (tx, tz) => {
    P.box(3, 0.07, 0.95, wood, tx, 0.76, tz, { collide: true, pad: -0.05 });
    for (const [a, b] of [[-1.35, -0.35], [1.35, -0.35], [-1.35, 0.35], [1.35, 0.35]]) P.box(0.07, 0.74, 0.07, dark, tx + a, 0.37, tz + b);
    for (const side of [-1, 1]) {
      P.box(3, 0.06, 0.32, wood, tx, SEAT - 0.03, tz + side * 0.72);
      for (const a of [-1.3, 1.3]) P.box(0.07, SEAT - 0.06, 0.28, dark, tx + a, (SEAT - 0.06) / 2, tz + side * 0.72);
      for (const a of [-0.8, 0.8]) P.spot(tx + a, tz + side * 0.74, side > 0 ? Math.PI : 0, 'sit', { seatH: SEAT, table: true });
    }
    // bowls and cups
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.05, 0.06, 14), P.std({ color: rng.pick([0xd8d0c0, 0x6a7a8a, 0x8a5a3a]), roughness: 0.4 }));
      b.position.set(tx + rng.float(-1.2, 1.2), 0.82, tz + rng.float(-0.25, 0.25)); b.castShadow = true; P.group.add(b);
    }
  };
  table(-4.2, -2.4); table(0.6, -2.4); table(-4.2, 2.1); table(0.6, 2.1);
  // serving counter along the east wall, with stools
  P.box(0.8, 1.05, 7, wood, 6.6, 0.52, -1.5, { collide: true });
  P.box(0.95, 0.06, 7.2, dark, 6.55, 1.07, -1.5);
  P.box(0.5, 2.2, 7, dark, 8.1, 1.1, -1.5);
  for (let z = -4.5; z <= 1.6; z += 1.5) for (let k = 0; k < 3; k++) { const j = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10), P.std({ color: rng.pick([0x8a3a2a, 0x3a6a8a, 0xc9a23a, 0x4a6a3a]), roughness: 0.3, transparent: true, opacity: 0.85 })); j.position.set(8.1 + 0.27, 1.6 + k * 0.5, z + rng.float(-0.4, 0.4)); P.group.add(j); }
  for (let z = -4.5; z <= 1.5; z += 1.5) {
    P.cyl(0.18, 0.18, 0.05, wood, 5.75, 0.68, z, { seg: 14 });
    P.cyl(0.04, 0.06, 0.66, iron, 5.75, 0.33, z, { seg: 8, collide: true });
    P.spot(5.62, z, -Math.PI / 2, 'sit', { seatH: 0.7, counter: true });
  }
  // a pot on the stove behind the counter, steam
  P.box(0.8, 0.9, 0.9, iron, 7.6, 0.45, 2.6, { collide: true });
  P.cyl(0.25, 0.22, 0.3, P.std({ color: 0x555a60, metalness: 0.8, roughness: 0.35 }), 7.6, 1.05, 2.6);
  // menu board and notice board
  const menu = signTex(['TODAY', 'Barley soup · 2c', 'Flatbread · 1c', 'Root tea · 1c'], { w: 512, h: 384, bg: '#1d2420', fg: '#e8e6d8', font: '42px Georgia, serif', border: '#6a5a40' });
  P.box(0.05, 1.2, 1.6, P.std({ map: menu }), W - 0.2, 2.4, -1.5, { cast: false });
  const notes = signTex(['NOTICES', 'Curfew at the 10th bell', 'Water rationing: Thursdays', 'Lost: grey cat, answers to Bolt'], { w: 512, h: 384, bg: '#c8b48a', fg: '#2a2018', font: '30px Georgia, serif', border: '#5a4026' });
  const board = P.box(1.5, 1.1, 0.05, P.std({ map: notes }), -2.5, 1.9, D - 0.2, { ry: Math.PI, cast: false });
  P.exit(board, 'Read the notice board <span class="muted">(news and open cases)</span>', 'board');
  // hanging lamps over the tables (always on; warmer and brighter after dark)
  for (const [lx, lz] of [[-4.2, -2.4], [0.6, -2.4], [-4.2, 2.1], [0.6, 2.1], [5.5, -1.5]]) {
    P.box(0.02, 0.6, 0.02, iron, lx, H - 0.3, lz, { cast: false });
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.22, 20, 1, true), P.std({ color: 0x2c4a3a, side: THREE.DoubleSide, metalness: 0.3 })); shade.position.set(lx, H - 0.68, lz); P.group.add(shade);
    P.lamp(lx, H - 0.78, lz, { intensity: 5, distance: 9, always: true, shadow: lx === -4.2 && lz === 2.1 });
  }
  // the door out (south-west) and a sign over it
  const door = P.box(1.2, 2.3, 0.08, P.std({ color: 0x4b2f1e, roughness: 0.7 }), -6.2, 1.15, D - 0.15, { cast: false });
  P.box(1.1, 0.3, 0.04, P.std({ map: signTex(['EXIT'], { w: 256, h: 80, font: 'bold 50px Georgia, serif' }) }), -6.2, 2.55, D - 0.18, { ry: Math.PI, cast: false });
  P.exit(door, 'Out to the Market Square', 'square');
  // standing spots: at the counter, by the notice board, by the windows
  P.spot(5.2, -3.8, -Math.PI / 2, 'stand'); P.spot(-2.5, D - 1.1, Math.PI, 'stand'); P.spot(3.5, -D + 1.1, 0, 'stand'); P.spot(-7.3, -1, Math.PI / 2, 'stand'); P.spot(3.4, 4.6, 2.6, 'stand');
  P.spawn = { pos: new THREE.Vector3(-6.2, 0, D - 1.0), yaw: 0 };
  P.arrive = { square: P.spawn };
}
