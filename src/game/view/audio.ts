/**
 * Sound effects made with Web Audio, so the game ships no audio files and works offline.
 * The context is created on the first tap (browsers block audio before a gesture). Every sound is a
 * few short-lived nodes; nothing is kept between sounds except one noise buffer and the crowd bed.
 */
type Ctx = AudioContext;

export class Sfx {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private bed: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null;
  private muted = false;
  private level = 0.9;

  /** Call from a pointer or key handler: starts (or resumes) audio. Safe to call on every tap. */
  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = this.level;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }
  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : this.level;
    if (m) this.ambient(false);
  }
  get isMuted() {
    return this.muted;
  }

  private ready(): Ctx | null {
    return this.ctx && this.master && !this.muted && this.ctx.state === "running" ? this.ctx : null;
  }
  private burst(when: number, dur: number, freq: number, q: number, peak: number, type: BiquadFilterType = "bandpass") {
    const c = this.ctx!;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(f).connect(g).connect(this.master!);
    src.start(when, Math.random() * 0.5);
    src.stop(when + dur + 0.05);
  }
  private tone(when: number, dur: number, from: number, to: number, peak: number, type: OscillatorType = "sine") {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, when);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), when + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.master!);
    o.start(when);
    o.stop(when + dur + 0.05);
  }

  /** Bat meets ball. strength 0..1 (0.15 = a nudge, 1 = a full-blooded hit); perfect adds a sharp crack. */
  batHit(strength: number, perfect = false) {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    const s = Math.max(0.1, Math.min(1, strength));
    this.tone(t, 0.09, 520 + 380 * s, 160, 0.22 + 0.4 * s);
    this.burst(t, 0.07, 1800 + 1800 * s, 1.1, 0.25 + 0.5 * s);
    if (perfect) this.burst(t, 0.04, 4200, 2, 0.5);
  }
  /** Ball into pad or glove. */
  thud(weight = 0.5) {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    this.tone(t, 0.1, 190, 90, 0.18 + 0.2 * weight);
    this.burst(t, 0.06, 700, 0.8, 0.12 + 0.12 * weight, "lowpass");
  }
  /** Stumps shattering. */
  stumps() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    this.burst(t, 0.28, 1400, 0.7, 0.5);
    this.burst(t + 0.04, 0.2, 900, 1, 0.35);
    this.tone(t, 0.2, 260, 110, 0.28);
  }
  /** Bowler's release: a short rush of air. */
  whoosh(pace = 1) {
    const c = this.ready();
    if (!c) return;
    this.burst(c.currentTime, 0.28 / Math.max(0.6, pace), 1200, 0.6, 0.12, "highpass");
  }
  /** Small interface tick. */
  tick(high = false) {
    const c = this.ready();
    if (!c) return;
    this.tone(c.currentTime, 0.05, high ? 1500 : 980, high ? 1700 : 1100, 0.07, "triangle");
  }
  /** A good or perfect timing chime. */
  chime(perfect: boolean) {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    this.tone(t, 0.16, perfect ? 880 : 660, perfect ? 1320 : 770, 0.1, "triangle");
    if (perfect) this.tone(t + 0.08, 0.2, 1320, 1760, 0.08, "triangle");
  }

  /**
   * The crowd. level 0..1: 0.1 a murmur for a dot ball, 0.3 a run, 0.6 a four, 1 a six or a wicket.
   * Two formants of filtered noise with a swell and a long tail, so a bigger shot is louder and lasts longer.
   */
  roar(level: number) {
    const c = this.ready();
    if (!c) return;
    const l = Math.max(0.05, Math.min(1, level));
    const t = c.currentTime;
    const dur = 0.9 + 2.6 * l;
    for (const [freq, q, mul] of [[650, 0.7, 1], [1500, 0.6, 0.55], [320, 0.8, 0.6]] as const) {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.setValueAtTime(freq * (0.9 + 0.3 * l), t);
      f.frequency.linearRampToValueAtTime(freq * (1.1 + 0.3 * l), t + dur);
      f.Q.value = q;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05 + 0.32 * l * l * mul, t + 0.18 + 0.25 * l);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(this.master!);
      src.start(t, Math.random() * 0.4);
      src.stop(t + dur + 0.1);
    }
    if (l > 0.55) {
      // whistles and shouts on the big moments
      this.tone(t + 0.05, 0.35, 2100, 2600, 0.03 * l, "sine");
    }
  }
  /** A groan: the crowd's reaction to a dropped catch or a near miss. */
  groan() {
    const c = this.ready();
    if (!c) return;
    const t = c.currentTime;
    this.burst(t, 0.9, 420, 0.8, 0.14);
    this.tone(t, 0.7, 240, 150, 0.04, "sawtooth");
  }
  /** Background murmur that rises with the tension of the match (0..1). */
  ambient(on: boolean, tension = 0.3) {
    if (!on) {
      if (this.bed) {
        const b = this.bed;
        this.bed = null;
        try {
          b.gain.gain.setTargetAtTime(0, b.src.context.currentTime, 0.2);
          b.src.stop(b.src.context.currentTime + 1);
        } catch {
          /* already stopped */
        }
      }
      return;
    }
    const c = this.ready();
    if (!c) return;
    if (!this.bed) {
      const src = c.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 520;
      filter.Q.value = 0.5;
      const gain = c.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master!);
      src.start();
      this.bed = { src, gain, filter };
    }
    this.bed.gain.gain.setTargetAtTime(0.012 + 0.03 * Math.max(0, Math.min(1, tension)), c.currentTime, 0.4);
  }
  dispose() {
    this.ambient(false);
    const c = this.ctx;
    this.ctx = null;
    this.master = null;
    if (c && c.state !== "closed") void c.close();
  }
}
