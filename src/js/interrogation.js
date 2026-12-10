// Interrogation scripts. Every subject with a false identity has a story (a motive), and the
// questioning follows it: it opens on the actual discrepancy on their card, then digs into
// where the card came from and why they want in. Harmless subjects stay consistent and end
// up telling the truth; dangerous ones dodge, slip and give themselves away. The officer reads
// the exchange and makes the call; the assessment at the end only confirms what was said.
import { RNG } from './util.js';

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
    open: ["It's my brother's card. It was my brother's.", "Because it isn't mine. It was my brother's."],
    qa: [
      ['Where is your brother now?', "Dead. Fever, on the road from the coast. Four days ago. I buried him under a marker tree by the old toll bridge."],
      ['And your own papers?', 'Burned. Our house went up with everything in it. That is why we were walking here in the first place.'],
      ['Why not just tell the officer the truth?', "I thought you'd turn me away without papers. I panicked. I'm sorry. I'm so sorry."],
    ],
  },
  {
    id: 'boughtCard', lie: ['any'], verdict: 'Subject bought the card at a market for a month of food rations, knowing nothing of its origin. No links to any group. Desperate, not dangerous.',
    open: ["I bought it. I didn't know anything about it except that it would get me in.", 'I traded for it. At the market in Saltpan.'],
    qa: [
      ['Who sold it to you?', "A man with a cart at the Saltpan market. No name. He had a box of them. I paid a month's food."],
      ['What did he tell you about it?', "Only that it would get me through the gate. He didn't care who I was. Neither did I, at that point."],
      ['What do you want inside?', 'To eat every day. To sleep without someone keeping watch. That is all, I swear.'],
    ],
  },
  {
    id: 'abusiveSpouse', lie: ['name', 'details'], verdict: 'Subject has used another identity since fleeing an abusive partner in Rustwater and feared being traced through the records. Genuine fear; no threat.',
    open: ["Because I can't be that person anymore. If he finds that name, he finds me.", "That name isn't safe. Please. Please don't write it down."],
    qa: [
      ['Who is "he"?', 'My husband. In Rustwater. He... I left in the night with nothing. He has friends who check the registries.'],
      ['How long have you used this identity?', 'Two years. Long enough that I answer to it in my sleep.'],
      ['If we admit you, under which name?', "Whichever one he can't find. Please. I'll tell you everything else, I just can't be found."],
    ],
  },
  {
    id: 'childCard', lie: ['details'], verdict: 'Card was issued when the subject was a child; {they} lied about {their} age to get work papers. The details were never right. Harmless.',
    open: ["It's old. The details were wrong when they wrote them. I lied to the registrar.", "I was a kid when I got it. I lied so they'd let me work."],
    qa: [
      ['You lied to a registrar?', 'I was twelve and starving. The mill only took workers with cards. So I said what I had to say.'],
      ['And nobody ever corrected it?', "Who would? It's been in my boot for fifteen years. Nobody looked at it closely until today."],
      ['What did you do at the mill?', 'Sorted fibre. Then ran the looms. My hands still know how. I could work here.'],
    ],
  },
  {
    id: 'cousinCard', lie: ['portrait'], verdict: "Subject is travelling on a cousin's card after {their} own papers were stolen two days ago. Details about the theft and the cousin were consistent.",
    open: ["It's my cousin's. We look nothing alike, I know.", "My cousin's. Mine were stolen. Two days ago."],
    qa: [
      ['Stolen how?', 'Bandits at the river ford. They took my pack, my boots and my papers. Left me the cousin\'s card because it was sewn into my coat.'],
      ['Where is your cousin?', "Safe in Marrowby. She gave me her card in case anything happened. Well. Something happened."],
      ['Would she vouch for you?', 'If you can get a message to Marrowby, yes. She runs the bakery by the well. Ask for her.'],
    ],
  },
  {
    id: 'trickedSeal', lie: ['seal'], verdict: "Subject was sold a forged card by a trader and did not know it was fake. Gave {their} real name and history freely once told.",
    open: ["Forged? No... he said it was real. He swore it was real.", "I didn't know! A trader sold it to me as genuine."],
    qa: [
      ['What happened to your real card?', 'Lost it in a flood. When the river took the east camp. The trader said he could replace it.'],
      ['Did you ever suspect it was fake?', "No. I can't read the little writing. It looked like everyone else's to me."],
      ['What is your real name?', "I'll tell you. I'll tell you everything. I have nothing to hide but my own stupidity."],
    ],
  },
  {
    id: 'deserter', lie: ['any'], verdict: 'Subject deserted a militia that was raiding farmsteads and took a new identity to avoid being dragged back. Ashamed, cooperative and unarmed. Not a threat.',
    open: ['Because the old name belongs to the militia. I ran from them.', "I took a new name when I ran. I couldn't keep the old one."],
    qa: [
      ['Which militia?', "The Greywater Levy. They called it protection. We were burning farms that didn't pay."],
      ['Are they looking for you?', "Probably. Deserters get hanged. That's why I changed everything I could."],
      ['Why should we believe you left them?', "Because I'm here, alone, with nothing. If I were still one of them, I'd have forty men behind me."],
    ],
  },
  {
    id: 'orphanName', lie: ['name'], verdict: "Subject grew up in a camp orphanage and has gone by two names all {their} life. The card uses the orphanage's name for {them}. No deception intended.",
    open: ["Both. Neither. The card has the name the orphanage gave me.", "The card is the camp's name for me. I've never used it."],
    qa: [
      ['Which camp?', "Stillwater Camp. The sisters named all the foundlings after saints and seasons."],
      ['Then where does the other name come from?', 'From my mother. It was written on a scrap of cloth they found with me. It is the only thing of hers I have.'],
      ['Why not register under that one?', 'Nobody ever asked which name I wanted. You are the first.'],
    ],
  },
  // ---- dangerous ------------------------------------------------------------------------
  {
    id: 'scout', danger: true, lie: ['any'], verdict: "Subject eventually admitted to scouting the Haven's defences for the Ash Kings raider band. Map sketches were found sewn into the lining of {their} clothing.",
    open: ["Does it matter? I'm here now.", "Cards get mixed up. It happens."],
    qa: [
      ['How many people travelled with you?', "Nobody. I came alone. ...How many guards do you keep on the walls at night, anyway?"],
      ['Why do you ask about the guards?', "Just making conversation. You're very jumpy in here."],
      ['What are the marks sewn into your coat lining?', "...Patches. Nothing. You've got no right to cut up my coat."],
    ],
  },
  {
    id: 'wanted', danger: true, lie: ['name', 'portrait', 'any'], verdict: "Subject's real identity matches a wanted notice for three killings in Copperline. Subject became violent during questioning.",
    open: ["I don't have to tell you anything.", 'Because the other name has a price on it. Happy?'],
    qa: [
      ['What happened in Copperline?', "Who said anything about Copperline? I've never been there."],
      ['The notice has your face on it.', 'Lots of people have faces like mine. ...Get that thing out of my face.'],
      ['Three people died there.', "They had it coming. All three of them. And I'm not saying another word."],
    ],
  },
  {
    id: 'saboteur', danger: true, lie: ['any'], verdict: "Subject refused to explain the false identity and kept asking about the Haven's water supply and generator access. Linked to the Pale Reach cult, who seek to 'cleanse' the Haven.",
    open: ['A name is a mask the world gives you. I chose a better one.', 'The card is not important. What happens inside is.'],
    qa: [
      ['What do you want inside?', 'To help. To bring the Haven back to purity. Where does your water come from, by the way?'],
      ['Why does the water matter to you?', "Everything flows from the water. The Pale Reach teaches that. Surely you've heard of us."],
      ['What would you do inside?', "What must be done. The Haven is sick. Sickness is cleansed. That is all I'll say."],
    ],
  },
  {
    id: 'smuggler', danger: true, lie: ['any'], verdict: 'Subject confessed to being sent by smugglers to set up a contraband route through this checkpoint, and named a contact already inside.',
    open: ['Business reasons.', 'Let\'s say my employer prefers I travel quietly.'],
    qa: [
      ['Who is your employer?', "People who could make your life a lot easier, officer. A lot easier. Think about it."],
      ['Are you offering a bribe?', "I'm offering an arrangement. A box goes through now and then, you look the other way, everyone eats well."],
      ['Who were you meeting inside?', "...A friend. Works the stores. I won't give a name. Not for free, anyway."],
    ],
  },
  {
    id: 'raiderNotes', danger: true, lie: ['any'], verdict: "Story collapsed under questioning. Subject was carrying coded notes and contact names for a raider network and changed {their} account three times.",
    open: ["I'm a trader. Traders use a lot of names.", "It's an old card. Old cards get things wrong."],
    qa: [
      ['What do you trade?', 'Salt. No — cloth. Salt and cloth. Whatever people need.'],
      ['Where did you come from today?', "From the coast. ...From the hills, I mean. I came over the hills from the coast."],
      ['What are the names and numbers in your notebook?', "Customers. Debts. It's a ledger. You wouldn't understand it. Give it back."],
    ],
  },
  {
    id: 'infiltrator', danger: true, lie: ['seal'], verdict: "Subject's card was forged by the same workshop as cards seized from raiders last season. Subject knew details of the Haven's layout no newcomer should know.",
    open: ['The seal? Must have rubbed off.', "It's a perfectly good card. Your lamp is broken."],
    qa: [
      ['Have you been to the Haven before?', "Never. First time. Is the canteen still by the east gate? ...I heard there was a canteen."],
      ['How do you know where the canteen is?', "Everybody knows that. It's common knowledge. People talk on the road."],
      ['Who made this card?', "You'll have to ask the card. I've said all I'm going to say."],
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
  const qa = [];
  qa.push({ q: opening(spec, rng), a: m ? rng.pick(m.open) : (I.dangerous ? "I don't have to tell you anything." : 'I... I can explain. Please, just listen.') });
  if (m) for (const [q, a] of m.qa) qa.push({ q, a });
  else {
    // a subject from an older save: the generic exchange, then their account
    qa.push({ q: 'Who gave you this identity?', a: I.dangerous ? 'You have no idea who you are dealing with.' : 'I had no choice.' });
    qa.push({ q: 'What do you want inside the Haven?', a: I.dangerous ? '...' : 'Somewhere safe. That is all.' });
  }
  return { qa, verdict: m?.verdict || I.motive || '' };
}
