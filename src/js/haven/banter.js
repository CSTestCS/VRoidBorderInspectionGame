// Table talk for the card games: what each player says, and how they carry themselves, when a hand
// goes their way or doesn't. Lines are by temperament (from personality), and people keep track of
// how the game is going for them: a run of good luck gets louder, a run of bad luck ends with
// someone thumping the table hard enough to make the cards jump.
import { audio } from '../audio.js';
import { sleep } from '../util.js';
import { fresh } from '../speech/fresh.js';

const STYLE = {
  cheerful: 'warm', friendly: 'warm', chatty: 'warm', polite: 'warm',
  shy: 'shy', nervous: 'shy', coward: 'shy',
  proud: 'proud',
  calm: 'cool', stoic: 'cool', weary: 'cool',
  grumpy: 'sour', suspicious: 'sour',
  energetic: 'warm', drunk: 'warm', flirt: 'warm', tsundere: 'shy', competitive: 'proud', hothead: 'sour',
};
export const styleOf = (ch) => STYLE[ch?.resident?.spec?.personality] || 'warm';
// how someone plays, by kind (and a few personalities their own way):
//   risk: chases the big result over the safe one; spite: goes after other players (most of all
//   ones they dislike); show: plays for effect; tease: needles friends; talk: how much they say
const TEMPER = {
  warm: { risk: 0.55, spite: 0.15, show: 0.7, tease: 0.55, talk: 1.15 },
  shy: { risk: 0.15, spite: 0.05, show: 0.15, tease: 0.12, talk: 0.55 },
  proud: { risk: 0.8, spite: 0.4, show: 0.6, tease: 0.6, talk: 1.1 },
  cool: { risk: 0.45, spite: 0.25, show: 0.1, tease: 0.3, talk: 0.65 },
  sour: { risk: 0.5, spite: 0.8, show: 0.25, tease: 0.75, talk: 1.0 },
};
const TEMPER_OF = {
  competitive: { risk: 0.9, spite: 0.55 }, hothead: { risk: 0.75, spite: 0.9 }, drunk: { risk: 0.95, show: 0.9, talk: 1.3 },
  coward: { risk: 0.05, talk: 0.4 }, nervous: { risk: 0.1 }, chatty: { talk: 1.4 }, stoic: { talk: 0.45, show: 0 }, flirt: { show: 0.85, tease: 0.7 }, tsundere: { tease: 0.6, spite: 0.3 },
};
export const temperOf = (ch) => ({ ...TEMPER[styleOf(ch)], ...(TEMPER_OF[ch?.resident?.spec?.personality] || {}) });
const pick = fresh; // the line heard least recently (speech/fresh.js)

// each event: lines by style, a gesture (or several to pick from) and a passing expression
// {you} is the officer, {other} the other player in an exchange
export const EV = {
  start: {
    warm: ["Okay! Let's have fun.", "I'm feeling lucky today!", 'No going easy on me, alright?'],
    shy: ["I'm not very good at this...", "Go easy on me, okay?", "I'll try my best..."],
    proud: ["I should warn you: I don't lose.", 'Prepare yourself, officer.', 'This will be over quickly.'],
    cool: ["Let's see how it falls.", 'Deal.', "Whenever you're ready."],
    sour: ["Don't think I won't watch your hands.", "I'm counting the cards after.", 'Hmph. Deal, then.'],
    g: { warm: 'bounce', shy: 'touchFace', proud: 'leanBack', cool: 'nod', sour: 'eyeRoll' }, mood: { warm: 'happy', proud: 'happy', sour: 'angry' },
  },
  good: {
    warm: ['Ooh, nice!', 'Yes!', 'Hehe, mine.'], shy: ['Oh! Good...', 'Ah, I got it.', 'Hehe...'], proud: ['Naturally.', 'As expected.', 'Too easy.'],
    cool: ['Hm.', 'Good.', "That'll do."], sour: ['About time.', 'Finally.', 'Hmph. Good.'],
    g: { warm: 'fistPump', shy: 'giggle', proud: 'leanBack', cool: 'nod', sour: 'nod' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy' },
  },
  bad: {
    warm: ['Aw, shucks.', 'Oh, come on!', 'Rats!'], shy: ['Oh no...', 'Ah... okay.', 'Mm...'], proud: ['A fluke.', "That doesn't count.", 'Hmph.'],
    cool: ['Mm.', 'Unlucky.', 'Fine.'], sour: ['Tch.', 'Of course.', 'Figures.'],
    g: { warm: 'throwHandsUp', shy: 'slump', proud: 'eyeRoll', cool: 'shrug', sour: 'shake' }, mood: { warm: 'surprised', shy: 'sad', proud: 'angry', sour: 'angry' },
  },
  bigWin: {
    warm: ['Yes! Yes yes yes!', 'Did you see that?!', 'Come to me, cards!'], shy: ['I— I got them all!', 'Oh! Oh, that was lucky!', 'Is that... all mine?'],
    proud: ['Witness greatness.', "Read 'em and weep.", 'And that is how it is done.'], cool: ['...Well. That was something.', "I'll take those.", 'Hm. Generous of you.'],
    sour: ['Ha! Finally!', 'Now we are talking.', 'About time the deck paid up.'],
    g: { warm: 'cheer', shy: 'clap', proud: 'fistPump', cool: 'nod', sour: 'fistPump' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy', cool: 'relaxed', sour: 'happy' },
  },
  bigLoss: {
    warm: ["No! I had a Warden in there!", 'Noooo, my cards!', "That's so many cards!"], shy: ["Aw... there go my cards.", 'Oh no, oh no...', "That's... a lot of cards."],
    proud: ['Impossible.', 'I demand a recount.', 'You got lucky. Once.'], cool: ['...That stings.', 'Ah. Well.', 'Hm. Costly.'],
    sour: ['Are you kidding me?!', 'Rigged. This deck is rigged.', 'Oh, come ON.'],
    g: { warm: 'headInHands', shy: 'hideFace', proud: 'fistsClench', cool: 'sigh', sour: 'fistsClench' }, mood: { warm: 'sad', shy: 'sad', proud: 'angry', cool: 'sad', sour: 'angry' },
  },
  streakWin: {
    warm: ["I'm on a roll!", "Can't stop me now!", 'Is it me, or am I amazing today?'], shy: ["I keep winning... I'm sorry!", 'Is this really happening?'],
    proud: ['Are you even trying, officer?', 'Shall I play with one hand?'], cool: ['The cards like me tonight.', 'Hm. A good run.'], sour: ['Ha. Not so smug now, are you?', 'Keep them coming.'],
    g: { warm: 'cheer', shy: 'giggle', proud: 'leanBack', cool: 'leanBack', sour: 'leanBack' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy', cool: 'relaxed', sour: 'happy' },
  },
  streakLose: {
    warm: ['Why does this keep happening?!', 'The deck hates me!', 'Okay, I give up! No I don\'t.'], shy: ["I'm so bad at this...", 'Maybe I should just watch...'],
    proud: ['This is unacceptable.', 'Something is wrong with this deck.'], cool: ['...Of course.', 'This deck has a grudge.'],
    sour: ['Unbelievable! Every single time!', "I'm done. No— deal. Deal again."],
    g: { warm: 'headInHands', shy: 'hideFace', proud: 'fistsClench', cool: 'sigh', sour: 'slam' }, mood: { warm: 'sad', shy: 'sad', proud: 'angry', cool: 'sad', sour: 'angry' },
  },
  idle: {
    warm: ['So, how was work this week?', 'Do you play much at the checkpoint?', 'I love the sound of shuffling.', 'Hmm, hmm, hmm...'],
    shy: ['...', 'Um... your turn? No, mine.', 'This is nice.'], proud: ['I was champion of my old block, you know.', 'Take your time. I have all night.'],
    cool: ['...', 'Quiet night.', 'Mm.'], sour: ['Hurry up.', "Don't stall.", '...'],
    g: { warm: 'bounce', shy: 'lookDown', proud: 'leanBack', cool: 'lookAround', sour: 'footTap' },
  },
  think: {
    warm: ['Hmm, which one...', 'Ooh, decisions.', 'Eeny, meeny...'], shy: ['Um...', 'Let me see...'], proud: ['Let me see.', 'Obviously...'],
    cool: ['...', 'Hm.'], sour: ['Hm.', '...Don\'t rush me.'],
    g: { warm: 'tapChin', shy: 'tapChin', proud: 'tapChin', cool: 'tapChin', sour: 'scratchHead' },
  },
  nearWin: {
    warm: ['Almost there!', "Ooh, I can smell victory!"], shy: ["I'm... nearly out?", 'Oh! Just a little more...'],
    proud: ['Say goodbye, officer.', 'One more move.'], cool: ['Nearly done.', 'Almost.'], sour: ["Don't you dare.", 'Not long now.'],
    g: { warm: 'bounce', shy: 'touchFace', proud: 'leanBack', cool: 'nod', sour: 'leanIn' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy' },
  },
  playerNear: {
    warm: ["Oh no, you're nearly out!", "Wait wait wait, don't win yet!"], shy: ["You're winning... oh dear.", "Oh no, you're almost out..."],
    proud: ["Don't get comfortable.", 'You think you have me?'], cool: ['You might have this.', 'Hm. Close.'], sour: ["Don't you dare win.", "I'm watching you."],
    g: { warm: 'plead', shy: 'clutchChest', proud: 'fistsClench', cool: 'leanIn', sour: 'leanIn' }, mood: { warm: 'surprised', shy: 'surprised', sour: 'angry' },
  },
  tease: {
    warm: ['{other}, are you even awake?', "Ha! Looks like {other}'s cards are cold!"], shy: ['Sorry, {other}...', '{other}, um... good luck?'],
    proud: ["Keep up, {other}.", "{other}, you're making this easy."], cool: ['Your move, {other}.', "Careful, {other}."], sour: ['Pay attention, {other}.', "{other}'s face says it all."],
    g: { warm: 'pointAt', shy: 'giggle', proud: 'leanBack', cool: 'glance', sour: 'pointAt' }, mood: { warm: 'happy', proud: 'happy' },
  },
  retort: {
    warm: ["Hey! Just you wait!", "You're going down for that!"], shy: ['H-hey...', "That's mean..."], proud: ['We will see who laughs last.', 'Enjoy it while it lasts.'],
    cool: ['Mm. We\'ll see.', '...Noted.'], sour: ["Watch it.", "Say that again when I'm winning."],
    g: { warm: 'pointAt', shy: 'shrinkBack', proud: 'fistsClench', cool: 'shrug', sour: 'eyeRoll' }, mood: { warm: 'angry', shy: 'sad', proud: 'angry', sour: 'angry' },
  },
  cheat: {
    warm: ['Hey, no peeking!', 'Are you looking at my cards?'], shy: ["Are you... looking?", 'D-don\'t peek...'], proud: ['Eyes on your own cards, officer.'],
    cool: ['Your eyes are wandering.'], sour: ['I SAW that.', 'Cheat.'],
    g: { warm: 'pointAt', shy: 'shrinkBack', proud: 'pointAt', cool: 'glance', sour: 'pointAt' }, mood: { warm: 'surprised', shy: 'surprised', sour: 'angry' },
  },
  hit: {
    warm: ['Seriously?!', "You'll pay for that!", 'Noooo!'], shy: ['Oh no...', 'Why me...', 'More cards...'], proud: ['How dare you.', 'A petty move.'],
    cool: ['...Really.', 'Noted.'], sour: ['Oh, you are DEAD.', 'Really? REALLY?'],
    g: { warm: 'throwHandsUp', shy: 'slump', proud: 'fistsClench', cool: 'sigh', sour: 'slam' }, mood: { warm: 'angry', shy: 'sad', proud: 'angry', cool: 'sad', sour: 'angry' },
  },
  hitOther: {
    warm: ['Ha! Take that!', 'Draw up, friend!'], shy: ['Sorry!', 'S-sorry...'], proud: ['Draw, peasant.', 'Your hand looked light.'],
    cool: ['Draw.', 'Nothing personal.'], sour: ['Draw. And smile.', 'Ha. Enjoy.'],
    g: { warm: 'fistPump', shy: 'touchFace', proud: 'leanBack', cool: 'shrug', sour: 'leanBack' }, mood: { warm: 'happy', proud: 'happy', sour: 'happy' },
  },
  last: { warm: ['Last light!'], shy: ['L-last light!'], proud: ['Last light. Start sweating.'], cool: ['Last light.'], sour: ['Last light. Don\'t even think about it.'], g: { warm: 'fistPump', shy: 'touchFace', proud: 'leanBack', cool: 'nod', sour: 'pointAt' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy' } },
  caughtYou: {
    warm: ["Ha! You forgot to call it! Draw two!"], shy: ["Um... you didn't say last light..."], proud: ['Sloppy. Draw two.'], cool: ["You didn't call it. Draw two."], sour: ['Gotcha. Draw two.'],
    g: { warm: 'pointAt', shy: 'pointAt', proud: 'pointAt', cool: 'pointAt', sour: 'pointAt' }, mood: { warm: 'happy', proud: 'happy', sour: 'happy' },
  },
  caught: { warm: ['Argh! Fine, fine!'], shy: ['Ah! I forgot...'], proud: ['...I was about to say it.'], cool: ['Mm. Fair.'], sour: ['Tch. Fine.'], g: { warm: 'facepalm', shy: 'hideFace', proud: 'eyeRoll', cool: 'shrug', sour: 'facepalm' }, mood: { warm: 'surprised', shy: 'sad', proud: 'angry', sour: 'angry' } },
  // ---- around a bigger table: watching, and how people get on with each other
  kibitz: {
    warm: ['Ooh, nice one, {other}!', 'Did you see that? {other}, you sneak!', 'Go on, {other}!'], shy: ['Oh... clever, {other}.', 'That was good, {other}...'],
    proud: ["Not bad, {other}. For an amateur.", "Hm. {other} has been practising."], cool: ['Neat, {other}.', 'Good move.'], sour: ["Lucky, {other}.", "Don't let it go to your head, {other}."],
    g: { warm: 'clap', shy: 'clap', proud: 'nod', cool: 'nod', sour: 'eyeRoll' }, mood: { warm: 'happy', shy: 'happy' },
  },
  groan: {
    warm: ['Oof. {other}, no!', 'Oh no, {other}...'], shy: ['Oh... poor {other}.', 'Ah...'], proud: ['A mistake, {other}.', 'I would never.'],
    cool: ['Hm. Unlucky, {other}.', '...Ouch.'], sour: ['Ha! {other}, really?', 'Called it.'],
    g: { warm: 'facepalm', shy: 'touchFace', proud: 'shake', cool: 'sigh', sour: 'leanBack' }, mood: { warm: 'surprised', shy: 'sad', sour: 'happy' },
  },
  cheerOn: {
    warm: ['Come on, {other}, you can do it!', "{other}! {other}! {other}!"], shy: ['Good luck, {other}...', "You've got this, {other}."], proud: ['Do not embarrass us, {other}.'],
    cool: ['Steady, {other}.'], sour: ["Don't blow it, {other}."],
    g: { warm: 'fistPump', shy: 'clap', proud: 'nod', cool: 'nod', sour: 'leanIn' },
  },
  needle: {
    warm: ["Careful, {other}, you're losing your touch!", 'Is that the best you have, {other}?'], shy: ["...{other} always does that.", 'Um... {other} cheats. A little.'],
    proud: ['{other} plays like they cook. Badly.', 'I have seen children play better, {other}.'], cool: ["{other}. Don't.", 'Typical {other}.'], sour: ["Of course {other} would. Of course.", "Nobody asked you, {other}."],
    g: { warm: 'pointAt', shy: 'glance', proud: 'leanBack', cool: 'glance', sour: 'eyeRoll' }, mood: { proud: 'happy', sour: 'angry' },
  },
  congrats: {
    warm: ['Well played, {other}!', 'Yay, {other}!'], shy: ['Congratulations, {other}...', 'You were great, {other}.'], proud: ['Hmph. Congratulations, {other}.', 'You earned it, {other}. This once.'],
    cool: ['Good game, {other}.', 'Deserved, {other}.'], sour: ['Fine. Good game, {other}.', '...Congrats, {other}. I guess.'],
    g: { warm: 'clap', shy: 'clap', proud: 'nod', cool: 'nod', sour: 'shrug' }, mood: { warm: 'happy', shy: 'happy' },
  },
  congratsFriend: {
    warm: ['{other}! I knew you would!', "That's my {other}!"], shy: ['{other}! You did it!', "I'm so happy for you, {other}."], proud: ['Of course {other} won. My friend has taste.'],
    cool: ['Nicely done, {other}. Really.'], sour: ['...Good. Better you than anyone else, {other}.'],
    g: { warm: 'cheer', shy: 'clap', proud: 'clap', cool: 'clap', sour: 'nod' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy', cool: 'relaxed', sour: 'happy' },
  },
  congratsGrudge: {
    warm: ['...Yay. {other}. Great.', 'Ugh, of all people. Fine. Well done, {other}.'], shy: ['...Oh. {other} won.', 'Mm. Congratulations... I suppose.'], proud: ['{other}? Fluke. Mark my words.'],
    cool: ['...Hm.', 'Well. {other}.'], sour: ["Don't look so smug, {other}.", 'Rigged. Obviously rigged.'],
    g: { warm: 'shrug', shy: 'lookDown', proud: 'eyeRoll', cool: 'sigh', sour: 'fistsClench' }, mood: { warm: 'sad', shy: 'sad', proud: 'angry', sour: 'angry' },
  },
  officerWon: {
    warm: ['The officer wins! Of course you do.', "You're good at this, officer!"], shy: ['You won... you really are good at everything.', 'Well played, officer.'], proud: ['Enjoy it, officer. Next time is mine.'],
    cool: ['Good game, officer.', 'Well played.'], sour: ['Hmph. Beginner\'s luck, officer.', 'Fine. You win. Today.'],
    g: { warm: 'clap', shy: 'clap', proud: 'fistsClench', cool: 'nod', sour: 'shrug' }, mood: { warm: 'happy', shy: 'happy', proud: 'angry' },
  },
  officerWonCold: {
    warm: ['Huh. You won. Good for you.', 'Of course the officer wins.'], shy: ['...Of course you won.', 'Mm.'], proud: ['Do you inspect the cards too, officer?'],
    cool: ['...Fine.'], sour: ['Figures. The officer always gets what they want.', 'Checked our pockets for aces, did you?'],
    g: { warm: 'shrug', shy: 'lookDown', proud: 'eyeRoll', cool: 'shrug', sour: 'eyeRoll' }, mood: { proud: 'angry', sour: 'angry' },
  },
  // friends ribbing each other: a jab when it goes badly, a grudging word when it goes well, and the reply
  teaseFriend: {
    warm: ['Ha! {other}, that was terrible!', "Oh no, {other}. Oh no no no.", "{other}! I'm telling everyone about that one!"], shy: ['{other}... hehe, sorry.', 'Oops, {other}...'],
    proud: ['Is that your best, {other}? I expected more.', '{other}, I taught you better than that.'], cool: ['Bold choice, {other}.', 'Mm. Classic {other}.'], sour: ['{other}, you\'re hopeless. Truly.', 'Ha! Serves you right, {other}.'],
    g: { warm: 'pointAt', shy: 'giggle', proud: 'leanBack', cool: 'glance', sour: 'pointAt' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy', sour: 'happy' },
  },
  ribFriend: {
    warm: ['Oi! {other}, who let you get good?', "Lucky, {other}! Total luck!"], shy: ['{other}, that\'s not fair... hehe.'], proud: ["Don't get used to it, {other}.", 'Beginner\'s luck, {other}.'],
    cool: ['Show-off, {other}.', 'Fine, {other}. That was good.'], sour: ['Ugh. Of course it\'s {other}.', 'Quit while you\'re ahead, {other}.'],
    g: { warm: 'pointAt', shy: 'giggle', proud: 'eyeRoll', cool: 'nod', sour: 'eyeRoll' }, mood: { warm: 'happy', shy: 'happy' },
  },
  teaseBack: {
    warm: ["Hey! You're one to talk, {other}!", 'Just you wait, {other}!'], shy: ['M-mean, {other}...', "{other}! Don't laugh!"], proud: ['Laugh now, {other}. Weep later.', 'I am letting you win, {other}.'],
    cool: ['Noted, {other}.', 'Your turn is coming, {other}.'], sour: ['Shut it, {other}.', 'Watch yourself, {other}.'],
    g: { warm: 'pointAt', shy: 'shrinkBack', proud: 'fistsClench', cool: 'shrug', sour: 'eyeRoll' }, mood: { warm: 'happy', shy: 'sad', proud: 'angry', sour: 'angry' },
  },
  // their own move: crowing about a good one, sulking over a bad one
  boast: {
    warm: ['Yes! Did you see that?', 'Ooh, I am on FIRE!'], shy: ['Oh! It worked...!', 'I... did it?'], proud: ['Flawless, as expected.', 'Take notes, everyone.', 'Was there ever any doubt?'],
    cool: ['That\'ll do.', 'As planned.'], sour: ['Ha! Take that!', 'Finally something goes my way.'],
    g: { warm: 'fistPump', shy: 'giggle', proud: 'leanBack', cool: 'nod', sour: 'fistPump' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy', cool: 'relaxed', sour: 'happy' },
  },
  sulk: {
    warm: ['Aw, come on!', 'That was not my plan!'], shy: ['Oh no...', 'I knew I\'d mess it up...'], proud: ['A temporary setback.', 'I meant to do that.'],
    cool: ['Hm. Unfortunate.', 'Not ideal.'], sour: ['Typical. TYPICAL.', 'This game hates me.', 'Rigged. All of it.'],
    g: { warm: 'sigh', shy: 'slump', proud: 'eyeRoll', cool: 'shrug', sour: 'slam' }, mood: { warm: 'sad', shy: 'sad', proud: 'angry', sour: 'angry' },
  },
  out: { warm: ["And that's the game!", "Out! I'm out!"], shy: ['I— I won? Out of cards!'], proud: ['And that is that.'], cool: ['Out.', 'Game.'], sour: ['Ha! Out!'], g: { warm: 'cheer', shy: 'clap', proud: 'leanBack', cool: 'nod', sour: 'fistPump' }, mood: { warm: 'happy', shy: 'happy', proud: 'happy', cool: 'relaxed', sour: 'happy' } },
};

export class Banter {
  // sc: the Scene; table: the CardTable (to make the cards jump when someone thumps it)
  constructor(sc, table) {
    this.sc = sc; this.table = table;
    this.last = new Map(); this.lastAny = 0;
    this.streak = new Map(); // character -> +n wins in a row / −n losses in a row
    this.heat = new Map(); // frustration that builds up and fades
  }
  style(ch) { return styleOf(ch); }
  // say something for an event; returns seconds spoken (0 if they held their tongue)
  ev(ch, key, { force = false, other = null, chance = 1 } = {}) {
    if (!ch) return 0;
    const E = EV[key], st = this.style(ch), now = performance.now();
    if (!E) return 0;
    // the chatty speak up more, the quiet ones less
    const talk = temperOf(ch).talk ?? 1;
    if (!force && (Math.random() > Math.min(1, chance * talk) || now - (this.last.get(ch) || 0) < 3500 / talk || now - this.lastAny < 1400)) return 0;
    this.last.set(ch, now); this.lastAny = now;
    const lines = E[st] || E.warm;
    const text = pick(lines).replaceAll('{you}', 'officer').replaceAll('{other}', other ? (typeof other === 'string' ? other : this.sc.name(other).split(' ')[0]) : 'officer');
    const g = E.g?.[st];
    if (g === 'slam') this.slam(ch);
    else if (g) this.sc.anim(ch, g);
    const m = E.mood?.[st];
    if (m) this.sc.flash(ch, m, 0.8, 2);
    return this.sc.say(ch, text, { chatter: true });
  }
  // a gesture with no words (when they've talked a lot)
  react(ch, good) {
    if (!ch) return;
    const st = this.style(ch);
    if (good) { this.sc.anim(ch, pick({ warm: ['bounce', 'fistPump'], shy: ['giggle'], proud: ['leanBack', 'nod'], cool: ['nod'], sour: ['nod'] }[st])); this.sc.flash(ch, 'happy', 0.6, 1.5); }
    else { this.sc.anim(ch, pick({ warm: ['sigh', 'shrug'], shy: ['slump', 'lookDown'], proud: ['eyeRoll'], cool: ['sigh'], sour: ['shake', 'eyeRoll'] }[st])); this.sc.flash(ch, st === 'sour' || st === 'proud' ? 'angry' : 'sad', 0.5, 1.5); }
  }
  // how a round went for someone: small or big (many cards), keeping a streak and a temper
  async result(ch, won, big = false) {
    if (!ch) return;
    const s = this.streak.get(ch) || 0, ns = won ? Math.max(1, s + 1) : Math.min(-1, s - 1);
    this.streak.set(ch, ns);
    const heat = Math.max(0, (this.heat.get(ch) || 0) * 0.8 + (won ? -0.5 : big ? 1.4 : 0.6));
    this.heat.set(ch, heat);
    if (!won && heat > 2.6 && this.style(ch) !== 'cool') {
      // frustration boils over
      this.heat.set(ch, 0.5);
      this.slam(ch);
      await sleep(400);
      return this.ev(ch, ns <= -3 ? 'streakLose' : 'bigLoss', { force: true });
    }
    if (ns === 3 || ns === 5) return this.ev(ch, 'streakWin', { force: true });
    if (ns === -3 || ns === -5) return this.ev(ch, 'streakLose', { force: true });
    if (big) return this.ev(ch, won ? 'bigWin' : 'bigLoss', { force: true });
    if (!this.ev(ch, won ? 'good' : 'bad', { chance: 0.35 })) this.react(ch, won);
  }
  // both fists down on the table: the cards jump and the officer feels it
  slam(ch) {
    this.sc.anim(ch, 'slam');
    this.sc.flash(ch, 'angry', 1, 2.2);
    setTimeout(() => {
      audio.burst({ dur: 0.16, freq: 140, type: 'lowpass', gain: 0.9 });
      audio.tone({ freq: 70, dur: 0.15, gain: 0.3 });
      this.sc.H.player.shake?.(0.012, 0.3);
      this.table?.jolt?.();
    }, 660);
  }
  // one player needles another, who may answer back
  async exchange(a, b) {
    if (!a || !b) return;
    const d = this.ev(a, 'tease', { other: b, chance: 1 });
    if (!d) return;
    await sleep(d * 1000 + 300);
    if (Math.random() < 0.75) this.ev(b, 'retort', { other: a, force: true });
  }
}
