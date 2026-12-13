// The Haven's places. Each builder fills a Place: geometry, seats and standing spots for residents,
// exits, lamps and windows. Outdoor places get the sky and weather; indoor ones only see it through windows.
import * as THREE from 'three';
import { Place, signTex, stripeTex } from './place.js';
import { RNG } from '../util.js';

export const LOCATIONS = {
  square: { name: 'Market Square', indoor: false, blurb: 'The open heart of the Haven: stalls, a fountain, and everyone passing through.' },
  canteen: { name: 'The Canteen', indoor: true, blurb: 'Long tables, hot soup and gossip. Busy at mealtimes and whenever it rains.' },
  gardens: { name: 'The Gardens', indoor: false, blurb: 'Vegetable beds, a greenhouse and a pond. Quiet mornings, busy sunny afternoons.' },
  rampart: { name: 'The Wall Walk', indoor: false, blurb: 'The top of the Haven wall, looking out over the wasteland. Windy, and best at sunset.' },
  bathhouse: { name: 'The Bathhouse', indoor: true, blurb: 'A steaming public pool. Popular in the evening and on cold days.' },
  clinic: { name: 'The Clinic', indoor: true, blurb: 'Where the sick are treated. Patients stay in bed until they recover.' },
  library: { name: 'The Library', indoor: true, blurb: 'Shelves of salvaged books, reading tables and a fire. Quiet, and warm on bad days.' },
  workshop: { name: 'The Workshop', indoor: true, blurb: 'Benches, tools and a forge where things get mended. Busy in the daytime.' },
  reservoir: { name: 'The Reservoir', indoor: false, blurb: 'A promenade along the water with a jetty and willows. Lovely on a still evening.' },
};

export function buildLocation(id, scene) {
  const P = new Place(scene);
  P.id = id;
  P.indoor = LOCATIONS[id].indoor;
  if (id === 'square') buildSquare(P);
  else if (id === 'canteen') buildCanteen(P);
  else if (id === 'gardens') buildGardens(P);
  else if (id === 'rampart') buildRampart(P);
  else if (id === 'bathhouse') buildBathhouse(P);
  else if (id === 'clinic') buildClinic(P);
  else if (id === 'library') buildLibrary(P);
  else if (id === 'workshop') buildWorkshop(P);
  else if (id === 'reservoir') buildReservoir(P);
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
  P.snowGround = [ground];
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
  // doors to the other places: { door, to, label, sign }
  const doors = [];
  let x = -17;
  [6, 5, 7, 6.5, 7.5].forEach((w, i) => {
    const d = i === 1 ? { to: 'gardens', label: 'Through to the Gardens', sign: 'GARDENS' } : i === 4 ? { to: 'rampart', label: 'Climb the stairs to the Wall Walk', sign: 'WALL WALK' } : i === 3 ? { to: 'reservoir', label: 'Walk down to the Reservoir', sign: 'RESERVOIR' } : null;
    const b = building(x + w / 2, -17, w, 6, rng.float(7, 12), 0, d ? { doorAt: 0 } : {});
    if (d) doors.push({ ...d, door: b.door, face: 0 });
    x += w;
  });
  x = -17;
  let homeDoor = null;
  let complexDoor = null, jailDoor = null;
  [7, 6, 6.5, 5, 7.5].forEach((w, i) => {
    const first = i === 0, last = i === 4;
    const b = building(x + w / 2, 17, w, 6, first ? 12 : rng.float(7, 11), Math.PI, (x > 0 && !homeDoor) || first || last ? { doorAt: 0 } : {});
    if (first) complexDoor = b.door; else if (last) jailDoor = b.door; else if (b.door && !homeDoor) homeDoor = b.door;
    x += w;
  });
  { const b = building(-19.5, -9.5, 9, 5, 9, Math.PI / 2, { doorAt: 1 }); doors.push({ door: b.door, face: Math.PI / 2, to: 'library', label: 'Go into the Library', sign: 'LIBRARY', color: '#2a3a2a', fg: '#e8dcc0' }); }
  { const b = building(-19.5, 9.5, 9, 5, 10, Math.PI / 2, { doorAt: 0 }); doors.push({ door: b.door, face: Math.PI / 2, to: 'bathhouse', label: 'Go into the Bathhouse', sign: 'BATHHOUSE' }); }
  { const b = building(19.5, -7, 14, 5, 9.5, -Math.PI / 2, { doorAt: 2 }); doors.push({ door: b.door, face: -Math.PI / 2, to: 'workshop', label: 'Go into the Workshop', sign: 'WORKSHOP', color: '#3a3e44', fg: '#f0c060' }); }
  { const b = building(19.5, 8.5, 9, 5, 8, -Math.PI / 2, { doorAt: 1.5 }); doors.push({ door: b.door, face: -Math.PI / 2, to: 'clinic', label: 'Visit the Clinic', sign: 'CLINIC', color: '#e8eef0', fg: '#a01818' }); }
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
  // signs over the doors to the other places, and where you come out when you return
  P.arrive = {};
  for (const d of doors) {
    if (!d.door) continue;
    const wp = new THREE.Vector3(); d.door.getWorldPosition(wp);
    const n = new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face));
    const sign = P.box(1.4, 0.36, 0.04, P.std({ map: signTex([d.sign], { w: 384, h: 100, font: 'bold 52px Georgia, serif', ...(d.color ? { bg: d.color, fg: d.fg } : {}) }) }), wp.x + n.x * 0.12, 2.75, wp.z + n.z * 0.12, { ry: d.face, cast: false });
    P.exit(d.door, d.label, d.to);
    P.exit(sign, d.label, d.to);
    const ap = wp.clone().addScaledVector(n, 1.3); ap.y = 0;
    P.arrive[d.to] = { pos: ap, yaw: Math.atan2(-n.x, -n.z) };
  }
  if (homeDoor) {
    const hp = new THREE.Vector3(); homeDoor.getWorldPosition(hp);
    const plate = P.box(0.7, 0.25, 0.04, P.std({ map: signTex(['HOME'], { w: 256, h: 96, font: 'bold 54px Georgia, serif' }) }), hp.x, 2.05, hp.z - 0.1, { ry: Math.PI, cast: false });
    P.exit(homeDoor, 'Go home (end your day off)', 'home');
    P.exit(plate, 'Go home (end your day off)', 'home');
  }
  // the residents' apartment block: its door opens a directory of who lives where
  if (complexDoor) {
    const cp = new THREE.Vector3(); complexDoor.getWorldPosition(cp);
    const plate = P.box(1.6, 0.36, 0.04, P.std({ map: signTex(['APARTMENTS'], { w: 384, h: 100, font: 'bold 46px Georgia, serif', bg: '#2d3a4a', fg: '#f0e6cc' }) }), cp.x, 2.75, cp.z - 0.12, { ry: Math.PI, cast: false });
    P.exit(complexDoor, 'Apartments <span class="muted">(visit a resident)</span>', 'complex');
    P.exit(plate, 'Apartments <span class="muted">(visit a resident)</span>', 'complex');
    P.arrive.complex = { pos: new THREE.Vector3(cp.x, 0, cp.z - 1.3), yaw: 0 };
  }
  // the holding cells: those turned in to the Watch, and refugees who begged to be locked up
  if (jailDoor) {
    const jp = new THREE.Vector3(); jailDoor.getWorldPosition(jp);
    jailDoor.material = P.std({ color: 0x3a3f44, metalness: 0.6, roughness: 0.5 });
    const plate = P.box(1.8, 0.36, 0.04, P.std({ map: signTex(['HOLDING CELLS'], { w: 384, h: 100, font: 'bold 40px Georgia, serif', bg: '#2a2a2e', fg: '#e8e0c8' }) }), jp.x, 2.75, jp.z - 0.12, { ry: Math.PI, cast: false });
    P.exit(jailDoor, 'Holding cells <span class="muted">(visit an inmate)</span>', 'jail');
    P.exit(plate, 'Holding cells <span class="muted">(visit an inmate)</span>', 'jail');
    P.arrive.jail = { pos: new THREE.Vector3(jp.x, 0, jp.z - 1.3), yaw: 0 };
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
  P.arrive.canteen = { pos: new THREE.Vector3(-17.6, 0, 0), yaw: -Math.PI / 2 };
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

// ---------------------------------------------------------------- shared bits
function lampPost(P, x, z, iron, { h = 3.4, intensity = 8, distance = 12 } = {}) {
  P.cyl(0.06, 0.09, h, iron, x, h / 2, z, { seg: 10, collide: true });
  P.box(0.28, 0.32, 0.28, iron, x, h + 0.15, z);
  P.lamp(x, h - 0.05, z, { intensity, distance });
}
function benchAt(P, bx, bz, ry, wood, iron, { shelter = false } = {}) {
  const g = new THREE.Group(); g.position.set(bx, 0, bz); g.rotation.y = ry; P.group.add(g);
  P.box(1.8, 0.07, 0.45, wood, 0, SEAT - 0.035, 0, { parent: g });
  P.box(1.8, 0.42, 0.06, wood, 0, SEAT + 0.28, -0.24, { parent: g });
  for (const s of [-0.75, 0.75]) P.box(0.08, SEAT, 0.45, iron, s, SEAT / 2, 0, { parent: g });
  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  P.colliders.push([bb.min.x + 0.12, bb.max.x - 0.12, bb.min.z + 0.12, bb.max.z - 0.12]);
  for (const s of [-0.45, 0.45]) { const p = new THREE.Vector3(s, 0, 0.02).applyMatrix4(g.matrixWorld); P.spot(p.x, p.z, ry, 'sit', { seatH: SEAT, shelter }); }
}
function swayingTree(P, tx, tz, trees, { s = 1, collide = true, rng } = {}) {
  const t = new THREE.Group(); t.position.set(tx, 0, tz); P.group.add(t);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * s, 0.17 * s, 2.6 * s, 8), P.mats.bark || (P.mats.bark = P.std({ color: 0x4a3626, roughness: 0.95 })));
  trunk.position.y = 1.3 * s; trunk.castShadow = true; t.add(trunk);
  const leaf = P.mats.leaf || (P.mats.leaf = P.std({ color: 0x48662f, roughness: 0.9, flatShading: true }));
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry((1.1 - k * 0.15) * s, 1), leaf);
    c.position.set(rng ? rng.float(-0.4, 0.4) * s : 0, (2.7 + k * 0.6) * s, rng ? rng.float(-0.4, 0.4) * s : 0); c.castShadow = true; t.add(c);
  }
  if (collide) P.circles.push({ x: tx, z: tz, r: 0.3 * s });
  trees.push(t);
}
const swayTrees = (P, trees, k = 0.06) => P.updaters.push((dt, sky) => { const w = sky?.wind; if (!w) return; const t = performance.now() / 1000; for (const [i, tr] of trees.entries()) { const j = 1 + 0.25 * Math.sin(t * 1.7 + i); tr.rotation.z = -w.x * k * j; tr.rotation.x = w.y * k * j; } });
function puddles(P, rng, n, x0, x1, z0, z1, avoid = () => false) {
  for (let i = 0; i < n; i++) {
    const pd = new THREE.Mesh(new THREE.CircleGeometry(rng.float(0.4, 1.1), 20), P.std({ color: 0x1c2228, roughness: 0.04, metalness: 0.6, transparent: true, opacity: 0 }));
    pd.rotation.x = -Math.PI / 2; pd.scale.set(1, rng.float(0.5, 1), 1);
    let x, z, k = 0; do { x = rng.float(x0, x1); z = rng.float(z0, z1); } while (avoid(x, z) && k++ < 20);
    pd.position.set(x, 0.012, z); P.group.add(pd); P.puddles.push(pd);
  }
}

// ---------------------------------------------------------------- the Gardens
function buildGardens(P) {
  const rng = new RNG(6601);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), P.mat('grass', 'grass', [14, 14]));
  grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; P.group.add(grass);
  P.snowGround = [grass];
  const path = P.mat('path', 'flagstone', [1, 6], { color: 0xc8bca8 });
  const p1 = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 30), path); p1.rotation.x = -Math.PI / 2; p1.position.set(0, 0.006, 2); p1.receiveShadow = true; P.group.add(p1);
  const p2 = new THREE.Mesh(new THREE.PlaneGeometry(26, 2), P.mat('path2', 'flagstone', [6, 1], { color: 0xc8bca8 })); p2.rotation.x = -Math.PI / 2; p2.position.set(0, 0.007, -3); p2.receiveShadow = true; P.group.add(p2);
  const wood = P.mat('wood', 'wood', [1, 1]);
  const iron = P.std({ color: 0x23262a, metalness: 0.6, roughness: 0.45 });
  const stone = P.mat('stone', 'concrete', [2, 2], { color: 0xb9b2a6 });
  const brick = P.mat('brick', 'brick', [6, 2]);
  const hedge = P.std({ color: 0x35512a, roughness: 0.95, flatShading: true });
  // brick walls around three sides, a hedge in front of them; the Haven wall looms to the north
  P.box(44, 3.2, 0.5, brick, 0, 1.6, -17, { collide: true }); P.box(0.5, 3.2, 34, brick, -21, 1.6, 0, { collide: true }); P.box(0.5, 3.2, 34, brick, 21, 1.6, 0, { collide: true });
  for (const [x, z, w, d] of [[0, -16.2, 41, 1], [-20.2, 0, 1, 31], [20.2, 0, 1, 31]]) P.box(w, 1.6, d, hedge, x, 0.8, z);
  const wallMat = P.mat('wall', 'concrete', [12, 3], { color: 0x8d8a84 });
  // the town wall beyond the hedge: lower, with battlements, so it reads as the Wall Walk and not a blank slab
  P.box(120, 9, 3, wallMat, 0, 4.5, -34, { cast: false });
  for (let x = -58; x <= 58; x += 2.4) P.box(1.3, 1.1, 3, wallMat, x, 9.55, -34, { cast: false });
  // the way back: an arch in the south wall, with rooftops of the square behind it
  P.box(18.5, 3.2, 0.5, brick, -11.75, 1.6, 17, { collide: true }); P.box(18.5, 3.2, 0.5, brick, 11.75, 1.6, 17, { collide: true });
  P.box(5, 1, 0.6, brick, 0, 3.7, 17);
  const arch = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.2, 8, 20, Math.PI), stone); arch.position.set(0, 3.0, 16.65); P.group.add(arch);
  const gate = P.box(2.5, 3.0, 0.1, P.std({ color: 0x1a1a1c, metalness: 0.5, roughness: 0.5 }), 0, 1.5, 17.1);
  P.exit(gate, 'Back to the Market Square', 'square');
  for (let i = 0; i < 6; i++) P.box(rng.float(5, 8), rng.float(8, 13), 6, P.mat('pl' + (i % 3), 'plaster', [2, 2], { color: [0xd8c8a8, 0xc9b9a0, 0xb8c4c0][i % 3] }), -18 + i * 7.2, 5, 23, { cast: false });
  P.colliders.push([-40, 40, 17.2, 60]);
  // raised vegetable beds
  const soil = P.mat('soil', 'soil', [1, 2]);
  const plantCols = [0x5d8a3a, 0x7aa23a, 0x4a7a2a, 0x8a9a3a];
  const bed = (bx, bz, w, d) => {
    for (const [x, z, ww, dd] of [[bx, bz - d / 2, w, 0.1], [bx, bz + d / 2, w, 0.1], [bx - w / 2, bz, 0.1, d], [bx + w / 2, bz, 0.1, d]]) P.box(ww, 0.35, dd, wood, x, 0.17, z);
    P.box(w - 0.1, 0.3, d - 0.1, soil, bx, 0.16, bz, { collide: true, pad: 0.05 });
    const col = rng.pick(plantCols), tall = rng.chance(0.4);
    for (let r0 = -d / 2 + 0.35; r0 < d / 2 - 0.2; r0 += 0.45) for (let c0 = -w / 2 + 0.3; c0 < w / 2 - 0.2; c0 += 0.4) {
      const pl = new THREE.Mesh(tall ? new THREE.ConeGeometry(0.1, 0.5, 6) : new THREE.IcosahedronGeometry(0.14, 0), P.mats['plant' + col] || (P.mats['plant' + col] = P.std({ color: col, roughness: 0.85, flatShading: true })));
      pl.position.set(bx + c0 + rng.float(-0.05, 0.05), tall ? 0.55 : 0.38, bz + r0); pl.castShadow = true; P.group.add(pl);
    }
    P.spot(bx, bz + d / 2 + 0.55, Math.PI, 'stand', { tag: 'garden' });
  };
  for (const [bx, bz] of [[-12, 3], [-7, 3], [-12, 8], [-7, 8], [7, 8], [12, 8]]) bed(bx, bz, 3.4, 2.2);
  // the greenhouse (shelter from the rain)
  const glass = P.std({ color: 0xcfe6e8, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
  const frame = P.std({ color: 0xe6e6e0, roughness: 0.5 });
  const gx = 10, gz = -10, GW = 7, GD = 4.5, GH = 2.6;
  for (const [x, z, w, d] of [[gx, gz - GD / 2, GW, 0.04], [gx - GW / 2, gz, 0.04, GD], [gx + GW / 2, gz, 0.04, GD], [gx - GW / 4 - 0.6, gz + GD / 2, GW / 2 - 1.2, 0.04], [gx + GW / 4 + 0.6, gz + GD / 2, GW / 2 - 1.2, 0.04]]) P.box(w, GH, d, glass, x, GH / 2, z, { collide: true, cast: false });
  for (const s2 of [-1, 1]) { const rf = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD * 0.62), glass); rf.position.set(gx, GH + 0.55, gz + s2 * GD * 0.25); rf.rotation.x = -Math.PI / 2 + s2 * 0.75; P.group.add(rf); }
  for (let i = 0; i <= 6; i++) { const fx = gx - GW / 2 + (i * GW) / 6; P.box(0.06, GH, 0.06, frame, fx, GH / 2, gz - GD / 2); if (i !== 3) P.box(0.06, GH, 0.06, frame, fx, GH / 2, gz + GD / 2); }
  P.box(GW, 0.06, 0.06, frame, gx, GH, gz - GD / 2); P.box(GW, 0.06, 0.06, frame, gx, GH, gz + GD / 2); P.box(GW, 0.06, 0.06, frame, gx, GH + 1.1, gz);
  P.box(GW - 1, 0.8, 0.6, wood, gx, 0.4, gz - GD / 2 + 0.45, { collide: true });
  for (let i = 0; i < 9; i++) { const pot = P.cyl(0.11, 0.08, 0.18, P.mats.pot || (P.mats.pot = P.std({ color: 0xa0583a, roughness: 0.8 })), gx - 2.6 + i * 0.65, 0.89, gz - GD / 2 + 0.45, { seg: 10 }); const lf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), P.mats.plant0x5d8a3a || P.std({ color: 0x5d8a3a })); lf.position.set(pot.position.x, 1.07, pot.position.z); P.group.add(lf); }
  P.spot(gx - 1.6, gz + 0.4, Math.PI, 'stand', { shelter: true, tag: 'greenhouse' });
  P.spot(gx + 1.8, gz + 0.2, Math.PI * 0.8, 'stand', { shelter: true, tag: 'greenhouse' });
  // a pond with a few lily pads
  P.cyl(3.1, 3.2, 0.3, stone, -9, 0.15, -9, { seg: 36, collide: true });
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.85, 36), P.std({ color: 0x2f4a48, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.9 }));
  water.rotation.x = -Math.PI / 2; water.position.set(-9, 0.27, -9); P.group.add(water);
  for (let i = 0; i < 7; i++) { const lp = new THREE.Mesh(new THREE.CircleGeometry(rng.float(0.15, 0.3), 10, 0.4, Math.PI * 1.8), P.std({ color: 0x4a7a3a, roughness: 0.7 })); lp.rotation.x = -Math.PI / 2; const a = rng.float(0, 6.28), rr = rng.float(0.5, 2.4); lp.position.set(-9 + Math.cos(a) * rr, 0.28, -9 + Math.sin(a) * rr); P.group.add(lp); }
  benchAt(P, -9, -4.9, Math.PI, wood, iron); benchAt(P, -4.9, -9, -Math.PI / 2, wood, iron);
  // a pergola with climbing vines over two benches (shelter)
  const px = 2, pz = -11;
  for (const [a, b] of [[-2, -1.4], [2, -1.4], [-2, 1.4], [2, 1.4]]) P.box(0.15, 2.6, 0.15, wood, px + a, 1.3, pz + b, { collide: true });
  for (let i = -2; i <= 2; i += 0.5) P.box(0.08, 0.12, 3.2, wood, px + i, 2.65, pz);
  const vine = P.std({ color: 0x3f6a2c, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 26; i++) { const v = new THREE.Mesh(new THREE.IcosahedronGeometry(rng.float(0.2, 0.38), 0), vine); v.position.set(px + rng.float(-2.1, 2.1), 2.7 + rng.float(-0.1, 0.2), pz + rng.float(-1.5, 1.5)); v.castShadow = true; P.group.add(v); }
  benchAt(P, px, pz - 0.8, 0, wood, iron, { shelter: true }); benchAt(P, px, pz + 0.85, Math.PI, wood, iron, { shelter: true });
  // flowers along the path
  const petals = [0xd84a5a, 0xe8c84a, 0xf2f0f0, 0x9a5ad8, 0xe88a3a];
  for (let i = 0; i < 90; i++) { const side = rng.chance(0.5) ? -1 : 1; const f = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), P.mats['fl' + (i % 5)] || (P.mats['fl' + (i % 5)] = P.std({ color: petals[i % 5], roughness: 0.6 }))); f.position.set(side * rng.float(1.3, 2.2), rng.float(0.12, 0.3), rng.float(-13, 15)); P.group.add(f); }
  const trees = [];
  for (const [tx, tz, s] of [[-16, -12, 1.2], [16, -2, 1.1], [-16, 13, 1], [16, 13, 1.15], [5, 1, 0.9], [-3, -13, 1]]) swayingTree(P, tx, tz, trees, { s, rng });
  swayTrees(P, trees);
  for (const [lx, lz] of [[-1.8, -3], [1.8, 8], [-1.8, 13], [14, -3]]) lampPost(P, lx, lz, iron);
  for (const [sx, sz, yaw] of [[-4, 0, 0.6], [4, 3, -0.8], [0.6, -6.2, 3.1], [15, 5, -1.6], [-15, -2, 1.5]]) P.spot(sx, sz, yaw, 'stand');
  puddles(P, rng, 8, -14, 14, -6, 14, (x, z) => Math.abs(x) > 4 && z > 1 && z < 10);
  P.colliders.push([-40, 40, -60, -16.5], [-60, -20.5, -60, 60], [20.5, 60, -60, 60]);
  P.spawn = { pos: new THREE.Vector3(0, 0, 15.2), yaw: 0 };
  P.arrive = { square: P.spawn };
}

// ---------------------------------------------------------------- the Wall Walk
function buildRampart(P) {
  const rng = new RNG(7701);
  const L = 30, Wd = 2.3;
  const flag = P.mat('flag', 'flagstone', [12, 1], { color: 0xa8a49c });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(L * 2, Wd * 2), flag); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; P.group.add(floor);
  P.snowGround = [floor];
  const wallMat = P.mat('wall', 'concrete', [20, 6], { color: 0x8d8a84 });
  const iron = P.std({ color: 0x23262a, metalness: 0.6, roughness: 0.45 });
  const wood = P.mat('wood', 'wood', [1, 1]);
  // the wall itself, falling away to the ground far below
  P.box(L * 2 + 6, 26, Wd * 2 + 1.6, wallMat, 0, -13.05, 0, { cast: false });
  // parapets: crenellated on the outside (north), a plain rail wall on the inside (south)
  P.box(L * 2, 0.75, 0.5, wallMat, 0, 0.375, -Wd - 0.25, { collide: true });
  for (let x = -L + 0.6; x < L; x += 1.6) P.box(0.8, 0.6, 0.5, wallMat, x, 1.05, -Wd - 0.25);
  P.box(L * 2, 1.05, 0.35, wallMat, 0, 0.52, Wd + 0.18, { collide: true });
  // outside: the wasteland, ruins on the horizon
  const waste = new THREE.Mesh(new THREE.PlaneGeometry(500, 300), P.mat('waste', 'concrete', [40, 24], { color: 0x6a5e4c }));
  waste.rotation.x = -Math.PI / 2; waste.position.set(0, -26, -150); P.group.add(waste);
  const ruin = P.std({ color: 0x3c3a38, roughness: 1 });
  for (let i = 0; i < 40; i++) { const w = rng.float(3, 14), h = rng.float(3, 26), d = rng.float(3, 12); P.box(w, h, d, ruin, rng.float(-160, 160), -26 + h / 2, -rng.float(50, 240), { cast: false, ry: rng.float(-0.4, 0.4) }); }
  for (let i = 0; i < 18; i++) { const t = P.cyl(0.15, 0.3, rng.float(3, 7), P.std({ color: 0x2a2420 }), rng.float(-60, 60), -24, -rng.float(12, 60), { seg: 6, cast: false }); t.rotation.z = rng.float(-0.4, 0.4); }
  // inside: the Haven's rooftops below
  const roofCols = [0x5a3a30, 0x4a3a34, 0x6a4a3a, 0x3a3a3c];
  for (let i = 0; i < 34; i++) { const w = rng.float(5, 10), h = rng.float(10, 20), d = rng.float(5, 9); const b = P.box(w, h, d, P.mats['roof' + (i % 4)] || (P.mats['roof' + (i % 4)] = P.std({ color: roofCols[i % 4], roughness: 0.9 })), rng.float(-60, 60), -26 + h / 2, rng.float(8, 70), { cast: false }); }
  P.colliders.push([-60, 60, -60, -Wd], [-60, 60, Wd, 60], [-60, -L + 1, -60, 60], [L - 0.5, 60, -60, 60]);
  // braziers along the walk (lit at dusk)
  for (const bx of [-18, -6, 6, 18]) { P.cyl(0.32, 0.18, 0.4, iron, bx, 0.95, Wd - 0.15, { seg: 12 }); P.box(0.08, 0.75, 0.08, iron, bx, 0.38, Wd - 0.15, { collide: true }); P.lamp(bx, 1.3, Wd - 0.15, { color: 0xff9a40, intensity: 7, distance: 10, bulbR: 0.2 }); }
  // banners that stream out in the wind
  const banners = [];
  for (const bx of [-12, 0, 12]) {
    P.box(0.07, 3.2, 0.07, iron, bx, 1.6 + 0.6, -Wd - 0.25);
    const bn = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.7, 8, 1), P.std({ map: stripeTex('#7a2a24', '#e8dcc0', 3), side: THREE.DoubleSide, roughness: 0.9 }));
    bn.geometry.translate(0.7, 0, 0); bn.position.set(bx, 3.3, -Wd - 0.25); bn.castShadow = true; P.group.add(bn); banners.push(bn);
  }
  P.updaters.push((dt, sky) => {
    const w = sky?.wind || new THREE.Vector2(), t = performance.now() / 1000, str = Math.min(1.5, w.length());
    for (const [i, bn] of banners.entries()) {
      bn.rotation.y = Math.atan2(-w.y, w.x || 0.01) + Math.sin(t * 2 + i) * 0.2 * (1 - str * 0.5);
      const pos = bn.geometry.attributes.position; for (let k = 0; k < pos.count; k++) { const x = pos.getX(k); pos.setZ(k, Math.sin(x * 4 - t * (4 + str * 6)) * 0.08 * x * (0.3 + str)); } pos.needsUpdate = true;
      bn.scale.y = 1 - (1 - Math.min(1, str + 0.2)) * 0.4;
    }
  });
  // the watch hut at the east end (shelter, stools by a stove)
  const hx = L - 3.5;
  const plank = P.mat('planks', 'planks', [2, 2]);
  P.box(0.2, 2.8, Wd * 2, wood, hx + 2.6, 1.4, 0, { collide: true });
  P.box(5.4, 2.8, 0.2, wood, hx, 1.4, -Wd + 0.1, { collide: true });
  P.box(5.4, 0.2, Wd * 2 + 0.6, plank, hx, 2.9, 0);
  P.box(0.7, 0.8, 0.7, iron, hx + 1.9, 0.4, -1.2, { collide: true });
  P.lamp(hx + 1.9, 1.2, -1.2, { color: 0xff8a3a, intensity: 4, distance: 6, always: true, bulbR: 0.12 });
  for (const [sx, sz] of [[hx + 0.6, -1.3], [hx + 1.3, 0.2], [hx - 0.6, -0.6]]) { P.cyl(0.18, 0.18, 0.05, wood, sx, 0.46, sz, { seg: 12 }); P.cyl(0.05, 0.06, 0.44, iron, sx, 0.22, sz, { seg: 8, collide: true }); P.spot(sx, sz, Math.atan2(hx + 1.9 - sx, -1.2 - sz), 'sit', { seatH: 0.48, shelter: true }); }
  // the stair hatch back down
  P.box(2.6, 2.6, 0.25, wallMat, -L + 2, 1.3, Wd - 0.3);
  const hatch = P.box(1.1, 2.1, 0.08, P.std({ color: 0x4b2f1e, roughness: 0.7 }), -L + 2, 1.05, Wd - 0.44, { ry: Math.PI, cast: false });
  P.box(1.6, 0.34, 0.04, P.std({ map: signTex(['STAIRS DOWN'], { w: 384, h: 100, font: 'bold 46px Georgia, serif' }) }), -L + 2, 2.35, Wd - 0.45, { ry: Math.PI, cast: false });
  P.exit(hatch, 'Take the stairs down to the Market Square', 'square');
  // spots: leaning on the parapet looking out, and along the walk
  for (const x of [-20, -14, -9, -3, 3, 9, 15]) P.spot(x + rng.float(-0.8, 0.8), -Wd + 0.45, Math.PI, 'stand', { tag: 'lookout' });
  for (const x of [-16, -1, 13]) P.spot(x, Wd - 0.6, 0, 'stand');
  P.windBoost = 1.8;
  P.spawn = { pos: new THREE.Vector3(-L + 2, 0, Wd - 1.4), yaw: -Math.PI / 2 };
  P.arrive = { square: P.spawn };
}

// ---------------------------------------------------------------- the Bathhouse
function buildBathhouse(P) {
  const rng = new RNG(8801);
  const W = 9, D = 7, H = 5;
  const tile = P.mat('tile', 'tiles', [10, 8], { color: 0xd8e2e4 });
  const wallTile = P.mat('wtile', 'tiles', [10, 3], { color: 0xb8d0d4 });
  const plaster = P.mat('pl', 'plaster', [4, 1], { color: 0xe6dccc });
  const wood = P.mat('wood', 'wood', [1, 1]);
  const stone = P.mat('stone', 'concrete', [2, 2], { color: 0xc8c0b4 });
  // floor around a sunken pool
  const PX = 0, PZ = -0.5, PW = 9, PD = 5.4, depth = 0.55;
  const ring = [[-W, PX - PW / 2, -D, D], [PX + PW / 2, W, -D, D], [PX - PW / 2, PX + PW / 2, -D, PZ - PD / 2], [PX - PW / 2, PX + PW / 2, PZ + PD / 2, D]];
  for (const [x0, x1, z0, z1] of ring) { const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), tile); f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); f.receiveShadow = true; P.group.add(f); }
  const poolTile = P.mat('ptile', 'tiles', [6, 1], { color: 0x5a9aa8 });
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(PW, PD), P.mat('pfloor', 'tiles', [6, 4], { color: 0x4a8a9a })); pf.rotation.x = -Math.PI / 2; pf.position.set(PX, -depth, PZ); P.group.add(pf);
  for (const [x, z, w, d] of [[PX, PZ - PD / 2, PW, 0.05], [PX, PZ + PD / 2, PW, 0.05], [PX - PW / 2, PZ, 0.05, PD], [PX + PW / 2, PZ, 0.05, PD]]) P.box(w, depth, d, poolTile, x, -depth / 2, z, { cast: false });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(PW, PD, 24, 16), P.std({ color: 0x5fb4c4, roughness: 0.03, metalness: 0.15, transparent: true, opacity: 0.55, depthWrite: false }));
  water.rotation.x = -Math.PI / 2; water.position.set(PX, -0.14, PZ); P.group.add(water);
  P.updaters.push(() => { const t = performance.now() / 1000, pos = water.geometry.attributes.position; for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 2.1 + t * 1.3) * 0.012 + Math.cos(pos.getY(k) * 2.7 + t) * 0.01); pos.needsUpdate = true; });
  P.colliders.push([PX - PW / 2 - 0.15, PX + PW / 2 + 0.15, PZ - PD / 2 - 0.15, PZ + PD / 2 + 0.15]);
  // a stone rim to sit on (legs in the water)
  for (const [x, z, w, d] of [[PX, PZ - PD / 2 - 0.15, PW + 0.6, 0.3], [PX, PZ + PD / 2 + 0.15, PW + 0.6, 0.3], [PX - PW / 2 - 0.15, PZ, 0.3, PD], [PX + PW / 2 + 0.15, PZ, 0.3, PD]]) P.box(w, 0.08, d, stone, x, 0.04, z);
  // rim seats: sitting on the edge facing the water
  for (const x of [-3, -1, 1.6, 3.4]) { P.spot(x, PZ + PD / 2 + 0.12, Math.PI, 'sit', { seatH: 0.06, tag: 'rim' }); P.spot(x + 0.4, PZ - PD / 2 - 0.12, 0, 'sit', { seatH: 0.06, tag: 'rim' }); }
  // walls: tiled below, plaster above; tall windows high on the north wall
  P.wall(-W, -D, W, -D, H, plaster); P.wall(-W, D, W, D, H, plaster); P.wall(-W, -D, -W, D, H, plaster); P.wall(W, -D, W, D, H, plaster);
  P.box(W * 2, 1.6, 0.05, wallTile, 0, 0.8, -D + 0.14); P.box(W * 2, 1.6, 0.05, wallTile, 0, 0.8, D - 0.14);
  P.box(0.05, 1.6, D * 2, wallTile, -W + 0.14, 0.8, 0); P.box(0.05, 1.6, D * 2, wallTile, W - 0.14, 0.8, 0);
  for (let i = -3; i <= 3; i += 2) { P.box(1.4, 2.0, 0.05, P.windowMat(), i * 2.2, 3.3, -D + 0.14, { cast: false }); const a = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16, 0, Math.PI), P.windowMat()); a.position.set(i * 2.2, 4.3, -D + 0.145); P.group.add(a); }
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), plaster); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; P.group.add(ceil);
  // columns along the pool
  for (const x of [-4.5, 0, 4.5]) for (const z of [PZ - PD / 2 - 1.1, PZ + PD / 2 + 1.1]) P.cyl(0.28, 0.32, H, stone, x, H / 2, z, { seg: 16, collide: true });
  // benches and towel shelves along the walls
  for (const x of [-6, -2, 2]) { P.box(2.4, 0.08, 0.5, wood, x, 0.46, D - 0.5, { collide: true }); for (const s of [-0.9, 0.9]) P.box(0.08, 0.42, 0.45, wood, x + s, 0.21, D - 0.5); for (const s of [-0.5, 0.5]) P.spot(x + s, D - 0.52, Math.PI, 'sit', { seatH: 0.5 }); }
  P.box(0.5, 1.8, 2.4, wood, W - 0.4, 0.9, -3, { collide: true });
  const towelCols = [0xf2f0ea, 0xa8c8d8, 0xe8c8c0];
  for (let i = 0; i < 12; i++) P.box(0.4, 0.12, 0.55, P.mats['tw' + (i % 3)] || (P.mats['tw' + (i % 3)] = P.std({ color: towelCols[i % 3], roughness: 1 })), W - 0.45, 0.3 + Math.floor(i / 3) * 0.42, -3.7 + (i % 3) * 0.7);
  // warm lamps
  for (const [lx, lz] of [[-5, -4], [5, -4], [-5, 4], [5, 4], [0, 5.5]]) P.lamp(lx, H - 0.4, lz, { color: 0xffd2a0, intensity: 6, distance: 11, always: true, shadow: lx === -5 && lz === 4 });
  // steam rising off the water
  const N = 160, sp = new Float32Array(N * 3), seed = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { seed[i * 3] = rng.float(-PW / 2, PW / 2); seed[i * 3 + 1] = rng.float(0, 2.6); seed[i * 3 + 2] = rng.float(-PD / 2, PD / 2); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const steamTex = new THREE.CanvasTexture(c);
  const steam = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.4, map: steamTex, transparent: true, opacity: 0.22, depthWrite: false }));
  P.disposables.push(steam.material, steamTex, sg);
  steam.frustumCulled = false; P.group.add(steam);
  P.updaters.push((dt) => { for (let i = 0; i < N; i++) { let y = seed[i * 3 + 1] + dt * 0.25; if (y > 2.6) y = 0; seed[i * 3 + 1] = y; sp[i * 3] = PX + seed[i * 3] + Math.sin(y * 2 + i) * 0.2; sp[i * 3 + 1] = -0.1 + y; sp[i * 3 + 2] = PZ + seed[i * 3 + 2]; } sg.attributes.position.needsUpdate = true; });
  // the door out
  const door = P.box(1.2, 2.3, 0.08, P.std({ color: 0x4b2f1e, roughness: 0.7 }), -6.5, 1.15, D - 0.15, { cast: false });
  P.box(1.1, 0.3, 0.04, P.std({ map: signTex(['EXIT'], { w: 256, h: 80, font: 'bold 50px Georgia, serif' }) }), -6.5, 2.55, D - 0.18, { ry: Math.PI, cast: false });
  P.exit(door, 'Out to the Market Square', 'square');
  for (const [sx, sz, yaw] of [[-7.5, -3, 1.2], [7.2, 1.5, -1.6], [-6, 3.5, 2.4]]) P.spot(sx, sz, yaw, 'stand');
  P.bath = true; // residents here are undressed and damp
  P.spawn = { pos: new THREE.Vector3(-6.5, 0, D - 1.0), yaw: 0 };
  P.arrive = { square: P.spawn };
}

// ---------------------------------------------------------------- the Clinic
function buildClinic(P) {
  const W = 8, D = 5.5, H = 3.4;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('tile', 'tiles', [8, 6], { color: 0xdde4e0 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; P.group.add(floor);
  const wallM = P.mat('pl', 'plaster', [3, 1], { color: 0xeef0ea });
  P.wall(-W, -D, W, -D, H, wallM); P.wall(-W, D, W, D, H, wallM); P.wall(-W, -D, -W, D, H, wallM); P.wall(W, -D, W, D, H, wallM);
  P.box(W * 2, 1.0, 0.05, P.std({ color: 0x8fb8b0, roughness: 0.6 }), 0, 0.5, -D + 0.14); P.box(W * 2, 1.0, 0.05, P.std({ color: 0x8fb8b0, roughness: 0.6 }), 0, 0.5, D - 0.14);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), wallM); ceil.rotation.x = Math.PI / 2; ceil.position.y = H; P.group.add(ceil);
  for (let i = -3; i <= 3; i += 2) P.box(1.3, 1.4, 0.05, P.windowMat(), i * 2.1, 1.9, -D + 0.14, { cast: false });
  const steel = P.std({ color: 0xb8c0c4, metalness: 0.6, roughness: 0.35 });
  const sheet = P.std({ color: 0xf2f2ee, roughness: 0.95 });
  const blanket = P.std({ color: 0x8aa0b8, roughness: 0.95 });
  const curtain = P.std({ color: 0xa8c8c0, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
  // cots in two rows, heads to the walls (same proportions as the checkpoint ward's)
  const beds = [];
  for (const side of [false, true]) for (const x of [-5.5, -2, 1.5, 5]) {
    const z = side ? 2.6 : -2.6, head = side ? 1 : -1;
    P.box(0.95, 0.08, 2.05, steel, x, 0.52, z, { collide: true, pad: 0.05 });
    P.box(0.9, 0.12, 2.0, sheet, x, 0.6, z);
    P.box(0.92, 0.05, 1.2, blanket, x, 0.665, z - head * 0.35);
    P.box(0.5, 0.1, 0.32, sheet, x, 0.7, z + head * 0.78);
    for (const [a, b] of [[-0.42, -0.95], [0.42, -0.95], [-0.42, 0.95], [0.42, 0.95]]) P.box(0.04, 0.5, 0.04, steel, x + a, 0.25, z + b);
    P.box(0.95, 0.6, 0.04, steel, x, 0.85, z + head * 1.02);
    // a curtain between beds and a stool for visitors
    P.box(0.02, 2.0, 2.0, curtain, x + 1.2, 1.15, z, { cast: false });
    P.cyl(0.04, 0.04, 2.3, steel, x + 1.2, 1.15, z - head * 1.0, { seg: 6 });
    const bed = { kind: 'cot', x, z, side, ry: side ? Math.PI : 0 };
    beds.push(bed);
    P.spot(x, z, bed.ry, 'lie', { bed });
  }
  // the nurses' desk, a medicine cabinet, a drip stand
  P.box(2.4, 0.9, 0.8, P.mat('wood', 'wood', [1, 1]), 6.4, 0.45, 0, { collide: true });
  P.box(0.5, 2.0, 1.6, steel, W - 0.4, 1.0, 3.8, { collide: true });
  const red = P.std({ color: 0xb02020, roughness: 0.6 });
  P.box(0.5, 0.15, 0.04, red, 6.4, 1.5, -0.5); P.box(0.15, 0.5, 0.04, red, 6.4, 1.5, -0.5);
  for (const [lx, lz] of [[-4, 0], [0, 0], [4, 0]]) P.lamp(lx, H - 0.25, lz, { color: 0xf0f4ff, intensity: 5, distance: 10, always: true, bulbR: 0.12 });
  const door = P.box(1.2, 2.3, 0.08, P.std({ color: 0xe8eee8, roughness: 0.5 }), -6.6, 1.15, D - 0.15, { cast: false });
  P.box(1.1, 0.3, 0.04, P.std({ map: signTex(['EXIT'], { w: 256, h: 80, font: 'bold 50px Georgia, serif' }) }), -6.6, 2.55, D - 0.18, { ry: Math.PI, cast: false });
  P.exit(door, 'Out to the Market Square', 'square');
  for (const [sx, sz, yaw] of [[3.2, 0.6, -1.4], [-0.3, -0.8, 1.2]]) P.spot(sx, sz, yaw, 'stand');
  P.clinic = true;
  P.spawn = { pos: new THREE.Vector3(-6.6, 0, D - 1.0), yaw: 0 };
  P.arrive = { square: P.spawn };
}

// ---------------------------------------------------------------- the Library
// book spines painted on a canvas, so a whole shelf is one plane
function spineTex(rng, w = 512, h = 128) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#2a1e14'; g.fillRect(0, 0, w, h);
  const cols = ['#7a2a24', '#2f4a6a', '#3f5d34', '#8a6a2a', '#5a3a5a', '#c8b48a', '#3a3a3a', '#8a4a2a', '#2a5a5a'];
  let x = 2;
  while (x < w - 4) {
    const bw = rng.int(8, 22), bh = rng.int(Math.round(h * 0.6), h - 4);
    g.fillStyle = rng.pick(cols); g.fillRect(x, h - bh, bw, bh);
    g.fillStyle = 'rgba(255,230,180,0.35)'; g.fillRect(x + 2, h - bh + 10, bw - 4, 3); g.fillRect(x + 2, h - 14, bw - 4, 2);
    x += bw + (rng.chance(0.08) ? rng.int(6, 16) : 1);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function buildLibrary(P) {
  const rng = new RNG(9901);
  const W = 7.5, D = 6, H = 4.2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('planks', 'planks', [3, 3], { color: 0x9a7a5a }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; P.group.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3), P.std({ color: 0x6a2a2a, roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(3.4, 0.005, 2.2); P.group.add(rug);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('ceil', 'wood', [4, 4], { color: 0x5a4a3a }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; P.group.add(ceil);
  const plaster = P.mat('pl', 'plaster', [3, 1], { color: 0xd8ccb4 });
  const wood = P.mat('wood', 'wood', [1, 1], { color: 0x7a5a3a });
  const dark = P.std({ color: 0x2a2018, roughness: 0.8 });
  const iron = P.std({ color: 0x23262a, metalness: 0.6, roughness: 0.45 });
  P.wall(-W, -D, W, -D, H, plaster); P.wall(-W, D, W, D, H, plaster); P.wall(-W, -D, -W, D, H, plaster); P.wall(W, -D, W, D, H, plaster);
  // tall shelves along the north and west walls
  const shelf = (x, z, ry, len) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; P.group.add(g);
    // a back panel, sides and open shelves, with a row of book spines standing on each
    P.box(len, 3, 0.05, dark, 0, 1.5, -0.18, { parent: g });
    for (const k of [-1, 1]) P.box(0.05, 3, 0.4, dark, k * (len / 2 - 0.025), 1.5, 0, { parent: g });
    P.box(len, 0.05, 0.4, dark, 0, 3, 0, { parent: g });
    for (let k = 0; k < 5; k++) {
      const y = 0.12 + k * 0.57;
      P.box(len - 0.1, 0.04, 0.38, wood, 0, y, 0.0, { parent: g });
      const books = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.2, 0.42), P.std({ map: spineTex(rng), roughness: 0.8 }));
      books.position.set(0, y + 0.23, 0.06); g.add(books);
    }
    g.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g);
    P.colliders.push([bb.min.x, bb.max.x, bb.min.z, bb.max.z]);
  };
  shelf(-4.5, -D + 0.25, 0, 4.5); shelf(1.5, -D + 0.25, 0, 4.5); shelf(-W + 0.25, -1, Math.PI / 2, 5);
  // tall windows on the east wall
  for (const z of [-3, 0.5]) { P.box(0.05, 2.2, 1.3, P.windowMat(), W - 0.14, 2.2, z, { cast: false }); P.box(0.25, 0.1, 1.5, wood, W - 0.2, 1.05, z); }
  // reading tables with chairs
  const chair = (cx, cz, ry) => {
    const g = new THREE.Group(); g.position.set(cx, 0, cz); g.rotation.y = ry; P.group.add(g);
    P.box(0.44, 0.05, 0.42, wood, 0, SEAT - 0.025, 0, { parent: g });
    P.box(0.44, 0.5, 0.05, wood, 0, SEAT + 0.27, -0.2, { parent: g });
    for (const [a, b] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) P.box(0.04, SEAT, 0.04, dark, a, SEAT / 2, b, { parent: g });
  };
  P.size = { W: W * 2, D: D * 2, H, flip: 1 }; // for walking routes around the furniture
  P.gameTables = [];
  const table = (tx, tz) => {
    const top = P.box(2.2, 0.06, 1.0, wood, tx, 0.76, tz, { collide: true, pad: -0.05 });
    // games night: any reading table will do
    P.exit(top, 'Set up a game at this table <span class="muted">(with whoever\'s here)</span>', 'game:' + P.gameTables.length);
    P.gameTables.push({ x: tx, z: tz });
    for (const [a, b] of [[-1, -0.4], [1, -0.4], [-1, 0.4], [1, 0.4]]) P.box(0.07, 0.74, 0.07, dark, tx + a, 0.37, tz + b);
    for (const side of [-1, 1]) for (const a of [-0.55, 0.55]) {
      const yaw = side > 0 ? Math.PI : 0;
      chair(tx + a, tz + side * 0.74, yaw);
      P.spot(tx + a, tz + side * 0.74, yaw, 'sit', { seatH: SEAT, table: true });
    }
    // a reading lamp and a few open books
    P.cyl(0.07, 0.1, 0.04, iron, tx + 0.3, 0.8, tz); P.box(0.02, 0.35, 0.02, iron, tx + 0.3, 0.97, tz);
    P.lamp(tx + 0.3, 1.15, tz, { color: 0xffc980, intensity: 1.6, distance: 4, always: true, bulbR: 0.05 });
    for (let i = 0; i < 2; i++) { const b = P.box(0.3, 0.03, 0.22, P.std({ color: 0xece2cc, roughness: 0.9 }), tx + rng.float(-0.8, 0.0), 0.805, tz + rng.float(-0.25, 0.25)); b.rotation.y = rng.float(-0.4, 0.4); }
  };
  table(-2.6, -1.6); table(1.4, -1.6); table(-2.6, 2.2);
  // a fireplace with two armchairs (sit and read)
  P.box(2.2, 1.4, 0.6, P.mat('stone', 'concrete', [2, 1], { color: 0x8a8278 }), 3.4, 0.7, D - 0.3, { collide: true });
  P.box(1.1, 0.7, 0.1, P.std({ color: 0x0a0806 }), 3.4, 0.45, D - 0.62);
  P.lamp(3.4, 0.35, D - 0.75, { color: 0xff8a3a, intensity: 4, distance: 7, always: true, bulbR: 0.12 });
  for (const s of [-1, 1]) {
    const ax = 3.4 + s * 1.2, az = D - 2.1, ry = Math.PI + s * 0.45;
    const g = new THREE.Group(); g.position.set(ax, 0, az); g.rotation.y = ry; P.group.add(g);
    const cloth = P.std({ color: 0x5a3030, roughness: 0.95 });
    P.box(0.8, 0.42, 0.75, cloth, 0, 0.21, 0, { parent: g }); P.box(0.8, 0.6, 0.18, cloth, 0, 0.7, -0.3, { parent: g });
    for (const k of [-1, 1]) P.box(0.14, 0.25, 0.75, cloth, k * 0.36, 0.52, 0, { parent: g });
    P.circles.push({ x: ax, z: az, r: 0.35 });
    P.spot(ax, az, ry, 'sit', { seatH: 0.42, table: true });
  }
  // hanging lamps
  for (const [lx, lz] of [[-2.6, -1.6], [1.4, -1.6], [-2.6, 2.2], [3.4, 2.4]]) {
    P.box(0.02, 0.8, 0.02, iron, lx, H - 0.4, lz, { cast: false });
    P.lamp(lx, H - 0.85, lz, { intensity: 3.5, distance: 8, always: true, shadow: lx === 1.4 });
  }
  const quiet = signTex(['QUIET PLEASE'], { w: 384, h: 100, font: 'bold 44px Georgia, serif' });
  P.box(1.3, 0.34, 0.04, P.std({ map: quiet }), 0, 2.9, -D + 0.5, { cast: false });
  const door = P.box(1.2, 2.3, 0.08, P.std({ color: 0x4b2f1e, roughness: 0.7 }), -5, 1.15, D - 0.15, { cast: false });
  P.exit(door, 'Out to the Market Square', 'square');
  P.spot(-4, -D + 1.1, 0, 'stand', { tag: 'books' }); P.spot(1.8, -D + 1.1, 0, 'stand', { tag: 'books' }); P.spot(-W + 1.1, 0.5, -Math.PI / 2, 'stand', { tag: 'books' }); P.spot(W - 1, -1.2, Math.PI / 2, 'stand');
  P.spawn = { pos: new THREE.Vector3(-5, 0, D - 1.0), yaw: 0 };
  P.arrive = { square: P.spawn };
}

// ---------------------------------------------------------------- the Workshop
function buildWorkshop(P) {
  const rng = new RNG(9911);
  const W = 8, D = 6, H = 4.6;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('conc', 'concrete', [4, 4], { color: 0x8a8682 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; P.group.add(floor);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D * 2), P.mat('ceil', 'wood', [4, 4], { color: 0x4a4038 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = H; P.group.add(ceil);
  const brick = P.mat('brick', 'brick', [6, 2]);
  const wood = P.mat('wood', 'wood', [1, 1]);
  const dark = P.std({ color: 0x2a2420, roughness: 0.8 });
  const iron = P.std({ color: 0x2a2d31, metalness: 0.7, roughness: 0.4 });
  const steel = P.std({ color: 0x8a9096, metalness: 0.85, roughness: 0.3 });
  P.wall(-W, -D, W, -D, H, brick); P.wall(-W, D, W, D, H, brick); P.wall(-W, -D, -W, D, H, brick); P.wall(W, -D, W, D, H, brick);
  for (let x = -W + 2; x < W; x += 4) P.box(0.3, 0.3, D * 2, dark, x, H - 0.2, 0, { cast: false });
  for (const x of [-4, 0, 4]) { P.box(1.6, 1.5, 0.05, P.windowMat(), x, 2.6, -D + 0.14, { cast: false }); }
  // workbenches along the north wall, with tools and a pegboard
  for (const bx of [-4.5, 0.5]) {
    P.box(3.6, 0.08, 0.9, wood, bx, 0.92, -D + 0.6, { collide: true });
    for (const a of [-1.7, 1.7]) P.box(0.1, 0.9, 0.8, dark, bx + a, 0.45, -D + 0.6);
    P.box(3.4, 1.2, 0.04, P.std({ color: 0xb89a70, roughness: 0.9 }), bx, 1.9, -D + 0.16);
    for (let i = 0; i < 9; i++) { const t = P.box(rng.float(0.05, 0.1), rng.float(0.2, 0.45), 0.03, rng.chance(0.5) ? steel : P.std({ color: rng.pick([0x8a3a2a, 0x3a5a8a, 0xc9a23a]), roughness: 0.5 }), bx - 1.5 + i * 0.37, 1.95 + rng.float(-0.3, 0.3), -D + 0.2); t.rotation.z = rng.float(-0.3, 0.3); }
    for (let i = 0; i < 4; i++) P.box(rng.float(0.1, 0.4), rng.float(0.05, 0.2), rng.float(0.1, 0.3), rng.chance(0.5) ? steel : wood, bx + rng.float(-1.4, 1.4), 1.0, -D + 0.6 + rng.float(-0.2, 0.2));
    P.spot(bx - 0.8, -D + 1.35, Math.PI, 'stand', { tag: 'bench' }); P.spot(bx + 0.9, -D + 1.35, Math.PI, 'stand', { tag: 'bench' });
  }
  // the forge in the east corner (warm glow, always lit)
  P.box(1.6, 0.9, 1.4, P.mat('stone', 'concrete', [1, 1], { color: 0x5a5450 }), W - 1.1, 0.45, -D + 1.1, { collide: true });
  P.box(1.2, 1.6, 1.0, iron, W - 1.1, 2.3, -D + 1.1);
  P.lamp(W - 1.1, 1.1, -D + 1.1, { color: 0xff6a20, intensity: 5, distance: 8, always: true, bulbR: 0.2 });
  P.box(0.5, 0.6, 0.3, steel, W - 2.6, 0.75, -D + 1.3, { collide: true }); // anvil
  // crates and a half-built cart
  for (let i = 0; i < 6; i++) { const s = rng.float(0.5, 0.8); P.box(s, s, s, wood, -W + 0.8 + (i % 3) * 0.85, s / 2 + Math.floor(i / 3) * 0.75, D - 0.8, { collide: i < 3 }); }
  P.box(2.2, 0.15, 1.2, wood, 4, 0.7, 3.2, { collide: true });
  for (const [a, b] of [[-0.9, -0.7], [0.9, -0.7], [-0.9, 0.7], [0.9, 0.7]]) { const wh = P.cyl(0.35, 0.35, 0.08, dark, 4 + a, 0.35, 3.2 + b, { seg: 16 }); wh.rotation.x = Math.PI / 2; }
  // a break table with benches, a kettle
  const tx = -2.2, tz = 2.2;
  P.box(2.4, 0.07, 0.9, wood, tx, 0.76, tz, { collide: true, pad: -0.05 });
  for (const [a, b] of [[-1.1, -0.35], [1.1, -0.35], [-1.1, 0.35], [1.1, 0.35]]) P.box(0.07, 0.74, 0.07, dark, tx + a, 0.37, tz + b);
  for (const side of [-1, 1]) {
    P.box(2.4, 0.06, 0.32, wood, tx, SEAT - 0.03, tz + side * 0.72);
    for (const a of [-1, 1]) P.box(0.07, SEAT - 0.06, 0.28, dark, tx + a, (SEAT - 0.06) / 2, tz + side * 0.72);
    for (const a of [-0.6, 0.6]) P.spot(tx + a, tz + side * 0.74, side > 0 ? Math.PI : 0, 'sit', { seatH: SEAT, table: true });
  }
  P.cyl(0.1, 0.12, 0.2, steel, tx + 0.5, 0.9, tz);
  for (const [lx, lz] of [[-4.5, -3.8], [0.5, -3.8], [-2.2, 2.2], [4, 2]]) {
    P.box(0.02, 0.9, 0.02, iron, lx, H - 0.45, lz, { cast: false });
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.2, 16, 1, true), P.std({ color: 0x3a4a3a, side: THREE.DoubleSide, metalness: 0.4 })); shade.position.set(lx, H - 0.95, lz); P.group.add(shade);
    P.lamp(lx, H - 1.05, lz, { intensity: 5, distance: 9, always: true, shadow: lx === -2.2 });
  }
  const door = P.box(1.6, 2.6, 0.08, P.std({ color: 0x3a3e44, metalness: 0.4, roughness: 0.6 }), 5.8, 1.3, D - 0.15, { cast: false });
  P.exit(door, 'Out to the Market Square', 'square');
  P.spot(2.4, -1, 2.4, 'stand'); P.spot(5.6, 1.2, -1.2, 'stand'); P.spot(W - 2.4, -D + 2.4, 0.6, 'stand', { tag: 'forge' });
  P.spawn = { pos: new THREE.Vector3(5.8, 0, D - 1.1), yaw: 0 };
  P.arrive = { square: P.spawn };
}

// ---------------------------------------------------------------- the Reservoir
function buildReservoir(P) {
  const rng = new RNG(9921);
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(80, 40), P.mat('grass', 'grass', [16, 8]));
  grass.rotation.x = -Math.PI / 2; grass.position.z = 12; grass.receiveShadow = true; P.group.add(grass);
  P.snowGround = [grass];
  const flag = P.mat('flag', 'flagstone', [14, 1], { color: 0xb0aaa0 });
  const prom = new THREE.Mesh(new THREE.PlaneGeometry(60, 3), flag); prom.rotation.x = -Math.PI / 2; prom.position.set(0, 0.008, -0.5); prom.receiveShadow = true; P.group.add(prom);
  const stone = P.mat('stone', 'concrete', [10, 1], { color: 0x8d8a84 });
  const wood = P.mat('wood', 'wood', [1, 1]);
  const iron = P.std({ color: 0x23262a, metalness: 0.6, roughness: 0.45 });
  // the embankment and the water below it
  P.box(60, 1.4, 0.6, stone, 0, -0.5, -2.3, { cast: false });
  // a low wall along the edge, open where the jetty starts
  P.box(22.95, 0.5, 0.35, stone, -30 + 22.95 / 2, 0.25, -2.15, { collide: true });
  P.box(34.95, 0.5, 0.35, stone, 30 - 34.95 / 2, 0.25, -2.15, { collide: true });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(200, 120), P.std({ color: 0x2a4048, roughness: 0.05, metalness: 0.35, transparent: true, opacity: 0.94 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, -0.9, -62); P.group.add(water);
  P.updaters.push(() => { water.material.color.setHSL(0.54, 0.28, 0.2 + 0.015 * Math.sin(performance.now() / 900)); });
  // the far shore: the Haven wall curving round, a pump house
  const wallMat = P.mat('wall', 'concrete', [12, 3], { color: 0x8d8a84 });
  P.box(160, 10, 3, wallMat, 0, 4, -95, { cast: false });
  for (let x = -78; x <= 78; x += 2.6) P.box(1.4, 1.1, 3, wallMat, x, 9.55, -95, { cast: false });
  P.box(8, 6, 6, P.mat('brick', 'brick', [4, 2]), 26, 2, -70, { cast: false });
  // a wooden jetty out over the water
  P.box(2, 0.12, 9, wood, -6, -0.045, -6.3, { cast: true });
  for (let z = -2.5; z >= -10.5; z -= 2) for (const s of [-0.9, 0.9]) P.cyl(0.08, 0.08, 1.6, P.std({ color: 0x3a2c20 }), -6 + s, -0.7, z, { seg: 6, cast: false });
  P.colliders.push([-60, -7.05, -60, -2.0], [-4.95, 60, -60, -2.0], [-7.05, -4.95, -60, -10.6]);
  for (const s of [-1, 1]) P.spot(-6 + s * 0.55, -9.6, Math.PI, 'stand', { tag: 'lookout' });
  P.spot(-6, -10.35, Math.PI, 'sit', { seatH: 0.05, tag: 'jetty' });
  // benches along the promenade, facing the water
  for (const x of [-16, -1.5, 9, 19]) benchAt(P, x, 1.6, Math.PI, wood, iron);
  // willows and lamps
  const trees = [];
  for (const [tx, tz, s] of [[-12, 4.5, 1.2], [4, 5, 1.3], [14, 4.2, 1.1], [-22, 6, 1], [24, 5.5, 1.2]]) swayingTree(P, tx, tz, trees, { s, rng });
  swayTrees(P, trees, 0.08);
  for (const lx of [-20, -8.5, 3.5, 14.5]) lampPost(P, lx, 1.2, iron);
  // reeds by the embankment
  const reed = P.std({ color: 0x6a7a3a, roughness: 0.9 });
  for (let i = 0; i < 60; i++) { const r = new THREE.Mesh(new THREE.ConeGeometry(0.03, rng.float(0.6, 1.1), 4), reed); r.position.set(rng.float(-28, 28), -0.2, -2.7 - rng.float(0, 0.6)); if (Math.abs(r.position.x + 6) < 1.6) continue; P.group.add(r); }
  // the way back: a gate in a wall at the south side, houses beyond
  const brick = P.mat('brick2', 'brick', [8, 2]);
  P.box(26, 3, 0.5, brick, -15, 1.5, 12, { collide: true }); P.box(26, 3, 0.5, brick, 15, 1.5, 12, { collide: true });
  const gate = P.box(3.6, 2.8, 0.1, P.std({ color: 0x1a1a1c, metalness: 0.5, roughness: 0.5 }), 0, 1.4, 12.1);
  P.exit(gate, 'Back to the Market Square', 'square');
  for (let i = 0; i < 7; i++) P.box(rng.float(5, 8), rng.float(8, 13), 6, P.mat('pl' + (i % 3), 'plaster', [2, 2], { color: [0xd8c8a8, 0xc9b9a0, 0xb8c4c0][i % 3] }), -21 + i * 7, 5, 18, { cast: false });
  P.colliders.push([-60, 60, 12.2, 60], [-60, -28, -60, 60], [28, 60, -60, 60]);
  for (const [sx, sz, yaw] of [[-11, -1.3, Math.PI], [6, -1.3, Math.PI], [17, -1.1, Math.PI], [-3, 6, 0.4], [10, 8, -0.6]]) P.spot(sx, sz, yaw, 'stand', sz < 0 ? { tag: 'lookout' } : {});
  puddles(P, rng, 6, -20, 20, -1.5, 9);
  P.spawn = { pos: new THREE.Vector3(0, 0, 10.6), yaw: 0 };
  P.arrive = { square: P.spawn };
}
