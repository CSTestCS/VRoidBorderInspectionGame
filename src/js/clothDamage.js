// Torn and bloodied clothes. Cuts go into a garment's 'cut' mask (UV space; the cloth shader
// discards the core and frays the rim), blood into its overlay layer.
//  - tatters: ragged fringes torn in from the garment's own edges. They only start where the
//    texture is see-through (alpha 0): the hems, cut-outs and seams of the pattern.
//  - holes and rips: anywhere on solid cloth (painted in 3D, so they keep their shape across seams).
//  - blood: along torn rims and over the wounds that bled through.
import { RNG, fbm, clamp, smoothstep } from './util.js';

const sat = (x) => Math.max(0, Math.min(1, x));

function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

// which texels of a layer of size S this part of the garment covers (1 texel of slack for filtering)
function regionMask(surf, tris, S) {
  const uv = surf.uv, mask = new Uint8Array(S * S);
  let bx0 = S, by0 = S, bx1 = 0, by1 = 0, uvA = 0, A3 = 0;
  const P = surf.bindPos;
  for (const t of tris) {
    const a = surf.vi(t, 0), b = surf.vi(t, 1), c = surf.vi(t, 2);
    const ua = uv[a * 2] * S, va = uv[a * 2 + 1] * S, ub = uv[b * 2] * S, vb = uv[b * 2 + 1] * S, uc = uv[c * 2] * S, vc = uv[c * 2 + 1] * S;
    const area = (ub - ua) * (vc - va) - (uc - ua) * (vb - va);
    uvA += Math.abs(area) / 2 / (S * S);
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const wx = P[c * 3] - P[a * 3], wy = P[c * 3 + 1] - P[a * 3 + 1], wz = P[c * 3 + 2] - P[a * 3 + 2];
    A3 += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ua, ub, uc) - 1)), x1 = Math.min(S - 1, Math.ceil(Math.max(ua, ub, uc) + 1));
    const y0 = Math.max(0, Math.floor(Math.min(va, vb, vc) - 1)), y1 = Math.min(S - 1, Math.ceil(Math.max(va, vb, vc) + 1));
    const eps = -1.5 / Math.max(4, Math.sqrt(Math.abs(area)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((ub - px) * (vc - py) - (uc - px) * (vb - py)) / area;
      const w1 = ((uc - px) * (va - py) - (ua - px) * (vc - py)) / area;
      if (w0 < eps || w1 < eps || 1 - w0 - w1 < eps) continue;
      mask[y * S + x] = 1;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
  }
  // texels per metre of cloth (so tears have a real-world size whatever the UV layout)
  const tpm = A3 > 0 && uvA > 0 ? S * Math.sqrt(uvA / A3) : S;
  return { mask, box: [bx0, by0, bx1, by1], tpm, empty: bx1 < bx0 };
}

// the garment texture's alpha, resampled to S×S (cached per image)
const alphaCache = new WeakMap();
function textureAlpha(map, S) {
  const img = map?.image;
  if (!img || !img.width) return null;
  let per = alphaCache.get(img);
  if (!per) { per = new Map(); alphaCache.set(img, per); }
  if (per.has(S)) return per.get(S);
  let out = null;
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    out = new Uint8Array(S * S);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
  } catch { out = null; }
  per.set(S, out);
  return out;
}

// a soft disc into the cut mask (core = fully cut, rim = fraying), only on this part's texels
function cutDisc(cut, mask, S, cx, cy, w, fr) {
  const R = w + fr;
  const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(S - 1, Math.ceil(cx + R));
  const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(S - 1, Math.ceil(cy + R));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const p = y * S + x;
    if (!mask[p]) continue;
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
    if (d > R) continue;
    const v = d <= w ? 255 : Math.round(150 * (1 - (d - w) / fr));
    if (v > cut.data[p * 4]) cut.data[p * 4] = v;
  }
}

// ragged fringes torn in from the see-through edges of the pattern
function tatter(cut, reg, alpha, S, rng, count) {
  const { mask, box: [bx0, by0, bx1, by1], tpm } = reg;
  const open = (x, y) => x < 0 || y < 0 || x >= S || y >= S || alpha[y * S + x] < 10;
  const solid = (x, y) => !open(x, y) && mask[y * S + x];
  // edge texels: solid cloth of this part with see-through texture within 2 texels
  const edges = [];
  const step = Math.max(1, Math.round(S / 512));
  for (let y = by0; y <= by1; y += step) for (let x = bx0; x <= bx1; x += step) {
    if (!solid(x, y)) continue;
    let ox = 0, oy = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if ((dx || dy) && open(x + dx, y + dy)) { ox += dx; oy += dy; n++; }
    if (n) edges.push([x, y, -ox / n, -oy / n]);
  }
  if (!edges.length) return 0;
  let made = 0;
  for (let c = 0; c < count; c++) {
    const [ex, ey, ix0, iy0] = edges[Math.floor(rng.next() * edges.length)];
    let il = Math.hypot(ix0, iy0) || 1;
    const ix = ix0 / il, iy = iy0 / il, tx = -iy, ty = ix; // inward, along the edge
    const len = tpm * rng.float(0.025, 0.08); // a fringe 2.5-8 cm deep
    const strips = rng.int(3, 7);
    const gap = tpm * rng.float(0.008, 0.016);
    const wide = rng.chance(0.3); // sometimes a whole ragged chunk is gone
    for (let j = 0; j < strips; j++) {
      // find the see-through edge again next to this strip's start
      let sx = ex + tx * (j - (strips - 1) / 2) * gap, sy = ey + ty * (j - (strips - 1) / 2) * gap;
      let found = false;
      for (let k = 0; k < 8; k++) { if (open(Math.floor(sx), Math.floor(sy))) { found = true; break; } sx -= ix; sy -= iy; }
      if (!found) continue;
      const L = len * rng.float(0.35, 1);
      const w0 = tpm * (wide ? rng.float(0.006, 0.012) : rng.float(0.002, 0.005)) + 0.6;
      let dx = ix, dy = iy, x = sx, y = sy;
      const steps = Math.max(4, Math.ceil(L / 0.7));
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const w = w0 * Math.pow(1 - u, 0.7) + 0.35;
        cutDisc(cut, mask, S, x, y, w, Math.max(1.2, tpm * 0.004));
        const turn = rng.float(-0.35, 0.35);
        const nx = dx * Math.cos(turn) - dy * Math.sin(turn), ny = dx * Math.sin(turn) + dy * Math.cos(turn);
        // keep heading inward overall
        dx = nx * 0.6 + ix * 0.4; dy = ny * 0.6 + iy * 0.4; il = Math.hypot(dx, dy) || 1; dx /= il; dy /= il;
        x += dx * (L / steps); y += dy * (L / steps);
      }
      made++;
    }
  }
  cut.dirty = true;
  return made;
}

// a hole or a rip anywhere on the solid cloth (3D, so it stays round across UV seams)
function hole(surf, tris, v, rng, size) {
  const seed = rng.int(1, 9999);
  const rip = rng.chance(0.4);
  const r = (rip ? rng.float(0.03, 0.07) : rng.float(0.008, 0.03)) * size;
  // rips: stretched along a random direction across the surface
  const a = { x: rng.float(-1, 1), y: rng.float(-1, 1), z: rng.float(-1, 1) };
  const al = Math.hypot(a.x, a.y, a.z) || 1; a.x /= al; a.y /= al; a.z /= al;
  const thin = rip ? rng.float(4, 7) : 1;
  const distFn = (dx, dy, dz) => { const along = dx * a.x + dy * a.y + dz * a.z; const d2 = dx * dx + dy * dy + dz * dz - along * along; return along * along + d2 * thin * thin; };
  const cd = surf.layers.cut.data;
  surf.paint('cut', v.p, r, (i, t, dx, dy, dz) => {
    const edge = 0.55 + 0.45 * fbm(dx * 140 + dz * 90 + seed, dy * 140 - dz * 60, 3, seed);
    const val = t < edge * 0.72 ? 255 : t < edge ? Math.round(150 * (1 - (t - edge * 0.72) / (edge * 0.28))) : 0;
    if (val > cd[i]) cd[i] = val;
  }, { tris, normal: v.n, minFacing: -0.3, distFn });
}

// blood into the overlay (straight alpha, "over")
function blood(d, i, a, old) {
  if (a <= 0.01) return;
  const r = old ? 0.3 : 0.27, g = old ? 0.07 : 0.01, b = old ? 0.04 : 0.018;
  const da = d[i + 3] / 255, oa = a + da * (1 - a);
  if (oa <= 0) return;
  d[i] = Math.round(((r * a + (d[i] / 255) * da * (1 - a)) / oa) * 255);
  d[i + 1] = Math.round(((g * a + (d[i + 1] / 255) * da * (1 - a)) / oa) * 255);
  d[i + 2] = Math.round(((b * a + (d[i + 2] / 255) * da * (1 - a)) / oa) * 255);
  d[i + 3] = Math.round(oa * 255);
}

// soaked-in blood: soft, uneven, darker at the rim where it dried
function bloodSoak(surf, tris, p, n, R, amt, seed, washed) {
  const ov = surf.layers.ov.data;
  surf.paint('ov', p, R, (i, t, dx, dy, dz) => {
    const edge = 0.4 + 0.6 * fbm(dx * 45 + seed, dy * 45 + dz * 35, 4, seed);
    if (t > edge) return;
    const rim = smoothstep(edge * 0.7, edge * 0.97, t) * (1 - smoothstep(edge * 0.97, edge, t));
    const a = Math.min(1, (0.82 + 0.15 * rim) * (1 - smoothstep(edge * 0.9, edge, t)) * (0.55 + 0.45 * amt));
    blood(ov, i, washed ? a * 0.4 : a, washed);
  }, { tris, normal: n, minFacing: -0.25 });
}

// paint one part (mesh) of a garment
export function paintMeshDamage(ch, it, mesh, pick, spec, { washed }) {
  const D = spec.damage?.[it.id], amt = spec.bloody?.[it.id] || 0;
  if (!D && !amt) return;
  // fabrics only: leather, metal and glass don't tear like this
  if (!mesh.material.userData.hv?.hvWetDark?.value) return;
  const key = mesh.userData.matKey, surf = ch.clothSurf.get(key), tris = mesh.userData.tris;
  if (!surf || !tris?.length || !surf.uv) return;
  const rng = new RNG((spec.seed ^ strHash(it.id + '|' + key) ^ 0x7ea5) >>> 0);
  const cut = D ? ch.ensureCut(key) : surf.layers.cut;
  let reg = null;
  if (D) {
    const S = cut.size;
    reg = regionMask(surf, tris, S);
    if (reg.empty) return;
    let holes = D.holes;
    if (D.tatters) {
      const alpha = textureAlpha(mesh.material.map, S);
      // no see-through edges on this part: it gets a hole instead of a fringe
      const made = alpha ? tatter(cut, reg, alpha, S, rng, D.tatters) : 0;
      if (!made) holes += Math.min(1, D.tatters);
    }
    const size = clamp(Math.sqrt(trisArea(surf, tris)) / 0.45, 0.35, 1.2);
    for (let h = 0; h < holes; h++) hole(surf, tris, pick(rng), rng, size);
  }
  if (!amt) return;
  const ov = surf.layers.ov, So = ov.size, seed = rng.int(1, 9999);
  // along torn rims: in patches, not the whole edge
  if (cut && D) {
    const S = cut.size, cd = cut.data, k = S / So;
    const { mask, box: [bx0, by0, bx1, by1], tpm } = reg;
    const rad = Math.max(1, (tpm / k) * 0.012);
    for (let y = by0; y <= by1; y += 2) for (let x = bx0; x <= bx1; x += 2) {
      const c = cd[(y * S + x) * 4];
      if (c < 12 || c > 200 || !mask[y * S + x]) continue;
      const blob = fbm(x / (tpm * 0.05), y / (tpm * 0.05), 3, seed);
      if (blob < 0.62 - amt * 0.2) continue;
      const a = sat((blob - 0.5) * 3) * amt;
      const ox = x / k, oy = y / k, R = rad * (0.6 + blob);
      for (let yy = Math.max(0, Math.floor(oy - R)); yy <= Math.min(So - 1, Math.ceil(oy + R)); yy++) for (let xx = Math.max(0, Math.floor(ox - R)); xx <= Math.min(So - 1, Math.ceil(ox + R)); xx++) {
        const d = Math.hypot(xx + 0.5 - ox, yy + 0.5 - oy) / R;
        if (d > 1 || !mask[Math.min(S - 1, Math.floor(yy * k)) * S + Math.min(S - 1, Math.floor(xx * k))]) continue;
        const i = (yy * So + xx) * 4;
        const want = a * (1 - d * d) * 0.45;
        blood(ov.data, i, washed ? want * 0.4 : want, washed);
      }
    }
    ov.dirty = true;
  }
  // over the wounds it covered
  let soaked = 0;
  for (const w of ch.wounds?.values() || []) {
    if (bloodSoak(surf, tris, w.p, w.n, w.r * rng.float(1.6, 2.8), amt, seed + soaked * 31, washed) !== false) soaked++;
  }
  // blood from elsewhere: a smear or two and a scatter of drops
  if (!D || rng.chance(0.5)) {
    const n = rng.int(1, 2);
    for (let s = 0; s < n; s++) {
      const v = pick(rng);
      bloodSoak(surf, tris, v.p, v.n, rng.float(0.025, 0.06), amt * rng.float(0.7, 1), seed + 100 + s, washed);
      const drops = rng.int(2, 6);
      for (let q = 0; q < drops; q++) {
        const p = v.p.clone().add({ x: rng.float(-0.06, 0.06), y: rng.float(-0.08, 0.03), z: rng.float(-0.06, 0.06) });
        bloodSoak(surf, tris, p, v.n, rng.float(0.004, 0.01), amt, seed + 200 + q, washed);
      }
    }
  }
}

function trisArea(surf, tris) {
  const P = surf.bindPos;
  let A = 0;
  const step = Math.max(1, Math.floor(tris.length / 600));
  for (let k = 0; k < tris.length; k += step) {
    const a = surf.vi(tris[k], 0) * 3, b = surf.vi(tris[k], 1) * 3, c = surf.vi(tris[k], 2) * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    A += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2 * step;
  }
  return A;
}
