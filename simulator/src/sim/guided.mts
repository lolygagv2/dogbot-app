import { ScriptRunner } from '../core/script.mts';
import type { Simulation } from './simulation.mts';
import type { Script } from '../core/script.mts';
export interface Scene {
  id: string; /** world time the scene opens */ at: number;
  /** place dogs before the scene is seen; WIM-Z keeps its position */
  stage(s: Simulation): void;
  run(s: Simulation): Script;
}
/** Plays scenes in order and moves world time between them. Each scene completes exactly once. */
export class Guided {
  index = -1; phase: 'run' | 'settle' | 'jump' | 'done' = 'run'; skipped = 0;
  private r = new ScriptRunner(); private t = 0; private sim: Simulation; readonly scenes: Scene[];
  constructor(sim: Simulation, scenes: Scene[]) {
    this.sim = sim; this.scenes = scenes;
    sim.clock.onMid = () => { if (this.phase === 'jump') this.stage(this.index + 1); };
    sim.clock.onArrive = () => { sim.bus.emit('time.arrived', { at: sim.clock.now }); if (this.phase === 'jump') { sim.robot.locked = false; this.begin(this.index + 1); } };
  }
  start(): void { this.stage(0); this.begin(0); }
  private stage(i: number): void { const s = this.sim; s.clearStage(); this.scenes[i].stage(s); s.bus.emit('restage', {}); }
  private begin(i: number): void { this.index = i; this.phase = 'run'; this.sim.bus.emit('scene.start', { id: this.scenes[i].id, index: i }); this.r.play(this.scenes[i].run(this.sim)); }
  skip(): void { if (this.phase !== 'run') return; this.skipped++; this.r.stop(); this.complete(true); }
  private complete(now = false): void {
    this.phase = 'settle'; this.t = now ? 9 : 0; this.sim.goal = null; this.sim.bus.emit('scene.complete', { id: this.scenes[this.index].id, index: this.index });
  }
  update(dt: number): void {
    if (this.phase === 'run') {
      const next = this.scenes[this.index + 1]; this.sim.clock.rate = next && this.sim.clock.now > next.at - 12 ? 0 : this.sim.env.liveRate; // a slow player never overtakes the next scene
      this.r.update(dt); if (!this.r.active) this.complete(); return; }
    if (this.phase !== 'settle') return;
    this.t += dt; const s = this.sim;
    const busy = s.treats.pending || s.robot.dispense > 0 || s.dogs.some((d) => d.eating) || s.robot.moving;
    if (this.t < 0.7 || (busy && this.t < 7)) return;
    const n = this.scenes[this.index + 1];
    if (!n) { this.phase = 'done'; s.bus.emit('demo.finished', { skipped: this.skipped }); return; }
    this.phase = 'jump'; s.robot.locked = true; s.robot.halt();
    const gap = n.at - s.clock.now;
    if (!s.jump(n.at, gap > 100 ? 2.6 : gap > 50 ? 2.2 : 1.8)) { this.stage(this.index + 1); s.robot.locked = false; this.begin(this.index + 1); }
  }
  dispose(): void { this.r.stop(); this.sim.clock.onMid = this.sim.clock.onArrive = null; }
}
