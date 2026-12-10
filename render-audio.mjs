// Astral Age Sprint — original synth-pad soundtrack, written for this entry.
// 45 s stereo 44.1 kHz WAV: slow chord pads, soft bells, a low sub root.
// No samples, no borrowed music: every sample is a summed sine.
import fs from 'node:fs';
const SR = 44100, DUR = 45, CH = 2;
const out = Buffer.alloc(SR * DUR * CH * 2);
// Chord per 9 s scene: [root, third, fifth, seventh/ninth] in Hz.
const CHORDS = [
  [110.00, 164.81, 246.94, 311.13], // Am9-ish: A2 E3 B3 Eb4
  [87.31, 174.61, 220.00, 261.63], // Fmaj7: F2 F3 A3 C4
  [130.81, 196.00, 246.94, 329.63], // Cmaj7: C3 G3 B3 E4
  [98.00, 146.83, 246.94, 293.66], // G6: G2 D3 B3 D4
  [110.00, 164.81, 246.94, 311.13], // Am9 again
];
// Soft bell notes drifting over the pads (pentatonic, one every ~1.5 s).
const BELLS = [];
for (let i = 0; i < 30; i++) {
  const scale = [440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  BELLS.push({ t: 0.8 + i * 1.5, f: scale[(i * 5 + 2) % scale.length] * (i % 7 === 3 ? 0.5 : 1) });
}
function env(t, a, r, dur) {
  if (t < 0 || t > dur) return 0;
  const atk = Math.min(1, t / a), rel = Math.min(1, (dur - t) / r);
  return Math.min(atk, rel);
}
for (let n = 0; n < SR * DUR; n++) {
  const t = n / SR;
  const ci = Math.min(4, Math.floor(t / 9));
  const ct = t - ci * 9;
  const chord = CHORDS[ci];
  let s = 0;
  // Pad: each chord tone as a sine with a slow swell, plus a shimmering octave.
  for (let v = 0; v < chord.length; v++) {
    const f = chord[v];
    const a = env(ct, 2.5, 2.5, 9) * (v === 0 ? 0.20 : 0.11);
    s += a * Math.sin(2 * Math.PI * f * t);
    s += a * 0.35 * Math.sin(2 * Math.PI * f * 2 * t + 0.4); // octave shimmer
  }
  // Sub root, one octave below.
  s += 0.10 * env(ct, 3, 3, 9) * Math.sin(2 * Math.PI * (chord[0] / 2) * t);
  // Bells: sine with exponential decay, panned by index.
  let bell = 0, pan = 0;
  for (let b = 0; b < BELLS.length; b++) {
    const dt = t - BELLS[b].t;
    if (dt > 0 && dt < 2.2) {
      const d = Math.exp(-dt * 2.4) * 0.16;
      bell += d * Math.sin(2 * Math.PI * BELLS[b].f * dt);
      bell += d * 0.4 * Math.sin(2 * Math.PI * BELLS[b].f * 2.76 * dt);
      pan = (b % 2 === 0 ? -0.3 : 0.3);
    }
  }
  // Gentle overall fade in/out.
  const master = env(t, 1.2, 3.5, DUR) * 0.85;
  const left = (s * 0.8 + bell * (1 - pan)) * master;
  const right = (s * 0.8 + bell * (1 + pan)) * master;
  const li = Math.max(-1, Math.min(1, left)), ri = Math.max(-1, Math.min(1, right));
  out.writeInt16LE(Math.round(li * 32767), n * 4);
  out.writeInt16LE(Math.round(ri * 32767), n * 4 + 2);
}
// WAV header (PCM16 stereo).
const hdr = Buffer.alloc(44);
hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + out.length, 4); hdr.write('WAVE', 8);
hdr.write('fmt ', 12); hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(2, 22);
hdr.writeUInt32LE(SR, 24); hdr.writeUInt32LE(SR * 4, 28); hdr.writeUInt16LE(4, 32); hdr.writeUInt16LE(16, 34);
hdr.write('data', 36); hdr.writeUInt32LE(out.length, 40);
fs.writeFileSync(process.argv[2] || 'audio.wav', Buffer.concat([hdr, out]));
process.stderr.write(`wrote audio ${DUR}s stereo ${SR}Hz\n`);
