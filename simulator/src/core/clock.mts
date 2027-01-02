/**
 * World time, in minutes since the first midnight. It is separate from
 * rendering and physics: physics always runs in real seconds, and a time jump
 * only moves this number, then listeners catch up on what the hours contained.
 */
export class SimClock {
  /** current world time in minutes; passes 1440 after midnight */
  now: number;
  /** world minutes per real second while nothing else is happening */
  rate: number;
  paused = false;
  private jump: { from: number; to: number; t: number; dur: number; mid: boolean } | null = null;
  onMid: (() => void) | null = null;
  onArrive: (() => void) | null = null;
  constructor(start: number, rate: number) { this.now = start; this.rate = rate; }

  get jumping(): boolean { return this.jump !== null; }
  /** 0..1 through the current jump, or 1 */
  get progress(): number { return this.jump ? Math.min(1, this.jump.t / this.jump.dur) : 1; }
  get span(): { from: number; to: number } | null { return this.jump && { from: this.jump.from, to: this.jump.to }; }

  /** Fast-forward to an absolute time. Returns false when it would go backwards or one is running. */
  jumpTo(to: number, seconds: number): boolean {
    if (this.jump || to <= this.now) return false;
    this.jump = { from: this.now, to, t: 0, dur: Math.max(0.1, seconds), mid: false };
    return true;
  }
  update(dt: number): number {
    if (this.paused) return 0;
    const was = this.now, j = this.jump;
    if (!j) { this.now += this.rate * dt; return this.now - was; }
    j.t += dt;
    const k = Math.min(1, j.t / j.dur), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    this.now = j.from + (j.to - j.from) * e;
    if (!j.mid && k >= 0.5) { j.mid = true; this.onMid?.(); }
    if (k >= 1) { this.now = j.to; this.jump = null; this.onArrive?.(); }
    return this.now - was;
  }
}
export const hm = (h: number, m = 0): number => h * 60 + m;
