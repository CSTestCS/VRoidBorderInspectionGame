// Speech: text to phonemes (or babble), syllable timing, intonation and emotion. The waveform
// itself is rendered by voiceKlatt.js (a cascade formant synthesizer). Returns a syllable
// timeline for lip-sync.
import { RNG } from './util.js';
import { textToPhonemes, VOWEL_PH } from './phonemes.js';
import { renderVoice } from './voiceKlatt.js';
import { VOICE_BASES } from './voiceBases.js';

// ---- phoneme table for word mode (adult male formants, Hz) ----
const PV = {
  AA: [730, 1090, 2440], AE: [660, 1720, 2410], AH: [640, 1190, 2390], AO: [570, 840, 2410], EH: [530, 1840, 2480],
  ER: [490, 1350, 1690], IH: [390, 1990, 2550], IY: [270, 2290, 3010], UH: [440, 1020, 2240], UW: [300, 870, 2240], AX: [500, 1500, 2500],
};
const DIPH = { EY: [[480, 1900, 2500], [300, 2250, 2900]], AY: [[720, 1150, 2440], [320, 2150, 2800]], OW: [[520, 900, 2400], [340, 780, 2300]], AW: [[720, 1150, 2440], [400, 950, 2300]], OY: [[560, 860, 2400], [330, 2100, 2700]] };
const PVIS = { AA: 'aa', AE: 'aa', AH: 'aa', AY: 'aa', AW: 'aa', AX: 'aa', EH: 'ee', EY: 'ee', ER: 'ee', IH: 'ih', IY: 'ih', AO: 'oh', OW: 'oh', OY: 'oh', UH: 'ou', UW: 'ou' };
const LONG_V = new Set(['IY', 'UW', 'AA', 'AO', 'ER', 'EY', 'AY', 'OW', 'AW', 'OY']);
const PC = {
  P: { t: 'plosive', f: 900, v: false, loc: [300, 900, 2300] }, B: { t: 'plosive', f: 800, v: true, loc: [300, 900, 2300] },
  T: { t: 'plosive', f: 3800, v: false, loc: [300, 1700, 2600] }, D: { t: 'plosive', f: 3200, v: true, loc: [300, 1700, 2600] },
  K: { t: 'plosive', f: 2200, v: false, loc: [300, 2000, 2500] }, G: { t: 'plosive', f: 2000, v: true, loc: [300, 2000, 2500] },
  CH: { t: 'affric', f: 3000, v: false, loc: [300, 1900, 2600] }, JH: { t: 'affric', f: 2800, v: true, loc: [300, 1900, 2600] },
  F: { t: 'fric', f: 7500, v: false, g: 0.07, q: 0.8, loc: [300, 1000, 2300] }, V: { t: 'fric', f: 6500, v: true, g: 0.04, q: 0.8, loc: [300, 1000, 2300] },
  TH: { t: 'fric', f: 6500, v: false, g: 0.05, q: 0.7, loc: [300, 1500, 2600] }, DH: { t: 'fric', f: 5000, v: true, g: 0.03, q: 0.7, loc: [300, 1500, 2600], d: 0.04 },
  S: { t: 'fric', f: 6200, v: false, g: 0.2, q: 3, loc: [300, 1700, 2600] }, Z: { t: 'fric', f: 6000, v: true, g: 0.11, q: 3, loc: [300, 1700, 2600] },
  SH: { t: 'fric', f: 2900, v: false, g: 0.2, q: 2, loc: [300, 1900, 2500] }, ZH: { t: 'fric', f: 2800, v: true, g: 0.1, q: 2, loc: [300, 1900, 2500] },
  HH: { t: 'h' },
  M: { t: 'nasal', F: [280, 950, 2200] }, N: { t: 'nasal', F: [280, 1700, 2600] }, NG: { t: 'nasal', F: [280, 2100, 2700] },
  L: { t: 'liquid', F: [360, 1000, 2400] }, R: { t: 'liquid', F: [420, 1250, 1550] }, W: { t: 'liquid', F: [300, 620, 2200] }, Y: { t: 'liquid', F: [280, 2250, 2900] },
};
const PDUR = { plosive: 0.075, affric: 0.1, fric: 0.1, h: 0.05, nasal: 0.06, liquid: 0.055 };

// pause after punctuation (seconds at rate 1): measured on recorded speech, commas ~0.2-0.4 s,
// sentence ends ~0.5-1 s
function pauseLen(mark, rng) {
  if (/…|\.\.\./.test(mark)) return rng.float(0.6, 0.85);
  if (/[.!?]/.test(mark)) return rng.float(0.42, 0.65);
  return rng.float(0.2, 0.32);
}

function wordSegs(text, P, rate, E, rng, opts = {}) {
  const words = textToPhonemes(text, { overrides: opts.overrides, emphasis: opts.emphasis });
  const hasEmph = words.some((w) => w.emph);
  const question = /\?\s*$/.test(text), exclaim = /!\s*$/.test(text);
  const segs = [], wordTimes = [];
  let t = 0.03;
  words.forEach((w, wi) => {
    if (w.pause) {
      const d = pauseLen(w.pause, rng) * E.pause / Math.sqrt(rate);
      segs.push({ t, d, kind: 'pause', mark: w.pause }); t += d;
      return;
    }
    wordTimes.push({ word: String(w.word || '').toLowerCase(), t });
    const lastWord = !words.slice(wi + 1).some((x) => x.ph);
    w.ph.forEach((ph, k) => {
      if (VOWEL_PH.has(ph)) {
        const stress = k === w.stress ? 1 : 0;
        const last = lastWord && !w.ph.slice(k + 1).some((p) => VOWEL_PH.has(p));
        const emph = stress && w.emph;
        // the last vowel before a pause is drawn out (phrase-final lengthening)
        const preP = !w.ph.slice(k + 1).some((p) => VOWEL_PH.has(p)) && !!words[wi + 1]?.pause;
        let d = (ph === 'AX' ? 0.05 : LONG_V.has(ph) ? 0.115 : 0.078) * (stress ? 1.3 : 0.92) * (emph ? 1.35 : 1) * rng.float(0.92, 1.08) / rate;
        if (last) d *= 1.5; else if (preP) d *= 1.3;
        const di = DIPH[ph];
        segs.push({ t, d, kind: 'vowel', ph, F: di ? di[0] : PV[ph], F2: di ? di[1] : null, vis: PVIS[ph] || 'aa', stress: ph === 'AX' ? 0 : stress, f0: P.pitch, last, reduced: ph === 'AX', emph, accent: emph ? 1.6 : stress ? (hasEmph ? 0.6 : 1) : 0 });
        t += d;
      } else {
        const c = PC[ph];
        if (!c) return;
        const d = (c.d || PDUR[c.t]) * rng.float(0.9, 1.1) / rate;
        segs.push({ t, d, kind: 'cons', cons: c });
        t += d;
      }
    });
    t += 0.012 / rate;
  });
  return { segs, T: t + 0.1, question, exclaim, firstWord: (text.match(/[A-Za-z']+/) || [''])[0], wordTimes };
}

// formant targets (adult male, Hz): F1, F2, F3
const VOWELS = {
  a: [730, 1090, 2440], e: [530, 1840, 2480], i: [290, 2250, 3010],
  o: [570, 840, 2410], u: [320, 870, 2240], '@': [500, 1500, 2500], y: [300, 1700, 2300], ae: [660, 1720, 2410],
};
const BAB_PH = { a: 'AA', e: 'EH', i: 'IY', o: 'AO', u: 'UW', '@': 'AX', y: 'IH', ae: 'AE' };
const VOWEL_W = [['a', 5], ['e', 4], ['i', 3], ['o', 3], ['u', 2], ['@', 4], ['ae', 1.5], ['y', 0.6]];
const VISEME = { a: 'aa', ae: 'aa', e: 'ee', i: 'ih', y: 'ih', o: 'oh', u: 'ou', '@': 'aa' };
// consonant classes: type, noise centre freq, voiced?
const CONS = [
  [{ t: 'plosive', f: 1500, v: false }, 3], // p
  [{ t: 'plosive', f: 3200, v: false }, 4], // t
  [{ t: 'plosive', f: 2200, v: false }, 3], // k
  [{ t: 'plosive', f: 1200, v: true }, 2], // b/d/g
  [{ t: 'fric', f: 5800, v: false }, 4], // s
  [{ t: 'fric', f: 3000, v: false }, 1.5], // sh
  [{ t: 'fric', f: 7000, v: false }, 1], // f
  [{ t: 'fric', f: 4500, v: true }, 1], // z/v
  [{ t: 'h', f: 0, v: false }, 1.5], // h
  [{ t: 'nasal', f: 0, v: true }, 4], // m/n
  [{ t: 'liquid', f: 0, v: true }, 4], // l/r/w/y
];

// how often a random voice starts from a voice base (a setting); 0 = never
let BASE_CHANCE = 0;
export function setVoiceBaseChance(x) { BASE_CHANCE = Math.max(0, Math.min(1, Number(x) || 0)); }
export const voiceBaseList = (sex) => Object.values(VOICE_BASES).filter((b) => !sex || b.sex === sex);
// a profile that sounds exactly like the base (its settings at the base's own values)
export function baseDefaults(id) {
  const B = VOICE_BASES[id];
  return B ? { ...B.defaults, shrill: 0, base: id } : null;
}

export function makeVoiceProfile(seed, sex = 'female', age = 'adult', { bases = true } = {}) {
  const P = makeSynthProfile(seed, sex, age);
  if (!bases) return P;
  // some random voices start from a recorded speaker's base (its own rng, so other voices stay the same)
  const br = new RNG((seed ^ 0xba5e) >>> 0);
  const pool = BASE_CHANCE > 0 ? voiceBaseList(sex === 'male' ? 'male' : 'female') : [];
  if (pool.length && br.chance(BASE_CHANCE)) {
    const same = pool.filter((b) => b.age === age);
    const B = br.pick(same.length && br.chance(0.7) ? same : pool), D = B.defaults;
    return {
      ...P, base: B.id,
      pitch: D.pitch * Math.pow(2, br.float(-1.5, 1.5) / 12),
      formant: D.formant * br.float(0.97, 1.03),
      rate: D.rate * br.float(0.93, 1.07),
      breath: Math.max(0, D.breath + br.float(-0.03, 0.03)),
      rasp: Math.max(0, D.rasp + br.float(-0.04, 0.04)),
      accent: D.accent + br.float(-0.8, 0.8),
      bright: Math.max(0, D.bright + br.float(-0.1, 0.1)),
      range: D.range ?? P.range,
      shrill: 0,
    };
  }
  return P;
}

function makeSynthProfile(seed, sex, age) {
  const rng = new RNG((seed ^ 0x701ce) >>> 0);
  const female = sex !== 'male';
  // recorded women spoke at 240-460 Hz, men at 115-155 Hz; about a third of women's voices are bright and high
  const high = female && rng.chance(0.3);
  let pitch = female ? (high ? rng.float(290, 440) : rng.float(185, 290)) : rng.float(92, 158);
  if (age === 'old') pitch *= female ? 0.86 : 0.97;
  if (age === 'young') pitch *= female ? 1.08 : 1.05;
  // vocal tract length varied from 14 to 17.6 cm among the women (much less among the men)
  const formant = (female ? rng.float(1.03, 1.2) + (high ? 0.03 : 0) : rng.float(0.97, 1.08)) * (age === 'old' ? 0.97 : 1);
  return {
    pitch,
    formant,
    rate: rng.float(0.85, 1.18),
    breath: rng.float(0.03, 0.14) + (age === 'old' ? 0.04 : 0), // brighter voices already let more breath through
    rasp: rng.float(0.0, female ? 0.22 : 0.35) + (age === 'old' ? 0.25 : 0),
    range: rng.float(0.08, 0.2) * (female ? 1.4 : 1),
    accent: (female ? rng.float(4.5, 7.5) : rng.float(4, 7)) * (age === 'old' ? 0.9 : 1), // pitch accent size, semitones
    bright: female ? rng.float(0.55, 1.2) : rng.float(0.1, 0.6), // spectral tilt: women's voices measured several dB brighter
    shrill: female ? rng.float(0, 0.3) * (age === 'young' ? 1 : 0.4) : rng.float(0, 0.08),
    female, age,
    seed,
  };
}


function wordsOf(text) {
  // split into words and pauses; estimate syllables from vowel groups
  const out = [];
  const tokens = text.match(/[A-Za-z0-9'\-]+|[.,!?;:…]+/g) || [];
  for (const tk of tokens) {
    if (/^[.,!?;:…]+$/.test(tk)) { out.push({ pause: tk }); continue; }
    const syl = Math.max(1, Math.min(5, (tk.toLowerCase().match(/[aeiouy]+/g) || []).length));
    out.push({ syl, len: tk.length });
  }
  return out;
}

function babbleSegs(text, P, rate, E, rng) {
  const words = wordsOf(text);
  const question = /\?\s*$/.test(text), exclaim = /!\s*$/.test(text);

  // ---- build the segment timeline ----
  const segs = []; // {t, d, kind, vowel?, cons?, stress, f0}
  let t = 0.03;
  const totalSyl = words.reduce((a, w) => a + (w.syl || 0), 0) || 1;
  let sylIndex = 0;
  for (const w of words) {
    if (w.pause) {
      const d = pauseLen(w.pause, rng) * E.pause / Math.sqrt(rate);
      segs.push({ t, d, kind: 'pause', mark: w.pause });
      t += d;
      continue;
    }
    const stressAt = w.syl > 1 ? (rng.chance(0.65) ? 0 : 1) : 0;
    for (let s = 0; s < w.syl; s++) {
      const stress = s === stressAt ? 1 : 0;
      if (rng.chance(0.82)) {
        const c = rng.weighted(CONS);
        const cd = (c.t === 'plosive' ? 0.045 : c.t === 'fric' ? 0.065 : c.t === 'h' ? 0.045 : 0.05) * rng.float(0.8, 1.2) / rate;
        segs.push({ t, d: cd, kind: 'cons', cons: c });
        t += cd;
      }
      const vowel = rng.weighted(VOWEL_W);
      let vd = rng.float(0.058, 0.1) * (stress ? 1.35 : 1) / rate;
      const last = sylIndex === totalSyl - 1;
      if (last) vd *= 1.6; // phrase-final lengthening
      else if (s === w.syl - 1 && words[words.indexOf(w) + 1]?.pause) vd *= 1.3;
      segs.push({ t, d: vd, kind: 'vowel', ph: BAB_PH[vowel], F: VOWELS[vowel], vis: VISEME[vowel], stress, f0: P.pitch, last, accent: stress ? 0.9 : 0 });
      t += vd;
      if (rng.chance(0.18)) { // closed syllable (CVC)
        const c = rng.weighted(CONS.filter(([x]) => x.t !== 'h'));
        const cd = 0.04 * rng.float(0.8, 1.2) / rate;
        segs.push({ t, d: cd, kind: 'cons', cons: c });
        t += cd;
      }
      sylIndex++;
    }
    t += rng.float(0.006, 0.03) / rate; // tiny inter-word gap
  }
  return { segs, T: t + 0.08, question, exclaim, firstWord: '' };
}

// ---- intonation ----
// Measured on recorded speakers: a sentence spans 11-19 semitones (sd ~4-5 st); stressed words
// carry pitch accents; each phrase starts high and drifts down; statements end in a fall of
// 4-12 st, yes/no questions in a rise of 6-15 st, commas in a small rise or fall. Pitch is
// reset at every pause. Each vowel gets a target (f0) and, at a phrase end, a glide target (f1).
const ST = (st) => Math.pow(2, st / 12);
function intonate(segs, P, E, rng, firstWord) {
  const base = P.pitch * ST(E.st);
  const acc = (P.accent ?? 4.5) * E.range;
  const wh = /^(who|what|where|when|why|how|which)$/i.test(firstWord || '');
  // phrases: runs of vowels between pauses
  const phrases = [];
  let cur = [], sentencePhrase = 0;
  for (const s of segs) {
    if (s.kind === 'vowel') cur.push(s);
    else if (s.kind === 'pause') { if (cur.length) phrases.push({ v: cur, mark: s.mark || ',' }); cur = []; }
  }
  if (cur.length) phrases.push({ v: cur, mark: '.' });
  // a question mark on the last phrase turns the whole final phrase into a question
  for (const ph of phrases) {
    const n = ph.v.length;
    const comma = !/[.!?…]/.test(ph.mark);
    const top = comma ? -0.7 * sentencePhrase : 0.6; // later phrases of a sentence start a little lower
    const decl = Math.min(4.5, 1.8 + 0.22 * n) * E.decl;
    let downstep = 1, firstAcc = true;
    ph.v.forEach((v, i) => {
      const prog = n > 1 ? i / (n - 1) : 0;
      let st = top - decl * prog + rng.float(-0.35, 0.35);
      if (v.accent) {
        st += acc * v.accent * rng.float(0.55, 1.05) * downstep * (firstAcc ? 1.25 : 1);
        downstep *= 0.85; firstAcc = false;
      } else st -= rng.float(0, 0.8); // unstressed syllables sit in the valleys
      v.f0 = base * ST(st);
      v.f1 = null;
    });
    // the boundary tone: a glide through the last vowel
    const lv = ph.v[n - 1];
    const lst = 12 * Math.log2(lv.f0 / base);
    let end;
    if (/\?/.test(ph.mark)) end = wh && rng.chance(0.6) ? lst - rng.float(4, 7) : Math.max(lst, 0) + rng.float(7, 12) * E.rise;
    else if (comma) end = rng.chance(0.3 + 0.3 * (E.lift || 0)) ? lst + rng.float(1.5, 3.5) : lst - rng.float(2.5, 5); // recorded speakers mostly fell at commas too
    else if (E.lift && rng.chance(E.lift)) end = lst + rng.float(4, 8); // unsure: statements that sound like questions
    else end = Math.min(lst, 1) - rng.float(5, 10) * (/!/.test(ph.mark) ? 1.2 : 1) * E.fall;
    lv.f1 = base * ST(end);
    sentencePhrase = comma ? sentencePhrase + 1 : 0;
  }
}

// how each emotion changes the voice (from paired neutral / emotional recordings of the same speakers):
// st = pitch shift (semitones), range = accent size, rate, pause length, breath/rasp added,
// bright = flatter spectrum (pressed / loud voice), amp, decl = steeper fall through phrases,
// fall/rise = size of boundary tones, lift = chance a statement ends rising
export const EMOTIONS = {
  neutral: {},
  happy: { st: 1.8, range: 1.3, rate: 1.04, pause: 0.9, bright: 0.15, amp: 1.05, rise: 1.1 },
  angry: { st: 1, range: 1.25, rate: 0.95, rasp: 0.15, bright: 0.3, amp: 1.2, breath: -0.03, fall: 1.25 },
  sad: { st: -1.5, range: 0.85, rate: 0.88, pause: 1.4, breath: 0.08, bright: -0.25, amp: 0.8, decl: 2, fall: 0.8 },
  surprised: { st: 3.5, range: 1.4, rate: 1.06, pause: 0.9, breath: 0.03, bright: 0.1, amp: 1.1, rise: 1.2 },
  scared: { st: 3, range: 0.9, rate: 1.12, pause: 0.8, breath: 0.1, rasp: 0.1, amp: 0.95, tremble: 1 },
  relaxed: { st: -0.5, range: 0.9, rate: 0.95, pause: 1.1, breath: 0.03 },
  confused: { st: 2.5, range: 1.2, rate: 0.93, pause: 1.2, lift: 0.5 },
  shout: { st: 3, range: 1.05, rate: 0.97, bright: 0.45, amp: 1.3, open: 1.06, rasp: 0.05 },
  whisper: { st: -1.5, range: 0.7, rate: 0.95, pause: 1.3, whisper: 1, amp: 0.75 },
};
const EMO_DEF = { st: 0, range: 1, rate: 1, pause: 1, breath: 0, rasp: 0, bright: 0, amp: 1, decl: 1, fall: 1, rise: 1, lift: 0, open: 1, tremble: 0, whisper: 0 };

// Builds and renders one line without playing it: { data, segs, T }. opts: { emotion, words, overrides, emphasis, seed }
export function renderLine(text, P, sr, opts = {}) {
  const seed = opts.seed ?? (((Math.random() * 1e9) | 0) ^ P.seed);
  const rng = new RNG(seed);
  const E = { ...EMO_DEF, ...(EMOTIONS[opts.emotion || 'neutral'] || {}) };
  const rate = P.rate * E.rate;
  const built = opts.words ? wordSegs(text, P, rate, E, rng, opts) : babbleSegs(text, P, rate, E, rng);
  const { segs, T, exclaim } = built;
  intonate(segs, P, E, rng, built.firstWord);
  const bright = Math.max(0, Math.min(1.6, (P.bright ?? (P.female ? 0.85 : 0.35)) + E.bright));
  const breath = Math.max(0, (P.breath ?? 0.1) + E.breath);
  const base = P.base ? VOICE_BASES[P.base] || null : null;
  const data = renderVoice(segs, T, P, E, sr, seed, { bright, breath, amp: E.amp * (exclaim ? 1.08 : 1), base });
  return { data, segs, T, words: built.wordTimes || null };
}

// Schedules an utterance. opts: { profile, emotion, radio, pan, bus }
export function speak(ctx, destination, noiseBuffer, text, opts = {}) {
  // the waveform itself (see voiceKlatt.js): a few milliseconds of work for a line
  // rendered at half the output rate (speech has little above 11 kHz; the browser resamples)
  const vsr = ctx.sampleRate >= 44100 ? ctx.sampleRate / 2 : ctx.sampleRate;
  const { data, segs, T, words } = renderLine(text, opts.profile || makeVoiceProfile(1), vsr, opts);
  const buf = ctx.createBuffer(1, data.length, vsr);
  buf.getChannelData(0).set(data);
  const t0 = ctx.currentTime + 0.03 + Math.max(0, opts.delay || 0);

  // ---- playback: intercom and panning ----
  const src = ctx.createBufferSource(); src.buffer = buf;
  const out = ctx.createGain(); out.gain.value = 0.9;
  src.connect(out);
  let tail = out;
  if (opts.radio) {
    // intercom: band-limited and slightly crunchy
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const ws = ctx.createWaveShaper(); const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    ws.curve = curve;
    out.connect(hp).connect(lp).connect(ws); tail = ws;
  }
  if (ctx.createStereoPanner && opts.pan != null) {
    const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, opts.pan));
    tail.connect(pn); tail = pn;
  }
  tail.connect(destination);
  src.start(t0);
  src.onended = () => { try { out.disconnect(); } catch {} };
  // lip-sync: one entry per vowel
  const syllables = segs.filter((s) => s.kind === 'vowel').map((s) => ({ t: s.t, d: s.d, v: s.vis, w: s.reduced ? 0.3 : 0.35 + 0.55 * (s.stress ? 1 : 0.7) }));
  let stopped = false;
  const stop = () => {
    if (stopped) return; stopped = true;
    const now = ctx.currentTime;
    try { out.gain.cancelScheduledValues(now); out.gain.setValueAtTime(out.gain.value, now); out.gain.linearRampToValueAtTime(0, now + 0.06); src.stop(now + 0.08); } catch {}
  };
  // when each word starts (spoken lines only; babble has no words), relative to the line's start
  return { duration: T, syllables, stop, words: words ? words.map((w) => ({ ...w, t: w.t + 0.03 })) : null };
}
