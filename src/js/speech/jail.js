// What people say from behind bars, built from parts like the rest of the Haven's talk: how long
// they've been inside, how they're holding up, whether they mean what they say about their crime
// (the sincere stumble over it, the manipulative say exactly what you want to hear), and the
// refugees who asked to be locked up because the wasteland was worse.
import { expand, tidy, freshest, tableWords } from './grammar.js';
import { ctxFor } from './haven.js';
import { idiolectOf } from './idiolect.js';
import { TONE } from '../data.js';

const T = (v) => (c) => c.tone === v;
const M = (...v) => (c) => v.includes(c.mood);
const has = (k) => (c) => !!c[k];
const not = (f) => (c) => !f(c);
const and = (...fs) => (c) => fs.every((f) => f(c));
const P = (v) => (c) => c.pers === v;

const CRIME = {
  smuggling: ['bringing {thing} in', 'the smuggling', 'what I sold'],
  impostor: ['the papers', 'lying about who I am', 'the name on my card'],
  violence: ['what I did to {victim}', 'hurting {victim}', 'the attack'],
  other: ['what I did', 'all of it'],
};

const G = {
  jHi: [
    { t: '{hello}{addrBit}. [Come to see the animal in the cage?|Visiting hours, is it?|You came.]', if: M('low', 'ok') },
    { t: '{hello}! [You came back|I was hoping it\'d be you|Finally, a face that isn\'t the guard\'s]!', if: and(M('good'), not(T('gruff'))) },
    { t: '[Oh|Huh]. {hello}{addrBit}.', if: T('gruff') },
    { t: '[O-oh|Um]... {hello}. [I didn\'t think you\'d come|You came to see me]?', if: T('shy') },
    { t: '[Don\'t look at me like that|Go on, have a good look].', if: and(M('low'), not(has('refuge'))) },
    { t: '{hello}{addrBit}. [Still here|Same four walls|Nothing new in here]. [Ha|Heh].', if: has('long') },
    { t: '{hello}{addrBit}. [Is it safe out there today|Is the gate still standing]?', if: has('refuge') },
  ],
  addrBit: [{ t: '', w: 2 }, { t: ', {addr}' }],
  jHolding: [
    { t: '[The bunk is hard and the food is cold|It\'s cold at night and the bucket stinks|The guard snores. All night]. [But I\'m alive|I\'ve had worse|I\'ll live].', if: not(M('low')) },
    { t: '[Not well|Badly|Honestly? Not great]. [The days all run together|I count the bricks to pass the time|I talk to the wall now. It doesn\'t answer].', if: M('low') },
    { t: '[Better, since you started coming|I look forward to your visits, if I\'m honest|Better than I deserve].', if: M('good') },
    { t: '{servedW} days. [I\'ve scratched them on the wall|Not that I\'m counting|Feels like a hundred].', if: has('servedW') },
    { t: '[I\'m safe|Nothing can get at me in here]. [That\'s more than I had out there|That\'s all I wanted]. [The lock works both ways|Strange to feel safe behind bars].', if: has('refuge') },
    { t: '[Nobody visits|You\'re the only one who comes]. [I don\'t blame them|I wouldn\'t visit me either].', if: and(M('low'), not(has('refuge'))) },
    { t: 'I\'m going [out of my mind|up the walls|mad] in here! [I need to run|I need to DO something|Let me out for an hour, just one hour]!', if: P('energetic') },
    { t: '[Not a drop in here|Bone dry, this place]. [My hands won\'t stop shaking|Worst week of my life]. [Maybe that\'s good for me|Maybe that\'s the point].', if: P('drunk') },
    { t: '[I punched the wall again|I shouted at the guard again]. [Didn\'t help|Hurt my hand]. [I\'m working on it|I know, I know].', if: P('hothead') },
    { t: '[It\'s not like I\'m lonely in here|I don\'t care that nobody visits]. ...[I\'m glad you came, though|Don\'t go yet].', if: P('tsundere') },
    { t: '[I\'ve done more push-ups than anyone who\'s ever been in here|I bet nobody\'s served time better than me]. [Ha|Not that it counts].', if: P('competitive') },
    { t: '[The guard\'s warming up to me|I\'ve almost got the guard smiling]. [But you\'re still my favourite visitor|You\'re much better company, though].', if: P('flirt') },
  ],
  // the sincere: halting, owning it
  jRemorseTrue: [
    { t: '[I did it|It was me]. [I keep|I can\'t stop] [going over|thinking about] {crime}. [I\'d take it back if I could|I wish I could undo it].' },
    { t: '[There\'s no excuse|I\'m not going to make excuses]. [I was scared and I was stupid|I thought only of myself]. [I\'m sorry|I really am sorry].' },
    { t: '[I-I know what I did|I know]... [Every night I think about|I lie awake thinking about] {crime}. [I don\'t want to be that person|I don\'t want to be like that any more].', if: T('shy') },
    { t: '...[I was wrong|I messed up]. [That\'s it|Nothing else to say]. [I\'ll do better|I\'ll earn my way back].', if: T('gruff') },
    { t: '[Before, I\'d have argued|A month ago I\'d have blamed everyone else]. [Not now|I\'m done with that]. {crime}... [that was me|that\'s on me].' },
    { t: '[If|When] I get out, [I want to make it right with {victim}|I\'ll find {victim} and apologise properly|I\'ll stay away from {victim}, if that\'s what they want].', if: has('victim') },
  ],
  // the manipulative: smooth, flattering, a little too perfect
  jRemorseFake: [
    { t: '[Oh, absolutely|Completely], {addr}. [I\'ve learned my lesson|I\'m a changed person]. [Truly|Honestly]. [You can tell, can\'t you?|I knew you\'d see it.]' },
    { t: '[You\'re so right|You\'re absolutely right]. [I\'ve been thinking about everything you said|Your visits have changed me]. [When do I get out|How soon can you sign me out]?' },
    { t: '[It was a misunderstanding, really|It all got blown out of proportion]... [but of course I take full responsibility|but of course I\'m sorry]. [Of course|Obviously].' },
    { t: '[I\'m sorry. So, so sorry|Deeply sorry. Deeply]. [You\'re the only one who understands me|You\'re the only one who\'s ever been fair to me].' },
    { t: '[Sorry|I\'m sorry]. [There. Is that what you wanted to hear|Happy now]? ...[I mean it. Really|No, I do mean it].', if: T('gruff') },
  ],
  jGift: [
    { t: '[For me|You brought me something]? [{thanks}|Oh, {thanks}]! [Nobody brings me anything|This is the nicest thing anyone\'s done in weeks].' },
    { t: '[{thanks}|...{thanks}]. [I\'ll make it last|I\'ll hide it from the guard]. [{very} kind of you|You didn\'t have to].', if: not(T('bold')) },
    { t: 'Ha! [Contraband|Smuggled goods]! [Kidding|Just kidding]. {thanks}, {addr}. [Really|Honestly].', if: T('bold') },
    { t: '[I-it\'s not like I needed it|I didn\'t ask for anything]! But... [{thanks}|I\'ll keep it]. Idiot.', if: P('tsundere') },
  ],
  jEncourage: [
    { t: '[You think so|Really]? [That means a lot|I needed to hear that]. [I\'ll keep at it|I won\'t let you down].' },
    { t: '[Soon|Out]... [I\'d almost forgotten what that word means|I can\'t even picture it]. [{thanks}|...{thanks}].', if: M('low') },
    { t: '[I\'ll hold you to that|Promise me]. [I mean it|Please].', if: T('shy') },
    { t: '...[Hm|Huh]. [Alright|Fine]. [I\'ll try|Day at a time].', if: T('gruff') },
    { t: '[Of course I will|Naturally]. [Nothing\'s going to stop me now|Watch me].', if: T('bold') },
  ],
  jLecture: [
    { t: '[I know|I know, I know]. [You don\'t have to keep telling me|I hear you].', if: not(M('good')) },
    { t: '...[You\'re right|Fair]. [Somebody needed to say it|I needed that].', if: has('sincere') },
    { t: '[Yes, yes|Mm-hm]. [Very wise|So true]. [Is that all|Are we done]?', if: not(has('sincere')) },
    { t: '[Easy for you to say|Easy for you], [on that side of the bars|walking out of here tonight].', if: T('gruff') },
  ],
  jRelease: [
    { t: '[Out|I can go]? [Really|Truly]? [{thanks}|Oh, {thanks}]! [I won\'t waste it|I swear I won\'t waste it].' },
    { t: '[I-I don\'t know what to say|I don\'t know what to say]... [{thanks}|Thank you. Thank you].', if: T('shy') },
    { t: '...[Huh|Well]. [About time|Never thought I\'d see the day]. {thanks}. [Really|I mean it].', if: T('gruff') },
    { t: '[Freedom|Fresh air]! {thanks}, {addr}! [First round\'s on me|I owe you everything]!', if: T('bold') },
    { t: '[The Haven|Inside? Properly inside]? [You\'re letting me stay|I get a real home]? [{thanks}|I... thank you].', if: has('refuge') },
  ],
  jNotYet: [
    { t: '[Not yet|Not today], then. [I understand|I get it]. [I\'m not ready|I wouldn\'t trust me either].', if: has('sincere') },
    { t: '[What? Why not|After everything]?! [I did everything right|I said everything you wanted]!', if: not(has('sincere')) },
  ],
  jBye: [
    { t: '[Come back soon|Come again]? [Please|If you can].' },
    { t: '[Going already|Leaving]? [Alright|Okay]. [{bye}|See you].' },
    { t: '[{bye}|...{bye}]. [Don\'t forget me in here|Don\'t forget about me].', if: M('low') },
    { t: '{bye}, {addr}. [Same time next week|I\'ll be here. Obviously]. [Ha|Heh].', if: T('bold') },
    { t: '[Stay safe out there|Mind the gate]. [It\'s safer in here|At least in here nothing can get me].', if: has('refuge') },
  ],
  jRefugeThanks: [
    { t: '[You let me in. Sort of|You didn\'t send me back out there]. [I\'ll never forget it|I owe you my life].' },
    { t: '[I know I didn\'t pass|I know I failed your checks]. [But this|A cell] [is still better than the road|beats the wasteland]. [{thanks}|Thank you].' },
    { t: '[Out there, I wouldn\'t have lasted the night|There were things following me]. [In here I sleep|In here I can actually sleep].' },
  ],
};

const NUMW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const numW = (n) => NUMW[n] || 'so many';
const make = (rule, ctx) => tidy(expand(`{${rule}}`, G, ctx));
const hist = (r) => (r.saidLog ||= []);
export const jailMood = (j) => (j.mood ?? 50) < 30 ? 'low' : (j.mood ?? 50) >= 70 ? 'good' : 'ok';

function jctx(r, h, extra = {}) {
  const j = r.jail || {};
  const served = Math.max(0, (h.dayKey ?? 0) - (j.since ?? 0));
  const victim = j.victim ? (h.residents || []).find((o) => o.id === j.victim)?.spec?.card?.first : null;
  const crimeKind = j.crime || 'other';
  const ctx = ctxFor(r, h, {
    pers: r.spec.personality, mood: jailMood(j), refuge: j.kind === 'refuge' || null, sincere: r.sincere || null,
    served: served >= 2 ? served : null, servedW: served >= 2 ? numW(served) : null, long: served >= 6 || null, victim, thing: j.thing || 'contraband',
  });
  ctx.crime = expand(CRIME[crimeKind][Math.floor(Math.random() * CRIME[crimeKind].length)], {}, { ...ctx, victim: victim || 'someone' });
  return ctx;
}
const line = (rule) => (r, h = {}, extra) => { const ctx = { ...jctx(r, h), ...(extra || {}) }; return freshest(() => make(rule, ctx), hist(r)); };
export const jailGreet = line('jHi');
export const jailHolding = line('jHolding');
export const jailRemorse = (r, h) => line(r.sincere ? 'jRemorseTrue' : 'jRemorseFake')(r, h);
export const jailGift = line('jGift');
export const jailEncourage = line('jEncourage');
export const jailLecture = line('jLecture');
export const jailRelease = line('jRelease');
export const jailNotYet = line('jNotYet');
export const jailBye = line('jBye');
export const jailRefuge = line('jRefugeThanks');

// ---- at the checkpoint: a denied visitor begging to be locked up rather than sent out ----------
const BEG = {
  beg: [
    { t: '[Wait|Please, wait]! [Lock me up|Put me in a cell]! [Anywhere|Anything]! [Just not out there|Don\'t send me back out there]!' },
    { t: '[You have cells, don\'t you|There\'s a jail in there, isn\'t there]? [Put me in one|I\'ll go in one]. [I don\'t care|I won\'t complain]. [Just let me be safe|Just not the wasteland].' },
    { t: '[P-please|Please, please]... [I won\'t last a night out there|Something\'s out there waiting for me]. [Lock me up. I\'m begging you|I\'ll sleep on the floor of a cell, just let me in].', if: T('shy') },
    { t: '[Fine|Alright]. [Then lock me up|Then throw me in a cell]. [Better bars than teeth|Better a cell than a shallow grave].', if: T('gruff') },
    { t: '[Come on|Look]! [I\'ll take a cell|Put me in the jail]! [I\'ll be the best prisoner you\'ve ever had|I\'ll scrub the floors]! [Just don\'t open that door|Not out there]!', if: T('bold') },
  ],
  begYes: [
    { t: '[{thanks}|Oh, {thanks}]! [{thanks}|Thank you]! [I won\'t cause any trouble|I\'ll be no trouble, I swear].' },
    { t: '[...{thanks}|{thanks}]. [I mean it|Really]. [You saved my life|You don\'t know what you\'ve done for me].' },
  ],
  begNo: [
    { t: '[No|No, no, no]... [please|you can\'t]...' },
    { t: '[Then I\'m dead|You\'ve killed me]. [Remember that|I hope you sleep well].', if: T('gruff') },
    { t: '[Please|I\'m begging you]... [I\'ll do anything|anything at all]...', if: not(T('gruff')) },
  ],
};
export function begLine(kind, spec, favor = 0) {
  const I = idiolectOf(spec), w = I.words;
  const ctx = { tone: TONE[spec.personality] || 'shy', thanks: w.thanks, addr: w.address, band: favor > 35 ? 'warm' : favor < -35 ? 'cold' : 'neutral' };
  return tidy(expand(`{${kind}}`, BEG, ctx));
}

export const jailWords = () => tableWords(G, BEG, CRIME);
