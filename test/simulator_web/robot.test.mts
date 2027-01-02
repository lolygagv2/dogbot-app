import { describe, expect, it } from 'vitest';
import { make, layout } from './player.mts';
import { mix } from '../../simulator/src/ui/controls.mts';
import { ROBOT } from '../../simulator/src/config/robot.mts';
import { Simulation } from '../../simulator/src/sim/simulation.mts';

const free = (id: 'apartment' | 'mansion' = 'apartment'): Simulation => { const s = make(id, false); for (const d of s.dogs) { d.reset(); d.auto = false; d.put(-50 - s.dogs.indexOf(d), -50, 0); } return s; };
const hold = (s: Simulation, left: number, right: number, secs: number): void => { for (let i = 0; i < secs * 60; i++) { s.command('motor', { left, right }); s.update(1 / 60); } };

describe('driving', () => {
  it('drives straight, reaches but never passes top speed, and stops', () => {
    const s = free(), r = s.robot, yaw = r.yaw, z = r.z; hold(s, 1, 1, 1.2);
    expect(r.yaw).toBeCloseTo(yaw, 5); expect(r.z).toBeGreaterThan(z + 0.3); expect(r.speed).toBeLessThanOrEqual(ROBOT.maxSpeed + 1e-6);
    s.command('motor', { left: 0, right: 0 }); for (let i = 0; i < 40; i++) s.update(1 / 60); expect(r.moving).toBe(false);
  });
  it('has no sideways motion: displacement always follows the heading', () => {
    const s = free(), r = s.robot; for (let i = 0; i < 120; i++) { const x = r.x, z = r.z; s.command('motor', { left: 0.5, right: 0.8 }); s.update(1 / 60); const side = (r.x - x) * Math.cos(r.yaw) - (r.z - z) * Math.sin(r.yaw); expect(Math.abs(side)).toBeLessThan(1e-3); }
  });
  it('turns left when the right track is faster, and in place when tracks oppose', () => {
    const s = free(), r = s.robot, y = r.yaw, x = r.x, z = r.z; hold(s, -1, 1, 0.5); expect(r.yaw).toBeGreaterThan(y + 0.3); expect(Math.hypot(r.x - x, r.z - z)).toBeLessThan(0.05); expect(r.turn).toBeLessThanOrEqual(ROBOT.maxTurn);
  });
  it('stops by itself 500 ms after the last command, like the real motors', () => {
    const s = free(); hold(s, 0.6, 0.6, 0.5); for (let i = 0; i < 28; i++) s.update(1 / 60); expect(s.robot.moving).toBe(true); for (let i = 0; i < 40; i++) s.update(1 / 60); expect(s.robot.moving).toBe(false);
  });
  it.each(['apartment', 'mansion'] as const)('never enters a wall or furniture in the %s', (id) => {
    const s = free(id), r = s.robot; let k = 3; const rnd = (): number => ((k = (k * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let n = 0; n < 220; n++) { const l = rnd() + 0.35, q = rnd() + 0.35; for (let i = 0; i < 30; i++) { s.command('motor', { left: l, right: q }); s.update(1 / 60); } const fix = s.world.resolve(r.x, r.z, ROBOT.width / 2 - 0.02); expect(fix.hit, `x ${r.x} z ${r.z}`).toBe(false); }
    const b = layout(id).bounds; expect(r.x).toBeGreaterThan(b.x0 - 0.5); expect(r.x).toBeLessThan(b.x1 + 0.5);
  });
  it('joystick mix: dead zone, straight, spin, and limits', () => {
    expect(mix(0.05, 0.05)).toEqual({ left: 0, right: 0 }); expect(mix(0, 1)).toEqual({ left: 1, right: 1 }); const t = mix(1, 0); expect(t.left).toBe(1); expect(t.right).toBe(-1); const d = mix(0.7, 0.7); expect(Math.max(Math.abs(d.left), Math.abs(d.right))).toBeLessThanOrEqual(1);
  });
  it('ignores malformed input', () => { const s = free(), x = s.robot.x; for (const p of [{ left: NaN, right: 'x' }, {}, { left: Infinity, right: -Infinity }]) { s.command('motor', p as never); s.update(1 / 60); } expect(s.robot.x).toBeCloseTo(x, 2); expect(s.command('open_door').ok).toBe(false); expect(s.command('set_mode', { mode: 'fly' }).ok).toBe(false); });
});
describe('camera', () => {
  it('moves at a limited rate, clamps to its range and centres', () => {
    const s = free(), r = s.robot; s.command('servo', { pan: 500, tilt: -500 }); s.update(1 / 60); expect(r.pan).toBeLessThan(5); for (let i = 0; i < 90; i++) s.update(1 / 60); expect(r.pan).toBe(ROBOT.camera.panMax); expect(r.tilt).toBe(-ROBOT.camera.tiltDown); s.command('servo_center'); for (let i = 0; i < 90; i++) s.update(1 / 60); expect(r.pan).toBe(0); expect(r.tilt).toBe(0);
  });
  it('positive pan looks left and brings a dog on the left into view', () => {
    const s = free(), e = s.dogs[0], r = s.robot, a = r.yaw + 1.2; e.put(r.x + Math.sin(a) * 1, r.z + Math.cos(a) * 1, 0); expect(s.inView()).not.toContain(e); s.command('servo', { pan: 70, tilt: 0 }); for (let i = 0; i < 60; i++) s.update(1 / 60); expect(s.inView()).toContain(e);
  });
  it('cannot see through walls', () => { const s = free(), e = s.dogs[0], k = s.world.layout.points.kitchenMid; e.put(k.x, k.z, 0); expect(s.sight(e)).toBeNull(); });
});
describe('battery and charger', () => {
  it('drains over world hours and refills only on the charger', () => { const s = free(), r = s.robot; r.place(3.1, -3.55, 0); s.update(1 / 60); r.battery = 50; r.elapse(120); expect(r.battery).toBeCloseTo(50 - 2 * ROBOT.battery.idlePerHour); const d = s.world.layout.points.dock; r.place(d.x, d.z, 0); s.update(1 / 60); expect(r.charging).toBe(true); const b = r.battery; r.elapse(60); expect(r.battery).toBeCloseTo(Math.min(100, b + ROBOT.battery.chargePerHour)); });
});
