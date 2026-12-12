// Interrogation scripts. Every subject with a false identity has a story (a motive), and the
// questioning follows it: it opens on the actual discrepancy on their card, then digs into
// where the card came from and why they want in. Harmless subjects stay consistent and end
// up telling the truth; dangerous ones dodge, slip and give themselves away. The officer reads
// the exchange and makes the call; the assessment at the end only confirms what was said.
import { RNG } from './util.js';
import { expand, tidy } from './speech/grammar.js';
import { TONE } from './data.js';

// The opening question names what is actually wrong with the card.
function opening(spec, rng) {
  const c = spec.card, a = spec.answers || {}, d = spec.details || {};
  const cardName = `${c.first} ${c.last}`;
  const lies = spec.problems || [];
  if (lies.includes('invalidName')) return `The card says ${cardName}. You told the officer your name is ${a.name}. Which one is it?`;
  if (lies.includes('invalidDetails')) {
    if (d.details === 'height') return `This card lists a height of ${c.heightCm} centimetres. You are nowhere near that. Explain.`;
    if (d.details === 'eyes') return `The card records ${String(c.eyeName).toLowerCase()} eyes. Look at me. Those are not ${String(c.eyeName).toLowerCase()}.`;
    if (d.details === 'dob') return `You gave your date of birth as ${a.dob}. The card says ${c.dob}. People don't forget their own birthday.`;
    if (d.details === 'sex') return `This card was issued to a ${c.sex}. That isn't you, is it?`;
  }
  if (lies.includes('invalidPortrait')) return 'The photograph on this card is not you. Whose card is this?';
  if (lies.includes('forgedSeal')) return rng.pick(['The security seal on this card is forged. Where did you get it?', 'Under UV this card lights up like a cheap fake. Who made it?']);
  return 'Your card does not match you. Why?';
}

// Each motive: the lie types it fits, whether it is dangerous, and the subject's side of the
// conversation. `qa` follows the opening answer; questions are the interrogator's.
export const MOTIVES = [
  // ---- harmless -------------------------------------------------------------------------
  {
    id: 'deadBrother', lie: ['any'], verdict: "The card belonged to the subject's brother, who died on the road. The subject's own papers burned with {their} home. Story was consistent throughout.",
    open: ["[It's my brother's card|It was my brother's|The card is my brother's]. [It was my brother's.|He doesn't need it any more.|I'm sorry.]", "Because it isn't mine. [It was my brother's.|It belonged to my brother.]"],
    qa: [
      ['[Where is your brother now?|And where is your brother?|Where is he now?]', "[Dead|He's dead|Gone]. [Fever, on the road from the coast|A fever took him on the coast road]. [Four days ago|It was four days ago]. [I buried him under a marker tree by the old toll bridge|There's a marker tree by the old toll bridge. That's where he is]."],
      ['[And your own papers?|What happened to your own papers?|Where are your own papers?]', "[Burned|They burned|Gone, burned]. [Our house went up with everything in it|The house caught and took everything with it]. [That is why we were walking here in the first place|That's why we were on the road at all]."],
      ['[Why not just tell the officer the truth?|Why lie to the officer?|Why didn\'t you say so at the gate?]', "[I thought you'd turn me away without papers|Without papers I was sure you'd send me back]. [I panicked|I wasn't thinking]. [I'm sorry. I'm so sorry.|I'm sorry.|Please, I'm sorry.]"],
    ],
  },
  {
    id: 'boughtCard', lie: ['any'], verdict: 'Subject bought the card at a market for a month of food rations, knowing nothing of its origin. No links to any group. Desperate, not dangerous.',
    open: ["[I bought it|I paid for it]. [I didn't know anything about it except that it would get me in.|All I knew was it would get me through the gate.]", '[I traded for it|I bought it]. [At the market in Saltpan.|Saltpan market.]'],
    qa: [
      ['[Who sold it to you?|Who did you buy it from?|Who was the seller?]', "[A man with a cart at the Saltpan market|Some man with a cart, at Saltpan market]. [No name|He never gave a name]. [He had a box of them|He had a whole box of cards]. [I paid a month's food.|It cost me a month of food.]"],
      ['[What did he tell you about it?|What did he say about the card?]', "[Only that it would get me through the gate|Just that it would get me in]. [He didn't care who I was. Neither did I, at that point.|He didn't ask who I was, and I didn't care by then.]"],
      ['[What do you want inside?|Why do you want in so badly?]', '[To eat every day|Food, every day]. [To sleep without someone keeping watch|To sleep without taking turns on watch]. [That is all, I swear.|That\'s all. I swear it.]'],
    ],
  },
  {
    id: 'abusiveSpouse', lie: ['name', 'details'], verdict: 'Subject has used another identity since fleeing an abusive partner in Rustwater and feared being traced through the records. Genuine fear; no threat.',
    open: ["Because I can't be that person anymore. [If he finds that name, he finds me.|That name leads him straight to me.]", "[That name isn't safe|I can't use that name]. [Please. Please don't write it down.|Please, don't put it in your records.]"],
    qa: [
      ['[Who is "he"?|Who are you afraid of?|Who is looking for you?]', "[My husband. In Rustwater.|My husband, back in Rustwater.] [He... I left in the night with nothing.|I ran in the night. I took nothing.] [He has friends who check the registries.|He knows people who read the registries.]"],
      ['[How long have you used this identity?|How long have you been using this name?]', '[Two years|Two years now]. [Long enough that I answer to it in my sleep.|Long enough that it feels like mine.]'],
      ['[If we admit you, under which name?|Which name do we record, if we let you in?]', "[Whichever one he can't find|Any name he can't find]. [Please. I'll tell you everything else, I just can't be found.|I'll answer anything else. I just can't be found.]"],
    ],
  },
  {
    id: 'childCard', lie: ['details'], verdict: 'Card was issued when the subject was a child; {they} lied about {their} age to get work papers. The details were never right. Harmless.',
    open: ["[It's old|It's an old card]. [The details were wrong when they wrote them.|They were wrong from the day it was made.] [I lied to the registrar.|I lied to get it.]", "[I was a kid when I got it|I got it as a child]. [I lied so they'd let me work.|I lied so I could work.]"],
    qa: [
      ['[You lied to a registrar?|You lied to an official?]', '[I was twelve and starving|I was twelve, and hungry]. [The mill only took workers with cards.|No card, no work at the mill.] [So I said what I had to say.|So I lied.]'],
      ['[And nobody ever corrected it?|No one ever noticed?]', "[Who would?|Who'd bother?] [It's been in my boot for fifteen years.|Fifteen years it's lived in my boot.] [Nobody looked at it closely until today.|You're the first to really look.]"],
      ['[What did you do at the mill?|What work did you do?]', '[Sorted fibre. Then ran the looms.|Fibre sorting first, then the looms.] [My hands still know how.|I could still do it in my sleep.] [I could work here.|I could do that here.]'],
    ],
  },
  {
    id: 'cousinCard', lie: ['portrait'], verdict: "Subject is travelling on a cousin's card after {their} own papers were stolen two days ago. Details about the theft and the cousin were consistent.",
    open: ["[It's my cousin's|It belongs to my cousin]. [We look nothing alike, I know.|I know we don't look alike.]", "My cousin's. [Mine were stolen. Two days ago.|My own papers were stolen two days ago.]"],
    qa: [
      ['[Stolen how?|How were they stolen?|Who stole them?]', "[Bandits at the river ford|Bandits jumped me at the river ford]. [They took my pack, my boots and my papers.|Pack, boots, papers, all of it.] [Left me the cousin's card because it was sewn into my coat.|They missed my cousin's card. It was sewn into my coat.]"],
      ['[Where is your cousin?|And your cousin is where?]', "[Safe in Marrowby|In Marrowby, safe]. [She gave me her card in case anything happened.|She gave me her card, just in case.] [Well. Something happened.|And something happened.]"],
      ['[Would she vouch for you?|Can she confirm this?]', '[If you can get a message to Marrowby, yes.|Yes, if a message can reach Marrowby.] [She runs the bakery by the well.|She has the bakery by the well.] [Ask for her.|Anyone there knows her.]'],
    ],
  },
  {
    id: 'trickedSeal', lie: ['seal'], verdict: "Subject was sold a forged card by a trader and did not know it was fake. Gave {their} real name and history freely once told.",
    open: ["Forged? No... [he said it was real. He swore it was real.|he swore it was genuine.]", "[I didn't know!|I had no idea!] [A trader sold it to me as genuine.|The trader said it was real.]"],
    qa: [
      ['[What happened to your real card?|Where is your real card?]', '[Lost it in a flood|The flood took it]. [When the river took the east camp.|The river came through the east camp.] [The trader said he could replace it.|A trader offered to replace it.]'],
      ['[Did you ever suspect it was fake?|You never thought it might be fake?]', "[No.|Never.] [I can't read the little writing.|The small print means nothing to me, I can't read it.] [It looked like everyone else's to me.|It looked like anyone else's.]"],
      ['[What is your real name?|Then who are you really?]', "[I'll tell you. I'll tell you everything.|Ask me anything. I'll tell you.] [I have nothing to hide but my own stupidity.|The only thing I'm guilty of is being stupid.]"],
    ],
  },
  {
    id: 'deserter', lie: ['any'], verdict: 'Subject deserted a militia that was raiding farmsteads and took a new identity to avoid being dragged back. Ashamed, cooperative and unarmed. Not a threat.',
    open: ['[Because the old name belongs to the militia|The old name belongs to the militia]. [I ran from them.|I deserted.]', "[I took a new name when I ran|When I ran, I took a new name]. [I couldn't keep the old one.|The old one would've got me caught.]"],
    qa: [
      ['[Which militia?|What militia?|Who were you with?]', "[The Greywater Levy.|Greywater Levy.] [They called it protection.|Protection, they called it.] [We were burning farms that didn't pay.|Farms that didn't pay got burned. By us.]"],
      ['[Are they looking for you?|Will they come after you?]', "[Probably|Most likely]. [Deserters get hanged.|They hang deserters.] [That's why I changed everything I could.|So I changed everything I could.]"],
      ['[Why should we believe you left them?|How do we know you aren\'t still one of them?]', "[Because I'm here, alone, with nothing.|Look at me. Alone, with nothing.] [If I were still one of them, I'd have forty men behind me.|If I were still with them, there'd be forty men behind me.]"],
    ],
  },
  {
    id: 'orphanName', lie: ['name'], verdict: "Subject grew up in a camp orphanage and has gone by two names all {their} life. The card uses the orphanage's name for {them}. No deception intended.",
    open: ["[Both. Neither.|Both of them. Neither.] [The card has the name the orphanage gave me.|The card has my orphanage name.]", "[The card is the camp's name for me|That's the name the camp gave me]. [I've never used it.|I never answer to it.]"],
    qa: [
      ['[Which camp?|What camp was that?]', '[Stillwater Camp.|Stillwater.] [The sisters named all the foundlings after saints and seasons.|The sisters named us foundlings after saints and seasons.]'],
      ['[Then where does the other name come from?|And the name you gave the officer?]', '[From my mother|My mother gave it to me]. [It was written on a scrap of cloth they found with me.|They found it on a scrap of cloth with me.] [It is the only thing of hers I have.|It\'s all I have of her.]'],
      ['[Why not register under that one?|Why not put that name on your card?]', '[Nobody ever asked which name I wanted.|No one ever asked me which one I wanted.] [You are the first.|You\'re the first.]'],
    ],
  },
  // ---- dangerous ------------------------------------------------------------------------
  {
    id: 'scout', danger: true, lie: ['any'], verdict: "Subject eventually admitted to scouting the Haven's defences for the Ash Kings raider band. Map sketches were found sewn into the lining of {their} clothing.",
    open: ["[Does it matter?|Why does it matter?] [I'm here now.|I'm here, aren't I?]", "[Cards get mixed up. It happens.|Cards get mixed up. Happens all the time.]"],
    qa: [
      ['[How many people travelled with you?|Who came with you?|Did you travel alone?]', "[Nobody. I came alone.|Alone. Just me.] [Say, how many guards do you keep on the walls at night, anyway?|So how many guards do you keep on the wall at night?]"],
      ['[Why do you ask about the guards?|Why do you want to know about the guards?]', "[Just making conversation.|Only making conversation.] [You're very jumpy in here.|Jumpy lot, aren't you?]"],
      ['[What are the marks sewn into your coat lining?|What is sewn into your coat lining?]', "[...Patches. Nothing.|...Patches. Just patches.] [You've got no right to cut up my coat.|Who said you could cut up my coat?]"],
    ],
  },
  {
    id: 'wanted', danger: true, lie: ['name', 'portrait', 'any'], verdict: "Subject's real identity matches a wanted notice for three killings in Copperline. Subject became violent during questioning.",
    open: ["[I don't have to tell you anything.|I don't owe you anything.]", '[Because the other name has a price on it. Happy?|The other name has a price on it. Satisfied?]'],
    qa: [
      ['[What happened in Copperline?|Tell me about Copperline.]', "[Who said anything about Copperline?|Copperline? Who said Copperline?] [I've never been there.|Never been.]"],
      ['[The notice has your face on it.|Your face is on the wanted notice.]', '[Lots of people have faces like mine.|Plenty of people look like me.] [Get that thing out of my face.|Now get that out of my face.]'],
      ['[Three people died there.|Three people were killed in Copperline.]', "[They had it coming. All three of them.|All three had it coming.] [And I'm not saying another word.|That's all you get.]"],
    ],
  },
  {
    id: 'saboteur', danger: true, lie: ['any'], verdict: "Subject refused to explain the false identity and kept asking about the Haven's water supply and generator access. Linked to the Pale Reach cult, who seek to 'cleanse' the Haven.",
    open: ['[A name is a mask the world gives you. I chose a better one.|Names are masks. I chose a better one.]', '[The card is not important.|The card does not matter.] What happens inside is.'],
    qa: [
      ['[What do you want inside?|Why do you want to enter?]', '[To help.|To help you.] [To bring the Haven back to purity.|To make the Haven pure again.] [Where does your water come from, by the way?|Tell me, where does your water come from?]'],
      ['[Why does the water matter to you?|Why ask about the water?]', "[Everything flows from the water.|All things flow from the water.] [The Pale Reach teaches that.|So the Pale Reach teaches.] [Surely you've heard of us.|You must have heard of us.]"],
      ['[What would you do inside?|And once inside?]', "[What must be done.|Only what must be done.] [The Haven is sick. Sickness is cleansed.|The Haven is sick, and sickness is cleansed.] [That is all I'll say.|I have said enough.]"],
    ],
  },
  {
    id: 'smuggler', danger: true, lie: ['any'], verdict: 'Subject confessed to being sent by smugglers to set up a contraband route through this checkpoint, and named a contact already inside.',
    open: ['[Business reasons.|Business.]', "[Let's say my employer prefers I travel quietly.|My employer likes me to travel quietly.]"],
    qa: [
      ['[Who is your employer?|Who do you work for?]', "[People who could make your life a lot easier, officer.|People who could make things very easy for you, officer.] [A lot easier. Think about it.|Think it over.]"],
      ['[Are you offering a bribe?|Is that a bribe?]', "[I'm offering an arrangement.|Call it an arrangement.] [A box goes through now and then, you look the other way, everyone eats well.|Now and then a box goes through, you don't look, and we all eat well.]"],
      ['[Who were you meeting inside?|Who is your contact inside?]', "[...A friend. Works the stores.|...Someone in the stores.] [I won't give a name. Not for free, anyway.|No names. Not for free.]"],
    ],
  },
  {
    id: 'raiderNotes', danger: true, lie: ['any'], verdict: "Story collapsed under questioning. Subject was carrying coded notes and contact names for a raider network and changed {their} account three times.",
    open: ["[I'm a trader. Traders use a lot of names.|Trader. We go by a lot of names.]", "[It's an old card. Old cards get things wrong.|Old card. They get things wrong.]"],
    qa: [
      ['[What do you trade?|What are you trading?]', '[Salt. No — cloth. Salt and cloth.|Cloth. And salt. Salt and cloth.] [Whatever people need.|This and that.]'],
      ['[Where did you come from today?|Which way did you come?]', "[From the coast. No, from the hills, I mean.|The hills. No, the coast, I mean.] [I came over the hills from the coast.|Coast, then over the hills.]"],
      ['[What are the names and numbers in your notebook?|Explain the names and numbers in your notebook.]', "[Customers. Debts. It's a ledger.|It's a ledger. Customers and debts.] [You wouldn't understand it. Give it back.|Give it back. It's none of your business.]"],
    ],
  },
  {
    id: 'infiltrator', danger: true, lie: ['seal'], verdict: "Subject's card was forged by the same workshop as cards seized from raiders last season. Subject knew details of the Haven's layout no newcomer should know.",
    open: ['[The seal? Must have rubbed off.|The seal? It must have worn off.]', "[It's a perfectly good card.|There's nothing wrong with that card.] [Your lamp is broken.|Check your lamp.]"],
    qa: [
      ['[Have you been to the Haven before?|Ever been inside the Haven?]', "[Never. First time.|No, never.] [Is the canteen still by the east gate? I mean, I heard there was a canteen.|The canteen's by the east gate, right? Or so I heard.]"],
      ['[How do you know where the canteen is?|Who told you where the canteen is?]', "[Everybody knows that.|Everyone knows.] [It's common knowledge. People talk on the road.|People talk on the road.]"],
      ['[Who made this card?|Where was this card made?]', "[You'll have to ask the card.|Ask the card.] [I've said all I'm going to say.|I'm done talking.]"],
    ],
  },
];

const LIE_KEY = { invalidName: 'name', invalidDetails: 'details', invalidPortrait: 'portrait', forgedSeal: 'seal' };

// pick a motive that fits the subject's lie (used when generating a visitor)
export function pickMotive(rng, problems, dangerous) {
  const lie = LIE_KEY[problems.find((p) => LIE_KEY[p])] || 'any';
  const fits = MOTIVES.filter((m) => !!m.danger === dangerous && (m.lie.includes('any') || m.lie.includes(lie)));
  return rng.pick(fits.length ? fits : MOTIVES.filter((m) => !!m.danger === dangerous));
}

// The whole exchange for one subject: [{ q, a, tell }], plus the verdict text.
export function interrogationScript(spec) {
  const I = spec.interrogation || {};
  const rng = new RNG(((spec.seed || 1) ^ 0x1d7e) >>> 0);
  const m = MOTIVES.find((x) => x.id === I.kind);
  // the story is fixed by the motive; the words are the subject's own (fixed per subject, so a
  // reopened record reads the same)
  const say = (t) => tidy(expand(t, {}, {}, () => rng.next()));
  const tone = TONE[spec.personality] || 'shy';
  const lead = I.dangerous ? '' : rng.chance(0.5) ? rng.pick({ shy: ['I... ', 'Please... ', 'Um. '], bold: ['Okay, okay. ', 'Alright. ', 'Fine, look. '], gruff: ['Fine. ', 'Look. ', 'Hm. '] }[tone]) : '';
  const qa = [];
  qa.push({ q: opening(spec, rng), a: lead + (m ? say(rng.pick(m.open)) : (I.dangerous ? "I don't have to tell you anything." : 'I... I can explain. Please, just listen.')) });
  if (m) for (const [q, a] of m.qa) qa.push({ q: say(q), a: say(a) });
  else {
    // a subject from an older save: the generic exchange, then their account
    qa.push({ q: 'Who gave you this identity?', a: I.dangerous ? 'You have no idea who you are dealing with.' : 'I had no choice.' });
    qa.push({ q: 'What do you want inside the Haven?', a: I.dangerous ? '...' : 'Somewhere safe. That is all.' });
  }
  return { qa, verdict: m?.verdict || I.motive || '' };
}
