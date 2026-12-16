/** Graphics level rules. Pure logic: fed with frame times, it only says when to change level. */
export const QUALITY_LEVELS = ["LOW", "MEDIUM", "HIGH", "ULTRA"] as const;
export type QualityLevel = (typeof QUALITY_LEVELS)[number];
export type QualityMode = "AUTO" | QualityLevel;
export const levelIndex = (l: QualityLevel) => QUALITY_LEVELS.indexOf(l);
export const levelAt = (i: number): QualityLevel => QUALITY_LEVELS[Math.max(0, Math.min(QUALITY_LEVELS.length - 1, i))] ?? "LOW";

export const BENCH_SECONDS = 3;
export const BENCH_WARMUP = 0.5;
export const BENCH_PASS_FPS = 50;
export const DROP_FPS = 24;
export const DROP_SECONDS = 4;
export const RISE_FPS = 55;
export const RISE_SECONDS = 20;
/** After a level proved too slow in play it is not tried again for this long. */
export const RETRY_BLOCK_SECONDS = 300;

export type BenchAction = { type: "none" } | { type: "step"; to: QualityLevel } | { type: "done"; level: QualityLevel; failed: QualityLevel | null };

/**
 * First-launch speed test. Starts on LOW, measures 3 seconds, and climbs one level at a time
 * while the frame rate stays above 50. It never starts high.
 */
export class Benchmark {
  level = 0;
  private elapsed = 0;
  private frames = 0;
  private warm = BENCH_WARMUP;
  private finished = false;
  lastFps = 0;

  /** dt: seconds since the previous frame at the current level. */
  feed(dt: number): BenchAction {
    if (this.finished) return { type: "none" };
    if (this.warm > 0) {
      this.warm -= dt;
      return { type: "none" };
    }
    this.elapsed += dt;
    this.frames++;
    if (this.elapsed < BENCH_SECONDS) return { type: "none" };
    const fps = this.frames / this.elapsed;
    this.lastFps = fps;
    if (fps > BENCH_PASS_FPS) {
      if (this.level >= QUALITY_LEVELS.length - 1) return this.finish(this.level, null);
      this.level++;
      this.elapsed = 0;
      this.frames = 0;
      this.warm = BENCH_WARMUP;
      return { type: "step", to: levelAt(this.level) };
    }
    if (this.level === 0) return this.finish(0, null);
    return this.finish(this.level - 1, levelAt(this.level));
  }
  /** The player started before the test ended: keep the last level that passed. */
  finishEarly(): BenchAction {
    if (this.finished) return { type: "none" };
    const measuring = this.level > 0;
    return this.finish(measuring ? this.level - 1 : 0, null);
  }
  private finish(level: number, failed: QualityLevel | null): BenchAction {
    this.finished = true;
    this.level = level;
    return { type: "done", level: levelAt(level), failed };
  }
  get done() {
    return this.finished;
  }
}

/**
 * In-play governor: asks for one level down when the frame rate stays under 24 for 4 seconds
 * and one level up when it stays above 55 for 20 seconds. The caller applies the request
 * only between balls.
 */
export class Governor {
  private low = 0;
  private high = 0;
  private bucketT = 0;
  private bucketN = 0;
  private clock = 0;
  private blockedUntil = new Map<number, number>();
  pending: -1 | 0 | 1 = 0;
  fps = 60;

  feed(dt: number, level: number, maxLevel: number) {
    this.clock += dt;
    this.bucketT += dt;
    this.bucketN++;
    if (this.bucketT < 0.5) return;
    const fps = this.bucketN / this.bucketT;
    const span = this.bucketT;
    this.fps = fps;
    this.bucketT = 0;
    this.bucketN = 0;
    if (fps < DROP_FPS) this.low += span;
    else this.low = 0;
    if (fps > RISE_FPS) this.high += span;
    else this.high = 0;
    if (this.low >= DROP_SECONDS && level > 0) this.pending = -1;
    else if (this.high >= RISE_SECONDS && level < maxLevel && (this.blockedUntil.get(level + 1) ?? 0) <= this.clock) this.pending = 1;
  }
  /** Call between balls. Returns the new level index, or the same one. */
  consume(level: number): number {
    const p = this.pending;
    this.pending = 0;
    if (p === 0) return level;
    this.low = 0;
    this.high = 0;
    if (p === -1) this.blockedUntil.set(level, this.clock + RETRY_BLOCK_SECONDS);
    return level + p;
  }
  reset() {
    this.low = 0;
    this.high = 0;
    this.bucketT = 0;
    this.bucketN = 0;
    this.pending = 0;
  }
}
