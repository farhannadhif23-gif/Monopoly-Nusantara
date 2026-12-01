class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private bgmPlaying = false;
  private bgmTimer: number | null = null;
  private bgmStep = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.12,
    delay = 0,
    slideTo?: number,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.stopBgm();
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
    this.bgmPlaying = true;
    // Gentle Nusantara slendro gamelan + soft gong pulse
    const notes = [293.66, 349.23, 392.0, 440.0, 523.25, 440.0, 392.0, 349.23];
    this.bgmTimer = window.setInterval(() => {
      if (this.muted || (typeof document !== 'undefined' && document.hidden)) return;
      const step = this.bgmStep++;
      const freq = notes[step % notes.length];
      this.playTone(freq, 0.42, 'triangle', 0.034);
      if (step % 4 === 0) {
        this.playTone(146.83, 0.9, 'sine', 0.04);
      }
    }, 560);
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
    this.playTone(210, 0.065, 'triangle', 0.13, 0, 120);
    this.playTone(340, 0.05, 'sine', 0.08, 0.045, 220);
  }

  playDoubleDice() {
    this.playTone(587.33, 0.1, 'triangle', 0.12, 0.12);
    this.playTone(783.99, 0.1, 'triangle', 0.13, 0.2);
    this.playTone(1174.66, 0.22, 'triangle', 0.14, 0.28);
  }

  playHop() {
    this.playTone(340, 0.075, 'sine', 0.075, 0, 580);
  }

  playCash() {
    this.playTone(784, 0.12, 'triangle', 0.12, 0);
    this.playTone(1046.5, 0.22, 'triangle', 0.14, 0.09);
  }

  playPay() {
    this.playTone(310, 0.12, 'triangle', 0.1, 0, 210);
    this.playTone(210, 0.16, 'sine', 0.09, 0.09, 145);
  }

  playBuild() {
    this.playTone(330, 0.1, 'triangle', 0.12, 0);
    this.playTone(440, 0.1, 'triangle', 0.12, 0.08);
    this.playTone(659.25, 0.18, 'triangle', 0.14, 0.16);
  }

  playAuctionGavel() {
    this.playTone(160, 0.14, 'sawtooth', 0.12, 0, 90);
    this.playTone(220, 0.12, 'triangle', 0.1, 0.12);
  }

  playJail() {
    this.playTone(420, 0.22, 'sawtooth', 0.09, 0, 220);
    this.playTone(300, 0.25, 'sawtooth', 0.09, 0.22, 160);
  }

  playCard() {
    this.playTone(523.25, 0.09, 'sine', 0.1, 0, 784);
  }

  playWin() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => this.playTone(f, 0.35, 'triangle', 0.13, idx * 0.11));
  }
}

export const sfx = new SoundEngine();
