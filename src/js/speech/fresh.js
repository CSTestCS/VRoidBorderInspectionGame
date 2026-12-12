// Not hearing the same line twice. Every line said is remembered (and kept with the save), and a
// written pool hands out the line heard least recently: a pool is used up before anything in it
// comes round again, and the ones that come round are the ones you've had longest to forget.
// Built lines (grammar.js freshest) check the same memory, so the two don't echo each other.

const mem = new Map(); // normalised line -> when it was last heard (a running count)
let tick = 0;
const CAP = 5000;

export const normLine = (s) => String(s).toLowerCase().replace(/\{[^}]*\}/g, ' ').replace(/\*[^*]*\*/g, ' ').replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function heardLine(s) {
  if (typeof s !== 'string') return;
  const k = normLine(s);
  if (!k) return;
  mem.delete(k);
  mem.set(k, ++tick);
  if (mem.size > CAP) { const drop = mem.size - CAP; let i = 0; for (const key of mem.keys()) { if (i++ >= drop) break; mem.delete(key); } }
}
// how long ago, in lines said, this was last heard (Infinity: never)
export function sinceHeard(s) { const t = mem.get(normLine(s)); return t ? tick - t : Infinity; }

// a line from a written pool: never-heard lines first, then whichever was heard longest ago
// (a little shuffle among the oldest, so a pool doesn't come round in the same order)
export function fresh(list) {
  if (typeof list === 'string') return list; // a pool that is a single line
  if (!Array.isArray(list)) list = list ? [...(typeof list[Symbol.iterator] === 'function' ? list : Object.values(list))] : [];
  if (!list.length) return undefined;
  if (list.length === 1 || typeof list[0] !== 'string') return list[Math.floor(Math.random() * list.length)];
  const ages = list.map((s) => [s, sinceHeard(s)]);
  ages.sort((a, b) => b[1] - a[1]);
  const top = ages[0][1];
  // everything never heard, or else the oldest third (at least one)
  const pool = top === Infinity ? ages.filter((a) => a[1] === Infinity) : ages.slice(0, Math.max(1, Math.ceil(ages.length / 3)));
  const s = pool[Math.floor(Math.random() * pool.length)][0];
  heardLine(s);
  return s;
}

// kept with the save
export const saidMemory = {
  save: () => ({ tick, lines: [...mem.entries()] }),
  load(d) {
    mem.clear(); tick = 0;
    if (!d?.lines) return;
    for (const [k, t] of d.lines) mem.set(k, t);
    tick = d.tick || 0;
  },
};
