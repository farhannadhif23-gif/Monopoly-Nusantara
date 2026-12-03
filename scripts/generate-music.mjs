/**
 * Procedural multi-instrument Nusantara soundtrack renderer.
 * Renders 4 seamless-loop stereo 16-bit WAV tracks for Monopoli Nusantara v2.0:
 *  - bgm_lobby.wav   (Nusantara Tropical Lounge, 105 BPM)
 *  - bgm_main.wav    (Nusantara Funk / Electro-Gamelan, 120 BPM)
 *  - bgm_tension.wav (Lelang & Duel Taipan, 134 BPM)
 *  - bgm_victory.wav (Pesta Kemenangan Nusantara, 124 BPM)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../apps/mobile/public/audio/music');

const SAMPLE_RATE = 24000;
const TWO_PI = Math.PI * 2;

// Deterministic PRNG for clean, repeatable percussion & shimmer
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

class StereoTrack {
  constructor(bpm, totalBeats) {
    this.bpm = bpm;
    this.beatSec = 60 / bpm;
    this.durationSec = totalBeats * this.beatSec;
    this.length = Math.round(this.durationSec * SAMPLE_RATE);
    this.L = new Float32Array(this.length);
    this.R = new Float32Array(this.length);
    this.rng = createRng(Math.round(bpm * 1000) + totalBeats * 31);
  }

  // Circular mix so tails wrap seamlessly across the loop boundary!
  addSample(idx, valL, valR) {
    const i = ((idx % this.length) + this.length) % this.length;
    this.L[i] += valL;
    this.R[i] += valR;
  }

  panGains(pan) {
    // Equal-power panning: pan in [-1, 1]
    const angle = ((pan + 1) * 0.25) * Math.PI;
    return [Math.cos(angle), Math.sin(angle)];
  }

  // Warm Gamelan Saron / Bonang with authentic ombak shimmer
  playGamelan(beat, midi, durBeats, vol = 0.22, pan = 0, ombakHz = 3.2) {
    const freq = midiToFreq(midi);
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const n = Math.round(Math.max(0.25, durBeats * this.beatSec + 0.45) * SAMPLE_RATE);
    const [gL, gR] = this.panGains(pan);
    const decay = Math.max(0.22, durBeats * this.beatSec * 0.72);

    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.min(1, t / 0.005) * Math.exp(-t / decay);
      const ombak = 1 + 0.14 * Math.sin(TWO_PI * ombakHz * t);
      const fundamental = 0.55 * Math.sin(TWO_PI * freq * t) + 0.45 * Math.sin(TWO_PI * (freq + ombakHz) * t);
      const overtone1 = 0.24 * Math.exp(-t / (decay * 0.35)) * Math.sin(TWO_PI * freq * 2.01 * t);
      const metallic = 0.14 * Math.exp(-t / 0.09) * Math.sin(TWO_PI * freq * 2.76 * t);
      const mallet = 0.09 * Math.exp(-t / 0.014) * Math.sin(TWO_PI * freq * 5.2 * t);
      const s = (fundamental * ombak + overtone1 + metallic + mallet) * env * vol;
      this.addSample(start + i, s * gL, s * gR);
    }
  }

  // Bamboo Angklung with characteristic warm tremolo
  playAngklung(beat, midi, durBeats, vol = 0.18, pan = 0) {
    const freq = midiToFreq(midi);
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const durSec = durBeats * this.beatSec;
    const n = Math.round((durSec + 0.2) * SAMPLE_RATE);
    const [gL, gR] = this.panGains(pan);

    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const atk = Math.min(1, t / 0.025);
      const rel = t < durSec ? 1 : Math.exp(-(t - durSec) / 0.08);
      const trem = 0.72 + 0.28 * Math.sin(TWO_PI * 14.5 * t);
      const s =
        (Math.sin(TWO_PI * freq * t) * 0.72 +
          Math.sin(TWO_PI * freq * 2 * t) * 0.22 +
          Math.sin(TWO_PI * freq * 3 * t) * 0.08) *
        atk *
        rel *
        trem *
        vol;
      this.addSample(start + i, s * gL, s * gR);
    }
  }

  // Warm wooden Marimba / Acoustic Guitar pluck
  playMarimba(beat, midi, durBeats, vol = 0.2, pan = 0) {
    const freq = midiToFreq(midi);
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const decay = Math.max(0.14, durBeats * this.beatSec * 0.55);
    const n = Math.round((decay * 4.5) * SAMPLE_RATE);
    const [gL, gR] = this.panGains(pan);

    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const env = Math.min(1, t / 0.004) * Math.exp(-t / decay);
      const body = Math.sin(TWO_PI * freq * t);
      const h2 = 0.28 * Math.exp(-t / (decay * 0.3)) * Math.sin(TWO_PI * freq * 2 * t);
      const h4 = 0.12 * Math.exp(-t / 0.04) * Math.sin(TWO_PI * freq * 3.98 * t);
      const s = (body + h2 + h4) * env * vol;
      this.addSample(start + i, s * gL, s * gR);
    }
  }

  // Groovy warm bass (round sub + soft pluck harmonic)
  playBass(beat, midi, durBeats, vol = 0.34, pan = 0) {
    const freq = midiToFreq(midi);
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const durSec = durBeats * this.beatSec;
    const n = Math.round((durSec + 0.08) * SAMPLE_RATE);
    const [gL, gR] = this.panGains(pan);

    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const atk = Math.min(1, t / 0.008);
      const bodyEnv = t < durSec ? Math.exp(-t / (durSec * 1.4)) : Math.exp(-(t - durSec) / 0.025) * 0.5;
      const pluck = Math.exp(-t / 0.09);
      const s =
        (Math.sin(TWO_PI * freq * t) * 0.78 +
          Math.sin(TWO_PI * freq * 2 * t) * (0.18 + 0.22 * pluck) +
          Math.sin(TWO_PI * freq * 3 * t) * 0.09 * pluck) *
        atk *
        bodyEnv *
        vol;
      this.addSample(start + i, s * gL, s * gR);
    }
  }

  // Lush warm chord pad / festive brass
  playChordPad(beat, midis, durBeats, vol = 0.12, bright = false) {
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const durSec = durBeats * this.beatSec;
    const n = Math.round((durSec + 0.25) * SAMPLE_RATE);

    for (let mIdx = 0; mIdx < midis.length; mIdx++) {
      const freq = midiToFreq(midis[mIdx]);
      const pan = midis.length > 1 ? -0.45 + (mIdx / (midis.length - 1)) * 0.9 : 0;
      const [gL, gR] = this.panGains(pan);
      const voiceVol = vol / Math.sqrt(midis.length);

      for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const atk = Math.min(1, t / (bright ? 0.045 : 0.14));
        const rel = t < durSec ? 1 : Math.exp(-(t - durSec) / 0.1);
        const vib = 1 + 0.0025 * Math.sin(TWO_PI * 5.1 * t);
        let wave =
          Math.sin(TWO_PI * freq * vib * t) * 0.6 +
          Math.sin(TWO_PI * freq * 1.003 * t) * 0.3 +
          Math.sin(TWO_PI * freq * 2 * t) * (bright ? 0.26 : 0.14);
        if (bright) {
          wave += Math.sin(TWO_PI * freq * 3 * t) * 0.12 + Math.sin(TWO_PI * freq * 4 * t) * 0.06;
        }
        const s = wave * atk * rel * voiceVol;
        this.addSample(start + i, s * gL, s * gR);
      }
    }
  }

  // Deep Nusantara Gong Ageng
  playGong(beat, midi = 38, durBeats = 4, vol = 0.32) {
    const freq = midiToFreq(midi);
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const durSec = durBeats * this.beatSec;
    const n = Math.round((durSec + 1.2) * SAMPLE_RATE);

    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const atk = Math.min(1, t / 0.04);
      const env = Math.exp(-t / (durSec * 0.65));
      const ombak = 0.78 + 0.22 * Math.sin(TWO_PI * 2.1 * t);
      const s =
        (Math.sin(TWO_PI * freq * t) * 0.72 +
          Math.sin(TWO_PI * freq * 1.5 * t) * 0.22 * Math.exp(-t / 1.1) +
          Math.sin(TWO_PI * freq * 2.02 * t) * 0.14 * Math.exp(-t / 0.7)) *
        atk *
        env *
        ombak *
        vol;
      this.addSample(start + i, s * 0.72, s * 0.72);
    }
  }

  // Indonesian Kendang ("dung" low / "tak" slap / "ket" mid)
  playKendang(beat, kind = 'dung', vol = 0.26, pan = 0) {
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const [gL, gR] = this.panGains(pan);

    if (kind === 'dung') {
      const n = Math.round(0.24 * SAMPLE_RATE);
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const f = 82 + 95 * Math.exp(-t / 0.032);
        phase += TWO_PI * f / SAMPLE_RATE;
        const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.095);
        const s = (Math.sin(phase) + 0.18 * Math.sin(phase * 2)) * env * vol;
        this.addSample(start + i, s * gL, s * gR);
      }
    } else if (kind === 'tak') {
      const n = Math.round(0.11 * SAMPLE_RATE);
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const f = 320 + 240 * Math.exp(-t / 0.012);
        phase += TWO_PI * f / SAMPLE_RATE;
        const env = Math.min(1, t / 0.0015) * Math.exp(-t / 0.028);
        const noise = (this.rng() * 2 - 1) * 0.35 * Math.exp(-t / 0.015);
        const s = (Math.sin(phase) * 0.7 + noise) * env * vol;
        this.addSample(start + i, s * gL, s * gR);
      }
    } else {
      // ket (mid bounce)
      const n = Math.round(0.14 * SAMPLE_RATE);
      let phase = 0;
      for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        const f = 175 + 110 * Math.exp(-t / 0.02);
        phase += TWO_PI * f / SAMPLE_RATE;
        const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.048);
        const s = Math.sin(phase) * env * vol;
        this.addSample(start + i, s * gL, s * gR);
      }
    }
  }

  // Modern punchy kick
  playKick(beat, vol = 0.36) {
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const n = Math.round(0.22 * SAMPLE_RATE);
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const f = 48 + 115 * Math.exp(-t / 0.024);
      phase += TWO_PI * f / SAMPLE_RATE;
      const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.085);
      const click = Math.exp(-t / 0.005) * 0.25;
      const s = (Math.sin(phase) + click) * env * vol;
      this.addSample(start + i, s * 0.72, s * 0.72);
    }
  }

  // Airy hi-hat / tropical shaker
  playShaker(beat, vol = 0.08, pan = 0.25, open = false) {
    const start = Math.round(beat * this.beatSec * SAMPLE_RATE);
    const decay = open ? 0.095 : 0.028;
    const n = Math.round(decay * 4.5 * SAMPLE_RATE);
    const [gL, gR] = this.panGains(pan);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const raw = this.rng() * 2 - 1;
      // Simple 1-pole high-pass so shaker sounds airy & crisp
      const hp = raw - prev * 0.82;
      prev = raw;
      const env = Math.min(1, t / 0.002) * Math.exp(-t / decay);
      const s = hp * env * vol;
      this.addSample(start + i, s * gL, s * gR);
    }
  }

  // Circular stereo slap/hall reverb (seamlessly wraps across loop boundary)
  applyCircularReverb(wet = 0.22) {
    const d1 = Math.round(0.037 * SAMPLE_RATE);
    const d2 = Math.round(0.071 * SAMPLE_RATE);
    const d3 = Math.round(0.113 * SAMPLE_RATE);
    const outL = new Float32Array(this.length);
    const outR = new Float32Array(this.length);

    for (let i = 0; i < this.length; i++) {
      const i1 = (i - d1 + this.length) % this.length;
      const i2 = (i - d2 + this.length) % this.length;
      const i3 = (i - d3 + this.length) % this.length;
      const revL = this.R[i1] * 0.48 + this.L[i2] * 0.34 + this.R[i3] * 0.22;
      const revR = this.L[i1] * 0.48 + this.R[i2] * 0.34 + this.L[i3] * 0.22;
      outL[i] = this.L[i] * (1 - wet * 0.35) + revL * wet;
      outR[i] = this.R[i] * (1 - wet * 0.35) + revR * wet;
    }
    this.L = outL;
    this.R = outR;
  }

  // Soft-saturating mastering limiter + peak normalize to -1.5 dBFS
  masterAndWriteWav(filePath) {
    this.applyCircularReverb(0.2);

    // Warm soft-clip & peak scan
    let peak = 0;
    for (let i = 0; i < this.length; i++) {
      const l = Math.tanh(this.L[i] * 1.12);
      const r = Math.tanh(this.R[i] * 1.12);
      this.L[i] = l;
      this.R[i] = r;
      const a = Math.max(Math.abs(l), Math.abs(r));
      if (a > peak) peak = a;
    }

    const gain = peak > 0.001 ? 0.84 / peak : 1;
    const dataSize = this.length * 4; // 16-bit stereo = 4 bytes/frame
    const buf = Buffer.alloc(44 + dataSize);

    buf.write('RIFF', 0);
    buf.writeUInt32LE(36 + dataSize, 4);
    buf.write('WAVE', 8);
    buf.write('fmt ', 12);
    buf.writeUInt32LE(16, 16); // PCM chunk size
    buf.writeUInt16LE(1, 20); // PCM format
    buf.writeUInt16LE(2, 22); // Stereo
    buf.writeUInt32LE(SAMPLE_RATE, 24);
    buf.writeUInt32LE(SAMPLE_RATE * 4, 28); // Byte rate
    buf.writeUInt16LE(4, 32); // Block align
    buf.writeUInt16LE(16, 34); // Bits per sample
    buf.write('data', 36);
    buf.writeUInt32LE(dataSize, 40);

    let offset = 44;
    for (let i = 0; i < this.length; i++) {
      const sL = Math.max(-1, Math.min(1, this.L[i] * gain));
      const sR = Math.max(-1, Math.min(1, this.R[i] * gain));
      buf.writeInt16LE(Math.round(sL * 32767), offset);
      buf.writeInt16LE(Math.round(sR * 32767), offset + 2);
      offset += 4;
    }

    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, buf);
    console.log(`Generated ${path.basename(filePath)} (${(buf.length / 1024).toFixed(0)} KB, ${this.durationSec.toFixed(1)}s)`);
  }
}

// ============================================================================
// 1. bgm_lobby.wav — Nusantara Tropical Lounge (105 BPM, 32 beats / 8 bars)
//    Key: D Major Pentatonic / Slendro-flavored warm lounge (D, E, F#, A, B)
// ============================================================================
function buildLobbyTrack() {
  const tr = new StereoTrack(105, 32);
  // 8-bar progression: Dmaj7 | Bm7 | Gmaj7 | A7sus4 (x2 with B-section melody)
  const chords = [
    { bar: 0, bass: 38, pad: [54, 57, 61, 64] }, // Dmaj7
    { bar: 1, bass: 35, pad: [50, 54, 57, 61] }, // Bm7
    { bar: 2, bass: 43, pad: [55, 59, 62, 66] }, // Gmaj7
    { bar: 3, bass: 45, pad: [52, 57, 62, 64] }, // A7sus4
    { bar: 4, bass: 38, pad: [54, 57, 61, 66] }, // Dmaj9
    { bar: 5, bass: 35, pad: [50, 54, 57, 62] }, // Bm7
    { bar: 6, bass: 43, pad: [55, 59, 62, 66] }, // Gmaj7
    { bar: 7, bass: 45, pad: [52, 57, 61, 64] }, // A6/9
  ];

  for (const c of chords) {
    const b0 = c.bar * 4;
    tr.playChordPad(b0, c.pad, 3.8, 0.14, false);
    if (c.bar % 4 === 0) tr.playGong(b0, 38, 4, 0.22);

    // Warm tropical bassline
    tr.playBass(b0, c.bass, 1.4, 0.34, -0.05);
    tr.playBass(b0 + 1.5, c.bass + 7, 0.7, 0.24, -0.05);
    tr.playBass(b0 + 2.5, c.bass, 1.2, 0.3, -0.05);

    // Gentle marimba arpeggio (acoustic lounge feel)
    const arp = [c.pad[0] + 12, c.pad[1] + 12, c.pad[2] + 12, c.pad[3] + 12, c.pad[2] + 12, c.pad[1] + 12];
    for (let step = 0; step < 8; step++) {
      const note = arp[step % arp.length];
      tr.playMarimba(b0 + step * 0.5, note, 0.45, step % 2 === 0 ? 0.15 : 0.1, step % 2 === 0 ? -0.35 : 0.35);
    }

    // Soft shaker + warm kendang groove
    for (let s = 0; s < 8; s++) {
      tr.playShaker(b0 + s * 0.5, s % 2 === 0 ? 0.06 : 0.035, 0.28, s === 6);
    }
    tr.playKendang(b0 + 0, 'dung', 0.2, -0.2);
    tr.playKendang(b0 + 1.5, 'ket', 0.14, 0.15);
    tr.playKendang(b0 + 2.0, 'tak', 0.14, 0.22);
    tr.playKendang(b0 + 3.0, 'dung', 0.16, -0.2);
    tr.playKendang(b0 + 3.5, 'ket', 0.13, 0.15);
  }

  // Angklung & sweet saron melody across 8 bars
  const melody = [
    // Section A (bars 0-3)
    [0.0, 74, 1.0], [1.0, 76, 0.5], [1.5, 78, 1.5], [3.0, 74, 1.0],
    [4.0, 71, 1.5], [5.5, 74, 0.5], [6.0, 76, 1.5], [7.5, 74, 0.5],
    [8.0, 71, 1.0], [9.0, 74, 1.0], [10.0, 78, 1.0], [11.0, 81, 1.0],
    [12.0, 76, 2.0], [14.0, 74, 1.0], [15.0, 76, 1.0],
    // Section B (bars 4-7)
    [16.0, 81, 1.0], [17.0, 78, 0.5], [17.5, 76, 1.5], [19.0, 74, 1.0],
    [20.0, 78, 1.0], [21.0, 76, 0.5], [21.5, 74, 1.5], [23.0, 71, 1.0],
    [24.0, 74, 1.0], [25.0, 76, 1.0], [26.0, 78, 1.0], [27.0, 81, 1.0],
    [28.0, 83, 1.5], [29.5, 81, 0.5], [30.0, 78, 1.0], [31.0, 76, 1.0],
  ];

  for (const [beat, midi, dur] of melody) {
    tr.playAngklung(beat, midi, dur * 0.9, 0.17, -0.15);
    tr.playGamelan(beat, midi, dur * 0.85, 0.12, 0.18, 2.6);
  }

  tr.masterAndWriteWav(path.join(OUT_DIR, 'bgm_lobby.wav'));
}

// ============================================================================
// 2. bgm_main.wav — Nusantara Funk / Electro-Gamelan (120 BPM, 32 beats / 8 bars)
//    Key: C Major Pentatonic / Pelog upbeat groove (C, D, E, G, A)
// ============================================================================
function buildMainTrack() {
  const tr = new StereoTrack(120, 32);
  const bars = [
    { bar: 0, root: 36, pad: [52, 55, 60, 62] }, // Cadd9
    { bar: 1, root: 45, pad: [52, 57, 60, 64] }, // Am7
    { bar: 2, root: 41, pad: [53, 57, 60, 64] }, // Fmaj7
    { bar: 3, root: 43, pad: [55, 59, 62, 64] }, // G6
    { bar: 4, root: 36, pad: [52, 55, 60, 64] }, // Cmaj7
    { bar: 5, root: 40, pad: [52, 55, 59, 62] }, // Em7
    { bar: 6, root: 41, pad: [53, 57, 60, 62] }, // F6/9
    { bar: 7, root: 43, pad: [55, 57, 62, 64] }, // G9sus4
  ];

  for (const b of bars) {
    const b0 = b.bar * 4;
    tr.playChordPad(b0, b.pad, 3.6, 0.11, false);
    if (b.bar % 4 === 0) tr.playGong(b0, 36, 4, 0.24);

    // Funky syncopated bassline
    tr.playBass(b0 + 0.0, b.root, 0.65, 0.36, 0);
    tr.playBass(b0 + 0.75, b.root, 0.4, 0.28, 0);
    tr.playBass(b0 + 1.5, b.root + 7, 0.45, 0.3, 0);
    tr.playBass(b0 + 2.0, b.root + 12, 0.55, 0.32, 0);
    tr.playBass(b0 + 2.75, b.root + 7, 0.45, 0.28, 0);
    tr.playBass(b0 + 3.5, b.root + 5, 0.45, 0.28, 0);

    // Modern kick + kendang funky groove
    tr.playKick(b0 + 0.0, 0.34);
    tr.playKick(b0 + 2.0, 0.3);
    tr.playKick(b0 + 2.75, 0.22);

    tr.playKendang(b0 + 0.5, 'ket', 0.16, -0.25);
    tr.playKendang(b0 + 1.0, 'tak', 0.22, 0.25);
    tr.playKendang(b0 + 1.75, 'dung', 0.2, -0.2);
    tr.playKendang(b0 + 2.5, 'ket', 0.18, -0.25);
    tr.playKendang(b0 + 3.0, 'tak', 0.24, 0.25);
    tr.playKendang(b0 + 3.5, 'tak', 0.16, 0.3);
    tr.playKendang(b0 + 3.75, 'ket', 0.15, -0.2);

    for (let s = 0; s < 8; s++) {
      tr.playShaker(b0 + s * 0.5, s % 2 === 1 ? 0.08 : 0.045, s % 2 === 0 ? -0.35 : 0.35, s === 7);
    }

    // Interlocking kotekan-inspired bonang ostinato
    const kotek = [b.pad[0] + 12, b.pad[2] + 12, b.pad[1] + 12, b.pad[3] + 12];
    for (let k = 0; k < 8; k++) {
      if (k === 3 || k === 6) continue;
      tr.playMarimba(b0 + k * 0.5, kotek[k % kotek.length], 0.35, 0.13, k % 2 === 0 ? -0.45 : 0.45);
    }
  }

  // Playful electro-gamelan lead melody (Slendro-bright pentatonic)
  const lead = [
    [0.0, 72, 0.5], [0.5, 74, 0.5], [1.0, 76, 1.0], [2.0, 79, 0.5], [2.5, 76, 0.5], [3.0, 74, 1.0],
    [4.0, 72, 0.5], [4.5, 69, 0.5], [5.0, 72, 1.0], [6.0, 74, 0.5], [6.5, 76, 1.5],
    [8.0, 77, 0.5], [8.5, 76, 0.5], [9.0, 72, 1.0], [10.0, 74, 0.5], [10.5, 76, 0.5], [11.0, 79, 1.0],
    [12.0, 81, 0.5], [12.5, 79, 0.5], [13.0, 76, 1.0], [14.0, 74, 1.0], [15.0, 79, 1.0],
    // Section B (livelier high register)
    [16.0, 84, 0.5], [16.5, 81, 0.5], [17.0, 79, 1.0], [18.0, 76, 0.5], [18.5, 79, 0.5], [19.0, 81, 1.0],
    [20.0, 79, 0.5], [20.5, 76, 0.5], [21.0, 74, 1.0], [22.0, 76, 0.5], [22.5, 79, 1.5],
    [24.0, 81, 0.5], [24.5, 84, 0.5], [25.0, 81, 0.5], [25.5, 79, 0.5], [26.0, 76, 1.0], [27.0, 74, 1.0],
    [28.0, 76, 0.5], [28.5, 79, 0.5], [29.0, 81, 0.5], [29.5, 79, 0.5], [30.0, 76, 1.0], [31.0, 74, 1.0],
  ];

  for (const [beat, midi, dur] of lead) {
    tr.playGamelan(beat, midi, dur * 0.9, 0.22, -0.1, 3.8);
    if (beat % 2 === 0) {
      tr.playAngklung(beat, midi - 12, dur * 0.75, 0.1, 0.25);
    }
  }

  tr.masterAndWriteWav(path.join(OUT_DIR, 'bgm_main.wav'));
}

// ============================================================================
// 3. bgm_tension.wav — Lelang & Duel Taipan (134 BPM, 32 beats / 8 bars)
//    Key: D Minor / Dramatic Balinese Pelog tension (D, E, F, A, Bb, C)
// ============================================================================
function buildTensionTrack() {
  const tr = new StereoTrack(134, 32);
  const bars = [
    { bar: 0, root: 38, pad: [50, 53, 57] }, // Dm
    { bar: 1, root: 38, pad: [50, 53, 58] }, // Bb/D
    { bar: 2, root: 34, pad: [46, 50, 57] }, // Bbmaj7
    { bar: 3, root: 33, pad: [45, 52, 55] }, // A7sus
    { bar: 4, root: 38, pad: [50, 53, 57] }, // Dm
    { bar: 5, root: 36, pad: [48, 52, 55] }, // C
    { bar: 6, root: 34, pad: [46, 50, 53] }, // Bb
    { bar: 7, root: 33, pad: [45, 49, 55] }, // A7
  ];

  for (const b of bars) {
    const b0 = b.bar * 4;
    tr.playChordPad(b0, b.pad, 3.5, 0.12, true);
    if (b.bar % 2 === 0) tr.playGong(b0, 38, 2, 0.24);

    // Driving 8th-note pulsing bass
    for (let s = 0; s < 8; s++) {
      const note = s % 4 === 3 ? b.root + 7 : b.root;
      tr.playBass(b0 + s * 0.5, note, 0.38, s % 2 === 0 ? 0.35 : 0.24, 0);
    }

    // Fast energetic kendang & kick pulse
    for (let beat = 0; beat < 4; beat++) {
      tr.playKick(b0 + beat, 0.35);
      tr.playShaker(b0 + beat + 0.25, 0.06, -0.35);
      tr.playShaker(b0 + beat + 0.5, 0.085, 0.35);
      tr.playShaker(b0 + beat + 0.75, 0.06, -0.35);
    }
    tr.playKendang(b0 + 0.5, 'tak', 0.24, 0.25);
    tr.playKendang(b0 + 1.0, 'dung', 0.26, -0.2);
    tr.playKendang(b0 + 1.5, 'tak', 0.26, 0.25);
    tr.playKendang(b0 + 1.75, 'ket', 0.2, -0.25);
    tr.playKendang(b0 + 2.5, 'tak', 0.24, 0.25);
    tr.playKendang(b0 + 3.0, 'dung', 0.26, -0.2);
    tr.playKendang(b0 + 3.25, 'ket', 0.22, -0.2);
    tr.playKendang(b0 + 3.5, 'tak', 0.28, 0.28);
    tr.playKendang(b0 + 3.75, 'tak', 0.22, 0.28);

    // Urgent gamelan ostinato stab pattern
    const ost = [62, 65, 69, 65, 70, 69, 65, 64];
    for (let k = 0; k < 8; k++) {
      const shift = b.bar >= 4 ? 12 : 0;
      tr.playGamelan(b0 + k * 0.5, ost[k] + shift, 0.32, 0.16, k % 2 === 0 ? -0.4 : 0.4, 4.5);
    }
  }

  // Dramatic high gamelan duel motif
  const stabs = [
    [0, 74, 0.5], [1.5, 77, 0.5], [2.5, 76, 0.5], [3.5, 74, 0.5],
    [4, 81, 0.75], [5.5, 82, 0.5], [6.5, 81, 0.75], [7.5, 77, 0.5],
    [8, 82, 1.0], [9.5, 81, 0.5], [10.5, 77, 0.5], [11.5, 76, 0.5],
    [12, 81, 1.5], [14, 79, 0.5], [14.5, 77, 0.5], [15, 76, 1.0],
    [16, 86, 0.5], [17, 81, 0.5], [18, 82, 0.5], [19, 81, 0.5],
    [20, 84, 0.5], [21, 79, 0.5], [22, 81, 1.0], [23.5, 79, 0.5],
    [24, 82, 0.75], [25.5, 81, 0.5], [26.5, 77, 0.75], [27.5, 76, 0.5],
    [28, 81, 0.5], [28.5, 82, 0.5], [29, 84, 0.5], [29.5, 85, 0.5], [30, 86, 1.5],
  ];
  for (const [beat, midi, dur] of stabs) {
    tr.playGamelan(beat, midi, dur, 0.22, 0, 5.0);
  }

  tr.masterAndWriteWav(path.join(OUT_DIR, 'bgm_tension.wav'));
}

// ============================================================================
// 4. bgm_victory.wav — Pesta Kemenangan Nusantara (124 BPM, 32 beats / 8 bars)
//    Key: G Major celebratory fanfare + festive gong & brass
// ============================================================================
function buildVictoryTrack() {
  const tr = new StereoTrack(124, 32);
  const bars = [
    { bar: 0, root: 43, pad: [55, 59, 62, 67] }, // G
    { bar: 1, root: 45, pad: [57, 61, 64, 69] }, // A (bright lift) -> D/F# feel
    { bar: 2, root: 48, pad: [55, 60, 64, 67] }, // C
    { bar: 3, root: 50, pad: [57, 62, 66, 69] }, // D
    { bar: 4, root: 43, pad: [55, 59, 62, 67] }, // G
    { bar: 5, root: 40, pad: [55, 59, 64, 67] }, // Em
    { bar: 6, root: 48, pad: [55, 60, 64, 69] }, // C6
    { bar: 7, root: 50, pad: [57, 62, 66, 71] }, // D13
  ];

  for (const b of bars) {
    const b0 = b.bar * 4;
    tr.playChordPad(b0, b.pad, 3.8, 0.16, true);
    if (b.bar % 2 === 0) tr.playGong(b0, 43, 3, 0.28);

    // Celebratory bass
    tr.playBass(b0 + 0.0, b.root, 0.8, 0.34, 0);
    tr.playBass(b0 + 1.0, b.root + 7, 0.6, 0.28, 0);
    tr.playBass(b0 + 2.0, b.root, 0.8, 0.34, 0);
    tr.playBass(b0 + 3.0, b.root + 7, 0.7, 0.3, 0);

    // Festive marching + kendang celebration
    tr.playKick(b0 + 0.0, 0.35);
    tr.playKick(b0 + 1.5, 0.24);
    tr.playKick(b0 + 2.0, 0.32);
    tr.playKendang(b0 + 1.0, 'tak', 0.24, 0.25);
    tr.playKendang(b0 + 2.5, 'dung', 0.22, -0.2);
    tr.playKendang(b0 + 3.0, 'tak', 0.26, 0.25);
    tr.playKendang(b0 + 3.5, 'ket', 0.18, -0.2);

    for (let s = 0; s < 8; s++) {
      tr.playShaker(b0 + s * 0.5, s % 2 === 0 ? 0.08 : 0.05, s % 2 === 0 ? -0.3 : 0.3, s === 6);
    }

    // Sparkling angklung chords on offbeats
    tr.playAngklung(b0 + 0.5, b.pad[2] + 12, 0.5, 0.14, -0.4);
    tr.playAngklung(b0 + 1.5, b.pad[3] + 12, 0.5, 0.14, 0.4);
    tr.playAngklung(b0 + 2.5, b.pad[2] + 12, 0.5, 0.14, -0.4);
    tr.playAngklung(b0 + 3.5, b.pad[3] + 12, 0.5, 0.14, 0.4);
  }

  // Triumphant Nusantara Fanfare Melody
  const fanfare = [
    [0.0, 79, 0.5], [0.5, 79, 0.5], [1.0, 83, 1.0], [2.0, 86, 1.5], [3.5, 83, 0.5],
    [4.0, 81, 1.0], [5.0, 83, 0.5], [5.5, 86, 1.5], [7.0, 83, 1.0],
    [8.0, 84, 1.0], [9.0, 83, 0.5], [9.5, 79, 1.0], [10.5, 81, 0.5], [11.0, 83, 1.0],
    [12.0, 86, 2.0], [14.0, 83, 1.0], [15.0, 81, 1.0],
    [16.0, 79, 0.5], [16.5, 83, 0.5], [17.0, 86, 1.0], [18.0, 91, 1.5], [19.5, 88, 0.5],
    [20.0, 86, 1.0], [21.0, 83, 0.5], [21.5, 79, 1.5], [23.0, 83, 1.0],
    [24.0, 84, 0.75], [24.75, 86, 0.75], [25.5, 88, 1.0], [26.5, 86, 0.5], [27.0, 84, 1.0],
    [28.0, 86, 1.0], [29.0, 88, 0.5], [29.5, 91, 1.5], [31.0, 86, 1.0],
  ];
  for (const [beat, midi, dur] of fanfare) {
    tr.playGamelan(beat, midi, dur * 0.95, 0.24, -0.1, 3.2);
    tr.playMarimba(beat, midi - 12, dur * 0.8, 0.14, 0.2);
  }

  tr.masterAndWriteWav(path.join(OUT_DIR, 'bgm_victory.wav'));
}

buildLobbyTrack();
buildMainTrack();
buildTensionTrack();
buildVictoryTrack();
console.log('All 4 Nusantara tracks generated successfully.');
