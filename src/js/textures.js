// Procedural PBR textures (albedo / roughness / normal) generated on canvases.
import * as THREE from 'three';
import { tileFbm, tileNoise, clamp } from './util.js';

function canvas(s) { const c = document.createElement('canvas'); c.width = c.height = s; return c; }

function heightToNormal(h, s, strength = 2) {
  const c = canvas(s);
  const g = c.getContext('2d');
  const img = g.createImageData(s, s);
  const d = img.data;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const l = h[y * s + ((x - 1 + s) % s)], r = h[y * s + ((x + 1) % s)];
    const u = h[((y - 1 + s) % s) * s + x], dn = h[((y + 1) % s) * s + x];
    let nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    const i = (y * s + x) * 4;
    d[i] = (nx / len * 0.5 + 0.5) * 255; d[i + 1] = (ny / len * 0.5 + 0.5) * 255; d[i + 2] = (nz / len * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

function toTex(c, srgb, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}

function build(s, fn, normalStrength) {
  const albedo = canvas(s), rough = canvas(s);
  const ga = albedo.getContext('2d'), gr = rough.getContext('2d');
  const ia = ga.createImageData(s, s), ir = gr.createImageData(s, s);
  const h = new Float32Array(s * s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const o = fn(x / s, y / s, x, y);
    const i = (y * s + x) * 4;
    ia.data[i] = clamp(o.c[0]) * 255; ia.data[i + 1] = clamp(o.c[1]) * 255; ia.data[i + 2] = clamp(o.c[2]) * 255; ia.data[i + 3] = 255;
    const rv = clamp(o.r) * 255;
    ir.data[i] = ir.data[i + 1] = ir.data[i + 2] = rv; ir.data[i + 3] = 255;
    h[y * s + x] = o.h;
  }
  ga.putImageData(ia, 0, 0); gr.putImageData(ir, 0, 0);
  return { albedo, rough, normal: heightToNormal(h, s, normalStrength) };
}

const cache = new Map();
function cached(key, f) { if (!cache.has(key)) cache.set(key, f()); return cache.get(key); }

export function makeMaterial(kind, repeat = [1, 1], extra = {}) {
  const set = cached(kind, () => GENERATORS[kind]());
  const params = { map: toTex(set.albedo, true, repeat), roughnessMap: toTex(set.rough, false, repeat), normalMap: toTex(set.normal, false, repeat), ...set.params, ...extra };
  return new THREE.MeshStandardMaterial(params);
}

const GENERATORS = {
  concrete: () => ({ ...build(512, (u, v) => {
    const n = tileFbm(u * 8, v * 8, 8, 5, 1), m = tileFbm(u * 32, v * 32, 32, 3, 2);
    const stain = tileFbm(u * 3, v * 3, 3, 4, 9);
    const g = 0.42 + (n - 0.5) * 0.08 + (m - 0.5) * 0.05 - Math.max(0, stain - 0.62) * 0.2;
    const pit = tileNoise(u * 180, v * 180, 180, 4) > 0.92 ? -0.15 : 0;
    return { c: [g * 0.98, g * 0.97, g * 0.94], r: 0.82 + (m - 0.5) * 0.2, h: n * 0.5 + m * 0.3 + pit };
  }, 3), params: { metalness: 0 } }),
  tiles: () => ({ ...build(512, (u, v) => {
    const N = 8, tu = (u * N) % 1, tv = (v * N) % 1;
    const cx = Math.floor(u * N), cy = Math.floor(v * N);
    const grout = Math.min(tu, 1 - tu, tv, 1 - tv) < 0.035;
    const tileVar = tileNoise(cx * 3.3, cy * 7.1, 1000, 3) * 0.06;
    const grime = tileFbm(u * 6, v * 6, 6, 4, 4);
    const dirt = Math.max(0, grime - 0.55) * 0.6;
    if (grout) { const g = 0.3 - dirt * 0.5; return { c: [g, g * 0.98, g * 0.92], r: 0.95, h: 0 }; }
    const base = 0.78 + tileVar - dirt * 0.5;
    const edge = Math.min(tu, 1 - tu, tv, 1 - tv);
    return { c: [base * 0.88, base * 0.93, base * 0.92], r: 0.18 + dirt * 0.8 + tileNoise(u * 64, v * 64, 64, 6) * 0.08, h: Math.min(1, edge * 12) };
  }, 4), params: { metalness: 0 } }),
  floorTiles: () => ({ ...build(512, (u, v) => {
    const N = 4, tu = (u * N) % 1, tv = (v * N) % 1;
    const grout = Math.min(tu, 1 - tu, tv, 1 - tv) < 0.02;
    const grime = tileFbm(u * 5, v * 5, 5, 4, 7);
    const spk = tileNoise(u * 256, v * 256, 256, 8);
    const dirt = Math.max(0, grime - 0.5) * 0.5;
    if (grout) return { c: [0.18, 0.18, 0.17], r: 0.95, h: 0 };
    const g = 0.36 + (spk - 0.5) * 0.06 - dirt * 0.4;
    return { c: [g * 0.95, g, g * 1.02], r: 0.35 + dirt * 0.5, h: 1 };
  }, 3), params: { metalness: 0 } }),
  metal: () => ({ ...build(512, (u, v) => {
    const brush = tileNoise(u * 2, v * 256, 256, 3) * 0.5 + tileNoise(u * 4, v * 512, 512, 5) * 0.5;
    const scratch = tileNoise(u * 64, v * 4, 64, 6) > 0.93 ? 0.12 : 0;
    const grime = tileFbm(u * 4, v * 4, 4, 4, 2);
    const g = 0.55 + (brush - 0.5) * 0.12 + scratch - Math.max(0, grime - 0.55) * 0.5;
    return { c: [g, g * 1.01, g * 1.03], r: 0.35 + (brush - 0.5) * 0.2 + Math.max(0, grime - 0.55), h: brush * 0.2 };
  }, 1), params: { metalness: 0.85 } }),
  panel: () => ({ ...build(512, (u, v) => {
    const N = 2, tu = (u * N) % 1, tv = (v * N) % 1;
    const seam = Math.min(tu, 1 - tu, tv, 1 - tv);
    const rivet = [[0.06, 0.06], [0.94, 0.06], [0.06, 0.94], [0.94, 0.94]].some(([a, b]) => Math.hypot(tu - a, tv - b) < 0.018);
    const grime = tileFbm(u * 4, v * 4, 4, 4, 12);
    const streak = tileFbm(u * 24, v * 2, 24, 3, 3);
    const g = 0.42 - Math.max(0, grime - 0.5) * 0.4 - (streak - 0.5) * 0.08;
    let h = seam < 0.012 ? 0 : 1;
    if (rivet) h = 1.4;
    return { c: [g * 0.92, g * 0.97, g], r: 0.45 + Math.max(0, grime - 0.5) * 0.8, h };
  }, 3), params: { metalness: 0.6 } }),
  rust: () => ({ ...build(512, (u, v) => {
    const n = tileFbm(u * 6, v * 6, 6, 5, 21), m = tileFbm(u * 40, v * 40, 40, 3, 22);
    const r = n > 0.5 ? 1 : 0;
    const c = r ? [0.4 + m * 0.15, 0.2 + m * 0.06, 0.1] : [0.32, 0.3, 0.28];
    return { c, r: r ? 0.9 : 0.5, h: n + m * 0.3 };
  }, 3), params: { metalness: 0.4 } }),
  rubber: () => ({ ...build(256, (u, v) => {
    const n = tileNoise(u * 128, v * 128, 128, 4);
    return { c: [0.06, 0.06, 0.065], r: 0.8 + n * 0.1, h: n * 0.2 };
  }, 1), params: { metalness: 0 } }),
  grate: () => ({ ...build(256, (u, v) => {
    const N = 16, tu = (u * N) % 1;
    const bar = tu < 0.35;
    return { c: bar ? [0.3, 0.3, 0.31] : [0.02, 0.02, 0.02], r: bar ? 0.5 : 1, h: bar ? 1 : 0 };
  }, 3), params: { metalness: 0.8 } }),
  wood: () => ({ ...build(256, (u, v) => {
    const n = tileFbm(u * 4, v * 1, 4, 4, 31);
    const fine = tileNoise(u * 256, v * 8, 256, 33);
    const g = 0.2 + n * 0.05 + fine * 0.03;
    return { c: [g, g * 0.78, g * 0.6], r: 0.45 + fine * 0.15, h: fine * 0.1 };
  }, 1), params: { metalness: 0 } }),

  // ---- the Haven: streets, old buildings, the canteen ----
  cobble: () => ({ ...build(512, (u, v) => {
    // staggered rows of rounded setts
    const R = 10, row = Math.floor(v * R), off = row % 2 ? 0.5 : 0;
    const cu = u * R * 0.8 + off, cv = v * R;
    const fu = cu - Math.floor(cu), fv = cv - Math.floor(cv);
    const id = Math.floor(cu) * 13 + row * 7;
    const ex = Math.min(fu, 1 - fu) * 1.6, ey = Math.min(fv, 1 - fv) * 2;
    const e = Math.min(ex, ey);
    const dome = Math.min(1, e * 5);
    const n = tileFbm(u * 16, v * 16, 16, 4, 51);
    const tone = 0.33 + tileNoise(id * 1.7, row * 2.3, 997, 52) * 0.12 + (n - 0.5) * 0.08;
    if (e < 0.06) { const g = 0.12 + n * 0.06; return { c: [g, g * 0.97, g * 0.9], r: 0.98, h: 0 }; }
    return { c: [tone, tone * 0.97, tone * 0.93], r: 0.62 + (n - 0.5) * 0.3, h: dome * 0.8 + n * 0.2 };
  }, 4), params: { metalness: 0 } }),
  brick: () => ({ ...build(512, (u, v) => {
    const R = 16, row = Math.floor(v * R), off = row % 2 ? 0.5 : 0;
    const bu = u * 8 + off, fu = bu - Math.floor(bu), fv = v * R - row;
    const mortar = fu < 0.04 || fv < 0.1;
    const n = tileFbm(u * 12, v * 12, 12, 4, 61);
    if (mortar) { const g = 0.52 + n * 0.1; return { c: [g, g * 0.96, g * 0.88], r: 0.95, h: 0 }; }
    const t = tileNoise(Math.floor(bu) * 3.1, row * 5.7, 991, 62);
    const r0 = 0.42 + t * 0.14 + (n - 0.5) * 0.1;
    return { c: [r0, r0 * 0.5, r0 * 0.38], r: 0.85, h: 0.7 + n * 0.3 };
  }, 3), params: { metalness: 0 } }),
  plaster: () => ({ ...build(512, (u, v) => {
    const n = tileFbm(u * 6, v * 6, 6, 5, 71), m = tileFbm(u * 40, v * 40, 40, 3, 72);
    const stain = Math.max(0, tileFbm(u * 2, v * 4, 2, 4, 73) - 0.58) * 0.5;
    const g = 0.78 + (n - 0.5) * 0.1 - stain;
    return { c: [g, g * 0.95, g * 0.86], r: 0.9, h: n * 0.4 + m * 0.2 };
  }, 1.5), params: { metalness: 0 } }),
  planks: () => ({ ...build(512, (u, v) => {
    const N = 6, pu = u * N, plank = Math.floor(pu), fu = pu - plank;
    const shift = tileNoise(plank * 9.1, 0, 991, 81);
    const pv = (v + shift) % 1;
    const seam = fu < 0.03 || (pv < 0.006);
    const grain = tileNoise(u * 6 * N, v * 96, 96 * N, 82) * 0.5 + tileFbm(u * N, v * 3, 3 * N, 3, 83) * 0.5;
    const tone = 0.32 + tileNoise(plank * 3.3, 1, 991, 84) * 0.1 + (grain - 0.5) * 0.12;
    if (seam) return { c: [0.08, 0.06, 0.04], r: 0.9, h: 0 };
    return { c: [tone, tone * 0.74, tone * 0.52], r: 0.55 + grain * 0.2, h: 0.8 + grain * 0.2 };
  }, 2), params: { metalness: 0 } }),
  // ---- Haven gardens, the wall walk, the bathhouse ----
  grass: () => ({ ...build(512, (u, v) => {
    const n = tileFbm(u * 6, v * 6, 6, 5, 91), blades = tileNoise(u * 220, v * 220, 220, 92), patch = tileFbm(u * 2, v * 2, 2, 3, 93);
    const g = 0.24 + (n - 0.5) * 0.1 + blades * 0.08;
    const dry = Math.max(0, patch - 0.6) * 0.8;
    return { c: [g * (0.62 + dry), g * (1.05 - dry * 0.2), g * (0.42 + dry * 0.2)], r: 0.92, h: blades * 0.7 + n * 0.3 };
  }, 2), params: { metalness: 0 } }),
  soil: () => ({ ...build(512, (u, v) => {
    const n = tileFbm(u * 10, v * 10, 10, 5, 101), m = tileNoise(u * 120, v * 120, 120, 102);
    const furrow = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 12);
    const g = 0.2 + (n - 0.5) * 0.08 + m * 0.05 - furrow * 0.04;
    return { c: [g, g * 0.78, g * 0.6], r: 0.97, h: furrow * 0.6 + m * 0.4 };
  }, 3), params: { metalness: 0 } }),
  flagstone: () => ({ ...build(512, (u, v) => {
    const N = 4, row = Math.floor(v * N), off = row % 2 ? 0.37 : 0;
    const cu = u * N + off, fu = cu - Math.floor(cu), fv = v * N - row;
    const id = Math.floor(cu) * 11 + row * 5;
    const joint = Math.min(fu, 1 - fu, fv, 1 - fv) < 0.025;
    const n = tileFbm(u * 14, v * 14, 14, 4, 111);
    const tone = 0.42 + tileNoise(id * 2.1, row * 1.3, 997, 112) * 0.1 + (n - 0.5) * 0.1;
    if (joint) return { c: [0.15, 0.15, 0.14], r: 0.98, h: 0 };
    return { c: [tone, tone * 0.98, tone * 0.94], r: 0.75 + (n - 0.5) * 0.2, h: 0.8 + n * 0.2 };
  }, 3), params: { metalness: 0 } }),
};
