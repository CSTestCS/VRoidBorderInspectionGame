// Spending time with a resident: a few rounds of conversation where what you say matters.
// Each resident likes some ways of talking (kind, funny, serious, flirty) more than others,
// by personality, by how close you already are, and by a leaning of their own.
import { RNG } from '../util.js';
import { toneOf } from './talk.js';

// how close a resident feels to the officer
export const TIERS = [
  { min: -999, name: 'Wary', hearts: 0 },
  { min: 0, name: 'Stranger', hearts: 0 },
  { min: 4, name: 'Acquaintance', hearts: 1 },
  { min: 12, name: 'Friend', hearts: 2 },
  { min: 22, name: 'Close friend', hearts: 3 },
  { min: 35, name: 'Smitten', hearts: 4 },
];
export function tierOf(r) {
  if (r.romance === 'together') return { name: 'Sweetheart', hearts: 5, i: 6 };
  const a = r.affection || 0;
  let i = 0;
  TIERS.forEach((t, k) => { if (a >= t.min) i = k; });
  return { ...TIERS[i], i };
}
export const heartsHTML = (r) => { const t = tierOf(r); return `<span style="color:#e86a8a">${'♥'.repeat(t.hearts)}</span><span class="muted">${'♡'.repeat(5 - t.hearts)} ${t.name}</span>`; };

// what kinds of talk land with this resident (−2..+2), given closeness
export function styleTaste(r) {
  const tone = toneOf(r), tier = tierOf(r).i;
  const base = {
    shy: { kind: 2, serious: 1, funny: 1, flirty: tier >= 4 ? 2 : tier >= 3 ? 0 : -1 },
    bold: { kind: 1, serious: 0, funny: 2, flirty: tier >= 2 ? 2 : 0 },
    gruff: { kind: 0, serious: 2, funny: 1, flirty: tier >= 4 ? 1 : -2 },
  }[tone];
  const lean = new RNG((r.spec.seed ^ 0x4a7) >>> 0).pick(['kind', 'serious', 'funny', 'flirty']);
  return { ...base, [lean]: Math.min(2, base[lean] + 1), lean };
}

// conversation topics: what they bring up, and how the officer can answer
const TOPICS = [
  { min: 0, say: "So... what do you do when you're not at the checkpoint?", answers: [
    ['kind', "Honestly? Mostly I wonder how the people I let in are doing. People like you."],
    ['funny', "I practise my stern face in the mirror. Want to see it?"],
    ['serious', "Sleep, mostly. The shifts are long. Days like this are rare."],
    ['flirty', "Lately? Looking forward to running into you."]] },
  { min: 0, say: "What was it like out there, before the walls? For you, I mean.", answers: [
    ['serious', "Hard. I don't talk about it much. I'm glad you made it in."],
    ['kind', "I'd rather hear about you. What was it like for you?"],
    ['funny', "Less paperwork. Slightly more being eaten by things."],
    ['flirty', "Lonely. It's getting better, though."]] },
  { min: 0, say: "Do you think I'll fit in here?", answers: [
    ['kind', "You already do. People here would be lucky to know you."],
    ['serious', "Give it time. Everyone feels like that the first month."],
    ['funny', "You passed my inspection. The rest of the Haven is easy."],
    ['flirty', "You've fit in with me just fine."]] },
  { min: 0, say: "I keep thinking about the day I arrived. Were you nervous too?", answers: [
    ['serious', "Every time. One wrong call and someone gets hurt."],
    ['kind', "Not as nervous as you were. You were very brave."],
    ['funny', "Me? Never. My hands always shake like that."],
    ['flirty', "A little. You were... distracting."]] },
  { min: 4, say: "Can I tell you something silly? I still keep my old ID card under my pillow.", answers: [
    ['kind', "That's not silly. It's who you were. You should keep it."],
    ['funny', "Make sure it's not a forgery. I'll need to inspect it."],
    ['serious', "A lot of people hold onto something. It helps."],
    ['flirty', "I'd keep something of you under my pillow too."]] },
  { min: 4, say: "What's the strangest thing anyone ever tried to bring through the gate?", answers: [
    ['funny', "A live chicken. In a coat. Wearing a hat."],
    ['serious', "Things I can't talk about. Some of it still keeps me up."],
    ['kind', "Honestly, the strangest thing is how much people carry from home. It's sweet."],
    ['flirty', "Nothing as memorable as you."]] },
  { min: 4, say: "I've been learning to cook. Badly. Would you ever try something I made?", answers: [
    ['kind', "I'd love to. Even if it's terrible."],
    ['funny', "I've survived decon chemicals. I can survive your soup."],
    ['serious', "Of course. Cooking for someone is a big thing."],
    ['flirty', "Only if you sit with me while I eat it."]] },
  { min: 12, say: "Do you ever regret anyone you let in? Or kept out?", answers: [
    ['serious', "Yes. Both. You learn to live with it."],
    ['kind', "Not you. Never you."],
    ['funny', "I regret letting in the man with the chicken."],
    ['flirty', "I'd regret it forever if I'd turned you away."]] },
  { min: 12, say: "I had a nightmare about the cure tanks again last night.", answers: [
    ['kind', "I'm sorry. If it helps, you can talk to me about it any time."],
    ['serious', "They're awful. But they work. You're safe now."],
    ['funny', "Next time, dream of me rescuing you. Heroically."],
    ['flirty', "Next time, come find me. Nobody should be alone after that."]] },
  { min: 12, say: "Sometimes I wonder what you think of me. Honestly.", answers: [
    ['kind', "I think you're one of the good ones. I'm glad you're here."],
    ['serious', "I think you're stronger than you give yourself credit for."],
    ['funny', "I think you owe me a drink."],
    ['flirty', "I think about you more than I should."]] },
  { min: 22, say: "I... look forward to your days off. Is that strange?", answers: [
    ['kind', "Not strange at all. I look forward to them because of you."],
    ['serious', "No. It means something. To me, too."],
    ['funny', "Very strange. You should get that checked. By me."],
    ['flirty', "Then I'll have to take more days off."]] },
  { min: 22, say: "If you could leave the gate behind and do anything else... what would it be?", answers: [
    ['serious', "Something quiet. Somewhere with no walls."],
    ['kind', "Something that lets me see people smile, instead of scared."],
    ['funny', "Professional fountain sitter. I'm already training."],
    ['flirty', "Whatever it is, I'd want you there."]] },
];

const REACT = {
  great: {
    shy: ["...! Th-that's... thank you. Really.", "Oh... I wasn't expecting that. I'm glad.", "*smiles down at {their} hands*"],
    bold: ["Ha! I like you more every time.", "Now that's the right answer!", "You always know what to say, huh?"],
    gruff: ["...Yeah. That's good.", "Hm. You get it.", "Didn't think you'd say that. Good."],
  },
  good: {
    shy: ["Mm. That's nice.", "I think so too.", "Okay... yeah."],
    bold: ["Fair enough!", "Ha, alright.", "Sure, sure."],
    gruff: ["Fair.", "Mm.", "I suppose."],
  },
  bad: {
    shy: ["Oh... um. Okay.", "I... don't really know what to say to that.", "...Right."],
    bold: ["Wow. Okay then.", "Smooth. Really smooth.", "Hm. Not your best."],
    gruff: ["...What.", "Don't.", "Huh. No."],
  },
  flirtBad: {
    shy: ["W-what?! Officer, that's... I... no...", "Please don't tease me like that..."],
    bold: ["Easy there, officer.", "Buy me dinner first."],
    gruff: ["Cut that out.", "Not funny."],
  },
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// choose three topics for this outing, mostly ones they haven't raised before
export function pickTopics(r, n = 3) {
  const a = r.affection || 0, seen = new Set(r.topics || []);
  const ok = TOPICS.map((t, i) => ({ t, i })).filter(({ t }) => a >= t.min);
  const fresh = ok.filter(({ i }) => !seen.has(i)), old = ok.filter(({ i }) => seen.has(i));
  const shuffle = (l) => l.map((x) => [Math.random() + (x.t.min > 0 ? -0.3 : 0), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  return [...shuffle(fresh), ...shuffle(old)].slice(0, n);
}
export function shuffleAnswers(t) { return t.answers.map((a) => [Math.random(), a]).sort((p, q) => p[0] - q[0]).map((p) => p[1]); }

// the resident's reaction to an answer style: { delta, line, blush, mood }
export function react(r, style) {
  const tone = toneOf(r), taste = styleTaste(r), v = taste[style];
  if (style === 'flirty' && v < 0) return { delta: -2, line: pick(REACT.flirtBad[tone]), blush: tone === 'shy' ? 1.2 : 0.3, mood: tone === 'shy' ? 'surprised' : 'angry' };
  if (v >= 2) return { delta: 3, line: pick(REACT.great[tone]), blush: style === 'flirty' ? 1.1 : tone === 'shy' ? 0.5 : 0.2, mood: 'happy' };
  if (v >= 1) return { delta: 1, line: pick(REACT.good[tone]), blush: style === 'flirty' ? 0.6 : 0, mood: 'relaxed' };
  if (v >= 0) return { delta: 0, line: pick(REACT.good[tone]), blush: style === 'flirty' ? 0.4 : 0, mood: 'relaxed' };
  return { delta: -1, line: pick(REACT.bad[tone]), blush: 0, mood: 'sad' };
}

export const CONFESS = {
  shy: "I... I need to say something before I lose my nerve. I think I've fallen for you. Ever since the gate. Is that... is that alright?",
  bold: "Okay, I'm just going to say it: I like you. Like, really like you. More than friends. So... what do you say?",
  gruff: "I'm not good at this. So I'll just say it. I care about you. More than I meant to. ...Your turn.",
};
export const CONFESS_YES = {
  shy: ["R-really? You mean it? ...I'm so happy I could cry.", "*hides {their} face, smiling*"],
  bold: ["Yes! I knew it! ...Okay, I hoped it. Same thing.", "Then it's settled. You're mine, officer."],
  gruff: ["...Good. That's good.", "Hm. Then don't you dare get hurt at that gate."],
};
export const CONFESS_NO = {
  shy: ["Oh... no, it's okay. I understand. Thank you for being honest...", "I'm glad we're friends. Really."],
  bold: ["Ah. Well! Can't blame a person for trying. Friends, then.", "Okay. Ouch. But okay. Still friends?"],
  gruff: ["...Right. Forget I said anything.", "Fine. Friends."],
};
export const SWEET_GREET = {
  shy: ["You're here! I was hoping... I mean, hi.", "*runs over, then stops, flustered* H-hi."],
  bold: ["There's my favourite person!", "Took you long enough. I missed you."],
  gruff: ["You came. Good.", "...Missed you. Don't make a thing of it."],
};
export const COMPLIMENT = {
  hi: { shy: ["Y-you think so? ...Thank you.", "Oh! I, um... thank you."], bold: ["I know. But thanks for noticing!", "Why thank you! You're not so bad yourself."], gruff: ["...Thanks.", "Hm. If you say so."] },
  lo: { shy: ["Oh... um, thank you, I guess.", "That's... kind of you."], bold: ["Smooth, officer.", "Is that a line?"], gruff: ["Are you feeling alright?", "Hm. Okay."] },
};
