// Residents: visitors the officer let into the Haven, and what they remember of the checkpoint.
import { RNG } from '../util.js';
import { correctOutcome } from '../visitor.js';
import { OBJECTS } from '../objects.js';

// how = 'admit' (straight through), 'interro' (after questioning), 'cured' (out of the cure tanks)
export function makeResident(game, run, how) {
  const s = run.spec, ch = run.ch;
  const c = correctOutcome(s);
  const itemName = (id) => ch?.items.get(id)?.name || null;
  const removable = ch ? [...ch.items.values()].filter((it) => !['underwear', 'fixed'].includes(it.category)) : [];
  const wearing = [...new Set(run.washer || [])];
  const burned = removable.filter((it) => run.fate?.[it.id] === 'burn').map((it) => it.id);
  // anything neither washed nor burned stayed behind at the checkpoint
  const lost = removable.filter((it) => !wearing.includes(it.id) && !burned.includes(it.id)).map((it) => it.id);
  const contraband = [];
  for (const [itemId, objs] of Object.entries(s.pockets || {})) for (const o of objs) {
    if (!OBJECTS[o.type]?.bad) continue;
    const f = run.found?.find((x) => x.itemId === itemId && x.type === o.type);
    if ((f && f.decision !== 'confiscate') || (!f && run.fate?.[itemId] !== 'burn')) contraband.push(o.type);
  }
  const conc = s.body?.extras?.concealed;
  if (conc) { const f = run.found?.find((x) => x.itemId === 'body'); if (f && f.decision !== 'confiscate') contraband.push(conc.type); }
  const confiscatedHarmless = (run.found || []).filter((f) => !OBJECTS[f.type]?.bad && f.decision === 'confiscate').map((f) => f.type);
  const mem = [];
  if (run.soiled) mem.push('soiled');
  if (burned.length) mem.push('burned');
  if (lost.length) mem.push('lost');
  if (how === 'cured') mem.push('cured');
  if (how === 'interro') mem.push('interrogated');
  if (confiscatedHarmless.length) mem.push('confiscated');
  if (s.body?.extras?.ticks?.length) mem.push('ticks');
  if ((run.uwSeen?.bottom || run.uwSeen?.bra)) {
    const feel = s.uwFeel?.bottom?.own || s.uwFeel?.bra?.own;
    if (feel && feel !== 'plain') mem.push('uw:' + feel);
  }
  if ((run.sweat || 0) > 0.6 || (run.clothSweat || 0) > 0.5) mem.push('sweaty');
  return {
    id: s.id, spec: s, day: game.day, how,
    wearing, burned, lost,
    names: Object.fromEntries(removable.map((it) => [it.id, it.name])),
    favor: Math.round(run.favor ?? 0), admire: !!run.admire,
    affection: 0, met: 0, lastMet: null,
    flags: {
      infected: c.tank && !s.cured, // let in with an untreated infection (or radiation)
      falseId: c.interrogate && how !== 'interro',
      dangerous: !!s.interrogation?.dangerous,
      contraband,
    },
    memories: mem,
    confiscatedHarmless,
  };
}

// where someone spends a given part of a day off: by personality, time and weather
const HOME_CHANCE = { morning: 0.25, afternoon: 0.15, evening: 0.25, night: 0.55 };
export function scheduleResidents(residents, dayKey, time, weather) {
  const out = { square: [], canteen: [] };
  for (const r of residents) {
    if (r.gone || (r.away && r.away > dayKey)) continue; // left, died, arrested, or in the clinic
    const rng = new RNG(((r.spec.seed ^ (dayKey * 7919) ^ (time.length * 104729)) >>> 0) + time.charCodeAt(0));
    const pers = r.spec.personality;
    let home = HOME_CHANCE[time] + (['shy', 'weary', 'suspicious'].includes(pers) ? 0.15 : 0) - (['chatty', 'cheerful', 'friendly'].includes(pers) ? 0.1 : 0);
    if (r.flags.infected && dayKey - r.day > 2) home += 0.25; // feeling unwell
    if (rng.chance(home)) continue;
    let inside = { morning: 0.35, afternoon: 0.3, evening: 0.6, night: 0.75 }[time];
    if (weather === 'rain') inside += 0.35;
    if (weather === 'wind' || weather === 'fog') inside += 0.12;
    if (['chatty', 'friendly', 'cheerful'].includes(pers)) inside += 0.05;
    out[rng.chance(Math.min(0.95, inside)) ? 'canteen' : 'square'].push(r);
  }
  // only so many people fit in a scene (each one is a full character)
  for (const k of Object.keys(out)) out[k] = out[k].slice(0, 6);
  return out;
}
