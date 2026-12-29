// Procedural Web Audio Synthesizer for Kage Blade (zero external audio files)

class KageAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastDrumTime = 0;

  public setMuted(m: boolean) {
    this.muted = m;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.0;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  private canPlay(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public slash(pitch = 1) {
    const ctx = this.canPlay();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 * pitch, now);
    filter.frequency.exponentialRampToValueAtTime(380 * pitch, now + 0.14);
    filter.Q.value = 1.8;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.17);
  }

  public hit(heavy = false) {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 185 : 260, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + (heavy ? 0.16 : 0.1));

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.28 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.18 : 0.12));

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (heavy ? 0.19 : 0.13));

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = ctx.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = heavy ? 1100 : 1700;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(heavy ? 0.16 : 0.1, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      n.connect(f).connect(ng).connect(ctx.destination);
      n.start(now);
      n.stop(now + 0.09);
    }
  }

  // Iconic sharp metallic Sekiro-like parry clang
  public parryPerfect() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;

    const freqs = [1180, 1775, 2940];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.42);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(idx === 0 ? 0.22 : 0.12 / (idx + 0.4), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (idx === 0 ? 0.48 : 0.34));

      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.5);
    });

    // Sub punch
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(210, now);
    sub.frequency.exponentialRampToValueAtTime(52, now + 0.2);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.24, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    sub.connect(sg).connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.24);
  }

  public postureBreak() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.55);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.5);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.62);

    this.gong(0.6);
  }

  public gong(volume = 0.25) {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    const partials = [110, 166, 224, 307];
    partials.forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i % 2 === 0 ? 'sine' : 'triangle';
      o.frequency.setValueAtTime(f, now);
      o.frequency.exponentialRampToValueAtTime(f * 0.985, now + 1.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime((volume * 0.4) / (i + 1), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.15 - i * 0.14);
      o.connect(g).connect(ctx.destination);
      o.start(now);
      o.stop(now + 1.2);
    });
  }

  public execution() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.slash(0.75);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, now);
    o.frequency.exponentialRampToValueAtTime(32, now + 0.45);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    o.connect(g).connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.52);

    const ring = ctx.createOscillator();
    ring.type = 'triangle';
    ring.frequency.setValueAtTime(1480, now + 0.04);
    ring.frequency.exponentialRampToValueAtTime(980, now + 0.5);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.18, now + 0.04);
    rg.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    ring.connect(rg).connect(ctx.destination);
    ring.start(now + 0.04);
    ring.stop(now + 0.54);
  }

  public ougi() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.gong(0.5);
    const sweep = ctx.createOscillator();
    sweep.type = 'sawtooth';
    sweep.frequency.setValueAtTime(220, now);
    sweep.frequency.exponentialRampToValueAtTime(880, now + 0.22);
    sweep.frequency.exponentialRampToValueAtTime(90, now + 0.65);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 600;
    filter.Q.value = 2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    sweep.connect(filter).connect(g).connect(ctx.destination);
    sweep.start(now);
    sweep.stop(now + 0.7);
  }

  public dash() {
    const ctx = this.canPlay();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2600, now);
    f.frequency.exponentialRampToValueAtTime(340, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.17);
  }

  public telegraph(kind: 'parry' | 'unblockable') {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    if (kind === 'parry') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, now);
      osc.frequency.exponentialRampToValueAtTime(1560, now + 0.08);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } else {
      // Dissonant crimson peril warning
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.linearRampToValueAtTime(205, now + 0.18);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(filter).connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
    }
  }

  public hurt() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(160, now);
    o.frequency.exponentialRampToValueAtTime(48, now + 0.2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 480;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    o.connect(filter).connect(g).connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.24);
  }

  public heal() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.06);
      g.gain.linearRampToValueAtTime(0.12, now + i * 0.06 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start(now + i * 0.06);
      o.stop(now + i * 0.06 + 0.42);
    });
  }

  public shrineChime() {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 587.33, 880, 1174.66].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.09);
      g.gain.linearRampToValueAtTime(0.11, now + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.65);
      o.connect(g).connect(ctx.destination);
      o.start(now + i * 0.09);
      o.stop(now + i * 0.09 + 0.7);
    });
  }

  public taikoPulse(intensity = 0.5) {
    const ctx = this.canPlay();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDrumTime < 0.28) return;
    this.lastDrumTime = now;

    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(98, now);
    o.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06 + intensity * 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    o.connect(g).connect(ctx.destination);
    o.start(now);
    o.stop(now + 0.27);
  }
}

export const kageAudio = new KageAudioEngine();
