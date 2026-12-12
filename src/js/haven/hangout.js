// Spending time with a resident: a few rounds of conversation where what you say matters.
// Each resident likes some ways of talking (kind, funny, serious, flirty) more than others,
// by personality, by how close you already are, and by a leaning of their own.
import { RNG } from '../util.js';
import { toneOf } from './talk.js';
import { fresh } from '../speech/fresh.js';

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

// more to talk about: everyday life, the Haven, the past, the future, the place you're in, the weather,
// what happened to them at the gate, and (as you get closer) the two of you
const MORE = [
  // ---- everyday (anyone, any time)
  { min: 0, say: "What's your favourite food? I've been trying everything the canteen makes.", answers: [
    ['funny', "Whatever's left when I finish a double shift. So, crusts."], ['kind', "Anything I get to share with someone. What do you like best?"],
    ['serious', "Bread, still warm. It reminds me of before."], ['flirty', "I'll tell you over dinner sometime."]] },
  { min: 0, say: "Do you sleep well? I still wake up at every little noise.", answers: [
    ['kind', "That's normal. It took me months. It gets easier, I promise."], ['serious', "Not really. Not after some shifts."],
    ['funny', "Like a log. A log that dreams about forms."], ['flirty', "Better on days I know I'll see you."]] },
  { min: 0, say: "Is it true the officers get extra rations?", answers: [
    ['funny', "One extra biscuit. It's the main reason I took the job."], ['serious', "A little. We work long hours. It isn't much."],
    ['kind', "Sometimes. I could share, if you're ever short."], ['flirty', "Why, are you hoping I'll take you to dinner?"]] },
  { min: 0, say: "Have you got a hobby? Something that's just yours?", answers: [
    ['serious', "I keep a journal. Every face. Every name."], ['funny', "Counting ceiling tiles in the booth. I'm up to four hundred."],
    ['kind', "I'm still looking for one. Maybe you could show me yours."], ['flirty', "I'm thinking of taking up spending time with you."]] },
  { min: 0, say: "Someone at the market tried to trade me a spoon for my boots today.", answers: [
    ['funny', "Was it a good spoon? Some spoons are worth it."], ['kind', "I hope you kept the boots. You need them more."],
    ['serious', "People get desperate. Be careful with your things."], ['flirty', "Nice boots, though. I'd have tried too."]] },
  { min: 0, say: "What do you miss most, from before?", answers: [
    ['serious', "The quiet. Not the empty kind. The safe kind."], ['kind', "People I didn't get to say goodbye to. What about you?"],
    ['funny', "Hot water that's actually hot."], ['flirty', "Nothing, right now."]] },
  { min: 0, say: "Do you like music? Somebody plays a fiddle near the square some nights.", answers: [
    ['kind', "I've heard it from the gate. It always makes the shift easier."], ['funny', "I like it right up until they play the same song for the ninth time."],
    ['serious', "Music means people feel safe enough to make noise. That matters."], ['flirty', "Maybe we should go listen together sometime."]] },
  { min: 0, say: "I found a cat that lives behind the canteen. I've named it already.", answers: [
    ['funny', "Let me guess. 'Officer Whiskers'."], ['kind', "That's lovely. Everyone needs someone to look after."],
    ['serious', "Careful. The kitchen staff are very territorial about that cat."], ['flirty', "Lucky cat."]] },
  { min: 0, say: "Do you ever get days that are just... good? No reason?", answers: [
    ['kind', "This one's turning into one."], ['serious', "Rarely. I've learned to notice them when they come."],
    ['funny', "Once. It was a Tuesday. Nobody tried to smuggle anything."], ['flirty', "Today's looking that way."]] },
  { min: 0, say: "I tried to read one of the old maps at the board. Half the towns on it are gone.", answers: [
    ['serious', "Most of them. The map's older than the walls."], ['kind', "Was yours on there? You can tell me about it, if you like."],
    ['funny', "The other half have very strong opinions about visitors."], ['flirty', "The only place I need to find is wherever you are."]] },
  { min: 0, say: "What made you become an officer?", answers: [
    ['serious', "Someone kept me out once, when I needed to get in. I wanted to do it better."], ['kind', "I wanted to be the first friendly face people see."],
    ['funny', "The hat. Mostly the hat."], ['flirty', "If I'd known people like you came through, I'd have signed up sooner."]] },
  { min: 0, say: "Do you have family? In here, I mean.", answers: [
    ['serious', "No. The checkpoint's the closest thing I have."], ['kind', "Not by blood. But people like you start to feel that way."],
    ['funny', "A very grumpy kettle. We're close."], ['flirty', "Not yet. Ask me again in a while."]] },
  { min: 0, say: "Someone told me there's a rule against whistling after curfew. Is that real?", answers: [
    ['funny', "Very real. I've arrested three tunes this month."], ['serious', "Sound carries over the wall at night. It's for everyone's safety."],
    ['kind', "Hum it quietly to me instead. I won't tell."], ['flirty', "I'd make an exception for you."]] },
  { min: 0, say: "I've started keeping a little list of nice things that happen to me here.", answers: [
    ['kind', "I love that. What's on it so far?"], ['serious', "That's wise. It's easy to forget the good days."],
    ['funny', "Is 'got inspected by the best officer in the Haven' on it?"], ['flirty', "Put today on it. I am."]] },
  { min: 0, say: "What's the hardest part of your job? Not the scary parts. The hard ones.", answers: [
    ['serious', "Saying no to someone who's done nothing wrong, because the rules say so."], ['kind', "Not knowing what happens to people after they walk through."],
    ['funny', "The chair. The booth chair is a crime against backs."], ['flirty', "Pretending I'm not looking forward to my day off."]] },
  // ---- getting to know each other
  { min: 4, say: "Tell me something nobody at the checkpoint knows about you.", answers: [
    ['funny', "I'm terrified of the decontamination hose. It's very loud."], ['serious', "I still remember every person I've turned away."],
    ['kind', "I'm kinder than the uniform makes me look. I hope."], ['flirty', "I keep hoping I'll run into you."]] },
  { min: 4, say: "I wrote a letter to someone outside. I don't know if it'll ever reach them.", answers: [
    ['kind', "Writing it still matters. They'd want to know you're safe."], ['serious', "The traders carry letters sometimes. It's not hopeless."],
    ['funny', "If it comes back through my booth, I promise not to read it. Much."], ['flirty', "Lucky them, getting a letter from you."]] },
  { min: 4, say: "I'm thinking of asking for work at the workshop. Is that silly?", answers: [
    ['kind', "Not at all. You'd be good at it."], ['serious', "They always need hands. It's good, honest work."],
    ['funny', "Only if you promise to fix the booth chair."], ['flirty', "I'd find excuses to break things."]] },
  { min: 4, say: "Do you believe in luck?", answers: [
    ['serious', "No. I believe in being careful."], ['kind', "A little. You made it here, didn't you?"],
    ['funny', "I believe in the lucky stamp. The other one's cursed."], ['flirty', "I do today."]] },
  { min: 4, say: "What do you do on a day off, usually? Before... this.", answers: [
    ['serious', "Catch up on sleep, then wonder where the day went."], ['funny', "Avoid anything with a clipboard."],
    ['kind', "Walk around, see how people are settling in. Like now."], ['flirty', "Lately? Look for a certain someone."]] },
  { min: 4, say: "I got lost in the lanes yesterday. Ended up at the wall.", answers: [
    ['funny', "The lanes are a maze on purpose. To confuse invaders. And newcomers."], ['kind', "Next time, I'll show you the shortcuts."],
    ['serious', "Stay away from the wall after dark. The watch gets jumpy."], ['flirty', "I wouldn't mind getting lost with you."]] },
  { min: 4, say: "Do people ever thank you? For letting them in?", answers: [
    ['kind', "Sometimes. It's the best part of the job."], ['serious', "Rarely. Mostly they're too scared to. I understand."],
    ['funny', "One man hugged the scanner. I'll take it."], ['flirty', "You could, if you like. I'll wait."]] },
  { min: 4, say: "I used to sing, before. I haven't since I got here.", answers: [
    ['kind', "Maybe you'll find your voice again here. I'd love to hear it."], ['serious', "It comes back when you feel safe. Give it time."],
    ['funny', "The fiddle player at the square needs competition."], ['flirty', "Sing for me sometime?"]] },
  { min: 4, say: "Do you think the walls will ever come down?", answers: [
    ['serious', "Not in our lifetime. But maybe someday."], ['kind', "I hope so. I'd like to see what you'd do with all that space."],
    ['funny', "Not while I'm still paying off my booth stool."], ['flirty', "As long as you're on this side of them, I'm happy."]] },
  // ---- closer
  { min: 12, say: "Can I ask you something personal? Are you ever lonely?", answers: [
    ['serious', "Often. The booth is a lonely place."], ['kind', "Less, lately. Days like this help."],
    ['funny', "Never. I have the intercom. It talks back. Sometimes."], ['flirty', "Not when I'm with you."]] },
  { min: 12, say: "I told someone at the canteen you were my friend. I hope that's okay.", answers: [
    ['kind', "It's more than okay. You are."], ['serious', "I'd be honoured. I mean that."],
    ['funny', "Did they believe you? I have a reputation for being terrifying."], ['flirty', "Just a friend?"]] },
  { min: 12, say: "Do you ever get angry? You always seem so calm at the gate.", answers: [
    ['serious', "All the time. I just don't let it decide things."], ['kind', "Not with people like you. With the world, sometimes."],
    ['funny', "Only at the booth chair. We have a feud."], ['flirty', "You'd have to stay around long enough to find out."]] },
  { min: 12, say: "I made you something. It's small. Don't laugh.", answers: [
    ['kind', "I won't laugh. Thank you. I'll keep it."], ['serious', "Nobody's made me anything in years. Thank you."],
    ['funny', "Is it a new stamp? Please say it's a new stamp."], ['flirty', "I'll treasure it. Like I treasure you."]] },
  { min: 12, say: "What scares you? Really scares you?", answers: [
    ['serious', "Getting it wrong. Letting the wrong thing through."], ['kind', "Something happening to the people I let in. To you."],
    ['funny', "The canteen's mystery stew. Wednesdays."], ['flirty', "How much I like spending time with you."]] },
  { min: 12, say: "I've been sleeping better since I met you. Isn't that funny?", answers: [
    ['kind', "That makes me really happy to hear."], ['serious', "Feeling safe does that. I'm glad you do."],
    ['funny', "I'm a very boring person. It's a known side effect."], ['flirty', "Funny. I've been sleeping worse. Thinking about you."]] },
  { min: 12, say: "Would you ever leave the checkpoint? Do something else?", answers: [
    ['serious', "Maybe, one day. When I trust someone else to do it right."], ['kind', "If there was something worth leaving for."],
    ['funny', "And give up my thrilling career in looking at teeth?"], ['flirty', "Depends who's asking."]] },
  // ---- close friends and beyond
  { min: 22, say: "When I'm with you, I forget to be scared. Do you know that?", answers: [
    ['kind', "Then I'll keep being here."], ['serious', "That might be the nicest thing anyone's told me."],
    ['funny', "I'm very good at being boring. Fear can't keep up."], ['flirty', "Then stay with me longer."]] },
  { min: 22, say: "If you could have one day, any day, what would you do with it?", answers: [
    ['kind', "Spend it somewhere quiet with people I care about. You included."], ['serious', "Sleep. Then walk out past the wall and see what's left."],
    ['funny', "Inspect nobody. Stamp nothing. Eat everything."], ['flirty', "Spend it exactly like this."]] },
  { min: 22, say: "I wish we'd met somewhere else. Not across a glass window.", answers: [
    ['kind', "We're here now, though. That's what counts."], ['serious', "Me too. But I'm glad we met at all."],
    ['funny', "The window was very romantic. Lots of fingerprints."], ['flirty', "No glass between us today."]] },
  { min: 22, say: "Promise me you'll be careful at the gate.", answers: [
    ['serious', "I promise. I'm always careful."], ['kind', "I will. I've got someone to come back to now."],
    ['funny', "I'll wear two helmets. Stacked."], ['flirty', "Only if you promise to be here when I get back."]] },
  // ---- what happened at the checkpoint
  { min: 0, mem: 'cured', say: "I still dream about the tank sometimes. The light through the water.", answers: [
    ['kind', "You were so brave in there. I'm glad you're well."], ['serious', "It's a hard thing to go through. The dreams fade."],
    ['funny', "At least you came out cleaner than anyone in the Haven."], ['flirty', "I checked on you every day, you know."]] },
  { min: 0, mem: 'burned', say: "I still miss the clothes that went in the fire. Silly, I know.", answers: [
    ['kind', "It isn't silly. They were yours. I'm sorry."], ['serious', "It had to be done. But I understand."],
    ['funny', "The incinerator has excellent taste. It never complains."], ['flirty', "You look good in what you're wearing now."]] },
  { min: 0, mem: 'interrogated', say: "That room you questioned me in... I hated it. I don't hate you, though.", answers: [
    ['serious', "It's my job to be sure. I'm sorry it was hard."], ['kind', "Thank you. I didn't enjoy it either."],
    ['funny', "Nobody likes that room. Even the chairs are suspicious."], ['flirty', "Good. I'd hate for you to hate me."]] },
  { min: 0, mem: 'soiled', say: "About the day I arrived... I was so embarrassed. You were kind about it.", answers: [
    ['kind', "You were terrified. Nobody blames you. Least of all me."], ['serious', "It happens more than you'd think. It's forgotten."],
    ['funny', "Trust me, it's not even in my top ten checkpoint stories."], ['flirty', "All I remember is how relieved you looked at the end."]] },
  { min: 0, mem: 'confiscated', say: "Do you still have the things you took off me at the gate?", answers: [
    ['serious', "They're logged and stored. It's the rule."], ['kind', "I'm sorry. I'll ask if any of it can come back to you."],
    ['funny', "They're in a box labelled 'suspicious'. Like everything."], ['flirty', "I kept a closer eye on you than on them."]] },
  // ---- by temperament
  { min: 0, tone: 'shy', say: "I'm not very good at talking to people. Am I doing okay?", answers: [
    ['kind', "You're doing wonderfully. I like talking with you."], ['serious', "You're doing fine. There's no wrong way to do this."],
    ['funny', "Better than me. I mostly talk to people through glass."], ['flirty', "I could listen to you all day."]] },
  { min: 4, tone: 'shy', say: "I drew the fountain this morning. I didn't show anyone.", answers: [
    ['kind', "I'd love to see it, if you're ever ready."], ['serious', "Drawing's a good way to make a place yours."],
    ['funny', "Did you draw the pigeons? The pigeons are essential."], ['flirty', "Next time, draw me?"]] },
  { min: 0, tone: 'bold', say: "Race you to the wall walk sometime? Loser buys soup.", answers: [
    ['funny', "You're on. I've been training. In my chair."], ['kind', "Sure! Though I'd buy you soup either way."],
    ['serious', "Running on the wall's against the rules. Walking briskly, though..."], ['flirty', "And if I win, you have dinner with me."]] },
  { min: 4, tone: 'bold', say: "I arm-wrestled a guard yesterday. I won. Don't tell him I told you.", answers: [
    ['funny', "Your secret's safe. His pride isn't."], ['serious', "Careful. Guards remember."],
    ['kind', "Of course you won. You're strong."], ['flirty', "Remind me never to arm-wrestle you. Or maybe do."]] },
  { min: 0, tone: 'gruff', say: "People here talk too much. You don't. I like that.", answers: [
    ['serious', "Quiet's underrated."], ['kind', "I'm happy to just sit, if you'd rather."],
    ['funny', "I'm saving it all up for the intercom."], ['flirty', "I'd talk more if you wanted me to."]] },
  { min: 4, tone: 'gruff', say: "Fixed the canteen door this morning. Nobody noticed.", answers: [
    ['kind', "I noticed. Thank you."], ['serious', "That's how you know it was done right."],
    ['funny', "The door noticed. It sends its regards."], ['flirty', "Good with your hands, then."]] },
  // ---- where you are
  { min: 0, place: 'square', say: "I like watching people at the market. Everybody's in such a hurry.", answers: [
    ['kind', "It's nice to see them living, isn't it? Not just surviving."], ['serious', "Busy hands mean full stomachs. That's good."],
    ['funny', "Watch the woman with the cabbages. She's ruthless."], ['flirty', "I'd rather watch you."]] },
  { min: 0, place: 'square', say: "Do you think anyone's ever made a wish in that fountain?", answers: [
    ['kind', "Probably hundreds. What would you wish for?"], ['funny', "Somebody wished for more coins in it. It didn't work."],
    ['serious', "Coins are too precious to throw away here. But wishes are free."], ['flirty', "I made one just now."]] },
  { min: 0, place: 'gardens', say: "I planted something in the beds. Beans, I think. Maybe.", answers: [
    ['funny', "Maybe beans is the best kind of beans."], ['kind', "I'll come back and see how they're growing."],
    ['serious', "Planting something means planning to stay. I'm glad."], ['flirty', "Something's certainly growing between us."]] },
  { min: 0, place: 'gardens', say: "It smells like rain and soil here. Like home.", answers: [
    ['kind', "Then this can be a little bit of home."], ['serious', "It's the closest thing we have to the old world."],
    ['funny', "My home smelled like boiled cabbage. This is better."], ['flirty', "It smells nicer with you here."]] },
  { min: 0, place: 'rampart', say: "You can see so far from up here. It makes me feel small.", answers: [
    ['serious', "That's what's out there. It's why the wall matters."], ['kind', "Small and safe, though. That's not so bad."],
    ['funny', "You'd feel even smaller in my booth. It's tiny."], ['flirty', "I only feel tall standing next to you."]] },
  { min: 0, place: 'rampart', say: "Do you ever wonder who's out there right now, walking toward us?", answers: [
    ['serious', "Every day. Some of them I'll meet next week."], ['kind', "I hope they find somewhere safe. Like you did."],
    ['funny', "Yes. And I hope they've filled out their forms."], ['flirty', "Whoever it is, they won't be as memorable as you."]] },
  { min: 0, place: 'bathhouse', say: "Warm water every day... I still can't believe it.", answers: [
    ['kind', "You deserve every drop of it."], ['serious', "The boilers took years to fix. It's precious."],
    ['funny', "Better than the decon showers, right?"], ['flirty', "The view's nice, too."]] },
  { min: 0, place: 'canteen', say: "The cook gave me an extra spoonful today. I think she likes me.", answers: [
    ['kind', "Everyone likes you. It's easy to."], ['funny', "Extra spoonfuls are a declaration of love here."],
    ['serious', "Stay on her good side. She runs this place, really."], ['flirty', "She's got competition."]] },
  { min: 0, place: 'library', say: "There's a book here about the sea. I've never seen the sea.", answers: [
    ['kind', "Read it to me sometime? I haven't either."], ['serious', "It's out there. Past everything. Maybe one day."],
    ['funny', "It's like the reservoir, but saltier and less polite."], ['flirty', "We could find it together someday."]] },
  { min: 0, place: 'library', say: "Somebody wrote notes in the margins of this one. Whole conversations.", answers: [
    ['kind', "Leave one of your own. Someone will find it."], ['serious', "People leave pieces of themselves wherever they can."],
    ['funny', "Hopefully not a forgery. I'd have to confiscate it."], ['flirty', "What would you write in mine?"]] },
  { min: 0, place: 'workshop', say: "It's loud in here, but I like it. Everything's getting fixed.", answers: [
    ['kind', "That's a nice way to see it. People too, maybe."], ['serious', "Mending things is how we keep going."],
    ['funny', "Can they fix my sleep schedule?"], ['flirty', "You've mended something in me, too."]] },
  { min: 0, place: 'workshop', say: "They showed me how to sharpen a blade today. Don't look at me like that.", answers: [
    ['funny', "I'll pretend I didn't hear that. Officially."], ['serious', "Tools, not weapons. I trust you."],
    ['kind', "Learning something new is good. I'm proud of you."], ['flirty', "Dangerous and handy. Noted."]] },
  { min: 0, place: 'reservoir', say: "The water's so still. I could watch it all day.", answers: [
    ['kind', "Then let's. I'm in no hurry."], ['serious', "That water keeps the whole Haven alive."],
    ['funny', "The ducks have the best job here."], ['flirty', "I could watch you watching it all day."]] },
  { min: 0, place: 'reservoir', say: "Have you ever been out on the jetty at night? The stars come right down to the water.", answers: [
    ['kind', "No. Will you show me?"], ['serious', "Once. It's the only place the Haven feels endless."],
    ['funny', "Once. I fell in. Please don't tell anyone."], ['flirty', "Is that an invitation?"]] },
  // ---- the weather and the hour
  { min: 0, weather: ['rain', 'storm'], say: "I love the sound of rain on a roof. Outside, it meant you got wet. In here, it's just... nice.", answers: [
    ['kind', "Then I hope it rains on all your days off."], ['serious', "A roof's a gift. I don't forget that."],
    ['funny', "Unless the roof leaks. The canteen's does, right over my seat."], ['flirty', "Stay a while, then. Until it stops."]] },
  { min: 0, weather: ['snow'], say: "Snow! I haven't seen it fall without being afraid of it in years.", answers: [
    ['kind', "Then enjoy it. You're safe and warm now."], ['serious', "Winters out there kill people. In here, it's just weather."],
    ['funny', "Want to see my snow officer? It has a very stern face."], ['flirty', "Cold hands? Here, I'll warm them."]] },
  { min: 0, weather: ['clear'], time: ['evening'], say: "Look at that sunset. Does it look the same from the gate?", answers: [
    ['serious', "No. From the gate, it means the night queue's coming."], ['kind', "It looks better from here. With company."],
    ['funny', "From the gate, it's mostly someone's head in the way."], ['flirty', "Nothing looks as good as you in this light."]] },
  { min: 0, time: ['night'], say: "It's so late. I should be asleep. I don't want to be.", answers: [
    ['kind', "Then stay up a little. I'll keep you company."], ['serious', "Don't push yourself. You need rest too."],
    ['funny', "The night watch won't tell if you don't."], ['flirty', "Neither do I. Not while you're here."]] },
  { min: 0, time: ['morning'], say: "I'm not a morning person. You look far too awake.", answers: [
    ['funny', "Years of dawn shifts. My face forgot how to be tired."], ['kind', "Want me to get you something warm to drink?"],
    ['serious', "Early hours are the quiet ones. I like them."], ['flirty', "Waking up's easier knowing I'll see you."]] },
  // ---- over a meal
  { min: 0, meal: true, say: "Is it rude to eat this fast? I can't help it. Old habits.", answers: [
    ['kind', "Not at all. Eat as much as you like. There's more."], ['serious', "It took me years to slow down. There's no rush now."],
    ['funny', "Faster. I believe in you."], ['flirty', "I like a person with an appetite."]] },
  { min: 0, meal: true, say: "What's the best meal you've ever had?", answers: [
    ['serious', "My first meal inside the walls. Plain soup. I cried."], ['kind', "Honestly? This one's getting close."],
    ['funny', "A ration bar I found behind the scanner. Vintage."], ['flirty', "Ask me after dessert."]] },
];
TOPICS.push(...MORE); // appended: saved topic indices stay valid

const REACT = {
  great: {
    shy: ["...! Th-that's... thank you. Really.", "Oh... I wasn't expecting that. I'm glad.", "*smiles down at {their} hands*", "That's... that's exactly what I needed to hear.", "*laughs softly* You're nicer than you let on.", "I'm going to remember you said that.", "*tucks {their} hair back, flustered* Thank you."],
    bold: ["Ha! I like you more every time.", "Now that's the right answer!", "You always know what to say, huh?", "See, this is why I like you.", "Oh, that's good. That's really good.", "*grins* Keep talking like that, officer.", "Ha! I knew you had it in you."],
    gruff: ["...Yeah. That's good.", "Hm. You get it.", "Didn't think you'd say that. Good.", "...You mean that. I can tell.", "*a rare smile* Not bad.", "That's the first sensible thing anyone's said all week.", "Hm. I'll hold you to that."],
  },
  good: {
    shy: ["Mm. That's nice.", "I think so too.", "Okay... yeah.", "*nods* I hadn't thought of it like that.", "That makes me feel a little better.", "Mm-hm.", "You're easy to talk to."],
    bold: ["Fair enough!", "Ha, alright.", "Sure, sure.", "Can't argue with that.", "Heh. True.", "Alright, alright, you win that one.", "I'll take it!"],
    gruff: ["Fair.", "Mm.", "I suppose.", "Could be.", "Makes sense.", "Hn. Alright.", "Right."],
  },
  bad: {
    shy: ["Oh... um. Okay.", "I... don't really know what to say to that.", "...Right.", "*goes quiet for a moment*", "Oh. I see.", "Th-that's... a bit much.", "*fidgets* Mm."],
    bold: ["Wow. Okay then.", "Smooth. Really smooth.", "Hm. Not your best.", "That's... a choice.", "Yikes, officer.", "I'm going to pretend you didn't say that.", "Oof. Try again."],
    gruff: ["...What.", "Don't.", "Huh. No.", "That's not funny.", "Pass.", "*stares* ...Really.", "Hmph."],
  },
  flirtBad: {
    shy: ["W-what?! Officer, that's... I... no...", "Please don't tease me like that...", "*hides {their} face* Why would you say that?!", "I... I don't know you that well yet..."],
    bold: ["Easy there, officer.", "Buy me dinner first.", "Ha! Slow down, you.", "Bold. Too bold. Even for me."],
    gruff: ["Cut that out.", "Not funny.", "Try that again and I'm leaving.", "We're not there. Not even close."],
  },
};
const pick = fresh; // the line heard least recently (speech/fresh.js)

// choose topics for this outing, mostly ones they haven't raised before; what's around you
// (the place, the weather, the hour, the meal) and their own history come up first
// ctx: { place, weather, time, meal }
export function pickTopics(r, n = 3, ctx = {}) {
  const a = r.affection || 0, seen = new Set(r.topics || []), tone = toneOf(r), mem = r.memories || [];
  const fits = (t) => a >= t.min && (!t.tone || t.tone === tone) && (!t.mem || mem.includes(t.mem)) && (!t.place || t.place === ctx.place)
    && (!t.weather || t.weather.includes(ctx.weather)) && (!t.time || t.time.includes(ctx.time)) && (!t.meal || ctx.meal);
  const ok = TOPICS.map((t, i) => ({ t, i })).filter(({ t }) => fits(t));
  const fresh = ok.filter(({ i }) => !seen.has(i)), old = ok.filter(({ i }) => seen.has(i));
  const situational = (t) => !!(t.place || t.weather || t.time || t.meal || t.mem);
  const shuffle = (l) => l.map((x) => [Math.random() + (x.t.min > 0 ? -0.3 : 0) - (situational(x.t) ? 0.45 : 0), x]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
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
