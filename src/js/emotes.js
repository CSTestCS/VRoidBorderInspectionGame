// Asterisk emotes inside spoken lines.
// Sounds a voice can make (*sniff*, *giggle*, *sob*...) stay in the line and are spoken; they are
// listed in the pronunciation editor so their sound can be tuned. Described actions (*nods*,
// *shivers*, *hides her face*...) are taken out of the text and performed by the character instead.

// sounds that stay in the line (matched on the whole emote, lower case)
export const VOICED_EMOTES = ['sniff', 'sob', 'gasp', 'cough', 'sigh', 'giggle', 'whimper', 'kiss', 'shaky laugh', 'hic', 'achoo', 'hmph', 'ahem'];

// described actions -> what the character does (first matching pattern wins)
const ACTIONS = [
  [/hides? \w+ face, smiling/, { play: 'coverFace', face: ['happy', 0.6, 2.5], blush: 0.6 }],
  [/hides? \w+ face/, { play: 'coverFace', blush: 0.7 }],
  [/tries to cover|covers? up/, { play: 'flinch', arms: 'hug', blush: 0.8 }],
  [/tucks \w+ hair/, { play: 'smoothHair', blush: 0.5 }],
  [/squeezes your hand/, { play: 'reachOut', blush: 0.5, face: ['happy', 0.5, 2] }],
  [/runs over/, { play: 'bounce', blush: 0.6, face: ['happy', 0.6, 2] }],
  [/smiles down/, { play: 'lookDown', face: ['happy', 0.6, 2.5] }],
  [/rare smile|grins?|smiles?/, { face: ['happy', 0.8, 2.5] }],
  [/laughs?/, { play: 'giggle', face: ['happy', 0.7, 2] }],
  [/blush/, { blush: 0.8, play: 'lookDown' }],
  [/shaky breath|deep breath|exhales?|breathes?/, { play: 'sigh' }],
  [/shivers?|shudders?|trembles?/, { play: 'tremble' }],
  [/flinch/, { play: 'flinch', face: ['surprised', 0.7, 1.5] }],
  [/fidgets?/, { play: 'rubArm' }],
  [/nods?/, { play: 'nod' }],
  [/shrugs?/, { play: 'shrug' }],
  [/yawns?/, { play: 'stretch' }],
  [/sinks/, { play: 'slump' }],
  [/goes quiet|looks? away|looks? down/, { play: 'lookDown' }],
  [/stares?/, { face: ['surprised', 0.4, 2] }],
  [/waves?/, { play: 'wave' }],
];

const EMOTE_RE = /\*([^*]+)\*/g;
const isVoiced = (e) => VOICED_EMOTES.some((v) => e === v || e === v + 's' || e === v + 'es');

// split a line into what is said and what is done
export function splitActions(text) {
  if (!text || !text.includes('*')) return { text, actions: [] };
  const actions = [];
  const out = text.replace(EMOTE_RE, (all, inner) => {
    const e = inner.trim().toLowerCase();
    if (isVoiced(e)) return all;
    const a = ACTIONS.find(([re]) => re.test(e));
    if (a) actions.push(a[1]);
    return ' ';
  }).replace(/\s{2,}/g, ' ').replace(/\s+([,.!?…])/g, '$1').replace(/^[\s.,…]+(?=\S)/, (m) => (/\.\.\./.test(m) ? '...' : '')).trim();
  return { text: out, actions };
}
export const stripActions = (text) => (typeof text === 'string' ? splitActions(text).text : text);

export function performActions(ch, actions, game, delay = 0) {
  if (!ch || !actions.length) return;
  const run = () => {
    if (!ch.root?.parent) return;
    const an = ch.animator;
    for (const a of actions) {
      if (a.play && an && !an.walking) an.play(a.play);
      if (a.face) ch.face?.flash(...a.face);
      if (a.arms && an && !an.armsUpLock) an.armStyle = a.arms;
      if (a.blush) game?.moments?.blush?.(ch, a.blush, 4);
    }
  };
  if (delay > 0) setTimeout(run, delay * 1000); else run();
}
