import { describe, expect, it } from 'vitest';
import { make } from './player.mts';
import { Simulation } from '../../simulator/src/sim/simulation.mts';
import { soft } from '../../simulator/src/sim/dog.mts';
const run = (s: Simulation, secs: number, each?: () => void): void => { for (let i = 0; i < secs * 30; i++) { s.update(1 / 30); each?.(); } };

describe.each(['apartment', 'mansion'] as const)('dogs in the %s', (id) => {
  it('live their own lives for ten minutes without walking through walls or each other', () => {
    const s = make(id, false, 11), states = new Map(s.dogs.map((d) => [d.id, new Set<string>()])); let worst = 0, inside = 0, n = 0;
    run(s, 600, () => { n++; for (const d of s.dogs) { states.get(d.id)!.add(d.state); if (d.perch || d.y > 0.02) continue; if (s.world.resolve(d.x, d.z, 0.05, soft).hit) inside++; for (const o of s.dogs) if (o !== d && !o.perch && o.y < 0.02) worst = Math.max(worst, (d.body.radius + o.body.radius) * 0.5 - Math.hypot(d.x - o.x, d.z - o.z)); } });
    expect(inside / n).toBeLessThan(0.002); expect(worst).toBeLessThan(0.03); for (const [k, v] of states) expect(v.size, `${k}: ${[...v]}`).toBeGreaterThanOrEqual(4);
    const sets = [...states.values()].map((v) => [...v].sort().join()); expect(new Set(s.dogs.map((d) => `${d.x.toFixed(2)},${d.z.toFixed(2)}`)).size).toBe(3); expect(sets.length).toBe(3);
  });
});
describe('treats', () => {
  it('drop, land, are noticed, eaten, removed and counted once', () => {
    const s = make('apartment', false, 3), log: string[] = []; for (const k of ['treat.dispensed', 'treat.landed', 'treat.eaten'] as const) s.bus.on(k, () => log.push(k)); const before = s.robot.treats;
    expect(s.command('dispense_treat').ok).toBe(true); expect(s.command('dispense_treat')).toEqual({ ok: false, reason: 'busy' }); run(s, 40); expect(log).toEqual(['treat.dispensed', 'treat.landed', 'treat.eaten']); expect(s.robot.treats).toBe(before - 1); expect(s.treats.list.filter((t) => !t.gone)).toHaveLength(0);
    const r = s.history.report(); expect(r.treatsGiven).toBe(1); expect(r.dogs.reduce((a, d) => a + d.treats, 0)).toBe(1); expect(r.feed.filter((f) => f.key === 'f.treat')).toHaveLength(1);
  });
  it('run out', () => { const s = make('apartment', false); s.robot.treats = 1; expect(s.command('dispense_treat').ok).toBe(true); run(s, 3); expect(s.command('dispense_treat')).toEqual({ ok: false, reason: 'empty' }); expect(s.robot.treats).toBe(0); });
  it('are refused to the user while a dog is barking', () => { const s = make('apartment', false), b = s.dog('bezik')!; b.do(b.alarm({ x: 1.3, z: -7.5 }, null, 20)); let asked = false; run(s, 10, () => { if (!asked && b.barking && b.barkUntilHush) { asked = true; expect(s.command('dispense_treat')).toEqual({ ok: false, reason: 'barking' }); } }); expect(asked).toBe(true); });
});
describe('Silent Guardian', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('asks for quiet, waits, and pays only for quiet (seed %i)', (seed) => {
    const s = make('apartment', false, seed), b = s.dog('bezik')!; s.command('set_mode', { mode: 'silent_guardian' }); let lastBark = -1, cue = -1, paid = -1; s.bus.on('bark', (e) => { if (!e.growl) lastBark = s.time; }); s.bus.on('guardian', (e) => { if (e.stage === 'cue' && cue < 0) cue = s.time; }); s.bus.on('treat.dispensed', (e) => { if (e.by === 'guardian' && paid < 0) { paid = s.time; expect(s.time - lastBark).toBeGreaterThanOrEqual(s.robot.cfg.guardian.quiet - 0.1); expect(b.barking).toBe(false); } });
    b.do(b.alarm({ x: 1.3, z: -7.5 }, null, 30)); run(s, 45); expect(cue).toBeGreaterThan(0); expect(paid).toBeGreaterThan(cue);
  });
  it('an empty treat bay is not counted as a reward', () => { const s = make('apartment', false, 2), b = s.dog('bezik')!; s.robot.treats = 0; s.command('set_mode', { mode: 'silent_guardian' }); const st: string[] = []; s.bus.on('guardian', (e) => st.push(e.stage)); b.do(b.alarm({ x: 1.3, z: -7.5 }, null, 30)); run(s, 45); expect(st).toContain('giveup'); expect(st).not.toContain('reward'); expect(s.history.report().calmed).toBe(0); });
  it('does nothing when it is off', () => { const s = make('apartment', false), b = s.dog('bezik')!; let n = 0; s.bus.on('guardian', () => n++); b.do(b.alarm({ x: 1.3, z: -7.5 }, null, 12)); run(s, 20); expect(n).toBe(0); });
});
