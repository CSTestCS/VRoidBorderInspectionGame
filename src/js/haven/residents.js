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
    // the photo on their card, kept for the apartment directory
    portrait: (() => { try { return run.portrait?.toDataURL?.('image/jpeg', 0.82) || null; } catch { return null; } })(),
  };
}

// where someone spends a given part of a day off: by personality, time and weather
const HOME_CHANCE = { morning: 0.25, afternoon: 0.15, evening: 0.25, night: 0.55 };
const BAD = ['rain', 'storm', 'snow'];
// how much each place draws people at each time (before weather and personality)
const DRAW = {
  square: { morning: 1, afternoon: 1.2, evening: 0.8, night: 0.35 },
  canteen: { morning: 0.8, afternoon: 0.6, evening: 1.3, night: 0.8 },
  gardens: { morning: 1.1, afternoon: 1.1, evening: 0.45, night: 0.1 },
  rampart: { morning: 0.3, afternoon: 0.4, evening: 0.9, night: 0.4 },
  bathhouse: { morning: 0.2, afternoon: 0.45, evening: 1.0, night: 0.9 },
  library: { morning: 0.6, afternoon: 0.8, evening: 0.6, night: 0.15 },
  workshop: { morning: 0.9, afternoon: 0.9, evening: 0.35, night: 0.05 },
  reservoir: { morning: 0.6, afternoon: 0.8, evening: 1.0, night: 0.3 },
};
const LIKES = {
  shy: { gardens: 1.5, bathhouse: 0.6, square: 0.8, library: 1.7, workshop: 0.6 }, nervous: { gardens: 1.3, rampart: 0.5, bathhouse: 0.6, library: 1.4, reservoir: 0.8 }, polite: { gardens: 1.3, canteen: 1.2, library: 1.4 },
  friendly: { square: 1.4, canteen: 1.3, reservoir: 1.2 }, proud: { rampart: 1.4, bathhouse: 1.3, workshop: 1.3 }, cheerful: { square: 1.4, gardens: 1.2, reservoir: 1.4 }, chatty: { canteen: 1.6, bathhouse: 1.3, library: 0.5 },
  grumpy: { canteen: 1.3, square: 0.7, workshop: 1.6 }, suspicious: { rampart: 1.6, square: 0.7, reservoir: 1.1 }, stoic: { rampart: 1.5, gardens: 1.1, workshop: 1.5 }, weary: { bathhouse: 1.6, canteen: 1.2, library: 1.3, workshop: 0.5 }, calm: { gardens: 1.4, bathhouse: 1.2, reservoir: 1.5, library: 1.2 },
  coward: { gardens: 1.4, canteen: 1.1, rampart: 0.3, square: 0.7, library: 1.4 },
  hothead: { workshop: 1.6, rampart: 1.3, library: 0.5 }, energetic: { square: 1.5, rampart: 1.3, gardens: 1.2, library: 0.4 }, drunk: { canteen: 1.9, bathhouse: 1.4, library: 0.4, workshop: 0.5 },
  flirt: { bathhouse: 1.7, square: 1.4, reservoir: 1.3 }, competitive: { workshop: 1.4, rampart: 1.3, square: 1.2 }, tsundere: { library: 1.4, gardens: 1.3, reservoir: 1.2 },
};
// where and when someone is most likely to be found on a fine day (what they'd tell you)
export function favouriteHaunt(r) {
  let best = null;
  for (const [place, byTime] of Object.entries(DRAW)) for (const [time, v] of Object.entries(byTime)) {
    const w = v * (LIKES[r.spec.personality]?.[place] || 1);
    if (!best || w > best.w) best = { place, time, w };
  }
  return best;
}
export function scheduleResidents(residents, dayKey, time, weather) {
  const out = Object.fromEntries([...Object.keys(DRAW), 'clinic'].map((k) => [k, []]));
  for (const r of residents) {
    if (r.gone) continue;
    // patients stay in bed at the clinic
    if (r.away && r.away > dayKey) { out.clinic.push(r); continue; }
    const rng = new RNG(((r.spec.seed ^ (dayKey * 7919) ^ (time.length * 104729)) >>> 0) + time.charCodeAt(0));
    const pers = r.spec.personality;
    let home = HOME_CHANCE[time] + (['shy', 'weary', 'suspicious'].includes(pers) ? 0.15 : 0) - (['chatty', 'cheerful', 'friendly'].includes(pers) ? 0.1 : 0);
    if (r.flags.infected && dayKey - r.day > 2) home += 0.25; // feeling unwell
    if (weather === 'storm') home += 0.15;
    if (rng.chance(home)) continue;
    const w = {};
    for (const [k, byTime] of Object.entries(DRAW)) {
      let v = byTime[time] * (LIKES[pers]?.[k] || 1);
      const outdoor = ['square', 'gardens', 'rampart', 'reservoir'].includes(k);
      if (outdoor && BAD.includes(weather)) v *= k === 'square' ? 0.35 : 0.08;
      if (outdoor && weather === 'fog') v *= 0.6;
      if (k === 'rampart' && weather === 'wind') v *= 0.4;
      if (k === 'gardens' && weather === 'clear') v *= 1.4;
      if (k === 'rampart' && weather === 'clear' && time === 'evening') v *= 1.5; // the sunset
      if (k === 'bathhouse' && (weather === 'snow' || weather === 'rain')) v *= 1.8;
      if ((k === 'canteen' || k === 'library') && BAD.includes(weather)) v *= 1.6;
      if (k === 'reservoir' && weather === 'clear' && time === 'evening') v *= 1.4;
      w[k] = v;
    }
    out[rng.weighted(Object.entries(w))].push(r);
  }
  // only so many people fit in a scene (each one is a full character)
  for (const k of Object.keys(out)) out[k] = out[k].slice(0, 6);
  return out;
}
