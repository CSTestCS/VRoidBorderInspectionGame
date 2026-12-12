// Getting to know a resident: where they're from, what they did before, family, what they
// like and dislike, where they spend their time and who they know in the Haven. Everything is
// derived from the resident (so it never changes between days off); what the officer has
// learned is kept on the resident (r.known) and shown in the conversation window.
import { RNG } from '../util.js';
import { LOCATIONS } from './locations.js';
import { favouriteHaunt } from './residents.js';
import { toneOf, bandOf } from './talk.js';
import { fresh } from '../speech/fresh.js';

const pick = fresh; // the line heard least recently (speech/fresh.js)
const HOBBIES = {
  any: ['mending clothes', 'playing cards', 'whittling', 'reading whatever I can find', 'drawing', 'fixing old radios', 'singing when nobody can hear', 'chess, if anyone will play', 'tending seedlings', 'running laps of the wall', 'cooking, when they let me near a stove', 'watching the stars'],
  shy: ['pressing flowers', 'writing in my diary', 'knitting'], nervous: ['counting things', 'tidying', 'knitting'], coward: ['hiding in the library corner', 'pressing flowers'],
  proud: ['sword drills with a broom handle', 'arm wrestling'], cheerful: ['dancing', 'telling jokes'], chatty: ['gossip, honestly', 'storytelling'],
  grumpy: ['complaining, apparently', 'sharpening knives'], suspicious: ['keeping an eye on people', 'locks. Picking them, fixing them.'], stoic: ['carving', 'keeping watch'],
  weary: ['sleeping', 'long baths'], calm: ['fishing in the pond', 'meditating'], polite: ['letter writing', 'tea, properly made'], friendly: ['cooking for everyone', 'card games'],
  hothead: ['boxing', 'chopping firewood, it calms me down'], energetic: ['running laps of the wall', 'climbing anything', 'dancing'], drunk: ['home brewing', 'singing in the bathhouse'],
  flirt: ['dancing', 'doing people\'s hair', 'writing love letters'], competitive: ['arm wrestling', 'cards, and winning', 'racing anyone who\'ll race'], tsundere: ['knitting, not that it\'s any of your business', 'baking. Badly. Shut up.'],
};
const FOODS = ['bean stew', 'fresh bread', 'roast potatoes', 'pickled anything', 'apples from the gardens', 'honey cakes', 'river fish', 'spiced soup', 'boiled eggs', 'flatbread with salt', 'mushroom broth', 'dried plums'];
const DISLIKES = ['the canteen\'s grey porridge', 'thunder', 'crowds', 'cold water', 'people who whistle', 'the smell of the decontamination room', 'rats', 'being told what to do', 'early mornings', 'heights', 'wet socks', 'loud drunks in the square'];
const FAMILY = [
  { k: 'sibling', t: 'A {rel} out in {place}. We write when the couriers run.' },
  { k: 'lost', t: "Nobody now. My parents didn't make it through the bad winter." },
  { k: 'lost', t: 'I had a {rel}. A sickness went through {place} last spring. My {rel} died in my arms.' },
  { k: 'lost', t: "My {par} was killed on the road here. We had to leave them by the roadside. I didn't even get to say goodbye." },
  { k: 'kids', t: 'A little one, staying with my aunt in {place} until I can bring them here.' },
  { k: 'alone', t: "Just me. It's always been just me." },
  { k: 'parent', t: 'My {par} is still in {place}. Too stubborn to leave.' },
  { k: 'partner', t: 'There was someone, once. In {place}. That ended when the road did.' },
];
const OTHER_PLACES = ['Rustwater', 'Saltmarsh', 'Fort Kettle', 'Hollow Creek', 'Ironbridge', 'Millbrook', 'Lantern Point', 'Thornfield', 'Northgate'];

// the stable facts about a resident
export function profileOf(r, residents = []) {
  const s = r.spec, rng = new RNG(((s.seed || 1) ^ 0x2b1f) >>> 0);
  const pers = s.personality;
  const hobby = rng.chance(0.45) && HOBBIES[pers] ? rng.pick(HOBBIES[pers]) : rng.pick(HOBBIES.any);
  const food = rng.pick(FOODS), dislike = rng.pick(DISLIKES);
  const fam = rng.pick(FAMILY);
  const family = fam.t.replace('{rel}', rng.pick(['brother', 'sister', 'cousin'])).replace('{par}', rng.pick(['mother', 'father', 'grandmother'])).replace('{place}', rng.pick(OTHER_PLACES));
  const haunt = favouriteHaunt(r);
  // who they know: arrivals on the same day, and friendships or grudges that formed inside
  const ties = [];
  for (const o of residents) {
    if (o === r || o.id === r.id || o.gone) continue;
    const name = `${o.spec.card.first} ${o.spec.card.last}`;
    const h = ((s.seed ^ o.spec.seed) * 2654435761) >>> 0;
    if (o.day === r.day) ties.push({ id: o.id, name, kind: 'sameDay' });
    else if (h % 5 === 0) ties.push({ id: o.id, name, kind: 'friend' });
    else if (h % 11 === 1) ties.push({ id: o.id, name, kind: 'grudge' });
  }
  return {
    origin: s.identity?.origin || s.card?.origin || 'the coast', job: (s.identity?.occupation || 'drifter').toLowerCase(),
    purpose: s.answers?.purpose || null, hobby, food, dislike, family, haunt, ties: ties.slice(0, 3),
  };
}

const placeName = (id) => (LOCATIONS[id]?.name || id).replace(/^The /, 'the ');
const timeWord = { morning: 'in the mornings', afternoon: 'in the afternoons', evening: 'in the evenings', night: 'late at night' };

// Questions the officer can ask: [key, label, answer(r, P) -> { line, note }]. `private`
// questions are refused by residents who dislike the officer.
export const QUESTIONS = [
  ['origin', '"Where are you from?"', (r, P) => ({ line: { shy: `${P.origin}. It's... it was a nice place, once.`, bold: `${P.origin}! Ever been? Don't bother, there's nothing left.`, gruff: `${P.origin}.` }[toneOf(r)], note: `From ${P.origin}` })],
  ['job', '"What did you do before all this?"', (r, P) => ({ line: { shy: `I was a ${P.job}. I'd like to be one again, if they need one here.`, bold: `${cap(P.job)}! A good one, too. Ask anyone.`, gruff: `${cap(P.job)}. Still am, if anyone asks.` }[toneOf(r)], note: `Was a ${P.job}` })],
  ['why', '"What brought you to the Haven?"', (r, P) => ({ line: P.purpose || "Same as everyone. Somewhere safe.", note: P.purpose ? `Came because: "${P.purpose}"` : null })],
  ['family', '"Do you have family?"', (r, P) => ({ line: P.family, note: `Family: ${P.family.replace(/^([A-Z])/, (c) => c.toLowerCase())}` }), true],
  ['likes', '"What do you do for fun around here?"', (r, P) => ({ line: { shy: `Um... ${P.hobby}. Is that strange?`, bold: `${cap(P.hobby)}! You should try it.`, gruff: `${cap(P.hobby)}. Passes the time.` }[toneOf(r)], note: `Enjoys ${P.hobby}` }), true],
  ['food', '"Favourite food?"', (r, P) => ({ line: { shy: `${cap(P.food)}... when I can get it.`, bold: `${cap(P.food)}, no question. I'd fight someone for it.`, gruff: `${cap(P.food)}.` }[toneOf(r)], note: `Loves ${P.food}` })],
  ['dislike', '"Anything you can\'t stand?"', (r, P) => ({ line: { shy: `${cap(P.dislike)}. Sorry. That's silly.`, bold: `Oh, ${P.dislike}. Don't get me started.`, gruff: `${cap(P.dislike)}.` }[toneOf(r)], note: `Can't stand ${P.dislike}` })],
  ['haunt', '"Where can I usually find you?"', (r, P) => {
    const where = `${placeName(P.haunt.place)} ${timeWord[P.haunt.time]}`;
    return { line: { shy: `Usually ${where}. If it's not raining.`, bold: `${cap(where)}! Come and say hi.`, gruff: `${cap(where)}, mostly.` }[toneOf(r)], note: `Usually at ${where}` };
  }, true],
  ['ties', '"Who do you know in here?"', (r, P) => {
    if (!P.ties.length) return { line: { shy: "Nobody, really. Just you, I suppose.", bold: "Everyone and no one! Haven't made real friends yet.", gruff: "Nobody worth mentioning." }[toneOf(r)], note: 'Knows nobody well yet' };
    const bits = P.ties.map((t) => t.kind === 'sameDay' ? `${t.name} came through the gate the same day I did` : t.kind === 'friend' ? `${t.name}'s a good friend` : `I can't stand ${t.name}`);
    const line = bits.length > 1 ? `${cap(bits.slice(0, -1).join(', '))}, and ${bits[bits.length - 1]}.` : `${cap(bits[0])}.`;
    return { line, note: 'Knows: ' + P.ties.map((t) => `${t.name} (${{ sameDay: 'arrived together', friend: 'friend', grudge: 'dislikes' }[t.kind]})`).join(', ') };
  }, true],
];
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const REFUSE = { shy: ["I'd... rather not say. Sorry.", "That's private."], bold: ["Ha. Nice try.", "Buy me a drink first."], gruff: ["Why would I tell you?", "Not your business."] };

// Ask one question. Returns { line, note, refused }; notes are remembered on the resident.
export function askAbout(r, key, residents) {
  const q = QUESTIONS.find((x) => x[0] === key);
  if (!q) return null;
  if (q[3] && bandOf(r) === 'cold') return { line: pick(REFUSE[toneOf(r)]), refused: true };
  const res = q[2](r, profileOf(r, residents));
  if (res.note) { r.known = r.known || {}; r.known[key] = res.note; }
  return res;
}

// what the officer has learned so far, for the conversation window
export function knownHTML(r) {
  const k = r.known || {};
  const order = QUESTIONS.map((q) => q[0]).filter((x) => k[x]);
  if (!order.length) return '';
  return `<details style="margin:4px 0"><summary class="muted">What you know about ${r.spec.card.first}</summary><ul style="margin:4px 0 0 16px;padding:0">${order.map((x) => `<li>${escapeHTML(k[x])}</li>`).join('')}</ul></details>`;
}
const escapeHTML = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
