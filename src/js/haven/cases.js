// What the officer's mistakes at the gate turn into inside the Haven, day by day:
// untreated infections that worsen and spread, and cases to investigate (smuggling, a false identity,
// someone violent). Clues come from talking to residents and from things found lying around;
// the officer accuses whoever they think did it.
import { RNG, sexed } from '../util.js';
import { OBJECTS } from '../objects.js';
import { toneOf } from './talk.js';
import { jailDaily } from './jail.js';
import { advanceLives } from '../speech/threads.js';
import { fresh } from '../speech/fresh.js';

// contraband goes by its own name everywhere (the case, the rumours, the news)
export const thingName = (type) => (OBJECTS[type]?.label || type || 'something').replace(/\s*\(.*?\)\s*/g, ' ').trim().toLowerCase();
const thingsOf = (types) => { const n = [...new Set(types.map(thingName))]; return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0] || 'something'; };
export const caseThing = (c) => cleanThing(c);
const cleanThing = (c) => (c.thing || 'contraband').replace(/\s*\(.*?\)\s*/g, ' ').trim();
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
// short name of a case ("the unmarked pills smuggling") and its headline
export const caseTitle = (c) => c.kind === 'smuggling' ? `${cleanThing(c)} smuggling` : { impostor: 'false papers', violence: 'attacks' }[c.kind];
export const caseHead = (c) => c.kind === 'smuggling' ? `${cap(cleanThing(c))} smuggled into the Haven` : { impostor: 'A resident with false papers', violence: 'Someone is attacking residents' }[c.kind];
export const caseCrime = (c) => c.kind === 'smuggling' ? `smuggling ${cleanThing(c)}` : { impostor: 'living under false papers', violence: 'the attacks' }[c.kind];
const BOUNTY = { smuggling: 45, impostor: 35, violence: 60 };

const nameOf = (r) => `${r.spec.card.first} ${r.spec.card.last}`;
const alive = (r, day) => !r.gone && !(r.away && r.away > day);

// what other people could notice about someone (each clue reveals one)
function descriptors(r) {
  const s = r.spec, L = s.look || {}, out = [];
  out.push(s.sex === 'male' ? 'a man' : 'a woman');
  if (L.hairName) out.push(`${L.hairName.toLowerCase()} hair`);
  if (L.eyeName) out.push(`${L.eyeName.toLowerCase()} eyes`);
  const h = s.heightCm || 170;
  if (h >= 178) out.push('tall'); else if (h <= 160) out.push('short');
  if (s.age === 'old') out.push('older'); else out.push('young');
  const origin = s.identity?.origin || s.card?.origin;
  if (origin) out.push(`came in from ${origin}`);
  out.push(`came through the gate on day ${r.day}`);
  out.push({ shy: sexed('quiet, keeps to {themself}', r.spec.sex), bold: 'loud, always talking', gruff: 'surly, short-tempered' }[toneOf(r)]);
  return out;
}

export function openCase(game, kind, r, day, extra = {}) {
  if (game.cases.some((c) => c.suspect === r.id && c.kind === kind && c.status === 'open')) return null;
  const rng = new RNG((r.spec.seed ^ (kind.length * 7907) ^ day) >>> 0);
  const d = descriptors(r);
  // the sex is usually the first thing anyone mentions; the rest in any order
  const order = [d[0], ...rng.shuffle(d.slice(1))];
  const c = { id: `${kind}-${r.id}-${day}`, kind, suspect: r.id, opened: day, status: 'open', desc: order, clues: [], need: 2, wrong: 0, escalated: 0, ...extra };
  game.cases.push(c);
  return c;
}

const news = (game, day, text, kind = '') => game.havenNews.push({ day, text, kind });

// run the Haven forward to `toDay`, one day at a time; returns nothing (news goes to game.havenNews)
export function advanceHaven(game, toDay) {
  game.cases ||= []; game.havenNews ||= [];
  const R = game.residents;
  const from = game.havenDay ?? Math.min(...R.map((r) => r.day), toDay);
  for (let day = from + 1; day <= toDay; day++) {
    const rng = new RNG((day * 2246822519) >>> 0);
    // everyone's own stories move on a step (speech/threads.js)
    try { advanceLives(game, day, new RNG((day * 3266489917) >>> 0)); } catch (e) { console.warn('lives', e); }
    // the holding cells, and those let out of them
    try { jailDaily(game, day, new RNG((day * 1181783497) >>> 0)); } catch (e) { console.warn('cells', e); }
    for (const r of R) {
      if (r.gone) continue;
      // back from the clinic, cured
      if (r.away && r.away === day) {
        r.flags.infected = false; r.sev = 0; r.away = null; r.treated = true;
        news(game, day, `${nameOf(r)} is back from the Haven clinic, cured.`, 'ok');
      }
      if (!alive(r, day)) continue;
      const since = day - r.day;
      // an untreated infection gets worse, spreads, and can kill
      if (r.flags.infected) {
        r.sev = (r.sev || 0) + 1;
        if (r.sev === 2) news(game, day, `${nameOf(r)} has been seen coughing in the Canteen.`);
        if (r.sev === 4 || (r.sev > 4 && r.sev % 3 === 0)) {
          const pool = R.filter((o) => o !== r && alive(o, day) && !o.flags.infected);
          if (pool.length) {
            const v = rng.pick(pool);
            v.flags.infected = true; v.sev = 0; v.caughtFrom = r.id;
            if (!v.memories.includes('caught')) v.memories.push('caught');
            news(game, day, `${nameOf(v)} has fallen ill with the same sickness as ${nameOf(r)}. It's spreading.`, 'bad');
          }
        }
        if (r.sev >= 8) {
          r.gone = 'died'; r.goneDay = day;
          game.credits -= 25;
          news(game, day, `${nameOf(r)} died of an illness ${sexed('{they}', r.spec.sex)} carried in through your gate. The Council fined you 25 cr.`, 'bad');
          continue;
        }
      }
      // trouble from the people let in with something to hide
      if (r.flags.dangerous && since >= 2 && !r.spared) {
        const pool = R.filter((o) => o !== r && alive(o, day));
        if (pool.length && openCaseOnce(game, 'violence', r, day)) {
          const v = rng.pick(pool);
          v.hurt = day; if (!v.memories.includes('attacked')) v.memories.push('attacked');
          game.cases.at(-1).victim = v.id;
          news(game, day, `${nameOf(v)} was attacked near the Canteen last night. Nobody saw who did it clearly.`, 'bad');
        }
      }
      if (r.flags.contraband?.length && since >= 2 && !r.spared && openCaseOnce(game, 'smuggling', r, day, { thing: thingsOf(r.flags.contraband), things: [...r.flags.contraband] })) {
        news(game, day, `The Watch found ${game.cases.at(-1).thing} changing hands in the Haven. Someone brought it in past the gate.`, 'bad');
      }
      // a smuggler let off with one more chance: the sincere hand it all in, the manipulators start again
      if (r.chance && !r.chance.settled && day >= r.chance.day + 2) {
        r.chance.settled = day;
        const prev = game.cases.filter((c) => c.suspect === r.id && c.kind === 'smuggling').at(-1);
        if (r.chance.genuine) news(game, day, `${nameOf(r)} quietly handed the last of the ${prev ? cleanThing(prev) : 'contraband'} over to the Watch. Kept ${sexed('{their}', r.spec.sex)} word.`, 'ok');
        else if (r.flags.contraband?.length) {
          const c = openCase(game, 'smuggling', r, day, { thing: thingsOf(r.flags.contraband), things: [...r.flags.contraband], relapse: true });
          if (c) {
            c.desc = [`${nameOf(r)}, again`, ...c.desc]; c.clues = [c.desc[0]]; c.need = 1;
            news(game, day, `The Watch caught ${c.thing} changing hands again. ${nameOf(r)} didn't keep ${sexed('{their}', r.spec.sex)} word.`, 'bad');
          }
        }
      }
      if (r.flags.falseId && since >= 3 && !r.spared && openCaseOnce(game, 'impostor', r, day)) {
        news(game, day, `A records clerk found papers that don't add up: someone admitted recently isn't who they claimed to be.`);
      }
    }
    // open cases that drag on get worse
    for (const c of game.cases) {
      if (c.status !== 'open') continue;
      const s = R.find((r) => r.id === c.suspect);
      if (!s || s.gone) { c.status = 'closed'; continue; }
      const age = day - c.opened;
      if (c.kind === 'violence' && age === 6 && !c.escalated) {
        c.escalated = 1;
        const pool = R.filter((o) => o !== s && alive(o, day));
        if (pool.length) {
          const v = rng.pick(pool);
          v.gone = 'left'; v.goneDay = day;
          game.credits -= 20;
          news(game, day, `${nameOf(v)} was attacked again and has left the Haven for good. The Council fined you 20 cr: the attacker came through your gate.`, 'bad');
        }
      }
      if (c.kind === 'violence' && age >= 12) { c.status = 'failed'; s.gone = 'fled'; s.goneDay = day; news(game, day, `The attacks stopped. Whoever did it has slipped out of the Haven.`); }
      if (c.kind === 'smuggling' && age >= 9) { c.status = 'failed'; game.credits -= 15; news(game, day, `The ${cleanThing(c)} trade went quiet before anyone was caught. The Council fined you 15 cr.`, 'bad'); }
      if (c.kind === 'impostor' && age >= 10) { c.status = 'failed'; news(game, day, `The records office gave up on the mismatched papers.`); }
    }
  }
  game.havenDay = Math.max(game.havenDay ?? 0, toDay);
}
function openCaseOnce(game, kind, r, day, extra) {
  if (game.cases.some((c) => c.suspect === r.id && c.kind === kind)) return false;
  return !!openCase(game, kind, r, day, extra);
}

// will they mean it if they beg? fixed per person, leaning on personality
const MANIPULATIVE = { proud: 0.6, chatty: 0.55, suspicious: 0.55, cheerful: 0.45, friendly: 0.4, polite: 0.4, coward: 0.4, calm: 0.35, grumpy: 0.35, stoic: 0.25, nervous: 0.25, weary: 0.2, shy: 0.2, hothead: 0.2, energetic: 0.3, drunk: 0.45, flirt: 0.6, competitive: 0.5, tsundere: 0.25 };
export function sincerityOf(r) {
  const rng = new RNG(((r.spec.seed || 1) * 2654435761 ^ 0x51ce) >>> 0);
  return rng.float(0, 1) >= (MANIPULATIVE[r.spec.personality] ?? 0.4);
}

// hard evidence found in a resident's room: opens the case if it isn't open yet and makes it stick
export function evidenceFound(game, r, kind, day, what) {
  game.cases ||= []; game.havenNews ||= [];
  let c = game.cases.find((x) => x.suspect === r.id && x.kind === kind && x.status === 'open');
  if (!c) {
    const extra = kind === 'smuggling' ? { thing: thingsOf(r.flags.contraband || []), things: [...(r.flags.contraband || [])] } : {};
    c = openCase(game, kind, r, day, extra);
    if (!c) return null;
    news(game, day, kind === 'smuggling' ? `You found ${c.thing} hidden in a resident's room.` : kind === 'impostor' ? 'You found papers that don\'t match a resident\'s ID.' : 'You found a bloodied blade hidden in a resident\'s room.', 'bad');
  }
  (c.notes ||= []).includes(what) || c.notes.push(what);
  c.direct = true;
  while (c.clues.length < Math.min(c.need, c.desc.length)) nextClue(c);
  c.need = Math.min(c.need, c.clues.length);
  return c;
}

export const openCases = (game) => (game.cases || []).filter((c) => c.status === 'open');

// a clue: the next thing nobody had mentioned yet about the suspect
export function nextClue(c) {
  if (c.clues.length >= c.desc.length) return null;
  const d = c.desc[c.clues.length];
  c.clues.push(d);
  return d;
}

const pick = fresh; // the line heard least recently (speech/fresh.js)
const RUMOUR = {
  smuggling: ["I've seen someone selling things out back. {Thing}, that sort of thing. {d}, I think.", "Don't tell anyone I said so, but the one moving {thing} around... {d}.", "Someone offered me {thing} behind the Canteen. {d}.", "There's {thing} going round the Haven. The one selling it? {d}."],
  impostor: ["Someone here answered to a different name once. {d}, if I remember right.", "I overheard someone get their own name wrong. {d}."],
  violence: ["I saw someone running from the Canteen the night of the attack. {d}.", "Whoever hurt {victim}... I caught a glimpse. {d}."],
};
const NOTHING = {
  shy: ["I... don't really hear much. Sorry.", "People don't tell me things."],
  bold: ["Nothing juicy, sadly!", "Quiet week, honestly."],
  gruff: ["Nothing.", "I mind my own business."],
};
const DEFLECT = {
  shy: ["W-why are you asking me?", "I don't know anything! I mean... no."],
  bold: ["Me? Ha! Why would I know anything?", "You're asking the wrong person, officer."],
  gruff: ["Why are you asking me.", "Don't look at me."],
};
export function rumourLine(c, d, game) {
  const victim = c.victim ? game.residents.find((r) => r.id === c.victim) : null;
  const t = pick(RUMOUR[c.kind]).replace('{Thing}', cap(cleanThing(c))).replace('{thing}', cleanThing(c)).replace('{victim}', victim ? victim.spec.card.first : 'them');
  return t.replace('{d}', d.charAt(0).toUpperCase() + d.slice(1));
}
export const nothingLine = (r) => pick(NOTHING[toneOf(r)]);
export const deflectLine = (r) => pick(DEFLECT[toneOf(r)]);

// what someone says when accused
export const ACCUSE = {
  wrong: { shy: ["What? No! I would never... how could you think that?", "That wasn't me! Please..."], bold: ["Excuse me?! You've got the wrong person.", "Wow. I thought you were better than that."], gruff: ["You're wrong. And I won't forget this.", "Get out of my face."] },
  deny: { shy: ["I-I don't know what you're talking about.", "You can't prove anything..."], bold: ["Prove it.", "That's a big accusation with nothing behind it."], gruff: ["Prove it.", "Talk's cheap, officer."] },
  confess: {
    smuggling: ["...Fine. Yes. I brought them in. People need things and the market doesn't have them.", "Alright! Alright. It was me. I needed the money."],
    impostor: ["...My real name isn't on that card. The person I was out there... I couldn't be them anymore.", "You're right. The papers aren't mine. I took them from someone who didn't need them anymore."],
    violence: ["...They had it coming. You don't know what it was like out there.", "I didn't mean to hurt anyone that badly. Something in me just... goes."],
  },
};
export const SPARE_ASK = { smuggling: 'Keep it quiet and make {them} stop', impostor: 'Keep {their} secret', violence: 'Let it go, on {their} word' };
export const BOUNTIES = BOUNTY;

// people with untreated illness show it
export const SICK = ["*cough* I'm fine. It's nothing.", "I've had a fever for days... I keep thinking it'll pass.", "It hurts to breathe sometimes. Don't worry about it.", "*shivers* Is it cold out, or is it me?"];
