// Underwear catalogue, random selection, compositing and built-in underwear
// removal. All textures are 2048px and already mapped to the VRoid body UVs.
import { luminance, hsl } from '../util.js';
import { listCustomUnderwear, saveCustomUnderwear, deleteCustomUnderwear, storeGet, storeSet } from '../platform.js';

const BASE = '../assets/underwear/';
let manifest = null;
let regionMask = null; // Uint8Array 1024*1024
const imgCache = new Map();

export function loadImage(url) {
  if (!imgCache.has(url)) {
    imgCache.set(url, new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('failed to load ' + url));
      i.src = url;
    }));
  }
  return imgCache.get(url);
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// player settings for built-in pieces: { disabled: [name...] }
let prefs = { disabled: [] };
export const urlOf = (kind, e) => e.url || BASE + kind + '/' + e.file;

export async function initUnderwear() {
  if (manifest) return manifest;
  manifest = await (await fetch(BASE + 'manifest.json')).json();
  try { prefs = { disabled: [], ...((await storeGet('underwearPrefs')) || {}) }; } catch {}
  // the player's imported pieces join the catalogue
  for (const c of await listCustomUnderwear()) addToManifest(c);
  const img = await loadImage(BASE + 'region-mask.png');
  const c = canvas(1024, 1024);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 1024, 1024);
  const d = g.getImageData(0, 0, 1024, 1024).data;
  regionMask = new Uint8Array(1024 * 1024);
  for (let i = 0; i < regionMask.length; i++) regionMask[i] = d[i * 4] > 127 ? 1 : 0;
  return manifest;
}
export const getManifest = () => manifest;

function addToManifest(c) {
  const list = manifest[c.kind];
  if (!list || list.some((e) => e.name === c.id)) return;
  list.push({ file: c.id, name: c.id, label: c.label, custom: true, bbox: c.bbox, baseLum: c.baseLum, recolor: c.recolor, sexes: c.sexes || 'both', url: URL.createObjectURL(c.blob), blob: c.blob });
}
export const isEnabled = (e) => !prefs.disabled.includes(e.name);

// ---- impressions: the feeling a piece typically gives its wearer when someone sees it ----------
export const IMPRESSIONS = [
  ['plain', 'Plain'], ['cute', 'Cute'], ['sexy', 'Sexy'], ['sporty', 'Sporty'],
  ['elegant', 'Elegant'], ['embarrassing', 'Embarrassing'], ['silly', 'Silly'],
];
// a print can change how a piece comes across ('none' leaves the piece's own impression)
export const PRINT_IMPRESSIONS = [['none', 'No change'], ...IMPRESSIONS];
function guessImpression(kind, name, sex) {
  const n = name.toLowerCase();
  if (kind === 'prints') return { floral: 'cute', lace: 'sexy', regalfloral: 'elegant', stripes: 'cute' }[n] || 'none';
  if (sex === 'male') {
    if (/bikini|tanga|thong|string|cheeky/.test(n)) return 'embarrassing';
    if (/shaping|erihigh/.test(n)) return 'embarrassing';
    return 'plain';
  }
  if (/floral|cute/.test(n)) return 'cute';
  if (/sports|racerback|boyshort/.test(n)) return 'sporty';
  if (/thong|tanga|string|lace|plunge|balconette|halfcup|adhesive|triangle|brazilian|cheeky|nier|highcut/.test(n)) return 'sexy';
  if (/shaping|fullbrief|eorzean/.test(n)) return 'embarrassing';
  if (/frenchcut|highrise|strapless/.test(n)) return 'elegant';
  return 'plain';
}
// the impression a piece gives a wearer of this sex (player setting, else a guess from its name)
export function impressionOf(kind, e, sex) {
  if (!e) return kind === 'prints' ? 'none' : 'plain';
  const set = prefs.impressions?.[e.name];
  const key = sex === 'male' ? 'male' : 'female';
  return set?.[key] || set?.any || guessImpression(kind, e.label || e.name, key);
}
export async function setImpression(kind, e, sex, value) {
  prefs.impressions = prefs.impressions || {};
  const cur = prefs.impressions[e.name] || {};
  if (sex === 'any') prefs.impressions[e.name] = { any: value };
  else prefs.impressions[e.name] = { ...cur, [sex]: value };
  await storeSet('underwearPrefs', prefs);
}
export function findUnderwear(kind, fileOrName) {
  return manifest?.[kind]?.find((x) => x.file === fileOrName || x.name === fileOrName) || null;
}
export async function setEnabled(e, on) {
  prefs.disabled = prefs.disabled.filter((n) => n !== e.name);
  if (!on) prefs.disabled.push(e.name);
  await storeSet('underwearPrefs', prefs);
}
// who may be dressed in a piece: built-in bras/most bottoms are women's; men's briefs are both
export function wornBy(kind, e) {
  if (e.custom) return e.sexes || 'both';
  if (kind === 'bras') return 'female';
  return MALE_MAIN.includes(e.name) || MALE_EXTRA.includes(e.name) ? 'both' : 'female';
}

// Analyse an imported texture (any size; read as a 2048px body-UV map): where it is, its base shade,
// and whether it looks like a plain dark base that can be recoloured.
export async function importUnderwear(kind, file) {
  const url = URL.createObjectURL(file);
  const img = await loadImage(url);
  const c = canvas(2048, 2048);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, 2048, 2048);
  const d = g.getImageData(0, 0, 2048, 2048).data;
  let x0 = 2048, y0 = 2048, x1 = 0, y1 = 0, sat = 0, n = 0;
  const hist = new Uint32Array(256);
  for (let y = 0; y < 2048; y += 2) for (let x = 0; x < 2048; x += 2) {
    const i = (y * 2048 + x) * 4;
    if (d[i + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (d[i + 3] > 200) { hist[Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2])]++; sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); n++; }
  }
  if (kind !== 'prints' && x1 < x0) throw new Error('the image is completely transparent');
  let baseLum = 0; for (let k = 1; k < 256; k++) if (hist[k] > hist[baseLum]) baseLum = k;
  const label = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  const entry = {
    id: 'uw_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), kind, label, blob: file,
    bbox: kind === 'prints' ? null : [Math.max(0, x0 - 2), Math.max(0, y0 - 2), Math.min(2048, x1 + 3), Math.min(2048, y1 + 3)],
    baseLum: Math.max(1, baseLum), recolor: kind !== 'prints' && n > 0 && sat / n < 60 && baseLum < 110, sexes: kind === 'bras' ? 'female' : 'both',
  };
  URL.revokeObjectURL(url);
  await saveCustomUnderwear(entry);
  addToManifest(entry);
  return manifest[kind].find((e) => e.name === entry.id);
}
export async function updateCustomUnderwear(kind, e, changes) {
  Object.assign(e, changes);
  await saveCustomUnderwear({ id: e.name, kind, label: e.label, blob: e.blob, bbox: e.bbox, baseLum: e.baseLum, recolor: e.recolor, sexes: e.sexes });
}
export async function removeCustomUnderwear(kind, e) {
  manifest[kind] = manifest[kind].filter((x) => x !== e);
  await deleteCustomUnderwear(e.name);
}

// ---- selection --------------------------------------------------------------
const MALE_MAIN = ['BoyshortLegoBlack', 'HipstersLegoBlack', 'BriefsLegoBlack', 'TrimmedBriefsLegoBlack', 'TrimmedFullBriefLegoBlack'];
const MALE_EXTRA = ['BikiniHipstersLegoBlack', 'ShapingBriefsLegoBlack', 'TycoonsLegoBlack', 'HalfTycoonsLegoBlack', 'HighRiseLegoBlack', 'EriHighBriefsLegoBlack', 'EorzeanBriefsLegoBlack'];
const FIXED_SETS = [
  { bra: 'BraFloralPastelPink', bottom: 'BikiniBriefFloralPastelPink' },
  { bra: 'StraplessBraFloralPastelPink', bottom: 'BikiniBriefFloralPastelPink' },
  { bra: 'BraFloralNude', bottom: 'BikiniBriefFloralPastelPink' },
];

const MALE_COLORS = [
  [[0.05, 0.05, 0.06], 5], [[0.22, 0.23, 0.25], 3], [[0.92, 0.92, 0.9], 3], [[0.1, 0.13, 0.28], 3],
  [[0.45, 0.47, 0.5], 2], [[0.25, 0.28, 0.16], 1], [[0.36, 0.08, 0.1], 1], [[0.55, 0.68, 0.82], 1.5], [[0.6, 0.55, 0.45], 1],
];
const FEMALE_COLORS = [
  [[0.04, 0.04, 0.05], 5], [[0.95, 0.94, 0.92], 5], [[0.86, 0.72, 0.62], 3], [[0.96, 0.75, 0.8], 3], [[0.78, 0.08, 0.15], 2],
  [[0.55, 0.06, 0.18], 1.5], [[0.62, 0.78, 0.95], 2], [[0.12, 0.16, 0.38], 1.5], [[0.74, 0.65, 0.9], 1.5], [[0.68, 0.9, 0.78], 1.2],
  [[0.98, 0.85, 0.55], 1], [[0.5, 0.5, 0.52], 1.5], [[0.95, 0.45, 0.6], 1.2], [[0.3, 0.12, 0.4], 1], [[0.12, 0.36, 0.3], 1],
];

function jitter(rng, c, amt = 0.04) { return c.map((v) => Math.min(1, Math.max(0, v + rng.float(-amt, amt)))); }
function printColorFor(rng, base) {
  const l = luminance(base);
  if (rng.chance(0.35)) return l > 0.5 ? [0.05, 0.05, 0.06] : [0.97, 0.97, 0.96];
  const h = rng.next();
  return l > 0.55 ? hsl(h, rng.float(0.4, 0.8), rng.float(0.25, 0.45)) : hsl(h, rng.float(0.3, 0.8), rng.float(0.65, 0.85));
}

export function underwearIsFixedColor(file) {
  const e = manifest.bottoms.concat(manifest.bras).find((x) => x.file === file || x.name === file);
  return e ? !e.recolor : false;
}

export function chooseUnderwear(rng, sex) {
  const m = manifest;
  // what this visitor may wear: enabled pieces meant for their sex (fall back to everything if none)
  const pool = (kind) => { const ok = m[kind].filter((e) => isEnabled(e) && (wornBy(kind, e) === 'both' || wornBy(kind, e) === sex)); return ok.length ? ok : m[kind]; };
  const names = (kind) => pool(kind).map((e) => e.name);
  const fileOf = (name) => m.bottoms.concat(m.bras).find((e) => e.name === name)?.file || name + '.png';
  const mk = (name, color, print) => ({ file: fileOf(name), name, color, print });
  const randPrint = (p, base) => (rng.chance(p) ? { file: rng.pick(pool('prints')).file, color: printColorFor(rng, base) } : null);
  if (sex === 'male') {
    const ok = new Set(names('bottoms'));
    const main = MALE_MAIN.filter((n) => ok.has(n)), extra = [...MALE_EXTRA.filter((n) => ok.has(n)), ...pool('bottoms').filter((e) => e.custom).map((e) => e.name)];
    const name = (rng.chance(0.9) && main.length) || !extra.length ? rng.pick(main.length ? main : [...ok]) : rng.pick(extra);
    const color = jitter(rng, rng.weighted(MALE_COLORS));
    return { bottom: mk(name, color, randPrint(0.01, color)), bra: null, matching: false };
  }
  const recolorBottoms = pool('bottoms').filter((e) => e.recolor).map((e) => e.name);
  const recolorBras = pool('bras').filter((e) => e.recolor).map((e) => e.name);
  const hasBra = rng.chance(0.96);
  // 30% of women wear a matching set; the rest mix pieces
  const matching = hasBra && rng.chance(0.3);
  if (matching && recolorBottoms.length && recolorBras.length) {
    if (rng.chance(0.1) && FIXED_SETS.every((s2) => names('bras').includes(s2.bra) && names('bottoms').includes(s2.bottom))) {
      const s = rng.pick(FIXED_SETS);
      return { bottom: mk(s.bottom, [1, 1, 1], null), bra: mk(s.bra, [1, 1, 1], null), matching: true };
    }
    const color = jitter(rng, rng.weighted(FEMALE_COLORS));
    const print = randPrint(0.2, color);
    return { bottom: mk(rng.pick(recolorBottoms), color, print), bra: mk(rng.pick(recolorBras), color, print ? { ...print } : null), matching: true };
  }
  const bName = rng.pick(names('bottoms'));
  const bColor = jitter(rng, rng.weighted(FEMALE_COLORS));
  const bottom = mk(bName, bColor, underwearIsFixedColor(bName) ? null : randPrint(0.2, bColor));
  let bra = null;
  if (hasBra) {
    const rName = rng.pick(names('bras'));
    let rColor = jitter(rng, rng.weighted(FEMALE_COLORS));
    // a mismatched bra shouldn't accidentally come out the same colour as the bottoms
    for (let k = 0; k < 4 && Math.hypot(rColor[0] - bColor[0], rColor[1] - bColor[1], rColor[2] - bColor[2]) < 0.18; k++) rColor = jitter(rng, rng.weighted(FEMALE_COLORS));
    bra = mk(rName, rColor, underwearIsFixedColor(rName) ? null : randPrint(0.2, rColor));
  }
  return { bottom, bra, matching: false };
}

// ---- compositing -----------------------------------------------------------
async function drawLayer(ctx, kind, layer, size) {
  const e = manifest[kind].find((x) => x.file === layer.file);
  if (!e) return;
  const img = await loadImage(urlOf(kind, e));
  const [x0, y0, x1, y1] = e.bbox;
  const w = x1 - x0, h = y1 - y0;
  const c = canvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, -x0, -y0, 2048, 2048);
  const d = g.getImageData(0, 0, w, h);
  const px = d.data;
  let pm = null;
  if (layer.print && e.recolor) {
    const pe = manifest.prints.find((x) => x.file === layer.print.file);
    const pimg = await loadImage(pe ? urlOf('prints', pe) : BASE + 'prints/' + layer.print.file);
    const pc = canvas(w, h);
    const pg = pc.getContext('2d', { willReadFrequently: true });
    pg.drawImage(pimg, -x0, -y0, 2048, 2048);
    pm = pg.getImageData(0, 0, w, h).data;
  }
  if (e.recolor) {
    const base = Math.max(1, e.baseLum);
    const [cr, cg, cb] = layer.color.map((v) => v * 255);
    let pr = 0, pgc = 0, pb = 0;
    if (pm) [pr, pgc, pb] = layer.print.color.map((v) => v * 255);
    let t0 = performance.now();
    for (let i = 0; i < px.length; i += 4) {
      // yield to the frame loop now and then so compositing never causes a hitch
      if ((i & 0xffff) === 0 && performance.now() - t0 > 6) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
      if (px[i + 3] === 0) continue;
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      let r, gg, b;
      if (lum <= base) {
        const k = lum / base;
        r = cr * k; gg = cg * k; b = cb * k;
      } else {
        const t = Math.min(1, (lum - base) / (255 - base));
        r = cr + (255 - cr) * t; gg = cg + (255 - cg) * t; b = cb + (255 - cb) * t;
      }
      if (pm) {
        // print textures are masks: only the white parts carry the print colour
        const m = (0.299 * pm[i] + 0.587 * pm[i + 1] + 0.114 * pm[i + 2]) / 255;
        const shade = Math.min(1.15, 0.8 + 0.2 * (lum / base));
        r += (pr * shade - r) * m; gg += (pgc * shade - gg) * m; b += (pb * shade - b) * m;
      }
      px[i] = r; px[i + 1] = gg; px[i + 2] = b;
    }
    g.putImageData(d, 0, 0);
  }
  const s = size / 2048;
  ctx.drawImage(c, x0 * s, y0 * s, w * s, h * s);
}

export async function composeUnderwear(spec, size = 2048) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  if (spec.bottom) await drawLayer(ctx, 'bottoms', spec.bottom, size);
  if (spec.bra) await drawLayer(ctx, 'bras', spec.bra, size);
  return c;
}

// ---- built-in underwear removal --------------------------------------------
// The VRoid body texture has underwear painted on. Inside the union of all
// underwear shapes, pixels that differ strongly from the skin colour are
// treated as painted underwear and filled in from surrounding skin.
export function cleanBodyTexture(image, threshold = 60) {
  const W = image.width, H = image.height;
  const c = canvas(W, H);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  if (!regionMask || threshold <= 0) return c;
  const d = g.getImageData(0, 0, W, H);
  const px = d.data;
  const inRegion = (x, y) => regionMask[((y * 1024 / H) | 0) * 1024 + ((x * 1024 / W) | 0)];
  // skin reference colour = median outside region
  const rs = [], gs = [], bs = [];
  for (let y = 0; y < H; y += 7) for (let x = 0; x < W; x += 7) {
    const i = (y * W + x) * 4;
    if (px[i + 3] > 128 && !inRegion(x, y)) { rs.push(px[i]); gs.push(px[i + 1]); bs.push(px[i + 2]); }
  }
  const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1] || 255; };
  const R = med(rs), G = med(gs), B = med(bs);
  const th2 = threshold * threshold;
  const mark = new Uint8Array(W * H);
  let minX = W, minY = H, maxX = 0, maxY = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inRegion(x, y)) continue;
    const i = (y * W + x) * 4;
    const dr = px[i] - R, dg = px[i + 1] - G, db = px[i + 2] - B;
    if (dr * dr + dg * dg + db * db > th2) {
      mark[y * W + x] = 1;
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX) return c;
  // dilate twice (catches anti-aliased edges)
  for (let pass = 0; pass < 2; pass++) {
    const nm = mark.slice();
    for (let y = Math.max(1, minY - 2); y < Math.min(H - 1, maxY + 3); y++) for (let x = Math.max(1, minX - 2); x < Math.min(W - 1, maxX + 3); x++) {
      if (mark[y * W + x]) continue;
      if (mark[y * W + x - 1] || mark[y * W + x + 1] || mark[(y - 1) * W + x] || mark[(y + 1) * W + x]) nm[y * W + x] = 1;
    }
    mark.set(nm);
    minX = Math.max(1, minX - 1); minY = Math.max(1, minY - 1); maxX = Math.min(W - 2, maxX + 1); maxY = Math.min(H - 2, maxY + 1);
  }
  // onion-peel fill from the boundary inwards
  const queue = new Int32Array(W * H);
  let qh = 0, qt = 0;
  const queued = new Uint8Array(W * H);
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const p = y * W + x;
    if (!mark[p]) continue;
    if (!mark[p - 1] || !mark[p + 1] || !mark[p - W] || !mark[p + W]) { queue[qt++] = p; queued[p] = 1; }
  }
  const nb = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
  while (qh < qt) {
    const p = queue[qh++];
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (const o of nb) {
      const q = p + o;
      if (q < 0 || q >= W * H) continue;
      if (!mark[q]) { const i = q * 4; sr += px[i]; sg += px[i + 1]; sb += px[i + 2]; n++; }
    }
    const i = p * 4;
    if (n) { px[i] = sr / n; px[i + 1] = sg / n; px[i + 2] = sb / n; } else { px[i] = R; px[i + 1] = G; px[i + 2] = B; }
    mark[p] = 0;
    for (const o of nb) {
      const q = p + o;
      if (q >= 0 && q < W * H && mark[q] && !queued[q]) { queued[q] = 1; queue[qt++] = q; }
    }
  }
  g.putImageData(d, 0, 0);
  return c;
}
