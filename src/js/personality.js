// Visitor personalities. Every visitor gets one (premade characters choose theirs); it shapes
// their starting attitude, how they react, what they say, how they stand and fidget, and how
// they move in and out of beds, tanks and the bath.
//   favor    starting attitude toward the officer       nervous  baseline nervousness (0..1)
//   styles   preferred ways of holding the arms          gesture  how much they gesture when talking
//   expects  chance they know the stripping procedure   shy      embarrassment multiplier
//   chatter  how often they talk while waiting (0..1)   rate / pitch  speech speed and pitch multipliers
//   idle     extra weight for idle gestures              pace     how briskly they move (0.7..1.3)
export const PERSONALITIES = {
  friendly: { label: 'Friendly — warm, chatty, gives you the benefit of the doubt', favor: 25, nervous: 0.1, styles: ['relaxed', 'clasped', 'relaxed'], gesture: 0.85, expects: 0.45, shy: 0.8, chatter: 0.6, rate: 1.05, pitch: 1.03, idle: { wave: 1.5, glance: 2, stretch: 1 }, pace: 1.05 },
  calm: { label: 'Calm — patient and composed', favor: 8, nervous: 0, styles: ['relaxed', 'behind', 'clasped'], gesture: 0.4, expects: 0.6, shy: 0.7, chatter: 0.25, rate: 0.95, pitch: 1, idle: { lookAround: 1, sigh: 1 }, pace: 0.95 },
  shy: { label: 'Shy — quiet, easily embarrassed', favor: 5, nervous: 0.55, styles: ['modest', 'clasped', 'hug'], gesture: 0.25, expects: 0.15, shy: 1.6, chatter: 0.1, rate: 0.92, pitch: 1.04, idle: { lookDown: 4, smoothHair: 2, touchFace: 1 }, pace: 0.85 },
  nervous: { label: 'Nervous — fidgety, on edge', favor: 0, nervous: 0.85, styles: ['clasped', 'hug', 'modest'], gesture: 0.6, expects: 0.25, shy: 1.2, chatter: 0.45, rate: 1.15, pitch: 1.05, idle: { checkNails: 2, rubArm: 2, lookAround: 3, footTap: 2, rubNeck: 2 }, pace: 1.1 },
  proud: { label: 'Proud — confident, dislikes being ordered around', favor: -10, nervous: 0.05, styles: ['hipHand', 'behind', 'crossed'], gesture: 0.7, expects: 0.55, shy: 0.6, chatter: 0.3, rate: 1, pitch: 0.98, idle: { eyeRoll: 2, stretch: 1.5, smoothHair: 1 }, pace: 1.05 },
  grumpy: { label: 'Grumpy — impatient, starts out annoyed', favor: -25, nervous: 0.1, styles: ['crossed', 'hipHand', 'crossed'], gesture: 0.5, expects: 0.4, shy: 0.8, chatter: 0.35, rate: 1.02, pitch: 0.96, idle: { sigh: 3, eyeRoll: 2, footTap: 2 }, pace: 1.1 },
  chatty: { label: 'Chatty — talks constantly, overshares', favor: 15, nervous: 0.2, styles: ['relaxed', 'hipHand', 'clasped'], gesture: 0.95, expects: 0.35, shy: 0.9, chatter: 0.9, rate: 1.12, pitch: 1.04, idle: { wave: 1, tapChin: 1, glance: 3 }, pace: 1.05 },
  weary: { label: 'Weary — exhausted from the road', favor: 5, nervous: 0.15, styles: ['hug', 'relaxed', 'behind'], gesture: 0.2, expects: 0.5, shy: 0.7, chatter: 0.2, rate: 0.86, pitch: 0.95, idle: { sigh: 3, rubNeck: 2, stretch: 1, lookDown: 2 }, pace: 0.78 },
  stoic: { label: 'Stoic — says little, shows less', favor: 0, nervous: 0, styles: ['behind', 'relaxed', 'behind'], gesture: 0.1, expects: 0.65, shy: 0.4, chatter: 0.05, rate: 0.9, pitch: 0.97, idle: {}, pace: 1 },
  cheerful: { label: 'Cheerful — upbeat no matter what', favor: 18, nervous: 0.05, styles: ['clasped', 'relaxed', 'behind'], gesture: 0.8, expects: 0.4, shy: 0.8, chatter: 0.55, rate: 1.08, pitch: 1.06, idle: { wave: 2, bounce: 3, glance: 1 }, pace: 1.12 },
  suspicious: { label: 'Suspicious — distrusts the officer and the Haven', favor: -15, nervous: 0.35, styles: ['crossed', 'hug', 'behind'], gesture: 0.45, expects: 0.3, shy: 1, chatter: 0.3, rate: 1, pitch: 0.99, idle: { lookAround: 4, glance: 3 }, pace: 0.95 },
  // cowards are terrified of the officer: much sweatier, and prone to losing control, worst of all up close
  coward: { label: 'Coward — terrified of you; sweats and loses control easily', favor: 0, nervous: 1, styles: ['hug', 'modest', 'hug'], gesture: 0.3, expects: 0.2, shy: 1.35, chatter: 0.35, rate: 1.2, pitch: 1.08, idle: { lookAround: 4, rubArm: 3, lookDown: 3, checkNails: 1, footTap: 1 }, pace: 1.15, coward: true },
  polite: { label: 'Polite — formal, careful to cooperate', favor: 12, nervous: 0.2, styles: ['clasped', 'behind', 'clasped'], gesture: 0.35, expects: 0.55, shy: 1.1, chatter: 0.25, rate: 0.97, pitch: 1.01, idle: { smoothHair: 1, nod: 1 }, pace: 0.95 },
  // short fuse: starts civil enough but blows up at the smallest provocation
  hothead: { label: 'Short-tempered — fine until something sets them off, then explodes', favor: -5, nervous: 0.15, styles: ['crossed', 'hipHand', 'relaxed'], gesture: 0.8, expects: 0.4, shy: 0.75, chatter: 0.35, rate: 1.1, pitch: 0.98, idle: { footTap: 3, fistsClench: 2, sigh: 2, eyeRoll: 1 }, pace: 1.12, temper: true },
  energetic: { label: 'Energetic — bouncy, restless, can\'t keep still', favor: 15, nervous: 0.1, styles: ['relaxed', 'hipHand', 'clasped'], gesture: 1, expects: 0.35, shy: 0.75, chatter: 0.7, rate: 1.18, pitch: 1.07, idle: { bounce: 4, stretch: 2, footTap: 2, wave: 1, lookAround: 2 }, pace: 1.25 },
  // drinks on the road and smells of it: slurs, sways, says too much, forgets what they said
  drunk: { label: 'Drunk — tipsy and unsteady, says whatever comes to mind', favor: 10, nervous: 0.05, styles: ['relaxed', 'hipHand', 'hug'], gesture: 0.75, expects: 0.2, shy: 0.55, chatter: 0.65, rate: 0.88, pitch: 0.99, idle: { sway: 5, giggle: 2, sigh: 1, rubNeck: 1 }, pace: 0.82, drunk: true },
  flirt: { label: 'Flirt — charming, teasing, enjoys the attention', favor: 20, nervous: 0.05, styles: ['hipHand', 'relaxed', 'behind'], gesture: 0.7, expects: 0.5, shy: 0.45, chatter: 0.55, rate: 0.98, pitch: 1.02, idle: { smoothHair: 3, glance: 3, blowKiss: 0.6, giggle: 1 }, pace: 1 },
  competitive: { label: 'Competitive — turns everything into a contest, hates to lose', favor: 0, nervous: 0.1, styles: ['hipHand', 'crossed', 'behind'], gesture: 0.75, expects: 0.55, shy: 0.7, chatter: 0.4, rate: 1.06, pitch: 1, idle: { stretch: 2, fistPump: 1.5, eyeRoll: 1, footTap: 1 }, pace: 1.12 },
  // prickly on the outside, soft underneath: denies caring while very obviously caring
  tsundere: { label: 'Tsundere — prickly and dismissive, secretly soft', favor: -8, nervous: 0.3, styles: ['crossed', 'hipHand', 'crossed'], gesture: 0.6, expects: 0.45, shy: 1.3, chatter: 0.3, rate: 1.04, pitch: 1.03, idle: { lookDown: 1.5, eyeRoll: 2, glance: 3, smoothHair: 1 }, pace: 1.05 },
};
// how common each is among ordinary visitors
export const PERSONALITY_WEIGHTS = [
  ['friendly', 1.2], ['calm', 1.4], ['shy', 1], ['nervous', 1.1], ['proud', 0.7], ['grumpy', 0.8],
  ['chatty', 0.8], ['weary', 1.3], ['stoic', 0.8], ['cheerful', 0.7], ['suspicious', 0.8], ['polite', 1], ['coward', 0.6],
  ['hothead', 0.7], ['energetic', 0.7], ['drunk', 0.45], ['flirt', 0.6], ['competitive', 0.6], ['tsundere', 0.55],
];
export const personalityOf = (spec) => PERSONALITIES[spec?.personality || spec?.premade?.personality] || PERSONALITIES.calm;
