// Underwear on show in the Haven: residents who lost or burned clothes at the checkpoint (and
// everyone in the bathhouse) walk around with their underwear plainly visible. They know it, the
// people around them know it, and so does the officer.
import { clamp, sexed } from '../util.js';
import { toneOf } from './talk.js';
import { PERSONALITIES } from '../personality.js';
import { fresh } from '../speech/fresh.js';

const pick = fresh; // the line heard least recently (speech/fresh.js)
const SHAME = { plain: 0.35, sporty: 0.35, elegant: 0.45, cute: 0.6, silly: 0.7, sexy: 0.75, embarrassing: 0.95 };

// which parts are on show, given what is visibly worn right now
export function exposureOf(r, ch, bathing) {
  const worn = [...ch.items.values()].filter((it) => !['underwear', 'fixed'].includes(it.category) && !bathing && r.wearing.includes(it.id));
  const female = r.spec.sex !== 'male';
  const bottom = !worn.some((it) => ['bottom', 'onepiece'].includes(it.category));
  const bra = female && !!r.spec.underwear?.bra && !worn.some((it) => ['top', 'outer', 'onepiece'].includes(it.category));
  const parts = [bottom && 'bottom', bra && 'bra'].filter(Boolean);
  return parts.length ? { bottom, bra, parts, bath: !!bathing, female } : null;
}

// how much it bothers them (0..1): their underwear, their nature, the setting, and how well they know you
export function shameOf(r, ex) {
  const uf = r.todayFeel || r.spec.uwFeel;
  const feel = Math.max(...ex.parts.map((p) => SHAME[uf?.[p]?.own] ?? 0.45));
  const tone = toneOf(r);
  const k = tone === 'shy' ? 1.25 : tone === 'bold' ? 0.5 : 0.75;
  const P = PERSONALITIES[r.spec.personality] || {};
  let s = feel * k * (P.shy || 1);
  if (ex.bath) s *= 0.4; // everyone here is the same
  if (ex.parts.length === 2) s *= 1.15;
  if (r.romance === 'together') s *= 0.5;
  else s -= (r.affection || 0) * 0.008; // easier in front of someone you know
  return clamp(s, 0, 1);
}

// the moment the officer walks up to them
const NOTICED = {
  hi: {
    shy: ["Oh no... please don't look at me like this.", "I— I don't have anything else to wear. I'm sorry.", "*tries to cover up* H-hello..."],
    bold: ["Yes, I know. I'm in my underwear. Eyes up, please.", "Don't. Just... don't say anything."],
    gruff: ["Not a word about it.", "Eyes on my face, officer."],
  },
  lo: {
    shy: ["Um... sorry about how I'm dressed.", "I know how this looks..."],
    bold: ["Excuse the outfit. Or lack of one!", "Ha. Not my usual look, I promise."],
    gruff: ["Yeah. Underwear. Got a problem?", "It's what I've got."],
  },
  flirt: { bold: ["Like what you see, officer?", "Enjoying the view? I'm not complaining."], shy: ["You... can look. A little.", "I don't mind if it's you..."], gruff: ["Look all you like. I'm not shy."] },
  bath: { shy: ["Oh! You're... here. Um. Hi.", "*sinks a little lower* H-hello."], bold: ["Officer! Come for a soak?", "Don't mind the state of me. Bathhouse rules!"], gruff: ["Officer. Bit overdressed for in here.", "Hm. You."] },
};
// when they catch the officer looking where they shouldn't
const CAUGHT = {
  shy: ["Please... stop looking there.", "*covers up* I can see where you're looking...", "You're staring. Please don't."],
  bold: ["Hey! Eyes up here.", "My face is up here, officer.", "Seriously? I can see you looking."],
  gruff: ["Keep staring and see what happens.", "Eyes. Up.", "I know where you're looking."],
};
const CAUGHT_FLIRT = ["Hmm? See something you like?", "Ha! I knew you'd look eventually.", "Go on. I'll pretend I didn't notice."];
// a polite word about it
const POLITE = {
  hi: { shy: ["Th-thank you... that helps. A little.", "You're kind. Everyone else just stares."], bold: ["Appreciated. Really.", "Thanks. Most people aren't that decent."], gruff: ["...Good.", "Hm. Thanks."] },
  lo: { shy: ["It's okay... I'm getting used to it.", "Thank you."], bold: ["Ha, don't worry about it.", "Look, it's fine. Really."], gruff: ["Don't make a thing of it.", "Fine."] },
};
// what other residents say about someone going about in their underwear
const ABOUT = {
  shy: ["Poor {name}... still in {their} underwear. I don't know where to look.", "I feel bad for {name}. Everyone stares when {they} walks past."],
  bold: ["Did you see {name}? Walking around in {their} smalls! Someone should buy {them} some clothes.", "{name}'s still in {their} underwear. Brave, honestly. I'd die."],
  gruff: ["{name} needs clothes. People talk.", "Somebody get {name} some trousers before the guards do."],
};
// what the officer is thinking
const NOTE = {
  bottom: ["{name} is out here in just {their} underwear. You keep your eyes on {their} face.", "{name} has nothing on below the waist but underwear. You try not to make it obvious that you noticed."],
  bra: ["{name} has nothing on up top but a bra. You keep your eyes up.", "{name} is down to a bra. You try not to stare."],
  both: ["{name} is in nothing but underwear. You make a point of looking {them} in the eye.", "{name} is standing there in just underwear. You can tell {they} knows exactly how it looks."],
  bath: ["Everyone in the bathhouse is down to their underwear. You're the only one still dressed, and they notice.", "It's a bathhouse: underwear and steam. You keep your eyes up."],
};

const flirty = (r, ex) => toneOf(r) === 'bold' && ['sexy', 'cute', 'elegant'].includes((r.todayFeel || r.spec.uwFeel)?.[ex.parts[0]]?.own) && (r.affection || 0) >= 4;
export const isFlirty = flirty;

export function noticedLine(r, ex, shame) {
  const t = toneOf(r);
  if (ex.bath) return pick(NOTICED.bath[t]);
  if (flirty(r, ex) || (r.romance === 'together' && Math.random() < 0.5)) return pick(NOTICED.flirt[t] || NOTICED.flirt.bold);
  return pick(NOTICED[shame > 0.5 ? 'hi' : 'lo'][t]);
}
export function caughtLine(r, ex) { return flirty(r, ex) || r.romance === 'together' ? pick(CAUGHT_FLIRT) : pick(CAUGHT[toneOf(r)]); }
export function politeLine(r, shame) { return pick(POLITE[shame > 0.5 ? 'hi' : 'lo'][toneOf(r)]); }
export function aboutLine(r, name, sex) { return sexed(pick(ABOUT[toneOf(r)]).replace(/\{name\}/g, name), sex); }
export function officerNote(name, ex, sex) {
  if (ex.bath) return pick(NOTE.bath);
  return sexed(pick(NOTE[ex.parts.length === 2 ? 'both' : ex.parts[0]]).replace(/\{name\}/g, name), sex);
}
