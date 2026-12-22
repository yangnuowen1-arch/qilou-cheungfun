type AudioContextCtor = typeof AudioContext;
type ToppingSoundKind = 'egg' | 'meat' | 'lettuce' | 'scallion';

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext || win.webkitAudioContext || null;
}

export class GameAudio {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brushNoiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastScrapeTickAt = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.ctx && this.ctx.state === 'running') {
      try {
        void this.ctx.suspend();
      } catch (_err) {
        // Ignore suspend errors
      }
    } else if (!muted && this.ctx && this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume();
      } catch (_err) {
        // Ignore resume errors
      }
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (!this.ctx) {
      const Ctor = getAudioContextCtor();
      if (!Ctor) return;
      try {
        const ctx = new Ctor();
        const sfxBus = ctx.createGain();
        sfxBus.gain.value = 1.0;

        const warmthFilter = ctx.createBiquadFilter();
        warmthFilter.type = 'lowpass';
        warmthFilter.frequency.value = 6500;
        warmthFilter.Q.value = 0.7;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.14;

        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.78;

        sfxBus.connect(warmthFilter);
        warmthFilter.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.sfxBus = sfxBus;
        this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, 1.2);
        this.brushNoiseBuffer = this.createBrushNoiseBuffer(ctx, 0.6);
      } catch (_err) {
        this.ctx = null;
        this.sfxBus = null;
        this.pinkNoiseBuffer = null;
        this.brushNoiseBuffer = null;
        return;
      }
    }
    if (!this.muted && this.ctx && this.ctx.state === 'suspended') {
      try {
        void this.ctx.resume();
      } catch (_err) {
        // Ignore unlock errors
      }
    }
  }

  handleVisibilityChange(hidden: boolean): void {
    if (!this.ctx) return;
    try {
      if (hidden) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend();
        }
      } else if (!this.muted && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch (_err) {
      // Ignore visibility transition errors
    }
  }

  private getReadyBus(): { ctx: AudioContext; bus: GainNode } | null {
    if (this.muted || !this.ctx || !this.sfxBus || this.ctx.state !== 'running') {
      return null;
    }
    return { ctx: this.ctx, bus: this.sfxBus };
  }

  private jitter(value: number, pct: number): number {
    return value * (1 + (Math.random() * 2 - 1) * pct);
  }

  private normalizeBuffer(data: Float32Array, peakTarget: number): void {
    let maxAbs = 0;
    for (let i = 0; i < data.length; i += 1) {
      const abs = Math.abs(data[i]);
      if (abs > maxAbs) maxAbs = abs;
    }
    const scale = maxAbs > 0.0001 ? peakTarget / maxAbs : 1;
    for (let i = 0; i < data.length; i += 1) {
      data[i] *= scale;
    }
  }

  // Paul Kellet 7-term pink noise approximation normalized safely to [-0.9, 0.9]
  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
    }

    this.normalizeBuffer(data, 0.9);
    return buffer;
  }

  // Lightly smoothed, band-softened noise for silky stainless scraping
  private createBrushNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    let lp1 = 0;
    let lp2 = 0;
    let prevIn = 0;
    let prevHp = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lp1 = lp1 * 0.52 + white * 0.48;
      lp2 = lp2 * 0.42 + lp1 * 0.58;
      const hp = lp2 - prevIn + 0.965 * prevHp;
      prevIn = lp2;
      prevHp = hp;
      data[i] = hp;
    }

    this.normalizeBuffer(data, 0.9);
    return buffer;
  }

  private applyEnvelope(
    gainParam: AudioParam,
    start: number,
    peak: number,
    attackSec: number,
    decaySec: number
  ): void {
    const safePeak = Math.max(0.0002, peak);
    const safeAttack = Math.max(0.003, attackSec);
    const safeDecay = Math.max(0.01, decaySec);
    gainParam.setValueAtTime(0.0001, start);
    gainParam.linearRampToValueAtTime(safePeak, start + safeAttack);
    gainParam.exponentialRampToValueAtTime(0.0001, start + safeAttack + safeDecay);
  }

  private playTone(
    ctx: AudioContext,
    dest: AudioNode,
    type: OscillatorType,
    start: number,
    startFreq: number,
    endFreq: number,
    peakGain: number,
    attackSec: number,
    decaySec: number,
    pitchSweepSec?: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const f0 = Math.max(20, startFreq);
    const f1 = Math.max(20, endFreq);
    osc.frequency.setValueAtTime(f0, start);
    if (f1 !== f0) {
      const sweepDur = Math.max(0.008, pitchSweepSec !== undefined ? pitchSweepSec : attackSec + decaySec);
      osc.frequency.exponentialRampToValueAtTime(f1, start + sweepDur);
    }
    this.applyEnvelope(gain.gain, start, peakGain, attackSec, decaySec);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + attackSec + decaySec + 0.02);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    dest: AudioNode,
    buffer: AudioBuffer,
    start: number,
    filterType: BiquadFilterType,
    startFreq: number,
    midFreq: number | null,
    endFreq: number,
    q: number,
    peakGain: number,
    attackSec: number,
    decaySec: number
  ): void {
    const totalDur = attackSec + decaySec + 0.02;
    const maxOffset = Math.max(0, buffer.duration - totalDur - 0.02);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    const f0 = Math.max(40, startFreq);
    const f2 = Math.max(40, endFreq);
    filter.frequency.setValueAtTime(f0, start);
    if (midFreq !== null) {
      const f1 = Math.max(40, midFreq);
      const midTime = start + (attackSec + decaySec) * 0.42;
      filter.frequency.exponentialRampToValueAtTime(f1, midTime);
      filter.frequency.exponentialRampToValueAtTime(f2, start + attackSec + decaySec);
    } else if (f2 !== f0) {
      filter.frequency.exponentialRampToValueAtTime(f2, start + attackSec + decaySec);
    }

    const gain = ctx.createGain();
    this.applyEnvelope(gain.gain, start, peakGain, attackSec, decaySec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(start, offset);
    src.stop(start + totalDur);
  }

  // Soft wooden marimba/bubble tap
  playButtonPop(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const f0 = this.jitter(360, 0.05);
      const f1 = this.jitter(440, 0.05);
      const g = this.jitter(0.11, 0.08);
      this.playTone(ctx, bus, 'sine', now, f0, f1, g, 0.005, 0.055, 0.05);
      this.playTone(ctx, bus, 'triangle', now, f0 * 1.005, f1 * 1.005, g * 0.35, 0.005, 0.048, 0.045);
    } catch (_err) {
      // Ignore Web Audio node errors on legacy WebViews
    }
  }

  // Smooth stainless rail glide + soft damped steel thud
  playDrawerToggle(open: boolean): void {
    const ready = this.getReadyBus();
    if (!ready || !this.pinkNoiseBuffer) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const startFreq = this.jitter(open ? 520 : 920, 0.05);
      const endFreq = this.jitter(open ? 920 : 520, 0.05);
      this.playFilteredNoise(
        ctx,
        bus,
        this.pinkNoiseBuffer,
        now,
        'bandpass',
        startFreq,
        null,
        endFreq,
        1.3,
        this.jitter(0.11, 0.08),
        0.012,
        0.135
      );

      const thudAt = now + (open ? 0.012 : 0.095);
      const thudFreq = this.jitter(open ? 185 : 172, 0.05);
      this.playTone(
        ctx,
        bus,
        'sine',
        thudAt,
        thudFreq,
        thudFreq * 0.62,
        this.jitter(0.085, 0.08),
        0.006,
        0.075,
        0.06
      );
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Warm ladle rice-batter pour + 3 soft muted bubble droplets
  playPour(): void {
    const ready = this.getReadyBus();
    if (!ready || !this.pinkNoiseBuffer) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;

      this.playFilteredNoise(
        ctx,
        bus,
        this.pinkNoiseBuffer,
        now,
        'bandpass',
        this.jitter(240, 0.05),
        this.jitter(460, 0.05),
        this.jitter(320, 0.05),
        1.6,
        this.jitter(0.15, 0.08),
        0.025,
        0.42
      );

      const bubbleBases = [235, 290, 345];
      for (let i = 0; i < bubbleBases.length; i += 1) {
        const t = now + 0.05 + i * this.jitter(0.105, 0.07);
        const startF = this.jitter(bubbleBases[i], 0.06);
        const endF = Math.min(395, startF * this.jitter(1.18, 0.05));
        this.playTone(
          ctx,
          bus,
          'sine',
          t,
          startF,
          endF,
          this.jitter(0.055, 0.08),
          0.01,
          0.075,
          0.065
        );
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Organic food foley per topping with ±6% pitch jitter
  playTopping(kind?: ToppingSoundKind): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const pink = this.pinkNoiseBuffer;
      const brush = this.brushNoiseBuffer;

      if (kind === 'egg') {
        // Gentle crisp shell tap + soft yolk drop
        if (pink) {
          this.playFilteredNoise(
            ctx,
            bus,
            pink,
            now,
            'bandpass',
            this.jitter(1650, 0.06),
            null,
            this.jitter(1150, 0.06),
            2.2,
            this.jitter(0.09, 0.08),
            0.004,
            0.032
          );
        }
        this.playTone(
          ctx,
          bus,
          'triangle',
          now,
          this.jitter(590, 0.06),
          this.jitter(360, 0.06),
          this.jitter(0.085, 0.08),
          0.004,
          0.042,
          0.038
        );
        this.playTone(
          ctx,
          bus,
          'sine',
          now + 0.038,
          this.jitter(295, 0.06),
          this.jitter(165, 0.06),
          this.jitter(0.11, 0.08),
          0.01,
          0.085,
          0.075
        );
      } else if (kind === 'meat') {
        // Warm muted soft plop
        const f0 = this.jitter(225, 0.06);
        const f1 = this.jitter(115, 0.06);
        this.playTone(ctx, bus, 'sine', now, f0, f1, this.jitter(0.13, 0.08), 0.008, 0.08, 0.07);
        this.playTone(
          ctx,
          bus,
          'triangle',
          now,
          f0 * 1.08,
          f1 * 1.05,
          this.jitter(0.045, 0.08),
          0.007,
          0.055,
          0.05
        );
        if (pink) {
          this.playFilteredNoise(
            ctx,
            bus,
            pink,
            now,
            'lowpass',
            this.jitter(420, 0.06),
            null,
            this.jitter(200, 0.06),
            1.1,
            this.jitter(0.07, 0.08),
            0.008,
            0.065
          );
        }
      } else if (kind === 'lettuce') {
        // Crisp airy leaf rustle via bandpass pink noise
        if (pink) {
          this.playFilteredNoise(
            ctx,
            bus,
            pink,
            now,
            'bandpass',
            this.jitter(1350, 0.06),
            this.jitter(2250, 0.06),
            this.jitter(1550, 0.06),
            1.4,
            this.jitter(0.1, 0.08),
            0.008,
            0.075
          );
          this.playFilteredNoise(
            ctx,
            bus,
            pink,
            now + 0.045,
            'bandpass',
            this.jitter(1750, 0.06),
            null,
            this.jitter(1100, 0.06),
            1.6,
            this.jitter(0.075, 0.08),
            0.009,
            0.068
          );
        } else {
          this.playTone(ctx, bus, 'sine', now, this.jitter(520, 0.06), this.jitter(360, 0.06), 0.07, 0.006, 0.055);
        }
      } else if (kind === 'scallion') {
        // Light airy sprinkle pops
        const offsets = [0, 0.032, 0.068];
        const pitches = [620, 760, 880];
        for (let i = 0; i < offsets.length; i += 1) {
          const t = now + offsets[i] + Math.random() * 0.008;
          const pf = this.jitter(pitches[i], 0.06);
          this.playTone(
            ctx,
            bus,
            'sine',
            t,
            pf,
            pf * this.jitter(1.16, 0.05),
            this.jitter(0.055 - i * 0.008, 0.08),
            0.004,
            0.038,
            0.03
          );
        }
        if (brush) {
          this.playFilteredNoise(
            ctx,
            bus,
            brush,
            now,
            'bandpass',
            this.jitter(1850, 0.06),
            null,
            this.jitter(2350, 0.06),
            1.8,
            this.jitter(0.055, 0.08),
            0.006,
            0.07
          );
        }
      } else {
        // Default soft organic plop
        const f0 = this.jitter(390, 0.06);
        const f1 = this.jitter(190, 0.06);
        this.playTone(ctx, bus, 'sine', now, f0, f1, this.jitter(0.11, 0.08), 0.007, 0.075, 0.065);
        this.playTone(ctx, bus, 'triangle', now, f0 * 1.02, f1 * 1.02, this.jitter(0.04, 0.08), 0.006, 0.052, 0.045);
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Cozy dim-sum steam puff
  playSteamHiss(): void {
    const ready = this.getReadyBus();
    if (!ready || !this.pinkNoiseBuffer) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      this.playFilteredNoise(
        ctx,
        bus,
        this.pinkNoiseBuffer,
        now,
        'bandpass',
        this.jitter(1450, 0.04),
        this.jitter(2550, 0.05),
        this.jitter(1800, 0.05),
        0.9,
        this.jitter(0.07, 0.08),
        0.045,
        0.38
      );
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Warm Cantonese service bell / celesta chime (A5 + E6)
  playPerfectDing(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const notes = [880, 1318.5];
      for (let i = 0; i < notes.length; i += 1) {
        const start = now + i * 0.082;
        const freq = this.jitter(notes[i], 0.006);
        const peak = this.jitter(0.125, 0.06);
        this.playTone(ctx, bus, 'sine', start, freq, freq, peak, 0.006, 0.42);
        this.playTone(ctx, bus, 'sine', start, freq * 2, freq * 2, peak * 0.25, 0.006, 0.26);
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Soft brushed-steel glide modulated by swipe progress (throttled >= 65ms)
  playScrapeTick(progress: number): void {
    const ready = this.getReadyBus();
    if (!ready || !this.brushNoiseBuffer) return;
    const nowMs = typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    if (nowMs - this.lastScrapeTickAt < 65) return;
    this.lastScrapeTickAt = nowMs;

    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const clamped = Math.max(0, Math.min(1, progress));
      const baseFreq = this.jitter(850 + clamped * 950, 0.05);
      this.playFilteredNoise(
        ctx,
        bus,
        this.brushNoiseBuffer,
        now,
        'bandpass',
        baseFreq,
        null,
        baseFreq * this.jitter(1.12, 0.04),
        2.0,
        this.jitter(0.085, 0.08),
        0.008,
        0.055
      );
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Satisfying soft ceramic-plate landing + smooth fold swoosh
  playScrapeFinish(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;

      if (this.brushNoiseBuffer) {
        this.playFilteredNoise(
          ctx,
          bus,
          this.brushNoiseBuffer,
          now,
          'bandpass',
          this.jitter(780, 0.05),
          this.jitter(1420, 0.05),
          this.jitter(920, 0.05),
          1.7,
          this.jitter(0.085, 0.08),
          0.01,
          0.09
        );
      }

      const landAt = now + 0.032;
      const f0 = this.jitter(320, 0.04);
      const f1 = this.jitter(520, 0.04);
      this.playTone(ctx, bus, 'sine', landAt, f0, f1, this.jitter(0.115, 0.08), 0.006, 0.11, 0.065);
      this.playTone(
        ctx,
        bus,
        'triangle',
        landAt,
        f0 * 1.01,
        f1 * 1.01,
        this.jitter(0.048, 0.08),
        0.006,
        0.085,
        0.055
      );
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Silky sweet-soy drizzle (filtered pinkNoise + 2 warm liquid glug notes)
  playSauceDrizzle(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;

      if (this.pinkNoiseBuffer) {
        this.playFilteredNoise(
          ctx,
          bus,
          this.pinkNoiseBuffer,
          now,
          'bandpass',
          this.jitter(480, 0.05),
          null,
          this.jitter(780, 0.05),
          1.5,
          this.jitter(0.085, 0.08),
          0.012,
          0.175
        );
      }

      for (let i = 0; i < 2; i += 1) {
        const t = now + i * 0.078;
        const startF = this.jitter(300 + i * 38, 0.05);
        const endF = this.jitter(420 + i * 40, 0.05);
        this.playTone(ctx, bus, 'sine', t, startF, endF, this.jitter(0.095, 0.08), 0.012, 0.085, 0.065);
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Warm brassy cash-register chime (C6-E6-G6)
  playCoinChime(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const freqs = [1046.5, 1318.5, 1567.98];
      for (let i = 0; i < freqs.length; i += 1) {
        const t = now + i * 0.048;
        const f = this.jitter(freqs[i], 0.008);
        const peak = this.jitter(0.11, 0.07);
        this.playTone(ctx, bus, 'sine', t, f, f, peak, 0.005, 0.25);
        this.playTone(ctx, bus, 'triangle', t, f * 1.002, f * 1.002, peak * 0.38, 0.005, 0.19);
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Satisfying funny rubber flip-flop thwack
  playSlap(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;

      if (this.pinkNoiseBuffer) {
        this.playFilteredNoise(
          ctx,
          bus,
          this.pinkNoiseBuffer,
          now,
          'bandpass',
          this.jitter(720, 0.06),
          null,
          this.jitter(260, 0.06),
          1.1,
          this.jitter(0.28, 0.08),
          0.003,
          0.115
        );
      }

      this.playTone(
        ctx,
        bus,
        'sine',
        now,
        this.jitter(170, 0.06),
        this.jitter(58, 0.06),
        this.jitter(0.24, 0.08),
        0.003,
        0.1,
        0.085
      );
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Warm wooden "uh-oh" muted double-bonk (zero sawtooth!)
  playErrorBuzz(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(680, now);
      lp.Q.value = 0.8;
      lp.connect(bus);

      const notes = [270, 200];
      for (let i = 0; i < notes.length; i += 1) {
        const t = now + i * 0.115;
        const f = this.jitter(notes[i], 0.04);
        this.playTone(
          ctx,
          lp,
          'triangle',
          t,
          f,
          f * 0.92,
          this.jitter(0.16, 0.08),
          0.01,
          0.115,
          0.1
        );
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Playful cartoon slide-whistle / comic double-chirp (zero square wave!)
  playRunnerShout(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1800, now);
      lp.Q.value = 0.7;
      lp.connect(bus);

      const pairs = [
        [460, 720],
        [540, 820],
      ];
      for (let i = 0; i < pairs.length; i += 1) {
        const t = now + i * 0.118;
        const f0 = this.jitter(pairs[i][0], 0.045);
        const f1 = this.jitter(pairs[i][1], 0.045);
        const peak = this.jitter(0.105, 0.08);
        this.playTone(ctx, lp, 'sine', t, f0, f1, peak, 0.008, 0.105, 0.082);
        this.playTone(ctx, lp, 'triangle', t, f0, f1, peak * 0.36, 0.008, 0.095, 0.08);
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }

  // Warm celebratory Cantonese pentatonic roll (C5-D5-E5-G5-C6)
  playUpgradeBuy(): void {
    const ready = this.getReadyBus();
    if (!ready) return;
    try {
      const { ctx, bus } = ready;
      const now = ctx.currentTime;
      const notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i += 1) {
        const t = now + i * 0.056;
        const f = this.jitter(notes[i], 0.008);
        const peak = this.jitter(0.11, 0.06);
        this.playTone(ctx, bus, 'sine', t, f, f, peak, 0.006, 0.24);
        this.playTone(ctx, bus, 'triangle', t, f * 1.003, f * 1.003, peak * 0.32, 0.006, 0.18);
      }
    } catch (_err) {
      // Ignore Web Audio errors
    }
  }
}
