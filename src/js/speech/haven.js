// Haven talk, built rather than picked: each line is put together from parts chosen by who is
// speaking (personality, how they feel about the officer, their own words from idiolect.js),
// what's around them (place, weather, hour), what's going on in their life (threads.js), what
// they've done with the officer, and what they and others have said before (so nothing repeats).
import { expand, tidy, freshest, tableWords } from './grammar.js';
import { idiolectOf } from './idiolect.js';
import { freshThread, threadFacts, jobName, WORDS_FOR_PRON } from './threads.js';
import { TONE } from '../data.js';

const toneOf = (r) => TONE[r?.spec?.personality] || 'shy';
function bandOf(r) {
  const f = (r.favor ?? 0) + (r.affection || 0) * 2;
  if (r.admire || f >= 45) return 'warm';
  if (f <= -35) return 'cold';
  return 'neutral';
}
const first = (r) => r?.spec?.card?.first || 'someone';
const PRON = { male: { they: 'he', them: 'him', their: 'his', theyre: 'he\'s', theyve: 'he\'s', theyAre: 'he is' }, female: { they: 'she', them: 'her', their: 'her', theyre: 'she\'s', theyve: 'she\'s', theyAre: 'she is' } };
const pron = (r) => PRON[r?.spec?.sex === 'male' ? 'male' : 'female'];

const has = (k) => (c) => !!c[k];
const T = (v) => (c) => c.tone === v; // shy / bold / gruff
const B = (v) => (c) => c.band === v; // warm / neutral / cold
const W = (...ws) => (c) => ws.includes(c.weather);
const H = (...ts) => (c) => ts.includes(c.time);
const not = (f) => (c) => !f(c);
const and = (...fs) => (c) => fs.every((f) => f(c));

// ---- the grammar ---------------------------------------------------------------------------------
const G = {
  // little words, in the speaker's own vocabulary
  hi: [{ t: '{hello}' }, { t: '[Morning|Good morning]', if: H('morning') }, { t: '[Evening|Good evening]', if: H('evening') }, { t: 'Afternoon', if: H('afternoon') }],
  addrBit: [{ t: '', w: 2 }, { t: ', {addr}' }, { t: ', {firstOfficer}', if: B('warm') }],
  howAreYou: [
    { t: '[How are you|How are you doing|Keeping well|How\'s things|All well]?' },
    { t: '[How goes it|What\'s new|Busy day]?', if: T('bold') },
    { t: '[You all right|Surviving]?', if: T('gruff') },
    { t: '[Are you well|Are you keeping well]?', if: T('shy') },
  ],
  laughBit: [{ t: '{laugh}' }, { t: '', w: 2 }],

  // ---- greetings as you pass
  pass: [
    { t: '{hi}{addrBit}!', if: B('warm') },
    { t: '{hi}{addrBit}! {howAreYou}', if: B('warm') },
    { t: '{hi}{addrBit}. {passBit}', if: not(B('cold')) },
    { t: '{hi}.', if: not(B('cold')) },
    { t: '[Oh|Ah], it\'s you{addrBit}! {passBit}', if: B('warm') },
    { t: '[{addr}|Hm|Mm].', if: not(B('warm')) },
    { t: '[Hey|Oh, hey|There you are]{addrBit}. {passBit}', if: B('warm') },
    { t: '{passBit}', if: not(B('cold')), w: 1.5 },
    { t: '[Busy busy|Can\'t stop|On my way somewhere], {passWave}', if: not(B('cold')) },
    { t: '[*Nods*|*Waves*|*Smiles*] {hi}{addrBit}.', if: not(B('cold')) },
    { t: '[*Nods*|*Grunts*|*Barely looks up*]', if: B('cold') },
    { t: '[Officer|{addr}]. [Still here, then|Doing the rounds|Keeping an eye on us, I see].', if: B('cold') },
  ],
  passWave: [{ t: '[sorry|talk later|catch you after]!' }, { t: '[{bye}|see you]{addrBit}!' }],
  passBit: [
    { t: '[Early start|Up already|Sleep all right]?', if: H('morning') },
    { t: '[Long day?|Heading anywhere nice?|Off duty for once?|Nice to see you out.]', if: H('afternoon', 'evening') },
    { t: '[Out late, aren\'t you?|Can\'t sleep either?|Mind the dark corners.]', if: H('night') },
    { t: '[Wet enough for you?|Mind the puddles.|Bit damp, isn\'t it?]', if: and(W('rain', 'storm'), not(has('indoor'))) },
    { t: '[Cold enough for you?|Watch the ice!|Wrap up warm!]', if: and(W('snow'), not(has('indoor'))) },
    { t: '[Lovely day for it!|Enjoying the sun?]', if: and(W('clear'), not(has('indoor'))) },
    { t: '[Hold onto your hat!|Windy one, eh?]', if: and(W('wind'), not(has('indoor'))) },
    { t: '[Guess what|You\'ll never guess]. {teaser}', if: has('teaser'), w: 1.5 },
    { t: '{howAreYou}' },
  ],

  // ---- when you start talking to them
  greetFirst: [
    { t: '[{wow}|Oh]! [You\'re|Aren\'t you] the [officer|inspector] from the [gate|checkpoint|booth][, aren\'t you|, right|]? [I hoped I\'d run into you|I never got to thank you properly|You let me in]!', if: B('warm') },
    { t: '[{hello}|Oh, hello]. [I know you|I remember you]: the [checkpoint|gate|booth][, right|]?', if: B('neutral') },
    { t: '[Um|Oh]... [you\'re|aren\'t you] the [officer|inspector] from the [gate|checkpoint]?', if: and(B('neutral'), T('shy')) },
    { t: '[You|Well, well]. The [officer|one] from the gate[.| in person.] [Didn\'t think you left that booth|Off duty, are we]?', if: and(B('neutral'), not(T('shy'))) },
    { t: '[...Oh|Hm]. It\'s you[.|, from the gate.] [Please, I don\'t want trouble|What do you want|Come to search me again]?', if: B('cold') },
  ],
  greetAgain: [
    { t: '[Back already?|Twice in one day!|Miss me already?|You again? Ha!]', if: and(has('same'), not(B('cold'))) },
    { t: '{hi}{addrBit}! [Good to see you|There you are|I was hoping you\'d come by]. {afterGap}', if: B('warm') },
    { t: '{hi}{addrBit}. {afterGap}', if: B('neutral') },
    { t: '{hi}{addrBit}. {howAreYou}', if: not(B('cold')) },
    { t: '[{hi}|Oh, it\'s you]. {callback}', if: and(has('callback'), not(B('cold'))), w: 2 },
    { t: '[What now?|You again.|Make it quick.|What is it this time?]', if: B('cold') },
    { t: '[{addr}|Hm]. [Is something wrong|Are you following me]?', if: B('cold') },
  ],
  afterGap: [
    { t: '[Haven\'t seen you in {ago}!|It\'s been {ago}!|Where have you been hiding?]', if: (c) => c.since >= 4 },
    { t: '[Long day at the gate|Busy week at the gate|Let anyone interesting in lately]?', if: (c) => c.since >= 1 },
    { t: '{callback}', if: has('callback'), w: 2 },
    { t: '{howAreYou}' },
  ],
  callback: [{ t: '[I\'m still thinking about|Thanks again for|I keep telling people about|I really enjoyed] {togetherWhat}.' }],

  // ---- "How are you settling in?"
  settleState: [
    { t: '[I\'m|Things are] [settling in|finding my feet|getting there]. [Everyone\'s been kind|The bed\'s soft|I sleep through the night now].', if: and(B('warm'), (c) => c.days < 6) },
    { t: '[It\'s starting to feel like home|This place is home now|I can\'t imagine being anywhere else|Some days I forget I ever lived out there].', if: and(B('warm'), (c) => c.days >= 4) },
    { t: '[Still getting used to it|It\'s different from home|It\'s all right, I suppose|Some days are better than others|Still learning where everything is].', if: B('neutral') },
    { t: '[I still get lost on the way to the canteen|Everyone seems to know each other already|The noise keeps me up].', if: and(B('neutral'), (c) => c.days < 6) },
    { t: '[Walls and rules. Same as anywhere|Getting by|It\'s fine. It\'s a roof].', if: and(B('neutral'), T('gruff')) },
    { t: '[Fine|Getting by|Surviving|Peachy][, no thanks to you|]. [Can I go now|Anything else]?', if: B('cold') },
    { t: '[None of your business|Ask me after what you put me through].', if: and(B('cold'), T('gruff')) },
    { t: '[Honestly? I\'m happy|I\'m doing {good}|Best I\'ve been in years].', if: B('warm') },
  ],
  feeling: [
    { t: '[I still wake up thinking I\'m out there|Nobody\'s shouted at me in a week|I\'ve stopped counting the exits|I\'ve started humming again. Don\'t tell anyone].', if: not(B('cold')) },
    { t: '[The {food} here is {good}|The canteen\'s {food} is {bad}, but it\'s hot|I miss {homeFood}].' },
    { t: '[I spend a lot of time at {haunt}|You can usually find me at {haunt}|{haunt} is my favourite spot].', if: has('haunt') },
    { t: '[My room\'s small but it\'s mine|I\'ve put a picture on my wall|My neighbour snores. Loudly].' },
    { t: '[Like {proverbFrom} used to say: {proverb}|{proverbFrom} always said {proverb}. Truer every day].', if: has('proverb'), w: 0.4 },
  ],
  askBack: [
    { t: '[And you|How about you|What about you]?', if: not(B('cold')) },
    { t: '[Are they working you hard at the gate|Busy at the gate|Let anyone interesting in lately|Do you ever get a day off]?', if: B('warm') },
  ],
  weatherLine: [
    { t: '[The rain makes everything smell like wet stone|At least the rain\'s clean in here|Proper downpour|Rain again. The gardens will be happy].', if: W('rain') },
    { t: '[The wind keeps getting under my clothes|Hold onto your hat out there|Wind\'s going to take a roof off one of these days].', if: W('wind') },
    { t: '[The fog makes the walls feel far away|Can\'t see a thing out there|Fog. Bad for the watch].', if: W('fog') },
    { t: '[It\'s a {good} day|Gorgeous out|Sun\'s out, for once|I could sit in this sun all day].', if: W('clear') },
    { t: '[Grey skies today|Bit gloomy, but no rain yet|Grey. Like everything].', if: W('cloudy') },
    { t: '[Snow! Real snow|My fingers are numb|Snow means the roads out there are closed|I haven\'t seen snow since I was little].', if: W('snow') },
    { t: '[Listen to that thunder|I hate storms|The wall\'s stood through worse|What a storm].', if: W('storm') },
  ],
  patient: [
    { t: '[The nurses are kind|The bed\'s hard but the blankets are warm|They feed me soup. Constantly]. [I\'m feeling a little better|I\'ll be out soon|I\'m on the mend].' },
    { t: '[Thank you for visiting|It\'s lonely in here|Nobody else has come by]. [It means a lot|Sit a while?]', if: not(B('cold')) },
    { t: '[Bed rest. Hate it|Stuck in bed|I\'m counting the ceiling cracks]. [Don\'t fuss|I\'ll live].', if: T('gruff') },
  ],
  ill: [
    { t: '*cough* [Sorry|Excuse me]. [I\'ve had this cough since I got here|It\'s nothing|Must be the dust].' },
    { t: '[I\'ve not been feeling well|I keep getting chills|My arm\'s been aching. Where the... never mind]. [Probably nothing|It\'ll pass|Don\'t worry about it].' },
  ],
  shifty: [
    { t: '[Why do you ask|What\'s it to you]? [Just going about my business|I keep busy|Trading. Little bits].' },
    { t: '[Got some friends here now. Useful friends|I know people now|Business is good, let\'s say].' },
  ],
  menace: [
    { t: '[You should be careful who you let through that gate|Funny place, the Haven. So many people who trust each other|Sleep well, {addr}? I do].' },
  ],

  // ---- goodbyes
  farewell: [
    { t: '{bye}{addrBit}! [Come find me again|Don\'t be a stranger|Same time tomorrow|Mind how you go]!', if: B('warm') },
    { t: '[Come find me again sometime?|Take care of yourself.|I\'ll be around.|Thanks for stopping by.]', if: B('warm') },
    { t: '{bye}{addrBit}.', if: B('neutral') },
    { t: '[Right then|See you around|Until next time]{addrBit}.', if: B('neutral') },
    { t: '[Finally|Good|Go on, then|Don\'t come back].', if: B('cold') },
    { t: '...', if: and(B('cold'), T('shy')) },
    { t: '{bye}{addrBit}. {byeTime}', if: not(B('cold')), w: 2 },
    { t: '[Well|Right|Okay], [I should get going|I\'ve kept you long enough|I\'ll let you get on|better let you work]. {byeTime}', if: not(B('cold')), w: 1.5 },
    { t: '[That was nice|Good talk|I needed that|That helped, actually]. {bye}{addrBit}!', if: B('warm') },
    { t: '[Thanks for listening|Thanks for the company|You\'re easy to talk to]{addrBit}. [{bye}|{byeTime}]', if: B('warm') },
    { t: '[Anyway|Well|So]... [{bye}|see you|until next time], I suppose.', if: T('shy') },
    { t: '[Off you go|Go on, I\'ve things to do|Don\'t let me keep you]. {byeTime}', if: T('gruff') },
    { t: '[Catch you later|Later]{addrBit}! [Don\'t do anything I wouldn\'t|Stay out of trouble|Try to have some fun]!', if: T('bold') },
    { t: '[Mm|Hm]. [Fine|We\'re done, then|Is that all].', if: B('cold') },
  ],
  byeTime: [
    { t: '[Have a good morning|Enjoy the day|Don\'t work too hard]!', if: H('morning') },
    { t: '[Enjoy the rest of the day|See you this evening, maybe|Don\'t let them run you ragged]!', if: H('afternoon') },
    { t: '[Have a good evening|Get some rest tonight|Don\'t stay up too late]!', if: H('evening') },
    { t: '[Sleep well|Get some sleep, will you|Night]!', if: H('night') },
    { t: '[Keep dry|Mind the rain on the way]!', if: and(W('rain', 'storm'), not(has('indoor'))) },
    { t: '[Stay warm|Watch your step out there]!', if: and(W('snow'), not(has('indoor'))) },
    { t: '[Take care|Look after yourself|Mind how you go].' },
  ],
  fondness: [
    { t: '[I\'m glad you came by|I like talking to you|You make the days go faster|I was hoping you\'d stop by].' },
    { t: '[I... I\'m really glad it was you at the checkpoint|You\'re nicer than I thought an officer would be]...', if: T('shy') },
    { t: '[You\'re not bad company for an officer|I\'m starting to look forward to these chats|Don\'t tell anyone, but you\'re my favourite]!', if: T('bold') },
    { t: '[You\'re all right, {addr}|...I don\'t mind talking to you|You\'ll do].', if: T('gruff') },
  ],
  helloBack: [
    { t: '{hello} to you too[!|.]', if: not(B('cold')) },
    { t: '[{hello}! {howAreYou}|Well, {hello} yourself]!', if: B('warm') },
    { t: '[{hello}. Is that all?|Hello. Right.|Mm. Hello.]', if: B('cold') },
  ],

  // ---- talking about someone else
  reactGood: [{ t: '[Good for {oname}|Ha! Good|That\'s {good}|Oh, I\'m glad|Well, well]!' }, { t: '[{wow}|Huh]. [Didn\'t see that coming.|Who\'d have thought?|Well I never.]' }],
  reactBad: [{ t: '[Oh no|That\'s rotten|Poor thing|Ouch|Oh, that\'s a shame].' }, { t: '[Give it time|It\'ll come right|Chin up].' }],
  reactMeh: [{ t: '[Huh.|Hm.|Is that right?|Fancy that.|Really?|Go on!]' }, { t: '[Can\'t say I\'m surprised|Sounds about right|Typical].', if: T('gruff') }, { t: '[Ooh|Oh, really]? [Tell me more.|And then?|No!]', if: T('bold') }],
  agree: [{ t: '[{yes}|Mm|Too right|You said it|Tell me about it].' }, { t: '[{yes}, {yes}|Exactly|Honestly, same].', if: T('bold') }],
  disagree: [{ t: '[I don\'t know|Hm, I don\'t mind it|Speak for yourself|Really? I like it].' }, { t: '[Nonsense|Rubbish|Pfft. You\'re soft].', if: T('gruff') }],
};
const TOGETHER = { tea: 'that cup of tea', window: 'watching the sky with you', talk: 'our talk', cards: 'our card game', cook: 'the soup we made', photos: 'showing you my photos', hair: 'you brushing my hair', dance: 'our dance', nap: 'our nap', hangout: 'our time together', meal: 'that meal' };

// ---- a story's next step, in the speaker's words ------------------------------------------------
function newsT(f) {
  switch (f.k) {
    case 'learn':
      if (f.end) return f.quit ? 'I gave up on {noun}. [Some things aren\'t meant to be|{bit} won|I\'ll stick to what I know].' : 'I [finally|actually] {done}[!|. Me!|. Can you believe it?]';
      return ['I\'ve [started|decided to start|taken up] learning {what}[.| at {where}.] [Don\'t laugh.|Why not, right?|Always wanted to.|Someone has to.]',
        '[Learning {what}|{noun}] is going [badly|slowly|terribly|about how you\'d expect]. [{bit} won\'t do what I want|I keep getting {bit} wrong|My teacher sighs a lot].',
        'I\'m [actually|finally|slowly] getting [better at|somewhere with|the hang of] {noun}[!|. Slowly.]'][Math.min(2, f.s)];
    case 'project':
      if (f.end) return '[I finished|Finished|It\'s done:] {what}! {done}';
      return ['I\'m [building|making|putting together|trying to make] {what}[.| out of whatever I can find.]', '{theWhat} is [coming along|a mess right now|half done|in pieces all over my floor].', '[Nearly done with|Just the finishing touches on|Almost finished] {theWhat}.', '[One more day on|I keep fiddling with] {theWhat}. [It\'s never quite right|Nearly there|Patience, patience].'][Math.min(3, f.s)];
    case 'pet':
      return ['There\'s a {look} {animal} that keeps [turning up at|hanging around] {where}.', 'I\'ve been [feeding|saving scraps for|leaving water out for] that {look} {animal}. [Don\'t tell the cook|It\'s getting less skittish|It still won\'t let me near].', 'I named the {animal} {name}. [It suits it|It answers to it. Sometimes|Don\'t judge me].', '{name} [brought me|left me] {gift} [this morning|yesterday]. [I think that means love|I\'m honoured. I think|We\'re family now].'][Math.min(3, f.s)];
    case 'ailment':
      return ['My {part} [is killing me|is playing up|hurts] [from|after] {cause}.', 'My {part}\'s [still sore|a bit better|no better]. [Getting old|The clinic says rest. Ha|I\'m fine. Mostly].', 'My {part}\'s [better|back to normal|stopped hurting at last]. [About time|What a relief|Never again, {cause}].'][Math.min(2, f.s)];
    case 'find':
      return ['I found a {item} {where}. [Strange, isn\'t it?|No idea whose it is.|I can\'t stop looking at it.]', 'I\'ve been [asking around|trying to find out] about that {item}. [Nobody knows anything|Someone at the library had ideas|It\'s a mystery].', 'That {item} I found? It turned out to be {ending}.'][Math.min(2, f.s)];
    case 'letter':
      if (f.end) return f.good ? 'A letter came! My {rel} is [alive|safe|well|doing all right]! [I read it ten times|I cried in the post room|I can\'t stop smiling].' : 'The traders came back. [No word from|No sign of] my {rel}. [...I\'ll keep hoping|It\'s fine. It\'s fine|I don\'t want to talk about it].';
      return ['I sent a letter to my {rel} [with the traders|on the supply run|with a caravan heading south]. [It\'s a long shot|Fingers crossed|First time in years].', 'Still no reply from my {rel}. [Roads are slow|I try not to think about it|Any day now, maybe].'][Math.min(1, f.s)];
    case 'tie':
      if (f.grudge) return f.end ? '[{oname} and I finally talked it out|I made peace with {oname}. Mostly|{oname} apologised. I nearly fell over].' : '{oname} {ev}[ again|]. [I could scream|Unbelievable|One of these days...|I\'m being patient. Very patient].';
      return f.end ? '{oname}\'s [a real {friend}|family now, really|the best thing about this place].' : '{oname} and I {ev} [yesterday|last night|the other day]. [It was {good}|I needed that|It was nice].';
  }
  return '';
}
// the same, told about someone else
function gossipT(f) {
  switch (f.k) {
    case 'learn': return f.end ? (f.quit ? '{O} gave up on {noun}. [Thank goodness|Shame, really].' : '{O} [finally|actually] {done}! [Did you hear|Can you believe it]?') : '{O}\'s learning {what}. [I can hear it through the wall|Good for {them}|It\'s... going].';
    case 'project': return f.end ? '{O} finished {what}. [Won\'t stop talking about it|It\'s actually {good}].' : '{O}\'s making {what}. [Ask about it. Actually, don\'t|Very proud of it already|Bits of it everywhere].';
    case 'pet': return f.s >= 2 ? '{O} has been feeding a {look} {animal}. Calls it {name}[!|. Honestly.]' : '{O} keeps feeding a stray {animal}. [The cook\'s furious|It\'s sweet, really].';
    case 'ailment': return f.end ? '{O}\'s {part} is better, [apparently|thank goodness].' : '{O}\'s {part} has been [bad|playing up]. [Too much {cause}|Poor thing].';
    case 'find': return f.end ? 'That {item} {O} found turned out to be {ending}.' : '{O} found a {item} {where}. [Everyone\'s got a theory|Very mysterious].';
    case 'letter': return f.end ? (f.good ? '{O} got a letter from {their} {rel}! [Hasn\'t stopped smiling since|Lovely news].' : '{O} heard nothing back about {their} {rel}. [Go gently with {them}|It\'s hard].') : '{O}\'s waiting on a letter from {their} {rel}. [Don\'t mention it|Fingers crossed for {them}].';
    case 'tie': return f.grudge ? '{O} and {oname} [aren\'t speaking|had words again|are at it again].' : '{O} and {oname} are [thick as thieves|inseparable|always together] these days.';
  }
  return '';
}
// asking someone about their story
function askT(f) {
  switch (f.k) {
    case 'learn': return 'How\'s [learning {what}|the {noun}] going?';
    case 'project': return 'How\'s {theWhat} coming along?';
    case 'pet': return f.s >= 2 ? 'How\'s {name}?' : 'Still feeding that {animal}?';
    case 'ailment': return 'How\'s [the|your] {part}?';
    case 'find': return 'Any news about that {item}?';
    case 'letter': return 'Any word from your {rel}?';
    case 'tie': return f.grudge ? 'Still [fighting|feuding] with {oname}?' : 'How\'s {oname}?';
  }
  return 'What\'s new?';
}

// ---- context for a speaker ------------------------------------------------------------------------
export function ctxFor(r, h = {}, extra = {}) {
  const I = idiolectOf(r.spec);
  const w = I.words;
  const day = h.dayKey ?? 0;
  const lastDay = r.lastMet ?? r.lastTalkDay;
  const since = lastDay == null ? 99 : day - lastDay;
  const tg = r.together && day - r.together.day <= 6 ? r.together : null;
  const P = h.profile ? h.profile(r) : null;
  const teaser = (() => { const t = freshThread(r); if (!t || !t.s) return null; return true; })();
  return {
    r, I, tone: toneOf(r), band: bandOf(r), day, since, same: since === 0,
    weather: h.weather, time: h.time, indoor: !!h.place?.indoor,
    days: day - (r.day ?? day), ago: since >= 14 ? 'weeks' : since >= 7 ? 'a week' : `${['', '', 'two', 'three', 'four', 'five', 'six'][since] || 'a few'} days`,
    hello: w.hello, bye: w.bye, yes: w.yes, no: w.no, okay: w.okay, thanks: w.thanks, sorry: w.sorry, wow: w.wow, very: w.very, good: w.good, bad: w.bad, think: w.think, friend: w.friend,
    addr: w.address, laugh: w.laugh, firstOfficer: w.address,
    togetherWhat: tg ? TOGETHER[tg.id] || 'our time together' : null, callback: tg ? true : null,
    food: ['stew', 'soup', 'bread', 'porridge', 'flatbread'], homeFood: P?.food || ['proper bread', 'my mother\'s cooking', 'fresh fish'], haunt: P?.haunt || null,
    proverb: I.proverb, proverbFrom: I.proverbFrom,
    teaser: teaser ? (c) => newsLineRaw(r, h, true) : null,
    ...extra,
  };
}
const make = (rule, ctx) => tidy(expand(`{${rule}}`, G, ctx));
const hist = (r) => (r.saidLog ||= []);

// thread news in their words; marks it told unless peeking
function newsLineRaw(r, h, peek = false) {
  const t = freshThread(r);
  if (!t) return null;
  const f = threadFacts(t, h.residents || []);
  const ctx = ctxFor(r, h, { ...f, oname: f.oname, what: f.what });
  const s = tidy(expand(newsT(f), G, ctx));
  if (!peek) t.told = t.s;
  return s;
}
export function newsLine(r, h) {
  const t = freshThread(r);
  if (!t) return null;
  const f = threadFacts(t, h.residents || []);
  const ctx = ctxFor(r, h, f);
  const s = freshest(() => tidy(expand(newsT(f), G, ctx)), hist(r));
  t.told = t.s;
  return s;
}
function workLine(r, h) {
  const wn = r.workNews; if (!wn) return null;
  const ctx = ctxFor(r, h, { job: jobName(r), mood: wn.mood, text: wn.text });
  return tidy(expand(`[Work at {job} was {mood} [today|yesterday]|{job} was {mood}|It was a {mood} day at {job}]. [{text}|Guess what: {text}|{text}. Honestly].`, G, ctx));
}

// ---- what callers use ----------------------------------------------------------------------------
export function greetLine(r, h) {
  const ctx = ctxFor(r, h);
  return freshest(() => make(r.met ? 'greetAgain' : 'greetFirst', ctx), hist(r));
}
export function passLine(r, h, warm) {
  const ctx = ctxFor(r, h, { band: warm ? 'warm' : bandOf(r) === 'cold' ? 'cold' : 'neutral' });
  return freshest(() => make('pass', ctx), hist(r));
}
export function settleLine(r, h) {
  const ctx = ctxFor(r, h);
  if (r.away && r.away > ctx.day) return freshest(() => make('patient', ctx), hist(r));
  if (r.flags?.infected && ctx.days > 1 && Math.random() < 0.6) return freshest(() => make('ill', ctx), hist(r));
  if (r.flags?.dangerous && Math.random() < 0.4) return freshest(() => make('menace', ctx), hist(r));
  if (r.flags?.contraband?.length && Math.random() < 0.4) return freshest(() => make('shifty', ctx), hist(r));
  // the shape of the answer: how much they say, and what they lead with
  const n = ctx.band === 'cold' ? 1 : Math.max(1, Math.min(3, Math.round(ctx.I.words_ + Math.random() * 1.2)));
  const t = ctx.band !== 'cold' ? freshThread(r) : null;
  const roll = Math.random();
  const lead = t && roll < 0.65 ? 'news' : r.workNews && ctx.band !== 'cold' && roll < 0.8 ? 'work' : 'state';
  const tail = [];
  for (let i = 1; i < n; i++) {
    const x = Math.random();
    tail.push(x < 0.25 && lead !== 'state' ? 'settleState' : x < 0.45 && h.weather && !ctx.indoor ? 'weatherLine' : x < 0.8 ? 'feeling' : 'askBack');
  }
  const f = t ? threadFacts(t, h.residents || []) : null;
  const out = freshest(() => {
    const parts = [lead === 'news' ? tidy(expand(newsT(f), G, { ...ctx, ...f })) : lead === 'work' ? workLine(r, h) : make('settleState', ctx)];
    for (const k of [...new Set(tail)]) parts.push(make(k, ctx));
    return parts.filter(Boolean).join(' ');
  }, hist(r));
  if (lead === 'news') t.told = t.s;
  return out;
}
export function byeLine(r, h = {}) { const ctx = ctxFor(r, h); return freshest(() => make('farewell', ctx), hist(r)); }
export function likeLine(r, h = {}) { const ctx = ctxFor(r, h); return freshest(() => make('fondness', ctx), hist(r)); }
export function helloBackLine(r, h = {}) { const ctx = ctxFor(r, h); return freshest(() => make('helloBack', ctx), hist(r)); }
export function weatherLine(r, h) { const ctx = ctxFor(r, h); return freshest(() => make('weatherLine', ctx), hist(r)); }
// someone else's news, passed on
export function gossipLine(r, h) {
  // not about the speaker themselves (a feud or friendship with them is theirs to tell)
  const told = (t) => t.s > 0 && !(t.k === 'tie' && t.o === r.id);
  const others = (h.residents || []).filter((o) => o !== r && !o.gone && (o.threads || []).some(told));
  if (!others.length) return null;
  const o = others[Math.floor(Math.random() * others.length)];
  const ts = o.threads.filter(told);
  const t = ts[Math.floor(Math.random() * ts.length)];
  const f = threadFacts(t, h.residents || []);
  const ctx = ctxFor(r, h, { ...f, O: first(o), ...pron(o) });
  return freshest(() => tidy(expand(`[Did you hear?|Guess what.|Apparently|Word is,|You didn't hear it from me, but|] ${gossipT(f)}`, G, ctx)), hist(r));
}
// "Tell me something about yourself" / a frame around a remembered moment
export function memoryLead(r) {
  const ctx = ctxFor(r, {});
  return tidy(expand('[About that day at the gate...|I keep thinking about the checkpoint.|You know what I remember?|That day at the gate...|]', G, ctx));
}

// ---- a topic for time spent together: their latest news, and ways the officer can answer -----
const ANSWERS = {
  good: { kind: '[That\'s wonderful|I\'m so glad|That\'s really {good}]. [You deserve it|I\'m happy for you].', funny: '[Next you\'ll be teaching the rest of us|I want the full story|Careful, you\'ll get famous].', serious: '[You worked for that|That took patience|That\'s worth being proud of]. [It shows|Well done].', flirty: '[You\'re cute when you\'re proud of yourself|I like seeing you this happy|That smile suits you].' },
  bad: { kind: '[I\'m sorry|That sounds hard|That\'s rotten luck]. [Are you all right?|I\'m here if you need me.]', funny: '[Want me to arrest it|Should I put it on a watch list|I can glare at it, if that helps]?', serious: '[If you need anything, ask me|Let me know if I can help|Tell me if it gets worse]. [I mean it|Really].', flirty: '[Want me to stay a little longer?|I could keep you company tonight.|Come here. You need a hug.]' },
  hope: { kind: '[I hope you hear back soon|Fingers crossed for you|I\'m sure it\'ll get there].', funny: '[If the traders lose it, I\'ll arrest them|I\'ll interrogate the postman myself|Want me to stamp it urgent?]', serious: '[The roads are slow, but things do get through|Don\'t give up on it|No news isn\'t bad news. Not yet].', flirty: '[Whoever it is, they\'re lucky you write to them|I\'d write back the same day|Write to me sometime?]' },
  meh: { kind: '[Keep at it|Sounds like a good thing|I\'d love to hear how it goes].', funny: '[I expect a full report next time|Sounds like trouble. I approve|Is it legal? Just checking].', serious: '[Good. You need something of your own|Sounds like it\'s keeping you busy. That\'s good|Take it slowly].', flirty: '[Tell me more. I like listening to you|You make even that sound interesting|I could listen to you all day].' },
};
function valence(f) {
  if (f.k === 'learn') return f.end ? (f.quit ? 'bad' : 'good') : f.s >= 2 ? 'good' : 'meh';
  if (f.k === 'project') return f.end ? 'good' : 'meh';
  if (f.k === 'pet') return f.s >= 2 ? 'good' : 'meh';
  if (f.k === 'ailment') return f.end ? 'good' : 'bad';
  if (f.k === 'find') return f.end ? 'good' : 'meh';
  if (f.k === 'letter') return f.end ? (f.good ? 'good' : 'bad') : 'hope';
  if (f.k === 'tie') return f.grudge ? (f.end ? 'good' : 'bad') : 'good';
  return 'meh';
}
export function liveTopic(r, h) {
  const t = freshThread(r) || (r.threads || []).find((x) => x.s > 0);
  if (!t) return null;
  const f = threadFacts(t, h.residents || []);
  const ctx = ctxFor(r, h, f);
  const lead = ['[You know what?|Guess what.|Can I tell you something?|So,|Oh! I meant to tell you.]', '', ''][Math.floor(Math.random() * 3)];
  const say = freshest(() => tidy(expand(`${lead} ${newsT(f)}`, G, ctx)), hist(r));
  t.told = t.s;
  const v = valence(f), A = ANSWERS[v];
  return { say, live: true, answers: Object.entries(A).map(([style, src]) => [style, tidy(expand(src, G, ctx))]) };
}

// ---- two residents talking ------------------------------------------------------------------------
// returns [[speaker, text], ...]
export function chatLines(a, b, h) {
  const ra = a.resident, rb = b.resident;
  const ca = ctxFor(ra, h, { oname: first(rb) }), cb = ctxFor(rb, h, { oname: first(ra) });
  const line = (c, src, extra = {}) => tidy(expand(src, G, { ...c, ...extra }));
  const frames = [];
  // asking about each other's lives
  const tb = (rb.threads || []).filter((t) => t.s > 0 && !(t.k === 'tie' && t.o === ra.id));
  if (tb.length) frames.push([3, () => {
    const t = tb[Math.floor(Math.random() * tb.length)], f = threadFacts(t, h.residents || []);
    const good = f.k === 'letter' ? f.good || !f.end : f.k === 'learn' ? !f.quit : f.k === 'tie' ? !f.grudge || f.end : f.k !== 'ailment' || f.end;
    return [[a, line(ca, askT(f), f)], [b, line(cb, newsT(f), f)], [a, line(ca, good ? '{reactGood}' : f.k === 'tie' && f.grudge ? '{reactMeh}' : '{reactBad}', { oname: f.k === 'tie' ? f.oname : first(rb) })]];
  }]);
  // gossip about a third
  const thirds = (h.residents || []).filter((o) => o !== ra && o !== rb && !o.gone && (o.threads || []).some((t) => t.s > 0));
  if (thirds.length) frames.push([2.5, () => {
    const o = thirds[Math.floor(Math.random() * thirds.length)], ts0 = o.threads.filter((t) => t.s > 0 && !(t.k === 'tie' && (t.o === ra.id || t.o === rb.id))), ts = ts0.length ? ts0 : o.threads.filter((t) => t.s > 0 && t.k !== 'tie'), t = ts[Math.floor(Math.random() * ts.length)];
    const f = threadFacts(t, h.residents || []);
    const x = { ...f, O: first(o), ...pron(o) };
    const tie = (rb.threads || []).find((q) => q.k === 'tie' && q.o === o.id);
    const reply = tie ? (tie.grudge ? '[Hmph|Don\'t talk to me about {O}|Serves {them} right]. [I\'m not surprised|Typical {O}].' : '[I know|{O} told me|Good for {O}]! [{O}\'s {good}|I\'m happy for {them}].') : '{reactMeh}';
    return [[a, line(ca, `[Did you hear?|Guess what.|Apparently|So,] ${gossipT(f)}`, x)], [b, line(cb, reply, x)]];
  }]);
  // work
  if (rb.workNews) frames.push([1.5, () => [[a, line(ca, '[How was work|How was {job}|Busy day at {job}]?', { job: jobName(rb) })], [b, workLine(rb, h)], [a, line(ca, Math.random() < 0.5 ? '{reactMeh}' : '[Ha|Sounds about right|Never a dull day]!')]]]);
  // the weather, the place
  if (h.weather && !ca.indoor) frames.push([1.5, () => [[a, line(ca, '{weatherLine}')], [b, line(cb, Math.random() < 0.65 ? '{agree}' : '{disagree}')]]]);
  // the officer
  frames.push([1, () => {
    const cbB = cb.band;
    const opinion = cbB === 'warm' ? '[The officer\'s {good}|I like the officer|They\'re kind, that one|They let me in, didn\'t they]. [Better than most|Don\'t tell them I said so].' : cbB === 'cold' ? '[Don\'t talk to me about that one|I\'d rather not think about them|Hmph. That one].' : '[They\'re all right, I suppose|Can\'t make them out|Seem decent enough].';
    return [[a, line(ca, '[[I saw|I ran into] the [officer|inspector] [today|earlier|this morning].|Did you see the [officer|inspector] [today|earlier]?]')], [b, line(cb, opinion)]];
  }]);
  // where they came from
  frames.push([1, () => {
    const o = rb.spec?.card?.origin || rb.spec?.identity?.origin || 'the coast';
    return [[a, line(ca, '[Where was it you came from again?|Where are you from, anyway?|You never said where you\'re from.]')], [b, line(cb, `${o}. [Feels like another life|I miss it, some days|Wouldn't go back for anything|It's gone now, mostly].`)], [a, line(ca, '[I\'ve heard of it.|Never been.|Sounds {good}.|My {rel} went there once[.|, long time ago.]]', { rel: ['cousin', 'uncle', 'father', 'sister'] })]];
  }]);
  // plans
  frames.push([1, () => {
    const plan = ['play cards', 'walk the rampart', 'go to the bathhouse', 'eat together', 'sit by the reservoir', 'help me in the gardens', 'look at the stars'];
    const yes = Math.random() < (cb.band === 'cold' ? 0.3 : 0.7);
    const tb2 = (rb.threads || []).find((t) => t.k === 'ailment' && t.s < t.end_);
    const why = tb2 ? `My ${threadFacts(tb2).part}'s [bad|playing up].` : `[I'm at ${jobName(rb)} all day|I promised someone else|I need an early night].`;
    return [[a, line(ca, '[Want to|Fancy a chance to|Do you want to] {plan} [later|tomorrow|after]?', { plan })], [b, line(cb, yes ? '[{yes}|{okay}|Go on then|Why not]! [Sounds {good}|Count me in|It\'s a date].' : `[Can't|Not today|Maybe another time]. ${why}`)]];
  }]);
  // the road
  frames.push([0.8, () => [[a, line(ca, '[Do you ever think about|I dreamed about|I was remembering] [the road here|the wasteland|the first night inside the walls|the queue at the gate] [last night|today|again].')], [b, line(cb, cb.tone === 'bold' ? '[All the time|Not if I can help it]. [We made it, though|We\'re here now]!' : '[...Every day|Sometimes|I try not to]. [But I don\'t miss being scared|It gets easier|At least we\'re inside].')]]]);
  // news of the Haven
  const news = (h.news || []).filter((n) => n.day >= (h.dayKey ?? 0) - 3 && !/\byou\b/i.test(n.text) && !n.text.includes(first(ra)) && !n.text.includes(first(rb)));
  if (news.length) frames.push([1.4, () => {
    const n = news[Math.floor(Math.random() * news.length)];
    return [[a, line(ca, `[Did you hear?|Have you heard?|Big news:] ${n.text.replace(/\.$/, '')}.`)], [b, line(cb, n.kind === 'ok' ? '{reactGood}' : '[Oh no|That\'s awful|I heard|Scary times]. [What next|Stay safe|I don\'t like it]...')]];
  }]);
  // choose by weight
  let tot = 0; for (const [w] of frames) tot += w;
  let x = Math.random() * tot, fn = frames[0][1];
  for (const [w, f] of frames) if ((x -= w) <= 0) { fn = f; break; }
  const out = fn().filter((l) => l[1]);
  for (const [ch, t] of out) { const hs = hist(ch.resident); hs.push(t); if (hs.length > 30) hs.shift(); }
  return out;
}

// every word these builders can say, for the pronunciation editor
const literals = (fn) => (String(fn).match(/'(?:[^'\\]|\\.)*'/g) || []).map((q) => q.slice(1, -1).replace(/\\'/g, "'")).filter((q) => !/[(){};=]|\b(const|return|if|line)\b/.test(q));
export const speechWords = () => tableWords(G, TOGETHER, WORDS_FOR_PRON, [newsT, gossipT, askT, chatLines, workLine, gossipLine, memoryLead].map(literals));
