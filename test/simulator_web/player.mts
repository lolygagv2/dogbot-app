import fs from 'node:fs';
import { Simulation } from '../../simulator/src/sim/simulation.mts';
import { APARTMENT } from '../../simulator/src/env/apartment.mts';
import { MANSION } from '../../simulator/src/env/mansion.mts';
import { clamp, dist, headingTo, wrap } from '../../simulator/src/core/geom.mts';

export const ENV = { apartment: APARTMENT, mansion: MANSION };
export const layout = (id: 'apartment' | 'mansion') => JSON.parse(fs.readFileSync(`${process.cwd().replace(/\/simulator$/, '')}/simulator/public/assets/${id}.layout.json`, 'utf8'));
export const make = (id: 'apartment' | 'mansion', guided = true, seed = 7) => new Simulation(ENV[id], layout(id), { guided, seed });

/** A patient customer: reads the objective for a moment, then does what it says through the same commands as the app. */
export class Player {
  private s: Simulation; private wait = 0; private seen: unknown = null; private notice = 0; private path: { x: number; z: number }[] = []; private plan = 0; private done = false;
  react: number; log: string[] = []; stuck = 0;
  constructor(s: Simulation, react = 1.2) { this.s = s; this.react = react; s.bus.on('notify', (e) => { this.notice = e.id; }); s.bus.on('scene.start', (e) => this.log.push(`${s.time.toFixed(1)}s ${Math.floor(s.clock.now / 60) % 24}:${String(Math.floor(s.clock.now % 60)).padStart(2, '0')} ${e.id}`)); }
  drive(x: number, z: number): void {
    const s = this.s, r = s.robot; if (s.time - this.plan > 0.8 || !this.path.length) { this.path = s.world.path(r.x, r.z, x, z, 0.24, false); this.plan = s.time; }
    while (this.path.length > 1 && dist(r.x, r.z, this.path[0].x, this.path[0].z) < 0.25) this.path.shift();
    const p = this.path[0], a = wrap(headingTo(r.x, r.z, p.x, p.z) - r.yaw), d = dist(r.x, r.z, p.x, p.z);
    const y = Math.abs(a) > 0.6 ? 0 : clamp(1 - Math.abs(a), 0.3, 1) * clamp(d * 2, 0.35, 1), tx = -clamp(a * 1.4, -1, 1);
    s.command('motor', { left: clamp(y + tx, -1, 1), right: clamp(y - tx, -1, 1) });
  }
  update(): void {
    const s = this.s, g = s.goal; if (!g || s.robot.locked) { this.seen = null; return; }
    if (this.seen !== g) { this.seen = g; this.wait = s.time + this.react; this.done = false; this.path = []; }
    if (s.time < this.wait) return;
    const once = (f: () => void): void => { if (!this.done) { this.done = true; f(); } };
    switch (g.hint) {
      case 'drive': { const t = g.target?.(); if (t) { const q = s.sight(t); if (q && q.range < 1.1 && Math.abs(q.angle) > 0.5) s.command('motor', { left: q.angle > 0 ? -0.6 : 0.6, right: q.angle > 0 ? 0.6 : -0.6 }); else this.drive(t.x, t.z); } else s.command('motor', { left: 0.8, right: 0.8 }); break; }
      case 'pan': { const q = s.sight(g.target!()); if (q && s.robot.pan === s.robot.panT) s.command('servo', { pan: s.robot.panT + 10 * Math.sign(q.angle) }); break; }
      case 'treat': if (s.robot.dispense <= 0 && !s.treats.pending) { s.command('dispense_treat'); this.wait = s.time + 1.4; } break;
      case 'guardian': once(() => s.command('set_mode', { mode: 'silent_guardian' })); break;
      case 'coach': if (s.time > this.wait) { s.command('force_trick', { trick: g.cue }); this.wait = s.time + 4; } break;
      case 'call': if (s.time > this.wait) { s.command('call_dog'); this.wait = s.time + 6; } break;
      case 'talk': once(() => s.command('ptt_play')); break;
      case 'notice': once(() => s.bus.emit('notify.open', { id: this.notice })); break;
      case 'patrol': once(() => s.command('set_mode', { mode: 'patrol' })); break;
      case 'night': once(() => s.command('set_night_mode_override', { mode: 'on' })); break;
      case 'report': once(() => { s.reportOpen = false; }); break;
      case 'wait': break;
    }
  }
}
export function play(s: Simulation, p: Player, max = 600, each?: () => void): boolean { let end = false; s.bus.on('demo.finished', () => { end = true; }); while (!end && s.time < max) { p.update(); s.update(1 / 60); each?.(); } return end; }
