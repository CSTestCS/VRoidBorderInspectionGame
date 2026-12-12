// Checkpoint talk, built from the visitor's own story: where they came from and how, how long
// the road was, what they did before, who they lost or are looking for, what the weather was
// doing, how they feel about the officer, and their own way of talking (idiolect.js). Each moment
// of the inspection has a grammar; the game falls back to its written pools now and then.
import { expand, tidy, freshest, tableWords } from './grammar.js';
import { idiolectOf } from './idiolect.js';
import { RNG } from '../util.js';
import { TONE } from '../data.js';

const toneOf = (spec) => TONE[spec?.personality] || 'shy';
const has = (k) => (c) => !!c[k];
const T = (...v) => (c) => v.includes(c.tone);
const B = (...v) => (c) => v.includes(c.band);
const and = (...fs) => (c) => fs.every((f) => f(c));
const not = (f) => (c) => !f(c);

// the visitor's road, fixed for each person
const HOW = ['walked', 'walked most of it', 'rode a trader\'s cart part of the way', 'came up the river on a barge', 'hitched with a caravan', 'walked, mostly at night', 'followed the old rail line'];
const ROAD = ['the dust storms', 'the river crossing', 'the dead towns', 'the old highway', 'the salt flats', 'the burnt forest', 'the bridges', 'the checkpoints on the way'];
const SAW = ['a whole town just empty', 'raiders on the ridge', 'a herd of wild horses', 'a fire that went on for days', 'the sky turn green one night', 'a family going the other way', 'a dog that followed me for a week', 'a broken bridge we had to swim around'];
const ATE = ['boiled roots', 'nothing but crackers', 'tinned beans', 'whatever I could trade for', 'rainwater and bread', 'one rabbit, shared four ways'];
const CARRY = ['a coat and a blanket', 'what fits in my pockets', 'my papers and my boots', 'a photo and the clothes on my back', 'a water bottle and a lot of hope'];

const WHO_RE = [[/sister/, 'my sister'], [/brother/, 'my brother'], [/mother/, 'my mother'], [/father/, 'my father'], [/husband/, 'my husband'], [/wife/, 'my wife'], [/kids|children/, 'my kids'], [/friend/, 'my friend'], [/caravan/, 'my caravan']];

function facts(spec) {
  const rng = new RNG(((spec.seed || 9) ^ 0x7a7e) >>> 0);
  const purpose = (spec.answers?.purpose || '').toLowerCase();
  const who = WHO_RE.find(([re]) => re.test(purpose))?.[1] || null;
  const lost = who && /didn't make it|killed|buried|lost|only one|holding the door/.test(purpose);
  return {
    origin: spec.identity?.origin || spec.card?.origin || 'the coast',
    job: (spec.identity?.occupation || 'drifter').toLowerCase(),
    roadDays: rng.int(3, 34), how: rng.pick(HOW), road: rng.pick(ROAD), saw: rng.pick(SAW), ate: rng.pick(ATE), carry: rng.pick(CARRY),
    who, lost, looking: who && !lost && /made it|be with|find/.test(purpose) ? who : null,
  };
}
const numWord = (n) => (n <= 12 ? ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] + ' days' : n < 20 ? 'more than two weeks' : n < 30 ? 'nearly a month' : 'over a month');

const G = {
  hi: [{ t: '{hello}' }, { t: '[{hello}, {addr}|{addr}]' }, { t: '[Um|Uh|Oh], {hello}', if: T('shy') }, { t: '[Hey|Right]', if: T('bold', 'gruff') }],
  roadBit: [
    { t: '[I\'ve come from {origin}|I came up from {origin}|All the way from {origin}].' },
    { t: '[{days} on the road|{days} walking|{days} since {origin}].' },
    { t: 'I {how} from {origin}.' },
  ],
  want: [
    { t: '[Is this the way in?|I\'d like to come in.|I was told to report here.|Is this where I get checked?]' },
    { t: '[Please, I need somewhere safe.|Please tell me there\'s room.|I just want to be inside the walls.]', if: T('shy') },
    { t: '[Let\'s get this done.|What do you need from me?|Where do I sign?]', if: T('bold', 'gruff') },
    { t: '[I\'m looking for {looking}. They came here.|Is {looking} in there? Please say yes.]', if: has('looking') },
  ],
  wet: [{ t: '[Sorry, I\'m dripping.|It\'s pouring out there.|I\'m soaked through.|Is it always raining here?]' }],
  greet: [
    { t: '{hi}. {roadBit} {want}' },
    { t: '{hi}. {want}' },
    { t: '{hi}. {wet} {want}', if: has('rainy'), w: 2 },
    { t: '[Finally|At last|Oh, thank goodness]. [A real person|The gate|Walls]. {roadBit}', if: not(T('gruff')) },
    { t: '[Is it safe in there?|Is it really safe in there?|They say it\'s safe in there. Is it?] {roadBit}', if: T('shy') },
    { t: '{hi}. [I can work|I\'m a {job}|I was a {job} in {origin}]. [I\'ll be useful inside|You need {job}s, right?]', if: T('bold') },
  ],
  handover: [
    { t: '[Here\'s my card|My papers|My ID|Here you go]{cardBit}.' },
    { t: '[This is me|That\'s me|Here], {addr}{cardBit}.' },
  ],
  cardBit: ['', '', '. It\'s a bit worn', '. It got wet at {road}', '. I kept it in my boot the whole way', '. The photo\'s old', '. Careful, it\'s the only one I have', '. Everything\'s on there'],
  // "Are you carrying any weapons or contraband?"
  clean: [
    { t: '[No|Nothing|Nothing like that]. [I\'ve got {carry}|Just {carry}|All I have is {carry}].' },
    { t: '[No|Nothing]. [I traded my knife for food weeks ago|I sold everything for {ate}|You can check].' },
    { t: '[No, {addr}|Nothing at all]. [I\'m a {job}, not a soldier|I came here to get away from all that].' },
  ],
  cleanLie: [
    { t: '[N-no|No|What? No]. [Nothing|Why would I|Nothing at all]...' },
    { t: '[Of course not|Nothing. Why do you ask|No, no. Definitely not]?' },
    { t: '[Just {carry}|Only my clothes]. [That\'s all|Honest]. [Why?|]' },
  ],
  // "Have you been bitten, or exposed to radiation?"
  healthy: [
    { t: '[No|Never|No bites, no scratches]. [I stayed away from the dead zones|I went around {road}|I\'ve been careful].' },
    { t: '[I\'m healthy|I\'m fine], [I promise|you can check|I\'d know].' },
  ],
  healthyLie: [
    { t: '[No|I\'m fine|N-no]... [why would you ask that?|it\'s just a rash.|I\'m just tired.|it\'s nothing.]' },
    { t: '[Can we hurry this up|Is that really necessary|Do I look sick]? [I\'m fine|I\'m not sick].' },
  ],
  whereGo: [
    { t: '[Okay|Right]. [Where do I go?|Which way?|Through there?|Which door?]' },
    { t: '[Decon? What happens there?|Do I just follow the corridor?|And then what?|Is it far?]' },
  ],
  whereGoExpect: [
    { t: '[Decontamination, right?|The wash room, yes?|Strip and wash.] [I know the drill|I heard about this|They told us at {origin}].' },
    { t: '[Down the corridor. Got it.|I know where to go.|Here we go, then.]' },
  ],
  stripSurprise: [
    { t: '[Wait|Hold on|What]... [you want me to undress?|everything?|here? In front of you?]' },
    { t: '[Nobody said anything about this!|Is this really necessary?|They didn\'t do this at the other checkpoints!]' },
    { t: '[I walked {days}|I came all the way from {origin}] [for this|to be stripped]?', if: not(T('shy')) },
  ],
  stripExpect: [
    { t: '[I know, I know|Fine|Right]. [Clothes off|Standard procedure|Let\'s get it over with].' },
    { t: '[I heard you\'d do this|I figured this was coming|They warned us on the road]. [Go ahead|Fine].' },
  ],
  stripStart: [
    { t: '[Do I really have to|All of it|Right now]?' },
    { t: '[Okay... okay|Alright|Fine]. [Just be quick|It\'s freezing in here].' },
  ],
  admit: [
    { t: '[Thank you|{thanks}]! [I\'m really in?|I can\'t believe it|Finally... safe].', if: B('neutral', 'friendly') },
    { t: '[{days}|All the way from {origin}], and I\'m [in|actually in]. [Thank you|{thanks}].', if: B('neutral', 'friendly') },
    { t: '[I won\'t forget this|You\'re a good person|Thank you for treating me like a person]. [I hope we meet again inside|I\'ll look out for you in there].', if: B('friendly') },
    { t: '[I\'m going to find {looking}|{looking} is in there somewhere]. [Thank you|Thank you, really].', if: and(has('looking'), B('neutral', 'friendly')) },
    { t: '[Took long enough|Great. Can I go now|Don\'t expect a thank you].', if: B('hostile') },
  ],
  deny: [
    { t: '[No! Please!|You can\'t do this!|Please, I have nowhere to go!]', if: not(B('hostile')) },
    { t: '[I can\'t go back to {origin}|There\'s nothing left in {origin}|I won\'t survive another {days} out there]. [Please|Please, I\'m begging you].', if: not(B('hostile')) },
    { t: '[I thought you were on my side|Please, reconsider|What did I do wrong]?', if: B('friendly') },
    { t: '[You\'ll pay for this|I hope you rot in there|Monster|You\'ll regret this].', if: B('hostile') },
  ],
  tank: [
    { t: '[A tank?|In there?] [What\'s wrong with me?|Is it serious?|Will I be okay?]', if: not(B('hostile')) },
    { t: '[Was it {road}?|Is it from the road?|I knew something was wrong]. [How long will it take?|Will it hurt?]', if: not(B('hostile')) },
    { t: '[If you think it\'s best|Please look after me|I trust you]...', if: B('friendly') },
    { t: '[You\'re locking me in a tube?!|This is insane.|I\'m not sick!]', if: B('hostile') },
  ],
  interro: [
    { t: '[Questioning? For what?|I can explain!|This is a mistake.|Wait, wait...]', if: not(B('hostile')) },
    { t: '[I\'ll tell them everything|I understand|Okay... okay].', if: B('friendly') },
    { t: '[You\'re making a big mistake|I knew you never believed me|Typical].', if: B('hostile') },
  ],
  dressed: [
    { t: '[Finally|Much better|Ah, warm clothes]. [Thank you|{thanks}].', if: not(B('hostile')) },
    { t: '[Warm at last|First clean clothes since {origin}|I feel like a person again]!', if: B('neutral', 'friendly') },
    { t: '[About time|Whatever].', if: B('hostile') },
  ],
  release: [
    { t: '[I feel... better|My head is so clear now|Am I cured? Really]?' },
    { t: '[How long was I in there?|What day is it?|Did I miss anything?]' },
  ],
  burn: [
    { t: '[Those are my only clothes|I wore that all the way from {origin}|That got me through {road}]!', if: not(B('friendly')) },
    { t: '[If you say so|Better safe, I guess|I trust you]...', if: B('friendly') },
    { t: '[Unbelievable|You just burn whatever you like|I\'ll freeze because of you].', if: B('hostile') },
  ],
  confiscate: [
    { t: '[Hey, I need that|That\'s for protection|It\'s not what it looks like]!', if: not(B('friendly')) },
    { t: '[I carried that from {origin}|That kept me alive on the road]!', if: B('neutral', 'hostile') },
    { t: '[Rules are rules|I understand|Fair enough].', if: B('friendly') },
    { t: '[Thief|Of course you\'d take it|You\'re enjoying this, aren\'t you]!', if: B('hostile') },
  ],
  returnItem: [
    { t: '[Thank you|Oh, good|{thanks}]. [That means a lot|I was so worried about that].', if: not(B('hostile')) },
    { t: '[Finally|Took you long enough].', if: B('hostile') },
  ],
  // filling silences while they wait
  chatter: [
    { t: '[How much longer?|Is it always this chilly in here?|Do you get many people through here?|Nice place. Very... clean.]' },
    { t: '[Do they need {job}s inside?|Is there work for a {job} in there?|I was a {job} back in {origin}. Do you think that counts for anything?]' },
    { t: '[On the road I saw {saw}|Out past {road} I saw {saw}]. [I still think about it|Strange times|Never seen anything like it].' },
    { t: '[I\'ve lived on {ate} for weeks|All I\'ve had for days is {ate}]. [Is there food inside?|What do they eat in there?]' },
    { t: '[Have you always worked here?|Do you live inside the walls?|Do you ever get a day off?]', if: not(B('hostile')) },
    { t: '[I keep thinking about {who}|{who} would have liked to see this|I wish {who} was here].', if: has('lost') },
    { t: '[Do you know if {looking} made it in?|I hope {looking} is in there|{looking} came through here, I think. Maybe you met them].', if: has('looking') },
    { t: '[My feet are killing me|I could sleep for a week|I can\'t remember the last time I sat on a chair].' },
    { t: '[Is it raining in there too?|At least it\'s dry in here|I\'m still dripping, sorry].', if: has('rainy') },
    { t: '[{origin} isn\'t what it was|Have you ever been to {origin}?|Nobody\'s left in {origin} now, really].' },
    { t: '[Can I ask you something?|Sorry, I talk when I\'m nervous.|Is it normal to be this nervous?]', if: T('shy') },
    { t: '[Right. Still waiting.|Any time now.|I\'m not getting any younger.]', if: T('gruff') },
  ],
};
const KINDS = new Set(['greet', 'handover', 'clean', 'cleanLie', 'healthy', 'healthyLie', 'whereGo', 'whereGoExpect', 'stripSurprise', 'stripExpect', 'stripStart', 'admit', 'deny', 'tank', 'interro', 'dressed', 'release', 'burn', 'confiscate', 'returnItem', 'chatter']);
export const gateKinds = KINDS;

// a line for a moment of the inspection, or null when there's no grammar for it
export function gateLine(kind, run, game) {
  if (!KINDS.has(kind) || !run?.spec) return null;
  const spec = run.spec, I = idiolectOf(spec), w = I.words, f = facts(spec);
  const favor = run.favor ?? 0;
  const ctx = {
    tone: toneOf(spec), pers: spec.personality, band: favor > 35 ? 'friendly' : favor < -35 ? 'hostile' : 'neutral',
    rainy: !!game?.rainy, days: numWord(f.roadDays), ...f,
    hello: w.hello, addr: w.address, thanks: w.thanks, yes: w.yes, good: w.good,
  };
  return freshest(() => tidy(expand(`{${kind}}`, G, ctx)), (run.saidLog ||= []));
}

export const gateWords = () => tableWords(G, HOW, ROAD, SAW, ATE, CARRY, WHO_RE.map((x) => x[1]));
