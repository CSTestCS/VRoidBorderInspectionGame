// Checkpoint talk, built from the visitor's own story: where they came from and how, how long
// the road was, what they did before, who they lost or are looking for, what the weather was
// doing, how they feel about the officer, and their own way of talking (idiolect.js). Each moment
// of the inspection has a grammar, and every personality adds touches of its own (FLAIR): a
// hothead and a drunk don't just say things differently, they say different things. The game
// falls back to its written pools now and then (picked least-recently-heard, fresh.js).
import { expand, tidy, freshest, tableWords } from './grammar.js';
import { idiolectOf } from './idiolect.js';
import { RNG } from '../util.js';
import { TONE } from '../data.js';

const toneOf = (spec) => TONE[spec?.personality] || 'shy';
const has = (k) => (c) => !!c[k];
const T = (...v) => (c) => v.includes(c.tone);
const B = (...v) => (c) => v.includes(c.band);
const P = (...v) => (c) => v.includes(c.pers);
const F = (c) => c.female;
const M = (c) => !c.female;
const and = (...fs) => (c) => fs.every((f) => f(c));
const not = (f) => (c) => !f(c);
const eq = (k, ...v) => (c) => v.includes(c[k]);

// the visitor's road, fixed for each person
const HOW = ['walked', 'walked most of it', 'rode a trader\'s cart part of the way', 'came up the river on a barge', 'hitched with a caravan', 'walked, mostly at night', 'followed the old rail line', 'pushed a handcart the whole way', 'rode with a salvage crew', 'came over the hills on foot'];
const ROAD = ['the dust storms', 'the river crossing', 'the dead towns', 'the old highway', 'the salt flats', 'the burnt forest', 'the bridges', 'the checkpoints on the way', 'the flooded valley', 'the glass fields', 'the pylons', 'the quarry road'];
const SAW = ['a whole town just empty', 'raiders on the ridge', 'a herd of wild horses', 'a fire that went on for days', 'the sky turn green one night', 'a family going the other way', 'a dog that followed me for a week', 'a broken bridge we had to swim around', 'a church with every window still whole', 'a field of sunflowers taller than me', 'a radio playing music in an empty house', 'two crows fighting over a ring'];
const ATE = ['boiled roots', 'nothing but crackers', 'tinned beans', 'whatever I could trade for', 'rainwater and bread', 'one rabbit, shared four ways', 'dandelions', 'cold porridge', 'old army rations', 'fish I caught with my hands'];
const CARRY = ['a coat and a blanket', 'what fits in my pockets', 'my papers and my boots', 'a photo and the clothes on my back', 'a water bottle and a lot of hope', 'a spoon and a sewing kit', 'a book I can\'t read any more', 'a whistle and a torch with no batteries'];
const MISS = ['a proper bed', 'hot food', 'clean water', 'a roof that doesn\'t leak', 'a door that locks', 'sleeping through the night', 'soap', 'dry socks'];

const WHO_RE = [[/sister/, 'my sister'], [/brother/, 'my brother'], [/mother/, 'my mother'], [/father/, 'my father'], [/husband/, 'my husband'], [/wife/, 'my wife'], [/kids|children/, 'my kids'], [/friend/, 'my friend'], [/caravan/, 'my caravan']];

function facts(spec) {
  const rng = new RNG(((spec.seed || 9) ^ 0x7a7e) >>> 0);
  const purpose = (spec.answers?.purpose || '').toLowerCase();
  const who = WHO_RE.find(([re]) => re.test(purpose))?.[1] || null;
  const lost = who && /didn't make it|killed|buried|lost|only one|holding the door/.test(purpose);
  return {
    origin: spec.identity?.origin || spec.card?.origin || 'the coast',
    job: (spec.identity?.occupation || 'drifter').toLowerCase(),
    roadDays: rng.int(3, 34), how: rng.pick(HOW), road: rng.pick(ROAD), saw: rng.pick(SAW), ate: rng.pick(ATE), carry: rng.pick(CARRY), miss: rng.pick(MISS),
    who, lost, looking: who && !lost && /made it|be with|find/.test(purpose) ? who : null,
  };
}
const numWord = (n) => (n <= 12 ? ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] + ' days' : n < 20 ? 'more than two weeks' : n < 30 ? 'nearly a month' : 'over a month');

// why someone came: a reason (from their own story) told in different words each time
const REASONS = {
  water: ['[The water at our camp went bad|Our well ran dry|The water in {origin} turned bad|Everyone in {origin} was getting sick from the water]', '[We\'d been drinking rainwater for weeks|We were boiling puddle water to drink|The pump gave out and nobody could fix it|I need somewhere with clean water]'],
  raiders: ['[Raiders burned my settlement|Raiders hit {origin}|They came at night and burned everything|The militia took {origin} apart]', '[There\'s nothing to go back to|They took the food, the tools, everything|I have nowhere else to go|I don\'t want to see that again]'],
  caravan: ['[My caravan was attacked|We were jumped on the road|Our caravan got hit out past {road}]', '[I was the only one who got away|I ran and didn\'t look back|I don\'t know if anyone else made it]'],
  loss: ['[I lost {lostWho}|I buried {lostWho} on the way|{lostWho} didn\'t make it|The road took {lostWho}]', '[It\'s just me now|They made me promise to keep going|I said I\'d get here for both of us|I don\'t want to talk about it much]'],
  family: ['{kin} [is already inside|made it in|came through here before me|wrote to me from in here]', '[I want to be with {them} again|They said there\'s room for me|I just want to see {them}|I haven\'t seen {them} in so long]'],
  skill: ['[I\'m a {skill}|I was a {skill} back in {origin}|I\'ve worked as a {skill} for years|I trained as a {skill}]', '[I can be useful in there|I can pull my weight|You must need a {skill}|Put me to work, I don\'t mind|I heard the Haven needs workers]'],
  storms: ['[The storms are getting worse out there|The last storm took half our roofs|You can\'t live out there with the storms now]', '[I need walls around me|Please|Next one would\'ve taken us with it]'],
  food: ['[There\'s no food left back home|The traders stopped coming|The fields failed again|We were down to {ate}]', '[That\'s how you know a town is dying|{origin} is dying|There\'s nothing left to eat out there]'],
  radiation: ['[The radiation counts keep climbing back home|The counter wouldn\'t stop clicking in {origin}|The fallout reached {origin}]', '[I couldn\'t stay|Staying would\'ve killed me|I left while I still felt fine]'],
  sickness: ['[The sickness reached our town|A fever went through {origin}|People started getting sick in {origin}]', '[I left before it got me|I got out while I still could|I\'m clean, I swear. I left early]'],
  stalked: ['[Something is out there|Something was following the caravans|There\'s something in the dark out there]', '[I had to get away|I\'m not going back out there|It doesn\'t stop at night]'],
  kids: ['[I want my kids to grow up somewhere with walls|My kids deserve walls around them|The children need somewhere safe]', '[That\'s all I want|I\'ll do anything for that|They\'re all that matters]'],
  broadcast: ['[A radio broadcast said the Haven was taking people in|I heard it on the radio|They said this is the last safe city|They said the Haven is the only safe place left]', '[So here I am|I hope it\'s true|Is it true?|I had to see for myself]'],
  alone: ['[I\'ve got nobody left out there|There\'s no one left|Everyone I knew is gone]', '[Nobody|This is all there is now|So, here I am]'],
  cutoff: ['[The bridge near {origin} collapsed|The road out of {origin} washed away|We were cut off for months]', '[Nobody could get in or out|The supplies stopped coming|I finally found a way through]'],
  tired: ['[I\'ve been walking for {days}|I\'m so tired|I haven\'t slept properly in weeks|I\'m tired of being afraid every night]', '[I just want to sleep somewhere safe|I can\'t go any further|I don\'t want to keep watch any more]'],
  fresh: ['[New start|Everyone deserves a fresh start|There\'s nothing left to do out there|My settlement broke up]', '[Right?|I want to see everything|This seemed the sensible choice|I heard there\'s music inside]'],
  roof: ['[My roof fell in|My house came down around me]', '[Happy?|There. Satisfied?|Simple as that]'],
  worse: ['[Because everywhere else is worse|What else is there]', '[Obviously|Isn\'t it obvious?]'],
  evasive: ['[Why do you need to know?|Same as everyone. Safety. Supposedly|What kind of question is that?]', '[Next question|Does it matter?|You first]'],
  thrown: ['[The last place threw me out|They kicked me out of {origin}]', '[It wasn\'t my fault, alright?|Long story. Not my fault|I want to start over somewhere people don\'t wind me up]'],
  goat: ['[Well, it\'s a long story|Oh, where do I start]', '[It starts with a goat|There was a goat involved. And a well|Everyone at the market said I should come]'],
  brewery: ['[The tavern burned down|My bar closed. Burned. Tragic]', '[*hic*|Do you have a brewery? I heard you have a brewery]'],
  flirt: ['[I heard the Haven has the best-looking guards|Looking for a fresh start]', '[I had to check|And maybe someone to share it with|So far, so good]'],
  prove: ['[Everyone said I\'d never make it here|They say the Haven only takes the best]', '[I did. Fastest of my caravan|So, here I am|Beat everyone else here, too]'],
  tsun: ['[N-no reason!|It\'s not like I missed having a roof]', '[I was just in the area|I just... want one. That\'s all|D-don\'t read into it]'],
  safe: ['[I just want somewhere safe|A bed and four walls|Somewhere I don\'t have to keep watch|Safety, same as everyone]', '[That\'s all|I don\'t want much|Is that too much to ask?]'],
};
const REASON_RE = [['goat', /goat|market said/], ['brewery', /tavern|brewery/], ['flirt', /best-looking|share it with/], ['prove', /never make it|only takes the best/], ['tsun', /no reason|not like i missed/],
  ['evasive', /why do you need|supposedly/], ['thrown', /threw me out|wind me up/], ['roof', /roof fell/], ['worse', /everywhere else is worse/], ['stalked', /something is out there|following/],
  ['loss', /didn't make it|buried|passed|killed|fever/], ['water', /water|well ran dry/], ['caravan', /caravan was attacked/], ['raiders', /raider|militia/], ['family', /inside|made it in|be with|join/],
  ['skill', /medic|teacher|tutor|cook|farm|generator|engineer|gardens|plants|workers|can work|skills|fast worker/], ['storms', /storm/], ['food', /food|traders/], ['radiation', /radiation/],
  ['sickness', /sickness/], ['kids', /kids|children/], ['broadcast', /broadcast|was told|they said|last safe/], ['alone', /nobody/], ['cutoff', /bridge|cut off/],
  ['tired', /walking|sleep|tired|afraid|keep watch|drainpipe|kill me|go any further/], ['fresh', /new start|one, right|nothing left to do|stable|disbanded|sensible|music|see everything|start over/]];
const SKILL_RE = [[/medic/, 'medic'], [/teacher/, 'teacher'], [/tutor/, 'tutor'], [/cook/, 'cook'], [/farm|grow food/, 'farmer'], [/generator|wires|radios/, 'mechanic'], [/engineer/, 'engineer'], [/gardens|plants/, 'gardener']];
function reasonOf(spec, f) {
  const p = (spec.answers?.purpose || '').toLowerCase();
  let reason = REASON_RE.find(([, re]) => re.test(p))?.[0] || 'safe';
  if (reason === 'loss' && f.who === 'my caravan') reason = 'caravan';
  return { reason, skill: SKILL_RE.find(([re]) => re.test(p))?.[1] || f.job, kin: f.who && f.who !== 'my caravan' ? f.who : 'my family', lostWho: f.who && f.who !== 'my caravan' ? f.who : 'my family', them: /sister|mother|wife/.test(f.who) ? 'her' : /brother|father|husband/.test(f.who) ? 'him' : 'them' };
}
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const ageWord = (n) => (n < 20 ? NUM[n] : TENS[Math.floor(n / 10)] + (n % 10 ? '-' + NUM[n % 10] : ''));
// ------------------------------------------------------------------------------------------------
const G = {
  // ---- small parts used everywhere
  hi: [{ t: '{hello}' }, { t: '[{hello}, {addr}|{addr}]' }, { t: '[Um|Uh|Oh], {hello}', if: T('shy') }, { t: '[Hey|Right]', if: T('bold', 'gruff') }],
  ok: ['Okay', 'Alright', 'Right', 'Fine', 'Sure', '{yes}'],
  okShy: ['O-okay', 'Okay... okay', 'Um, okay', 'Alright...', 'I... alright'],
  quick: ['Just be quick', 'Make it quick', 'Can we hurry this along', 'Let\'s get it over with', 'Quick as you can', 'Don\'t drag it out'],
  embar: ['This is so embarrassing', 'This is humiliating', 'I want the floor to swallow me', 'I can\'t believe this is happening', 'Nobody warned me about this part', 'I\'ve never been so red in my life'],
  noLook: ['Please don\'t stare', 'Don\'t look', 'Could you not look', 'Eyes up, please', 'Try not to look', 'Look at the wall or something'],
  cold: ['It\'s freezing', 'It\'s cold in here', 'I\'m freezing', 'The floor\'s like ice', 'There\'s a draught right on me', 'My teeth are going'],
  eek: ['Eek', 'Ah', 'Whoa', 'Hey', 'Gah', 'Ack', 'Oh', 'Ooh', 'Woah'],
  ow: ['Ow', 'Ah', 'Ouch', 'Ngh', 'Agh', 'Hss', 'Ow, ow'],
  warmIs: ['it\'s warm', 'it\'s actually warm', 'that\'s warm', 'warm water', 'it\'s not cold', 'that\'s lovely and warm', 'it\'s properly warm'],
  roadRef: ['on the road', 'out past {road}', 'since {origin}', 'in {days} of walking', 'the whole way here', 'since I left {origin}'],
  roadHard: ['I slept in a ditch at {road}', 'I crossed {road} on foot', 'I lived on {ate} out there', 'I walked {days}', 'I came all the way from {origin}', 'I got through {road}'],

  roadBit: [
    { t: '[I\'ve come from {origin}|I came up from {origin}|All the way from {origin}].' },
    { t: '[{days} on the road|{days} walking|{days} since {origin}].' },
    { t: 'I {how} from {origin}.' },
    { t: '[The road through {road} nearly finished me|Getting through {road} was the worst of it|I lost a boot at {road}].' },
  ],
  want: [
    { t: '[Is this the way in?|I\'d like to come in.|I was told to report here.|Is this where I get checked?|I\'m here to come in, if you\'ll have me.]' },
    { t: '[Please, I need somewhere safe.|Please tell me there\'s room.|I just want to be inside the walls.|Is there space for one more?]', if: T('shy') },
    { t: '[Let\'s get this done.|What do you need from me?|Where do I sign?|Ask me whatever you need.]', if: T('bold', 'gruff') },
    { t: '[I\'m looking for {looking}. They came here.|Is {looking} in there? Please say yes.]', if: has('looking') },
  ],
  wet: [{ t: '[Sorry, I\'m dripping.|It\'s pouring out there.|I\'m soaked through.|Is it always raining here?|I\'ve got half the rain in my boots.]' }],
  greet: [
    { t: '{hi}. {roadBit} {want}' },
    { t: '{hi}. {want}' },
    { t: '{hi}. {wet} {want}', if: has('rainy'), w: 2 },
    { t: '[Finally|At last|Oh, thank goodness]. [A real person|The gate|Walls]. {roadBit}', if: not(T('gruff')) },
    { t: '[Is it safe in there?|Is it really safe in there?|They say it\'s safe in there. Is it?] {roadBit}', if: T('shy') },
    { t: '{hi}. [I can work|I\'m a {job}|I was a {job} in {origin}]. [I\'ll be useful inside|You need {job}s, right?]', if: T('bold') },
    { t: '{hi}. [I\'ve been dreaming about {miss} for {days}|All I want is {miss}|Tell me there\'s {miss} in there].' },
    { t: '[{hello}|Evening|Morning]. [Before you ask, yes, I\'m tired|Don\'t mind the smell, it\'s the road|Sorry about the state of me].', if: not(T('shy')) },
  ],
  handover: [
    { t: '[Here\'s my card|My papers|My ID|Here you go|There you are|This is me]{cardBit}.' },
    { t: '[This is me|That\'s me|Here], {addr}{cardBit}.' },
    { t: '[{ok}|Right], [here|there|one card]. {cardTail}' },
    { t: '[It\'s all on there|Everything\'s in order|You\'ll find it\'s all correct|Check it all you like]. {cardTail}', if: T('bold', 'gruff') },
    { t: '[H-here|Um, here|Here, sorry]{cardBit}.', if: T('shy') },
  ],
  cardBit: ['', '', '. It\'s a bit worn', '. It got wet at {road}', '. I kept it in my boot the whole way', '. The photo\'s old', '. Careful, it\'s the only one I have', '. Everything\'s on there', '. Sorry about the corner', '. I had it sewn into my coat'],
  cardTail: ['', 'The photo doesn\'t do me justice.', 'I looked better when they took that.', 'It\'s been through {road} with me.', 'Mind the crease.', 'That\'s the only copy.', 'I hope it\'s still readable.'],

  // "Are you carrying any weapons or contraband?"
  clean: [
    { t: '[No|Nothing|Nothing like that]. [I\'ve got {carry}|Just {carry}|All I have is {carry}].' },
    { t: '[No|Nothing]. [I traded my knife for food weeks ago|I sold everything for {ate}|You can check].' },
    { t: '[No, {addr}|Nothing at all]. [I\'m a {job}, not a soldier|I came here to get away from all that].' },
    { t: '[Nothing. Search me if you like|Not a thing. I\'ve nothing left to carry|No. Everything I had went at {road}].' },
  ],
  cleanLie: [
    { t: '[N-no|No|What? No|Nn-no]. [Nothing|Why would I|Nothing at all|Of course not]...' },
    { t: '[Of course not.|Nothing. Why do you ask?|No, no. Definitely not.|Why would you even ask that?]' },
    { t: '[Just {carry}|Only my clothes|Just what I\'m wearing]. [That\'s all|Honest|Really]. [Why?|]' },
    { t: '[Me? No|Nothing like that], [I swear|on my life|I promise]. [Can we move on?|Next question?|]' },
    { t: '[Who told you that|What have you heard|Did somebody say something]? [I\'ve got nothing|There\'s nothing].' },
    { t: '[Nothing|No]... [well|I mean|that is], [nothing that matters|nothing dangerous|nothing you\'d care about].' },
  ],
  // "Have you been bitten, or exposed to radiation?"
  healthy: [
    { t: '[No|Never|No bites, no scratches]. [I stayed away from the dead zones|I went around {road}|I\'ve been careful|I slept up trees when I had to].' },
    { t: '[I\'m healthy|I\'m fine|Fit as anything], [I promise|you can check|I\'d know|look at me].' },
    { t: '[Not a scratch|Nothing], [not even at {road}|in {days}|the whole way]. [I was lucky|I kept my head down|I kept moving].' },
    { t: '[No. The worst I\'ve got is blisters|Only blisters. Lots of blisters|Sunburn, maybe. Nothing else].' },
  ],
  healthyLie: [
    { t: '[No|I\'m fine|N-no]... [why would you ask that?|it\'s just a rash.|I\'m just tired.|it\'s nothing.|it\'s the cold, that\'s all.]' },
    { t: '[Can we hurry this up|Is that really necessary|Do I look sick|Why does everyone keep asking that]? [I\'m fine|I\'m not sick|I\'m healthy].' },
    { t: '[A bite? No|Bitten? Me? No|Radiation? No]. [I scraped my arm on a fence|That\'s from a branch|It\'s an old scar|A dog nipped me, that\'s all]. [It\'s nothing.|]' },
    { t: '[I feel fine|I\'m perfectly well|Never better], [really|honestly|I swear]. [Just a bit warm|Just tired from {road}|Just hungry].' },
    { t: '[What? No. No|Nothing like that], [I\'d tell you|I\'d say|you\'d see it]. [Wouldn\'t you?|Right?|]' },
  ],

  // sent from the window to decontamination
  whereGo: [
    { t: '[{ok}|Right|Um]. [Where do I go?|Which way?|Through there?|Which door?|Where now?|Then where?]' },
    { t: '[Decon? What happens there?|Do I just follow the corridor?|And then what?|Is it far?|What\'s decontamination, exactly?]' },
    { t: '[Down there? The door on the left?|Past the window, then?|Do I knock, or just go in?|Should I take my bag?|Do I wait for someone in there?]' },
    { t: '[Wash first? Fair enough after {road}|A wash? I won\'t argue, not after {days}|Decontamination. Right. I probably need it].', if: not(T('shy')) },
    { t: '[Is someone going to be in there with me?|Will it hurt?|Is it... is it safe?|I go in alone?]', if: T('shy') },
    { t: '[Right, I\'m going|Fine. Which door|Point me the way], [then|{addr}].', if: T('gruff') },
    { t: '[Lead on|Point the way and I\'m off|Into the next room, then]! [What\'s in there?|Is it warm?|]', if: T('bold') },
  ],
  whereGoExpect: [
    { t: '[Decontamination, right?|The wash room, yes?|Strip and wash.|Decon. I know.] [I know the drill|I heard about this|They told us at {origin}|Every gate does it].' },
    { t: '[Down the corridor. Got it.|I know where to go.|Here we go, then.|Same as every gate. Fine.]' },
    { t: '[I heard there\'s warm water here|Somebody on the road said you wash people properly here|They said the wash here is warm]. [Is it true?|I hope so.|Lead on.]' },
    { t: '[Third gate this month|I\'ve done this at {road}|Did this twice on the way]. [I know how it goes|No surprises].' },
  ],
  // first piece of clothing comes off
  stripSurprise: [
    { t: '[Wait|Hold on|What|Hang on]... [you want me to undress?|everything?|here? In front of you?|all of it?|my clothes too?]' },
    { t: '[Nobody said anything about this!|Is this really necessary?|They didn\'t do this at the other checkpoints!|Is this normal here?]' },
    { t: '[I walked {days}|I came all the way from {origin}|I got through {road}] [for this?|to be stripped?|to stand here in my smalls?]', if: not(T('shy')) },
    { t: '[Undress? I... I thought it was just a wash|Strip? Nobody told me|Off? All of it?]. [{embar}|Oh no].', if: T('shy') },
    { t: '[You\'re joking|Seriously|You can\'t be serious]. [In front of you?|Right here?|With that window?]', if: T('bold', 'gruff') },
  ],
  stripExpect: [
    { t: '[I know, I know|{ok}|Right|Yes, yes]. [Clothes off|Standard procedure|Let\'s get it over with|Same as everywhere].' },
    { t: '[I heard you\'d do this|I figured this was coming|They warned us on the road|Somebody at {road} told me about this]. [Go ahead|{ok}|I\'m ready].' },
    { t: '[Off it all comes|Here we go|Clothes first, then the wash]. [{cold} though|At least it\'s quick|I\'ve nothing to hide].' },
    { t: '[Not my first gate|I\'ve stripped at worse places than this|After {road}, a little cold doesn\'t scare me]. [Go on|{ok}].', if: T('bold', 'gruff') },
    { t: '[I knew it was coming and I\'m still red|I thought I was ready for this|Even knowing, it\'s still awkward]. [{okShy}|I\'ll manage].', if: T('shy') },
  ],
  stripStart: [
    { t: '[Do I really have to?|All of it?|Right now?|Everything?|Even the socks?]' },
    { t: '[{okShy}|{ok}|Fine]. [{quick}|{cold}].' },
  ],
  // each piece of clothing, as it comes off (ctx: g = what it is, cat, nth)
  remove: [
    { t: '[Here|There|Take it|There you go|The {g}]{garmentBit}.', w: 2 },
    { t: '[{ok}|Mm-hm|Right]. [Next|What next|That\'s off|Done].' },
    { t: '{garmentLine}', w: 3 },
  ],
  garmentBit: ['', '', '', ', careful', '. Mind it', '. It\'s seen better days', '. Sorry about the state of it', '. It\'s still damp from {road}', '. Don\'t lose it'],
  garmentLine: [
    { t: '[My {g}. Careful|Mind the {g}. Careful|Here. The {g}. Careful].', if: eq('cat', 'outer', 'accessory') },
    { t: '[Careful, I can barely see without them|Don\'t scratch them, please|Everything\'s gone blurry now|You\'re a smudge to me now, {addr}].', if: eq('cat', 'glasses') },
    { t: '[My hair\'s a mess under there|There. Don\'t laugh at the hair|Hat hair. Sorry|I\'ve had that on for {days}].', if: eq('cat', 'hat') },
    { t: '[My hands are freezing now|Here. My fingers are blue|Gloves. I\'ll want those back].', if: eq('cat', 'gloves') },
    { t: '[Finally, these were killing me|Sorry about the smell|Mind the mud|They\'ve walked {days}|There. My poor feet|Careful, the soles are coming off].', if: eq('cat', 'shoes') },
    { t: '[The floor is so cold|Brr. Okay|Ugh, these were soaked|Don\'t look at the holes|My toes!].', if: eq('cat', 'socks') },
    { t: '[Here. It\'s heavy|Careful, it\'s old|{ok}, take it|It kept me alive at {road}|That coat\'s been my bed for {days}].', if: eq('cat', 'outer') },
    { t: '[Do I have to? ...{okShy}. {noLook}|My {g}... {embar}|Can you at least look away for a second?|Oh god. Okay. Okay].', if: and(eq('cat', 'top'), F) },
    { t: '[{ok}. Here|Here. {cold}, you know|Fine. Shirt off|There. Don\'t mind the scars].', if: and(eq('cat', 'top'), M) },
    { t: '[My {g} too? Seriously|Please... {embar}|{noLook}. Please|I can\'t believe this|The {g} as well? {okShy}].', if: and(eq('cat', 'bottom'), F) },
    { t: '[Really? ...Fine|This is awkward|Okay, okay. No laughing|My {g}. There. {cold}].', if: and(eq('cat', 'bottom'), M) },
    { t: '[That\'s... all I\'m wearing|Please, make it quick. I\'m begging you|I feel so exposed|That\'s everything. {embar}].', if: and(eq('cat', 'onepiece'), F) },
    { t: '[That\'s everything I\'ve got on|Really? Alright|There. All of it].', if: and(eq('cat', 'onepiece'), M) },
  ],
  removeExpect: [
    { t: '[Here|Next one|There you go|Mm-hm|{ok}|Take it|And the {g}|{g}, there].' },
    { t: '[Careful with that one|That one\'s pretty dirty, sorry|That one\'s been through {road}|Mind, it\'s wet|That one smells of smoke].' },
    { t: '[Almost done|Nearly there|Not much left|One less thing to carry].' },
  ],
  removeLast: [
    { t: '[...Happy now?|Is that everything? {cold}.|Please just get this over with.|I\'ve never felt so exposed.]' },
    { t: '[That\'s it. That\'s all of it|Nothing left now|There. Every stitch]. [{noLook}|{quick}|{embar}].' },
    { t: '[Standing here in my smalls|In my underwear in front of a stranger|Just my underwear left], [after {days} on the road|at a gate|of all places]. [{embar}|Wonderful|Great].' },
  ],

  // the hose, the bath, the shower
  hoseStart: [
    { t: '{eek}! [Oh|Huh|Okay]... [{warmIs}|it\'s warm|that\'s warm].' },
    { t: '{eek}! [Warn me next time|You could have said|A bit of warning]! [Oh, {warmIs}.|]' },
    { t: '[Whoa - hey|Hey!|Oh!] [{ok}, that\'s actually nice|That\'s nicer than I expected|Okay, I\'ll allow it].' },
    { t: '[Warm water|Hot water]. [I forgot what that felt like|I haven\'t felt that since {origin}|First in {days}].' },
    { t: '{eek}! [Right in the ribs|That tickles|It\'s strong]! [...but {warmIs}.|]' },
  ],
  hoseExpect: [
    { t: '[Warm water. I have dreamed about this|Go ahead. I\'m ready|Ahh. That\'s nice and warm|Mm, warm. {thanks}|{ok}, scrub away|First hot water in months].' },
    { t: '[{days} of dirt coming off|That\'s {road} washing off|That\'s the road washing off]. [Good riddance|Lovely|About time].' },
    { t: '[Ahh|Mm|Oh, yes]. [Do my back too|Don\'t stop|A bit longer, if you can].', if: T('bold') },
  ],
  hoseDressed: [
    { t: '[Hey! I\'m still dressed|My clothes! What are you doing|Seriously? I haven\'t even undressed yet|Stop it! You\'re soaking everything]!' },
    { t: '[Is this part of the procedure|Was that on purpose|Do you do this to everyone]?! [{cold} now|Now it\'s all wet and heavy|I\'ll never dry out].' },
    { t: '[Hey - cut that out|Point that somewhere else|Off! Off]! [My {wear} are soaked|That\'s all I have to wear].' },
  ],
  hoseDressedAgain: [
    { t: '[I just got my clothes back!|Oh, come on - they were finally dry!|Really? Again?!|What is wrong with you?!]' },
    { t: '[Now I have to walk around soaking wet.|Was that necessary?|Is this a joke to you?] [{cold}.|Great.|Thanks a lot.]' },
  ],
  hoseFace: [
    { t: '[Pfft - my face|Mmph|Hey, watch it|Not the eyes|I can\'t breathe|Bleh! In my mouth]!' },
    { t: '{ow}! [My nose|Right up my nose|In my ear]! [Aim lower|Lower, please|Watch where you point that].' },
  ],
  overhose: [
    { t: '[Are you done yet|How much longer|Is there anything left of me]?! [My skin is going wrinkly.|I\'m clean, I promise.|I\'m pruning.]' },
    { t: '[I think I\'m clean now. Very clean|Enough! Please|I\'m cleaner than I\'ve been in my life|That\'s enough water for a village].' },
  ],
  bathStart: [
    { t: '[A bath? A real bath?|Lie down in there? {ok}...|In the tub? Right now?|Is that... for me?|In there? All of me?]' },
    { t: '[I haven\'t had a bath in years|I haven\'t had a bath since {origin}|The last bath I had was a river at {road}]. [Really?|Is this real?|]' },
  ],
  bathExpect: [
    { t: '[A bath. I heard about this part|In I go, then|{ok}. Into the tub|They said there would be a bath].' },
    { t: '[I\'ve been looking forward to this since {road}|Somebody on the road swore the baths here were warm|Finally. I was promised a bath].' },
  ],
  bathWater: [
    { t: '[Oh|Ahh|Mm]. [Warm water... this is nice|It\'s warm|That\'s the right temperature|This is nice. Really nice].' },
    { t: '[Oh, that\'s hot! ...No, it\'s fine. It\'s good|Ooh, a little cold at first. Better now|Warm... I forgot what this feels like].' },
    { t: '[I could stay in here all day|Wake me when it\'s over|Don\'t let me fall asleep|Every ache from {road} just melted].' },
  ],
  showerStart: [
    { t: '[Whoa - from above!|{eek}! Oh, {warmIs}.|A shower! [Okay, okay|Alright, alright|Right].|{eek}! Warn me next time!|Rain, but warm!|From the ceiling? Clever.]' },
  ],

  // the inspection: arms, turning, the light
  armsUp: [
    { t: '[Like this?|{ok}.|Sure.|Arms up, got it.|How long do I hold this?|Up they go.|This high?|Higher?]' },
    { t: '[{ok}|Right]. [My shoulders are killing me|Don\'t take too long|My arms are shaking|I\'ll try to hold still].' },
    { t: '[Like a scarecrow?|Am I surrendering?|Is this a stick-up?|Reach for the sky, then].', if: T('bold') },
  ],
  armsDown: [{ t: '[{thanks}.|Phew.|{ok}.|Oh, thank goodness.|That\'s better.|My poor arms.|Down? Good.|Ahh.]' }],
  turn: [
    { t: '[Turning around.|{ok}.|Like this?|This way?|All the way round?|Facing the wall?|Slowly?]' },
    { t: '[Round I go|My back, then|You want the other side?]. [{quick}|Mind the scars|There].' },
  ],
  flashlight: [
    { t: '{ow}, [my eyes|that\'s bright|I\'m seeing spots]!' },
    { t: '[Hey, that\'s bright|Could you not|Ugh, I\'m seeing spots|Not in my eyes|That\'s a lot of light]!' },
    { t: '[I can\'t see a thing now.|Everything\'s purple.|Was that necessary?|Now I\'m blind.] [{ow}.|Ugh.]' },
  ],

  // verdicts
  admit: [
    { t: '[Thank you|{thanks}]! [I\'m really in?|I can\'t believe it|Finally... safe|I\'m in. I\'m actually in].', if: B('neutral', 'friendly') },
    { t: '[{days}|All the way from {origin}], and I\'m [in|actually in]. [Thank you|{thanks}].', if: B('neutral', 'friendly') },
    { t: '[I won\'t forget this|You\'re a good person|Thank you for treating me like a person]. [I hope we meet again inside|I\'ll look out for you in there].', if: B('friendly') },
    { t: '[I\'m going to find {looking}|{looking} is in there somewhere]. [Thank you|Thank you, really].', if: and(has('looking'), B('neutral', 'friendly')) },
    { t: '[Took long enough|Great. Can I go now|Don\'t expect a thank you|Finally].', if: B('hostile') },
    { t: '[{miss}! There\'ll be {miss}!|I\'m going to sleep for a week|Walls. Real walls]. [Thank you|{thanks}]!', if: not(B('hostile')) },
    { t: '[I wish {who} could see this|This is for {who}|{who} would have cried]. [Thank you|{thanks}].', if: and(has('lost'), not(B('hostile'))) },
  ],
  admire: [
    { t: '[You saved my life. I mean it|I would have died out there. Thank you, for everything|I\'ll tell everyone inside what you did for me|You didn\'t give up on me. Thank you].' },
    { t: '[I owe you everything|I\'ll never forget your face|Whatever you need, ever, ask me]. [Thank you|{thanks}].' },
  ],
  deny: [
    { t: '[No! Please!|You can\'t do this!|Please, I have nowhere to go!|No, no, no!]', if: not(B('hostile')) },
    { t: '[I can\'t go back to {origin}|There\'s nothing left in {origin}|I won\'t survive another {days} out there|I can\'t face {road} again]. [Please|Please, I\'m begging you].', if: not(B('hostile')) },
    { t: '[I thought you were on my side.|Please, reconsider.|What did I do wrong?]', if: B('friendly') },
    { t: '[You\'ll pay for this|I hope you rot in there|Monster|You\'ll regret this|I\'ll remember your face].', if: B('hostile') },
    { t: '[But {looking} is in there|What about {looking}]? [Please|You can\'t].', if: and(has('looking'), not(B('hostile'))) },
  ],
  tank: [
    { t: '[A tank?|In there?|In the water?] [What\'s wrong with me?|Is it serious?|Will I be okay?|How bad is it?]', if: not(B('hostile')) },
    { t: '[Was it {road}?|Is it from the road?|I knew something was wrong]. [How long will it take?|Will it hurt?|Will I wake up?]', if: not(B('hostile')) },
    { t: '[If you think it\'s best|Please look after me|I trust you]...', if: B('friendly') },
    { t: '[You\'re locking me in a tube?!|This is insane.|I\'m not sick!|I\'m not going in that thing!]', if: B('hostile') },
    { t: '[Can I breathe in there?|Is it cold?|Will someone be watching?|Can I come out if I panic?]', if: T('shy') },
  ],
  interro: [
    { t: '[Questioning? For what?|I can explain!|This is a mistake.|Wait, wait...|What? Why?|What did I say?]', if: not(B('hostile')) },
    { t: '[I\'ll tell them everything|I understand|{ok}... {ok}|I\'ve nothing to hide, ask anything].', if: B('friendly') },
    { t: '[You\'re making a big mistake|I knew you never believed me|Typical|Here we go].', if: B('hostile') },
    { t: '[Is it about {road}?|Is this about my papers?|Who said what about me?|Did someone report me?]' },
    { t: '[A room with a table and a light, I bet|How long will it take?|Do I get a lawyer? Do you even have those?]', if: T('bold', 'gruff') },
  ],
  dressed: [
    { t: '[Finally|Much better|Ah, warm clothes|There we go]. [{thanks}|Thank you].', if: not(B('hostile')) },
    { t: '[Warm at last|First clean clothes since {origin}|I feel like a person again|Clothes! Dry clothes]!', if: B('neutral', 'friendly') },
    { t: '[About time|Whatever|Took long enough].', if: B('hostile') },
    { t: '[They smell of soap|They\'re still warm from the dryer|Someone even folded them]. [{thanks}|I could cry].', if: not(B('hostile')) },
  ],
  release: [
    { t: '[I feel... better.|My head is so clear now.|Am I cured? Really?|Everything\'s sharp again.|The fog\'s gone.]' },
    { t: '[How long was I in there?|What day is it?|Did I miss anything?|Is it still the same week?]' },
    { t: '[That was the strangest sleep|I dreamt about {origin} the whole time|I don\'t remember going under]. [{ok}|Am I out?]' },
    { t: '[Thank you, doctor|{thanks}|Thank you for watching over me]. [I feel new|I feel light|My legs are wobbly].' },
  ],
  burn: [
    { t: '[Those are my only clothes|I wore that all the way from {origin}|That got me through {road}|That was my mother\'s]!', if: not(B('friendly')) },
    { t: '[If you say so|Better safe, I guess|I trust you|If it has to go, it has to go]...', if: B('friendly') },
    { t: '[Unbelievable|You just burn whatever you like|I\'ll freeze because of you|Wonderful].', if: B('hostile') },
    { t: '[Wait - you\'re burning it?|Oh no...|Was it that bad?|Can\'t you wash it?]', if: not(B('hostile')) },
  ],
  burnedAll: [
    { t: '[Where are my clothes|My things|Everything]? [Burned? All of them?|Gone?|You burned everything?]' },
    { t: '[What am I supposed to wear now?|I have nothing to wear!|Not even my shirt?] [{embar}.|{cold}.]' },
  ],
  confiscate: [
    { t: '[Hey, I need that|That\'s for protection|It\'s not what it looks like|Come on]!', if: not(B('friendly')) },
    { t: '[I carried that from {origin}|That kept me alive on the road|I traded {ate} for that]!', if: B('neutral', 'hostile') },
    { t: '[Rules are rules|I understand|Fair enough|I figured you would].', if: B('friendly') },
    { t: '[Thief|Of course you\'d take it|You\'re enjoying this, aren\'t you|Add it to your collection]!', if: B('hostile') },
  ],
  returnItem: [
    { t: '[Thank you|Oh, good|{thanks}|Oh, thank goodness]. [That means a lot|I was so worried about that|I\'d have been lost without it].', if: not(B('hostile')) },
    { t: '[Finally|Took you long enough|Mine, thanks].', if: B('hostile') },
    { t: '[It\'s come all the way from {origin}|That\'s been with me since {road}|I\'ve had it since {origin}]. [{thanks}|Thank you].', if: not(B('hostile')) },
  ],
  packageFound: [
    { t: '[Please, I needed to get that inside|Someone made me carry it. I swear|Fine. Take it|That wasn\'t mine].' },
    { t: '[It was taped there by someone else|A man at {road} paid me to bring it|I don\'t even know what\'s in it]! [Really!|I swear!]' },
  ],
  tickPull: [
    { t: '{ow}! [What was that?!|Was that ON me?!|That stung!|What did you pull off me?!]' },
    { t: '[Ugh. Ugh|Gross|Disgusting]! [Get them all off!|Are there more?|How long was that there?]' },
    { t: '[{thanks}. I think.|Thank you... I think.|Is it out? Properly out?]' },
  ],
  tickBurrow: [
    { t: '[Ah - something\'s biting|Ow, ow! What is that|Something just dug into me]! [It\'s going IN|It burns|Get it out]!' },
  ],

  // sweat, fear, accidents, bared skin
  sweat: [
    { t: '[Sorry. I\'m sweating buckets.|Is it hot in here, or is it me?|I must look awful. It\'s the nerves.|Ugh, I\'m drenched.|Could I get some water?]' },
    { t: '[I\'m dripping|My hands won\'t stop sweating|I sweat when I\'m nervous]. [Sorry|{embar}|Don\'t mind me].' },
  ],
  sweatHeat: [{ t: '[The heaters are lovely, but I\'m melting|It\'s like a sauna in here now|Could you turn the heat down a touch|I\'m roasting in here].' }],
  terrified: [
    { t: '[P-please... I didn\'t do anything|What\'s going to happen to me|I don\'t want to die. Please|I\'ll do anything you say. Anything].' },
    { t: '[Please don\'t hurt me|Don\'t send me back out there|I\'ll be good, I promise|I can\'t stop shaking]...' },
  ],
  soil: [
    { t: '[Oh no... oh no, no, no|I - I\'m so sorry|Please don\'t look at me. Please|I want to disappear]...', if: T('shy') },
    { t: '[Oh god. Oh god, I didn\'t - I\'m sorry|Please... please just pretend you didn\'t see that|That\'s never happened before. Never].', if: T('bold') },
    { t: '[...Don\'t. Don\'t say anything|Just - give me a moment. Please|Damn it... damn it].', if: T('gruff') },
    { t: '[I was so scared|I couldn\'t hold it|It just happened|My body just... did it], [I\'m sorry|I\'m so sorry|forgive me]...' },
    { t: '[Not here. Not in front of you|Of all the places|Not now, please not now]. [{embar}|I want to die|Please, look away].' },
    { t: '[I\'m a grown {adult}|I\'m not a child|I\'ve survived {road}], and [I just|I] [wet myself|lost it] [like a baby|in front of a stranger]...', if: not(T('shy')) },
    { t: '[Please... please don\'t tell anyone|You won\'t write this down, will you|Is this going in a report]?', if: T('shy') },
  ],
  soilAfter: [{ t: '[I\'m so sorry about the mess|Can I - can I please get cleaned up|Nobody can ever know about this|I\'m so ashamed|Please don\'t put that in your report].' }],
  soilArrived: [
    { t: '[I... had an accident on the way. I was terrified out there|Please don\'t ask about my trousers|Something chased me the last mile. I\'m sorry about the state of me|It was a bad night at {road}. Please don\'t ask].' },
    { t: '[I know how I smell|I know what you\'re thinking|Before you say anything], [something chased us at {road}|there were dogs at {road}|I heard raiders in the dark], and I [couldn\'t help it|lost control|just... let go]. [{embar}|Please don\'t write that down].' },
    { t: '[I haven\'t been able to change in {days}|There was nowhere to wash for {days}|I had no spare clothes], [and|so] [it\'s|I\'m] [a mess|a state|filthy]. [Sorry|I\'m so sorry|Please don\'t look].' },
  ],
  soilClothes: [{ t: '[Those... those need a proper wash. I\'m sorry|Please be careful with those. I\'m so sorry|Burn them. Please just burn them|{noLook}. Please].' }],
  soilExposed: [{ t: '[Please... don\'t look at them|I\'m so sorry... they\'re ruined|Can you just - take them away? Please|This is the worst day of my life].' }],
  sheer: [
    { t: '[W-wait... is it - can you see through it?!|Oh no, it\'s gone see-through!|Please don\'t look! The water made it -|I didn\'t know it did that when it\'s wet!|C-can I have a towel? Please?]', if: T('shy') },
    { t: '[Ha... okay, that\'s a lot more see-through than I planned on|Well. So much for modesty|Don\'t get any ideas. It\'s the water|Wow. Really leaving nothing to the imagination|Eyes up here, {addr}. Please].', if: T('bold') },
    { t: '[Don\'t. Say. A word|Stop staring. It\'s wet, that\'s all|Great. Is this part of the procedure too|Look somewhere else|Hurry up and finish].', if: T('gruff') },
  ],
  bare: [
    { t: '[I - I don\'t wear one... please don\'t stare|C-can I at least cover up? Please|I didn\'t think I\'d have to take everything off|Please... please look away|This is so humiliating].', if: T('shy') },
    { t: '[Yeah, I don\'t wear one. Got a problem with that?|Okay... this is more than I bargained for.|Hey - eyes up. I\'m still a person.|Not how I wanted to meet the Haven.|Just do your inspection fast, okay?]', if: T('bold') },
    { t: '[Don\'t you dare look|Get it over with|You\'ve seen enough|Not a word. Not one|Turn around. No? Fine. Fine].', if: T('gruff') },
  ],
  bareStare: [
    { t: '[P-please stop looking|Could I... could I please have something to cover up with|Please... I know you have to, but... please|I want to disappear]...', if: T('shy') },
    { t: '[{addr}. My face is up here.|Okay, you\'ve had a good look.|Seen enough yet?|Do you stare at everyone like this?]', if: T('bold') },
    { t: '[Stop. Staring|Eyes. Up|Done looking|Find somewhere else to look].', if: T('gruff') },
  ],
  bareArms: [
    { t: '[W-wait... do I have to? I don\'t have anything on under|P-please... can\'t I keep my arms like this? Please|I... okay... okay. {noLook}]...', if: T('shy') },
    { t: '[Seriously? You know I\'ve got nothing on up here, right? ...Fine|Ugh. Fine. Eyes on my face, {addr}. Please|You\'re really going to make me do this. {ok}. {ok}].', if: T('bold') },
    { t: '[...Is that necessary|...Fine. Make it quick|...Don\'t. Stare].', if: T('gruff') },
  ],
  defiant: [
    { t: '[...Fine. Happy now?|...Seriously? ...Fine.|*sigh* ...If you insist.|...Whatever.|There. Satisfied?|In my own time.]' },
    { t: '[Slowly|One at a time|When I\'m ready]. [There|Up they go]. [Satisfied?|Happy?|Enjoying yourself?]' },
    { t: '[You could ask nicely|A please wouldn\'t kill you|Say please]. [...Fine.|...There.]' },
  ],
  // underwear, once it's looked at (ctx: feel, own); written plural, made singular for a bra
  uw: [
    { t: '[They\'re just... normal underwear|Please don\'t stare. They\'re only plain|They\'re nothing special, I know].', if: and(eq('feel', 'plain'), T('shy')) },
    { t: '[Nothing exciting, sorry|Practical. Comfortable. That\'s all|Not exactly a fashion show, is it].', if: and(eq('feel', 'plain'), T('bold')) },
    { t: '[Plain. Like everything else I own|Seen enough|Underwear. That\'s all they are].', if: and(eq('feel', 'plain'), T('gruff')) },
    { t: '[Oh no... not these ones|I didn\'t think anyone would see them|They were a present, from before|Please don\'t laugh at them].', if: and(eq('feel', 'cute'), T('shy')) },
    { t: '[Cute, right? I couldn\'t resist|Ha! At least they\'re adorable|I\'ll have you know these are my lucky ones].', if: and(eq('feel', 'cute'), T('bold')) },
    { t: '[Not a word about them|They were all the trader had|Don\'t].', if: and(eq('feel', 'cute'), T('gruff')) },
    { t: '[I - these were a gift! I swear|Please stop looking... please|I wasn\'t expecting anyone to see these].', if: and(eq('feel', 'sexy'), T('shy')) },
    { t: '[Well. I like to feel good about myself|Like what you see? Kidding. Mostly|Everyone deserves something nice|Even out there, I made an effort].', if: and(eq('feel', 'sexy'), T('bold')) },
    { t: '[Eyes up here, {addr}|My choice. Move on|Not your business].', if: and(eq('feel', 'sexy'), T('gruff')) },
    { t: '[They\'re for walking long distances|Um. They\'re comfortable|They don\'t chafe on long walks].', if: and(eq('feel', 'sporty'), T('shy')) },
    { t: '[Built for the road|Can\'t outrun raiders in anything else|Practical and fast, like me].', if: and(eq('feel', 'sporty'), T('bold')) },
    { t: '[Practical|Function over fashion|They do the job].', if: and(eq('feel', 'sporty'), T('gruff')) },
    { t: '[They were my favourite... before all this|I... like nice things|I saved them for a special day. I suppose this is one].', if: and(eq('feel', 'elegant'), T('shy')) },
    { t: '[A little luxury never hurt anyone|Even out there, a person can have standards|Silk. Well, nearly silk].', if: and(eq('feel', 'elegant'), T('bold')) },
    { t: '[Expensive. Don\'t ruin them|Hands off those|They cost more than your boots].', if: and(eq('feel', 'elegant'), T('gruff')) },
    { t: '[Oh god. Of all days to wear these|Please. Please don\'t look|I want to sink into the floor|They were the only clean ones].', if: and(eq('feel', 'embarrassing'), T('shy')) },
    { t: '[Okay. Yes. Laugh it up|It was laundry day, alright|I know. I KNOW].', if: and(eq('feel', 'embarrassing'), T('bold')) },
    { t: '[Not. One. Word|Everything else was filthy|Look away. Now].', if: and(eq('feel', 'embarrassing'), T('gruff')) },
    { t: '[They\'re... they were on sale|Don\'t laugh. Please|My cousin picked them. Don\'t ask].', if: and(eq('feel', 'silly'), T('shy')) },
    { t: '[Ha! I forgot I was wearing these|Fun, right|Go on, you can laugh].', if: and(eq('feel', 'silly'), T('bold')) },
    { t: '[Don\'t|They were free|Not funny].', if: and(eq('feel', 'silly'), T('gruff')) },
  ],
  uwOwn: [
    { t: '[I don\'t care what anyone says, I like them|People laugh, but I think they\'re great|They\'re my favourites, actually].', if: eq('own', 'better') },
    { t: '[I hate these. They were all I had|Everyone says they\'re fine. I think they\'re awful|I\'d have burned them myself if I could].', if: eq('own', 'worse') },
  ],

  // filling silences while they wait
  chatter: [
    { t: '[How much longer?|Is it always this chilly in here?|Do you get many people through here?|Nice place. Very... clean.|Is there a clock somewhere?]' },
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
    { t: '[Is there {miss} in there?|First thing I want inside is {miss}|I\'d trade anything for {miss}].' },
    { t: '[All I brought was {carry}|I left with {carry}. That\'s it]. [Funny what you keep|Travel light, they say].' },
  ],

  // ---- answers on the intercom: the same facts, never the same words
  hes: ['Uh... ', 'It is... ', 'Um, ', 'My name? ', 'Right, it is ', 'Oh, uh, ', 'Er... ', 'Hm? Oh. '],
  nameA: [
    { t: '{first} {last}.', w: 2 },
    { t: '[It\'s|My name is|My name\'s|I\'m] {first} {last}.', w: 2 },
    { t: '{first} {last}, {addr}.' },
    { t: '{first} {last}. [Same as on the card|It\'s all on the card|Like it says there].' },
    { t: '[Um|Uh], {first} {last}.', if: T('shy') },
    { t: '{first}... {first} {last}. [Sorry|Sorry, the glass|Sorry, I\'m nervous]...', if: T('shy') },
    { t: '{first} {last}! [Nice to meet you!|Pleasure!|Remember it, I might be famous one day.|Good name, right?]', if: T('bold') },
    { t: '{last}. {first} {last}.', if: T('bold', 'gruff') },
    { t: '{first} {last}. [Next question.|Write it down.|It\'s on the card, isn\'t it?|Same as yesterday.]', if: T('gruff') },
    { t: '{first} {last}. [My friends call me {first}|Most people just say {first}|{first} is fine].', if: T('bold', 'shy') },
  ],
  nameHes: [
    { t: '{hes}{first} {last}.', w: 2 },
    { t: '{first}... [{last}|uh, {last}]. Yes. {first} {last}.' },
    { t: '[My name?|Name. Right.|Oh, my name.] [{first} {last}.|It\'s {first}... {last}.]' },
    { t: '{first} {last}. [Why, is something wrong?|Is that... not what it says?|That\'s what it says, right?]' },
    { t: '[It\'s|I\'m]... {first}. {first} {last}. [Sorry, long day|Sorry, I\'m tired].' },
  ],
  askName: [{ t: '{nameHes}', if: has('hes'), w: 6 }, { t: '{nameA}' }],
  dobA: [
    { t: '{date}.', w: 2 },
    { t: '[It\'s|Born|Born on|I was born on] {date}.', w: 2 },
    { t: '{date}. [That makes me {age}|I\'m {age}|{age} this year, if I\'ve counted right|I\'ll be {age1} soon, I think].' },
    { t: '{date}. [Nobody\'s asked me that in years|I haven\'t had a birthday cake in years|Haven\'t celebrated it in a long time].' },
    { t: '{date}... [I think that\'s right|Yes, that\'s right]. [Sorry|Yes].', if: T('shy') },
    { t: '{date}. [It\'s on the card|Same as the card|Check the card].', if: T('gruff') },
    { t: '{date}! [Bit of an old one, me.|Still young at heart, though.|Don\'t say it, I know.]', if: and(T('bold'), has('older')) },
    { t: '{date}! [I know, I look older.|Young and fresh, that\'s me.|Practically a baby.]', if: and(T('bold'), not(has('older'))) },
  ],
  dobHes: [{ t: '{date}. ...Yes. {date}.' }, { t: '[Uh|Um], {date}? {date}. Yes.' }, { t: '[My birthday? Right.|Birthday.] {date}.' }],
  askDob: [{ t: '{dobHes}', if: has('shaky') }, { t: '{dobA}', w: 2 }],
  originA: [
    { t: '{origin}.', w: 2 },
    { t: '[From|I\'m from|All the way from|I came from|Up from|Out of] {origin}.', w: 2 },
    { t: '{origin}. [It took {days}|{days} on foot|I {how}].' },
    { t: '{origin}. [You know it?|Ever heard of it?|Not much left of it now.|It was nice, once.|Nobody stays there any more.]' },
    { t: '[From|Came up from] {origin}, [past {road}|by way of {road}|the long way round].' },
    { t: '{origin}. [Long way.|It\'s on the card.|Why?]', if: T('gruff') },
    { t: '{origin}! [Ever been? Don\'t bother.|Lovely place. Was.|Best sunsets anywhere.]', if: T('bold') },
    { t: '{origin}... [it\'s a long way from here|I walked the whole way].', if: T('shy') },
  ],
  originHes: [{ t: '{origin}. ...Yes, {origin}.' }, { t: '[Uh|Um], {origin}. [Mostly.|Near there, anyway.]' }, { t: 'From... {origin}. Yes.' }],
  askOrigin: [{ t: '{originHes}', if: has('shaky') }, { t: '{originA}', w: 3 }],
  // why they came: the reason is theirs (from the visitor's story), the telling changes every time
  whyA: Object.entries(REASONS).map(([id, [a]]) => ({ t: a, if: eq('reason', id) })),
  whyB: Object.entries(REASONS).map(([id, [, b]]) => ({ t: b, if: eq('reason', id) })),
  wantIn: [
    { t: '[Please let me in.|I hope there\'s room.|Please.|I\'ll work hard, I promise.|I won\'t be any trouble.]', if: T('shy') },
    { t: '[So, can I come in?|Let\'s hope it\'s worth it!|I\'m ready for something better.|That\'s the plan, anyway.]', if: T('bold') },
    { t: '[That\'s all.|That\'s it.|Good enough?|There. Happy?]', if: and(T('gruff'), not(eq('reason', 'loss', 'caravan', 'kids', 'alone'))) },
    { t: '[That\'s all.|That\'s it.|...|Can we move on?]', if: and(T('gruff'), eq('reason', 'loss', 'caravan', 'kids', 'alone')) },
  ],
  nowHere: [{ t: '[And here I am.|Best thing I ever did, probably.|So far, so good.|It\'s better in here. Mostly.|No regrets. Well, a few.]' }],
  askWhy: [
    { t: '{whyA}. {whyB}.', w: 3 },
    { t: '{whyA}. {whyB}. {wantIn}', if: not(has('past')), w: 1.5 },
    { t: '{whyA}. {whyB}. {nowHere}', if: has('past') },
    { t: '[Honestly?|Why?|The truth?|Where do I start...] {whyA}. {whyB}.' },
    { t: '{whyA}... {whyB}.', if: T('shy') },
    { t: '{whyA}. [{roadBit}|{whyB}.]', w: 0.7 },
  ],
};

// ---- what each moment feels like, for the personality touches below
const MOOD = {
  handover: 'comply', clean: 'comply', cleanLie: 'scared', healthy: 'comply', healthyLie: 'annoyed', whereGo: 'comply', whereGoExpect: 'comply',
  stripSurprise: 'embarrassed', stripExpect: 'comply', stripStart: 'embarrassed', remove: 'comply', removeExpect: 'comply', removeLast: 'embarrassed',
  hoseStart: 'relief', hoseExpect: 'relief', hoseDressed: 'annoyed', hoseDressedAgain: 'annoyed', hoseFace: 'pain', overhose: 'annoyed',
  bathStart: 'relief', bathExpect: 'relief', bathWater: 'relief', showerStart: 'relief', armsUp: 'comply', armsDown: 'relief', turn: 'comply', flashlight: 'pain',
  admit: 'thanks', admire: 'thanks', deny: 'plead', tank: 'scared', interro: 'plead', dressed: 'relief', release: 'relief', burn: 'annoyed', burnedAll: 'plead',
  confiscate: 'annoyed', returnItem: 'thanks', packageFound: 'plead', tickPull: 'pain', tickBurrow: 'pain', sweat: 'embarrassed', sweatHeat: 'annoyed', terrified: 'scared',
  soilAfter: 'embarrassed', soilClothes: 'embarrassed', soilExposed: 'embarrassed', sheer: 'embarrassed', bare: 'embarrassed', bareStare: 'embarrassed', bareArms: 'embarrassed',
  defiant: 'defiant', uw: 'embarrassed', chatter: 'chat', soil: 'embarrassed', soilArrived: 'embarrassed', greet: null,
  askName: null, askDob: null, askOrigin: null, askWhy: null,
};
// how a remove line changes with the garment: tops and bottoms are the awkward ones
const moodOf = (kind, ctx) => (kind === 'remove' && ['top', 'bottom', 'onepiece'].includes(ctx.cat) ? 'embarrassed' : MOOD[kind]);

// a touch of their own, by personality and mood (added to the line now and then)
const FLAIR = {
  friendly: { relief: '[You\'re a lifesaver|Honestly, {thanks}|I owe you one]', annoyed: '[No hard feelings, though|I know you\'re only doing your job]', embarrassed: '[Ha... well, this is a first|We\'re really getting to know each other, huh]', scared: '[You\'d tell me if something was wrong, right?|I trust you. I think]', comply: '[Happy to help|Whatever makes your job easier]', plead: '[We were getting on so well|I thought we were friends]', pain: '[No harm done|I\'ll live]', thanks: '[You\'ve been so kind|I\'ll tell everyone inside about you]', chat: '[Sorry, I talk a lot|Tell me about you, though]' },
  calm: { relief: '[That will do nicely|Good]', annoyed: '[No matter|It\'s fine]', embarrassed: '[It\'s only a body|No matter]', scared: '[I\'m sure it\'s fine|Whatever happens, happens]', comply: '[Of course|As you wish|Take your time]', plead: '[Think it over, please|There\'s no hurry to decide]', pain: '[It passes]', thanks: '[I appreciate it|Much obliged]', chat: '[No rush|It\'s peaceful in here]' },
  shy: { relief: '[...thank you|that\'s nice...]', annoyed: '[...sorry]', embarrassed: '[please don\'t look...|I want to hide...|um... sorry...]', scared: '[I\'m scared...|is that bad?]', comply: '[o-okay...|if I have to...]', plead: '[please...|I don\'t have anywhere else...]', pain: '[...ow]', thanks: '[th-thank you...|you\'re kind...]', chat: '[sorry, I\'m quiet...]' },
  nervous: { relief: '[Oh thank god|Phew. Phew!]', annoyed: '[Is that bad? Is that normal?]', embarrassed: '[Is this normal? This is normal, right?|Okay, breathe. Breathe]', scared: '[Am I in trouble? Am I?|Is something wrong? Something\'s wrong]', comply: '[Right. Right. Doing it|Okay, okay, okay]', plead: '[There must be a mistake!|Please check again!]', pain: '[Was that supposed to happen?!]', thanks: '[Thank you thank you thank you]', chat: '[Sorry, I talk when I\'m nervous|What was that noise?]' },
  proud: { relief: '[Adequate|About time something went right]', annoyed: '[This is beneath me|I\'ll be filing a complaint]', embarrassed: '[I\'ve nothing to be ashamed of|Look all you like, I keep myself in shape]', scared: '[I\'m not afraid of anything|I\'ve faced worse]', comply: '[If I must|Naturally, I\'ll cooperate]', plead: '[You\'re making a serious error|Do you know who I was?]', pain: '[That\'s nothing]', thanks: '[You\'ve done well|I\'ll remember your efficiency]', defiant: '[I\'ll do it in my own time]', chat: '[Back home, I was someone|I\'ll go far inside, you\'ll see]' },
  grumpy: { relief: '[Hmph. Fine|About time]', annoyed: '[Typical|Of course|Ridiculous]', embarrassed: '[Get on with it|Stop gawking]', scared: '[Bah|Whatever it is, say it]', comply: '[Fine|Whatever]', plead: '[After all that? Unbelievable]', pain: '[Watch it!]', thanks: '[...Thanks, I suppose]', defiant: '[Don\'t rush me]', chat: '[Bloody cold in here|Slowest gate in the wasteland]' },
  suspicious: { relief: '[What\'s the catch?|Hm. Fine]', annoyed: '[What are you really looking for?|Who reads these reports?]', embarrassed: '[Who else sees this?|Is this being recorded?]', scared: '[What aren\'t you telling me?]', comply: '[I\'m watching you, though|Don\'t try anything]', plead: '[You\'ve had it in for me from the start]', pain: '[Was that deliberate?]', thanks: '[...Thanks. I suppose]', chat: '[Who gets the stuff you take?|Funny how quiet it is]' },
  cheerful: { relief: '[Oh, lovely!|Best day ever!]', annoyed: '[Still, could be worse!|Ha, oh well!]', embarrassed: '[Ha! Well, that\'s a story for later!|Nothing you haven\'t seen, I bet!]', scared: '[It\'ll be fine! It\'s always fine!]', comply: '[Sure thing!|Easy!]', plead: '[Oh, come on, give me a chance!]', pain: '[Ooh, that\'ll leave a mark! Ha]', thanks: '[You\'re wonderful!|Thank you thank you!]', chat: '[Isn\'t this exciting?|I love new places!]' },
  chatty: { relief: '[You know, this reminds me of the baths back home|Oh, that\'s nice, where was I]', annoyed: '[Anyway, as I was saying|Not that I\'m complaining, but]', embarrassed: '[Not the first time I\'ve been in my smalls in front of a stranger, funny story actually]', scared: '[I\'ll just keep talking, it helps]', comply: '[Right, right, and while I\'m doing this, have you heard about {origin}]', plead: '[Let me explain, it\'s a long story]', pain: '[Ooh, that reminds me of the time at {road}]', thanks: '[Thank you, really, I\'ll tell everyone]', chat: '[Did I tell you about {origin}?|Where was I? Oh yes]' },
  stoic: { relief: '[Good]', annoyed: '[...]', embarrassed: '[It\'s just skin]', scared: '[...I see]', comply: '[Understood]', plead: '[...Reconsider]', pain: '[...]', thanks: '[Noted. Thank you]', chat: '[...]' },
  weary: { relief: '[I could sleep right here|Mm... nice]', annoyed: '[I\'m too tired to argue]', embarrassed: '[I\'m too tired to care]', scared: '[Whatever it is, I\'m too tired]', comply: '[Sure... whatever you need]', plead: '[I can\'t walk any further. I can\'t]', pain: '[...ow. Long day]', thanks: '[Thank you... really]', chat: '[I haven\'t slept in days|My feet are done]' },
  polite: { relief: '[How very kind|Thank you ever so much]', annoyed: '[If you wouldn\'t mind|With respect]', embarrassed: '[Do forgive my state|Pardon me, this is rather awkward]', scared: '[I do hope it isn\'t serious]', comply: '[Certainly|Of course, {addr}]', plead: '[I beg your pardon, but please reconsider]', pain: '[Oh! Pardon me]', thanks: '[You\'ve been most gracious]', chat: '[I hope I\'m not keeping you]' },
  coward: { relief: '[I-I\'m not in trouble?|Oh thank heavens]', annoyed: '[S-sorry! Sorry!]', embarrassed: '[please don\'t hurt me|I\'ll do anything, just don\'t...]', scared: '[please don\'t hurt me|I\'ll be good, I promise]', comply: '[Y-yes! Right away!|Whatever you say!]', plead: '[I\'ll die out there! I will!]', pain: '[Don\'t hurt me!]', thanks: '[th-thank you, thank you]', chat: '[Is it safe here? Really safe?]' },
  hothead: { relief: '[Finally, something decent]', annoyed: '[Are you KIDDING me?|Unbelievable!|This is a JOKE]', embarrassed: '[What are you looking at?!|Got a PROBLEM?]', scared: '[I\'m not scared, I\'m ANGRY]', comply: '[FINE!|Fine. FINE]', plead: '[You can\'t DO this!]', pain: '[Watch it!|HEY!]', thanks: '[...Yeah. Thanks. Whatever]', defiant: '[Don\'t push me]', chat: '[How long does this TAKE?]' },
  energetic: { relief: '[Woo! That\'s great!]', annoyed: '[Can we move faster?|Let\'s go, let\'s go]', embarrassed: '[Ha! Quick change!]', scared: '[Okay! Okay! What\'s happening?]', comply: '[On it!|Done! What next?]', plead: '[Come on, I can work, I can run!]', pain: '[Ow! Okay! I\'m fine!]', thanks: '[Thanks! You\'re great!]', chat: '[Can I stretch? I need to stretch|Do they have a running track inside?]' },
  drunk: { relief: '[Ooh, that\'s the stuff|Lovely, lovely]', annoyed: '[Now that\'s just rude]', embarrassed: '[Oops. Hello there|Whoopsie]', scared: '[Is the room spinning or is it me?]', comply: '[Right you are|Anything for you, {addr}]', plead: '[Come on, I\'ll be good, I\'ll be sober, mostly]', pain: '[Ow! Who put that there?]', thanks: '[You\'re my best friend, you are]', chat: '[Got anything to drink in there?|I\'m not drunk, I\'m tired]' },
  flirt: { relief: '[Mm, you do know how to treat a person]', annoyed: '[You could at least buy me dinner first]', embarrassed: '[Enjoying the view?|Like what you see?]', scared: '[Hold my hand?]', comply: '[Anything you say, {addr}|For you? Sure]', plead: '[After everything we\'ve shared?]', pain: '[Gentle, gorgeous]', thanks: '[I owe you a drink. Or two]', chat: '[Do you ever get off duty?|Anyone ever tell you that uniform suits you?]' },
  competitive: { relief: '[Best wash in the wasteland, I bet]', annoyed: '[I\'ve had faster inspections at worse gates]', embarrassed: '[Bet nobody else had the nerve to stand this still]', scared: '[I\'ve beaten worse odds]', comply: '[Watch this. Fastest one yet]', plead: '[I\'m the best worker you\'ll get!]', pain: '[Didn\'t even flinch. Mostly]', thanks: '[Told you I\'d make it]', chat: '[What\'s the record for getting through?|Bet I\'m the fittest one today]' },
  tsundere: { relief: '[N-not that I needed it|It\'s fine. Whatever]', annoyed: '[Idiot|Hmph]', embarrassed: '[D-don\'t look, idiot!|It\'s not like I care if you look!]', scared: '[I-I\'m not scared!]', comply: '[Fine, but only because I want to|It\'s not like you asked nicely]', plead: '[I-it\'s not like I want to stay! ...Please]', pain: '[That didn\'t hurt! Idiot]', thanks: '[D-don\'t get the wrong idea. Thanks]', chat: '[It\'s not like I want to talk to you]' },
};
// some moments the flourish leads; others it follows
const LEADS = new Set(['annoyed', 'pain', 'scared']);

const KINDS = new Set(Object.keys(MOOD));
export const gateKinds = KINDS;

// the word a visitor uses for a garment
export function garmentWord(it) {
  const n = String(it?.name || '').toLowerCase(), cat = it?.category;
  for (const [re, w] of [[/skirt/, 'skirt'], [/short/, 'shorts'], [/tights/, 'tights'], [/legging/, 'leggings'], [/jean/, 'jeans'], [/trouser|slack/, 'trousers'], [/pant/, 'trousers'], [/hood/, 'hoodie'], [/sweater|jumper|knit/, 'jumper'], [/blouse/, 'blouse'], [/shirt|tee/, 'shirt'], [/jacket/, 'jacket'], [/coat|parka/, 'coat'], [/dress/, 'dress'], [/boot/, 'boots'], [/shoe|sneaker|loafer/, 'shoes'], [/sock/, 'socks'], [/glove/, 'gloves'], [/scarf/, 'scarf'], [/cap\b|hat/, 'hat'], [/glass/, 'glasses']]) if (re.test(n)) return w;
  return { top: 'top', bottom: 'trousers', onepiece: 'outfit', outer: 'coat', shoes: 'shoes', socks: 'socks', hat: 'hat', gloves: 'gloves' }[cat] || 'that';
}

// a line for a moment of the inspection, or null when there's no grammar for it
// extra: what this moment is about (a garment, the underwear seen, ...)
export function gateLine(kind, run, game, extra = {}) {
  if (!KINDS.has(kind) || !run?.spec) return null;
  const spec = run.spec, I = idiolectOf(spec), w = I.words, f = facts(spec);
  const favor = run.favor ?? 0;
  const ctx = {
    tone: toneOf(spec), pers: spec.personality, band: favor > 35 ? 'friendly' : favor < -35 ? 'hostile' : 'neutral', female: spec.sex !== 'male',
    rainy: !!game?.rainy, days: numWord(f.roadDays), wear: 'clothes', adult: spec.sex === 'male' ? 'man' : 'woman', ...f,
    hello: w.hello, addr: w.address, thanks: w.thanks, yes: w.yes, good: w.good,
    ...reasonOf(spec, f), hes: spec.problems?.includes('invalidName'), shaky: spec.problems?.includes('invalidDetails') && Math.random() < 0.5,
    age: ageWord(spec.identity?.age || 30), age1: ageWord((spec.identity?.age || 30) + 1), older: (spec.identity?.age || 30) >= 40,
    ...extra,
  };
  const mood = moodOf(kind, ctx), fl = FLAIR[ctx.pers]?.[mood];
  const make = () => {
    let s = expand(`{${kind}}`, G, ctx);
    if (kind === 'uw' && ctx.own && Math.random() < 0.6) s = expand('{uwOwn}', G, ctx) + '. ' + s;
    // their own touch, now and then (more often for the moments everyone goes through)
    if (fl && s && Math.random() < 0.38) { const x = expand(fl, G, ctx); s = LEADS.has(mood) ? `${x}. ${s}` : `${s.replace(/[.]$/, '')}. ${x}.`; }
    return tidy(s);
  };
  return freshest(make, (run.saidLog ||= []));
}

export const gateWords = () => tableWords(G, REASONS, FLAIR, HOW, ROAD, SAW, ATE, CARRY, MISS, WHO_RE.map((x) => x[1]));

// why they came, told again later (in the Haven): the same reason, in the past tense
export function purposeLine(spec, history) {
  const run = { spec, favor: 0, saidLog: history };
  return gateLine('askWhy', run, null, { past: true });
}
