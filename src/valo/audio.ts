import type { WeaponId } from './types';

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume = 0.75;
  private muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      const len = this.ctx.sampleRate * 1.2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || this.masterVolume <= 0.01 || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  public playShot(weapon: WeaponId, isEnemy = false): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const v = this.masterVolume * (isEnemy ? 0.34 : 0.72);

    // Sub punch oscillator
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = weapon === 'operator' ? 'sawtooth' : 'triangle';
    const startFreq = weapon === 'operator' ? 190 : weapon === 'vandal' ? 165 : weapon === 'phantom' ? 150 : 210;
    const dur = weapon === 'operator' ? 0.32 : weapon === 'phantom' ? 0.1 : 0.14;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + dur);
    og.gain.setValueAtTime(0.32 * v, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    // Crisp noise crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = weapon === 'phantom' ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(
      weapon === 'phantom' ? 1600 : weapon === 'operator' ? 1200 : weapon === 'vandal' ? 2100 : 2600,
      now
    );
    filter.Q.value = weapon === 'phantom' ? 1.1 : 0.7;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime((weapon === 'phantom' ? 0.28 : 0.48) * v, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + (weapon === 'operator' ? 0.34 : 0.12));
    noise.connect(filter);
    filter.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + (weapon === 'operator' ? 0.36 : 0.14));
  }

  public playHit(headshot: boolean): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const v = this.masterVolume;

    if (headshot) {
      // Crisp Valorant-style glassy headshot dink!
      [1480, 2220].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.012);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.12, now + 0.12);
        g.gain.setValueAtTime(0.22 * v, now + i * 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.012);
        osc.stop(now + 0.21);
      });
    } else {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(160, now + 0.06);
      g.gain.setValueAtTime(0.14 * v, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    }
  }

  // Escalating multi-kill chord chime (1K -> 2K -> 3K -> 4K -> ACE!)
  public playKillChime(streak: number): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const v = this.masterVolume;
    const roots = [392, 440, 493.88, 587.33, 659.25];
    const root = roots[Math.min(Math.max(1, streak), 5) - 1];
    [1, 1.5, 2].forEach((mult, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(root * mult, now + idx * 0.03);
      g.gain.setValueAtTime(0.14 * v, now + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45 + idx * 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.56);
    });
  }

  public playReload(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.24].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 540 : 780, now + offset);
      osc.frequency.exponentialRampToValueAtTime(i === 0 ? 290 : 420, now + offset + 0.05);
      g.gain.setValueAtTime(0.06 * this.masterVolume, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    });
  }

  public playBuy(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.09 * this.masterVolume, now + i * 0.045);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.12);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.045);
      osc.stop(now + i * 0.045 + 0.14);
    });
  }

  public playDash(): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1400, now);
    f.frequency.exponentialRampToValueAtTime(320, now + 0.24);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24 * this.masterVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    n.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.28);
  }

  public playSmoke(): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, now);
    f.frequency.exponentialRampToValueAtTime(280, now + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.22 * this.masterVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    n.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.6);
  }

  public playFlash(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2100, now);
    osc.frequency.exponentialRampToValueAtTime(1500, now + 0.35);
    g.gain.setValueAtTime(0.18 * this.masterVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.44);
  }

  public playSpikeBeep(urgent = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = urgent ? 1980 : 1240;
    g.gain.setValueAtTime(0.11 * this.masterVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playRoundEnd(win: boolean): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = win ? [440, 554.37, 659.25, 880] : [330, 293.66, 261.63];
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.12 * this.masterVolume, now + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.36);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.38);
    });
  }

  public playFootstep(): void {
    const ctx = this.getCtx();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 340;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.06 * this.masterVolume, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    n.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    n.start(now);
    n.stop(now + 0.07);
  }

  public destroy(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
