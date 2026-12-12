// The Haven tailor: replacement clothes, made to measure in another fabric or colour.
// What a resident thinks of a choice depends on their personality and a favourite colour of their own.
import { RNG } from '../util.js';
import { FABRICS } from '../vrm/materials.js';
import { toneOf } from './talk.js';
import { fresh } from '../speech/fresh.js';

export const FABRIC_NAME = Object.fromEntries(FABRICS.map(([k, v]) => [k, v.replace(/\s*\(.*\)/, '')]));

// fabrics the tailor can make each kind of garment in
const BY_CATEGORY = {
  top: ['cotton', 'knit', 'denim', 'silk', 'sheerThick', 'sheer', 'leather', 'latex'],
  bottom: ['cotton', 'knit', 'denim', 'silk', 'sheerThick', 'sheer', 'leather', 'latex'],
  onepiece: ['cotton', 'knit', 'denim', 'silk', 'sheerThick', 'sheer', 'leather', 'latex'],
  outer: ['cotton', 'knit', 'denim', 'silk', 'leather', 'latex', 'rubber', 'plastic'],
  shoes: ['leather', 'denim', 'rubber', 'plastic', 'latex', 'cotton'],
  socks: ['cotton', 'knit', 'silk', 'sheerThick', 'sheer', 'latex'],
  gloves: ['cotton', 'knit', 'leather', 'latex', 'rubber'],
  hat: ['cotton', 'knit', 'denim', 'leather', 'plastic', 'silk'],
  accessory: ['cotton', 'leather', 'silk', 'plastic', 'metal', 'tinted', 'crystal', 'glowcrystal', 'opal'],
};
export const fabricsFor = (category, current) => {
  const l = (BY_CATEGORY[category] || BY_CATEGORY.top).slice();
  if (current && !l.includes(current)) l.unshift(current);
  return l;
};

const BASE = { top: 14, bottom: 14, onepiece: 22, outer: 26, shoes: 17, socks: 4, gloves: 6, hat: 8, accessory: 7 };
const MULT = { cotton: 1, knit: 1.2, denim: 1.1, silk: 1.6, sheer: 1.3, leather: 1.9, latex: 1.8, rubber: 1.2, plastic: 0.9, metal: 2.1, glass: 1.7, sheerThick: 1.35, tinted: 1.8, crystal: 2.5, glowcrystal: 2.9, opal: 2.7 };
export const priceOf = (category, fabric, colored) => Math.round((BASE[category] || 25) * (MULT[fabric] || 1) + (colored ? 2 : 0));

// colour groups on the tailor's shelves (sRGB)
export const COLORS = [
  ['Charcoal', [0.2, 0.2, 0.22]], ['Black', [0.06, 0.06, 0.07]], ['White', [0.94, 0.94, 0.92]], ['Cream', [0.9, 0.85, 0.74]],
  ['Sand', [0.74, 0.64, 0.5]], ['Rust', [0.62, 0.3, 0.16]], ['Crimson', [0.62, 0.1, 0.13]], ['Blush pink', [0.93, 0.62, 0.67]],
  ['Plum', [0.42, 0.18, 0.4]], ['Lavender', [0.68, 0.6, 0.85]], ['Navy', [0.12, 0.16, 0.32]], ['Sky blue', [0.52, 0.7, 0.88]],
  ['Teal', [0.1, 0.45, 0.46]], ['Forest', [0.16, 0.33, 0.18]], ['Olive', [0.42, 0.42, 0.2]], ['Mustard', [0.82, 0.62, 0.16]],
];
const hueOf = ([r, g, b]) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.08) return null; // greys have no hue
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return ((h * 60) + 360) % 360;
};

// a resident's taste: a favourite colour, fabrics they love or can't stand
export function tasteOf(r) {
  const rng = new RNG((r.spec.seed ^ 0x7a110) >>> 0);
  const tone = toneOf(r);
  const fav = rng.pick(COLORS);
  const love = { shy: ['knit', 'cotton', 'silk'], bold: ['silk', 'leather', 'latex', 'denim'], gruff: ['denim', 'leather', 'knit'] }[tone];
  const hate = { shy: ['latex', 'leather', 'rubber'], bold: ['plastic'], gruff: ['silk', 'sheer', 'latex'] }[tone];
  return { fav: fav[0], favRGB: fav[1], loves: rng.shuffle(love).slice(0, 2), hates: hate, tone };
}

const pick = fresh; // the line heard least recently (speech/fresh.js)
const LINES = {
  sheer: {
    shy: ["Th-that's see-through! Everyone would see... no, no, please!", "I can see my— officer! Not that one!"],
    bold: ["Ooh, daring. You want everyone to see, huh?", "Well! That leaves nothing to the imagination."],
    gruff: ["You can see right through it. No.", "I'm not wearing a window."],
  },
  hate: {
    shy: ["Um... it's a bit... much, for me.", "I don't think that's really me..."],
    bold: ["Hmm, nah. Not my style.", "Really? That? Next."],
    gruff: ["No.", "Not a chance."],
  },
  love: {
    shy: ["Oh... oh, that's really nice.", "I like that one. A lot."],
    bold: ["Now we're talking!", "Oh yes. That's the one."],
    gruff: ["...That's good, actually.", "Hm. I like that."],
  },
  fav: {
    shy: ["That's my favourite colour... how did you know?", "Oh! I love that colour."],
    bold: ["My colour! You have a good eye.", "Yes! That colour's always been mine."],
    gruff: ["Huh. My colour.", "...Always liked that colour."],
  },
  original: {
    shy: ["Just like the one I had... thank you.", "It looks just like my old one."],
    bold: ["Just like my old one! Perfect.", "Back to normal. I like it."],
    gruff: ["Same as before. Good.", "Like the old one. Fine."],
  },
  meh: {
    shy: ["It's... fine.", "Mm. Okay."],
    bold: ["Not bad!", "Sure, why not."],
    gruff: ["Fine.", "It'll do."],
  },
};

// how much they like a choice: score (-3..3), a line, and whether it makes them blush
export function judge(r, taste, category, fabric, origFabric, color) {
  const t = taste.tone;
  const exposing = ['top', 'bottom', 'onepiece'].includes(category);
  if (fabric === 'sheer' && exposing) return { score: t === 'bold' && r.spec.personality !== 'proud' ? 0 : -3, line: pick(LINES.sheer[t]), blush: t === 'bold' ? 0.8 : 1.4 };
  let score = 0, key = 'meh';
  if (taste.hates.includes(fabric)) { score -= 2; key = 'hate'; }
  else if (taste.loves.includes(fabric)) { score += 1.5; key = 'love'; }
  if (color) {
    const h1 = hueOf(color), h2 = hueOf(taste.favRGB);
    const near = h1 == null || h2 == null ? Math.abs(color[0] + color[1] + color[2] - taste.favRGB[0] - taste.favRGB[1] - taste.favRGB[2]) < 0.4 : Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2)) < 28;
    if (near) { score += 1.5; if (key !== 'hate') key = 'fav'; }
  } else if (fabric === origFabric && key === 'meh') { score += 1; key = 'original'; }
  const blush = (fabric === 'latex' || fabric === 'leather') && exposing && t === 'shy' ? 0.8 : key === 'love' || key === 'fav' ? 0.35 : 0;
  return { score: Math.max(-3, Math.min(3, score)), line: pick(LINES[key][t]), blush };
}

export const THANKS = {
  shy: ["You... you really bought this for me? Thank you. I mean it.", "I don't know what to say... thank you so much."],
  bold: ["You're the best, officer! I owe you one.", "Look at me! Thank you, really."],
  gruff: ["...Thanks. Didn't have to do that.", "I won't forget this."],
};
export const GRUDGING = {
  shy: ["Th-thank you... I suppose I'll wear it.", "It's... something to wear. Thank you."],
  bold: ["Well... it's free, I guess. Thanks.", "Not what I'd have picked, but thanks."],
  gruff: ["Hmph. Better than nothing.", "...Fine. Thanks."],
};
