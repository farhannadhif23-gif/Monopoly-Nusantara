const AUDIO_PREFS_KEY = 'monopoli_nusantara_audio_v1';

export interface AudioVolumes {
  master: number;
  sfx: number;
  bgm: number;
  muted: boolean;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function loadAudioPrefs(): AudioVolumes {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(AUDIO_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioVolumes>;
        return {
          master: clamp01(parsed.master ?? 0.85),
          sfx: clamp01(parsed.sfx ?? 0.9),
          bgm: clamp01(parsed.bgm ?? 0.55),
          muted: Boolean(parsed.muted),
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { master: 0.85, sfx: 0.9, bgm: 0.55, muted: false };
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;

  private masterVolume = 0.85;
  private sfxVolume = 0.9;
  private bgmVolume = 0.55;
  private muted = false;

  private bgmPlaying = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  constructor() {
    const prefs = loadAudioPrefs();
    this.masterVolume = prefs.master;
    this.sfxVolume = prefs.sfx;
    this.bgmVolume = prefs.bgm;
    this.muted = prefs.muted;
  }

  private savePrefs() {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(
          AUDIO_PREFS_KEY,
          JSON.stringify({
            master: this.masterVolume,
            sfx: this.sfxVolume,
            bgm: this.bgmVolume,
            muted: this.muted,
          }),
        );
      }
    } catch {
      // ignore
    }
  }

  private syncBusGains() {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.02);
    this.bgmGain.gain.setTargetAtTime(this.bgmVolume, now, 0.03);
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Bus graph:
      // sfxGain ──────────────────────┐
      //                               ├─> masterGain -> limiter -> destination
      // bgmGain -> bgmDuckGain ───────┘
      const masterGain = ctx.createGain();
      const sfxGain = ctx.createGain();
      const bgmGain = ctx.createGain();
      const bgmDuckGain = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();

      limiter.threshold.setValueAtTime(-6, ctx.currentTime);
      limiter.knee.setValueAtTime(6, ctx.currentTime);
      limiter.ratio.setValueAtTime(12, ctx.currentTime);
      limiter.attack.setValueAtTime(0.003, ctx.currentTime);
      limiter.release.setValueAtTime(0.15, ctx.currentTime);

      masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, ctx.currentTime);
      sfxGain.gain.setValueAtTime(this.sfxVolume, ctx.currentTime);
      bgmGain.gain.setValueAtTime(this.bgmVolume, ctx.currentTime);
      bgmDuckGain.gain.setValueAtTime(1, ctx.currentTime);

      sfxGain.connect(masterGain);
      bgmGain.connect(bgmDuckGain);
      bgmDuckGain.connect(masterGain);
      masterGain.connect(limiter);
      limiter.connect(ctx.destination);

      this.masterGain = masterGain;
      this.sfxGain = sfxGain;
      this.bgmGain = bgmGain;
      this.bgmDuckGain = bgmDuckGain;
      this.limiter = limiter;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private duckBgm(duckLevel = 0.35, durationSec = 0.75) {
    if (!this.ctx || !this.bgmDuckGain || !this.bgmPlaying) return;
    const now = this.ctx.currentTime;
    const g = this.bgmDuckGain.gain;
    const safeDuck = Math.max(0.01, clamp01(duckLevel));
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.01, g.value), now);
    g.linearRampToValueAtTime(safeDuck, now + 0.04);
    g.exponentialRampToValueAtTime(1.0, now + Math.max(0.15, durationSec));
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    slideTo?: number,
    bus: 'sfx' | 'bgm' = 'sfx',
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const targetBus = bus === 'bgm' ? this.bgmGain : this.sfxGain;
    if (!targetBus) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, volume), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(targetBus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  getVolumes(): AudioVolumes {
    return {
      master: this.masterVolume,
      sfx: this.sfxVolume,
      bgm: this.bgmVolume,
      muted: this.muted,
    };
  }

  setMasterVolume(volume: number) {
    this.masterVolume = clamp01(volume);
    this.syncBusGains();
    this.savePrefs();
  }

  setSfxVolume(volume: number) {
    this.sfxVolume = clamp01(volume);
    this.syncBusGains();
    this.savePrefs();
  }

  setBgmVolume(volume: number) {
    this.bgmVolume = clamp01(volume);
    this.syncBusGains();
    this.savePrefs();
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.syncBusGains();
    if (muted) this.stopBgm();
    this.savePrefs();
  }

  isMuted(): boolean {
    return this.muted;
  }

  isBgmPlaying(): boolean {
    return this.bgmPlaying;
  }

  toggleBgm(): boolean {
    if (this.bgmPlaying) {
      this.stopBgm();
      return false;
    }
    if (this.muted) {
      this.muted = false;
    }
    this.startBgm();
    return this.bgmPlaying;
  }

  startBgm() {
    if (this.muted || this.bgmPlaying || typeof window === 'undefined') return;
    this.ensureContext();
    this.bgmPlaying = true;
    // Gentle Nusantara slendro gamelan + soft gong pulse
    const notes = [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23];
    const playStep = () => {
      if (this.muted || (typeof document !== 'undefined' && document.hidden)) return;
      const step = this.bgmStep++;
      const freq = notes[step % notes.length];
      this.playTone(freq, 0.42, 'triangle', 0.045, 0, undefined, 'bgm');
      if (step % 4 === 0) {
        this.playTone(146.83, 0.9, 'sine', 0.052, 0, undefined, 'bgm');
      }
    };
    playStep();
    this.bgmTimer = window.setInterval(playStep, 560);
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  playDiceRoll() {
    for (let i = 0; i < 6; i++) {
      this.playTone(180 + Math.random() * 240, 0.055, 'square', 0.05, i * 0.065);
    }
  }

  playDiceLand() {
    const jitter = 0.96 + Math.random() * 0.08;
    this.playTone(210 * jitter, 0.065, 'triangle', 0.13, 0, 120 * jitter);
    this.playTone(340 * jitter, 0.05, 'sine', 0.08, 0.045, 220 * jitter);
  }

  playDoubleDice() {
    this.duckBgm(0.3, 0.9);
    this.playTone(587.33, 0.1, 'triangle', 0.12, 0.12);
    this.playTone(783.99, 0.1, 'triangle', 0.13, 0.2);
    this.playTone(1174.66, 0.22, 'triangle', 0.14, 0.28);
  }

  playHop(stepIndex = 0) {
    // Subtle pitch & volume variation + gentle pentatonic rise per hop so long moves stay musical
    const stepLift = 1 + (stepIndex % 6) * 0.032;
    const pitchJitter = 0.95 + Math.random() * 0.1;
    const volJitter = 0.068 + Math.random() * 0.018;
    const baseFreq = 330 * stepLift * pitchJitter;
    this.playTone(baseFreq, 0.075, 'sine', volJitter, 0, baseFreq * 1.68);
  }

  playCash() {
    this.duckBgm(0.45, 0.65);
    const pitchJitter = 0.96 + Math.random() * 0.08;
    const volJitter = 0.9 + Math.random() * 0.18;
    this.playTone(784 * pitchJitter, 0.12, 'triangle', 0.12 * volJitter, 0);
    this.playTone(1046.5 * pitchJitter, 0.22, 'triangle', 0.14 * volJitter, 0.09);
  }

  playPay() {
    this.duckBgm(0.45, 0.65);
    const pitchJitter = 0.96 + Math.random() * 0.08;
    const volJitter = 0.92 + Math.random() * 0.16;
    this.playTone(310 * pitchJitter, 0.12, 'triangle', 0.1 * volJitter, 0, 210 * pitchJitter);
    this.playTone(210 * pitchJitter, 0.16, 'sine', 0.09 * volJitter, 0.09, 145 * pitchJitter);
  }

  playBuild() {
    this.duckBgm(0.32, 0.85);
    this.playTone(330, 0.1, 'triangle', 0.12, 0);
    this.playTone(440, 0.1, 'triangle', 0.12, 0.08);
    this.playTone(659.25, 0.18, 'triangle', 0.14, 0.16);
  }

  playAuctionGavel() {
    this.duckBgm(0.35, 0.7);
    this.playTone(160, 0.14, 'sawtooth', 0.12, 0, 90);
    this.playTone(220, 0.12, 'triangle', 0.1, 0.12);
  }

  playJail() {
    this.duckBgm(0.28, 1.0);
    this.playTone(420, 0.22, 'sawtooth', 0.09, 0, 220);
    this.playTone(300, 0.25, 'sawtooth', 0.09, 0.22, 160);
  }

  playCard() {
    this.playTone(523.25, 0.09, 'sine', 0.1, 0, 784);
  }

  playWin() {
    this.duckBgm(0.2, 1.6);
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => this.playTone(f, 0.35, 'triangle', 0.13, idx * 0.11));
  }
}

export const sfx = new SoundEngine();
