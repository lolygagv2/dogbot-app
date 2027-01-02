/** Small seeded generator: the same seed replays the same day. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number { this.s = (this.s + 0x6d2b79f5) >>> 0; let t = this.s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(a: readonly T[]): T { return a[Math.floor(this.next() * a.length) % a.length]; }
  weighted<T extends string>(w: Partial<Record<T, number>>): T {
    const e = Object.entries(w) as [T, number][]; let r = this.next() * e.reduce((s, [, v]) => s + Math.max(0, v), 0);
    for (const [k, v] of e) { r -= Math.max(0, v); if (r <= 0) return k; }
    return e[e.length - 1][0];
  }
}
