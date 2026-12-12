// What a visitor says when the officer holds up something found in their belongings: the item's
// own story (objects.js claims plus a few more), how they feel about it being found (a weapon or
// a drug makes people defensive, a keepsake makes them anxious) and their temperament. Built
// fresh each time from grammar, never the same words twice in a row.
import { expand, tidy, freshest, tableWords } from './grammar.js';
import { TONE } from '../data.js';

const T = (...v) => (c) => v.includes(c.tone);
const has = (k) => (c) => !!c[k];
const not = (f) => (c) => !f(c);
const and = (...fs) => (c) => fs.every((f) => f(c));
const eq = (k, ...v) => (c) => v.includes(c[k]);

// more of each item's own story, in different words
const EXTRA = {
  knife: '[I gut fish with it|It cuts rope, bread, whatever|You can\'t get far without a knife out there]',
  pistol: '[There\'s no bullets in it|It\'s for scaring things off|Raiders don\'t stop for a stern word]',
  knuckles: '[It\'s more of a souvenir|I\'ve never even worn it|A friend gave it to me as a joke]',
  shiv: '[I forgot it was in there|It was a tent peg, once|It\'s just a sharp bit of metal]',
  razor: '[It\'s for shaving|My grandfather shaved with it|Look at this stubble. I need it]',
  wire: '[It\'s for snares|Rabbit snares|Fishing line, that\'s all]',
  flaregun: '[It only fires flares|It\'s for signalling|You can\'t hurt anyone with it]',
  lighter: '[Fire is life out there|It\'s just a lighter|It lights first time, every time]',
  harmonica: '[I play it at night|It keeps the quiet away|Want to hear a song?]',
  watch: '[It stopped years ago|It was a wedding gift|I keep it anyway]',
  vial: '[It\'s a remedy, that\'s all|The glow is normal, I think|A trader swore it was medicine]',
  powder: '[It\'s for cooking|Spice, from the south|For headaches. You mix it in water]',
  pills: '[My nerves are bad|They help me sleep|A doctor gave them to me. Years ago]',
  syringe: '[It\'s my medicine|I need it, I swear|Please, it\'s for my condition]',
  keys: '[They don\'t open anything any more|My old front door|I can\'t throw them away]',
  photo: '[That\'s my family|We had that taken before the war|It\'s the only picture I have]',
  ration: '[That\'s my food for tomorrow|I was saving it|It\'s just a ration bar]',
  can: '[It\'s just beans|Dinner, if I\'m lucky|I was saving it for a bad day]',
  coins: '[Everything I own|Trade money|It\'s not much]',
  compass: '[It got me here|It was my father\'s|It always points home. Well, north]',
  tablets: '[For the water. It says so right there|Water tablets|You can\'t drink anything out there without them]',
  bandage: '[First aid|Just bandages|For cuts and blisters]',
  toy: '[It was my son\'s|It\'s for luck|It belonged to a little one]',
  letter: '[It\'s from my sister|It\'s private|Please don\'t read it]',
  tincture: '[Herbs, for sleep|My mother made it|It\'s a home remedy]',
  mushrooms: '[For soup|They\'re the safe kind|I picked them myself]',
  spores: '[I was paid to carry it|I don\'t know what it is|It\'s just mould]',
  book: '[I\'ve read it eleven times|Something to read|It keeps me sane]',
  cigarettes: '[Better than money out there|I\'m trying to quit|For trading]',
  lipstick: '[A little dignity|Is that not allowed?|It makes me feel like myself]',
  comb: '[It\'s a comb|For my hair|Just a comb]',
  map: '[Safe routes|How I found this place|It took me years to draw]',
  seeds: '[Tomatoes, for a garden one day|For when things are better|Seeds, to plant]',
  beads: '[They\'re all I have left of my faith|I hold them when I\'m scared|For praying]',
  ring: '[It doesn\'t fit any more, I lost weight|Please don\'t take it|My wedding ring]',
  dogtags: '[They were my brother\'s|From the old army|I keep them close]',
  batteries: '[For my radio|Trade goods|They\'re still good]',
  spoon: '[For eating|My only cutlery|It\'s a spoon. What else?]',
};
const GENERIC = {
  weapon: '[It\'s for protection|For the road|For rabbits, mostly|I need it out there]',
  substance: '[It\'s medicine|A trader gave it to me|It helps me sleep|I don\'t really know what it is]',
  benign: '[It\'s just mine|Just something I carry|I\'ve had it for years|It\'s nothing special]',
};
const G = {
  core: [{ t: '{own}', if: has('own'), w: 3 }, { t: '{extra}.', if: has('extra'), w: 3 }, { t: '{generic}.' }],
  lead: [
    { t: '[I-it\'s nothing bad.|Um...|P-please, I can explain.]', if: and(T('shy'), has('bad')) },
    { t: '[Oh, come on.|Okay, okay.|Relax!]', if: and(T('bold'), has('bad')) },
    { t: '[What, that?|So?|And?]', if: and(T('gruff'), has('bad')) },
    { t: '[Oh...|Um,|Careful, please.]', if: and(T('shy'), not(has('bad'))) },
    { t: '[Ha, that!|Oh, that.|Go on, have a look.]', if: and(T('bold'), not(has('bad'))) },
    { t: '[It\'s nothing.|Mine.|Why?]', if: and(T('gruff'), not(has('bad'))) },
  ],
  tail: [
    { t: '[Everyone has one out there.|You\'d carry one too.|I\'ve never used it on anyone.|It stays in the bag, I swear.]', if: eq('kind', 'weapon') },
    { t: '[I swear.|Honestly.|I didn\'t know it was a problem.|Is that against the rules?]', if: eq('kind', 'substance') },
    { t: '[Please be careful with it.|It\'s not worth anything to anyone but me.|Can I have it back?|It\'s nothing, really.]', if: eq('kind', 'benign') },
  ],
  claim: [
    { t: '{core}', w: 3 },
    { t: '{lead} {core}', w: 2 },
    { t: '{core} {tail}', w: 2 },
    { t: '[That?|The {thing}?|Oh, the {thing}.] {core}', w: 1.5 },
  ],
};

export function claimLine(id, def, run) {
  const spec = run?.spec || {};
  const kind = GENERIC[def.kind] ? def.kind : 'benign';
  const ctx = {
    tone: TONE[spec.personality] || 'shy', kind, bad: !!def.bad, thing: String(def.label || 'that').replace(/\s*\(.*\)/, '').toLowerCase(),
    extra: EXTRA[id] || null, generic: GENERIC[kind],
  };
  const make = () => {
    const own = def.claim?.length && Math.random() < 0.35 ? def.claim[Math.floor(Math.random() * def.claim.length)] : null;
    return tidy(expand('{claim}', G, { ...ctx, own }));
  };
  return freshest(make, (run ? (run.saidLog ||= []) : []));
}

export const claimWords = () => tableWords(G, EXTRA, GENERIC);
