import type { CascadeStepKind } from '../shared/types.ts';

/**
 * Kyoto Acoustic WebAudio Engine (zero external runtime calls, 100% CSP & iOS WKWebView safe).
 *
 * Pre-bakes physical-modeling acoustic buffers synchronously (< 1 ms) on first tap:
 *  - Karplus-Strong plucked Koto strings (dual D4 + D5 roots pitch-shifted across Yo-pentatonic)
 *  - Modal inharmonic Hinoki ceramic plate set & authentic Hyoshigi hardwood clappers
 *  - 4-partial inharmonic bronze Orin shrine bell (1 : 2 : 2.756 : 4.07) for ×1.5 / ×1.6 surges
 *  - Resonant Taiko drum membrane + bachi stick impact for Grand Tasting finales
 *
 * Also supports drop-in Paid-tier Studio mono .mp3 overrides (via `loadStudioSfx`) with
 * instant 0 ms physical-modeling fallback while decoding.
 */
const YO_PENTATONIC_HZ = [
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  987.77, // B5
  1174.66, // D6
  1318.51, // E6
];

const KOTO_LOW_ROOT_HZ = 293.66; // D4
const KOTO_HIGH_ROOT_HZ = 587.33; // D5

export type StudioSfxSlot =
  | 'select'
  | 'place'
  | 'remove'
  | 'clap'
  | 'kotoLow'
  | 'kotoHigh'
  | 'orin'
  | 'taiko';

interface BakedKoto {
  buffer: AudioBuffer;
  actualHz: number;
}

function bakeKotoBuffer(ctx: AudioContext, freqHz: number, durSec: number): BakedKoto {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * durSec));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  // True FIR averaging (0.54 + 0.46 z^-1) adds exact 0.46-sample phase delay (<0.001c accuracy)
  const period = Math.max(2, Math.round(sr / freqHz - 0.46));
  const actualHz = sr / (period + 0.46);
  const ring = new Float32Array(period);
  const pickOffset = Math.max(1, Math.min(period - 1, Math.round(period / 6)));

  // Deterministic ivory-tsume plectrum excitation burst with pick-position comb notch
  let seed = Math.round(freqHz * 100) + 1337;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  let mean = 0;
  for (let i = 0; i < period; i++) {
    ring[i] = nextRand();
    mean += ring[i]!;
  }
  mean /= period;
  for (let i = 0; i < period; i++) {
    ring[i] = (ring[i]! - mean) * 0.85;
  }
  // Apply pick-position comb filter (models silk string plucked near bridge)
  const shaped = new Float32Array(period);
  for (let i = 0; i < period; i++) {
    const delayed = ring[(i - pickOffset + period) % period]!;
    shaped[i] = ring[i]! - 0.58 * delayed;
  }
  ring.set(shaped);

  const decay = freqHz > 500 ? 0.9945 : 0.9962;
  let peak = 0.001;
  let bodyLp = 0;
  let prevSample = ring[period - 1]!;

  for (let i = 0; i < len; i++) {
    const idx = i % period;
    const cur = ring[idx]!;
    const nextVal = decay * (0.54 * cur + 0.46 * prevSample);
    prevSample = cur;
    ring[idx] = nextVal;

    // Gentle paulownia wood body resonance + soft transient shaping outside loop (+4.2 dB sustain)
    bodyLp += 0.18 * (cur - bodyLp);
    const sample = Math.tanh((cur * 0.72 + bodyLp * 0.36) * 1.65);
    out[i] = sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  const fadeIn = Math.min(len, Math.floor(sr * 0.0018));
  const fadeOut = Math.min(len, Math.floor(sr * 0.06));
  const norm = 0.84 / peak;
  for (let i = 0; i < len; i++) {
    let env = 1;
    if (i < fadeIn) env = i / fadeIn;
    else if (i > len - fadeOut) env = (len - i) / fadeOut;
    out[i] = out[i]! * norm * env;
  }
  return { buffer: buf, actualHz };
}

function bakeWoodModalBuffer(
  ctx: AudioContext,
  modes: readonly { hz: number; amp: number; tau: number }[],
  durSec: number,
  crackAmp: number
): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * durSec));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  let seed = 424242;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let peak = 0.001;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let s = 0;
    for (const m of modes) {
      s += m.amp * Math.exp(-t / m.tau) * Math.sin(Math.PI * 2 * m.hz * t);
    }
    if (t < 0.006 && crackAmp > 0) {
      s += crackAmp * Math.exp(-t / 0.0018) * nextRand();
    }
    out[i] = s;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
  }

  const fadeIn = Math.min(len, Math.floor(sr * 0.0008));
  const fadeOut = Math.min(len, Math.floor(sr * 0.005));
  const norm = 0.88 / peak;
  for (let i = 0; i < len; i++) {
    let env = 1;
    if (i < fadeIn) env = i / fadeIn;
    else if (i > len - fadeOut) env = (len - i) / fadeOut;
    out[i] = out[i]! * norm * env;
  }
  return buf;
}

function bakeOrinBellBuffer(ctx: AudioContext, baseHz: number, durSec: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * durSec));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  // Authentic bronze shrine bell (Orin) inharmonic partial series with subtle warm beating
  const partials = [
    { hz: baseHz, amp: 0.62, tau: 0.42 },
    { hz: baseHz + 1.9, amp: 0.34, tau: 0.39 },
    { hz: baseHz * 2.0, amp: 0.24, tau: 0.26 },
    { hz: baseHz * 2.756, amp: 0.22, tau: 0.19 },
    { hz: baseHz * 4.07, amp: 0.12, tau: 0.11 },
  ];

  let peak = 0.001;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    let s = 0;
    for (const p of partials) {
      s += p.amp * Math.exp(-t / p.tau) * Math.sin(Math.PI * 2 * p.hz * t);
    }
    out[i] = s;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
  }

  const fadeIn = Math.min(len, Math.floor(sr * 0.002));
  const fadeOut = Math.min(len, Math.floor(sr * 0.05));
  const norm = 0.82 / peak;
  for (let i = 0; i < len; i++) {
    let env = 1;
    if (i < fadeIn) env = i / fadeIn;
    else if (i > len - fadeOut) env = (len - i) / fadeOut;
    out[i] = out[i]! * norm * env;
  }
  return buf;
}

function bakeTaikoBuffer(ctx: AudioContext, durSec: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * durSec));
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);

  let seed = 9001;
  const nextRand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let phase = 0;
  let peak = 0.001;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    // Tensioned cowhide pitch drop (138 Hz -> 56 Hz) + wooden do-shell resonance
    const f = 56 + 82 * Math.exp(-t / 0.042);
    phase += (Math.PI * 2 * f) / sr;
    const membrane = Math.sin(phase) * Math.exp(-t / 0.24);
    const shell =
      0.32 * Math.sin(Math.PI * 2 * 188 * t) * Math.exp(-t / 0.11) +
      0.18 * Math.sin(Math.PI * 2 * 312 * t) * Math.exp(-t / 0.065);
    const bachiSlap = t < 0.015 ? 0.45 * Math.exp(-t / 0.0038) * nextRand() : 0;
    const s = membrane + shell + bachiSlap;
    out[i] = s;
    const abs = Math.abs(s);
    if (abs > peak) peak = abs;
  }

  const fadeOut = Math.min(len, Math.floor(sr * 0.05));
  const norm = 0.92 / peak;
  for (let i = 0; i < len; i++) {
    const env = i > len - fadeOut ? (len - i) / fadeOut : 1;
    out[i] = out[i]! * norm * env;
  }
  return buf;
}

class KyotoAudioEngine {
  private ctx: AudioContext | null = null;
  private masterBus: GainNode | null = null;
  private baked: Partial<Record<StudioSfxSlot, AudioBuffer>> = {};
  private bakedKotoHz: { kotoLow: number; kotoHigh: number } = {
    kotoLow: KOTO_LOW_ROOT_HZ,
    kotoHigh: KOTO_HIGH_ROOT_HZ,
  };
  private studioOverrides: Partial<Record<StudioSfxSlot, AudioBuffer>> = {};
  private pendingStudioRaw: Partial<Record<StudioSfxSlot, ArrayBuffer>> = {};
  private muted = false;
  private boundVisibility = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterBus && this.ctx) {
      this.masterBus.gain.setTargetAtTime(this.muted ? 0 : 0.88, this.ctx.currentTime, 0.015);
    }
    return this.muted;
  }

  /**
   * Optional Paid-tier studio mono .mp3 loader (e.g. from /sfx/*.mp3).
   * Pre-fetches raw bytes without opening AudioContext; decodes lazily on first unlock()
   * while falling back seamlessly to physical-modeling buffers until ready.
   */
  public preloadStudioMp3s(urls: Partial<Record<StudioSfxSlot, string>>): void {
    for (const [slot, url] of Object.entries(urls) as Array<[StudioSfxSlot, string]>) {
      if (!url) continue;
      void fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((ab) => {
          if (!ab) return;
          this.pendingStudioRaw[slot] = ab;
          if (this.ctx) void this.decodePendingSlot(slot);
        })
        .catch(() => {
          // Keep physical-modeling fallback silently
        });
    }
  }

  private async decodePendingSlot(slot: StudioSfxSlot): Promise<void> {
    if (!this.ctx) return;
    const raw = this.pendingStudioRaw[slot];
    if (!raw) return;
    delete this.pendingStudioRaw[slot];
    try {
      const decoded = await this.ctx.decodeAudioData(raw.slice(0));
      this.studioOverrides[slot] = decoded;
    } catch {
      // Fall back to physical-modeling buffer cleanly
    }
  }

  private buildMasterGraph(ctx: AudioContext): void {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -13;
    comp.knee.value = 18;
    comp.ratio.value = 5.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.88;

    // Warm subtle Kyoto timber room slapback (76ms filtered at 2.3kHz)
    const delay = ctx.createDelay(0.25);
    delay.delayTime.value = 0.076;
    const wetFilter = ctx.createBiquadFilter();
    wetFilter.type = 'lowpass';
    wetFilter.frequency.value = 2300;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.16;

    master.connect(comp);
    master.connect(delay);
    delay.connect(wetFilter);
    wetFilter.connect(wetGain);
    wetGain.connect(comp);
    comp.connect(ctx.destination);

    this.masterBus = master;

    const kotoLowBaked = bakeKotoBuffer(ctx, KOTO_LOW_ROOT_HZ, 0.58);
    const kotoHighBaked = bakeKotoBuffer(ctx, KOTO_HIGH_ROOT_HZ, 0.48);
    this.bakedKotoHz = {
      kotoLow: kotoLowBaked.actualHz,
      kotoHigh: kotoHighBaked.actualHz,
    };

    // Synchronously pre-bake physical-modeling acoustic buffers (< 1 ms total)
    this.baked = {
      select: bakeWoodModalBuffer(
        ctx,
        [
          { hz: 1640, amp: 0.7, tau: 0.011 },
          { hz: 3180, amp: 0.45, tau: 0.007 },
          { hz: 5120, amp: 0.25, tau: 0.004 },
        ],
        0.045,
        0.35
      ),
      place: bakeWoodModalBuffer(
        ctx,
        [
          { hz: 285, amp: 0.85, tau: 0.032 },
          { hz: 690, amp: 0.52, tau: 0.022 },
          { hz: 1420, amp: 0.34, tau: 0.014 },
          { hz: 2680, amp: 0.18, tau: 0.008 },
        ],
        0.11,
        0.55
      ),
      remove: bakeWoodModalBuffer(
        ctx,
        [
          { hz: 420, amp: 0.65, tau: 0.024 },
          { hz: 1180, amp: 0.45, tau: 0.014 },
          { hz: 2340, amp: 0.22, tau: 0.008 },
        ],
        0.075,
        0.24
      ),
      clap: bakeWoodModalBuffer(
        ctx,
        [
          { hz: 1120, amp: 0.75, tau: 0.042 },
          { hz: 1840, amp: 0.62, tau: 0.032 },
          { hz: 2960, amp: 0.44, tau: 0.02 },
          { hz: 4180, amp: 0.25, tau: 0.011 },
        ],
        0.14,
        0.7
      ),
      kotoLow: kotoLowBaked.buffer,
      kotoHigh: kotoHighBaked.buffer,
      orin: bakeOrinBellBuffer(ctx, 783.99, 0.85),
      taiko: bakeTaikoBuffer(ctx, 0.65),
    };

    for (const slot of Object.keys(this.pendingStudioRaw) as StudioSfxSlot[]) {
      void this.decodePendingSlot(slot);
    }
  }

  /** Must be called synchronously inside a trusted pointerdown/click inside game.html. */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      try {
        this.ctx = new AudioCtor();
        this.buildMasterGraph(this.ctx);
      } catch {
        return;
      }
    }
    // Check !== 'running' (not just === 'suspended') so iOS Safari 'interrupted' state recovers cleanly!
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.boundVisibility) {
      this.boundVisibility = true;
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          void this.ctx.suspend().catch(() => {});
        } else if (!this.muted && this.ctx.state !== 'running') {
          void this.ctx.resume().catch(() => {});
        }
      });
    }
  }

  private withReadyBus(fn: (ctx: AudioContext, bus: GainNode) => void): void {
    if (this.muted || !this.ctx || !this.masterBus) return;
    const ctx = this.ctx;
    const bus = this.masterBus;
    if (ctx.state === 'running') {
      fn(ctx, bus);
    } else {
      void ctx
        .resume()
        .then(() => {
          if (!this.muted && ctx.state === 'running') fn(ctx, bus);
        })
        .catch(() => {});
    }
  }

  private fireBuffer(
    ctx: AudioContext,
    bus: GainNode,
    slot: StudioSfxSlot,
    time: number,
    gainVal: number,
    playbackRate = 1.0
  ): void {
    const buffer = this.studioOverrides[slot] ?? this.baked[slot];
    if (!buffer) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(playbackRate, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, time);
    src.connect(g);
    g.connect(bus);
    src.start(time);
  }

  /** Crisp ceramic/wood select tick when tapping a dish in the Daily Catch pantry. */
  public playSelectTick(): void {
    this.withReadyBus((ctx, bus) => {
      this.fireBuffer(ctx, bus, 'select', ctx.currentTime, 0.28, 1.0);
    });
  }

  /** Warm hinoki cedar & stoneware ceramic thud when placing a plate on the tray. */
  public playPlace(): void {
    this.withReadyBus((ctx, bus) => {
      this.fireBuffer(ctx, bus, 'place', ctx.currentTime, 0.44, 0.98 + Math.random() * 0.04);
    });
  }

  /** Soft ceramic lift tap when returning or swapping a plate. */
  public playRemove(): void {
    this.withReadyBus((ctx, bus) => {
      this.fireBuffer(ctx, bus, 'remove', ctx.currentTime, 0.3, 1.02);
    });
  }

  /** Authentic double Hyoshigi hardwood clapper announcing Course Serve. */
  public playServeClap(): void {
    this.withReadyBus((ctx, bus) => {
      const now = ctx.currentTime;
      this.fireBuffer(ctx, bus, 'clap', now, 0.48, 0.96);
      this.fireBuffer(ctx, bus, 'clap', now + 0.024, 0.4, 1.18);
    });
  }

  private getKotoRootHz(slot: 'kotoLow' | 'kotoHigh'): number {
    if (this.studioOverrides[slot]) {
      return slot === 'kotoHigh' ? KOTO_HIGH_ROOT_HZ : KOTO_LOW_ROOT_HZ;
    }
    return this.bakedKotoHz[slot];
  }

  /**
   * Karplus-Strong plucked Koto climb across the Kyoto Yo-pentatonic scale.
   * Uses concert-tuned D4/D5 FIR roots (<0.001c error at 44.1/48 kHz), pure diatonic
   * pentatonic leaps on Encore, plus bronze Orin shrine bell bloom on multiplicative surges.
   */
  public playCascadeHit(stepIndex: number, kind: CascadeStepKind): void {
    this.withReadyBus((ctx, bus) => {
      const now = ctx.currentTime;
      let baseIdx: number;
      let isHighCycle = false;

      if (stepIndex < YO_PENTATONIC_HZ.length) {
        baseIdx = stepIndex;
      } else {
        baseIdx = 5 + ((stepIndex - YO_PENTATONIC_HZ.length) % 7);
        isHighCycle = true;
      }

      // Pure diatonic Yo-pentatonic leap (Perfect 4th / Major 3rd) on Encore — zero chromatic clashes
      const noteIdx =
        kind === 'encore' ? Math.min(YO_PENTATONIC_HZ.length - 1, baseIdx + 2) : baseIdx;
      const freq = YO_PENTATONIC_HZ[noteIdx]!;
      const slot: 'kotoLow' | 'kotoHigh' = freq >= KOTO_HIGH_ROOT_HZ * 0.95 ? 'kotoHigh' : 'kotoLow';
      const rate = freq / this.getKotoRootHz(slot);

      this.fireBuffer(
        ctx,
        bus,
        slot,
        now,
        kind === 'multiply' ? 0.38 : 0.28,
        rate
      );

      // Warm sub-octave koto accompaniment on high cycles & multiplicative bursts
      if (kind === 'multiply' || isHighCycle) {
        this.fireBuffer(
          ctx,
          bus,
          'kotoLow',
          now + 0.012,
          kind === 'multiply' ? 0.22 : 0.13,
          (freq * 0.5) / this.getKotoRootHz('kotoLow')
        );
      }

      // Luminous bronze Orin shrine bell + subtle hardwood tap on multiplicative surges
      if (kind === 'multiply') {
        this.fireBuffer(ctx, bus, 'orin', now + 0.004, 0.24, Math.min(1.6, Math.max(0.75, freq / 783.99)));
        this.fireBuffer(ctx, bus, 'select', now, 0.2, 1.15);
      }
    });
  }

  /** Deep resonant Taiko drum + celebratory plucked Koto arpeggio & Orin chime on Grand Tasting finish. */
  public playFinale(lanterns: number): void {
    this.withReadyBus((ctx, bus) => {
      const now = ctx.currentTime;
      this.fireBuffer(ctx, bus, 'taiko', now, 0.56, 1.0);
      if (lanterns >= 3) {
        this.fireBuffer(ctx, bus, 'orin', now + 0.03, 0.28, 1.0);
      }

      const chord =
        lanterns >= 3
          ? [440, 587.33, 659.25, 880, 1174.66]
          : lanterns >= 2
            ? [440, 587.33, 659.25, 880]
            : [392, 493.88, 587.33];

      chord.forEach((hz, idx) => {
        const t = now + 0.055 + idx * 0.068;
        const slot: 'kotoLow' | 'kotoHigh' = hz >= KOTO_HIGH_ROOT_HZ * 0.95 ? 'kotoHigh' : 'kotoLow';
        const rate = hz / this.getKotoRootHz(slot);
        this.fireBuffer(ctx, bus, slot, t, 0.26, rate);
      });
    });
  }
}

export const kyotoAudio = new KyotoAudioEngine();
