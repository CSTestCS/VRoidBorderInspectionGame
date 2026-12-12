// What residents say to the officer on a day off. Lines depend on tone (from personality),
// how they feel about the officer, what they remember of the checkpoint, and the day itself.
import { TONE } from '../data.js';
import { fresh } from '../speech/fresh.js';

const pick = fresh; // the line heard least recently (speech/fresh.js)
export const toneOf = (r) => TONE[r.spec.personality] || 'shy';
export function bandOf(r) {
  const f = (r.favor ?? 0) + (r.affection || 0) * 2;
  if (r.admire || f >= 45) return 'warm';
  if (f <= -35) return 'cold';
  return 'neutral';
}

const GREET = {
  first: {
    warm: { shy: ["Oh! It's you... from the checkpoint. H-hello.", "Officer! I didn't expect to see you here."], bold: ["Hey, it's my favourite officer! Off duty?", "Well look who it is! Good to see you."], gruff: ["Officer. Didn't think you ever left that booth.", "Huh. You. Good."] },
    neutral: { shy: ["Um... you're the officer, aren't you?", "Hello... I remember you."], bold: ["Hey, I know you! The checkpoint, right?", "Oh, it's the inspector. Hi!"], gruff: ["You're the one from the gate.", "Officer."] },
    cold: { shy: ["...Oh. It's you.", "Please, I don't want any trouble."], bold: ["Oh great. You.", "Come to strip-search me again?"], gruff: ["What do you want.", "Keep walking, officer."] },
  },
  again: {
    warm: { shy: ["Hi again... I was hoping I'd see you.", "Oh, hello! Twice in one week."], bold: ["There you are! I was starting to miss you.", "Back again? You must like me."], gruff: ["You again. Not that I mind.", "Officer. Sit, if you like."] },
    neutral: { shy: ["Oh, hello again.", "Hi... nice to see you."], bold: ["Hey, you again!", "Officer! How's the gate?"], gruff: ["You.", "Back again, officer?"] },
    cold: { shy: ["Oh... you again.", "Is something wrong?"], bold: ["Seriously? Again?", "Following me now?"], gruff: ["Not you again.", "What now."] },
  },
};

const SETTLE = {
  warm: { shy: ["It's quiet here. I like it. I have a little room with a window.", "People are kind. I think... I think I'm going to be all right.", "I've been helping at the gardens. It's nice to be useful."], bold: ["Honestly? Best decision I ever made, coming here. And you let me in!", "I've got a job hauling crates at the market. Good honest work!", "I've made friends already. The soup's terrible though."], gruff: ["Roof over my head. Food. Can't complain.", "It's better than out there. A lot better.", "Work's steady. Sleep's better. That's enough."] },
  neutral: { shy: ["It's... different. Everyone seems to know each other already.", "I'm still getting used to the noise.", "I'm okay. Mostly."], bold: ["Still figuring the place out. Where does everyone go at night?", "It's fine! Bit cramped. I'll manage.", "Lots of rules here. I'm learning them."], gruff: ["It's walls and rules. Same as anywhere.", "Getting by.", "Nobody's shot at me yet."] },
  cold: { shy: ["I'm fine. Please don't ask.", "I keep to myself."], bold: ["Fine, no thanks to you.", "Peachy. Can I go now?"], gruff: ["None of your business.", "Ask me after you've been through what you put me through."] },
};

const MEM = {
  soiled: { warm: ["About that day... thank you for being decent about my, um, accident.", "Nobody ever mentioned my accident. I think that was you. Thank you."], neutral: ["Please never bring up what happened to my clothes that day.", "I still can't believe I... at the checkpoint. In front of you."], cold: ["Everyone at the gate saw me like that. I'll never forgive it.", "You know what you saw. Don't you dare laugh."] },
  burned: { warm: ["I miss my old clothes, but I understand why they had to go.", "You burned my {item}. It's fine. Probably for the best."], neutral: ["I still don't have anything to replace my {item}.", "My {item} went into that furnace. It was all I had."], cold: ["You burned my {item}. Do you know what that cost me?", "I'm walking around without my {item} because of you."] },
  lost: { warm: ["I never got my {item} back. Not your fault, I'm sure."], neutral: ["Whatever happened to my {item}? I never got it back."], cold: ["Where's my {item}? Somebody at that checkpoint kept it."] },
  cured: { warm: ["You saved my life. Those tanks... I'd be dead without them.", "The doctors said I wouldn't have lasted a week. Thank you."], neutral: ["Those tanks were awful. But I'm alive.", "I still dream about the cure tank. But the cough's gone."], cold: ["Do you know what it's like in that tank? Days of it.", "I'm cured. Don't expect me to thank you."] },
  interrogated: { warm: ["I'm sorry I lied about my papers. You gave me a fair chance.", "That interrogation scared me half to death. But it was fair."], neutral: ["They grilled me for hours. Over a card.", "I suppose you were doing your job."], cold: ["You threw me in that room like a criminal.", "I haven't forgotten the questions."] },
  confiscated: { warm: ["You took my {obj}... I wish I'd had it, but rules are rules."], neutral: ["I really wanted my {obj} back, you know.", "You confiscated my {obj}. It wasn't dangerous."], cold: ["You stole my {obj}. Just say it."] },
  ticks: { warm: ["I still check myself for those ticks every night. Thank you for finding them.", "Ugh, those ticks. You're a lifesaver."], neutral: ["I still itch thinking about those ticks.", "Were there really that many bugs on me?"], cold: ["Picking bugs off me in front of everyone. Lovely."] },
  attacked: { warm: ["After what happened that night... I feel safer when you're around.", "I still jump at shadows since the attack."], neutral: ["Someone attacked me. In here. I thought the walls kept that out.", "I don't walk alone at night anymore."], cold: ["Someone you let in attacked me. Think about that."] },
  caught: { warm: ["I caught that sickness going around. I'm trying not to think about where it came from."], neutral: ["Someone brought a sickness in. Now I've got it."], cold: ["I'm sick because somebody at your gate didn't do their job."] },
  clinic: { warm: ["Thank you for dragging me to the clinic. I didn't want to admit how bad it was."], neutral: ["The clinic sorted me out. Eventually."], cold: ["The clinic. Right. Thanks, I suppose."] },
  gift: { warm: ["I wear what you bought me almost every day, you know.", "Nobody's ever bought me clothes before. Thank you, again."], neutral: ["Thanks again for the clothes. They fit well.", "The tailor did a good job on what you bought me."], cold: ["I'm wearing what you bought. Doesn't make us even."] },
  sweaty: { warm: ["Sorry I was so sweaty that day. Nerves."], neutral: ["I was sweating like a pig at the gate. Embarrassing."], cold: ["Bright lights, hot room, shouting. Of course I was sweating."] },
  embarrassing: { warm: ["Please forget what my underwear looked like. Please.", "I still go red thinking about that day... you saw my underwear."], neutral: ["I can't believe I wore those to the checkpoint.", "If you tell anyone what I had on under my clothes..."], cold: ["You smirked at my underwear. I saw you."] },
  silly: { warm: ["Did you like my silly underwear? I wore them for luck!"], neutral: ["Yes, those were my lucky pants. They worked, didn't they?"], cold: ["Laugh at my underwear again and see what happens."] },
  sexy: { warm: ["So... you remember what I was wearing underneath? Hmm?", "Did you like what you saw at the gate?"], neutral: ["I like to wear something nice underneath. Even on the road."], cold: ["Eyes up here, officer."] },
  cute: { warm: ["I hope you liked my cute underwear, ehehe..."], neutral: ["My underwear's cute, I know. You don't have to say anything."], cold: ["Stop thinking about my underwear."] },
};

const ILL = ["*cough* Sorry. I've had this cough since I got here.", "I've not been feeling well. Probably nothing.", "My arm's been aching. Where the... never mind.", "I keep getting these chills. Odd."];
const SHIFTY = ["Why do you ask? Just... going about my business.", "I keep busy. Trading. Little bits.", "Got some friends here now. Useful friends."];
const MENACE = ["You should be careful who you let through that gate, officer.", "Funny place, the Haven. So many people who trust each other."];
const WEATHER = {
  rain: { shy: ["The rain makes everything smell like wet stone. I like it."], bold: ["Proper downpour! Good day to be inside."], gruff: ["Rain. Again."] },
  wind: { shy: ["The wind keeps getting under my clothes..."], bold: ["Hold onto your hat out there!"], gruff: ["Wind's going to take the roof off one of these days."] },
  fog: { shy: ["The fog makes me nervous. You can't see who's coming."], bold: ["Can't see a thing out there. Spooky!"], gruff: ["Fog. Bad for watch duty."] },
  clear: { shy: ["It's a lovely day, isn't it?"], bold: ["Gorgeous out! You picked a good day off."], gruff: ["Sun's out. Makes a change."] },
  cloudy: { shy: ["Grey skies today."], bold: ["Bit gloomy, but no rain yet!"], gruff: ["Grey. Like everything."] },
  snow: { shy: ["It's so pretty... but my fingers are numb.", "I haven't seen snow since I was little."], bold: ["Snow! Want to have a snowball fight? No? Coward.", "Brr! I can't feel my nose!"], gruff: ["Snow. Means the roads out there are closed.", "Cold enough to freeze a raider solid."] },
  storm: { shy: ["*flinches at the thunder* S-sorry. I hate storms.", "Can we... stay under cover? Please?"], bold: ["What a storm! Listen to that thunder!", "I love a good storm. Makes you feel alive."], gruff: ["Storm's bad tonight.", "The wall's stood through worse."] },
};
const MISSING = {
  shy: ["I... I don't have anything to wear but this. It's a bit embarrassing.", "Everyone can see I'm missing my {item}. I try not to go out much."],
  bold: ["As you can see, I'm a little underdressed! Still no {item}.", "If you ever see a {item} in my size at the market, let me know!"],
  gruff: ["No {item}. Market wants money I don't have.", "Going without my {item}. I'll manage."],
};
const BYE = { warm: { shy: ["Come find me again sometime?", "Bye... take care."], bold: ["See you around, officer!", "Don't be a stranger!"], gruff: ["Take care of yourself.", "Come by again."] }, neutral: { shy: ["Goodbye.", "Bye..."], bold: ["See ya!", "Later!"], gruff: ["Right.", "Bye."] }, cold: { shy: ["...", "Goodbye."], bold: ["Finally.", "Bye. Don't come back."], gruff: ["Good.", "Go."] } };
const LIKE_YOU = { shy: ["I... I'm really glad it was you at the checkpoint that day.", "You're... nicer than I thought an officer would be."], bold: ["You know, you're not bad company for an officer.", "I'm starting to look forward to these chats!"], gruff: ["You're all right, officer.", "...I don't mind talking to you."] };

const fill = (line, r) => {
  const miss = [...(r.burned || []), ...(r.lost || [])].map((id) => r.names?.[id]).filter(Boolean);
  const item = (miss[0] || 'clothes').toLowerCase();
  const obj = (r.confiscatedHarmless?.[0] || 'things').replace(/([A-Z])/g, ' $1').toLowerCase();
  return line.replace('{item}', item).replace('{obj}', obj);
};

export function greeting(r) {
  const b = bandOf(r), t = toneOf(r);
  return pick(GREET[r.met ? 'again' : 'first'][b][t]);
}
const PATIENT = {
  shy: ["The nurses are kind. I'm feeling a little better.", "Thank you for visiting me... it's lonely in here."],
  bold: ["Stuck in bed! The food's terrible, but I'm on the mend.", "They say I'll be out in a day or two. Can't wait."],
  gruff: ["Bed rest. Hate it.", "I'll be out soon. Don't fuss."],
};
export function settleLine(r, ctx) {
  const b = bandOf(r), t = toneOf(r);
  if (r.away && r.away > ctx.day) return pick(PATIENT[t]);
  const days = ctx.day - r.day;
  if (r.flags.infected && days > 1 && Math.random() < 0.7) return pick(ILL);
  if (r.flags.dangerous && Math.random() < 0.5) return pick(MENACE);
  if (r.flags.contraband.length && Math.random() < 0.5) return pick(SHIFTY);
  if (Math.random() < 0.3 && WEATHER[ctx.weather] && !ctx.indoor) return pick(WEATHER[ctx.weather][t]);
  return pick(SETTLE[b][t]);
}
export function memoryLine(r) {
  const b = bandOf(r);
  const keys = (r.memories || []).map((m) => (m.startsWith('uw:') ? m.slice(3) : m)).filter((k) => MEM[k]);
  if (!keys.length) return { shy: "It all went by so fast. I was just glad to get through.", bold: "Honestly, the checkpoint was a breeze. Well, mostly!", gruff: "It was a checkpoint. You did your job." }[toneOf(r)];
  const k = pick(keys);
  return fill(pick(MEM[k][b] || MEM[k].neutral), r);
}
export function missingLine(r) { return fill(pick(MISSING[toneOf(r)]), r); }
export function byeLine(r) { return pick(BYE[bandOf(r)][toneOf(r)]); }
export function likeLine(r) { return pick(LIKE_YOU[toneOf(r)]); }
export const missingItems = (r) => [...(r.burned || []), ...(r.lost || [])];
