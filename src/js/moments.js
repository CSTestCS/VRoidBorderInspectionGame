// Emotional moments: short scripted beats where a visitor or resident's feelings get the better
// of them — choking up over someone they lost, a panic attack, losing their temper and grabbing
// the officer by the collar, throwing their arms around the officer for joy, rushing to save a
// belonging from the furnace. Each beat is chosen by who they are (personality and tone), how
// they feel right now (fear, favor, affection) and what just happened, and plays as speech +
// face + body language, sometimes with a quick choice for the officer (comfort, reassure, hurry).
import * as THREE from 'three';
import { audio } from './audio.js';
import { el, sleep, clamp, sexed } from './util.js';
import { dkb, bindDialog } from './dialogKeys.js';
import { pad, padName } from './gamepad.js';
import { personalityOf } from './personality.js';
import { TONE } from './data.js';
import { quirksFor, playQuirk } from './quirks.js';
import { fresh } from './speech/fresh.js';

const pick = fresh; // the line heard least recently (speech/fresh.js)
const pick_ = pick;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

// talk of someone they lost (said by the character themselves)
const KIN = '(?:mother|mom|mum|mama|father|dad|papa|parents|brother|sister|son|daughter|wife|husband|family|friend|friends|grandma|grandmother|grandpa|grandfather|baby|child|children|kids|little one|partner|fianc[eé]e?|uncle|aunt|cousin|him|her|them|everyone|everybody|nobody else)';
const GRIEF_RE = new RegExp([
  `\\b(?:didn't|did not|never) make it\\b`, `\\bnobody else made it\\b`, `\\bpassed away\\b`, `\\bfuneral\\b`,
  `\\bburied (?:my |our |\\w+ )?${KIN}\\b`, `\\b${KIN} (?:is|was|are|were) (?:dead|gone|killed)\\b`, `\\b${KIN} died\\b`, `\\bkilled ${KIN}\\b`,
  `\\blost (?:my|our) ${KIN}\\b`, `^dead\\.`, `\\bwe had to leave ${KIN}\\b`, `\\bthe only one (?:who|that) (?:got away|survived)\\b`,
].join('|'), 'i');
export const mentionsLoss = (text) => GRIEF_RE.test(text);

// ---------------------------------------------------------------- lines, by tone (shy / bold / gruff)
const L = {
  griefChoke: {
    shy: ["I— sorry. I'm sorry. Just... give me a second.", "I still... I still can't say it without... sorry.", "*sniff* ...Sorry. I thought I was past crying about it.", "I miss them so much. I'm sorry..."],
    bold: ["Ha... wow. Sorry. Didn't expect that to hit me like that.", "Give me a moment. I... yeah. Just a moment.", "Ugh, look at me. Sorry. They'd laugh at me for crying.", "Sorry. Some days it's fine. Today, apparently not."],
    gruff: ["...", "...Give me a minute.", "Hm. ...Don't mind me.", "...Sorry. Dust. In the eyes."],
  },
  griefHide: {
    stoic: ['...', '...It happened.', '...It was a long time ago.', '...Next question.'],
    proud: ["...Anyway. I don't dwell on it.", "...That's in the past. Let's move on.", "...I've made my peace with it. Don't look at me like that."],
    grumpy: ['...Don\'t look at me like that. Next.', '...What? Do you want me to cry for you? Move on.', '...Tch. Forget I said anything.'],
    suspicious: ['...Why do you care? ...Forget it.', "...That's none of your business. Not really.", '...Drop it.'],
    calm: ["...It's alright. It was a while ago now.", '...I carry it. That\'s all.', '...Mm. We should continue.'],
    any: ['...Anyway.', "...Let's keep going.", '...I\'m fine. Really.'],
  },
  griefComforted: {
    shy: ["...Thank you. That means more than you know.", "...Okay. Okay. Thank you for waiting.", "You're kind. ...I'm alright now."],
    bold: ["Thanks. Really. They'd have liked you, I think.", "...Okay. I'm good. Thanks for not rushing me.", "Phew. Alright. Thanks, officer."],
    gruff: ["...Thanks.", "...Appreciated.", "Hm. ...Alright. I'm fine."],
  },
  griefTouched: {
    shy: ["*sniff* ...Thank you. I needed that.", "Oh... I... thank you. Really."],
    bold: ["...Heh. Didn't take you for the hugging type. Thanks.", "Okay. Okay, I'm good. ...Thank you."],
    gruff: ["...Didn't need that. ...But thanks.", "...Hm. Thank you."],
  },
  griefRushed: {
    shy: ["...Right. Sorry. Sorry for wasting your time.", "Y-yes. Of course. Sorry."],
    bold: ["...Right. Wouldn't want my grief holding up the queue.", "Wow. Okay. Noted."],
    gruff: ["...Sure. Sorry for being human.", "...Tch. Fine."],
  },
  griefRecover: {
    shy: ["...Okay. I'm okay. Sorry.", "*deep breath* ...Alright. I'm alright."],
    bold: ["...Okay. Okay. Where was I?", "Alright. Pulling myself together. Sorry about that."],
    gruff: ["...Moving on.", "...Fine. I'm fine."],
  },
  // realising they'll walk into the Haven half dressed
  exposedPanic: {
    shy: ["W-wait. I'm going in there... like THIS? Everyone will see me— I can't— I can't breathe—", "No, no, no... not like this, please, I can't walk in there like this—", "They'll all stare— I— I can't— *gasp* I can't do it—"],
    bold: ["Hold on. HOLD ON. I'm going in there half naked?! I— oh god, I can't—", "Wait— you burned— I'm supposed to walk in there like THIS? I— *gasp*—"],
    gruff: ["...You're sending me in like this? I— *gasp* ...I can't... my chest...", "Like this? In front of everyone? I— hah— hah—"],
  },
  panicBreathe: ["Breathe with me. In...", "...and out.", "In...", "...and out. That's it."],
  panicCalmed: {
    shy: ["...Okay. Okay. I can do this. ...Thank you.", "*shaky breath* ...I'm alright. Thank you for staying with me."],
    bold: ["...Phew. Okay. Sorry. I'm okay. Thanks for that.", "Alright. Alright! I can do this. ...Thanks."],
    gruff: ["...Better. ...Thanks.", "...Alright. Enough of that."],
  },
  panicReassured: {
    shy: ["R-really? You promise? ...Okay. Okay.", "The tailor... okay. I'll go there first. Thank you..."],
    bold: ["...You'd better mean that. Okay. Okay, I'm going.", "New clothes. Right. I'll hold you to that!"],
    gruff: ["...You'd better be right.", "...Fine. The tailor. First thing."],
  },
  panicHarsh: {
    shy: ["*sob* ...O-okay...", "...Yes. Sorry. I'm going..."],
    bold: ["...Wow. Thanks for nothing.", "Fine! FINE. I'm going."],
    gruff: ["...Heartless.", "...Fine."],
  },
  panicAlone: {
    shy: ["...I'm... I'm okay. I have to be.", "*shaky breath* ...Okay. I can do this. I can."],
    bold: ["...Okay. Okay. Nobody's going to care. Right? ...Right.", "Deep breaths. Deep breaths. ...Okay."],
    gruff: ["...Pull yourself together.", "...Fine. Just... fine."],
  },
  // fear boiling over at the checkpoint
  fearPanic: {
    shy: ["P-please— please don't hurt me— I'll do anything you say—", "I can't— I can't stop shaking— I'm sorry— I'm so sorry—", "*gasp* I— I can't breathe— please—"],
    bold: ["I— hah— I can't— why can't I breathe—", "Okay— okay— something's wrong— I can't— *gasp*—"],
    gruff: ["...Hah... hah... give me... a second...", "Something's... wrong... can't... breathe..."],
  },
  fearCalmed: {
    shy: ["...Nobody's going to hurt me? ...Okay. Okay.", "...Thank you. I'm sorry. I'm just so scared."],
    bold: ["...Okay. Okay, I'm here. Sorry about that.", "Phew... thanks. That was... a lot."],
    gruff: ["...Better.", "...Sorry. Won't happen again."],
  },
  fearHarsh: {
    shy: ["*whimper* I'm sorry! I'm trying!", "Y-yes— yes— sorry— sorry—"],
    bold: ["I'm TRYING!", "Easy for you to say!"],
    gruff: ["...Tch. Easy for you to say.", "...Fine."],
  },
  // losing their temper with the officer
  rageStart: {
    bold: ["You— you smug, SPINELESS—", "Are you KIDDING me?!", "After all that, THIS is what I get?!", "Oh, you're going to regret that."],
    gruff: ["...You've got some nerve.", "Say that again. I dare you.", "Right. That's it.", "You little—"],
    shy: ["Y-you can't— you CAN'T do this to me!", "No! No, that's not fair!"],
  },
  rageGrab: {
    bold: ["Give me ONE reason I shouldn't knock you flat!", "You think you can just throw people away?!", "Look me in the eye and say that again!"],
    gruff: ["Look at me. LOOK at me.", "You think you're better than me?!", "I've put down bigger men than you."],
    shy: ["Why?! What did I ever do to you?!", "Do you have ANY idea what you're doing to me?!"],
  },
  rageGiveUp: {
    bold: ["...Tch. Not worth it. You'd have the guards on me before I swung.", "...Forget it. You're not worth the trouble.", "...No. That's exactly what you want, isn't it."],
    gruff: ["...Pfeh. You're not worth it.", "...Hmph. Wouldn't change anything.", "...Not today. Not here."],
    shy: ["...I— I can't. I'm sorry. I'm sorry...", "...What am I doing... sorry..."],
  },
  rageFirm: { any: ["...Fine.", "...Tch.", "...Whatever you say, officer."] },
  rageSoothed: { any: ["...Don't. Just... don't.", "...You understand nothing.", "...Hmph. Maybe. Maybe you do."] },
  rageProvoked: { any: ["Don't TEMPT me!", "Oh, I'd love to—", "You'd like that, wouldn't you?!"] },
  // rushing to save something from the furnace or the contraband bin
  rushStart: {
    shy: ["Wait— no— not that, please!", "No no no— my {item}—!", "Please, not my {item}!"],
    bold: ["WAIT! Not my {item}!", "Hey— HEY! Stop!", "No, no, no— that's my {item}!"],
    gruff: ["Hey! Not that!", "Wait—!", "That's mine—!"],
  },
  rushBurned: {
    shy: ["...It's gone. That was... that was from my mother.", "...It's already burning. I... I should have said something.", "...All I had left of home..."],
    bold: ["...It's gone. Just like that. Great. That's just great.", "...Too late. Of course it's too late.", "...I've had that since before the walls. Since before everything."],
    gruff: ["...Gone.", "...Hmph. Too late.", "...That was the last thing I owned."],
  },
  rushBinned: {
    shy: ["...You're really keeping it. ...Okay.", "...I'll never see it again, will I?"],
    bold: ["...Fine. Keep it. Choke on it.", "...You know that was mine, right? Right?"],
    gruff: ["...Tch. Keep it, then.", "...Thief."],
  },
  // overjoyed
  joyHug: {
    admit: ["Thank you! THANK YOU! Oh, come here!", "I'm in! I'm actually IN! Come here, you!", "You have no idea what this means to me!"],
    cured: ["You saved my life! Come here!", "I'm alive! I'm ALIVE! Thank you, thank you!", "I thought I was going to die in there! Thank you!"],
    recovered: ["I'm out! I'm OUT! Come here!", "I can stand! I can actually stand! Thank you!", "I really thought I wasn't getting out of there. Thank you!"],
    cleared: ["Oh, thank god! Thank you for believing me!", "I knew you'd see the truth! Come here!"],
    spared: ["Thank you... thank you so much... *sniff*", "I won't let you down. I swear it."],
    gift: ["You're the BEST! Come here!", "I love it! I love it! Thank you!"],
    reunion: ["There you are! I missed you!", "Officer! Come here, you!", "I was hoping I'd see you today!"],
    kin: ["Thank you! Thank you for looking! Come here!", "Alive! I can't believe it! Thank you!"],
    sweet: ["There you are. Mmh. I missed you.", "Hi. Just... let me hold you a second."],
    greet: ["Hey, you! Come here.", "There you are! Hug first, talk later.", "Officer! Get in here.", "Hi! Mm. Hello."],
  },
  greetShy: { any: ["H-hi... um. Hug? ...Okay. Hehe.", "Hello... I'm getting better at this.", "...Hi. Mm. Hello."] },
  joyHugShy: { any: ["Th-thank you! ...Ah! S-sorry! I don't know what came over me!", "Thank you so— oh! I'm hugging you. Sorry! Sorry!", "Thank you... ...eep! S-sorry, I—"] },
  peck: { any: ["Mwah! ...Oops. Too much? I don't care!", "That's for you. ...Don't let it go to your head.", "Mwah! Hehe. You earned that.", "...There. Now you know how grateful I am."] },
  peckShy: { any: ["...! I— I didn't— that just happened— s-sorry!", "*kiss* ...Oh no. Oh no, I did that. Sorry!"] },
  jump: {
    admit: ["YES! YES! I'm IN!", "Woo! Did you hear that? I'm in!", "Oh my gosh, oh my gosh, OH MY GOSH!"],
    cured: ["I'm better! I'm actually better!", "No more tank! No more tank!"],
    recovered: ["Look! Look at me! I'm fine!", "I'm up! I'm better! Woo!", "No more lying there! Ha!"],
    cleared: ["Free! I'm free! Woohoo!", "Ha! I told you! I TOLD you!"],
    gift: ["Look at me! Look at me! I love it!", "It's perfect! Ahh!"],
    kin: ["Alive! Alive! Alive!", "We're going to be together again!"],
    reunion: ["You're here! Yay!", "Officer! Hi hi hi!"],
    spared: ["Really?! Oh, thank you!"],
  },
  bowShy: {
    admit: ["Th-thank you so much... really... thank you...", "I... I won't cause any trouble. Thank you..."],
    cured: ["Thank you... for taking care of me.", "I'm... better. Thanks to you. Thank you."],
    recovered: ["I... I'm really better? I was so scared... thank you.", "Thank you for looking after me every day..."],
    cleared: ["Thank you for believing me...", "I... thank you. Truly."],
    gift: ["F-for me? ...Thank you. I'll treasure it.", "It's... lovely. Thank you..."],
    spared: ["...I don't deserve this. Thank you.", "Thank you... I'll do better. I promise."],
    kin: ["Th-thank you for looking... thank you so much...", "We'll be together again... thank you..."],
    reunion: ["Oh! H-hello... I'm glad to see you...", "Hi... I was hoping you'd come by."],
  },
  relief: {
    admit: ["...Finally. A bed. A real bed...", "*shaky breath* ...It's over. I can stop running.", "...I made it. I actually made it."],
    cured: ["...I can breathe again. I can actually breathe...", "...I thought that tank would be my grave."],
    recovered: ["...I'm standing. I'm actually standing...", "*shaky laugh* ...I was so sure I'd never get up again."],
    cleared: ["...Oh, thank god. Thank god...", "*exhales* ...I thought that was the end."],
    spared: ["...I thought my life was over. Thank you."],
    kin: ["...Alive. All this time... alive..."],
    gift: ["...Clothes. Real clothes. Thank you."],
  },
  nodThanks: {
    admit: ["...Thanks. I won't forget it.", "...Good. ...Thank you.", "Hm. ...Appreciated, officer."],
    cured: ["...You kept me alive. I owe you.", "...Thanks. For not giving up on me."],
    cleared: ["...Right. ...Thanks for hearing me out.", "Hmph. ...Took you long enough. Thanks."],
    gift: ["...It's good. Thanks.", "Hm. ...You've got an eye. Thanks."],
    spared: ["...I owe you one.", "...I won't forget this."],
    kin: ["...Thanks for checking. Really.", "...I owe you for that."],
    reunion: ["...You again. ...Good.", "Hey. ...Good to see you."],
  },
  // sent to the ward or the cell
  tankBreak: {
    shy: ["Treatment? Am I— am I sick? Am I going to TURN?", "No... no, I can't be infected... I can't be...", "Am I going to die? Please tell me I'm not going to die..."],
    bold: ["Wait. Infected? Me? No. No, that can't be right—", "I'm sick? How sick? Officer, how SICK?"],
    gruff: ["...How bad is it. Tell me straight.", "...So that's it. I'm sick."],
  },
  tankCalmed: {
    shy: ["...Okay. I'll be brave. I'll try.", "...Really? ...Okay. Okay."],
    bold: ["...Right. Early. That's good. That's good.", "Okay. Okay. I can beat this."],
    gruff: ["...Fine. I'll go.", "...Hm. Then let's get it done."],
  },
  interroBreak: {
    shy: ["I didn't do anything wrong! Please— please, I'm begging you—", "No, please! I told the truth! I swear I told the truth!", "Not the cell— please, not the cell—"],
    bold: ["Hold on, hold on— there's been a mistake! Ask me anything!", "Interrogation?! I've got nothing to hide! I swear!"],
    gruff: ["...You've got the wrong person.", "...This is a mistake."],
  },
  interroCalmed: {
    shy: ["...Nothing to fear. ...Okay. Okay.", "...I'll tell them everything. It's the truth."],
    bold: ["...Fine. They'll see. They'll see I'm honest.", "...Okay. Let's get this over with."],
    gruff: ["...Fine.", "...We'll see."],
  },
  denySorrow: {
    shy: ["Please... please, I have nowhere else to go...", "No... no, please... I'll die out there...", "*sob* ...What am I supposed to do now?"],
    bold: ["You're sending me back out THERE? You know what's out there!", "...You're really doing this. ...Wow."],
    gruff: ["...So that's it.", "...Figures."],
  },
  // frustration
  frustrated: {
    commands: { bold: ["Make up your MIND!", "Up, down, turn, turn back— what IS this?!", "Is this a joke to you?!"], gruff: ["...Unbelievable.", "Are you done?", "Pick ONE."], shy: ["I'm trying! I don't know what you want from me...", "P-please, just tell me what to do. Once."] },
    light: { bold: ["Stop shining that in my EYES!", "Will you QUIT it with the light?!"], gruff: ["Get that light out of my face.", "...Again? Really?"], shy: ["P-please, the light... it hurts...", "My eyes— please stop—"] },
    cold: { bold: ["It's FREEZING in here! Do you people not own a heater?!", "I can't feel my toes! Are you serious?!"], gruff: ["...It's freezing. Hurry up.", "...My teeth are chattering. Move it."], shy: ["S-so c-cold... p-please hurry...", "I c-can't stop sh-shaking..."] },
  },
  // flirting and bashfulness
  flirt: { any: ["Thanks for being gentle, officer~", "You know, you're not bad looking for a border guard.", "Careful. I could get used to you.", "If this is how the Haven treats people, I'm going to like it here~", "So... do you ever get a day off?"] },
  bashful: {
    compliment: { shy: ["Y-you think so? ...Ehehe...", "Oh... um... th-thank you... *giggle*", "...You're just saying that. ...Are you?"], bold: ["Oh, stop it. ...No, keep going.", "Ha! Flatterer. ...Say it again?"], gruff: ["...Hmph. ...Thanks.", "...Don't. ...Okay, maybe a little."] },
    thanks: { shy: ["N-no, thank YOU...", "...Ehehe. You're welcome..."], bold: ["Aw, stop.", "Hehe."], gruff: ["...Hm.", "...Sure."] },
  },
  // the Haven: a confession, being turned in
  confessBreak: {
    shy: ["I— I didn't want to— I was so scared— I'm sorry— I'm so sorry—", "*sob* I knew someone would find out... I knew it..."],
    bold: ["...Yeah. Yeah, it was me. Happy now?", "Ugh. Of COURSE you figured it out."],
    gruff: ["...Fine. You got me.", "...Took you long enough."],
  },
  arrested: { shy: ["*sob*... I understand.", "...I'm sorry. For all of it."], bold: ["...Figures.", "...Yeah. I guess I knew this was coming."], gruff: ["...Fine.", "...Do what you have to."] },
  // caught smuggling and about to be turned in: begging for one more chance.
  // The sincere ones can't look at you, give everything up and make no excuses; the manipulators
  // hold your eye, flatter, bargain, and let the mask slip when they think they've won.
  pleaGenuine: {
    shy: ["Please... I know what I did. I only sold it because I couldn't feed myself. I'll hand over every last bit. Please.", "I'm sorry... I'll stop. I'll throw the rest away tonight. Please don't send me back out there...", "I— I don't have an excuse. I was scared and hungry. I'll stop. I swear on my mother."],
    bold: ["...Look. I'm not going to pretend I'm a good person. But I'm done. I'll bring you what's left, all of it. One chance. That's all I'm asking.", "I messed up. I know. I'll stop, today. I don't have anywhere else to go.", "...No excuses. I did it. But I can stop, and I will. Please."],
    gruff: ["...I'll stop. I mean it. Just... don't do this.", "...I needed the money. I don't anymore. ...Please.", "...I'll bring you the rest. All of it. ...Please."],
  },
  pleaFake: {
    shy: ["Officer, please, you're the only one here who's ever been kind to me... you wouldn't let them take me, would you?", "I'll stop, I promise, I promise! You believe me, don't you? You can see I'm not a bad person...", "Please... you're so much nicer than the other guards. You understand me. Don't you?"],
    bold: ["Come on, officer. You and me, we understand each other. Let this slide and I'll make it worth your while.", "You're smarter than the rest of them. You know I'm not the real problem here. Give me a chance, you won't regret it.", "Let me go and I'll tell you who else is selling. Bigger fish than me. Deal?"],
    gruff: ["...You don't want to do this. Let me go. I'll stop. Promise.", "...Fine. I'll stop. Happy? Now let me walk.", "...You need people like me in here. Think about it. Let me go."],
  },
  pleaSparedGenuine: { shy: ["Th-thank you... I won't waste it. I won't.", "...Thank you. I'll bring you everything tonight."], bold: ["...Thank you. Really. I won't make you regret this.", "...I owe you. I won't forget it."], gruff: ["...Thank you. ...I mean it.", "...I won't waste it."] },
  pleaSparedFake: { shy: ["Oh, thank you! I knew you'd understand~", "You're the best, officer. Really. You won't regret it~"], bold: ["Ha! I knew you were one of the good ones.", "Smart choice, officer. Very smart."], gruff: ["...Good. Smart.", "...Knew you'd see sense."] },
  pleaRefusedGenuine: { shy: ["...I understand. I'm sorry.", "...Okay. ...It's what I deserve."], bold: ["...Yeah. Fair enough. I'd have done the same.", "...Okay. I'm sorry. For all of it."], gruff: ["...Fair.", "...I understand."] },
  pleaRefusedFake: { shy: ["What? But I— you— ...You'll regret this.", "...So that's how it is. Fine."], bold: ["Unbelievable. After everything? You'll regret this, officer.", "Wow. Fine. Enjoy your little bounty."], gruff: ["...You'll regret this.", "...Remember my face."] },
  accusedHurt: { shy: ["How could you think that of me...?", "*sniff* I... I thought you liked me...", "Me? I'd never... why would you..."] },
  // a keepsake found in a pocket and handed back
  keepsake: {
    shy: ["Oh... oh, thank you. I thought you'd take it...", "*sniff* It's... it's all I have left. Thank you.", "Thank you... I'd have been lost without it."],
    bold: ["Ha... you had me worried there. Thanks, really.", "I'd have fought you for this one. Glad I don't have to.", "Thank you. That means more than you know."],
    gruff: ["...Thanks.", "...Hm. Good. That stays with me.", "...I owe you for that."],
  },
  keepsakeStory: {
    photo: ["That's my family. The day before everything went wrong.", "My little sister took this. She's... she's the one holding the camera."],
    toy: ["My son made me promise to keep it safe until he finds me.", "It was my daughter's. She'd want me to have it."],
    letter: ["My sister wrote it. It says she's waiting for me in here somewhere.", "I read it every night. I know it by heart."],
    ring: ["My wedding ring. It doesn't fit anymore. Nothing does.", "We swore we'd meet again. I'm still waiting."],
    dogtags: ["My brother's. He didn't come back from the north road.", "He gave them to me so I'd remember to keep going."],
    beads: ["My grandmother's. She prayed with them every night.", "They got me through the worst nights out there."],
    watch: ["My father's. It stopped the day he died. I never wound it again.", "It doesn't work. I just like holding it."],
    harmonica: ["I played it to keep the dark away. Silly, I know.", "My friend taught me. He's gone now."],
    compass: ["My father's. It's the only reason I found this place.", "It points home. Whatever's left of it."],
  },
  hungry: {
    shy: ["S-sorry! That was my stomach... I haven't eaten in two days.", "Oh no... sorry. I'm just... really hungry.", "*blush* ...Excuse me. It's been a while since I ate."],
    bold: ["Ha! Sorry. My stomach has opinions.", "Okay, that was loud. Is there food in there? Please say yes.", "Pardon me. Haven't had a proper meal in a week."],
    gruff: ["...Ignore that.", "...I'm hungry. Sue me.", "...Is there food after this?"],
  },
  fedPromise: { shy: ["Really? ...Thank you. I could cry.", "Hot food... oh, thank you."], bold: ["Now THAT'S the best news I've heard all year.", "Hot food? Officer, I could kiss you."], gruff: ["...Good.", "...Hm. That's something."] },
  sneeze: ["Ah... ah... ACHOO! ...Sorry.", "Ah— ah— achoo! Excuse me.", "*sniff* ...ACHOO! Sorry, the chemicals..."],
  blessed: { shy: ["Th-thank you...", "Sorry... thank you."], bold: ["Ha, thanks!", "Thanks. The fumes in here, honestly."], gruff: ["...Thanks.", "Hm."] },
  askKin: {
    shy: ["Um... officer? Could I ask you something? My {rel} came this way. {Name}. Did... did {they} make it inside?", "Please... have you seen my {rel}? {Name}. {They} left before me..."],
    bold: ["Officer, quick question. My {rel}, {Name} — {they} should have come through here. Did {they}?", "I'm looking for my {rel}. {Name}. You'd remember {them}, trust me."],
    gruff: ["...My {rel}. {Name}. Came through here?", "...You keep records. {Name}. My {rel}. Was {they} here?"],
  },
  kinFound: { shy: ["{They}'s inside? {They}'s ALIVE? Oh— oh—", "*sob* {They} made it... {they} actually made it..."], bold: ["YES! I knew it! I KNEW {they} would make it!", "{They}'s in there? Oh, thank everything!"], gruff: ["...{They}'s alive. ...Good. That's... good.", "...Hah. Stubborn as ever. Thank you."] },
  kinMissing: { shy: ["Oh... I see. Maybe {they} just hasn't arrived yet...", "...Okay. Thank you for looking."], bold: ["No? ...{They}'ll turn up. {They}'s tough.", "Then {they}'s still out there. Fine. {They}'ll make it."], gruff: ["...Figures.", "...Right."] },
  kinRefused: { shy: ["Oh... I understand. Sorry for asking.", "...Okay."], bold: ["Seriously? You can't even tell me that?", "Rules. Of course."], gruff: ["...Typical.", "...Fine."] },
  reliefAdmit: {
    shy: ["I-I can go in? Really? *shaky laugh* I thought my legs were going to give out...", "Oh thank goodness... I was so sure you'd send me back..."],
    bold: ["Phew! Okay. Okay! Ha, I was sweating bullets there.", "Wow. I'm in. I'm actually in. Give me a second."],
    gruff: ["...Hah. ...Right. Good.", "...Thought for a second there you'd turn me away."],
  },
  clinic: { shy: ["*sniff* ...Thank you. I was so scared to go alone.", "...You'd really take me? ...Thank you..."], bold: ["...Thanks. Honestly, I've been terrified.", "Okay... okay. Thank you. Really."], gruff: ["...Alright. ...Thanks.", "...Hm. I should have gone days ago."] },
};
const lineFor = (pool, tone, ctx) => {
  if (!pool) return null;
  // getting out of a cot or tank: its own lines where there are some, else the "cured" ones
  const a = (ctx && (pool[ctx] || (ctx === 'recovered' && pool.cured))) || pool[tone] || pool.any || pool.shy || Object.values(pool)[0];
  return Array.isArray(a) ? pick(a) : lineFor(a, tone);
};

// how readily each personality's feelings spill over, per kind of moment
// grief: how likely they are to break down, and (for the guarded) to visibly swallow it instead
const GRIEF_CHANCE = { stoic: 0.04, proud: 0.07, grumpy: 0.12, suspicious: 0.1, calm: 0.3, weary: 0.6, shy: 0.75, nervous: 0.7, coward: 0.8, friendly: 0.65, cheerful: 0.5, polite: 0.45, chatty: 0.65, hothead: 0.2, energetic: 0.4, drunk: 0.7, flirt: 0.35, competitive: 0.15, tsundere: 0.3 };
const GRIEF_HIDE = { stoic: 0.7, proud: 0.75, grumpy: 0.6, suspicious: 0.6, calm: 0.45, polite: 0.35, cheerful: 0.35, weary: 0.15, competitive: 0.65, tsundere: 0.85, hothead: 0.4, flirt: 0.3 };
const TEMPER = { proud: 0.65, grumpy: 0.7, suspicious: 0.5, friendly: 0.08, cheerful: 0.05, chatty: 0.2, stoic: 0.25, calm: 0.1, weary: 0.15, polite: 0.05, shy: 0, nervous: 0.04, coward: 0, hothead: 0.95, energetic: 0.15, drunk: 0.45, flirt: 0.06, competitive: 0.4, tsundere: 0.45 };
const FRAGILE = { coward: 0.95, shy: 0.85, nervous: 0.8, polite: 0.45, weary: 0.35, friendly: 0.3, cheerful: 0.2, chatty: 0.3, calm: 0.15, suspicious: 0.2, stoic: 0.05, proud: 0.15, grumpy: 0.1, hothead: 0.15, energetic: 0.25, drunk: 0.5, flirt: 0.2, competitive: 0.15, tsundere: 0.35 };
const FLIRTY = { friendly: 0.4, cheerful: 0.45, chatty: 0.5, proud: 0.25, calm: 0.1, polite: 0.08, weary: 0.05, grumpy: 0.03, stoic: 0.03, suspicious: 0.03, shy: 0.1, nervous: 0.05, coward: 0.02, hothead: 0.08, energetic: 0.4, drunk: 0.55, flirt: 0.85, competitive: 0.15, tsundere: 0.2 };

export class Moments {
  constructor(game) {
    this.g = game;
    this.cur = new Map(); // character -> running moment
    this.prompt = null;
  }
  get player() { return this.g.player; }
  get haven() { const h = this.g.haven; return h && (h.active || h.place) ? h : null; }
  busy(ch) { return !!ch && this.cur.has(ch); }
  get any() { return this.cur.size > 0; }
  // someone is walking up to, or in contact with, the officer: the body colliders let them in
  get close() { for (const s of this.cur.values()) if (s.near) return true; return false; }

  // who they are and how they feel about the officer right now
  info(ch) {
    const g = this.g, r = ch.resident || null;
    const run = g.run?.ch === ch ? g.run : g.interro?.run?.ch === ch ? g.interro.run : null;
    const spec = ch.spec || r?.spec || run?.spec;
    const pers = spec?.personality || spec?.premade?.personality || 'calm';
    const favor = run ? run.favor ?? 0 : r ? clamp((r.favor ?? 0) + (r.affection || 0) * 2, -100, 100) : 0;
    return { run, r, spec, pers, P: personalityOf(spec), tone: TONE[pers] || 'shy', favor, female: spec?.sex !== 'male' };
  }

  // ---------------------------------------------------------------- the runner
  async play(ch, kind, fn) {
    if (!ch?.root?.parent || this.cur.has(ch)) return false;
    const an = ch.animator;
    const st = { ch, kind, home: ch.root.position.clone(), homeYaw: ch.root.rotation.y, turnTarget: ch.turnTarget, approach: null, hold: null, face: ch.face.base, style: an.armStyle, lookW: an.lookWeight };
    this.cur.set(ch, st);
    an.inMoment = true;
    try { await fn(st); } catch (e) { console.error('moment', kind, e); }
    this.end(st);
    return true;
  }
  end(st) {
    const ch = st.ch, an = ch.animator;
    if (st.hold) this.letGo(st);
    st.near = false;
    this.release(st);
    if (st.approach) { st.approach.resolve(); st.approach = null; an.walking = false; }
    an.inMoment = false; an.reach = null; an.lookWeight = st.lookW;
    ch.face.wink = 0;
    this.cur.delete(ch);
  }
  // drop every running moment (a scene change, a new shift): nobody keeps hold of the officer
  reset() {
    for (const st of [...this.cur.values()]) { st.cancelled = true; try { this.end(st); } catch (e) { console.warn(e); } }
    this.cur.clear();
    try { this.prompt?.close?.(); } catch {}
    this.prompt = null;
    const P = this.player;
    if (P) { P.held = false; P.focus = null; P.nudgeTo.set(0, 0, 0); P.rollTo = 0; P.shakeT = 0; }
  }
  // say a line and wait for it to be over
  async line(st, text, opts = {}) {
    if (!text || !st.ch.root.parent) return;
    const d = this.g.say(st.ch, text, undefined, null, { ...opts, moment: true });
    await sleep((d + (opts.after ?? 0.25)) * 1000);
  }
  you(text, secs = 1.8) { this.g.ui.subtitle('You', text, secs); }
  distance(ch) { return Math.hypot(this.player.pos.x - ch.root.position.x, this.player.pos.z - ch.root.position.z); }

  // is there a straight, unobstructed walk from a to b (no walls, glass or furniture in between)?
  pathClear(a, b) {
    const H = this.haven;
    const col = H ? H.place : this.g.world;
    if (!col?.collide) return false;
    const n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.2));
    const p = V();
    for (let i = 1; i < n; i++) {
      p.lerpVectors(a, b, i / n); p.y = 0;
      // the spot they stand on (a platform edge, a grate) is theirs to step off
      if (Math.hypot(p.x - a.x, p.z - a.z) < 0.75) continue;
      const q = p.clone();
      col.collide(q, 0.15);
      if (Math.hypot(q.x - p.x, q.z - p.z) > 0.02) return false;
    }
    return true;
  }
  canReach(ch, maxDist = 4.5) {
    const an = ch.animator, d = this.distance(ch);
    if (d > maxDist || !an.standing || an.walking || ch.seated || ch.lying || ch._rest) return false;
    const run = this.g.run;
    if (run?.ch === ch && (['arriving', 'booth'].includes(run.phase) || run.inBath || run.washing)) return false;
    if (this.g.interro?.run?.ch === ch) return false;
    return this.pathClear(ch.root.position, this.player.pos);
  }

  // walk up to the officer (stop `dist` short of them)
  approach(st, dist = 0.45, speed = 2.2) {
    if (st.cancelled) return Promise.resolve();
    st.near = true;
    // the officer stands their ground while someone rushes up to them
    this.player.held = true;
    this.player.focus = () => st.ch.boneWorld('head');
    return new Promise((resolve) => { st.approach = { to: 'player', dist, speed, resolve }; });
  }
  walkTo(st, pos, speed = 1.3, faceAfter = true) {
    if (st.cancelled) return Promise.resolve();
    return new Promise((resolve) => { st.approach = { to: pos.clone(), dist: 0.03, speed, resolve, faceAfter }; });
  }
  async goHome(st, speed = 1.1) {
    const p = st.ch.root.position;
    if (st.near) { st.near = false; this.release(); }
    if (Math.hypot(p.x - st.home.x, p.z - st.home.z) > 0.08) await this.walkTo(st, st.home, speed, false);
    st.ch.turnTarget = st.turnTarget ?? st.homeYaw;
    if (st.turnTarget == null) setTimeout(() => { if (st.ch.turnTarget === st.homeYaw) st.ch.turnTarget = st.turnTarget; }, 1500);
  }
  faceOfficer(ch) { ch.turnTarget = Math.atan2(this.player.pos.x - ch.root.position.x, this.player.pos.z - ch.root.position.z); }

  // hands on the officer: 'hug' | 'collar' | 'shoulder'
  hold(st, kind) {
    if (st.cancelled) return;
    st.hold = kind;
    st.near = true;
    const P = this.player;
    P.held = kind !== 'shoulder';
    P.focus = () => st.ch.boneWorld('head');
  }
  letGo(st) {
    st.hold = null;
    st.ch.animator.reach = null;
    const P = this.player;
    P.nudgeTo.set(0, 0, 0); P.rollTo = 0;
    this.release(st);
  }
  // let the officer move again (unless someone else still has hold of them)
  release(except = null) {
    if ([...this.cur.values()].some((s) => s !== except && s.hold)) return;
    const P = this.player;
    P.held = false; P.focus = null;
  }

  // a quick choice for the officer; resolves with the chosen key, or null if they let it pass
  choose(options, secs = 9) {
    const ui = this.g.ui;
    // never on top of a terminal, a search or any other full window
    if (ui.modals?.some((m) => !m.el.classList.contains('corner'))) return Promise.resolve(null);
    return new Promise((resolve) => {
      let done = false;
      // a corner dialog already open (talking to someone) steps aside, and stops holding the player
      const hidden = ui.modals.filter((m) => m.el.classList.contains('corner') && !m.passive);
      for (const m of hidden) { m.el.style.display = 'none'; m.passive = true; }
      const finish = (k) => {
        if (done) return; done = true; clearTimeout(timer); m.close();
        for (const h of hidden) { h.el.style.display = ''; h.passive = false; }
        ui.onModalChange?.();
        resolve(k);
      };
      const bar = el('div', { class: 'moment-timer' });
      // the prompt doesn't stop play: its keys answer it; a gamepad takes it over with the ID-card button
      const gp = this.g.app?.gamepad;
      const hint = gp?.names?.length ? el('div', { class: 'muted', style: { fontSize: '12px', marginTop: '4px' } }, `${padName(pad.idcard)}: choose with the controller`) : null;
      const content = el('div', {},
        el('div', { class: 'col' }, ...options.map(([k, label], i) => dkb('moment', 'o' + (i + 1), el('button', { onclick: () => finish(k) }, label)))), hint, bar);
      const m = bindDialog(ui.modal(content, { corner: true, closable: false, passive: true, cls: 'moment', onClose: () => finish(null) }));
      ui.onModalChange?.();
      bar.style.animationDuration = secs + 's';
      const timer = setTimeout(() => finish(null), secs * 1000);
      this.prompt = m;
    });
  }

  // per frame: walking up to people, keeping hands where they belong, the officer's view
  update(dt) {
    for (const st of this.cur.values()) {
      const ch = st.ch, an = ch.animator, p = ch.root.position, pl = this.player.pos;
      const a = st.approach;
      if (a) {
        let tx, tz;
        if (a.to === 'player') {
          const dx = p.x - pl.x, dz = p.z - pl.z, d = Math.hypot(dx, dz) || 1;
          tx = pl.x + (dx / d) * a.dist; tz = pl.z + (dz / d) * a.dist;
        } else { tx = a.to.x; tz = a.to.z; }
        const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz);
        if (dist < 0.05) {
          an.walking = false; st.approach = null;
          if (a.to === 'player' || a.faceAfter) this.faceOfficer(ch);
          a.resolve();
        } else {
          if (!an.walking) { an.clipName = this.info(ch).female ? 'female' : 'male'; an.walking = true; }
          an.walkSpeed = a.speed;
          ch.walk = null; ch.turnTarget = null;
          let diff = Math.atan2(dx, dz) - ch.root.rotation.y;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ch.root.rotation.y += diff * Math.min(1, dt * 8);
          const step = Math.min(dist, a.speed * dt * (Math.abs(diff) > 1.2 ? 0.35 : 1));
          p.x += (dx / dist) * step; p.z += (dz / dist) * step;
          if (!this.haven && this.g.world?.floorAt) p.y += (this.g.world.floorAt(p.x, p.z) - p.y) * Math.min(1, dt * 14);
        }
      }
      if (st.hold) this.holdTick(st, dt);
    }
  }
  holdTick(st) {
    const ch = st.ch, P = this.player, cam = P.camera.position;
    // u: from them to the officer; left: their left
    const u = V(cam.x - ch.root.position.x, 0, cam.z - ch.root.position.z);
    if (u.lengthSq() < 1e-6) u.set(0, 0, 1);
    u.normalize();
    const left = V(u.z, 0, -u.x);
    // shorter people reach up less far
    const chest = ch.boneWorld('chest');
    const top = Math.min(cam.y - 0.22, chest.y + 0.45);
    const at = (fwd, side, dy) => V(cam.x, top + dy, cam.z).addScaledVector(u, fwd).addScaledVector(left, side);
    if (st.hold === 'hug') {
      ch.animator.reach = { left: at(0.16, 0.2, -0.06), right: at(0.16, -0.2, -0.04) };
      P.nudgeTo.copy(u).multiplyScalar(-0.05).addScaledVector(UP, -0.02);
      P.rollTo = 0.035;
    } else if (st.hold === 'collar') {
      ch.animator.reach = { left: at(-0.13, 0.07, -0.12), right: at(-0.13, -0.07, -0.12) };
      P.nudgeTo.copy(u).multiplyScalar(-0.09).addScaledVector(UP, 0.025);
      P.rollTo = -0.02;
    } else if (st.hold === 'shoulder') {
      ch.animator.reach = { right: at(-0.02, -0.2, -0.02) };
    }
  }

  // ---------------------------------------------------------------- face helpers
  mood(ch, base) { ch.face.setBase(base); }
  restoreFace(st, base = null) { st.ch.face.setBase(base || st.face || {}); st.ch.face.eyesClosed = 0; }
  blush(ch, v, secs = 5) {
    const run = this.info(ch).run;
    if (run) this.g.blush(run, v);
    else { ch.setBlush?.(v); clearTimeout(ch._mBlush); ch._mBlush = setTimeout(() => ch.setBlush?.(ch.baseBlush || 0), secs * 1000); }
  }
  favor(ch, delta) {
    const { run, r } = this.info(ch);
    if (run) this.g.favor(run, delta);
    else if (r) { this.haven?.bond(r, Math.round(delta / 4)); }
  }
  // the speaker of a sad line reached the part where it hurts
  cooled(ch, key, secs) {
    const now = performance.now() / 1000;
    ch._mCool = ch._mCool || {};
    if ((ch._mCool[key] || -1e9) > now) return false;
    ch._mCool[key] = now + secs;
    return true;
  }

  // ================================================================ the moments
  // 1. Choking up over someone they lost (called when they mention it)
  griefCheck(ch, text, delay) {
    if (!ch?.spec && !ch?.resident || this.busy(ch) || !mentionsLoss(text)) return;
    const I = this.info(ch), r = Math.random(), cry = GRIEF_CHANCE[I.pers] ?? 0.5;
    const kind = r < cry ? 'cry' : r < cry + (GRIEF_HIDE[I.pers] ?? 0) * (1 - cry) ? 'hide' : null;
    if (!kind || !this.cooled(ch, 'grief', 90)) return;
    setTimeout(() => (kind === 'cry' ? this.grief(ch) : this.griefHidden(ch)), Math.max(0, delay) * 1000 + 200);
  }
  // the guarded don't cry in front of an officer: a tight jaw, a look away, a change of subject
  griefHidden(ch) {
    return this.play(ch, 'griefHidden', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.mood(ch, { sad: 0.35, angry: I.pers === 'proud' || I.pers === 'grumpy' ? 0.25 : 0.05 });
      an.lookWeight = 0;
      an.play('glance');
      await sleep(1300);
      if (I.pers === 'proud') an.play('smoothHair'); else if (I.pers === 'stoic') an.play('lookDown'); else an.play('sigh');
      ch.face.eyesClosed = 0.25;
      await sleep(700);
      ch.face.eyesClosed = 0;
      an.lookWeight = st.lookW;
      await this.line(st, pick(L.griefHide[I.pers] || L.griefHide.any), { emotion: I.pers === 'grumpy' || I.pers === 'suspicious' ? 'angry' : 'neutral' });
      this.restoreFace(st);
    });
  }
  grief(ch) {
    return this.play(ch, 'grief', async (st) => {
      const I = this.info(ch), an = ch.animator, near = this.distance(ch) < 7;
      this.mood(ch, { sad: 0.85 });
      ch.face.flash('sad', 1, 6);
      an.lookWeight = 0.15;
      an.play('lookDown');
      await sleep(700);
      an.play(I.tone === 'gruff' ? 'slump' : I.tone === 'shy' || Math.random() < 0.4 ? 'sob' : 'wipeEyes');
      if (I.tone !== 'gruff') ch.face.eyesClosed = 0.45;
      await this.line(st, lineFor(L.griefChoke, I.tone), { emotion: 'sad' });
      ch.face.eyesClosed = 0;
      const pick = near ? await this.choose([['wait', '"Take all the time you need."'], ['touch', sexed('Rest a hand on {their} shoulder.', I.spec?.sex)], ['rush', '"We need to keep moving."']], 8) : null;
      if (pick === 'wait') {
        this.you('Take all the time you need.');
        await sleep(1600);
        an.play('wipeEyes');
        an.play('sigh');
        await sleep(1400);
        this.favor(ch, 5);
        this.mood(ch, { sad: 0.35, relaxed: 0.3 });
        await this.line(st, lineFor(L.griefComforted, I.tone), { emotion: 'sad' });
      } else if (pick === 'touch') {
        this.g.ui.toast(sexed('You rest a hand on {their} shoulder.', I.spec?.sex));
        if (I.tone !== 'gruff') an.play('sob');
        ch.face.eyesClosed = 0.6;
        await sleep(2200);
        ch.face.eyesClosed = 0;
        an.play('wipeEyes');
        this.favor(ch, 9);
        this.blush(ch, 0.35);
        this.mood(ch, { sad: 0.25, happy: 0.2 });
        await this.line(st, lineFor(L.griefTouched, I.tone), { emotion: 'sad' });
      } else if (pick === 'rush') {
        this.you('We need to keep moving.');
        await sleep(900);
        ch.face.flash(I.tone === 'shy' ? 'sad' : 'angry', 0.6, 2.5);
        this.favor(ch, -7);
        await this.line(st, lineFor(L.griefRushed, I.tone), { emotion: I.tone === 'shy' ? 'sad' : 'angry' });
      } else {
        an.play('sigh');
        await sleep(1800);
        an.play('wipeEyes');
        await sleep(1200);
        await this.line(st, lineFor(L.griefRecover, I.tone), { emotion: 'sad' });
      }
      this.restoreFace(st);
    });
  }

  // 2. A panic attack on realising they'll walk into the Haven half dressed
  exposedPanicCheck(run) {
    const I = this.info(run.ch);
    const burned = Object.entries(run.fate || {}).filter(([, f]) => f === 'burn').map(([id]) => run.ch.items.get(id)?.category);
    const bare = burned.some((c) => ['top', 'bottom', 'onepiece'].includes(c));
    if (!bare) return false;
    const chance = I.P.coward ? 0.9 : FRAGILE[I.pers] ?? 0.2;
    return Math.random() < chance * (I.P.shy >= 1 ? 1 : 0.6);
  }
  exposedPanic(run) {
    const ch = run.ch;
    return this.play(ch, 'exposedPanic', async (st) => {
      const I = this.info(ch), an = ch.animator, g = this.g;
      this.faceOfficer(ch);
      ch.face.flash('surprised', 1, 1.5);
      an.play('lookDown');
      await sleep(900);
      an.armStyle = I.female ? 'hug' : 'modest';
      this.mood(ch, { sad: 0.6, surprised: 0.4 });
      g.blush(run, 1);
      g.scare(run, 0.45);
      an.shiver = Math.max(an.shiver, 0.5);
      an.play('hyperventilate');
      await this.line(st, lineFor(L.exposedPanic, I.tone), { emotion: 'scared', after: 0, interrupt: true });
      an.play('hyperventilate'); an.play('clutchChest', 1);
      const pick = await this.choose([['breathe', '"Breathe with me. In... and out."'], ['tailor', '"The Haven tailor will make you new clothes. I\'ll see to it."'], ['go', '"There\'s no time for this. Go."']], 9);
      if (pick === 'breathe') {
        for (let i = 0; i < 2; i++) {
          this.you(L.panicBreathe[i * 2], 1.6); ch.face.eyesClosed = 0.85; an.play('sigh');
          await sleep(1900);
          this.you(L.panicBreathe[i * 2 + 1], 1.6); ch.face.eyesClosed = 0.5;
          await sleep(1900);
        }
        ch.face.eyesClosed = 0; an.shiver = 0;
        g.scare(run, -0.5); g.favor(run, 10);
        this.mood(ch, { relaxed: 0.3, sad: 0.2 });
        await this.line(st, lineFor(L.panicCalmed, I.tone), { emotion: 'sad' });
      } else if (pick === 'tailor') {
        this.you("The Haven tailor will make you new clothes. I'll see to it.", 3);
        await sleep(2200);
        ch.face.flash('surprised', 0.5, 1); an.play('wipeEyes');
        g.scare(run, -0.3); g.favor(run, 7); an.shiver = 0.2;
        this.mood(ch, { sad: 0.3, happy: 0.15 });
        await this.line(st, lineFor(L.panicReassured, I.tone));
      } else if (pick === 'go') {
        this.you("There's no time for this. Go.");
        await sleep(1000);
        an.play('sob'); g.favor(run, -10); g.scare(run, 0.1);
        this.mood(ch, { sad: 0.8 });
        await this.line(st, lineFor(L.panicHarsh, I.tone), { emotion: 'sad' });
        return; // they leave hugging themselves
      } else {
        an.play('tremble'); an.play('hyperventilate');
        await sleep(3000);
        an.play('sigh');
        await sleep(1500);
        an.shiver = 0.25; g.scare(run, -0.2);
        await this.line(st, lineFor(L.panicAlone, I.tone), { emotion: 'sad' });
      }
      an.armStyle = 'modest';
    });
  }

  // 3. Fear boiling over into a panic attack at the checkpoint
  fearCheck(run) {
    if (run.fearPanic || this.busy(run.ch) || (run.fear || 0) < 0.92) return;
    const I = this.info(run.ch);
    if ((I.P.nervous || 0) < 0.5 && !I.P.coward) return;
    run.fearPanic = true;
    if (Math.random() < (I.P.coward ? 0.9 : 0.6)) this.fearPanic(run);
  }
  fearPanic(run) {
    const ch = run.ch;
    return this.play(ch, 'fearPanic', async (st) => {
      const I = this.info(ch), an = ch.animator, g = this.g;
      ch.face.flash('surprised', 0.9, 1.5);
      this.mood(ch, { sad: 0.7, surprised: 0.3 });
      an.shiver = Math.max(an.shiver, 0.8);
      an.play('shrinkBack');
      await sleep(600);
      an.play('hyperventilate');
      await this.line(st, lineFor(L.fearPanic, I.tone), { emotion: 'scared', after: 0, interrupt: true });
      an.play(I.P.coward ? 'plead' : 'clutchChest'); an.play('tremble');
      const pick = await this.choose([['soothe', '"Hey. Nobody is going to hurt you."'], ['breathe', '"Breathe. Slowly. With me."'], ['snap', '"Pull yourself together!"']], 8);
      if (pick === 'soothe' || pick === 'breathe') {
        this.you(pick === 'soothe' ? 'Hey. Nobody is going to hurt you.' : 'Breathe. Slowly. With me.', 2.4);
        ch.face.eyesClosed = pick === 'breathe' ? 0.8 : 0;
        an.play('sigh');
        await sleep(2400);
        if (pick === 'breathe') { an.play('sigh'); await sleep(2000); }
        ch.face.eyesClosed = 0; an.shiver = 0.2;
        g.scare(run, -0.6); g.favor(run, 8);
        this.mood(ch, { sad: 0.3, relaxed: 0.2 });
        await this.line(st, lineFor(L.fearCalmed, I.tone), { emotion: 'sad' });
      } else if (pick === 'snap') {
        this.you('Pull yourself together!');
        ch.face.flash('surprised', 1, 1); an.play('flinch');
        g.scare(run, 0.15); g.favor(run, -8);
        await this.line(st, lineFor(L.fearHarsh, I.tone), { emotion: 'scared' });
      } else {
        an.play('hyperventilate');
        await sleep(3500);
        an.play('sigh'); an.shiver = 0.3; g.scare(run, -0.25);
        await sleep(1200);
      }
      this.restoreFace(st, { sad: 0.3 });
    });
  }

  // 4. Losing their temper: storm up, grab the officer by the collar... and think better of it
  temperCheck(ch, boost = 0) {
    const I = this.info(ch);
    if (I.P.coward || this.busy(ch)) return false;
    const base = TEMPER[I.pers] ?? 0.1;
    const f = Math.max(0, -I.favor - 20) / 80; // the more they resent the officer, the likelier
    return Math.random() < clamp(base * (0.5 + f) + boost, 0, 0.92);
  }
  outburst(ch, why = 'deny') {
    return this.play(ch, 'outburst', async (st) => {
      const I = this.info(ch), an = ch.animator, P = this.player;
      const tone = I.tone === 'shy' ? 'shy' : I.tone;
      this.mood(ch, { angry: 0.9 });
      ch.face.flash('angry', 1, 4);
      an.lookWeight = 1;
      const close = this.canReach(ch, 5);
      if (close) {
        an.play('fistsClench');
        await this.line(st, lineFor(L.rageStart, tone), { emotion: 'shout', after: 0 });
        await this.approach(st, 0.4, 2.7);
        this.hold(st, 'collar');
        audio.burst({ dur: 0.25, freq: 900, gain: 0.25, attack: 0.01 });
        P.shake(0.035, 0.5);
        await sleep(350);
        const yell = this.line(st, lineFor(L.rageGrab, tone), { emotion: 'shout' });
        const pick = await Promise.race([this.choose([['firm', '"Let go of me. Now."'], ['calm', '"I understand you\'re angry."'], ['dare', '"Go ahead. Try it."']], 5), yell.then(() => sleep(2600)).then(() => 'none')]);
        if (this.prompt && pick === 'none') this.prompt.close();
        await yell;
        if (pick === 'firm') { this.you('Let go of me. Now.'); await sleep(900); await this.line(st, pick && lineFor(L.rageFirm)); }
        else if (pick === 'calm') { this.you("I understand you're angry."); await sleep(1100); this.favor(ch, 4); ch.face.flash('sad', 0.6, 3); await this.line(st, lineFor(L.rageSoothed)); }
        else if (pick === 'dare') { this.you('Go ahead. Try it.'); P.shake(0.05, 0.6); await sleep(500); await this.line(st, lineFor(L.rageProvoked), { emotion: 'shout' }); this.favor(ch, -5); await sleep(700); }
        else await sleep(600);
        // ...and thinks better of it
        this.mood(ch, { angry: 0.35, sad: 0.45 });
        an.lookWeight = 0.3;
        an.play('glance');
        await sleep(900);
        this.letGo(st);
        P.shake(0.012, 0.3);
        await this.walkTo(st, ch.root.position.clone().add(V(ch.root.position.x - P.pos.x, 0, ch.root.position.z - P.pos.z).normalize().multiplyScalar(0.6)), 0.8);
        this.faceOfficer(ch);
        an.play('slump');
        await this.line(st, lineFor(L.rageGiveUp, tone), { emotion: 'sad' });
        await this.goHome(st, 1.0);
      } else {
        // can't get at the officer: rage where they stand
        an.play('stomp');
        setTimeout(() => audio.burst({ dur: 0.3, freq: 140, type: 'lowpass', gain: 0.45 }), 700);
        await this.line(st, lineFor(L.rageStart, tone), { emotion: 'shout', after: 0 });
        an.play('pointAt', 1);
        await this.line(st, lineFor(L.rageGrab, tone), { emotion: 'shout' });
        an.play('fistsClench');
        await sleep(1200);
        this.mood(ch, { angry: 0.3, sad: 0.4 });
        an.play('slump');
        await this.line(st, lineFor(L.rageGiveUp, tone), { emotion: 'sad' });
      }
      this.restoreFace(st, { sad: 0.5, angry: 0.3 });
    });
  }

  // 5. Rushing to save a belonging from the furnace or the contraband bin — too late
  rushCheck(run, dest, opts = {}) {
    const ch = run.ch;
    if (!ch || this.busy(ch) || !['decon', 'hose', 'inspect'].includes(run.phase) || run.inBath || run.washing) return false;
    run.rushed = run.rushed || {};
    if (run.rushed[dest]) return false;
    const I = this.info(ch);
    let chance = dest === 'burn' ? (opts.contaminated ? 0.25 : 0.65) : opts.bad ? 0.12 : 0.5;
    if (I.pers === 'stoic' || I.P.coward) chance *= 0.4;
    if (Math.random() > chance) return false;
    run.rushed[dest] = true;
    this.rush(run, dest, opts.name || 'things');
    return true;
  }
  rush(run, dest, name) {
    const ch = run.ch, g = this.g;
    return this.play(ch, 'rush', async (st) => {
      const I = this.info(ch), an = ch.animator;
      if (run.armsUp) { run.armsUp = false; an.setPose(g.removableItems().every((o) => o.removed) ? 'shy' : 'idle'); }
      const spot = dest === 'burn' ? V(-5.4, 0, 15.6) : V(5.5, 0, 11);
      const home = ch.root.position;
      const to = spot.clone().sub(home); to.y = 0;
      const len = to.length();
      const go = home.clone().addScaledVector(to.normalize(), clamp(len * 0.5, 0.8, 2.4));
      const clear = this.pathClear(home, go);
      ch.face.flash('surprised', 1, 1.2);
      this.mood(ch, { sad: 0.5, surprised: 0.4 });
      an.lookWeight = 0;
      const yell = this.line(st, lineFor(L.rushStart, I.tone).replace('{item}', name.toLowerCase()), { emotion: 'shout', after: 0, interrupt: true });
      an.play('rushReach');
      if (clear) await this.walkTo(st, go, 2.6, false); else await sleep(900);
      an.play('rushReach');
      await yell;
      await sleep(500);
      // it's too late
      ch.face.flash('sad', 1, 4);
      this.mood(ch, { sad: 0.8 });
      an.play(dest === 'burn' ? 'slump' : 'fistsClench');
      await sleep(700);
      await this.line(st, lineFor(dest === 'burn' ? L.rushBurned : L.rushBinned, I.tone), { emotion: dest === 'burn' ? 'sad' : 'angry' });
      if (dest === 'burn' && I.tone !== 'gruff' && Math.random() < 0.5) { an.play('wipeEyes'); await sleep(1200); }
      an.lookWeight = st.lookW;
      await this.goHome(st, 0.9);
      g.rebake?.(400);
      this.restoreFace(st, { sad: 0.4 });
    });
  }

  // 6. Overjoyed: a hug, a kiss on the cheek, jumping for joy — or a bashful bow, a firm nod,
  // a sigh of relief, depending on who they are. ctx: admit | cured | cleared | gift | spared | reunion | sweet
  joy(ch, ctx = 'admit', { strength = 0.5, inPlace = false } = {}) {
    return this.play(ch, 'joy', async (st) => {
      const I = this.info(ch), an = ch.animator, P = this.player;
      const fav = Math.max(I.favor, strength * 100);
      const bold = I.tone === 'bold', shy = I.tone === 'shy';
      const reach = !inPlace && this.canReach(ch, 5);
      // once someone has hugged or kissed the officer, it's how they say hello from then on
      const fond = I.spec?.fond || {};
      const greet = ctx === 'greet';
      const hugger = reach && (greet || (bold && fav >= 55) || (!shy && fav >= 85 && I.pers !== 'stoic') || (shy && fav >= 90 && I.pers !== 'coward') || ctx === 'sweet' || (ctx === 'reunion' && I.pers !== 'stoic'));
      const kisser = greet ? (fond.kiss ? 0.75 : 0) : (FLIRTY[I.pers] ?? 0.1) + (ctx === 'sweet' ? 0.5 : 0) + (fav >= 95 ? 0.15 : 0) + (fond.kiss ? 0.3 : 0);
      const fondOf = (k) => { if (I.spec) { I.spec.fond = { ...(I.spec.fond || {}), [k]: true }; } };
      const weary = ['weary', 'coward', 'nervous', 'calm'].includes(I.pers);
      this.mood(ch, { happy: 0.9 });
      ch.face.flash('happy', 1, 4);
      an.lookWeight = 1;
      if (hugger) {
        if (shy && !greet && !fond.hug) {
          // a sudden, timid hug... and springing back mortified
          await this.approach(st, 0.42, 2.0);
          this.hold(st, 'hug');
          fondOf('hug');
          this.blush(ch, 0.9, 7);
          await this.line(st, lineFor(L.joyHugShy), { emotion: 'happy', after: -0.6 });
          ch.face.flash('surprised', 1, 1.5);
          this.letGo(st);
          an.play('shrinkBack');
          await this.walkTo(st, ch.root.position.clone().add(V(ch.root.position.x - P.pos.x, 0, ch.root.position.z - P.pos.z).normalize().multiplyScalar(0.7)), 1.6);
          this.faceOfficer(ch);
          an.play('coverFace');
          await sleep(1500);
          an.play('giggle');
          await sleep(1200);
        } else {
          const yell = this.line(st, greet && shy ? lineFor(L.greetShy) : lineFor(L.joyHug, I.tone, ctx), { emotion: 'happy', after: 0 });
          await this.approach(st, 0.4, ctx === 'sweet' || greet ? 1.4 : 2.4);
          this.hold(st, 'hug');
          fondOf('hug');
          if (greet && shy) this.blush(ch, 0.6, 5);
          audio.burst({ dur: 0.35, freq: 500, gain: 0.12, attack: 0.05 });
          P.shake(0.012, 0.4);
          ch.face.eyesClosed = 0.85;
          await yell;
          await sleep(ctx === 'sweet' ? 2200 : greet ? 1200 : 1400);
          ch.face.eyesClosed = 0;
          if (Math.random() < kisser) {
            // a quick peck on the cheek
            an.play('peck', Math.random() < 0.5 ? 1 : -1);
            fondOf('kiss');
            await sleep(650);
            ch.face.eyesClosed = 1;
            audio.burst({ dur: 0.08, freq: 2600, gain: 0.08, attack: 0.005 });
            P.nudgeTo.addScaledVector(UP, 0.01);
            await sleep(400);
            ch.face.eyesClosed = 0;
            this.letGo(st);
            this.blush(ch, 0.8, 8);
            this.favor(ch, 3);
            ch.face.wink = Math.random() < 0.5 ? 1 : 0;
            if (!greet) await this.line(st, lineFor(L.peck), { emotion: 'happy' }); else await sleep(500);
            ch.face.wink = 0;
          } else this.letGo(st);
          await this.walkTo(st, ch.root.position.clone().add(V(ch.root.position.x - P.pos.x, 0, ch.root.position.z - P.pos.z).normalize().multiplyScalar(0.5)), 1.0);
          this.faceOfficer(ch);
        }
        await this.goHome(st, 1.1);
      } else if (shy && !weary) {
        an.play('bow');
        this.blush(ch, 0.7, 6);
        await this.line(st, lineFor(L.bowShy, I.tone, ctx), { emotion: 'happy' });
        an.play('giggle');
        await sleep(900);
      } else if (bold || (I.pers === 'polite' && ctx === 'gift')) {
        an.play(Math.random() < 0.6 ? 'jumpForJoy' : 'cheer');
        const yell = this.line(st, lineFor(L.jump, I.tone, ctx), { emotion: 'happy', after: 0 });
        await sleep(2000);
        an.play('clap');
        await yell;
        if (Math.random() < kisser && fav >= 50) { await sleep(300); ch.face.wink = 1; an.play('blowKiss'); await sleep(1600); ch.face.wink = 0; this.blush(ch, 0.4); }
      } else if (weary) {
        this.mood(ch, { happy: 0.5, sad: 0.25 });
        an.play('sigh'); ch.face.eyesClosed = 0.7;
        await sleep(1600);
        ch.face.eyesClosed = 0;
        an.play('wipeEyes');
        await this.line(st, lineFor(L.relief, I.tone, ctx), { emotion: 'relaxed' });
      } else {
        an.play('nod');
        if (reach && fav >= 60) {
          await this.approach(st, 0.62, 1.4);
          this.hold(st, 'shoulder');
          await this.line(st, lineFor(L.nodThanks, I.tone, ctx));
          await sleep(500);
          this.letGo(st);
          await this.goHome(st, 1.0);
        } else await this.line(st, lineFor(L.nodThanks, I.tone, ctx));
      }
      this.restoreFace(st, { happy: 0.5 });
    });
  }

  // 7. Breaking down on being sent to the ward or held for questioning
  breakdownCheck(ch, why) {
    const I = this.info(ch);
    if (this.busy(ch)) return false;
    const chance = (FRAGILE[I.pers] ?? 0.2) * (why === 'tank' ? 1 : 0.85);
    return Math.random() < chance;
  }
  breakdown(ch, why = 'tank') {
    return this.play(ch, 'breakdown', async (st) => {
      const I = this.info(ch), an = ch.animator, run = I.run;
      ch.face.flash('surprised', 1, 1.2);
      this.mood(ch, { sad: 0.85, surprised: 0.2 });
      an.play('shrinkBack');
      if (run) this.g.scare(run, 0.25);
      await sleep(500);
      an.play(why === 'tank' ? 'hyperventilate' : 'plead');
      await this.line(st, lineFor(why === 'tank' ? L.tankBreak : L.interroBreak, I.tone), { emotion: I.tone === 'gruff' ? 'sad' : 'scared', after: 0, interrupt: true });
      an.play(I.tone === 'shy' ? 'sob' : 'headInHands');
      const opts = why === 'tank'
        ? [['calm', '"You caught it early. The ward cures this."'], ['cold', '"Just go to the ward."']]
        : [['calm', '"If you told the truth, you have nothing to fear."'], ['cold', '"Save it for the interrogator."']];
      const pick = await this.choose(opts, 7);
      if (pick === 'calm') {
        this.you(opts[0][1].replace(/"/g, ''), 2.6);
        await sleep(2000);
        an.play('wipeEyes'); an.play('sigh');
        this.favor(ch, 6); if (run) this.g.scare(run, -0.3);
        this.mood(ch, { sad: 0.45 });
        await this.line(st, lineFor(why === 'tank' ? L.tankCalmed : L.interroCalmed, I.tone), { emotion: 'sad' });
      } else if (pick === 'cold') {
        this.you(opts[1][1].replace(/"/g, ''));
        await sleep(900);
        ch.face.flash('sad', 1, 3);
        an.play('slump'); this.favor(ch, -5);
        await sleep(1600);
      } else {
        await sleep(2200);
        an.play('wipeEyes');
        await sleep(1400);
      }
    });
  }

  // 8. Pleading or crumbling when turned away
  sorrow(ch) {
    return this.play(ch, 'sorrow', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.mood(ch, { sad: 0.95 });
      ch.face.flash('sad', 1, 5);
      an.play(I.tone === 'shy' ? 'plead' : I.tone === 'bold' ? 'throwHandsUp' : 'slump');
      await this.line(st, lineFor(L.denySorrow, I.tone), { emotion: I.tone === 'bold' ? 'angry' : 'sad' });
      if (I.tone !== 'gruff') { an.play('sob'); await sleep(1800); }
      an.play('lookDown');
      await sleep(600);
    });
  }

  // 9. Frustration: contradictory orders, a light in the eyes, freezing in an unheated room
  frustrated(ch, why = 'commands') {
    if (this.busy(ch) || !this.cooled(ch, 'frustrated:' + why, 40)) return;
    return this.play(ch, 'frustrated', async (st) => {
      const I = this.info(ch), an = ch.animator;
      const tone = I.P.coward ? 'shy' : I.tone;
      if (tone === 'shy') {
        this.mood(ch, { sad: 0.7 });
        an.play(why === 'cold' ? 'tremble' : 'plead');
      } else {
        this.mood(ch, { angry: 0.8 });
        ch.face.flash('angry', 1, 2.5);
        if (why === 'light') an.play('facepalm');
        else if (tone === 'bold') { an.play('throwHandsUp'); setTimeout(() => { an.play('stomp'); setTimeout(() => audio.burst({ dur: 0.3, freq: 140, type: 'lowpass', gain: 0.4 }), 700); }, 1100); }
        else an.play('facepalm');
      }
      await this.line(st, lineFor(L.frustrated[why], tone), { emotion: tone === 'shy' ? 'sad' : tone === 'bold' ? 'shout' : 'angry' });
      if (tone === 'gruff') an.play('sigh');
      this.favor(ch, -4);
      await sleep(500);
      this.restoreFace(st);
    });
  }

  // 10. Flirting and bashfulness
  flirtCheck(ch) {
    const I = this.info(ch);
    return !this.busy(ch) && I.favor >= 55 && Math.random() < (FLIRTY[I.pers] ?? 0.05) && this.cooled(ch, 'flirt', 120);
  }
  flirt(ch) {
    return this.play(ch, 'flirt', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.mood(ch, { happy: 0.6 });
      this.blush(ch, 0.35, 6);
      ch.face.wink = 1;
      an.play('blowKiss');
      setTimeout(() => { ch.face.wink = 0; }, 900);
      await this.line(st, lineFor(L.flirt), { emotion: 'happy' });
      an.play('giggle');
      await sleep(800);
      this.restoreFace(st);
    });
  }
  bashful(ch, why = 'compliment') {
    return this.play(ch, 'bashful', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.mood(ch, { happy: 0.55 });
      this.blush(ch, I.tone === 'shy' ? 1 : 0.55, 6);
      an.lookWeight = 0.15;
      if (I.tone === 'shy') { an.play('coverFace'); await sleep(900); an.play('giggle'); }
      else if (I.tone === 'bold') { an.play('giggle'); if (Math.random() < 0.5) { ch.face.wink = 1; setTimeout(() => { ch.face.wink = 0; }, 800); } }
      else { an.play('glance'); an.play('rubNeck'); }
      await this.line(st, lineFor(L.bashful[why], I.tone), { emotion: 'happy' });
      an.play('smoothHair');
      await sleep(700);
      this.restoreFace(st);
    });
  }

  // 11. The Haven: caught out, wrongly accused, turned in
  confession(ch) {
    return this.play(ch, 'confess', async (st) => {
      const I = this.info(ch), an = ch.animator;
      ch.face.flash(I.tone === 'shy' ? 'sad' : 'angry', 0.9, 4);
      this.mood(ch, { sad: 0.8 });
      an.play(I.tone === 'shy' ? 'headInHands' : I.tone === 'bold' ? 'throwHandsUp' : 'slump');
      await this.line(st, lineFor(L.confessBreak, I.tone), { emotion: I.tone === 'shy' ? 'scared' : 'sad' });
      if (I.tone === 'shy') an.play('sob');
    });
  }
  // begging not to be turned in: how it looks gives away whether they mean it
  plea(ch, genuine) {
    return this.play(ch, 'plea', async (st) => {
      const I = this.info(ch), an = ch.animator;
      if (genuine) {
        // can't meet your eye; real tears, shaking, head down
        this.mood(ch, { sad: 0.9 });
        an.lookWeight = 0.12;
        an.play(I.tone === 'gruff' ? 'lookDown' : 'headInHands');
        if (I.tone !== 'gruff') ch.cry(0.7, 9);
        await sleep(900);
        an.play('tremble');
        await this.line(st, lineFor(L.pleaGenuine, I.tone), { emotion: I.tone === 'gruff' ? 'sad' : 'scared', after: 0.4 });
        an.play(I.tone === 'shy' ? 'sob' : 'lookDown');
      } else {
        // steady eye contact, a performance of sorrow, hands reaching for you, flattery
        this.mood(ch, { sad: 0.45 });
        an.lookWeight = 1;
        ch.lookAt(this.g.engine.camera); an.lookTarget = this.g.engine.camera;
        if (I.tone === 'gruff') an.armStyle = 'crossed'; else an.play('plead');
        if (I.tone === 'shy') an.play('wipeEyes'); // dabbing at dry eyes
        const yell = this.line(st, lineFor(L.pleaFake, I.tone), { emotion: 'sad', after: 0.3 });
        await sleep(1400);
        if (I.tone === 'bold') an.play('reachOut'); else an.armStyle = 'clasped';
        // the flicker of a smirk while they wait to see if it's working
        await yell;
        ch.face.flash('happy', 0.55, 0.5);
        an.play('glance');
      }
      await sleep(400);
    });
  }
  pleaAnswer(ch, genuine, spared) {
    return this.play(ch, 'pleaAnswer', async (st) => {
      const I = this.info(ch), an = ch.animator;
      if (spared && genuine) {
        this.mood(ch, { sad: 0.4, happy: 0.3 });
        an.play(I.tone === 'gruff' ? 'nod' : 'wipeEyes');
        await this.line(st, lineFor(L.pleaSparedGenuine, I.tone), { emotion: 'sad' });
        an.play('bow');
      } else if (spared) {
        // the mask drops: a grin, a wink, and a little too much swagger
        ch.face.flash('happy', 0.9, 2.5);
        this.mood(ch, { happy: 0.4 });
        if (I.tone !== 'gruff') { ch.face.wink = 1; setTimeout(() => { ch.face.wink = 0; }, 500); }
        if (I.tone === 'gruff') an.play('nod'); else an.armStyle = 'hipHand';
        await this.line(st, lineFor(L.pleaSparedFake, I.tone), { emotion: 'happy' });
      } else if (genuine) {
        this.mood(ch, { sad: 0.9 });
        an.play(I.tone === 'shy' ? 'sob' : 'slump');
        await this.line(st, lineFor(L.pleaRefusedGenuine, I.tone), { emotion: 'sad' });
        an.play('lookDown');
      } else {
        // the tears are gone in an instant
        this.mood(ch, { angry: 0.7 });
        ch.face.flash('angry', 1, 3);
        an.play(I.tone === 'shy' ? 'fistsClench' : 'pointAt');
        await this.line(st, lineFor(L.pleaRefusedFake, I.tone), { emotion: 'angry' });
        an.armStyle = 'crossed';
      }
    });
  }
  hurt(ch) {
    return this.play(ch, 'hurt', async (st) => {
      const an = ch.animator;
      ch.face.flash('sad', 1, 5);
      this.mood(ch, { sad: 0.9 });
      an.play('shrinkBack');
      await sleep(500);
      await this.line(st, lineFor(L.accusedHurt), { emotion: 'sad', interrupt: true });
      an.play('sob');
      await sleep(2400);
      an.play('wipeEyes');
      await sleep(1000);
    });
  }
  arrested(ch) {
    return this.play(ch, 'arrested', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.mood(ch, { sad: 0.9 });
      an.play(I.tone === 'shy' ? 'sob' : 'slump');
      await this.line(st, lineFor(L.arrested, I.tone), { emotion: 'sad' });
      an.play('lookDown');
    });
  }
  clinicRelief(ch) {
    return this.play(ch, 'clinic', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.mood(ch, { sad: 0.4, happy: 0.35 });
      an.play(I.tone === 'gruff' ? 'nod' : 'wipeEyes');
      await this.line(st, lineFor(L.clinic, I.tone), { emotion: 'sad' });
    });
  }

  // 12. Handing back a keepsake: they hold it to their heart, and may tell you whose it was
  keepsake(ch, type) {
    const STORIES = L.keepsakeStory;
    if (!STORIES[type] || this.busy(ch) || !this.cooled(ch, 'keepsake', 600)) return null;
    return this.play(ch, 'keepsake', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.faceOfficer(ch);
      this.mood(ch, { sad: 0.35, happy: 0.35 });
      an.play('clutchChest', 1);
      if (I.tone !== 'gruff') ch.cry(0.45, 4);
      await this.line(st, lineFor(L.keepsake, I.tone), { emotion: 'sad' });
      this.favor(ch, 4);
      const pick = await this.choose([['kind', '"Keep it safe."'], ['ask', '"Who was it?"']], 7);
      if (pick === 'kind') { this.you('Keep it safe.'); await sleep(900); an.play('nod'); ch.face.flash('happy', 0.6, 2); this.favor(ch, 3); }
      else if (pick === 'ask') {
        this.you('Who was it?'); await sleep(900);
        const story = pick_(STORIES[type]);
        await this.line(st, story, { emotion: 'sad' });
        this.favor(ch, 5);
        if (I.tone === 'shy' || Math.random() < 0.3) { an.play('wipeEyes'); await sleep(1600); }
      }
      this.restoreFace(st);
    });
  }

  // 13. A stomach growling in the quiet of the decon room
  hungerCheck(run) {
    if (run.hungerDone || this.busy(run.ch) || this.g.ui.modalOpen || run.inBath || run.washing) return false;
    const I = this.info(run.ch);
    return Math.random() < (I.P.coward ? 0.6 : 0.35) * (run.spec.card?.days > 3 ? 1.3 : 1);
  }
  hunger(run) {
    const ch = run.ch;
    run.hungerDone = true;
    return this.play(ch, 'hunger', async (st) => {
      const I = this.info(ch), an = ch.animator;
      audio.burst({ dur: 1.1, freq: 95, type: 'lowpass', q: 6, gain: 0.35 });
      await sleep(500);
      ch.face.flash('surprised', 0.7, 1.2);
      this.blush(ch, I.tone === 'shy' ? 0.8 : 0.4, 5);
      an.play(I.tone === 'shy' ? 'coverFace' : 'rubNeck');
      await this.line(st, lineFor(L.hungry, I.tone), { emotion: I.tone === 'gruff' ? 'neutral' : 'happy' });
      const pick = await this.choose([['food', '"There\'s hot food in the Haven. Soon."'], ['tease', '"Sounds like a monster in there."']], 7);
      if (pick === 'food') { this.you("There's hot food in the Haven. Soon."); await sleep(1000); this.mood(ch, { happy: 0.5 }); this.favor(ch, 6); await this.line(st, lineFor(L.fedPromise, I.tone), { emotion: 'happy' }); }
      else if (pick === 'tease') {
        this.you('Sounds like a monster in there.'); await sleep(1000);
        if (I.tone === 'bold') { an.play('giggle'); this.favor(ch, 3); }
        else if (I.tone === 'shy') { this.blush(ch, 1, 5); an.play('lookDown'); this.favor(ch, -1); }
        else { an.play('eyeRoll'); }
      }
      this.restoreFace(st);
    });
  }

  // 14. The decon fumes get to them
  sneeze(ch) {
    if (this.busy(ch) || !this.cooled(ch, 'sneeze', 240)) return null;
    return this.play(ch, 'sneeze', async (st) => {
      const I = this.info(ch), an = ch.animator;
      ch.face.eyesClosed = 0.6;
      ch.face.flash('surprised', 0.4, 0.8);
      await sleep(700);
      // the build-up is spoken; the burst, the jerk of the head and the screwed-up eyes land on the "achoo"
      const text = pick_(L.sneeze);
      const d = this.g.say(ch, text, undefined, null, { moment: true, at: { word: /achoo/, offset: 0.1, fn: () => {
        an.play('flinchHead');
        audio.burst({ dur: 0.22, freq: 2600, gain: 0.25 });
        ch.face.eyesClosed = 1;
      } } });
      await sleep(d * 1000);
      ch.face.eyesClosed = 0;
      an.play('touchFace');
      const pick = await this.choose([['bless', '"Bless you."']], 4);
      if (pick === 'bless') { this.you('Bless you.', 1.2); await sleep(800); ch.face.flash('happy', 0.5, 1.5); this.favor(ch, 2); await this.line(st, lineFor(L.blessed, I.tone)); }
    });
  }

  // 15. Asking after someone they lost track of on the road
  kinCheck(run) {
    if (run.kinAsked || this.busy(run.ch) || this.g.ui.modalOpen) return false;
    const I = this.info(run.ch);
    return Math.random() < (FRAGILE[I.pers] ?? 0.2) * 0.35 + 0.05;
  }
  askKin(run) {
    const ch = run.ch;
    run.kinAsked = true;
    const rels = [['sister', 'female'], ['brother', 'male'], ['mother', 'female'], ['father', 'male'], ['daughter', 'female'], ['son', 'male'], ['best friend', null], ['partner', null], ['cousin', null]];
    const [rel, sx0] = pick_(rels);
    const sx = sx0 || (Math.random() < 0.5 ? 'female' : 'male');
    const NAMES = sx === 'female' ? ['Mara', 'Ilse', 'Nadia', 'Rosa', 'June', 'Tamsin', 'Vera', 'Lena', 'Odette', 'Sana'] : ['Teo', 'Marek', 'Jonah', 'Elias', 'Rafe', 'Ansel', 'Kip', 'Dario', 'Bram', 'Owen'];
    const name = pick_(NAMES);
    const fill = (t) => sexed(t, sx).replace(/\{rel\}/g, rel).replace(/\{Name\}/g, name);
    const beat = this.play(ch, 'askKin', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.faceOfficer(ch);
      this.mood(ch, { sad: 0.45 });
      an.play(I.tone === 'shy' ? 'plead' : 'explain');
      await this.line(st, fill(lineFor(L.askKin, I.tone)), { emotion: 'sad' });
      const pick = await this.choose([['check', '"I\'ll check the admission records."'], ['cant', '"I can\'t share that, sorry."']], 9);
      if (pick === 'check') {
        this.you("I'll check the admission records."); 
        audio.click?.();
        await sleep(2200);
        // a resident by that name? the Haven's records are long: sometimes they're there
        if (Math.random() < 0.4) {
          this.you(`${name}... yes. Admitted a few weeks ago.`, 2.4);
          await sleep(1600);
          ch.face.flash('surprised', 1, 1.2);
          this.favor(ch, 15);
          run.kinFound = name;
          await this.line(st, fill(lineFor(L.kinFound, I.tone)), { emotion: 'happy', interrupt: true });
          if (I.tone !== 'gruff') ch.cry(0.6, 5);
          return; // the joy follows once this beat is over
        }
        this.you(`No ${name} in the records. I'm sorry.`, 2.4);
        await sleep(1700);
        this.favor(ch, 5);
        this.mood(ch, { sad: 0.7 });
        an.play('lookDown');
        await this.line(st, fill(lineFor(L.kinMissing, I.tone)), { emotion: 'sad' });
      } else if (pick === 'cant') {
        this.you("I can't share that, sorry."); await sleep(900);
        this.favor(ch, I.tone === 'bold' ? -6 : -3);
        an.play(I.tone === 'bold' ? 'throwHandsUp' : 'lookDown');
        await this.line(st, fill(lineFor(L.kinRefused, I.tone)), { emotion: I.tone === 'bold' ? 'angry' : 'sad' });
      } else {
        an.play('sigh'); await sleep(1200);
      }
      this.restoreFace(st);
    });
    return beat.then((r) => (run.kinFound && ch.root.parent ? this.joy(ch, 'kin', { strength: 0.75 }) : r));
  }

  // 17. Personality quirks (quirks.js): the things only a hothead, a drunk, a flirt... would do
  quirkCheck(ch, where) {
    if (!ch || this.busy(ch) || !quirksFor(this, ch, where).length) return false;
    return this.cooled(ch, 'quirk', where === 'gate' ? 35 : 70);
  }
  quirk(ch, where) { return playQuirk(this, ch, where, sleep); }
  sfx(kind) {
    const S = { thud: { dur: 0.25, freq: 120, type: 'lowpass', gain: 0.5 }, scuff: { dur: 0.18, freq: 900, gain: 0.2 }, clank: { dur: 0.35, freq: 1800, type: 'bandpass', q: 8, gain: 0.35 } };
    if (S[kind]) audio.burst(S[kind]);
  }

  // 16. Admitted after a frightening inspection: the fear drains out all at once
  relief(ch) {
    return this.play(ch, 'relief', async (st) => {
      const I = this.info(ch), an = ch.animator;
      this.faceOfficer(ch);
      ch.face.flash('surprised', 0.6, 1);
      an.play('slump');
      await sleep(700);
      an.play('sigh');
      this.mood(ch, { happy: 0.55, relaxed: 0.4 });
      if (I.tone === 'shy') ch.cry(0.4, 3.5);
      await this.line(st, lineFor(L.reliefAdmit, I.tone), { emotion: 'happy' });
      an.play(I.tone === 'bold' ? 'giggle' : 'nod');
      await sleep(700);
    });
  }
}
