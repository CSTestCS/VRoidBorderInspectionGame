// Renders the reference sentence with the game's synthesizer (used by fit.py): wav files + segment timelines
// usage: node render.mjs cfg.json outdir    cfg: {items: [{name, profile, sex?, seed?, emotion?, text?}], bases?}
import fs from 'fs';
const V = await import(new URL('../../src/js/voice.js', import.meta.url));
const SENT = "Wait, who put my cheap brown shoes, the big wet fish, and that thick yellow rug in her car? Oh, I thought the boy's choice of van was a joke, but we should measure it, then keep singing, okay?";
const [cfgPath, out] = process.argv.slice(2);
const cfgs = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
if (cfgs.bases) { const B = (await import(new URL('../../src/js/voiceBases.js', import.meta.url))).VOICE_BASES; Object.assign(B, cfgs.bases); }
fs.mkdirSync(out, { recursive: true });
const sr = 22050;
for (const c of cfgs.items || cfgs) {
  const P = c.profile.seed ? c.profile : { ...V.makeVoiceProfile(c.seed || 7, c.sex || 'female', 'adult'), ...c.profile };
  const { data, segs } = V.renderLine(c.text || SENT, P, sr, { words: true, emotion: c.emotion || 'neutral', seed: 12345 });
  let peak = 1e-6; for (const v of data) peak = Math.max(peak, Math.abs(v));
  const pcm = Buffer.alloc(44 + data.length * 2);
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + data.length * 2, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sr, 24); pcm.writeUInt32LE(sr * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i] / peak * 0.9)) * 32767), 44 + i * 2);
  fs.writeFileSync(`${out}/${c.name}.wav`, pcm);
  fs.writeFileSync(`${out}/${c.name}.segs.json`, JSON.stringify(segs.map((s) => ({ t: s.t, d: s.d, k: s.kind, ph: s.ph || s.cons?.t, f: s.cons?.f }))));
}
console.log('rendered', (cfgs.items || cfgs).length);
