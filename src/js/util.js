// Small shared helpers: seeded RNG, math, colour, noise and DOM.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RNG {
  constructor(seed = (Math.random() * 2 ** 32) >>> 0) {
    this.seed = seed >>> 0;
    this.next = mulberry32(this.seed);
  }
  float(a = 0, b = 1) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.float(a, b + 1)); }
  chance(p) { return this.next() < p; }
  pick(arr) { return arr[Math.floor(this.next() * arr.length)]; }
  weighted(entries) {
    // entries: [[value, weight], ...]
    let total = 0;
    for (const e of entries) total += e[1];
    let r = this.next() * total;
    for (const e of entries) { if ((r -= e[1]) <= 0) return e[0]; }
    return entries[entries.length - 1][0];
  }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  gauss(mean = 0, sd = 1) {
    const u = 1 - this.next(), v = this.next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

export function hsl(h, s, l) {
  // returns [r,g,b] 0..1 (sRGB)
  h = ((h % 1) + 1) % 1;
  const f = (n) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}
export function hex(rgb) {
  return '#' + rgb.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('');
}
export function fromHex(h) {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export const luminance = (rgb) => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];

// ---- value noise ---------------------------------------------------------
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function valueNoise(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y, oct = 4, seed = 0) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += amp * valueNoise(x * f, y * f, seed + i * 17); n += amp; amp *= 0.5; f *= 2; }
  return s / n;
}
// tileable value noise (period p in cells)
export function tileNoise(x, y, p, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const m = (n) => ((n % p) + p) % p;
  const a = hash2(m(xi), m(yi), seed), b = hash2(m(xi + 1), m(yi), seed);
  const c = hash2(m(xi), m(yi + 1), seed), d = hash2(m(xi + 1), m(yi + 1), seed);
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function tileFbm(x, y, p, oct = 4, seed = 0) {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += amp * tileNoise(x * f, y * f, p * f, seed + i * 31); n += amp; amp *= 0.5; f *= 2; }
  return s / n;
}

// ---- DOM -------------------------------------------------------------------
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// pronouns for a person of known sex: fills {they} {them} {their} {theirs} {themself} (capitalised
// tokens give capitalised words), e.g. sexed('Take {them} home', 'female') -> 'Take her home'
const PRONOUNS = { male: { they: 'he', them: 'him', their: 'his', theirs: 'his', themself: 'himself' }, female: { they: 'she', them: 'her', their: 'her', theirs: 'hers', themself: 'herself' } };
export function sexed(text, sex) {
  if (typeof text !== 'string') return text;
  const p = PRONOUNS[sex === 'male' ? 'male' : 'female'];
  return text.replace(/\{(they|them|their|theirs|themself)\}/gi, (m, k) => { const v = p[k.toLowerCase()]; return k[0] === k[0].toUpperCase() ? v[0].toUpperCase() + v.slice(1) : v; });
}
// a line about one garment rather than a pair (a bra, not panties): "they're" -> "it's" etc.
export function singularGarment(text) {
  const rules = [
    [/\bthese ones\b/g, 'this one'], [/\bThese ones\b/g, 'This one'],
    [/\bthese were\b/g, 'this was'], [/\bThese were\b/g, 'This was'], [/\bthey were\b/g, 'it was'], [/\bThey were\b/g, 'It was'],
    [/\bthey're\b/g, "it's"], [/\bThey're\b/g, "It's"], [/\bthey've\b/g, "it's"], [/\bthey work\b/g, 'it works'],
    [/\bthem\b/g, 'it'], [/\bthese\b/g, 'this'], [/\bThese\b/g, 'This'], [/\bthose\b/g, 'that'], [/\bThose\b/g, 'That'],
    [/\bthey\b/g, 'it'], [/\bThey\b/g, 'It'], [/\bnormal underwear\b/g, 'a normal bra'], [/\bunderwear\b/g, 'bra'],
  ];
  for (const [a, b] of rules) text = text.replace(a, b);
  return text;
}
