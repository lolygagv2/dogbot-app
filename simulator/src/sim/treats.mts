import { dist } from '../core/geom.mts';
import type { Simulation } from './simulation.mts';
export interface Treat { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; rest: boolean; gone: boolean; age: number; want: string | null; by: string | null }
const R = 0.011;
/** Ballistic treats that bounce, roll and stop, then wait for a dog. */
export class Treats {
  readonly list: Treat[] = []; private n = 0; private sim: Simulation;
  constructor(sim: Simulation) { this.sim = sim; }
  get pending(): boolean { return this.list.some((t) => !t.gone); }
  spawn(want: string | null): void {
    const r = this.sim.robot, [sx, sy, sz] = r.cfg.treat.slot, p = r.local(sz, sx), g = this.sim.rng, a = r.yaw + g.range(-0.22, 0.22), v = r.cfg.treat.speed * g.range(0.85, 1.15);
    this.list.push({ id: ++this.n, x: p.x, y: sy, z: p.z, vx: Math.sin(a) * v + Math.sin(r.yaw) * r.speed, vy: 0.55, vz: Math.cos(a) * v + Math.cos(r.yaw) * r.speed, rx: g.range(0, 6), ry: g.range(0, 6), rest: false, gone: false, age: 0, want, by: null });
    if (this.list.length > 8) this.list.shift();
  }
  eaten(t: Treat, dog: string): void { if (t.gone) return; t.gone = true; this.sim.bus.emit('treat.eaten', { dog, id: t.id }); }
  clear(): void { this.list.length = 0; }
  update(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const t = this.list[i]; t.age += dt;
      if (t.gone) { this.list.splice(i, 1); continue; }
      if (t.rest) { if (dist(t.x, t.z, this.sim.robot.x, this.sim.robot.z) < 0.16) { const q = this.sim.robot.local(0.3); t.x = q.x; t.z = q.z; } continue; }
      t.vy -= 9.81 * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.z += t.vz * dt; t.rx += Math.hypot(t.vx, t.vz) * dt * 40;
      const q = this.sim.world.resolve(t.x, t.z, R * 1.5, undefined, 0.05); if (q.hit) { t.x = q.x; t.z = q.z; t.vx *= -0.3; t.vz *= -0.3; }
      if (t.y < R) { t.y = R; if (t.vy < -0.35) { t.vy *= -0.38; t.vx *= 0.7; t.vz *= 0.7; this.sim.bus.emit('sound', { name: 'land', x: t.x, z: t.z, gain: 0.5 }); } else { t.vy = 0; const f = Math.exp(-5 * dt); t.vx *= f; t.vz *= f; if (Math.hypot(t.vx, t.vz) < 0.05) { t.rest = true; this.sim.bus.emit('treat.landed', { id: t.id }); } } }
    }
  }
}
