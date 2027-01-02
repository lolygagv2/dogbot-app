/** A script yields either seconds to wait or a condition to wait for. */
export type Wait = number | (() => boolean);
export type Script = Generator<Wait, void, void>;
export class ScriptRunner {
  private g: Script | null = null; private left = 0; private until: (() => boolean) | null = null; private running: Script | null = null;
  get active(): boolean { return this.g !== null; }
  play(g: Script | null): void { this.stop(); this.g = g; this.left = 0; this.until = null; }
  /** Safe to call from inside the running script: it is then closed as soon as it yields. */
  stop(): void { const g = this.g; this.g = null; this.until = null; this.left = 0; if (g && g !== this.running) g.return(); }
  update(dt: number): void {
    if (!this.g) return;
    this.left -= dt;
    for (let n = 0; n < 24; n++) { // several instant steps may run in one frame
      if (this.until ? !this.until() : this.left > 0) return;
      const g: Script = this.g, was = this.running; this.running = g; let r; try { r = g.next(); } finally { this.running = was; }
      if (this.g !== g) { if (!r.done) g.return(); return; } // replaced from inside
      if (r.done) { this.g = null; return; }
      if (typeof r.value === 'number') { this.until = null; this.left = r.value; } else this.until = r.value;
    }
  }
}
