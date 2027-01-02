import type { Params } from '../i18n/index.mts';
import type { Simulation } from './simulation.mts';
export interface DogDay { id: string; name: string; rest: number; active: number; barkMoments: number; treats: number; tricks: number; tries: number; best: string | null }
export interface FeedItem { at: number; key: string; p?: Params }
export interface Report { from: number; to: number; dogs: DogDay[]; treatsGiven: number; treatsLeft: number; battery: number; sessions: number; calmed: number; photos: number; metres: number; feed: FeedItem[] }
/** Listens to the event bus and keeps the day's facts. The daily report is only ever built from these. */
export class History {
  readonly feed: FeedItem[] = []; private d = new Map<string, DogDay>(); private tricks = new Map<string, Map<string, number>>();
  private lastBark = new Map<string, number>(); private given = 0; private sessions = 0; private lastTrick = -99; private calmed = 0; private photos = 0; private start: number; private sim: Simulation;
  constructor(sim: Simulation) {
    this.sim = sim; this.start = sim.clock.now; const b = sim.bus;
    for (const p of sim.env.dogs) { this.d.set(p.id, { id: p.id, name: p.name, rest: 0, active: 0, barkMoments: 0, treats: 0, tricks: 0, tries: 0, best: null }); this.tricks.set(p.id, new Map()); }
    b.on('bark', (e) => { const g = sim.dog(e.dog); if (e.growl || !g?.barkUntilHush) return; const l = this.lastBark.get(e.dog) ?? -99; if (sim.time - l > 6) { this.d.get(e.dog)!.barkMoments++; this.add('f.bark', { dog: g.p.name }); } this.lastBark.set(e.dog, sim.time); });
    b.on('treat.dispensed', () => { this.given++; });
    b.on('treat.eaten', (e) => { const r = this.d.get(e.dog)!; r.treats++; this.add('f.treat', { dog: r.name }); });
    b.on('trick', (e) => { const r = this.d.get(e.dog)!; r.tries++; if (sim.time - this.lastTrick > 25) { this.sessions++; } this.lastTrick = sim.time; if (e.ok) { r.tricks++; const m = this.tricks.get(e.dog)!; m.set(e.cue, (m.get(e.cue) ?? 0) + 1); r.best = [...m].sort((a, c) => c[1] - a[1])[0][0]; this.add('f.trick', { dog: r.name, cue: `@cue.${e.cue}` }); } });
    b.on('guardian', (e) => { if (e.stage === 'reward') { this.calmed++; this.add('f.calm', { dog: sim.dog(e.dog!)!.p.name }); } });
    b.on('photo', (e) => { this.photos++; if (e.dogs.length) this.add('f.photo', { dog: e.dogs.join(', ') }); });
    b.on('dock', (e) => { if (e.on && sim.time > 1) this.add('f.dock'); });
    b.on('tamed', (e) => this.add('f.tamed', { dog: sim.dog(e.dog)!.p.name }));
    b.on('activity', (e) => this.add(e.key, e.p));
  }
  add(key: string, p?: Params): void { this.feed.push({ at: this.sim.clock.now, key, p }); if (this.feed.length > 80) this.feed.shift(); }
  /** Live minutes: what each dog is doing right now. */
  tick(minutes: number): void { for (const g of this.sim.dogs) { const r = this.d.get(g.id)!; if (g.asleep || g.posture === 'lie') r.rest += minutes; else r.active += minutes; } }
  /** Hours that pass off screen advance each dog's own routine in quarter-hour steps. */
  elapse(from: number, to: number): void {
    const R = this.sim.rng;
    for (const g of this.sim.env.dogs) {
      const r = this.d.get(g.id)!; let was: boolean | null = null;
      for (let t = from; t < to; t += 15) {
        const step = Math.min(15, to - t), h = (t / 60) % 24, quiet = h < 6 || h > 21 ? 0.9 : h > 9 && h < 16 ? 0.72 : 0.5;
        const rest = R.chance(quiet - (g.energy - 0.5) * 0.45);
        if (rest) r.rest += step; else r.active += step;
        if (was === false && rest && R.chance(0.4)) this.feed.push({ at: t, key: g.feral ? 'f.settle' : 'f.nap', p: { dog: g.name } });
        was = rest;
      }
    }
    this.feed.sort((a, b) => a.at - b.at); if (this.feed.length > 80) this.feed.splice(0, this.feed.length - 80);
  }
  report(): Report {
    const s = this.sim; return { from: this.start, to: s.clock.now, dogs: [...this.d.values()].map((x) => ({ ...x, rest: Math.round(x.rest), active: Math.round(x.active) })), treatsGiven: this.given, treatsLeft: s.robot.treats, battery: Math.round(s.robot.battery), sessions: this.sessions, calmed: this.calmed, photos: this.photos, metres: Math.round(s.robot.travel), feed: [...this.feed] };
  }
}
