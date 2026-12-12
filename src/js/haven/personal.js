// Getting to know a resident: where they're from, what they did before, family, what they
// like and dislike, where they spend their time and who they know in the Haven. Everything is
// derived from the resident (so it never changes between days off); what the officer has
// learned is kept on the resident (r.known) and shown in the conversation window.
import { RNG } from '../util.js';
import { LOCATIONS } from './locations.js';
import { favouriteHaunt } from './residents.js';
import { toneOf, bandOf } from './talk.js';
import { expand, tidy, freshest } from '../speech/grammar.js';
import { purposeLine } from '../speech/gate.js';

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
  { k: 'parents', t: "Nobody now. My parents didn't make it through the bad winter." },
  { k: 'sick', t: 'I had a {rel}. A sickness went through {place} last spring. My {rel} died in my arms.' },
  { k: 'road', t: "My {par} was killed on the road here. We had to leave them by the roadside. I didn't even get to say goodbye." },
  { k: 'kids', t: 'A little one, staying with my aunt in {place} until I can bring them here.' },
  { k: 'alone', t: "Just me. It's always been just me." },
  { k: 'parent', t: 'My {par} is still in {place}. Too stubborn to leave.' },
  { k: 'partner', t: 'There was someone, once. In {place}. That ended when the road did.' },
];
const ORIGIN_MEM = ['we had a market every week', 'there was a river you could swim in', 'the wind never stopped', 'everyone knew everyone', 'the water tasted of iron', 'the old church bell still rang', 'we grew the best apples for miles', 'the nights were so quiet'];
const OTHER_PLACES = ['Rustwater', 'Saltmarsh', 'Fort Kettle', 'Hollow Creek', 'Ironbridge', 'Millbrook', 'Lantern Point', 'Thornfield', 'Northgate'];

// the stable facts about a resident
export function profileOf(r, residents = []) {
  const s = r.spec, rng = new RNG(((s.seed || 1) ^ 0x2b1f) >>> 0);
  const pers = s.personality;
  const hobby = rng.chance(0.45) && HOBBIES[pers] ? rng.pick(HOBBIES[pers]) : rng.pick(HOBBIES.any);
  const food = rng.pick(FOODS), dislike = rng.pick(DISLIKES);
  const fam = rng.pick(FAMILY);
  const rel = rng.pick(['brother', 'sister', 'cousin']), par = rng.pick(['mother', 'father', 'grandmother']), place = rng.pick(OTHER_PLACES);
  const family = fam.t.replaceAll('{rel}', rel).replace('{par}', par).replace('{place}', place);
  const originMem = rng.pick(ORIGIN_MEM);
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
    fk: fam.k, rel, par, place, originMem,
  };
}

const placeName = (id) => (LOCATIONS[id]?.name || id).replace(/^The /, 'the ');
const timeWord = { morning: 'in the mornings', afternoon: 'in the afternoons', evening: 'in the evenings', night: 'late at night' };

// Questions the officer can ask: [key, label, answer(r, P) -> { line, note }]. `private`
// questions are refused by residents who dislike the officer.
// Each answer is built from the resident's facts in their own way of talking, and never the
// same words twice in a row (speech/grammar.js); the notes keep the plain facts.
const T = (...v) => (c) => v.includes(c.tone);
const eq = (k, ...v) => (c) => v.includes(c[k]);
const PG = {
  lead: [{ t: '[Um, |Oh... |Well... |Me? |]', if: T('shy') }, { t: '[Oh, |Ha! |Well, |Easy. |]', if: T('bold') }, { t: '[|Hm. |Why? |Fine. ]', if: T('gruff') }],
  qOrigin: [
    { t: '{lead}{origin}. [It was a nice place, once|There\'s not much left of it|I miss it, sometimes|You won\'t have heard of it|{originMem}].' },
    { t: '{lead}[I\'m from|Grew up in|Born and raised in|Came here from] {origin}. [{originMem}|Long way from here|Feels like another life].' },
    { t: '{origin}! [Ever been? Don\'t bother, there\'s nothing left.|Best sunsets anywhere, before.|Loud, dusty, home.|Proud of it, too.]', if: T('bold') },
    { t: '{origin}. [Why?|Don\'t miss it.|Gone now, mostly.|That\'s all there is to say.]', if: T('gruff') },
  ],
  qJob: [
    { t: '{lead}[I was a|I worked as a|Used to be a|Trained as a] {job}. [I\'d like to be one again, if they need one here|Not much call for it now|Good at it, too|Seems a long time ago].' },
    { t: '{job}! [A good one, too. Ask anyone.|Best in {origin}.|Still am, really.]', if: T('bold') },
    { t: '{job}. [Still am, if anyone asks.|Why, need one?|Not that it matters now.]', if: T('gruff') },
    { t: '[Um, |]{job}, back in {origin}. [Is that... useful here?|I hope I can do it again.]', if: T('shy') },
  ],
  famA: [
    { t: '[I\'ve a {rel} out in {place}|There\'s my {rel}, in {place}|Just my {rel}, out in {place}]', if: eq('fk', 'sibling') },
    { t: '[Nobody now|Not any more|No one, now]', if: eq('fk', 'parents') },
    { t: '[I had a {rel}|There was my {rel}]', if: eq('fk', 'sick') },
    { t: '[My {par} was killed on the road here|We lost my {par} on the way|My {par} didn\'t make it here]', if: eq('fk', 'road') },
    { t: '[A little one|My child], [staying with my aunt in {place}|with my aunt back in {place}]', if: eq('fk', 'kids') },
    { t: '[Just me|Only me|Nobody]', if: eq('fk', 'alone') },
    { t: '[My {par} is still in {place}|My {par}\'s back in {place}]', if: eq('fk', 'parent') },
    { t: '[There was someone, once|I had someone]. [In {place}|Back in {place}]', if: eq('fk', 'partner') },
  ],
  famB: [
    { t: '[We write when the couriers run|I get a letter now and then|I worry about them]', if: eq('fk', 'sibling') },
    { t: '[My parents didn\'t make it through the bad winter|The bad winter took my parents|I lost both my parents the same winter]', if: eq('fk', 'parents') },
    { t: '[A sickness went through {place} last spring|The fever came to {place}]. [My {rel} died in my arms|I held {relThem} till the end]', if: eq('fk', 'sick') },
    { t: '[We had to leave {parThem} by the roadside|There wasn\'t time to bury {parThem} properly|I didn\'t even get to say goodbye]', if: eq('fk', 'road') },
    { t: '[Until I can bring them here|I\'ll send for them once I\'m settled|I miss them every day]', if: eq('fk', 'kids') },
    { t: '[It\'s always been just me|Always has been|I\'m used to it]', if: eq('fk', 'alone') },
    { t: '[Too stubborn to leave|Won\'t budge, no matter what I say|Says the Haven is for young people]', if: eq('fk', 'parent') },
    { t: '[That ended when the road did|We went different ways|Don\'t ask]', if: eq('fk', 'partner') },
  ],
  qFamily: [{ t: '{famA}. {famB}.', w: 3 }, { t: '[Family?|Hm.|Ah.] {famA}. {famB}.' }, { t: '{famA}.', if: T('gruff') }, { t: '{famA}... {famB}.', if: T('shy') }],
  qLikes: [
    { t: '{lead}{hobby}. [Is that strange?|Passes the time.|Keeps me sane.|It\'s something, anyway.]' },
    { t: '[Mostly|These days, mostly|Honestly?] {hobby}. [You should try it!|Come join me sometime.|Don\'t laugh.]' },
    { t: '{hobby}! [You should try it.|Best part of my day.|I could do it all day.]', if: T('bold') },
    { t: '{hobby}. [Passes the time.|That\'s it.|Nothing exciting.]', if: T('gruff') },
  ],
  qFood: [
    { t: '{lead}{food}[, when I can get {foodIt}|, if the canteen has any|]. [Tastes like home|Don\'t tell the cooks|I\'d trade a lot for some right now].' },
    { t: '{food}, no question. [I\'d fight someone for it.|Nothing comes close.]', if: T('bold') },
    { t: '{food}.', if: T('gruff') },
    { t: '[Has to be|Probably|Oh, that\'s easy:] {food}. [My {par} used to make {foodIt}|We had {foodIt} every feast day back in {origin}|Simple, but nothing beats {foodIt}].' },
  ],
  qDislike: [
    { t: '{lead}{dislike}. [Sorry. That\'s silly.|Always have.|Don\'t ask me why.]' },
    { t: 'Oh, {dislike}. [Don\'t get me started.|Can\'t stand it.|Ugh.]', if: T('bold') },
    { t: '{dislike}. [And people asking questions.|Next.|That\'s one.]', if: T('gruff') },
    { t: '[Hm.|Let me think.] {dislike}, [definitely|for sure|I suppose].' },
  ],
  qHaunt: [
    { t: '{lead}[Usually|Mostly|Most days] {where}. [If it\'s not raining.|Come and say hi.|It\'s quiet there.|I like it there.]' },
    { t: '{where}! [Come and say hi.|You can\'t miss me.|Bring snacks.]', if: T('bold') },
    { t: '{where}, mostly. [Don\'t make a habit of it.|If I\'m not working.]', if: T('gruff') },
    { t: '[Try|You\'ll find me at|Look for me at] {where}.' },
  ],
  sameDay: ['[{name} came through the gate the same day I did|{name} and I arrived together|I came in with {name}, same day]'],
  friend: ['[{name}\'s a good friend|{name} and I get on|I\'m close with {name}|{name} and I look out for each other]'],
  grudge: ['[I can\'t stand {name}|{name} gets on my nerves|Don\'t mention {name} to me|{name} and I don\'t talk]'],
  qNoTies: [
    { t: '[Nobody, really|Not many yet]. [Just you, I suppose|Give it time|I keep to myself].', if: T('shy') },
    { t: '[Everyone and no one!|Everyone, sort of!] [Haven\'t made real friends yet.|Working on it!]', if: T('bold') },
    { t: '[Nobody worth mentioning.|Nobody.|Why, who do you know?]', if: T('gruff') },
  ],
  qRefuse: [
    { t: '[I\'d... rather not say|That\'s private|Maybe another time|Can we talk about something else]...', if: T('shy') },
    { t: '[Ha. Nice try.|Buy me a drink first.|Wouldn\'t you like to know!|Not today!]', if: T('bold') },
    { t: '[Why would I tell you?|Not your business.|No.|Ask someone else.]', if: T('gruff') },
  ],
};
const them = (w) => (/sister|mother|grandmother/.test(w) ? 'her' : /brother|father/.test(w) ? 'him' : 'them');
const say = (r, rule, P, extra = {}) => freshest(() => tidy(expand(`{${rule}}`, PG, { tone: toneOf(r), ...P, relThem: them(P.rel), parThem: them(P.par), foodIt: /s$/.test(P.food) ? 'them' : 'it', ...extra })), (r.saidLog ||= []));

// Questions the officer can ask: [key, label, answer(r, P) -> { line, note }]. `private`
// questions are refused by residents who dislike the officer.
export const QUESTIONS = [
  ['origin', '"Where are you from?"', (r, P) => ({ line: say(r, 'qOrigin', P), note: `From ${P.origin}` })],
  ['job', '"What did you do before all this?"', (r, P) => ({ line: say(r, 'qJob', P), note: `Was a ${P.job}` })],
  ['why', '"What brought you to the Haven?"', (r, P) => ({ line: (P.purpose && purposeLine(r.spec, (r.saidLog ||= []))) || say(r, 'qRefuse', P), note: P.purpose ? `Came because: "${P.purpose}"` : null })],
  ['family', '"Do you have family?"', (r, P) => ({ line: say(r, 'qFamily', P), note: `Family: ${P.family.replace(/^([A-Z])/, (c) => c.toLowerCase())}` }), true],
  ['likes', '"What do you do for fun around here?"', (r, P) => ({ line: say(r, 'qLikes', P), note: `Enjoys ${P.hobby}` }), true],
  ['food', '"Favourite food?"', (r, P) => ({ line: say(r, 'qFood', P), note: `Loves ${P.food}` })],
  ['dislike', '"Anything you can\'t stand?"', (r, P) => ({ line: say(r, 'qDislike', P), note: `Can't stand ${P.dislike}` })],
  ['haunt', '"Where can I usually find you?"', (r, P) => {
    const where = `${placeName(P.haunt.place)} ${timeWord[P.haunt.time]}`;
    return { line: say(r, 'qHaunt', P, { where }), note: `Usually at ${where}` };
  }, true],
  ['ties', '"Who do you know in here?"', (r, P) => {
    if (!P.ties.length) return { line: say(r, 'qNoTies', P), note: 'Knows nobody well yet' };
    const line = freshest(() => {
      const bits = P.ties.map((t) => expand(`{${t.kind}}`, PG, { name: t.name }));
      return tidy(bits.length > 1 ? `${bits.slice(0, -1).join(', ')}, and ${bits[bits.length - 1]}.` : `${bits[0]}.`);
    }, (r.saidLog ||= []));
    return { line, note: 'Knows: ' + P.ties.map((t) => `${t.name} (${{ sameDay: 'arrived together', friend: 'friend', grudge: 'dislikes' }[t.kind]})`).join(', ') };
  }, true],
];
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Ask one question. Returns { line, note, refused }; notes are remembered on the resident.
export function askAbout(r, key, residents) {
  const q = QUESTIONS.find((x) => x[0] === key);
  if (!q) return null;
  if (q[3] && bandOf(r) === 'cold') return { line: say(r, 'qRefuse', profileOf(r, residents)), refused: true };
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
