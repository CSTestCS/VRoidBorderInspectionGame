// Formant speech synthesis: a glottal source through a formant filter bank,
// noise consonants, syllable timing and intonation. In word mode the text is
// converted to phonemes and the voice tries to pronounce it; otherwise it
// babbles in an unknown language. Returns a syllable timeline for lip-sync.
import { RNG } from './util.js';
import { textToPhonemes, VOWEL_PH } from './phonemes.js';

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
  const segs = [];
  let t = 0.03;
  words.forEach((w, wi) => {
    if (w.pause) {
      const d = pauseLen(w.pause, rng) * E.pause / Math.sqrt(rate);
      segs.push({ t, d, kind: 'pause', mark: w.pause }); t += d;
      return;
    }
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
        segs.push({ t, d, kind: 'vowel', F: di ? di[0] : PV[ph], F2: di ? di[1] : null, vis: PVIS[ph] || 'aa', stress: ph === 'AX' ? 0 : stress, f0: P.pitch, last, reduced: ph === 'AX', emph, accent: emph ? 1.6 : stress ? (hasEmph ? 0.6 : 1) : 0 });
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
  return { segs, T: t + 0.1, question, exclaim, firstWord: (text.match(/[A-Za-z']+/) || [''])[0] };
}

// formant targets (adult male, Hz): F1, F2, F3
const VOWELS = {
  a: [730, 1090, 2440], e: [530, 1840, 2480], i: [290, 2250, 3010],
  o: [570, 840, 2410], u: [320, 870, 2240], '@': [500, 1500, 2500], y: [300, 1700, 2300], ae: [660, 1720, 2410],
};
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

export function makeVoiceProfile(seed, sex = 'female', age = 'adult') {
  const rng = new RNG((seed ^ 0x701ce) >>> 0);
  const female = sex !== 'male';
  // recorded women spoke at 240-460 Hz, men at 115-155 Hz; about a third of women's voices are bright and high
  const high = female && rng.chance(0.3);
  let pitch = female ? (high ? rng.float(290, 440) : rng.float(185, 290)) : rng.float(92, 158);
  if (age === 'old') pitch *= female ? 0.86 : 0.97;
  if (age === 'young') pitch *= female ? 1.08 : 1.05;
  // vocal tract length varied from 14 to 17.6 cm among the women (much less among the men)
  const formant = (female ? rng.float(1.03, 1.2) + (high ? 0.03 : 0) : rng.float(0.95, 1.06)) * (age === 'old' ? 0.97 : 1);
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

const glottalWaves = new Map();
// tilt: how fast the harmonics fall off (~ -12 dB/octave like a real glottal pulse; shrill voices less)
function getGlottal(ctx, tilt = 1.3) {
  const key = ctx.sampleRate + ':' + tilt.toFixed(2);
  if (glottalWaves.has(key) && glottalWaves.get(key).ctx === ctx) return glottalWaves.get(key).w;
  const N = 48, re = new Float32Array(N), im = new Float32Array(N);
  for (let n = 1; n < N; n++) { im[n] = Math.pow(n, -tilt) * (n % 2 ? 1 : 0.9); }
  const w = ctx.createPeriodicWave(re, im, { disableNormalization: false });
  glottalWaves.set(key, { ctx, w });
  return w;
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
      segs.push({ t, d: vd, kind: 'vowel', F: VOWELS[vowel], vis: VISEME[vowel], stress, f0: P.pitch, last, accent: stress ? 0.9 : 0 });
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

// Schedules an utterance. opts: { profile, emotion, radio, pan, bus }
export function speak(ctx, destination, noiseBuffer, text, opts = {}) {
  const P = opts.profile || makeVoiceProfile(1);
  // shrillness (0..1): brighter source, higher/narrower resonances, less chest
  const sh = Math.max(0, Math.min(1, P.shrill || 0));
  const rng = new RNG(((Math.random() * 1e9) | 0) ^ P.seed);
  const emo = opts.emotion || 'neutral';
  const E = { ...EMO_DEF, ...(EMOTIONS[emo] || {}) };
  const emoPitch = ST(E.st);
  const rate = P.rate * E.rate;
  const built = opts.words ? wordSegs(text, P, rate, E, rng, opts) : babbleSegs(text, P, rate, E, rng);
  const { segs, T, question, exclaim } = built;
  intonate(segs, P, E, rng, built.firstWord);
  const bright = Math.max(0, Math.min(1.6, (P.bright ?? (P.female ? 0.85 : 0.35)) + E.bright));
  const t0 = ctx.currentTime + 0.03;

  // ---- audio graph ----
  const out = ctx.createGain(); out.gain.value = 0.9;
  // tame the upper mids (where a formant synth turns nasal / heady) and the hiss above
  const warm = ctx.createBiquadFilter(); warm.type = 'peaking'; warm.frequency.value = 3600; warm.Q.value = 1.2; warm.gain.value = -1.5 + 7.5 * sh;
  const air = ctx.createBiquadFilter(); air.type = 'lowpass'; air.frequency.value = E.whisper ? 6000 : 9000; air.Q.value = 0.5;
  const chest = ctx.createBiquadFilter(); chest.type = 'lowshelf'; chest.frequency.value = 300; chest.gain.value = 1 - 5 * sh;
  out.connect(warm).connect(air).connect(chest);
  let tail = chest;
  if (opts.radio) {
    // intercom: band-limited and slightly crunchy
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 380;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const sh = ctx.createWaveShaper(); const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    sh.curve = curve;
    chest.connect(hp).connect(lp).connect(sh); tail = sh;
  }
  if (ctx.createStereoPanner && opts.pan != null) {
    const pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, opts.pan));
    tail.connect(pn); tail = pn;
  }
  tail.connect(destination);

  const fs = P.formant * (1 + 0.12 * sh);
  const open = E.open; // a shout opens the mouth wider: higher first formant
  const QD = [100, 130, 180].map((q) => q / (1 + 0.5 * sh));
  const src = ctx.createOscillator();
  // brighter voices: harmonics fall off more slowly
  src.setPeriodicWave(getGlottal(ctx, Math.round(Math.max(0.55, 1.42 - 0.45 * sh - 0.45 * bright) * 20) / 20));
  const voiced = ctx.createGain(); voiced.gain.value = 0;
  // breath / aspiration noise into the formants
  const nz = ctx.createBufferSource(); nz.buffer = noiseBuffer; nz.loop = true;
  nz.loopStart = rng.float(0, 1); nz.playbackRate.value = 1;
  // a whisper: no voicing at all, the breath alone shaped by the mouth
  if (E.whisper) { const wg = ctx.createGain(); wg.gain.value = 0.9; nz.connect(wg).connect(voiced); }
  else src.connect(voiced);
  // vibrato + jitter (rasp); fear makes the voice tremble
  const vib = ctx.createOscillator(); vib.frequency.value = (E.tremble ? 7 : 5.2) + rng.float(-0.6, 0.6);
  const vibG = ctx.createGain(); vibG.gain.value = P.pitch * emoPitch * (E.tremble ? 0.03 : 0.012);
  vib.connect(vibG).connect(src.frequency);
  const jit = ctx.createBufferSource(); jit.buffer = noiseBuffer; jit.loop = true; jit.playbackRate.value = 0.02;
  const jitG = ctx.createGain(); jitG.gain.value = P.pitch * emoPitch * (0.012 + Math.max(0, P.rasp + E.rasp) * 0.05);
  jit.connect(jitG).connect(src.frequency);
  const asp = ctx.createGain(); asp.gain.value = 0;
  nz.connect(asp);
  // fricative / burst noise (bypasses the formants)
  const fricF = ctx.createBiquadFilter(); fricF.type = 'bandpass'; fricF.Q.value = 2.2;
  const fric = ctx.createGain(); fric.gain.value = 0;
  const fricK = E.whisper ? 0.55 : 1; // a whisper's consonants are soft too
  const crisp = ctx.createBiquadFilter(); crisp.type = 'highshelf'; crisp.frequency.value = 3500; crisp.gain.value = 4;
  const fricOut = ctx.createGain(); fricOut.gain.value = fricK;
  nz.connect(fricF).connect(fric).connect(fricOut).connect(crisp).connect(chest);
  // formant bank
  const FG = [1.0, 1.7 * (1 + 0.7 * sh) * (1 + 0.25 * bright), 1.15 * (1 + 1.4 * sh) * (1 + 0.35 * bright)], Fg = [];
  const F = [0, 1, 2].map((k) => {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    const g = ctx.createGain(); g.gain.value = FG[k]; Fg.push(g);
    voiced.connect(bp); asp.connect(bp); bp.connect(g).connect(out);
    return bp;
  });
  // a fourth resonance: the 'presence' of a real voice (fixed, it barely moves between vowels)
  const f4 = ctx.createBiquadFilter(); f4.type = 'bandpass'; f4.frequency.value = 3350 * fs; f4.Q.value = 3350 * fs / 260;
  const f4g = ctx.createGain(); f4g.gain.value = (0.35 + 0.45 * bright) * (E.whisper ? 0.4 : 1);
  voiced.connect(f4); asp.connect(f4); f4.connect(f4g).connect(out);
  // a little low-passed direct sound for body/warmth
  const body = ctx.createBiquadFilter(); body.type = 'lowpass'; body.frequency.value = 750 * fs;
  const bodyG = ctx.createGain(); bodyG.gain.value = 0.05 * (1 - sh);
  voiced.connect(body).connect(bodyG).connect(out);

  // Every change is anchored at its own start time. (A bare linearRamp starts from the
  // previous event, which smeared each transition across the whole previous sound.)
  const track = (param, v) => ({
    v, t: 0,
    to(val, at, dur) { at = Math.max(at, this.t); param.setValueAtTime(this.v, at); param.linearRampToValueAtTime(val, at + Math.max(0.002, dur)); this.v = val; this.t = at + Math.max(0.002, dur); },
  });
  const v0 = (segs.find((s) => s.kind === 'vowel') || { F: VOWELS['@'] }).F;
  const VG = track(voiced.gain, 0), AG = track(asp.gain, 0), FR = track(fric.gain, 0);
  const FF = F.map((bp, k) => { bp.frequency.setValueAtTime(v0[k] * fs, t0); bp.Q.setValueAtTime(v0[k] * fs / QD[k], t0); return track(bp.frequency, v0[k] * fs); });
  const UG = Fg.map((g, k) => track(g.gain, FG[k]));
  const setF = (vals, at, glide) => vals.forEach((hz, k) => { FF[k].to(hz * fs, at, glide); F[k].Q.setValueAtTime(hz * fs / QD[k], Math.max(at, FF[k].t - glide)); });
  // high voices lift the first resonance above the pitch (otherwise vowels turn hollow / heady)
  const tune = (vals, f0) => [Math.max(vals[0] * open, (f0 * 1.15) / fs), vals[1], vals[2]];
  // nasals: the upper formants are damped (the nose absorbs them), vowels restore them
  const upper = (k1, k2, at, glide = 0.012) => { UG[1].to(FG[1] * k1, at, glide); UG[2].to(FG[2] * k2, at, glide); };
  src.frequency.setValueAtTime(P.pitch * emoPitch, t0);
  fricF.frequency.setValueAtTime(4000, t0);
  const amp = E.amp * (exclaim ? 1.08 : 1);
  const breath = Math.max(0, P.breath + E.breath) + (E.whisper ? 0.5 : 0);
  const syllables = [];

  let prev = null;
  for (const s of segs) {
    const a = t0 + s.t, e = a + s.d;
    const after = prev; prev = s;
    if (s.kind === 'pause') {
      VG.to(0, a, 0.03);
      AG.to(breath * 0.02, a, 0.04);
      AG.to(0, a + 0.04, Math.max(0.01, s.d - 0.04));
      continue;
    }
    if (s.kind === 'vowel') {
      const lvl = (s.reduced ? 0.45 : 0.55 + 0.45 * s.stress) * (s.emph ? 1.2 : 1) * amp;
      // after p/t/k the voice starts late (aspiration first): the main cue that tells p from b
      const vot = after?.kind === 'cons' && after.cons.t === 'plosive' && !after.cons.v ? Math.min(0.035, s.d * 0.3) : 0;
      upper(1, 1, a);
      if (vot) VG.to(0, a, 0.002);
      VG.to(lvl, a + vot, 0.014);
      VG.to(lvl * (s.last ? 0.3 : 0.88), a + vot + 0.014, Math.max(0.01, s.d - vot - 0.014));
      AG.to(breath * lvl * 0.22, a + vot, 0.02);
      if (s.F2) { setF(tune(s.F, s.f0), a, Math.min(0.03, s.d * 0.3)); setF(tune(s.F2, s.f0), a + s.d * 0.4, s.d * 0.45); }
      else setF(tune(s.F, s.f0), a, Math.min(0.03, s.d * 0.35));
      src.frequency.linearRampToValueAtTime(s.f0, a + s.d * (s.f1 ? 0.35 : 0.5));
      if (s.f1) src.frequency.linearRampToValueAtTime(s.f1, a + s.d * 0.95); // the boundary glide
      syllables.push({ t: s.t, d: s.d, v: s.vis, w: s.reduced ? 0.3 : 0.35 + 0.55 * (s.stress ? 1 : 0.7) });
      continue;
    }
    const c = s.cons;
    if (c.loc) setF(c.loc, a, Math.min(0.025, s.d * 0.4)); // formant transition toward the consonant
    if (c.t === 'plosive' || c.t === 'affric') {
      // closure (near silence, a voice bar for voiced stops), then a burst / frication
      VG.to(c.v ? 0.05 : 0, a, 0.01);
      AG.to(0, a, 0.01);
      const rel = c.t === 'affric' ? a + s.d * 0.4 : e - 0.016;
      fricF.frequency.setValueAtTime(c.f, rel);
      fricF.Q.setValueAtTime(c.t === 'affric' ? 2 : 1.6, rel);
      if (c.t === 'affric') { FR.to(0.28 * amp, rel, 0.006); FR.to(0, e - 0.01, 0.01); }
      else {
        FR.to((c.v ? 0.26 : 0.42) * amp, rel, 0.003);
        FR.to(0, rel + 0.005, 0.016);
        // voiceless stops are aspirated going into the vowel
        if (!c.v) AG.to(0.14 * amp, e - 0.004, 0.004);
      }
    } else if (c.t === 'fric') {
      const g = (c.g ?? 0.16) * 1.3 * amp;
      VG.to(c.v ? 0.2 : 0, a, 0.012);
      AG.to(0, a, 0.012);
      fricF.frequency.setValueAtTime(c.f, a);
      fricF.Q.setValueAtTime(c.q ?? 2.2, a);
      FR.to(g, a, 0.01);
      FR.to(0, e - 0.01, 0.01);
    } else if (c.t === 'h') {
      VG.to(0, a, 0.012);
      AG.to(0.22 * amp, a, 0.015);
    } else if (c.t === 'nasal') {
      VG.to(0.08 * amp, a, 0.01);
      upper(0.35, 0.25, a);
      setF(c.F || [280, 1300, 2500], a, 0.012);
    } else { // liquid / glide
      VG.to(0.2 * amp, a, 0.015);
      upper(0.75, 0.6, a);
      setF(c.F || [380, rng.pick([1000, 1250, 2100]), 2400], a, s.d * 0.5);
    }
  }
  const end = t0 + T;
  VG.to(0, Math.max(VG.t, end - 0.04), 0.04);
  AG.to(0, Math.max(AG.t, end - 0.04), 0.04);
  for (const n of [src, vib, jit, nz]) { n.start(t0); n.stop(end + 0.1); }
  let stopped = false;
  src.onended = () => { try { out.disconnect(); chest.disconnect(); } catch {} };
  const stop = () => {
    if (stopped) return; stopped = true;
    const now = ctx.currentTime;
    try { out.gain.cancelScheduledValues(now); out.gain.setValueAtTime(out.gain.value, now); out.gain.linearRampToValueAtTime(0, now + 0.06); for (const n of [src, vib, jit, nz]) n.stop(now + 0.08); } catch {}
  };
  return { duration: T, syllables, stop };
}
