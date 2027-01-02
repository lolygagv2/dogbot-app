import { dist, P2 } from '../core/geom.mts';
import type { Script } from '../core/script.mts';
import type { Dog } from './dog.mts';
import type { Simulation } from './simulation.mts';
const DEG = 180 / Math.PI;
/** Come over, then stay a little. */
function* stay(d: Dog, secs: number): Script { yield* d.visit(); yield* d.sit(secs); }
/**
 * Nobody is steering while the picture is shown small on the app's home
 * screen, so the camera follows the dogs by itself, and a dog comes over when
 * none has been in the picture for a while.
 */
export class Companion {
  private sim: Simulation; private t = 0; private alone = 0; private on: Dog | null = null; private since = 0; private asked: { dog: Dog; until: number; fetch: number } | null = null; private barkAt = Infinity; private turn = 0; private home: P2; private last = ''; private next = 12;
  constructor(sim: Simulation) {
    this.sim = sim; this.home = { x: sim.robot.x, z: sim.robot.z }; sim.timeFlows = false; // it stays daytime, and the battery does not run down unattended
    sim.bus.on('command', (e) => { const d = sim.dog(String(e.payload?.dog ?? '')); if (d) this.asked = { dog: d, until: sim.time + 12, fetch: sim.time + 2.5 }; });
    sim.bus.on('mode', (e) => { this.barkAt = e.mode === 'silent_guardian' ? sim.time + 5 : Infinity; }); // something for Silent Guardian to do
  }
  /** Where the camera would have to point (degrees from straight ahead) when nothing hides the dog. */
  private reach(d: Dog): { pan: number; range: number } | null { const s = this.sim.sight(d), r = this.sim.robot; if (!s || s.range > 7) return null; let pan = r.pan + s.angle * DEG; if (pan > 180) pan -= 360; else if (pan < -180) pan += 360; return { pan, range: s.range }; }
  private invite(wake: boolean): void {
    const s = this.sim, r = s.robot, cost = (q: Dog): number => (q.asleep ? 50 : 0) + dist(q.x, q.z, r.x, r.z); this.next = s.time + 20;
    const d = s.dogs.filter((q) => !q.eating && !q.barkUntilHush && q.id !== this.last && (wake || !q.asleep)).sort((x, y) => cost(x) - cost(y))[0]; if (!d) return;
    this.last = d.id; if (wake) this.asked = { dog: d, until: s.time + 14, fetch: Infinity }; d.do(stay(d, 7), true);
  }
  update(dt: number): void {
    const s = this.sim, r = s.robot; if (s.paused) return;
    if (s.time > this.barkAt) { this.barkAt = s.time + 32; const d = [...s.dogs].sort((a, b) => b.p.barky - a.p.barky).find((q) => !q.eating); const door = s.world.layout.points.door; if (d && door && !s.dogs.some((q) => q.barking)) { s.bus.emit('sound', { name: 'doorbell', x: door.x, z: door.z }); d.do(d.alarm(door, null, 14), true); } }
    if (this.turn) r.motor(-this.turn, this.turn); // turns on the spot to keep a dog in the picture; it never drives off
    if ((this.t -= dt) > 0) return; this.t = 0.15; const step = 0.15;
    if (s.time > this.next && !s.dogs.some((q) => q.barking || q.eating)) this.invite(false); // so the picture rarely empties at all
    if (this.asked && s.time > this.asked.until) this.asked = null;
    if (!this.turn && !r.moving && dist(r.x, r.z, this.home.x, this.home.z) > 0.2) r.follow([this.home]); // dogs push it about
    const a = this.asked; if (a && s.time > a.fetch && !this.reach(a.dog) && !a.dog.eating) { a.fetch = Infinity; a.until = s.time + 12; a.dog.do(stay(a.dog, 5), true); }
    const score = (d: Dog, range: number): number => range + (d.asleep ? 4 : 0) + Math.abs(this.reach(d)!.pan) / 60 - (d === a?.dog ? 20 : 0) - (d.barking ? 3 : 0) - (d === this.on ? (s.time - this.since < 9 ? 2.5 : 0.4) : 0);
    let best: { d: Dog; pan: number; range: number; k: number } | null = null; for (const d of s.dogs) { const q = this.reach(d); if (!q) continue; const k = score(d, q.range); if (!best || k < best.k) best = { d, ...q, k }; }
    if (!best) {
      this.alone += step; if (this.alone > 2) { this.alone = -3; this.invite(true); }
      if (this.turn) { this.turn = 0; r.halt(); } r.aim(Math.sin(s.time * 0.5) * 35, 0); return;
    }
    this.alone = 0; if (best.d !== this.on) { this.on = best.d; this.since = s.time; }
    const off = Math.abs(best.pan); if (off > 66 || (this.turn && off > 22)) this.turn = Math.sign(best.pan) * 0.3; else if (this.turn) { this.turn = 0; r.halt(); }
    const tilt = Math.atan2((best.d.headY ?? 0.2) * 0.8 - r.cfg.camera.height, Math.max(0.35, best.range)) * DEG; if (Math.abs(best.pan - r.panT) > 4 || Math.abs(tilt - r.tiltT) > 4) r.aim(best.pan, tilt);
  }
}
