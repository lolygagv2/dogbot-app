import type { Simulation } from './simulation.mts';
/**
 * Silent Guardian, as the product does it: hear barking, ask once for quiet,
 * wait for real quiet, and only then reward. Barking itself is never rewarded.
 */
export class Guardian {
  stage: 'idle' | 'heard' | 'cue' | 'quiet' = 'idle';
  private heard: { t: number; dog: string }[] = []; private t = 0; private cool = 0; private dog: string | null = null; private sim: Simulation;
  constructor(sim: Simulation) { this.sim = sim; sim.bus.on('bark', (e) => { if (!e.growl) { this.lastHeard = sim.time; this.hear(e.dog); } }); }
  get active(): boolean { return this.sim.robot.mode === 'silent_guardian'; }
  private hear(dog: string): void {
    const s = this.sim; if (s.dog(dog)?.barkUntilHush !== true) return; // play and cued barks do not count
    this.heard.push({ t: s.time, dog }); const g = s.robot.cfg.guardian; this.heard = this.heard.filter((h) => s.time - h.t < g.window);
    if (this.active && this.stage === 'idle' && this.cool <= 0 && this.heard.length >= g.barks) {
      this.stage = 'heard'; this.t = 0; this.dog = dog; const name = s.dog(dog)!.p.name;
      s.bus.emit('guardian', { stage: 'heard', dog }); s.notify('shield', 'n.bark.t', 'n.bark.b', { dog: name });
    }
  }
  reset(): void { this.stage = 'idle'; this.heard = []; this.cool = 0; this.dog = null; }
  update(dt: number): void {
    this.cool -= dt; if (this.stage === 'idle') return;
    if (!this.active) { this.stage = 'idle'; return; }
    this.t += dt; const s = this.sim, d = this.dog ? s.dog(this.dog) : undefined, g = s.robot.cfg.guardian;
    if (this.stage === 'heard' && this.t > 1.1) { this.stage = 'cue'; this.t = 0; s.bus.emit('guardian', { stage: 'cue', dog: this.dog! }); s.bus.emit('cue', { cue: 'quiet', by: 'guardian' }); s.bus.emit('sound', { name: 'voice' }); this.hushAt = s.rng.range(1.2, 2.2); }
    if (this.stage === 'cue') {
      if (this.t > this.hushAt) for (const q of s.dogs) if (q.barkUntilHush) q.hush();
      if (this.t > this.hushAt && s.dogs.every((q) => s.time - q.lastBark > 0.7)) { this.stage = 'quiet'; this.t = 0; s.bus.emit('guardian', { stage: 'quiet', dog: this.dog! }); }
    } else if (this.stage === 'quiet') {
      // any bark at all, even a playful one, starts the wait again
      if (s.time - this.lastHeard < g.quiet || this.t < g.quiet || s.robot.moving) return;
      const r = d ? s.dispense('guardian', d.id) : { ok: false, reason: 'empty' }; if (!r.ok && r.reason !== 'empty') return; // door busy: keep waiting
      s.bus.emit('guardian', { stage: r.ok ? 'reward' : 'giveup', dog: this.dog! }); this.stage = 'idle'; this.cool = g.cooldown; this.heard = [];
    }
  }
  private hushAt = 1.5; private lastHeard = -99;
}
