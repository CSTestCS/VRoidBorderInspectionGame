#!/usr/bin/env python3
# Fit voice bases: one recorded speaker -> one base for the game's formant synthesizer.
#
# Each speaker reads the reference sentence (see SENT in render.mjs) once, in their normal voice, into
# a mono WAV (22.05 kHz or more; quiet room, no music). The script lines the recording up with the
# synthesizer saying the same sentence, measures the speaker's own vowels, higher resonances,
# glottal source (open quotient from H1-H2, jitter, shimmer, breath noise from HNR) and long-term
# spectrum, then refits the synthesizer against the recording a few times and keeps what's left of
# the spectrum as a colour EQ. Only that one speaker's clip goes into their base.
#
# usage: python3 tools/voicebase/fit.py <wav dir> <speakers.json> [speaker_id ...]
#   speakers.json: [["f20a", "Woman, 20s", "file name without .wav", "female", "young|adult|old"], ...]
# needs: numpy, scipy, praat-parselmouth, node. Writes tools/voicebase/bases.json and src/js/voiceBases.js.
import sys, json, subprocess, os
import numpy as np
import parselmouth as pm
from parselmouth.praat import call
from scipy.spatial.distance import cdist

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WAV = sys.argv[1] if len(sys.argv) > 1 else '.'
WORK = os.path.join(os.environ.get('TMPDIR', '/tmp'), 'voicebase-fit')
SR = 22050
PV = {'AA': [730, 1090, 2440], 'AE': [660, 1720, 2410], 'AH': [640, 1190, 2390], 'AO': [570, 840, 2410], 'EH': [530, 1840, 2480],
      'ER': [490, 1350, 1690], 'IH': [390, 1990, 2550], 'IY': [270, 2290, 3010], 'UH': [440, 1020, 2240], 'UW': [300, 870, 2240], 'AX': [500, 1500, 2500]}
SPEAKERS = [tuple(x) for x in json.load(open(sys.argv[2]))] if len(sys.argv) > 2 else []
THIRD = 1000 * 2 ** (np.arange(-10, 11) / 3)  # 1/3-octave centres ~100 Hz .. 10 kHz
THIRD = THIRD[(THIRD >= 90) & (THIRD <= 9500)]


def trim(snd):
    I = snd.to_intensity(minimum_pitch=100, time_step=0.01)
    v = I.values[0]; t = I.xs()
    on = np.where(v > np.percentile(v, 95) - 30)[0]
    a, b = max(0, t[on[0]] - 0.05), min(snd.duration, t[on[-1]] + 0.05)
    return snd.extract_part(a, b, pm.WindowShape.RECTANGULAR, 1, False)


def pitch_of(snd, sex):
    floor, ceil = (70, 330) if sex == 'male' else (130, 700)
    return snd.to_pitch_ac(time_step=0.01, pitch_floor=floor, pitch_ceiling=ceil, voicing_threshold=0.5)


def measure(path, sex):
    snd = trim(pm.Sound(path))
    if snd.sampling_frequency != SR: snd = snd.resample(SR)
    x = snd.values[0]
    P = pitch_of(snd, sex)
    f0 = P.selected_array['frequency']; tp = P.xs()
    v = f0 > 0; fv = f0[v]; med = float(np.median(fv))
    out = dict(dur=snd.duration, f0=med, sd_st=float(np.std(12 * np.log2(fv / med))))
    floor, ceil = (70, 330) if sex == 'male' else (130, 700)
    pp = call(snd, 'To PointProcess (periodic, cc)', floor, ceil)
    out['jit'] = 100 * call(pp, 'Get jitter (local)', 0, 0, 0.0001, 0.02, 1.3)
    out['shim'] = 100 * call([snd, pp], 'Get shimmer (local)', 0, 0, 0.0001, 0.02, 1.3, 1.6)
    h = snd.to_harmonicity_cc(time_step=0.01, minimum_pitch=floor).values[0]
    out['hnr'] = float(np.median(h[h > -50]))
    # H1-H2 and the long-term spectrum of the voiced, loud frames
    n = 1024; win = np.hanning(n); fr = np.fft.rfftfreq(n, 1 / SR)
    I = snd.to_intensity(minimum_pitch=floor, time_step=0.01)
    iv = I.values[0]; it = I.xs(); thr = np.percentile(iv, 90) - 18
    h12, acc, cnt = [], np.zeros(len(fr)), 0
    for t, f in zip(tp, f0):
        if f <= 0: continue
        if iv[min(len(iv) - 1, np.searchsorted(it, t))] < thr: continue
        c = int(t * SR)
        if c - n // 2 < 0 or c + n // 2 > len(x): continue
        S = np.abs(np.fft.rfft(x[c - n // 2: c + n // 2] * win)) ** 2
        acc += S; cnt += 1
        pk = lambda hz: S[np.abs(fr - hz) <= max(hz * 0.1, 1.5 * SR / n)].max()
        h12.append(10 * np.log10(pk(f) / pk(2 * f) + 1e-12))
    out['h1h2'] = float(np.median(h12))
    ltas = acc / max(1, cnt)
    bands = []
    for c in THIRD:
        m = (fr >= c / 2 ** (1 / 6)) & (fr < c * 2 ** (1 / 6))
        bands.append(10 * np.log10(ltas[m].mean() + 1e-20))
    out['ltas'] = np.array(bands)
    out['snd'] = snd
    return out


def mfcc(snd):
    m = snd.to_mfcc(number_of_coefficients=13, window_length=0.025, time_step=0.01)
    A = m.to_array()[1:].T
    A = (A - A.mean(0)) / (A.std(0) + 1e-6)
    return A, np.array([m.frame_number_to_time(i + 1) for i in range(A.shape[0])])


def dtw_map(sa, sb):
    """time warp from sound a (synth) to sound b (recording): returns f(t_a) -> t_b"""
    A, ta = mfcc(sa); Bm, tb = mfcc(sb)
    C = cdist(A, Bm)
    n, m = C.shape
    D = np.full((n + 1, m + 1), np.inf); D[0, 0] = 0
    band = 0.2
    for i in range(1, n + 1):
        jc = i * m / n; j0 = max(1, int(jc - band * m)); j1 = min(m, int(jc + band * m))
        Ci = C[i - 1]; Dp = D[i - 1]; Di = D[i]
        for j in range(j0, j1 + 1):
            a = Dp[j - 1]; b = Dp[j]; c = Di[j - 1]
            Di[j] = Ci[j - 1] + (a if a <= b and a <= c else b if b <= c else c)
    i, j, path = n, m, []
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        k = np.argmin([D[i - 1, j - 1], D[i - 1, j], D[i, j - 1]])
        if k == 0: i, j = i - 1, j - 1
        elif k == 1: i -= 1
        else: j -= 1
    path = np.array(path[::-1])
    pa, pb = ta[path[:, 0]], tb[path[:, 1]]
    return lambda t: float(np.interp(t, pa, pb))


def render(items, bases, tag):
    os.makedirs(WORK, exist_ok=True)
    cfg = os.path.join(WORK, tag + '.json')
    json.dump({'items': items, 'bases': bases}, open(cfg, 'w'))
    subprocess.run(['node', os.path.join(HERE, 'render.mjs'), cfg, WORK], check=True, capture_output=True)


def vowel_tables(rec, syn_path, segs, sex, tshift):
    f0 = rec['f0']
    """measure F1-F5 of the recording at each vowel of the synth timeline (warped by DTW)"""
    snd = rec['snd']
    syn = trim(pm.Sound(syn_path))
    warp = dtw_map(syn, snd)
    ceil = 5000 if sex == 'male' else (6000 if rec['f0'] > 330 else 5500)
    fm = snd.to_formant_burg(time_step=0.005, max_number_of_formants=5, maximum_formant=ceil)
    tok = {}
    for s in segs:
        if s['k'] != 'vowel' or s['ph'] not in PV or s['d'] < 0.045: continue
        tc = warp(s['t'] + s['d'] / 2 - tshift)
        vals = []
        for dt in (-0.012, 0, 0.012):
            vals.append([fm.get_value_at_time(k, tc + dt) for k in (1, 2, 3)])
        F = np.nanmedian(np.array(vals, float), axis=0)
        if np.all(np.isfinite(F)): tok.setdefault(s['ph'], []).append(F)
    # F4 / F5 over all voiced frames
    hi = [[fm.get_value_at_time(k, t) for k in (4, 5)] for t in np.arange(0.05, snd.duration - 0.05, 0.01)]
    hi = np.array(hi, float); hi = hi[np.all(np.isfinite(hi), axis=1)]
    F45 = np.median(hi, axis=0)
    # reject tokens far from this speaker's typical scaling of the table (tracking errors)
    allr = np.array([np.log(np.array(F) / PV[ph]) for ph, L in tok.items() for F in L])
    gr = np.median(allr, axis=0)
    V, kept = {}, []
    for ph, L in tok.items():
        good = [F for F in L if np.all(np.abs(np.log(np.array(F) / PV[ph]) - gr)[:2] < 0.38)]
        if not good: continue
        meas = np.median(np.array(good), axis=0)
        prior = np.array(PV[ph]) * np.exp(gr)
        w = min(0.85, 0.45 + 0.15 * len(good)) * float(np.clip((420 - f0) / 160, 0.35, 1))  # more tokens: more trust; a high voice's F1 tracks its harmonics: less
        V[ph] = [int(round(v)) for v in np.exp(w * np.log(meas) + (1 - w) * np.log(prior))]
        kept += [np.log(np.array(F) / PV[ph]) for F in good]
    r = np.exp(np.median(np.array(kept), axis=0)) if kept else np.exp(gr)
    return V, [round(float(x), 3) for x in r], [int(F45[0]), int(max(F45[1], F45[0] + 500))], {k: len(v) for k, v in tok.items()}


def fit(spk):
    sid, label, fname, sex, age = spk
    rec = measure(os.path.join(WAV, fname + '.wav'), sex)
    female = sex == 'female'
    # first pass: the plain synthesizer at this speaker's pitch, to get a timeline to align against
    prof0 = {'pitch': rec['f0'], 'formant': 1.12 if female else 1.0, 'rate': 1.0, 'breath': 0.08, 'rasp': 0.1, 'accent': 6 if female else 5.5, 'bright': 0.85 if female else 0.35, 'shrill': 0, 'range': 0.2 if female else 0.14}
    render([{'name': sid + '_plain', 'sex': sex, 'profile': prof0}], {}, sid + '_plain')
    segs = json.load(open(os.path.join(WORK, sid + '_plain.segs.json')))
    syn0 = pm.Sound(os.path.join(WORK, sid + '_plain.wav'))
    # trim() shifts the synth's time axis: find by how much
    I = syn0.to_intensity(minimum_pitch=100, time_step=0.01); v = I.values[0]; t = I.xs()
    on = np.where(v > np.percentile(v, 95) - 30)[0]; tshift = max(0, t[on[0]] - 0.05)
    V, r, F45, ntok = vowel_tables(rec, os.path.join(WORK, sid + '_plain.wav'), segs, sex, tshift)
    tract = float(np.exp(np.mean(np.log([r[1], r[2], F45[0] / 3650]))))
    B = {'id': sid, 'label': label, 'sex': sex, 'age': age, 'V': V, 'r': r, 'F45': F45, 'bw': [1, 1, 1, 1, 1],
         'oq': 0.62, 'tilt': 0.0, 'jit': 0.006, 'shim': 0.015, 'noise': 0.08, 'fric': 1.0, 'eq': None,
         'defaults': {'pitch': rec['f0'], 'formant': round(tract, 3), 'rate': 1.0, 'breath': 0.08, 'rasp': 0.1, 'accent': prof0['accent'], 'bright': prof0['bright'], 'range': prof0['range']}}
    log = []
    for it in range(9):
        D = B['defaults']
        B['tilt'] = max(0, min(0.9, 0.24 - 0.35 * D['bright'] + 0.4 * B['noise']))
        D['breath'] = B['noise']
        D['rasp'] = round(max(0, min(0.2, (B['jit'] - 0.006) / 0.03)), 3)  # shown on the slider; kept low so the base isn't creaky
        prof = {**D, 'base': sid, 'shrill': 0, 'female': female, 'seed': 7}
        render([{'name': sid + '_fit', 'profile': prof}], {sid: B}, sid + '_fit')
        s = measure(os.path.join(WORK, sid + '_fit.wav'), sex)
        log.append({k: round(s[k], 2) for k in ('f0', 'sd_st', 'jit', 'shim', 'hnr', 'h1h2', 'dur')})
        # prosody defaults (where the base starts; the sliders move from there)
        D['pitch'] = float(D['pitch'] * (rec['f0'] / s['f0']) ** 0.9)
        D['rate'] = float(np.clip(D['rate'] * (s['dur'] / rec['dur']) ** 0.9, 0.7, 1.4))
        q = (rec['sd_st'] / s['sd_st']) ** 0.8
        D['accent'] = float(np.clip(D['accent'] * q, 2, 7.5)); D['range'] = float(np.clip(D['range'] * q ** 0.5, 0.06, 0.3))
        # source
        B['jit'] = float(np.clip(B['jit'] * (rec['jit'] / s['jit']) ** 0.8, 0.003, 0.013))
        B['shim'] = float(np.clip(B['shim'] * (rec['shim'] / s['shim']) ** 0.7, 0.005, 0.08))
        B['noise'] = float(np.clip(B['noise'] + 0.012 * (s['hnr'] - rec['hnr']), 0, 0.25))  # low HNR in a recording is partly room and mic noise
        B['oq'] = float(np.clip(B['oq'] + 0.02 * (rec['h1h2'] - s['h1h2']), 0.4, 0.85))
        # colour: whatever of the long-term spectrum is still different (from the 3rd pass on)
        if it >= 3:
            d = rec['ltas'] - s['ltas']
            mid = (THIRD >= 300) & (THIRD <= 3000)
            d = d - d[mid].mean()
            d = np.convolve(np.pad(d, 1, mode='edge'), [0.25, 0.5, 0.25], mode='valid')  # smooth across bands
            lim = np.where((THIRD < 150) | (THIRD > 7000), 6, 12)  # the ends carry the microphone more than the voice
            g = np.array(B['eq']['g']) if B['eq'] else np.zeros(len(THIRD))
            g = np.clip(g + 0.8 * d, -lim, lim)
            B['eq'] = {'f': [int(round(f)) for f in THIRD], 'g': [round(float(x), 2) for x in g]}
    final = {k: round(rec[k], 2) for k in ('f0', 'sd_st', 'jit', 'shim', 'hnr', 'h1h2', 'dur')}
    ltas_err = float(np.sqrt(np.mean(((rec['ltas'] - s['ltas']) - (rec['ltas'] - s['ltas'])[(THIRD >= 300) & (THIRD <= 3000)].mean()) ** 2)))
    D = B['defaults']
    for k in ('pitch', 'rate', 'accent', 'range'): D[k] = round(D[k], 3 if k != 'pitch' else 1)
    for k in ('oq', 'tilt', 'jit', 'shim', 'noise'): B[k] = round(B[k], 4)
    D['breath'] = round(B['noise'], 3)
    print(sid, 'target', final, '\n   synth', log[-1], 'ltas rms', round(ltas_err, 2), 'tokens', ntok, flush=True)
    return B


def write_module(res):
    lines = ['// Voice bases: the sound of a recorded speaker, measured once (offline) and used by the synthesizer',
             '// as the first layer of a voice: its own vowels (V, Hz), the scaling of the generic tables (r), F4/F5,',
             '// glottal source (open quotient, tilt, jitter, shimmer, breath noise) and a colour EQ (1/3-octave dB).',
             '// defaults: the slider values at which a profile sounds exactly like the base.',
             '// Generated by tools/voicebase/fit.py from the speaker\'s recordings: refit rather than edit by hand.',
             'export const VOICE_BASES = {']
    for k, b in res.items(): lines.append(f'  {k}: {json.dumps(b, separators=(",", ":"))},')
    lines.append('};')
    open(os.path.join(ROOT, 'src', 'js', 'voiceBases.js'), 'w').write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    out = os.path.join(HERE, 'bases.json')
    want = set(sys.argv[3:])
    res = json.load(open(out)) if os.path.exists(out) else {}
    for spk in SPEAKERS:
        if want and spk[0] not in want: continue
        res[spk[0]] = fit(spk)
        json.dump(res, open(out, 'w'), indent=1)
    write_module(res)
