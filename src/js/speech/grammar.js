// A small phrase grammar for building lines out of parts.
//   "[a|b|c]"   one of the choices (choices nest; "[a|]" makes a part optional)
//   "{rule}"    expands a rule from the table, or a value from the context
// A rule is a list of templates; an entry can be a string or { t, if: (ctx) => bool, w: weight }.
// A context value can be a string, a number, a list (one is picked) or a function of the context.

import { heardLine, sinceHeard } from './fresh.js';

const rnd = Math.random;
const pickW = (list, rng) => {
  let tot = 0;
  for (const e of list) tot += e.w ?? 1;
  let x = rng() * tot;
  for (const e of list) if ((x -= e.w ?? 1) <= 0) return e;
  return list[list.length - 1];
};

function choices(s, rng) {
  // innermost brackets first, so choices can hold choices
  for (let guard = 0; s.includes('[') && guard < 400; guard++) {
    const next = s.replace(/\[([^[\]]*)\]/, (_, body) => { const o = body.split('|'); return o[Math.floor(rng() * o.length)]; });
    if (next === s) break;
    s = next;
  }
  return s;
}

export function expand(src, G, ctx, rng = rnd, depth = 0) {
  if (src == null) return '';
  if (typeof src === 'function') src = src(ctx) ?? '';
  if (depth > 14) return '';
  const s = choices(String(src), rng);
  return s.replace(/\{(\w+)\}/g, (m, k) => {
    if (G[k]) {
      const ok = G[k].map((e) => (typeof e === 'string' ? { t: e } : e)).filter((e) => !e.if || e.if(ctx));
      if (!ok.length) return '';
      return expand(pickW(ok, rng).t, G, ctx, rng, depth + 1);
    }
    let v = ctx[k];
    if (typeof v === 'function') v = v(ctx);
    if (Array.isArray(v)) v = v[Math.floor(rng() * v.length)];
    if (v == null) return '';
    return expand(String(v), G, ctx, rng, depth + 1);
  });
}

// spacing, capitals and "a"/"an" after the parts are put together
export function tidy(s) {
  s = s.replace(/\s+/g, ' ').replace(/\s+([,.!?…;:])/g, '$1').replace(/([,;:])(?=[A-Za-z])/g, '$1 ')
    .replace(/,\s*([.!?…])/g, '$1').replace(/([.!?])\s*,/g, '$1').replace(/\.{4,}/g, '...').replace(/([!?])\.(?!\.)/g, '$1')
    .replace(/(^|[^.])\.\s*\.(?!\.)/g, '$1.').replace(/,\s*,/g, ',').replace(/([!?])\.\.\.(?=\S)/g, '$1 ...').trim();
  // "a" or "an" by the sound of the next word
  s = s.replace(/\b(a|an|A|An) ([A-Za-z]+)/g, (m, art, w) => {
    if (/^[A-Z]{2}/.test(w)) return m;
    const vowel = /^(hour|honest|honou?r|heir)/i.test(w) || (/^[aeio]/i.test(w) && !/^one\b/i.test(w)) || (/^u/i.test(w) && !/^u(s|ni|n[io]|ti|r[aeiou]|ku)/i.test(w));
    const want = vowel ? 'an' : 'a';
    return (art[0] === 'A' ? want[0].toUpperCase() + want.slice(1) : want) + ' ' + w;
  });
  // capital letter to open each sentence
  s = s.replace(/(^|[.!?…]\s+)([a-z])/g, (m, a, b, off, str) => (str.slice(Math.max(0, off - 2), off + 1) === '...' || a.startsWith('…') ? m : a + b.toUpperCase())).replace(/^(["'*]?)([a-z])/, (m, a, b) => a + b.toUpperCase());
  return s;
}

// ---- not saying the same thing twice ---------------------------------------------------------
const grams = (s) => {
  const w = s.toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);
  const out = new Set();
  for (let i = 0; i + 2 < w.length; i++) out.add(w[i] + ' ' + w[i + 1] + ' ' + w[i + 2]);
  if (w.length < 3) out.add(w.join(' '));
  return out;
};
const overlap = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const g of a) if (b.has(g)) n++; return n / Math.min(a.size, b.size); };

// what everyone has said lately (kept with the save), to keep different people from echoing each other
const heard = [];
const HEARD = 400;
// build a line several ways and keep the one least like what was said before
// history: the speaker's own recent lines (an array kept by the caller)
export function freshest(make, history = [], n = 12) {
  let best = null, bestScore = Infinity;
  const hist = [...history.slice(-30), ...heard.slice(-HEARD)].map(grams);
  for (let i = 0; i < n; i++) {
    const s = make();
    if (!s) continue;
    const g = grams(s);
    let score = 0;
    for (const h of hist) score = Math.max(score, overlap(g, h));
    // the very same words heard before, however long ago, count most against it
    const ago = sinceHeard(s);
    if (ago < Infinity) score += ago < 1500 ? 1 : 0.4;
    score += rnd() * 0.05;
    if (score < bestScore) { best = s; bestScore = score; }
    if (score < 0.08) break;
  }
  if (best) remember(best, history);
  return best || '';
}
export function remember(s, history) {
  heard.push(s); if (heard.length > HEARD) heard.splice(0, heard.length - HEARD);
  heardLine(s);
  if (history) { history.push(s); if (history.length > 30) history.splice(0, history.length - 30); }
}
export const builtMemory = {
  save: () => heard.slice(-HEARD),
  load(d) { heard.length = 0; if (Array.isArray(d)) heard.push(...d.slice(-HEARD)); },
};

// every word a grammar table can produce (for the pronunciation editor's word list)
export function tableWords(...tables) {
  const words = new Set();
  const walk = (v) => {
    if (typeof v === 'string') { for (const w of v.replace(/\{\w+\}/g, ' ').match(/[A-Za-z']+/g) || []) words.add(w.replace(/^'+|'+$/g, '').toLowerCase()); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  tables.forEach(walk);
  words.delete('');
  return words;
}
