const AUDIO_PREFS_KEY = 'monopoli_nusantara_audio_v2';

export type MusicTrackId = 'lobby' | 'main' | 'tension' | 'victory';
export type JukeboxSelection = 'auto' | MusicTrackId;

export interface MusicTrackMeta {
  id: MusicTrackId;
  title: string;
  subtitle: string;
  bpm: number;
  url: string;
}

export const MUSIC_TRACKS: readonly MusicTrackMeta[] = [
  {
    id: 'lobby',
    title: 'Nusantara Tropical Lounge',
    subtitle: 'Angklung, marimba & bass hangat',
    bpm: 105,
    url: '/audio/music/bgm_lobby.mp3',
  },
  {
    id: 'main',
    title: 'Nusantara Funk Gamelan',
    subtitle: 'Kendang modern & elektro-gamelan ceria',
    bpm: 120,
    url: '/audio/music/bgm_main.mp3',
  },
  {
    id: 'tension',
    title: 'Lelang & Duel Taipan',
    subtitle: 'Perkusi cepat & ritme pacu adrenalin',
    bpm: 134,
    url: '/audio/music/bgm_tension.mp3',
  },
  {
    id: 'victory',
    title: 'Pesta Kemenangan Nusantara',
    subtitle: 'Fanfare gong & selebrasi juara',
    bpm: 124,
    url: '/audio/music/bgm_victory.mp3',
  },
] as const;

export interface AudioVolumes {
  master: number;
  sfx: number;
  bgm: number;
  muted: boolean;
  bgmOn: boolean;
  jukebox: JukeboxSelection;
}

function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
}

function isValidJukebox(v: unknown): v is JukeboxSelection {
  return v === 'auto' || v === 'lobby' || v === 'main' || v === 'tension' || v === 'victory';
}

function loadAudioPrefs(): AudioVolumes {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(AUDIO_PREFS_KEY) ?? localStorage.getItem('monopoli_nusantara_audio_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioVolumes>;
        return {
          master: clamp01(parsed.master ?? 0.88),
          sfx: clamp01(parsed.sfx ?? 0.92),
          bgm: clamp01(parsed.bgm ?? 0.58),
          muted: Boolean(parsed.muted),
          bgmOn: parsed.bgmOn !== undefined ? Boolean(parsed.bgmOn) : true,
          jukebox: isValidJukebox(parsed.jukebox) ? parsed.jukebox : 'auto',
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return { master: 0.88, sfx: 0.92, bgm: 0.58, muted: false, bgmOn: true, jukebox: 'auto' };
}

interface ActiveTrackNode {
  id: MusicTrackId;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private masterVolume = 0.88;
  private sfxVolume = 0.92;
  private bgmVolume = 0.58;
  private muted = false;
  private bgmEnabled = true;
  private jukebox: JukeboxSelection = 'auto';

  private desiredContextTrack: MusicTrackId = 'lobby';
  private activeTrack: ActiveTrackNode | null = null;
  private bufferCache = new Map<MusicTrackId, AudioBuffer>();
  private loadingPromises = new Map<MusicTrackId, Promise<AudioBuffer | null>>();
  private transitionSeq = 0;

  // Fallback procedural synth state (used only if audio file decode fails)
  private fallbackTimer: number | null = null;
  private fallbackStep = 0;
  private fallbackTrackId: MusicTrackId | null = null;

  private hooksInstalled = false;
  private userUnlocked = false;
  private listeners = new Set<() => void>();

  constructor() {
    const prefs = loadAudioPrefs();
    this.masterVolume = prefs.master;
    this.sfxVolume = prefs.sfx;
    this.bgmVolume = prefs.bgm;
    this.muted = prefs.muted;
    this.bgmEnabled = prefs.bgmOn;
    this.jukebox = prefs.jukebox;
    this.installLifecycleHooks();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emitChange() {
    this.listeners.forEach((fn) => fn());
  }

  private installLifecycleHooks() {
    if (this.hooksInstalled || typeof window === 'undefined') return;
    this.hooksInstalled = true;

    const unlock = () => {
      this.userUnlocked = true;
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
      if (this.bgmEnabled && !this.muted) {
        void this.syncMusicPlayback();
      }
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    };

    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          if (this.ctx.state === 'running') {
            void this.ctx.suspend();
          }
        } else if (!this.muted && this.userUnlocked) {
          if (this.ctx.state === 'suspended') {
            void this.ctx.resume();
          }
          if (this.bgmEnabled && !this.activeTrack && this.fallbackTimer === null) {
            void this.syncMusicPlayback();
          }
        }
      });
    }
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
            bgmOn: this.bgmEnabled,
            jukebox: this.jukebox,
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
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, now, 0.025);
    this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.025);
    this.bgmGain.gain.setTargetAtTime(this.bgmEnabled ? this.bgmVolume : 0, now, 0.04);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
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
      bgmGain.gain.setValueAtTime(this.bgmEnabled ? this.bgmVolume : 0, ctx.currentTime);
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

      // Reusable 0.5s white noise buffer for realistic percussion & card/dice foley
      const noiseLen = Math.floor(ctx.sampleRate * 0.5);
      const nBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const data = nBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = nBuf;
    }
    if (this.ctx.state === 'suspended' && this.userUnlocked && !(typeof document !== 'undefined' && document.hidden)) {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getEffectiveTrack(): MusicTrackId {
    return this.jukebox === 'auto' ? this.desiredContextTrack : this.jukebox;
  }

  private async loadTrackBuffer(id: MusicTrackId): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(id);
    if (cached) return cached;

    const existing = this.loadingPromises.get(id);
    if (existing) return existing;

    const meta = MUSIC_TRACKS.find((t) => t.id === id);
    if (!meta) return null;

    const promise = (async () => {
      try {
        const ctx = this.ensureContext();
        if (!ctx) return null;
        const resp = await fetch(meta.url);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        this.bufferCache.set(id, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(id);
      }
    })();

    this.loadingPromises.set(id, promise);
    return promise;
  }

  private stopFallbackSynth() {
    if (this.fallbackTimer !== null) {
      window.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.fallbackTrackId = null;
  }

  private startFallbackSynth(trackId: MusicTrackId) {
    if (typeof window === 'undefined') return;
    if (this.fallbackTimer !== null && this.fallbackTrackId === trackId) return;
    this.stopFallbackSynth();
    this.fallbackTrackId = trackId;

    const patterns: Record<MusicTrackId, { notes: number[]; bass: number; ms: number }> = {
      lobby: { notes: [293.66, 329.63, 369.99, 440, 493.88, 440, 369.99, 329.63], bass: 146.83, ms: 560 },
      main: { notes: [261.63, 293.66, 329.63, 392, 440, 392, 329.63, 293.66], bass: 130.81, ms: 480 },
      tension: { notes: [293.66, 349.23, 440, 349.23, 466.16, 440, 349.23, 329.63], bass: 146.83, ms: 380 },
      victory: { notes: [392, 493.88, 587.33, 783.99, 659.25, 587.33, 493.88, 587.33], bass: 196, ms: 460 },
    };
    const cfg = patterns[trackId];

    const playStep = () => {
      if (this.muted || !this.bgmEnabled || (typeof document !== 'undefined' && document.hidden)) return;
      const step = this.fallbackStep++;
      const freq = cfg.notes[step % cfg.notes.length];
      this.playTone(freq, 0.36, 'triangle', 0.055, 0, undefined, 'bgm');
      if (step % 4 === 0) {
        this.playTone(cfg.bass, 0.85, 'sine', 0.065, 0, undefined, 'bgm');
      }
    };
    playStep();
    this.fallbackTimer = window.setInterval(playStep, cfg.ms);
  }

  private fadeOutAndStopTrack(node: ActiveTrackNode, fadeSec = 1.2) {
    if (!this.ctx) {
      try {
        node.source.stop();
      } catch {
        // ignore
      }
      return;
    }
    const now = this.ctx.currentTime;
    const g = node.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.linearRampToValueAtTime(0.0001, now + fadeSec);
    window.setTimeout(() => {
      try {
        node.source.stop();
        node.source.disconnect();
        node.gain.disconnect();
      } catch {
        // ignore
      }
    }, Math.ceil(fadeSec * 1000) + 80);
  }

  private async syncMusicPlayback() {
    if (typeof window === 'undefined') return;
    if (!this.bgmEnabled || this.muted) {
      this.stopMusicNodes(0.35);
      return;
    }
    if (!this.userUnlocked) return;

    const targetId = this.getEffectiveTrack();
    if (this.activeTrack?.id === targetId) {
      this.syncBusGains();
      return;
    }

    const seq = ++this.transitionSeq;
    const ctx = this.ensureContext();
    if (!ctx || !this.bgmGain) return;

    const buffer = await this.loadTrackBuffer(targetId);
    if (seq !== this.transitionSeq || !this.bgmEnabled || this.muted) return;

    if (!buffer) {
      // Seamless fallback to procedural Nusantara synth
      if (this.activeTrack) {
        this.fadeOutAndStopTrack(this.activeTrack, 0.8);
        this.activeTrack = null;
      }
      this.startFallbackSynth(targetId);
      return;
    }

    this.stopFallbackSynth();

    const prev = this.activeTrack;
    const fadeSec = prev ? 1.2 : 0.65;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const trackGain = ctx.createGain();
    const now = ctx.currentTime;
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(1.0, now + fadeSec);

    source.connect(trackGain);
    trackGain.connect(this.bgmGain);
    source.start(now);

    this.activeTrack = { id: targetId, source, gain: trackGain };

    if (prev) {
      this.fadeOutAndStopTrack(prev, fadeSec);
    }
  }

  private stopMusicNodes(fadeSec = 0.35) {
    this.transitionSeq++;
    this.stopFallbackSynth();
    if (this.activeTrack) {
      this.fadeOutAndStopTrack(this.activeTrack, fadeSec);
      this.activeTrack = null;
    }
  }

  setContextTrack(trackId: MusicTrackId) {
    if (this.desiredContextTrack === trackId) return;
    this.desiredContextTrack = trackId;
    if (this.jukebox === 'auto' && this.bgmEnabled && !this.muted) {
      void this.syncMusicPlayback();
    }
  }

  getActiveTrackId(): MusicTrackId {
    return this.getEffectiveTrack();
  }

  setJukeboxTrack(selection: JukeboxSelection) {
    this.jukebox = selection;
    this.savePrefs();
    if (this.bgmEnabled && !this.muted) {
      this.userUnlocked = true;
      void this.syncMusicPlayback();
    }
    this.emitChange();
  }

  private duckBgm(duckLevel = 0.38, durationSec = 0.75) {
    if (!this.ctx || !this.bgmDuckGain || !this.bgmEnabled) return;
    const now = this.ctx.currentTime;
    const g = this.bgmDuckGain.gain;
    const safeDuck = Math.max(0.05, clamp01(duckLevel));
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.05, g.value), now);
    g.linearRampToValueAtTime(safeDuck, now + 0.04);
    g.exponentialRampToValueAtTime(1.0, now + Math.max(0.18, durationSec));
  }

  private pitchJitter(range = 0.08): number {
    return 1 + (Math.random() * 2 - 1) * range;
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
    if (this.muted) return;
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
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, volume), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(targetBus);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoiseBurst(
    duration: number,
    volume = 0.08,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    filterFreq = 1400,
    filterQ = 1.4,
  ) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || !this.noiseBuffer) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(filterQ, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, volume), now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  getVolumes(): AudioVolumes {
    return {
      master: this.masterVolume,
      sfx: this.sfxVolume,
      bgm: this.bgmVolume,
      muted: this.muted,
      bgmOn: this.bgmEnabled,
      jukebox: this.jukebox,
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
    if (muted) {
      this.stopMusicNodes(0.25);
    } else if (this.bgmEnabled) {
      this.userUnlocked = true;
      void this.syncMusicPlayback();
    }
    this.savePrefs();
    this.emitChange();
  }

  isMuted(): boolean {
    return this.muted;
  }

  isBgmPlaying(): boolean {
    return this.bgmEnabled && !this.muted;
  }

  toggleBgm(): boolean {
    this.userUnlocked = true;
    if (this.bgmEnabled && !this.muted) {
      this.bgmEnabled = false;
      this.stopMusicNodes(0.35);
      this.savePrefs();
      this.emitChange();
      return false;
    }
    if (this.muted) {
      this.muted = false;
    }
    this.bgmEnabled = true;
    this.syncBusGains();
    void this.syncMusicPlayback();
    this.savePrefs();
    this.emitChange();
    return true;
  }

  startBgm() {
    this.bgmEnabled = true;
    this.userUnlocked = true;
    if (!this.muted) {
      this.syncBusGains();
      void this.syncMusicPlayback();
    }
    this.savePrefs();
  }

  stopBgm() {
    this.bgmEnabled = false;
    this.stopMusicNodes(0.35);
    this.savePrefs();
  }

  // ============================================================================
  // LAYERED REALISTIC SFX (with ±8% pitch variation)
  // ============================================================================

  playDiceRoll() {
    // Wooden dice tumbling inside velvet-lined mahogany tray
    for (let i = 0; i < 6; i++) {
      const t = i * 0.072 + Math.random() * 0.015;
      const j = this.pitchJitter(0.08);
      this.playNoiseBurst(0.032, 0.085, t, 'bandpass', 1900 * j, 2.2);
      this.playTone(230 * j + i * 18, 0.045, 'triangle', 0.065, t, 140 * j);
    }
  }

  playDiceLand() {
    const j = this.pitchJitter(0.08);
    // Double wood-on-velvet thud
    this.playNoiseBurst(0.04, 0.1, 0, 'lowpass', 950 * j, 1.0);
    this.playTone(195 * j, 0.07, 'triangle', 0.14, 0, 105 * j);
    this.playNoiseBurst(0.025, 0.065, 0.055, 'bandpass', 1600 * j, 1.8);
    this.playTone(270 * j, 0.055, 'sine', 0.09, 0.055, 165 * j);
  }

  playDoubleDice() {
    this.duckBgm(0.36, 0.9);
    const j = this.pitchJitter(0.04);
    this.playTone(587.33 * j, 0.12, 'triangle', 0.13, 0.06);
    this.playTone(783.99 * j, 0.13, 'triangle', 0.14, 0.14);
    this.playTone(1174.66 * j, 0.28, 'sine', 0.15, 0.22);
    this.playTone(1567.98 * j, 0.24, 'sine', 0.08, 0.26);
  }

  playHop(stepIndex = 0) {
    // Musical pentatonic rise per hop step + ±6% organic jitter
    const scale = [1, 1.125, 1.25, 1.5, 1.667, 2.0];
    const stepLift = scale[stepIndex % scale.length];
    const j = this.pitchJitter(0.06);
    const baseFreq = 295 * stepLift * j;
    this.playTone(baseFreq, 0.072, 'sine', 0.075, 0, baseFreq * 1.42);
    this.playNoiseBurst(0.018, 0.032, 0.005, 'bandpass', 1200 * j, 2.0);
  }

  playFastForward() {
    this.playTone(420, 0.11, 'sine', 0.09, 0, 980);
    this.playNoiseBurst(0.08, 0.05, 0, 'highpass', 2400, 1.0);
  }

  playCash() {
    this.duckBgm(0.5, 0.65);
    const j = this.pitchJitter(0.08);
    // Layered coin clink shimmer (cash_gain_coins)
    this.playTone(1318.5 * j, 0.09, 'sine', 0.1, 0);
    this.playTone(1760 * j, 0.13, 'sine', 0.11, 0.05);
    this.playTone(2349.3 * j, 0.2, 'sine', 0.09, 0.1);
    this.playTone(784 * j, 0.15, 'triangle', 0.11, 0.02);
    this.playNoiseBurst(0.04, 0.04, 0.01, 'highpass', 4200, 1.2);
  }

  playPay(heavy = false) {
    this.duckBgm(heavy ? 0.32 : 0.48, heavy ? 0.9 : 0.65);
    const j = this.pitchJitter(0.08);
    if (heavy) {
      // Heavy rent/tax impact (cash_pay_heavy)
      this.playTone(165 * j, 0.24, 'sawtooth', 0.11, 0, 72 * j);
      this.playTone(290 * j, 0.16, 'triangle', 0.12, 0.04, 145 * j);
      this.playNoiseBurst(0.09, 0.08, 0, 'lowpass', 650, 1.0);
    } else {
      this.playTone(320 * j, 0.12, 'triangle', 0.1, 0, 210 * j);
      this.playTone(215 * j, 0.16, 'sine', 0.09, 0.08, 145 * j);
    }
  }

  playBuild(isHotel = false) {
    this.duckBgm(isHotel ? 0.28 : 0.38, isHotel ? 1.1 : 0.8);
    const j = this.pitchJitter(0.06);
    // Wooden construction knocks (build_joglo)
    this.playNoiseBurst(0.035, 0.11, 0, 'bandpass', 950 * j, 1.8);
    this.playTone(330 * j, 0.1, 'triangle', 0.12, 0.02);
    this.playNoiseBurst(0.035, 0.1, 0.09, 'bandpass', 1200 * j, 1.8);
    this.playTone(440 * j, 0.11, 'triangle', 0.12, 0.09);
    this.playTone(659.25 * j, 0.22, 'triangle', 0.14, 0.17);
    if (isHotel) {
      // Extra golden hotel fanfare shimmer (build_hotel_fanfare)
      this.playTone(880 * j, 0.28, 'sine', 0.13, 0.24);
      this.playTone(1318.5 * j, 0.34, 'sine', 0.1, 0.31);
    }
  }

  playMonopolyGong() {
    this.duckBgm(0.25, 1.4);
    // Deep Nusantara Gong + radiant celebration chord (monopoly_gong)
    this.playTone(98, 1.35, 'sine', 0.22, 0, 92);
    this.playTone(196, 0.95, 'triangle', 0.11, 0);
    this.playTone(392, 0.35, 'triangle', 0.11, 0.08);
    this.playTone(587.33, 0.42, 'triangle', 0.12, 0.16);
    this.playTone(783.99, 0.55, 'sine', 0.13, 0.24);
  }

  playAuctionBid() {
    const j = this.pitchJitter(0.08);
    this.playTone(640 * j, 0.065, 'triangle', 0.1, 0, 880 * j);
    this.playNoiseBurst(0.02, 0.04, 0, 'bandpass', 2600, 2.0);
  }

  playAuctionGavel() {
    this.duckBgm(0.34, 0.75);
    const j = this.pitchJitter(0.06);
    // Sharp wooden double gavel knock
    this.playNoiseBurst(0.045, 0.14, 0, 'bandpass', 1050 * j, 1.6);
    this.playTone(175 * j, 0.12, 'triangle', 0.15, 0, 88 * j);
    this.playNoiseBurst(0.045, 0.15, 0.13, 'bandpass', 1200 * j, 1.6);
    this.playTone(215 * j, 0.14, 'triangle', 0.14, 0.13, 100 * j);
  }

  playJail() {
    this.duckBgm(0.28, 1.0);
    // Siren sweep + metallic cell door clank (jail_siren_clank)
    this.playTone(460, 0.2, 'sawtooth', 0.08, 0, 240);
    this.playTone(330, 0.22, 'sawtooth', 0.08, 0.2, 175);
    this.playNoiseBurst(0.075, 0.14, 0.38, 'bandpass', 2400, 3.2);
    this.playTone(135, 0.18, 'square', 0.09, 0.38, 90);
  }

  playCard() {
    const j = this.pitchJitter(0.06);
    // Crisp paper flip swoosh + reveal ping
    this.playNoiseBurst(0.07, 0.08, 0, 'highpass', 2800, 1.0);
    this.playTone(523.25 * j, 0.1, 'sine', 0.1, 0.04, 784 * j);
  }

  playEmote(idx: 0 | 1 | 2 | 3 = 0) {
    const j = this.pitchJitter(0.06);
    if (idx === 0) {
      // 😈 Mischievous chuckle pop
      this.playTone(360 * j, 0.08, 'triangle', 0.11, 0, 520 * j);
      this.playTone(480 * j, 0.09, 'triangle', 0.1, 0.07, 320 * j);
    } else if (idx === 1) {
      // 😂 Bouncy laugh
      this.playTone(540 * j, 0.06, 'sine', 0.1, 0, 720 * j);
      this.playTone(620 * j, 0.06, 'sine', 0.1, 0.065, 820 * j);
      this.playTone(720 * j, 0.08, 'sine', 0.1, 0.13, 940 * j);
    } else if (idx === 2) {
      // 💸 Cash sparkle
      this.playTone(987.77 * j, 0.08, 'sine', 0.1, 0);
      this.playTone(1318.5 * j, 0.14, 'sine', 0.11, 0.06);
    } else {
      // 🔥 Hype fire swoosh
      this.playNoiseBurst(0.09, 0.07, 0, 'bandpass', 1800, 1.2);
      this.playTone(330 * j, 0.14, 'sawtooth', 0.08, 0.02, 660 * j);
    }
  }

  playEventHorn() {
    this.duckBgm(0.3, 1.0);
    this.playTone(392, 0.18, 'sawtooth', 0.09, 0);
    this.playTone(523.25, 0.18, 'sawtooth', 0.1, 0.15);
    this.playTone(783.99, 0.36, 'triangle', 0.13, 0.3);
  }

  playWin() {
    this.duckBgm(0.22, 1.6);
    this.playTone(98, 1.2, 'sine', 0.2, 0, 94);
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => this.playTone(f, 0.38, 'triangle', 0.13, idx * 0.1));
  }
}

export const sfx = new SoundEngine();
