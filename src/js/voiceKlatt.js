// The sound of the voice, rendered sample by sample: a Klatt-style cascade formant synthesizer.
// - source: a glottal flow pulse (KLGLOTT88) with its own timing and strength every cycle
//   (jitter, shimmer, slow drift), an open phase that depends on the voice (breathy / pressed),
//   spectral tilt, breath noise that puffs in time with each cycle, creak at low phrase ends
// - vocal tract: five resonators in series (the right formant balance comes for free) plus a
//   nasal pole/zero pair for m / n / ng
// - consonants: frication and bursts through their own band-pass, aspiration through the tract
// - every parameter moves smoothly (zero-phase smoothing of per-segment targets), so sounds
//   flow into each other the way the mouth does
// Input: the segment timeline from voice.js (with intonation already applied).

const TAU = Math.PI * 2;
const FR = 0.002; // parameter frame: 2 ms

// a small fast PRNG so a line renders the same way twice
function prng(seed) {
  let s = (seed >>> 0) || 1;
  const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  let spare = null;
  const n = () => { // standard normal
    if (spare !== null) { const v = spare; spare = null; return v; }
    let a, b, r;
    do { a = u() * 2 - 1; b = u() * 2 - 1; r = a * a + b * b; } while (r >= 1 || r === 0);
    const k = Math.sqrt(-2 * Math.log(r) / r); spare = b * k; return a * k;
  };
  return { u, n };
}

// zero-phase smoothing (a one-pole forwards, then backwards): targets turn into glides
function smooth(a, tau) {
  const k = 1 - Math.exp(-FR / tau);
  for (let i = 1; i < a.length; i++) a[i] = a[i - 1] + k * (a[i] - a[i - 1]);
  for (let i = a.length - 2; i >= 0; i--) a[i] = a[i + 1] + k * (a[i] - a[i + 1]);
  return a;
}

// a resonator (Klatt): y = A x + B y1 + C y2, unity gain at DC
function res(o, F, BW, sr) {
  const r = Math.exp(-Math.PI * BW / sr);
  o.C = -r * r; o.B = 2 * r * Math.cos(TAU * F / sr); o.A = 1 - o.B - o.C;
}

// The base's colour: what is left of the recorded voice's long-term spectrum once the formants and
// the source are matched, as a short linear-phase FIR (built once per base and sample rate)
function colour(x, B, sr) {
  const cache = B._fir || (B._fir = {});
  let h = cache[sr];
  if (!h) {
    const L = 127, M = 512, half = (L - 1) / 2, { f, g } = B.eq;
    const gainAt = (hz) => {
      if (hz <= f[0]) return g[0];
      for (let j = 1; j < f.length; j++) if (hz <= f[j]) { const u = Math.log(hz / f[j - 1]) / Math.log(f[j] / f[j - 1]); return g[j - 1] + (g[j] - g[j - 1]) * u; }
      return g[g.length - 1];
    };
    const mag = new Float64Array(M + 1);
    for (let m = 0; m <= M; m++) mag[m] = Math.pow(10, gainAt(Math.max(1, (m / M) * sr / 2)) / 20);
    h = new Float32Array(L);
    for (let n = 0; n < L; n++) {
      let acc = mag[0] + mag[M] * Math.cos(Math.PI * (n - half));
      for (let m = 1; m < M; m++) acc += 2 * mag[m] * Math.cos(Math.PI * m * (n - half) / M);
      h[n] = (acc / (2 * M)) * (0.54 - 0.46 * Math.cos(TAU * n / (L - 1)));
    }
    cache[sr] = h;
  }
  const L = h.length, half = (L - 1) >> 1, src = x.slice();
  for (let n = 0; n < x.length; n++) {
    let acc = 0;
    const k0 = Math.max(0, n + half - (x.length - 1)), k1 = Math.min(L - 1, n + half);
    for (let k = k0; k <= k1; k++) acc += h[k] * src[n + half - k];
    x[n] = acc;
  }
}

export function renderVoice(segs, T, P, E, sr, seed, opts = {}) {
  const R = prng(seed);
  const nF = Math.ceil((T + 0.2) / FR) + 2;
  const N = Math.ceil((T + 0.15) * sr);
  const mk = (v = 0) => new Float32Array(nF).fill(v);
  const sh = Math.max(0, Math.min(1, P.shrill || 0));
  // a voice base (voiceBases.js) is the first layer: its own vowels, resonances, source and colour.
  // The profile's settings then move the voice away from it (at the base's defaults: the base itself)
  const B = opts.base, BD = B?.defaults;
  const fs = (B ? P.formant / BD.formant : P.formant) * (1 + 0.12 * sh);
  const bright = opts.bright;
  const whisper = !!E.whisper;
  const breath = B ? Math.max(0, B.noise + opts.breath - BD.breath) : opts.breath;
  // formant targets of the generic (adult male) tables, in this base's own vowel space
  const mapF = !B ? (v) => v : (v, ph) => B.V[ph] || [v[0] * B.r[0], v[1] * B.r[1], v[2] * B.r[2]];
  const amp = opts.amp;
  const open = E.open || 1;

  // ---- parameter targets, frame by frame ----
  const f0 = mk(0), AV = mk(0), AH = mk(0), AF = mk(0), BU = mk(0), FF = mk(4000), FQ = mk(2), NAS = mk(0);
  const Ft = [mk(500 * fs), mk(1500 * fs), mk(2500 * fs)];
  const fi = (t) => Math.max(0, Math.min(nF - 1, Math.round(t / FR)));
  const fill = (arr, a, e, v) => { for (let i = fi(a); i < fi(e); i++) arr[i] = typeof v === 'function' ? v((i * FR - a) / Math.max(1e-4, e - a)) : v; };
  let cur = [500, 1500, 2500];
  const setF = (vals, a, e, mapped) => { const m = mapped ? vals : mapF(vals); for (let k = 0; k < 3; k++) fill(Ft[k], a, e, m[k] * fs); cur = m; };
  const f0anch = []; // [t, hz]
  const bumps = []; // micro-prosody: [t, factor]
  let prev = null;
  for (const s of segs) {
    const a = s.t, e = s.t + s.d, after = prev; prev = s;
    if (s.kind === 'pause') { setF(cur, a, e, 1); continue; }
    if (s.kind === 'vowel') {
      const lvl = (s.reduced ? 0.5 : 0.62 + 0.38 * s.stress) * (s.emph ? 1.15 : 1);
      const vl = after?.kind === 'cons' && !after.cons.v && ['plosive', 'affric', 'fric', 'h'].includes(after.cons.t);
      const vot = after?.kind === 'cons' && after.cons.t === 'plosive' && !after.cons.v ? Math.min(0.045, s.d * 0.35) : 0;
      // voicing: a quick rise, then a gentle sag (a long final sag at a phrase end)
      const endK = s.last || s.f1 ? 0.35 : 0.82;
      fill(AV, a + vot, e, (x) => lvl * (x < 0.12 ? 0.55 + 0.45 * (x / 0.12) : 1 - (1 - endK) * ((x - 0.12) / 0.88)));
      if (vot) fill(AH, a, a + vot, 0.45);
      fill(AH, a + vot, e, breath * lvl * 0.5);
      // F1 kept above the pitch (high voices), and opened up in a shout
      const tune = (v) => [Math.max(v[0] * open, (s.f0 * 1.12) / fs), v[1], v[2]];
      if (s.F2) { setF(tune(mapF(s.F)), a, a + s.d * 0.4, 1); setF(tune(mapF(s.F2)), a + s.d * 0.4, e, 1); } else setF(tune(mapF(s.F, s.ph)), a, e, 1);
      f0anch.push([a + s.d * (s.f1 ? 0.35 : 0.5), s.f0]);
      if (s.f1) f0anch.push([a + s.d * 0.95, s.f1]);
      // after a voiceless consonant the pitch starts a little high; after a voiced one a little low
      if (after?.kind === 'cons') bumps.push([a + vot, vl ? 1.06 : after.cons.v && after.cons.t !== 'liquid' && after.cons.t !== 'nasal' ? 0.97 : 1]);
      continue;
    }
    const c = s.cons;
    const loc = c.loc ? mapF([300, c.loc[1], c.loc[2]]) : [300 * (B ? B.r[0] : 1), cur[1], cur[2]];
    if (c.t === 'plosive' || c.t === 'affric') {
      setF(loc, a, e, 1);
      fill(AV, a, e, c.v ? 0.12 : 0); // voice bar under a voiced closure
      const rel = c.t === 'affric' ? a + s.d * 0.4 : e - 0.012;
      fill(FF, rel, e + 0.03, c.f); fill(FQ, rel, e + 0.03, c.t === 'affric' ? 2 : 1.4);
      if (c.t === 'affric') fill(AF, rel, e, 0.5);
      else { const i0 = fi(rel); for (let i = i0; i < Math.min(nF, i0 + 14); i++) BU[i] = Math.max(BU[i], (c.v ? 0.55 : 0.9) * Math.exp(-(i - i0) * FR / 0.007)); }
    } else if (c.t === 'fric') {
      setF(loc, a, e, 1);
      fill(AV, a, e, c.v ? 0.3 : 0);
      fill(FF, a, e, c.f); fill(FQ, a, e, c.q ?? 2);
      fill(AF, a, e, Math.min(1, (c.g ?? 0.16) * 3.2));
    } else if (c.t === 'h') {
      fill(AH, a, e, 0.55);
    } else if (c.t === 'nasal') {
      const F = c.F || [280, 1300, 2500];
      setF([250, F[1], F[2]], a, e);
      fill(AV, a, e, 0.5); fill(NAS, a, e, 1);
    } else { // liquids and glides
      const F = c.F || [380, cur[1] > 1600 * (B ? B.r[1] : 1) ? 2100 : 1000, 2400];
      setF(F, a, e);
      fill(AV, a, e, 0.62);
    }
  }
  // pitch: through the vowel anchors, held across consonants and pauses
  if (!f0anch.length) f0anch.push([0, P.pitch]);
  for (let i = 0, k = 0; i < nF; i++) {
    const t = i * FR;
    while (k < f0anch.length - 1 && f0anch[k + 1][0] <= t) k++;
    const [ta, fa] = f0anch[k], [tb, fb] = f0anch[Math.min(k + 1, f0anch.length - 1)];
    f0[i] = t <= ta ? fa : t >= tb ? fb : fa + (fb - fa) * ((t - ta) / (tb - ta));
  }
  smooth(f0, 0.025);
  for (const [t, k] of bumps) { const i0 = fi(t); for (let i = i0; i < Math.min(nF, i0 + 25); i++) f0[i] *= 1 + (k - 1) * Math.exp(-(i - i0) * FR / 0.035); }
  // the movements themselves: amplitudes fast, the tongue and jaw slower
  smooth(AV, 0.006); smooth(AH, 0.008); smooth(AF, 0.005); smooth(NAS, 0.012);
  for (const t of Ft) smooth(t, 0.016);

  // ---- voice settings ----
  const rasp = Math.max(0, (P.rasp || 0) + (E.rasp || 0));
  const dr = B ? rasp - BD.rasp : rasp, db = B ? bright - BD.bright : bright, dbr = B ? opts.breath - BD.breath : breath;
  const jitter = Math.max(0.002, (B ? B.jit : 0.006) + dr * 0.03); // cycle-to-cycle period variation
  const shimmer = Math.max(0.005, (B ? B.shim : 0.015) + dr * 0.1); // cycle-to-cycle strength variation
  // open quotient: breathy voices stay open longer (softer, darker), pressed/loud voices shorter (brighter)
  const oq = Math.max(0.35, Math.min(0.85, (B ? B.oq : 0.62) + dbr * 0.6 - db * 0.12 - (E.bright || 0) * 0.15));
  // extra tilt: a one-pole low-pass mixed into the source
  const tiltK = Math.max(0, Math.min(0.9, (B ? B.tilt : 0.24) - 0.35 * db + dbr * 0.4));
  const fac = 1 / sr;
  const trem = E.tremble ? 0.03 : 0;
  const baseF0 = P.pitch;

  // ---- render ---- (the inner loop is written with plain locals: it runs ~20k times per second of speech)
  const out = new Float32Array(N);
  const rc = { A: 0, B: 0, C: 0 };
  let A1 = 0, B1 = 0, C1 = 0, A2 = 0, B2 = 0, C2 = 0, A3 = 0, B3 = 0, C3 = 0, A4 = 0, B4 = 0, C4 = 0, A5 = 0, B5 = 0, C5 = 0;
  let y11 = 0, y12 = 0, y21 = 0, y22 = 0, y31 = 0, y32 = 0, y41 = 0, y42 = 0, y51 = 0, y52 = 0;
  let nA = 1, nB = 0, nC = 0, nx1 = 0, nx2 = 0; // nasal zero
  let pA = 1, pB = 0, pC = 0, py1 = 0, py2 = 0; // nasal pole
  let fb0 = 0, fb2 = 0, fa1 = 0, fa2 = 0, fx1 = 0, fx2 = 0, fy1 = 0, fy2 = 0; // frication band-pass
  let pre = 0; // higher-pole correction: the formants above F5 that a cascade leaves out (+6 dB/oct)
  let pt = 1, T0 = 0.01, Te = 0.006, pAmp = 1, odd = false, tl = 0, drift = 0, nPrev = 0;
  const F4 = Math.min((B ? B.F45[0] : 3650) * fs, sr * 0.45), F5 = Math.min((B ? B.F45[1] : 4750) * fs, sr * 0.45);
  const bwK = 1 - 0.25 * sh, bw = B?.bw || [1, 1, 1, 1, 1], frK = B?.fric || 1;
  const spf = Math.round(FR * sr), ispf = 1 / spf;
  const keep = 1 - tiltK, wAsp = whisper ? 0.5 : 1.3;
  res(rc, F4, 250 * bwK * bw[3], sr); A4 = rc.A; B4 = rc.B; C4 = rc.C;
  res(rc, F5, 320 * bwK * bw[4], sr); A5 = rc.A; B5 = rc.B; C5 = rc.C;
  res(rc, 270, 100, sr); pA = rc.A; pB = rc.B; pC = rc.C;
  let xs = (seed * 2654435761 >>> 0) || 7; // inline xorshift for the noise
  let i = 0, k = 0, av0 = 0, dav = 0, ah0 = 0, dah = 0, af0 = 0, daf = 0, hz0 = 0, dhz = 0;
  for (let n = 0; n < N; n++) {
    if (k === 0) {
      i = Math.min(nF - 2, (n * ispf) | 0);
      // formants and bandwidths for this frame (bandwidths widen with an open, breathy glottis and a high pitch)
      const F1 = Ft[0][i], F2 = Ft[1][i], F3 = Ft[2][i];
      const op = breath * 120 + Math.max(0, f0[i] - 200) * 0.12;
      res(rc, F1, (55 + 0.06 * F1 + op) * bwK * bw[0], sr); A1 = rc.A; B1 = rc.B; C1 = rc.C;
      res(rc, F2, (70 + 0.05 * F2 + op * 0.5) * bwK * bw[1], sr); A2 = rc.A; B2 = rc.B; C2 = rc.C;
      res(rc, F3, (110 + 0.04 * F3) * bwK * bw[2], sr); A3 = rc.A; B3 = rc.B; C3 = rc.C;
      // nasal: a zero that sits on the pole in vowels (they cancel) and moves away in nasals
      const nk = NAS[i];
      res(rc, 270 + nk * 480, 100 + nk * 80, sr); nA = rc.A; nB = rc.B; nC = rc.C;
      const f = Math.min(FF[i] * frK * (0.92 + 0.08 * fs), sr * 0.45), q = FQ[i];
      const w0 = TAU * f / sr, al = Math.sin(w0) / (2 * q), a0 = 1 + al;
      fb0 = al / a0; fb2 = -al / a0; fa1 = -2 * Math.cos(w0) / a0; fa2 = (1 - al) / a0;
      // per-sample linear interpolation of the amplitudes and pitch across this frame
      av0 = AV[i]; dav = (AV[i + 1] - av0) * ispf; ah0 = AH[i]; dah = (AH[i + 1] - ah0) * ispf;
      af0 = AF[i] + BU[i]; daf = (AF[i + 1] - AF[i]) * ispf; hz0 = f0[i]; dhz = (f0[i + 1] - hz0) * ispf;
    }
    const av = av0 + dav * k, ah = ah0 + dah * k, af = af0 + daf * k;
    if (++k === spf) k = 0;
    // ---- glottal source ----
    pt += fac;
    if (pt >= T0) {
      pt -= T0;
      let hz = hz0 + dhz * k;
      // slow drift (a random walk pulled back to the target) + this cycle's jitter
      drift = drift * 0.97 + R.n() * 0.004;
      const lowEnd = hz < baseF0 * 0.78; // creak at the bottom of a falling phrase end
      const j = jitter * (lowEnd ? 2.5 : 1);
      hz *= 1 + drift + (trem ? trem * Math.sin(TAU * 7 * n / sr) : 0);
      T0 = 1 / Math.max(40, hz * (1 + j * R.n()));
      odd = !odd;
      if (lowEnd && rasp + 0.15 > R.u() * 0.6 && odd) T0 *= 1.12; // irregular, creaky periods
      Te = oq * T0;
      pAmp = Math.max(0.2, 1 + shimmer * R.n()) * (rasp > 0.2 && odd ? 1 - 0.3 * (rasp - 0.2) : 1);
    }
    const openPh = pt < Te;
    let g = 0;
    if (openPh && !whisper) { const x = pt / Te; g = (2 * x - 3 * x * x) * 2.2 * pAmp * av; }
    tl += (g - tl) * keep; // spectral tilt
    // breath: noise that puffs with the open phase of each cycle
    xs ^= xs << 13; xs ^= xs >>> 17; xs ^= xs << 5;
    const wn = (xs >>> 0) / 2147483648 - 1;
    const pulse = openPh ? 1 : 0.3;
    let x = tl + wn * (ah * 0.12 * pulse + (whisper ? av * 0.22 : av * breath * 0.05 * pulse));
    // ---- tract: nasal zero, nasal pole, then F5..F1 ----
    let y = (x - nB * nx1 - nC * nx2) / nA; nx2 = nx1; nx1 = x;
    y = pA * y + pB * py1 + pC * py2; py2 = py1; py1 = y;
    y = A5 * y + B5 * y51 + C5 * y52; y52 = y51; y51 = y;
    y = A4 * y + B4 * y41 + C4 * y42; y42 = y41; y41 = y;
    y = A3 * y + B3 * y31 + C3 * y32; y32 = y31; y31 = y;
    y = A2 * y + B2 * y21 + C2 * y22; y22 = y21; y21 = y;
    y = A1 * y + B1 * y11 + C1 * y12; y12 = y11; y11 = y;
    // ---- frication / bursts (radiated: first difference of the noise) ----
    xs ^= xs << 13; xs ^= xs >>> 17; xs ^= xs << 5;
    const fn = (xs >>> 0) / 2147483648 - 1, dn = fn - nPrev; nPrev = fn;
    const fy = fb0 * dn + fb2 * fx2 - fa1 * fy1 - fa2 * fy2; fx2 = fx1; fx1 = dn; fy2 = fy1; fy1 = fy;
    const v = y - 0.86 * pre; pre = y;
    out[n] = v * 3.5 + fy * af * wAsp;
  }
  // ---- clean up: remove DC / rumble, level, gentle limiter ----
  let hx = 0, hy = 0; const hk = Math.exp(-TAU * 70 / sr);
  for (let n = 0; n < N; n++) { const v = out[n]; hy = hk * (hy + v - hx); hx = v; out[n] = hy; }
  if (B?.eq) colour(out, B, sr);
  let s = 0, c = 0; const win = Math.round(0.02 * sr);
  for (let n = 0; n + win < N; n += win) { let e = 0; for (let k = 0; k < win; k++) e += out[n + k] * out[n + k]; e /= win; if (e > 1e-6) { s += e; c++; } }
  // equal loudness for every voice; but a whisper is quiet and a shout loud
  let s2 = 0, c2 = 0;
  for (let n = 0; n + win < N; n += win) { let e = 0; for (let k = 0; k < win; k++) e += out[n + k] * out[n + k]; e /= win; if (e > (s / Math.max(1, c)) * 0.1) { s2 += e; c2++; } }
  const rms = Math.sqrt(s2 / Math.max(1, c2)) || 1;
  const gain = (0.13 * amp) / rms;
  for (let n = 0; n < N; n++) { const v = out[n] * gain; out[n] = Math.tanh(v * 1.2) / 1.2; }
  return out;
}
