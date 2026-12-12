// How each person talks. Everyone gets a fixed way of speaking, drawn from their personality and
// their own seed: favourite words, how they open and close what they say, little habits (um, like,
// trailing off, stammering, exclaiming), formal or slangy grammar, what they call the officer,
// what they swear by, a saying of their own. restyle() runs every spoken line through it, so two
// people never say the same written line the same way.
import { RNG } from '../util.js';
import { tableWords } from './grammar.js';

// registers: f formal, n neutral, c casual, r rough, s soft
const REG = {
  friendly: { c: 3, n: 2, s: 1 }, calm: { n: 3, f: 2 }, shy: { s: 4, n: 1 }, nervous: { s: 3, c: 1, n: 1 },
  proud: { f: 3, n: 1, c: 1 }, grumpy: { r: 4, n: 1 }, chatty: { c: 4, n: 1 }, weary: { r: 2, n: 2, s: 1 },
  stoic: { n: 2, f: 2, r: 1 }, cheerful: { c: 4, s: 1 }, suspicious: { r: 3, n: 1 }, coward: { s: 4 }, polite: { f: 4, n: 1 },
  hothead: { r: 4, c: 1 }, energetic: { c: 5 }, drunk: { c: 3, r: 2 }, flirt: { c: 3, s: 1 }, competitive: { c: 2, r: 2, n: 1 }, tsundere: { r: 2, s: 2, c: 1 },
};

// words people choose between; each person settles on one of each set ("variant:registers")
const SAYINGS = {
  yes: ['yes:nf', 'yeah:cr', 'yep:c', 'aye:r', 'mm-hm:s', 'uh-huh:c', 'sure:cn', 'indeed:f', 'of course:fs', 'right:r'],
  no: ['no:nf', 'nope:c', 'nah:cr', 'no, no:s', 'not at all:f', 'no way:c'],
  okay: ['okay:ns', 'alright:nc', 'all right:f', 'fine:r', 'sure:c', 'very well:f', 'right then:r', 'o-okay:s'],
  hello: ['hello:nf', 'hi:cs', 'hey:c', 'hiya:c', 'hey there:c', 'oh, hello:s', 'good day:f', 'hullo:r', 'well, hi:s'],
  bye: ['goodbye:f', 'bye:ns', 'see you:c', 'see ya:c', 'take care:s', 'later:r', 'so long:r', 'farewell:f'],
  thanks: ['thank you:fns', 'thanks:nc', 'cheers:c', 'ta:r', 'much obliged:f', 'thanks a lot:c'],
  sorry: ['sorry:n', 'I\'m sorry:s', 'my apologies:f', 'pardon me:f', 'oops:c', 's-sorry:s'],
  wow: ['wow:c', 'whoa:c', 'oh my:s', 'goodness:fs', 'my word:f', 'huh:r', 'blimey:r', 'oh wow:c', 'gosh:s'],
  very: ['very:nf', 'really:cn', 'awfully:f', 'terribly:f', 'super:c', 'ever so:s', 'dead:r', 'pretty:r', 'so:cs'],
  good: ['great:nc', 'lovely:s', 'wonderful:f', 'brilliant:c', 'grand:r', 'fantastic:c', 'splendid:f', 'nice:ns', 'decent:r', 'ace:c'],
  bad: ['awful:n', 'terrible:n', 'dreadful:f', 'horrible:s', 'rotten:r', 'grim:r', 'miserable:r', 'ghastly:f'],
  tired: ['tired:ns', 'worn out:s', 'exhausted:f', 'beat:c', 'wiped out:c', 'done in:r'],
  maybe: ['maybe:ncs', 'perhaps:f', 'maybe:r'],
  think: ['I think:n', 'I reckon:r', 'I guess:c', 'I suppose:f', 'I believe:f', 'I think:s'],
  lots: ['a lot of:n', 'loads of:c', 'heaps of:c', 'plenty of:r', 'lots of:s', 'a great deal of:f'],
  friend: ['friend:nfs', 'pal:c', 'mate:r', 'buddy:c'],
  kindof: ['kind of:n', 'sort of:f', 'kinda:c', 'sort of:s'],
  address: ['officer:nfs', 'gorgeous:p', 'darling:p', 'sweetheart:p', 'handsome:p', 'inspector:f', 'boss:c', 'chief:r', 'gatekeeper:r', 'officer:n'],
  laugh: ['Ha!:c', 'Heh.:r', 'Ehehe.:s', 'Hah!:c', 'Ha.:n', 'Hehe.:s', 'Ho ho.:f', 'Pfft.:r'],
};
const SET_WORDS = {
  yes: ['Yes', 'Yeah', 'Yep', 'Aye', 'Mm-hm', 'Uh-huh', 'Indeed'],
  no: ['No', 'Nope', 'Nah'],
  okay: ['Okay', 'OK', 'Alright', 'All right', 'Very well', 'Right then'],
  hello: ['Hello', 'Hi', 'Hey', 'Hiya', 'Hey there', 'Hullo'],
  bye: ['Goodbye', 'Bye', 'See you', 'See ya', 'Take care', 'So long', 'Farewell'],
  thanks: ['Thank you', 'Thanks', 'Cheers', 'Much obliged'],
  sorry: ['Sorry', 'My apologies', 'Pardon me'],
  wow: ['Wow', 'Whoa', 'Oh my', 'Goodness', 'Blimey', 'Oh wow', 'Gosh'],
};

// ways of starting and finishing a line, by personality
const OPEN = {
  friendly: ['Oh,', 'Aw,', 'Hey,', 'Well,', 'Ah,', 'Oh, you know,'], calm: ['Well,', 'Hm.', 'Mm.', 'Ah.', 'Let\'s see.'],
  shy: ['Um,', 'Oh,', 'Uh,', 'Er,', 'Oh, um,', 'W-well,'], nervous: ['Oh!', 'Um,', 'Uh,', 'Okay, okay,', 'Right, um,'],
  proud: ['Naturally,', 'Obviously,', 'Frankly,', 'Well,', 'Please.', 'Of course,'], grumpy: ['Pfft.', 'Look,', 'Ugh.', 'Hmph.', 'Tch.'],
  chatty: ['Oh!', 'So,', 'Honestly,', 'Okay, so,', 'Listen,', 'Oh, oh,', 'You know what?'], weary: ['Mm.', 'Eh.', 'Well...', 'Ah.', 'Hah.'],
  stoic: ['Hm.', 'Mm.'], cheerful: ['Ooh,', 'Oh!', 'Hey!', 'Ha!', 'Oh, oh!'], suspicious: ['Hm.', 'Look,', 'Funny.', 'Why?', 'Hmm.'],
  coward: ['P-please,', 'Oh no,', 'Um,', 'Eep.'], polite: ['Oh,', 'Well,', 'If I may,', 'Ah,', 'Well now,'],
  hothead: ['Ugh!', 'Seriously?', 'Oh, for—', 'Look!', 'Argh.'], energetic: ['Ooh!', 'Oh oh oh!', 'Ha!', 'Okay okay!', 'Wow!'],
  drunk: ['Heyyy,', '*hic*', 'Sooo,', 'Listen... listen,', 'Wait wait,'], flirt: ['Mm,', 'Oh?', 'Well, well,', 'Hey you,', 'Mmm.'],
  competitive: ['Ha,', 'Easy.', 'Please.', 'Watch.', 'Obviously,'], tsundere: ['Hmph.', 'Wh-what?', 'Tch.', 'Ugh, fine.', 'Idiot.'],
};
const ANY_OPEN = ['Honestly,', 'Look,', 'See,', 'Right,', 'Mind you,', 'I mean,', 'Truth be told,', 'Thing is,', 'Ah,', 'Huh.', 'Okay,', 'So,'];
const CLOSE = {
  friendly: [', you know?', ', eh?', '!', ', honestly.'], calm: [', I think.', ', in any case.', ', I suppose.'],
  shy: ['... I think.', ', maybe.', '... sorry.', ', um.'], nervous: [', right?', ', I hope.', '... sorry.', ', okay?'],
  proud: [', of course.', ', naturally.', ', mind you.', ', obviously.'], grumpy: [', and that\'s that.', ', is all.', '. Whatever.', ', all right?'],
  chatty: [', you know?', ', right?', ', honestly!', ', isn\'t it?', ', I swear.'], weary: [', I suppose.', '... anyway.', '. Whatever.', ', more or less.'],
  stoic: ['.'], cheerful: ['!', ', isn\'t it great?', '! Hehe.'], suspicious: [', if you must know.', '. Why?', '. Just saying.'],
  coward: ['... p-please.', ', sorry!', '... sorry.'], polite: [', thank you.', ', if that\'s all right.', ', I\'m sure.'],
  hothead: ['!', ', alright?!', '. Argh.', ', for crying out loud.'], energetic: ['!', '! Woo!', '! Isn\'t that great?', '! Hehe!'],
  drunk: ['... *hic*', ', y\'know?', '... whatever.', ', hehe.'], flirt: [', gorgeous.', ', hm?', '. Just for you.', ', darling.'],
  competitive: [', obviously.', '. Bet you can\'t.', ', and I\'d win.', '. Top that.'], tsundere: ['. Not that I care.', '. Hmph.', '... idiot.', '. D-don\'t get the wrong idea.'],
};
// a sentence that states something (not a request or a question), and one about "it"
const DECL = /^(I|I'm|I've|I'd|I'll|It|It's|That|That's|This|They|They're|We|We're|There's|There|He|She|My|Our|The|Everything|Nothing|Everyone|Somebody|Someone)\b/;
const ABOUT_IT = /^(It|It's|That|That's|This)\b/;
const ANY_CLOSE = [', you know.', ', mind.', ', honestly.', ', if you ask me.', ', anyway.', ', really.'];
const FILLERS = { c: ['like', 'you know', 'I mean'], s: ['um', 'uh', 'er'], r: ['well', 'you know'], n: ['I mean', 'well'], f: ['as it were', 'that is'] };

// oaths: things to swear by, in the Haven's own words
const OATH_A = ['Rust', 'Ash', 'Sparks', 'Salt', 'Stars', 'Gears', 'Bones', 'Rivets', 'Cinders', 'Thunder', 'Mud', 'Smoke', 'Buttons', 'Beans'];
const OATH_B = ['rivets', 'ashes', 'bones', 'blazes', 'salt', 'cinders', 'sparks', 'gravel', 'thunder', 'buckets', 'nails'];
const SOFT_OATHS = ['Oh, buttons!', 'Oh, beans!', 'Oh, stars!', 'Goodness gracious!', 'Oh, sugar!', 'Fiddlesticks!', 'Oh, crumbs!'];

// a saying of their own
const PROVERB = [
  'you can\'t [mend|patch] a [roof|net|boot|fence] in the [rain|dark]',
  '[a full belly|a dry bed|a warm stove|a good pair of boots] is worth [ten|a hundred] [promises|maps|speeches]',
  '[the road|the wind|the river|the wall] doesn\'t care [who you were|how tired you are|what you meant]',
  'never [trust|bet against|argue with] a [quiet|hungry|smiling] [dog|cook|guard]',
  '[every|each] [wall|boot|bridge|bucket] has a [crack|hole|leak] somewhere',
  'you [only|always] find the [nail|stone|thorn] with a bare foot',
  '[slow|quiet|small] [hands|steps|fires] [last longest|go furthest|keep warmest]',
  'what the [crows|rats|rain] [don\'t take|leave behind], you [keep|eat|share]',
  'a [shared|halved] [loaf|load|worry] is [twice as light|half as heavy]',
];

const choose = (rng, arr, reg, n = 1) => {
  // pick n distinct variants, favouring the person's registers
  const scored = arr.map((v) => { const [w, tags = 'n'] = v.split(/:(?=[a-z]+$)/); let s = 0; for (const t of tags) s += reg[t] || 0; return { w, s: (s + 0.25) * (0.4 + rng.next()) }; });
  scored.sort((a, b) => b.s - a.s);
  const out = [];
  for (const x of scored) if (!out.includes(x.w)) { out.push(x.w); if (out.length >= n) break; }
  return n === 1 ? out[0] : out;
};

const cache = new Map();
export function idiolectOf(spec) {
  if (!spec) return null;
  const pers = spec.personality || spec.premade?.personality || 'calm';
  const key = `${spec.seed}:${pers}`;
  if (cache.has(key)) return cache.get(key);
  const rng = new RNG(((spec.seed || 7) ^ 0x51ab3) >>> 0);
  const reg = { ...(REG[pers] || REG.calm) };
  // a streak of their own: some formal people slip into slang, some roughnecks are softer
  const extra = rng.pick(['f', 'n', 'c', 'r', 's']);
  reg[extra] = (reg[extra] || 0) + 1.5;
  const words = {};
  for (const [k, list] of Object.entries(SAYINGS)) words[k] = choose(rng, k === 'address' && pers !== 'flirt' ? list.filter((v) => !v.endsWith(':p')) : list, pers === 'flirt' && k === 'address' ? { p: 9 } : reg);
  const j = (x) => Math.max(0, x * (0.55 + rng.next() * 0.9)); // personal jitter
  const soft = (reg.s || 0) >= 3, casual = (reg.c || 0) >= 2.5, formal = (reg.f || 0) >= 3, rough = (reg.r || 0) >= 2.5;
  const I = {
    pers, reg, words,
    openers: [...choose(rng, (OPEN[pers] || OPEN.calm).map((o) => o + ':n'), { n: 1 }, 2), rng.pick(ANY_OPEN)],
    closers: [...choose(rng, (CLOSE[pers] || CLOSE.calm).map((o) => o + ':n'), { n: 1 }, 2), rng.pick(ANY_CLOSE)],
    fillers: FILLERS[choose(rng, ['c:c', 's:s', 'r:r', 'n:n', 'f:f'], reg)] || FILLERS.n,
    pOpen: j(pers === 'stoic' ? 0.06 : pers === 'chatty' ? 0.32 : 0.2),
    pClose: j(pers === 'stoic' ? 0.02 : pers === 'chatty' ? 0.25 : 0.15),
    pFiller: j(pers === 'chatty' ? 0.3 : soft ? 0.18 : casual ? 0.14 : 0.05),
    pStutter: j(pers === 'coward' ? 0.35 : pers === 'shy' || pers === 'nervous' ? 0.2 : pers === 'tsundere' ? 0.12 : 0.01),
    pTrail: j(soft || pers === 'weary' ? 0.3 : 0.06),
    pExclaim: j(pers === 'energetic' || pers === 'hothead' ? 0.7 : pers === 'cheerful' ? 0.45 : pers === 'chatty' || pers === 'friendly' ? 0.25 : pers === 'stoic' || pers === 'weary' ? 0 : 0.08),
    pSlang: casual ? 0.75 : rough ? 0.45 : 0.05,
    formal: formal && rng.chance(0.85),
    pSwap: 0.55 + rng.next() * 0.4, // how often their favourite words win over the written ones
    pAddress: j(0.6),
    oath: soft ? rng.pick(SOFT_OATHS) : (() => { const a = rng.pick(OATH_A); let b = rng.pick(OATH_B); if (b.startsWith(a.toLowerCase().slice(0, 3))) b = 'blazes'; return rng.chance(0.4) ? `${a}!` : `${a} and ${b}!`; })(),
    curse: soft ? 'drat' : rng.pick(['rust', 'blast', 'ash', 'cinders', 'gears', 'sod']),
    pOath: j(pers === 'hothead' ? 0.55 : rough ? 0.2 : casual ? 0.1 : 0.04),
    // quirks of the new temperaments: hiccups and slurring, a shouted word, a denial tacked on
    pHic: pers === 'drunk' ? j(0.35) : 0,
    pSlur: pers === 'drunk' ? j(0.4) : 0,
    pShout: pers === 'hothead' ? j(0.35) : 0,
    pDeny: pers === 'tsundere' ? j(0.45) : 0,
    pBoast: pers === 'competitive' ? j(0.22) : 0,
    pPet: pers === 'flirt' ? j(0.4) : 0,
    // how much they say: terse people say less, chatty ones go on
    words_: pers === 'stoic' ? 0.3 : pers === 'chatty' || pers === 'drunk' || pers === 'energetic' ? 1.5 : pers === 'grumpy' || pers === 'weary' ? 0.7 : pers === 'shy' || pers === 'coward' ? 0.75 : 1,
  };
  I.proverb = expandTiny(rng.pick(PROVERB), rng);
  I.proverbFrom = rng.pick(['my mother', 'my father', 'my gran', 'my grandad', 'an old trader I knew', 'my first boss', 'my aunt', 'a sergeant I once had', 'the woman who raised me', 'the man who raised me']);
  cache.set(key, I);
  return I;
}
function expandTiny(s, rng) { return s.replace(/\[([^[\]]*)\]/g, (_, b) => rng.pick(b.split('|'))); }

// ---- rewriting a line in their voice -----------------------------------------------------------
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const matchCase = (src, w) => (/^[A-Z]/.test(src) ? w.charAt(0).toUpperCase() + w.slice(1) : w);
const COMMON_START = /^(the|it|it's|that|that's|this|there|there's|you|you're|we|they|my|your|our|what|how|why|when|where|if|but|and|not|no|nobody|everyone|everything|nothing|something|people|someone|just|maybe|thanks|sorry|please|all|some|those|these|here|a|an|don't|didn't|can't|i'm|i've|i'll|let's|one|now|then|today|everybody|anyway|still|too|even|only|never|always|do|does|did|is|are|was|were|have|has|had|can|could|would|should|will|may|might|must|let|go|come|look|give|take|get|keep|stop|try|tell|see|say|wait|sit|help|need|want|mind|work|things|life|nothing's|it'll|we're|we've|they're|you'll|you've|is|am|got|still|same|another|every|any|good|bad|well)\b/i;
const EXPAND = [["I'm", 'I am'], ["don't", 'do not'], ["can't", 'cannot'], ["won't", 'will not'], ["isn't", 'is not'], ["didn't", 'did not'], ["doesn't", 'does not'],
  ["I'll", 'I will'], ["you're", 'you are'], ["I've", 'I have'], ["that's", 'that is'], ["it's", 'it is'], ["wasn't", 'was not'], ["aren't", 'are not'], ["couldn't", 'could not'], ["wouldn't", 'would not'], ["haven't", 'have not'], ["we're", 'we are'], ["they're", 'they are']];
const SLANG = [[/\bgoing to (?!the\b|a\b|an\b|my\b|your\b|be\b|bed\b|school\b|town\b|market\b|dinner\b|lunch\b|breakfast\b|work\b|church\b|sea\b|war\b)/g, 'gonna '], [/\bwant to\b/g, 'wanna'], [/\b(I|you|we|they) don't know\b/gi, '$1 dunno'], [/\bgot to\b/g, 'gotta'], [/\bkind of\b/g, 'kinda']];
const OPENER_RE = /^(?:[A-Z][\w'-]*(?:,? [\w'-]+)?[,!.]\s|\.\.\.|[A-Z]-)/;
const INTERJ = /^(?:oh|um|uh|er|well|so|hm+|mm|ah|look|listen|honestly|ugh|pfft|hey|ha|eep|right|okay|see|naturally|obviously|frankly|indeed|tch|hmph|eh|ooh|aw|funny|why)\b/i;

export function restyle(text, I, opts = {}) {
  if (!I || !text) return text;
  const rnd = opts.rng || Math.random;
  if (!/[a-z]{2}/.test(text) || /^\W*$/.test(text)) return text;
  let s = text;
  const words = s.split(/\s+/).length;
  // favourite interjections where a sentence is just "Yes." or opens with "Thanks,"
  for (const [k, list] of Object.entries(SET_WORDS)) {
    const mine = I.words[k];
    if (!mine) continue;
    const re = new RegExp(`(^|[.!?…]\\s+|^["']?)(${list.map(esc).join('|')})(?=[,.!?…])`, 'g');
    s = s.replace(re, (m, pre, w) => (rnd() < I.pSwap ? pre + matchCase(w, mine) : m));
  }
  const swapWord = (re, k, guard) => { s = s.replace(re, (m, ...a) => { if (guard && guard(m, a)) return m; return rnd() < I.pSwap ? matchCase(m, I.words[k]) : m; }); };
  swapWord(/\b(?:great|lovely|wonderful|brilliant|fantastic|splendid)\b(?![-'])(?!\s+(?:deal|many|big|grand|aunt|uncle|wall)\b)/gi, 'good');
  swapWord(/\b(?:awful|terrible|dreadful|horrible|ghastly)\b/gi, 'bad');
  // "very tired" can't become "very exhausted": strong words drop the "very"
  s = s.replace(/\b(?:(very|really|so|awfully|terribly|pretty|super) )?tired\b(?!\s+of\b)/gi, (m, v) => {
    const w = I.words.tired;
    if (rnd() >= I.pSwap || w === 'tired') return m;
    return matchCase(m, v && w !== 'worn out' ? w : (v ? v + ' ' : '') + w);
  });
  swapWord(/(?<!\b(?:the|this|that|my|your|his|her|their|our) )\bvery\b/gi, 'very');
  swapWord(/\b(?:maybe|perhaps)\b/gi, 'maybe');
  swapWord(/\bI (?:think|reckon|suppose|guess)\b(?=\s+\w)/g, 'think');
  swapWord(/\b(?:a lot of|lots of|loads of)\b/gi, 'lots');
  swapWord(/\b(?:kind of|sort of)\b/gi, 'kindof');
  const fw = I.words.friend;
  if (fw !== 'friend') s = s.replace(/\bfriend(s?)\b/gi, (m, pl) => (rnd() < I.pSwap * 0.6 ? matchCase(m, pl ? (fw === 'buddy' ? 'buddies' : fw + 's') : fw) : m));
  s = s.replace(/\b[Dd]amn\b/g, (m) => matchCase(m, I.curse));
  // what they call the officer
  if (I.words.address !== 'officer') s = s.replace(/(,\s+)officer(?=[.!?…])/g, (m, a) => (rnd() < I.pAddress ? a + I.words.address : m)).replace(/^Officer(?=[.!,])/, (m) => (rnd() < I.pAddress ? matchCase(m, I.words.address) : m));
  // grammar: formal people spell it out, slangy ones run it together
  if (I.formal) for (const [a, b] of EXPAND) s = s.replace(new RegExp(`\\b${esc(a)}(?=\\s+(?!been\\b|got\\b|gotten\\b|gone\\b)[a-z])(?!\\s+[a-z]+\\?)`, 'gi'), (m) => matchCase(m, b));
  else if (rnd() < I.pSlang) for (const [re, b] of SLANG) s = s.replace(re, b);

  // the sentences themselves
  const parts = s.match(/[^.!?…]+(?:\.\.\.|[.!?…]+)?["']?\s*/g) || [s];
  let exclaimed = /!/.test(s);
  const out = parts.map((p, i) => {
    let t = p;
    const trail = t.match(/\s*$/)[0]; t = t.trimEnd();
    const n = t.split(/\s+/).length;
    if (n >= 4 && rnd() < I.pFiller) t = t.replace(/, (?=\w)/, () => `, ${I.fillers[Math.floor(rnd() * I.fillers.length)]}, `);
    if (/[a-z]\.$/.test(t) && !/\.\.\.$/.test(t)) {
      if (n <= 7 && !exclaimed && rnd() < I.pExclaim) { t = t.slice(0, -1) + '!'; exclaimed = true; }
      else if (rnd() < I.pTrail * (i === parts.length - 1 ? 1 : 0.4)) t = t.slice(0, -1) + '...';
    }
    return t + trail;
  });
  s = out.join('').trim();
  if (words >= 3 && !opts.noTics) {
    // how they open...
    if (!OPENER_RE.test(s) && !INTERJ.test(s) && rnd() < I.pOpen) {
      const o = I.openers[Math.floor(rnd() * I.openers.length)];
      // "Well, the soup..." but "Well. Hira says..." (a name keeps its capital)
      if (/,$/.test(o)) s = COMMON_START.test(s) && !/^I\b/.test(s) ? o + ' ' + s.charAt(0).toLowerCase() + s.slice(1) : /^I\b/.test(s) ? o + ' ' + s : o.slice(0, -1) + '. ' + s;
      else s = o + ' ' + s;
    }
    // ...and close what they say
    if (/[a-z]\.$/.test(s) && rnd() < I.pClose) {
      // a question tag ("..., right?") only after a plain statement, and "isn't it" only about an it
      const last = s.split(/(?<=[.!?])\s+/).pop();
      const fits = (c) => (!/\?$/.test(c) || (DECL.test(last) && !/\bplease\b/i.test(last))) && (!/isn't it/.test(c) || ABOUT_IT.test(last));
      const ok = I.closers.filter(fits);
      const c = ok.length ? ok[Math.floor(rnd() * ok.length)] : '.';
      s = c === '.' ? s : s.slice(0, -1) + c;
    }
    // something heated gets their oath
    if (/!/.test(s) && /\b(no|not|what|ow|again|can't|won't|stop|never|hate|ugh|lost|ruined|cheat\w*)\b/i.test(s) && rnd() < I.pOath) s = I.oath + ' ' + s;
  }
  if (!opts.noTics) s = quirks(s, I, rnd);
  // a stammer on the first word
  if (rnd() < I.pStutter) s = s.replace(/^(["']?)([BCDFGHJKLMNPQRSTVWYZbcdfghjklmnpqrstvwyz])(?=[a-z])/, (m, q, c) => (`${q}${c}-${c.toLowerCase()}`)).replace(/^(["']?)I (?!-)/, '$1I-I ');
  return s;
}

// the louder temperaments' habits
const DENY_TAG = ['Not that I care.', 'It\'s not like I worry about you or anything.', 'D-don\'t read into it.', 'Hmph.', 'Don\'t get the wrong idea.'];
const BOAST_TAG = ['I\'d do it better, mind.', 'Bet I could beat that.', 'I\'m better at it, obviously.', 'Not that it\'s a contest. I\'d win, though.'];
const PET = ['gorgeous', 'darling', 'sweetheart', 'handsome', 'love', 'cutie'];
function quirks(s, I, rnd) {
  if (I.pSlur && rnd() < I.pSlur) {
    // slurring: soft s goes to sh now and then, and a vowel drags
    let n = 0;
    s = s.replace(/\b(\w*?)s(?=[aeiou]|\b)/g, (m, a) => (n++ < 3 && rnd() < 0.35 && a.length < 6 ? a + 'sh' : m));
    s = s.replace(/\b(so|no|oh|yeah|okay|right|hey)\b/i, (m) => m + m.slice(-1).repeat(2));
  }
  if (I.pHic && !/\*hic\*/.test(s) && rnd() < I.pHic) {
    const parts = s.split(/(?<=[,.!?])\s+/);
    const at = Math.floor(rnd() * parts.length);
    parts.splice(at + (rnd() < 0.5 ? 0 : 1), 0, '*hic*');
    s = parts.join(' ').replace(/^\*hic\* ([a-z])/, (m, c) => '*hic* ' + c.toUpperCase());
  }
  if (I.pShout && /!/.test(s) && rnd() < I.pShout) {
    // one word, shouted
    const ws = [...s.matchAll(/\b[a-z]{4,}\b/g)];
    if (ws.length) { const w = ws[Math.floor(rnd() * ws.length)]; s = s.slice(0, w.index) + w[0].toUpperCase() + s.slice(w.index + w[0].length); }
  }
  if (I.pDeny && /[.!]$/.test(s) && !/(care|idea|idiot|Hmph)\W*$/i.test(s) && /\b(thanks|thank you|like|nice|miss|glad|good|fine|happy|care|help|worried|friend)\b/i.test(s) && rnd() < I.pDeny) s += ' ' + DENY_TAG[Math.floor(rnd() * DENY_TAG.length)];
  if (I.pBoast && /[.!]$/.test(s) && s.length > 35 && !/\b(win|obviously|top that|bet)\b/i.test(s) && rnd() < I.pBoast) s += ' ' + BOAST_TAG[Math.floor(rnd() * BOAST_TAG.length)];
  if (I.pPet && /[a-z][.!?]$/.test(s) && !/,\s*\w+[.!?]$/.test(s) && rnd() < I.pPet * 0.5) s = s.slice(0, -1) + ', ' + PET[Math.floor(rnd() * PET.length)] + s.slice(-1);
  return s;
}

// a word from their own vocabulary, for the line builders ("{yes}", "{very}")
export const word = (I, k, fallback = '') => (I?.words?.[k] ?? fallback);

// every word a speaking habit can add (for the pronunciation editor)
export const idiolectWords = () => tableWords(Object.values(SAYINGS).map((l) => l.map((v) => v.replace(/:[a-z]+$/, ''))), OPEN, ANY_OPEN, CLOSE, ANY_CLOSE, FILLERS, OATH_A, OATH_B, SOFT_OATHS, PROVERB.map((p) => p.replace(/[[\]|]/g, ' ')), ['gonna wanna dunno gotta kinda drat rust blast ash cinders gears sod hic'], DENY_TAG, BOAST_TAG, PET);
