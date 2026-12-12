// Personality quirks: small beats that only a certain kind of person would do. A hothead kicks the
// drain grate, an energetic visitor jogs on the spot, a drunk loses their footing, a flirt leans on
// the glass, a competitive resident challenges the officer and keeps score across visits, a
// tsundere is caught staring. Some give the officer a quick choice; some remember what happened
// (a running score, a drink turned down, a temper that cools as they get to know you).
// Each beat: { id, pers, where: ['gate'|'haven'], stand?, if?(c), steps, choice?: { opts, none }, }
// A step does any of: a (gesture, or a list played in turn), f [face, weight, secs], m (mood),
// b (blush), say (line(s), or a function of the context), you (the officer's words), w (ms to wait),
// sfx, wink, eyes, fav (favor), fn (anything else).
import { fresh } from './speech/fresh.js';

const pick = fresh; // the line heard least recently (speech/fresh.js)
const NUM = ['nil', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const num = (n) => NUM[n] || String(n);
const close = (c) => (c.r ? (c.r.affection || 0) >= 14 : c.I.favor >= 50);

export const QUIRKS = [
  // ---------------------------------------------------------------- short-tempered
  { id: 'kick', pers: 'hothead', where: ['gate', 'haven'], stand: true, if: (c) => !(c.r?.calmer >= 3), steps: [
    { a: 'fistsClench', m: { angry: 0.7 }, w: 500 },
    { a: 'stomp', sfx: 'thud', f: ['angry', 1, 2], w: 300 },
    { say: (c) => c.where === 'gate' ? pick(['This STUPID drain! Who designs a room like this?!', 'Argh! Everything in here is cold and wet and STUPID!', 'I swear, if one more thing goes wrong today...']) : pick(['That stupid, stupid— ARGH!', 'Who leaves a bucket in the middle of the street?!', 'Nobody touch me. I\'m FINE.']) },
  ], choice: { secs: 7, opts: [
    ['firm', '"Calm down. Now."', [{ you: 'Calm down. Now.' }, { a: 'eyeRoll', say: ['Fine! I\'m calm. Look at me being calm.', 'Don\'t tell me to calm down! ...I\'m calm.'], fav: -3 }]],
    ['soft', '"Take a breath. It\'s alright."', [{ you: 'Take a breath. It\'s alright.' }, { a: 'sigh', m: { sad: 0.3 }, w: 600 }, { say: ['...Sorry. Sorry. It\'s not you. It\'s never you.', '...Yeah. Okay. One breath. ...Sorry I shouted.', '*deep breath* ...I\'m working on it. I really am.'], fav: 5, fn: (c) => { if (c.r) c.r.calmer = (c.r.calmer || 0) + 1; } }]],
  ], none: [{ a: 'sigh', say: ['...Sorry. Sorry. Forget that.'] }] } },
  { id: 'calmer', pers: 'hothead', where: ['haven'], if: (c) => c.r?.calmer >= 3, steps: [
    { a: 'fistsClench', w: 700 }, { a: 'sigh', m: { relaxed: 0.4 }, w: 500 },
    { say: ['...One. Two. Three. ...See? Didn\'t even shout.', 'Someone took my seat in the Canteen. And I just... sat somewhere else. Proud of me?', 'Counting to ten works. Who knew. You did, I suppose.'], f: ['happy', 0.6, 2], fav: 2 },
  ] },

  // ---------------------------------------------------------------- energetic
  { id: 'jog', pers: 'energetic', where: ['gate', 'haven'], stand: true, steps: [
    { a: ['bounce', 'bounce', 'stretch'], f: ['happy', 0.6, 2] },
    { say: (c) => c.where === 'gate' ? pick(['Sorry, sorry, I can\'t stand still! Can I do laps while I wait?', 'Is there a limit on jumping jacks in here? There should be a sign.', 'I\'ve been still for, like, two whole minutes. That\'s a record!']) : pick(['Race you to the fountain! ...No? Okay. Next time.', 'I\'ve done the wall walk four times today! Four!', 'Do you want to go for a run? Right now? I\'m going for a run.']) },
  ], choice: { secs: 7, opts: [
    ['go', '"Go on then. Burn it off."', [{ you: 'Go on then. Burn it off.' }, { a: ['jumpForJoy', 'bounce'], say: ['Yes! Thank you! Woo!', 'Best. Officer. Ever.'], f: ['happy', 1, 2], fav: 5 }]],
    ['still', '"Stand still, please."', [{ you: 'Stand still, please.' }, { a: 'footTap', say: ['Standing. Standing very still. ...Is this still? It feels still.', 'Okay! Statue mode. ...How long does statue mode last?'], fav: -1 }]],
  ] } },
  { id: 'helper', pers: 'energetic', where: ['haven'], steps: [
    { a: 'explain', say: ['I helped dig three garden beds before lunch. Three! Need anything carried? Anything at all?', 'The workshop let me sort every screw by size. Took ages. Loved it.', 'If you need a runner, I\'m your runner. I mean that literally.'], f: ['happy', 0.6, 2] },
  ] },

  // ---------------------------------------------------------------- drunk
  { id: 'stumble', pers: 'drunk', where: ['gate', 'haven'], stand: true, if: (c) => !(c.r?.sober >= 3), steps: [
    { a: 'sway', w: 400 }, { a: 'flinch', f: ['surprised', 0.8, 1.2], sfx: 'scuff', w: 400 },
    { say: ['Whoa! Whoa. Who moved the floor? *hic*', 'Easy... easy... I\'m good. Floor\'s just tilted.', 'Hah! Nearly went over there. *hic* Didn\'t, though!'] },
  ], choice: { secs: 7, opts: [
    ['steady', '"Steady. Hold on to something."', [{ you: 'Steady. Hold on to something.' }, { a: 'nod', say: ['You\'re a good one, you know that? A good one. *hic*', 'Holding on. Holding on to... this. Thanks, pal.'], fav: 4 }]],
    ['water', '"Drink some water. Lots of it."', [{ you: 'Drink some water. Lots of it.' }, { a: 'sigh', say: ['Water. Ugh. ...Fine. For you.', 'You sound like my mother. ...She was right too.'], fav: 1, fn: (c) => { if (c.r) c.r.sober = (c.r.sober || 0) + 1; } }]],
  ], none: [{ a: 'giggle', say: ['*hic*'] }] } },
  { id: 'sing', pers: 'drunk', where: ['gate', 'haven'], if: (c) => !(c.r?.sober >= 3), steps: [
    { a: 'sway', m: { happy: 0.6 }, eyes: 0.4, w: 300 },
    { say: ['♪ Oh the road is long and the beer is warm... ♪ *hic* How does the next bit go?', '♪ Lay me down by the river, lay me down... ♪ Hehe. Sorry. I sing when I\'m happy.', '♪ One more cup for the walker, one more... ♪ *hic*'], emotion: 'happy' },
    { a: 'giggle', eyes: 0 },
  ] },
  { id: 'sober', pers: 'drunk', where: ['haven'], if: (c) => c.r?.sober >= 3, steps: [
    { a: 'rubNeck', m: { relaxed: 0.3 } },
    { say: ['Three days without a drop. My hands still shake. But I can remember yesterday, which is new.', 'Turns out the Haven looks different sober. Smaller. Kinder.', 'You kept telling me to drink water. I listened, eventually. Thank you for that.'], fav: 2, f: ['happy', 0.5, 2] },
  ] },

  // ---------------------------------------------------------------- flirt
  { id: 'lean', pers: 'flirt', where: ['gate', 'haven'], if: (c) => c.I.favor > -10, steps: [
    { a: 'leanIn', wink: true, b: 0.3, m: { happy: 0.6 } },
    { say: (c) => c.where === 'gate' ? pick(['So, officer. Do you inspect everyone this thoroughly, or just me?', 'You\'ve got very steady hands. I noticed.', 'Is it hot in here, or is that just the company?']) : pick(['There you are. I was starting to think you were avoiding me.', 'You look good today. Did you do that on purpose?', 'Come here often? ...You do, don\'t you. I\'ve been keeping track.']) },
  ], choice: { secs: 7, opts: [
    ['back', '"Only you."', [{ you: 'Only you.' }, { a: 'giggle', b: 0.8, f: ['happy', 1, 2.5], say: ['Oh! Well. I didn\'t think you\'d play along. I like you more already.', 'Careful, officer. I might take that seriously.'], fav: 6 }]],
    ['pro', '"Let\'s keep this professional."', [{ you: 'Let\'s keep this professional.' }, { a: 'smoothHair', say: ['Spoilsport. ...For now.', 'Mm. Professional. I can do professional. Watch me be very, very professional.'], fav: -1 }]],
  ] } },
  { id: 'fixhair', pers: 'flirt', where: ['haven'], stand: true, if: close, steps: [
    { a: 'reachOut', say: ['Hold still. You\'ve got something in your hair. ...There. Perfect.', 'Your collar\'s all crooked. Let me— there. Much better.'], b: 0.4, f: ['happy', 0.8, 2.5], fav: 3 },
  ] },

  // ---------------------------------------------------------------- competitive
  { id: 'challenge', pers: 'competitive', where: ['gate', 'haven'], steps: [
    { a: 'pointAt', f: ['happy', 0.5, 2] },
    { say: (c) => { const s = c.r?.rival; const tally = s && (s.won + s.lost) ? ` It's ${num(s.won)}–${num(s.lost)} to ${s.won >= s.lost ? 'me' : 'you'}, by the way.` : ''; return pick(['Staring contest. Right now. First to blink loses.', 'Bet you can\'t guess how many days I was on the road. Go on.', 'Coin toss. Call it. Loser owes the winner a favour.']) + tally; } },
  ], choice: { secs: 8, opts: [
    ['on', '"You\'re on."', [{ you: 'You\'re on.' }, { eyes: 0, w: 1400, fn: (c) => { c.win = Math.random() < 0.5; const s = c.r ? (c.r.rival ||= { won: 0, lost: 0 }) : null; if (s) { if (c.win) s.won++; else s.lost++; } } },
      { if: (c) => c.win, a: ['fistPump', 'cheer'], f: ['happy', 1, 2.5], say: ['HA! Yes! Undefeated!', 'Ha! Too easy. Want a rematch? You\'ll lose that too.'], fav: 3 },
      { if: (c) => !c.win, a: 'stomp', f: ['angry', 0.7, 2], say: ['No! No, that doesn\'t count. I wasn\'t ready!', 'Best two out of three. I insist. ...Fine. You win. THIS time.'], fav: 5 }]],
    ['no', '"Not now."', [{ you: 'Not now.' }, { a: 'eyeRoll', say: ['Scared? That\'s fine. I\'d be scared of me too.', 'I\'ll take that as a forfeit. One–nil to me.'], fav: -1, fn: (c) => { if (c.r) (c.r.rival ||= { won: 0, lost: 0 }).won++; } }]],
  ] } },
  { id: 'boastScore', pers: 'competitive', where: ['haven'], if: (c) => c.r?.rival && c.r.rival.won + c.r.rival.lost >= 3, steps: [
    { a: 'explain', say: (c) => { const s = c.r.rival; return s.won > s.lost ? `${num(s.won)} wins to ${num(s.lost)}. I've written it on my wall. I'll show you sometime.` : s.won < s.lost ? `You've beaten me ${num(s.lost)} times. ${num(s.lost)}! I've been practising. Watch out.` : `All square at ${num(s.won)} each. The next one decides everything. Everything.`; }, f: ['happy', 0.4, 2] },
  ] },

  // ---------------------------------------------------------------- tsundere
  { id: 'caught', pers: 'tsundere', where: ['gate', 'haven'], steps: [
    { a: 'glance', w: 900 }, { a: 'eyeRoll', b: 0.7, f: ['surprised', 0.6, 1] },
    { say: ['I-I wasn\'t looking at you! I was looking at the... the wall. Behind you.', 'What? Why are you staring? I wasn\'t staring first!', 'Hmph. Don\'t flatter yourself. You\'re just in the way of the view.'] },
  ], choice: { secs: 7, opts: [
    ['tease', '"You were, though."', [{ you: 'You were, though.' }, { a: 'stomp', b: 1, f: ['angry', 0.6, 2], say: ['Was NOT! ...Idiot.', 'Shut up! I hate you! ...Not really. Shut up.'], fav: 3 }]],
    ['let', '"Of course not."', [{ you: 'Of course not.' }, { a: 'smoothHair', b: 0.4, say: ['...Good. As long as we agree.', '...Right. Obviously. ...Thanks.'], fav: 2 }]],
  ] } },
  { id: 'dere', pers: 'tsundere', where: ['haven'], if: close, steps: [
    { a: 'lookDown', b: 0.9, m: { happy: 0.4 }, w: 600 },
    { say: ['I... I made too many biscuits. You can have them. It\'s not like I made them for you. Okay, fine. I did.', 'I\'m glad you came. There. I said it. Never make me say it again.', 'If you ever stopped visiting, I\'d... I\'d be completely fine. Obviously. Just... don\'t stop visiting.'] },
    { a: 'coverFace', w: 800 },
  ] },

  // ---------------------------------------------------------------- chatty
  { id: 'overshare', pers: 'chatty', where: ['gate', 'haven'], steps: [
    { a: 'explain', say: ['So my cousin — not the nice one, the other one — she had this goat, right, and the goat—', 'Did I tell you about the bridge at Tallow Creek? It\'s not there any more. Long story. Very long. Here it goes.', 'Okay, so you know how sometimes you dream about teeth? I had one about soup. Hear me out.'] },
    { a: 'explainL', say: ['...and THEN the goat ate the map. The whole map! So we had to follow the goat.', '...anyway, that\'s why I don\'t trust ferrymen. Or soup.', '...and that\'s only the first part!'] },
  ], choice: { secs: 6, opts: [
    ['listen', '"Mm-hm. Go on."', [{ you: 'Mm-hm. Go on.' }, { a: 'giggle', f: ['happy', 0.9, 2], say: ['Nobody ever says go on! Okay, so—', 'You\'re a good listener, you know that? Rare.'], fav: 5 }]],
    ['focus', '"Could we focus?"', [{ you: 'Could we focus?' }, { a: 'lookDown', say: ['Right. Sorry. I talk when I\'m nervous. And when I\'m not.', 'Focusing! Mouth closed. ...Mostly.'], fav: -2 }]],
  ] } },

  // ---------------------------------------------------------------- suspicious
  { id: 'probe', pers: 'suspicious', where: ['gate'], steps: [
    { a: 'lookAround', w: 800 }, { a: 'pointOut' },
    { say: ['What\'s that camera for? Who sees what it records?', 'Where do my details go after this? Who keeps the list?', 'That door. Where does it go? Not the Haven door. The other one.'] },
  ], choice: { secs: 7, opts: [
    ['honest', '"Just the records office. Nobody else."', [{ you: 'Just the records office. Nobody else.' }, { a: 'tapChin', say: ['...Hm. If you say so.', '...Alright. I\'ll believe that. For now.'], fav: 4 }]],
    ['classified', '"That\'s classified."', [{ you: 'That\'s classified.' }, { a: 'shake', f: ['angry', 0.5, 1.5], say: ['Of course it is. It always is.', 'Classified. Right. That\'s exactly what I thought.'], fav: -4 }]],
  ] } },
  { id: 'watcher', pers: 'suspicious', where: ['haven'], steps: [
    { a: 'glance', w: 700 }, { a: 'leanIn', say: ['See the one by the stall? Third time today they\'ve walked past. I notice these things.', 'Someone went through the bins behind the Canteen last night. Not hungry. Looking.', 'I keep a list of who goes in and out of the gate. ...Don\'t look at me like that. Somebody should.'] },
  ] },

  // ---------------------------------------------------------------- proud
  { id: 'boast', pers: 'proud', where: ['gate', 'haven'], steps: [
    { a: 'pointOut', say: ['I\'ll have you know I was the best engineer in three settlements. The Haven is lucky to have me.', 'Most people would have given up on that road. I didn\'t, naturally.', 'You can tell I\'m not like the others in that queue. It\'s fine. You\'re allowed to say it.'] },
  ], choice: { secs: 6, opts: [
    ['impress', '"Impressive."', [{ you: 'Impressive.' }, { a: 'smoothHair', f: ['happy', 0.7, 2], say: ['I know. But it\'s nice to hear.', 'Finally, someone with taste.'], fav: 5 }]],
    ['deflate', '"Everyone here survived the road."', [{ you: 'Everyone here survived the road.' }, { a: 'eyeRoll', f: ['angry', 0.5, 2], say: ['...Not the same way. But fine.', 'Hmph. Some of us did it with style.'], fav: -4 }]],
  ] } },

  // ---------------------------------------------------------------- cheerful
  { id: 'cheerUp', pers: 'cheerful', where: ['gate', 'haven'], steps: [
    { a: 'bounce', f: ['happy', 0.9, 2] },
    { say: ['You look like you need a smile. Here! *grins* Free of charge!', 'Long shift? Want to hear the worst joke I know? Why did the scarecrow get promoted? Outstanding in his field!', 'Hey, whatever happens today, the sun came up. That\'s one good thing already!'] },
  ], choice: { secs: 6, opts: [
    ['smile', 'Smile back', [{ you: '*smiles*' }, { a: 'clap', say: ['There it is! Knew you had one in there!', 'Ha! Mission accomplished.'], fav: 5 }]],
    ['flat', '"Not now."', [{ you: 'Not now.' }, { a: 'nod', say: ['Okay! Saving it for later then.', 'No problem! It\'ll keep.'] }]],
  ] } },

  // ---------------------------------------------------------------- weary
  { id: 'doze', pers: 'weary', where: ['gate', 'haven'], steps: [
    { eyes: 0.8, a: 'slump', w: 1600 }, { eyes: 1, w: 1200 },
    { eyes: 0, a: 'flinchHead', f: ['surprised', 0.7, 1] },
    { say: ['Hm? I wasn\'t asleep. I was... resting my eyes.', 'Sorry. Sorry. Haven\'t slept properly in a week.', '...Where was I? Oh. Here. Still here.'] },
  ], choice: { secs: 6, opts: [
    ['rest', '"Rest a moment. You\'re safe here."', [{ you: 'Rest a moment. You\'re safe here.' }, { a: 'sigh', m: { relaxed: 0.6 }, say: ['...Safe. I\'d forgotten what that word felt like. Thank you.', 'Thank you. I mean it. Thank you.'], fav: 6 }]],
    ['wake', '"Stay awake, please."', [{ you: 'Stay awake, please.' }, { a: 'rubNeck', say: ['Awake. I\'m awake.', 'Right. Sorry.'], fav: -1 }]],
  ] } },

  // ---------------------------------------------------------------- nervous
  { id: 'normal', pers: 'nervous', where: ['gate'], steps: [
    { a: 'checkNails', w: 500 }, { a: 'rubArm', say: ['Is this normal? Is everyone checked like this? Am I in trouble?', 'You\'d tell me if something was wrong, right? Right?', 'Is that a good look or a bad look? I can\'t tell with you.'] },
  ], choice: { secs: 7, opts: [
    ['ok', '"Completely normal. You\'re doing fine."', [{ you: 'Completely normal. You\'re doing fine.' }, { a: 'sigh', m: { relaxed: 0.4 }, say: ['Okay. Okay. Thank you. Phew.', 'Oh thank goodness.'], fav: 5, fn: (c) => { if (c.run) c.g.scare(c.run, -0.2); } }]],
    ['silent', 'Say nothing', [{ a: 'hyperventilate', w: 1200 }, { say: ['...That\'s not an answer. Why isn\'t that an answer?'], fn: (c) => { if (c.run) c.g.scare(c.run, 0.15); } }]],
  ] } },
  { id: 'lists', pers: 'nervous', where: ['haven'], steps: [
    { a: 'tapChin', say: ['I\'ve counted the steps from my door to the Canteen. Four hundred and twelve. It helps, somehow.', 'I check the lock three times before bed now. Down from five. Progress!', 'Is it supposed to be this quiet? Quiet makes me nervous. Noise also makes me nervous.'] },
  ] },

  // ---------------------------------------------------------------- shy
  { id: 'hide', pers: 'shy', where: ['gate', 'haven'], steps: [
    { a: 'smoothHair', b: 0.8, w: 400 }, { a: 'lookDown', say: ['...Um. You\'re... you\'re looking at me.', 'S-sorry. I\'m not used to people noticing me.', '...Please don\'t stare. It makes my face hot.'] },
  ], choice: { secs: 6, opts: [
    ['away', 'Look away politely', [{ you: '*looks away*' }, { a: 'nod', say: ['...Thank you.', '...You\'re kind.'], fav: 5 }]],
    ['nice', '"You\'ve got a nice face. Nothing to hide."', [{ you: 'You\'ve got a nice face. Nothing to hide.' }, { a: 'coverFace', b: 1.2, say: ['I— y-you can\'t just SAY that!', '...O-oh.'], fav: 3 }]],
  ] } },

  // ---------------------------------------------------------------- polite
  { id: 'drip', pers: 'polite', where: ['gate'], steps: [
    { a: 'lookDown', say: ['I\'m so sorry, I\'m dripping all over your floor. Is there a mop? I\'d be happy to—', 'Forgive me, I\'ve tracked mud everywhere. How embarrassing.'] },
  ], choice: { secs: 6, opts: [
    ['fine', '"Don\'t worry about it."', [{ you: 'Don\'t worry about it.' }, { a: 'bow', say: ['You\'re very gracious. Thank you.', 'Thank you. Truly.'], fav: 4 }]],
  ] } },
  { id: 'gift', pers: 'polite', where: ['haven'], if: close, steps: [
    { a: 'reachOut', say: ['I wrote you a thank-you note. It\'s rather long. Please read it later, when I\'m not watching.', 'I pressed a flower from the gardens for you. It seemed the proper thing to do.'], b: 0.4, fav: 3 },
  ] },

  // ---------------------------------------------------------------- grumpy
  { id: 'gripe', pers: 'grumpy', where: ['gate', 'haven'], steps: [
    { a: 'sigh', w: 300 }, { a: 'shake', say: (c) => c.where === 'gate' ? pick(['Cold floor. Cold water. Cold officer. Lovely.', 'Every checkpoint\'s the same. Strip, wait, freeze, wait.', 'Hurry up. My knees don\'t do standing.']) : pick(['Soup was cold again. Third day running. Not that anyone cares.', 'Some fool is whistling outside my window every morning. Every. Morning.', 'Too many people in the square. Too many people everywhere.']) },
  ], choice: { secs: 6, opts: [
    ['agree', '"You\'re not wrong."', [{ you: 'You\'re not wrong.' }, { a: 'nod', f: ['happy', 0.3, 1.5], say: ['...Huh. Finally, someone sensible.', '...Hm. Maybe you\'re alright.'], fav: 6 }]],
    ['snap', '"You and everyone else."', [{ you: 'You and everyone else.' }, { a: 'eyeRoll', say: ['Then everyone else is right.', 'Tch.'], fav: -2 }]],
  ] } },

  // ---------------------------------------------------------------- calm
  { id: 'breathe', pers: 'calm', where: ['gate', 'haven'], steps: [
    { eyes: 0.9, a: 'sigh', m: { relaxed: 0.6 }, w: 1600 }, { eyes: 0 },
    { say: ['You hold your shoulders very high, officer. Breathe out. Like this.', 'In for four, hold for four, out for four. It got me through the worst nights.', 'There\'s no hurry. There never really is.'] },
  ], choice: { secs: 6, opts: [
    ['try', 'Try it', [{ you: '*breathes out slowly*' }, { a: 'nod', f: ['happy', 0.5, 2], say: ['There. Better, isn\'t it?', 'Good. You\'ll sleep better tonight.'], fav: 4 }]],
  ] } },

  // ---------------------------------------------------------------- stoic
  { id: 'stare', pers: 'stoic', where: ['gate', 'haven'], steps: [
    { w: 2200 }, { say: ['...', '...Hm.', '...Fine.'] },
  ] },
  { id: 'crack', pers: 'stoic', where: ['haven'], if: close, steps: [
    { f: ['happy', 0.4, 2.5], w: 500 }, { a: 'nod', say: ['...Good to see you.', '...You came. Good.', '...I kept the seat by the window. For you.'], fav: 2 },
  ] },

  // ---------------------------------------------------------------- friendly
  { id: 'askYou', pers: 'friendly', where: ['gate', 'haven'], steps: [
    { a: 'leanIn', f: ['happy', 0.6, 2], say: ['How\'s your day going, honestly? You must see a lot.', 'Do you get to eat lunch, or is it all just... this?', 'What\'s your favourite part of the job? There must be one.'] },
  ], choice: { secs: 7, opts: [
    ['honest', '"Long. But you\'re helping."', [{ you: 'Long. But you\'re helping.' }, { a: 'giggle', say: ['Ha! Glad to be of service.', 'Aw. I\'ll take that.'], fav: 5 }]],
    ['deflect', '"We\'re here about you, not me."', [{ you: 'We\'re here about you, not me.' }, { a: 'shrug', say: ['Fair enough. Worth a try!', 'Okay, okay. Mysterious. I like it.'] }]],
  ] } },

  // ---------------------------------------------------------------- coward
  { id: 'startle', pers: 'coward', where: ['gate', 'haven'], steps: [
    { sfx: 'clank', w: 250 }, { a: 'recoil', f: ['surprised', 1, 2], m: { sad: 0.5 } },
    { a: 'clutchChest', say: ['What was that?! What was that noise?!', 'Something fell— it was just something falling. Right? RIGHT?', 'Oh no, oh no— oh. It\'s nothing. My heart...'] },
  ], choice: { secs: 6, opts: [
    ['soothe', '"Just a pipe. You\'re safe."', [{ you: 'Just a pipe. You\'re safe.' }, { a: 'sigh', say: ['...Safe. Okay. Safe.', '...Th-thank you. Sorry. I\'m so jumpy.'], fav: 5, fn: (c) => { if (c.run) c.g.scare(c.run, -0.15); } }]],
  ], none: [{ a: 'tremble', fn: (c) => { if (c.run) c.g.scare(c.run, 0.1); } }] } },

  // ---------------------------------------------------------------- anyone (said in their own tone)
  { id: 'clean', pers: '*', where: ['gate'], if: (c) => c.run?.hosed && (c.run.spec.body?.dirt || 0) > 0.3, steps: [
    { a: 'lookDown', w: 900 }, { a: 'rubArm', say: (c) => pick(byTone(c, {
      shy: ['I... I forgot what my skin looked like. Under all of it.', 'Oh. I\'m so pale. I didn\'t know.'],
      bold: ['Ha! Look at that. There was a person under all that mud!', 'I\'m practically shining. Who knew?'],
      gruff: ['...Huh. Clean. Been a while.', '...Forgot I had freckles.'] })), m: { happy: 0.3 } },
  ] },
  { id: 'scar', pers: '*', where: ['gate'], if: (c) => c.run?.phase === 'inspect', steps: [
    { a: 'rubArm', say: (c) => pick(byTone(c, {
      shy: ['That mark on my arm? A dog. A long time ago. It\'s healed, I promise.', 'Th-the scar is old. From a fence. Not a bite. Please write that down.'],
      bold: ['Like the scar? Barbed wire, two winters back. You should see the wire.', 'That one\'s from a fall off a grain silo. Don\'t ask why I was up there.'],
      gruff: ['Scar\'s old. Knife. Long story.', '...Old wound. Not a bite.'] })) },
  ], choice: { secs: 7, opts: [
    ['ask', '"What happened?"', [{ you: 'What happened?' }, { a: 'explain', say: (c) => pick(byTone(c, {
      shy: ['I was little. It knocked me down and my brother chased it off with a stick. He was so brave.', 'I tried to climb out of somewhere I shouldn\'t have been. It\'s a silly story.'],
      bold: ['Long story short: I won. Long story long: I\'ll tell you over a drink sometime.', 'I was being an idiot. As usual. Ha!'],
      gruff: ['...Someone wanted my boots. Kept them.', '...Bad trade. Worse trader.'] })), fav: 4 }]],
    ['note', '"Noted."', [{ you: 'Noted.' }, { a: 'nod' }]],
  ] } },
  { id: 'firstWeek', pers: '*', where: ['haven'], if: (c) => c.r && (c.h?.dayKey ?? 0) - (c.r.day ?? 0) <= 4, steps: [
    { a: 'lookAround', w: 700 }, { say: (c) => pick(byTone(c, {
      shy: ['I still wake up and don\'t know where I am. Then I remember. It\'s nice, remembering.', 'Someone said good morning to me today. Just... good morning. I nearly cried.'],
      bold: ['A week ago I was eating bark. BARK. And now there\'s soup with actual vegetables!', 'I keep walking around touching walls. Real walls! People think I\'m odd.'],
      gruff: ['...Slept through the night. First time in a year.', '...Hot water. Every day. Still can\'t believe it.'] })), f: ['happy', 0.5, 2], fav: 1 },
  ] },
  { id: 'rainSpin', pers: '*', where: ['haven'], stand: true, if: (c) => ['rain'].includes(c.h?.weather) && !c.h?.place?.indoor && c.I.tone === 'bold', steps: [
    { a: ['stretch', 'jumpForJoy'], f: ['happy', 1, 2.5] }, { say: ['Clean rain! It doesn\'t burn! I\'ll never get tired of that!', 'Out there the rain stung. In here it\'s just... wet. Wonderful!'] },
  ] },
];

// a line pool by the speaker's tone (shy / bold / gruff)
const byTone = (c, t) => t[c.I.tone] || t.shy;

// play one step of a quirk
async function step(M, st, c, s, sleep) {
  if (s.if && !s.if(c)) return;
  const ch = st.ch, an = ch.animator;
  if (s.m) M.mood(ch, s.m);
  if (s.f) ch.face.flash(...s.f);
  if (s.b) M.blush(ch, s.b, 6);
  if (s.eyes != null) ch.face.eyesClosed = s.eyes;
  if (s.wink) { ch.face.wink = 1; setTimeout(() => { ch.face.wink = 0; }, 900); }
  if (s.sfx) M.sfx(s.sfx);
  if (s.you) { M.you(s.you); await sleep(1000); }
  const anims = s.a ? [].concat(s.a) : [];
  if (anims.length) an.play(anims[0]);
  if (s.fn) s.fn(c);
  if (s.fav) M.favor(ch, s.fav);
  if (s.say) {
    const text = typeof s.say === 'function' ? s.say(c) : pick(s.say);
    await M.line(st, text, s.emotion ? { emotion: s.emotion } : {});
  }
  for (const a of anims.slice(1)) { await sleep(700); an.play(a); }
  if (s.w) await sleep(s.w);
}

// which quirks fit this person here and now
export function quirksFor(M, ch, where) {
  const I = M.info(ch);
  const c = { I, ch, r: I.r, run: I.run, where, g: M.g, h: M.haven };
  return QUIRKS.filter((q) => (q.pers === I.pers || q.pers === '*') && q.where.includes(where) && !(q.stand && (ch.seated || ch.lying)) && (!q.if || q.if(c)) && !(ch._quirked || []).includes(q.id));
}

export async function playQuirk(M, ch, where, sleep) {
  const list = quirksFor(M, ch, where);
  if (!list.length) return false;
  const own = list.filter((q) => q.pers !== '*');
  const q = pick(own.length && Math.random() < 0.75 ? own : list);
  (ch._quirked ||= []).push(q.id);
  return M.play(ch, 'quirk:' + q.id, async (st) => {
    const I = M.info(ch);
    const c = { I, ch, r: I.r, run: I.run, where, g: M.g, h: M.haven };
    M.faceOfficer(ch);
    for (const s of q.steps) { if (st.cancelled) return; await step(M, st, c, s, sleep); }
    if (q.choice) {
      const k = await M.choose(q.choice.opts.map(([key, label]) => [key, label]), q.choice.secs || 7);
      const o = q.choice.opts.find(([key]) => key === k);
      for (const s of (o ? o[2] : q.choice.none || [])) { if (st.cancelled) return; await step(M, st, c, s, sleep); }
    }
    ch.face.eyesClosed = 0;
    M.restoreFace(st);
  });
}

export const quirkLines = () => {
  const out = [];
  const walk = (s) => { if (Array.isArray(s.say)) out.push(...s.say); if (s.you) out.push(s.you); };
  for (const q of QUIRKS) { q.steps.forEach(walk); for (const o of q.choice?.opts || []) { out.push(o[1]); o[2].forEach(walk); } (q.choice?.none || []).forEach(walk); }
  return out;
};
