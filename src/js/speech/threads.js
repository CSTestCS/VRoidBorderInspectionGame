// What's going on in each resident's life. Every resident carries two or three running stories
// (learning something, building something, a stray they feed, a letter from home, a sore back,
// a neighbour they can't stand...) that move on a step most days. Telling the officer the next
// step of a story is news; other residents gossip about them. Stories end and new ones start,
// so there is always something new to say.
import { RNG } from '../util.js';

const SKILLS = [
  { what: 'the fiddle', noun: 'the fiddle', done: 'played a whole song on the fiddle without anyone wincing', bit: 'my fingers', where: 'the square' },
  { what: 'to bake bread', noun: 'baking', done: 'baked a loaf you could actually eat', bit: 'the dough', where: 'the canteen kitchen' },
  { what: 'to knit', noun: 'knitting', done: 'knitted a scarf. It\'s lumpy, but it\'s warm', bit: 'the needles', where: 'my room' },
  { what: 'to read old maps', noun: 'map-reading', done: 'found our wall on a map from before', bit: 'the symbols', where: 'the library' },
  { what: 'to fix radios', noun: 'radio repair', done: 'got a dead radio to crackle', bit: 'the wires', where: 'the workshop' },
  { what: 'herb lore', noun: 'herb lore', done: 'made a tea that actually helped someone\'s cough', bit: 'the names', where: 'the gardens' },
  { what: 'to swim', noun: 'swimming', done: 'swam the whole length of the reservoir', bit: 'the cold', where: 'the reservoir' },
  { what: 'card tricks', noun: 'card tricks', done: 'fooled the whole canteen with a card trick', bit: 'my hands', where: 'the canteen' },
  { what: 'to whittle', noun: 'whittling', done: 'carved a little bird that looks like a bird', bit: 'the knife', where: 'my step' },
  { what: 'to sing properly', noun: 'singing', done: 'sang at the fountain and nobody threw anything', bit: 'my breathing', where: 'the bathhouse' },
  { what: 'to draw faces', noun: 'drawing', done: 'drew a face that looks like the person', bit: 'the noses', where: 'the square' },
  { what: 'to juggle', noun: 'juggling', done: 'kept four apples in the air', bit: 'the fourth apple', where: 'the gardens' },
  { what: 'to sew', noun: 'sewing', done: 'patched my own coat so you can\'t see the hole', bit: 'the thread', where: 'the tailor\'s' },
  { what: 'to read', noun: 'reading', done: 'read a whole book on my own', bit: 'the long words', where: 'the library' },
  { what: 'to cook something besides stew', noun: 'cooking', done: 'made a pie that held together', bit: 'the oven', where: 'the canteen kitchen' },
];
const PROJECTS = [
  { what: 'a kite', done: 'It flew! For about a minute, then the wind took it over the wall.' },
  { what: 'a shelf', done: 'It holds things. It even holds them level.' },
  { what: 'a quilt out of old scraps', done: 'It\'s warmer than it looks. And it looks very warm.' },
  { what: 'a birdhouse', done: 'A bird actually moved in. A rude one, but still.' },
  { what: 'a little herb box for the window', done: 'Something green is coming up. I think it\'s mint.' },
  { what: 'a pair of boots', done: 'They don\'t leak. Much.' },
  { what: 'a chair with four even legs', done: 'Four legs, all the same length. It only took six tries.' },
  { what: 'a wind chime out of old spoons', done: 'It sings when the wind comes over the wall.' },
  { what: 'a rug from old rope', done: 'My feet don\'t freeze in the mornings any more.' },
  { what: 'a lamp out of a jar', done: 'It glows. I keep it lit all evening.' },
  { what: 'a game board', done: 'All the pieces too. Now nobody will play me.' },
  { what: 'a map of the Haven', done: 'Every alley and stair. I only got lost twice making it.' },
];
const PETS = [
  { animal: 'cat', look: ['scrawny', 'one-eared', 'grey', 'ginger', 'three-legged', 'fat'], gift: 'a dead mouse', where: 'my window' },
  { animal: 'pigeon', look: ['grey', 'lame', 'speckled', 'greedy'], gift: 'a shiny button', where: 'my window' },
  { animal: 'crow', look: ['clever', 'scruffy', 'huge', 'one-eyed'], gift: 'a bent spoon', where: 'the rampart' },
  { animal: 'dog', look: ['scruffy', 'skinny', 'old', 'spotted'], gift: 'a soggy shoe', where: 'the square' },
  { animal: 'lizard', look: ['little green', 'stripy', 'lazy'], gift: 'nothing. It just stares', where: 'the gardens' },
  { animal: 'hedgehog', look: ['tiny', 'grumpy', 'round'], gift: 'a slug, I think', where: 'the gardens' },
];
const PET_NAMES = ['Biscuit', 'Captain', 'Mister Whiskers', 'Pebble', 'Sergeant', 'Button', 'Smudge', 'Bolt', 'Dusty', 'Toast', 'Lady', 'Rivet', 'Moss', 'Patch', 'Ghost', 'Noodle'];
const AILMENTS = [
  { part: 'back', cause: ['hauling crates', 'sleeping on a bad mattress', 'digging in the gardens'] },
  { part: 'knee', cause: ['the rampart stairs', 'slipping in the bathhouse', 'kneeling in the gardens'] },
  { part: 'wrist', cause: ['all that scrubbing', 'catching a falling pot', 'too much writing'] },
  { part: 'shoulder', cause: ['carrying water', 'sleeping on it wrong', 'the workshop'] },
  { part: 'foot', cause: ['new boots', 'standing all day', 'the walk here'] },
  { part: 'head', cause: ['the generators humming', 'not sleeping', 'the canteen\'s coffee'] },
  { part: 'throat', cause: ['the cold', 'shouting at the market', 'the dust'] },
];
const FINDS = [
  { item: 'old coin', where: ['under my floorboards', 'in the gardens', 'in the fountain'], end: ['older than the wall. Somebody at the library got very excited', 'worth exactly one bowl of soup', 'a token from a fairground. A fairground!'] },
  { item: 'photograph', where: ['behind a loose brick', 'inside a library book', 'in the laundry'], end: ['one of the cooks, thirty years younger. They cried when I gave it back', 'nobody anyone knows. I put it on my wall', 'the founders of the Haven, standing where the gate is now'] },
  { item: 'little brass key', where: ['in the bathhouse drain', 'in my mattress', 'by the reservoir'], end: ['the key to the old clock tower. It still ticks', 'the key to nothing. I wear it anyway', 'the key to a box at the library full of old letters'] },
  { item: 'ring', where: ['in the gardens', 'in a soup bowl', 'on the rampart'], end: ['a widower\'s. They\'d been looking for it for a year', 'brass, not gold. Still pretty', 'from someone who\'d left the Haven. I sent it on with the traders'] },
  { item: 'diary', where: ['under the stairs', 'in the library', 'behind my wardrobe'], end: ['the old tenant of my room. Mostly complaints about the pipes. Some things never change', 'a guard from the early days. It\'s full of names', 'recipes and bad poems. I love it'] },
];
const WORK = {
  market: ['a trader tried to sell me a "genuine" pre-war spoon', 'we sold out of salt by noon', 'someone paid in buttons. We took them', 'a cart wheel came off and apples went everywhere'],
  gardens: ['the beans are taller than me now', 'a goat got in and ate a whole row', 'we pulled up a carrot the size of my arm', 'it rained on the one day we didn\'t need it'],
  workshop: ['I fixed a pump that\'s been broken since spring', 'something exploded. Small. Mostly smoke', 'we finally found the missing wrench. In the soup pot', 'I burned my thumb on a soldering iron'],
  kitchens: ['we ran out of onions and nobody noticed', 'I peeled about a thousand potatoes', 'the cook threw a ladle at someone. Missed', 'someone said my stew was good. Out loud'],
  laundry: ['somebody\'s red sock turned a whole load pink', 'we found a frog in a pillowcase', 'my hands are wrinkled like prunes', 'the mangle ate a sleeve'],
  walls: ['we patched a crack the size of a door', 'I could see the old highway from the scaffold', 'a bird nested in our bucket', 'my arms are made of stone now'],
  clinic: ['I held a lot of hands today', 'a kid swallowed a marble. It\'s out now. Don\'t ask how', 'we finally got clean bandages from the traders', 'someone went home well. That\'s the best days'],
  library: ['I found a book on how to train ferrets', 'we re-shelved the whole history section', 'someone returned a book eight months late', 'there\'s a mouse in the encyclopaedias'],
  bathhouse: ['the boiler made a noise like a dying cow', 'I scrubbed tiles until they squeaked', 'someone fell asleep in the warm pool again', 'we ran out of soap. There was a riot. A small one'],
};
const JOBS = Object.keys(WORK);
const JOB_NAME = { market: 'the market', gardens: 'the gardens', workshop: 'the workshop', kitchens: 'the canteen kitchen', laundry: 'the laundry', walls: 'the wall crews', clinic: 'the clinic', library: 'the library', bathhouse: 'the bathhouse' };
const GRUDGE = ['takes the good chair at the canteen', 'snores through the wall', 'borrowed my good knife and never gave it back', 'hums the same song all day', 'cuts in line for the bath', 'leaves wet towels everywhere', 'cheats at cards', 'whistles. Constantly', 'tells everyone my business', 'stole my spot by the fountain'];
const FRIEND = ['shared a pot of tea', 'played cards half the night', 'walked the rampart at sunset', 'swapped stories about the road', 'cooked dinner together', 'laughed until we cried about nothing', 'mended each other\'s coats', 'sat by the reservoir for hours'];
const FAMILY_REL = ['sister', 'brother', 'mother', 'father', 'cousin', 'aunt', 'uncle', 'oldest friend', 'grandmother'];

const dayOf = (game) => game?.havenDay ?? game?.day ?? 0;

// start a new story for a resident
function startThread(r, residents, day, rng) {
  const have = new Set((r.threads || []).map((t) => t.k));
  const others = residents.filter((o) => o !== r && !o.gone);
  const kinds = [['learn', 3], ['project', 3], ['pet', 1.5], ['ailment', 1.2], ['find', 1.2], ['letter', 1], ['tie', others.length ? 2.2 : 0]].filter(([k]) => !have.has(k));
  if (!kinds.length) return null;
  const k = rng.weighted(kinds);
  const t = { k, s: 0, d: day, told: -1 };
  if (k === 'learn') t.i = rng.int(0, SKILLS.length - 1);
  if (k === 'project') t.i = rng.int(0, PROJECTS.length - 1);
  if (k === 'pet') { t.i = rng.int(0, PETS.length - 1); t.look = rng.pick(PETS[t.i].look); t.name = rng.pick(PET_NAMES); }
  if (k === 'ailment') { t.i = rng.int(0, AILMENTS.length - 1); t.cause = rng.pick(AILMENTS[t.i].cause); }
  if (k === 'find') { t.i = rng.int(0, FINDS.length - 1); t.where = rng.pick(FINDS[t.i].where); t.end = rng.pick(FINDS[t.i].end); }
  if (k === 'letter') { t.rel = rng.pick(FAMILY_REL); t.good = rng.chance(0.72); }
  if (k === 'tie') {
    const o = rng.pick(others); t.o = o.id;
    t.grudge = rng.chance(0.4); t.ev = rng.pick(t.grudge ? GRUDGE : FRIEND);
  }
  t.end_ = { learn: 3, project: 4, pet: 3, ailment: 2, find: 2, letter: 2, tie: 3 }[k];
  // some lessons are given up on
  if (k === 'learn') t.quit = rng.chance(0.25);
  return t;
}

// a resident's job in the Haven (kept once picked)
export function jobOf(r) {
  if (!r.hjob) {
    const occ = (r.spec?.identity?.occupation || '').toLowerCase();
    const guess = /farm|garden|grow/.test(occ) ? 'gardens' : /mechanic|engineer|smith|repair/.test(occ) ? 'workshop' : /cook|baker|chef/.test(occ) ? 'kitchens' : /nurse|medic|doctor/.test(occ) ? 'clinic' : /trader|merchant|sell/.test(occ) ? 'market' : /teacher|clerk|scribe|librar/.test(occ) ? 'library' : /builder|mason|labour/.test(occ) ? 'walls' : null;
    r.hjob = guess || new RNG(((r.spec?.seed || 3) ^ 0x6b0b) >>> 0).pick(JOBS);
  }
  return r.hjob;
}

// one day of everyone's lives
export function advanceLives(game, day, rng) {
  const R = (game.residents || []).filter((r) => !r.gone && (r.day ?? 0) <= day);
  for (const r of R) {
    r.threads ||= [];
    for (const t of r.threads) {
      if (t.s >= t.end_) { t.over = (t.over || 0) + 1; continue; }
      if (rng.chance(t.k === 'tie' ? 0.45 : 0.55)) {
        t.s++; t.at = day;
        if (t.k === 'tie') { const o = R.find((x) => x.id === t.o); t.ev = rng.pick(t.grudge ? GRUDGE : FRIEND); if (!o) t.s = t.end_; }
        if (t.k === 'pet' && t.s === 3) t.gift = PETS[t.i].gift;
      }
    }
    // a story that's over and has been told (or gone stale) makes way for a new one
    r.threads = r.threads.filter((t) => !(t.s >= t.end_ && (t.told >= t.s || (t.over || 0) > 4)));
    while (r.threads.length < 3) { const t = startThread(r, R, day, rng); if (!t) break; r.threads.push(t); }
    // today at work
    r.workNews = { day, text: rng.pick(WORK[jobOf(r)]), mood: rng.pick(['busy', 'dull', 'long', 'odd', 'good', 'mad']) };
  }
}

// the next thing they haven't told the officer yet (or null)
export function freshThread(r) {
  const ts = (r.threads || []).filter((t) => t.s > t.told);
  if (!ts.length) return null;
  ts.sort((a, b) => (b.at || b.d) - (a.at || a.d));
  return ts[0];
}

// facts about a thread, for the line builders
export function threadFacts(t, residents = []) {
  const f = { k: t.k, s: t.s, end: t.s >= t.end_, told: t.told };
  if (t.k === 'learn') Object.assign(f, SKILLS[t.i], { quit: t.quit });
  if (t.k === 'project') Object.assign(f, PROJECTS[t.i], { theWhat: PROJECTS[t.i].what.replace(/^an? /, 'the ') });
  if (t.k === 'pet') Object.assign(f, { animal: PETS[t.i].animal, look: t.look, name: t.name, where: PETS[t.i].where, gift: t.gift || PETS[t.i].gift });
  if (t.k === 'ailment') Object.assign(f, { part: AILMENTS[t.i].part, cause: t.cause });
  if (t.k === 'find') Object.assign(f, { item: FINDS[t.i].item, where: t.where, ending: t.end });
  if (t.k === 'letter') Object.assign(f, { rel: t.rel, good: t.good });
  if (t.k === 'tie') { const o = residents.find((x) => x.id === t.o); Object.assign(f, { o, oname: o ? o.spec.card.first : 'someone', grudge: t.grudge, ev: t.ev }); }
  return f;
}
export const jobName = (r) => JOB_NAME[jobOf(r)];
export const WORDS_FOR_PRON = [SKILLS, PROJECTS, PETS, PET_NAMES, AILMENTS, FINDS, WORK, GRUDGE, FRIEND, FAMILY_REL, JOB_NAME];
