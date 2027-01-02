import type { EnvConfig } from '../config/environment.mts';
import { hm } from '../core/clock.mts';
import { dist, headingTo } from '../core/geom.mts';
import type { Dog, DogProfile } from '../sim/dog.mts';
import type { Simulation } from '../sim/simulation.mts';

const DOGS: DogProfile[] = [
  { id: 'elsa', name: 'Elsa', look: 'elsa', species: 'pom', scale: 0.93, energy: 0.7, obedience: 0.55, food: 0.6, barky: 0.35, curious: 0.95, affection: 0.55, voice: { pitch: 1.18, rough: 0.2 }, idles: { wander: 3, sniff: 2, play: 2, watch: 1, nap: 1.2, rest: 1, follow: 0.8, visit: 1.2, stretch: 0.6, drink: 0.5, shake: 0.4 }, naps: ['sofaL', 'sunspot', 'bed1', 'bedEnd'] },
  { id: 'bezik', name: 'Bezik', look: 'bezik', species: 'pom', scale: 1.08, energy: 0.45, obedience: 0.8, food: 1, barky: 0.7, curious: 0.6, affection: 0.6, voice: { pitch: 0.96, rough: 0.35 }, idles: { watch: 2.5, rest: 2, nap: 1.6, door: 1.4, visit: 1.6, sniff: 1, wander: 1, stretch: 0.5, drink: 0.6, shake: 0.4, follow: 0.5 }, naps: ['sofaR', 'bed2', 'bed1'] },
  { id: 'teddy', name: 'Teddy', look: 'teddy', species: 'pom', scale: 0.97, energy: 0.95, obedience: 0.6, food: 0.8, barky: 0.5, curious: 0.7, affection: 1, voice: { pitch: 1.3, rough: 0.25 }, idles: { play: 3, follow: 2.6, visit: 2.4, wander: 1.5, watch: 1, nap: 0.8, rest: 0.6, sniff: 1, shake: 0.6, door: 0.5, drink: 0.5 }, naps: ['bed1', 'bed3', 'sofaL'] },
];
const D = (s: Simulation, id: string): Dog => s.dog(id)!;
const faceBot = (s: Simulation, d: { x: number; z: number }): number => headingTo(d.x, d.z, s.robot.x, s.robot.z);
const near = (s: Simulation, d: Dog, range: number, deg = 34): boolean => { const q = s.sight(d); return !!q && q.range < range && Math.abs(q.angle) < (deg * Math.PI) / 180; };
/** Put a dog where the camera can find it, or keep it out of the way asleep. */
const nap = (d: Dog, where: string): void => { d.auto = false; d.putPerch(where, 'sleep'); };

export const APARTMENT: EnvConfig = {
  id: 'apartment', dogs: DOGS, patrol: ['diningSpot', 'livingCenter'], liveRate: 0.5, freeRate: 2, storm: 0, lampColor: [1, 0.72, 0.45], fog: 0, backdrop: 'city',
  light: [
    { t: 0, sky: [0.016, 0.022, 0.04], sun: [0.05, 0.07, 0.12], az: -20, el: 40, lamps: 0, zenith: [0.006, 0.009, 0.022], horizon: [0.05, 0.045, 0.055], exposure: 1.7, stars: 1 },
    { t: hm(5, 30), sky: [0.03, 0.04, 0.07], sun: [0, 0, 0], az: 84, el: 1, lamps: 0, zenith: [0.03, 0.05, 0.11], horizon: [0.25, 0.17, 0.16], exposure: 1.5, stars: 0.3 },
    { t: hm(7), sky: [0.55, 0.5, 0.5], sun: [1.9, 1.05, 0.5], az: 72, el: 8, lamps: 0, zenith: [0.18, 0.32, 0.6], horizon: [0.95, 0.66, 0.45], exposure: 1.12 },
    { t: hm(8), sky: [0.86, 0.88, 0.95], sun: [3.3, 2.35, 1.5], az: 60, el: 17, lamps: 0, zenith: [0.2, 0.42, 0.8], horizon: [0.92, 0.84, 0.74], exposure: 1.0 },
    { t: hm(11), sky: [1.1, 1.16, 1.25], sun: [3.9, 3.4, 2.7], az: 20, el: 36, lamps: 0, zenith: [0.16, 0.38, 0.82], horizon: [0.72, 0.82, 0.92], exposure: 0.92 },
    { t: hm(13, 30), sky: [1.12, 1.17, 1.25], sun: [3.9, 3.45, 2.8], az: -18, el: 37, lamps: 0, zenith: [0.16, 0.38, 0.82], horizon: [0.74, 0.83, 0.92], exposure: 0.92 },
    { t: hm(16, 30), sky: [0.92, 0.88, 0.84], sun: [3.8, 2.7, 1.55], az: -48, el: 20, lamps: 0, zenith: [0.2, 0.36, 0.68], horizon: [0.95, 0.8, 0.62], exposure: 0.98 },
    { t: hm(18), sky: [0.62, 0.48, 0.42], sun: [3.4, 1.6, 0.6], az: -64, el: 8, lamps: 0.15, zenith: [0.16, 0.2, 0.42], horizon: [1.1, 0.55, 0.26], exposure: 1.1 },
    { t: hm(19, 15), sky: [0.13, 0.13, 0.22], sun: [0, 0, 0], az: -80, el: 1, lamps: 0.9, zenith: [0.04, 0.055, 0.14], horizon: [0.42, 0.2, 0.16], exposure: 1.2 },
    { t: hm(20, 30), sky: [0.03, 0.04, 0.075], sun: [0, 0, 0], az: -60, el: 14, lamps: 1, zenith: [0.01, 0.015, 0.04], horizon: [0.08, 0.06, 0.07], exposure: 1.25, stars: 0.6 },
    { t: hm(21, 30), sky: [0.02, 0.027, 0.05], sun: [0.03, 0.045, 0.08], az: 40, el: 28, lamps: 1, zenith: [0.007, 0.01, 0.026], horizon: [0.06, 0.05, 0.06], exposure: 1.3, stars: 1 },
    { t: hm(22), sky: [0.016, 0.022, 0.04], sun: [0.05, 0.07, 0.12], az: 30, el: 32, lamps: 0, zenith: [0.006, 0.009, 0.022], horizon: [0.05, 0.045, 0.055], exposure: 1.7, stars: 1 },
  ],
  free(s) {
    D(s, 'elsa').put(3.1, -3.3, 2.6); D(s, 'bezik').putPerch('sofaR', 'lie'); D(s, 'teddy').put(1.6, -3.2, 1.2);
  },
  ambient(s) {
    const k = s.rng.weighted({ doorbell: 2, squeak: 2, knock: 1 });
    if (k === 'squeak') { s.bus.emit('sound', { name: 'squeak' }); const d = s.rng.pick(s.dogs); if (!d.asleep && !d.eating) { d.calm(); d.do(d.playWith(s.rng.pick(s.dogs.filter((q) => q !== d))), true); } return; }
    const door = s.world.layout.points.door; s.bus.emit('sound', { name: k, x: door.x, z: door.z }); s.bus.emit('activity', { key: 'f.door' });
    for (const d of s.dogs) if (!d.eating && s.rng.chance(d.p.barky)) d.do(d.alarm(door, s.rng.chance(0.5) ? door : null, 14), true);
  },
  scenes: [
    { // ---------------------------------------------------- 8:00 leaving home
      id: 'leave', at: hm(8),
      stage(s) { const e = D(s, 'elsa'), b = D(s, 'bezik'), t = D(s, 'teddy'); for (const d of s.dogs) d.auto = false; e.put(3.35, -3.0, 0); e.yaw = faceBot(s, e); e.posture = 'sit'; b.put(1.75, -2.95, 0); b.yaw = faceBot(s, b); b.posture = 'sit'; t.putPerch('sofaR', 'lie'); e.gaze = b.gaze = t.gaze = 'robot'; },
      *run(s) {
        const e = D(s, 'elsa'), t = D(s, 'teddy'); s.bus.emit('sound', { name: 'door' }); s.bus.emit('activity', { key: 'f.leave' }); e.tilt = 0.3;
        const at = s.robot.travel; let t0 = -1;
        yield* s.task({ key: 'g.leave', hint: 'drive' }, () => { if (s.robot.travel - at > 0.15 && t0 < 0) { t0 = s.time; e.tilt = 0; e.do(e.wander(2)); t.do(t.playWith(D(s, 'bezik'))); } return s.robot.travel - at > 0.7; });
      },
    },
    { // ---------------------------------------------------- 8:30 check on the dogs
      id: 'look', at: hm(8, 30),
      stage(s) {
        const b = D(s, 'bezik'); for (const d of s.dogs) d.auto = false;
        const ang = (p: { x: number; z: number; headY: number }): number => { const q = s.sight(p); return q ? (Math.abs(q.angle) * 180) / Math.PI : 999; };
        let done = false; for (const n of ['sofaR', 'sofaL']) { b.putPerch(n, 'lie'); const a = ang(b); if (a > 30 && a < 84) { done = true; break; } }
        if (!done) { const side = Math.sign(s.sight({ x: 3.1, z: -2.4 })?.angle ?? 1) || 1, p = s.spot(1.7, 62 * side); b.put(p.x, p.z, 0, 'lie'); b.yaw = faceBot(s, b) + 0.5; }
        b.gaze = 'robot'; nap(D(s, 'teddy'), 'bed1'); const e = D(s, 'elsa'), p = s.spot(2.4, 0); e.put(p.x, p.z, 1); e.do(e.sniff(6));
      },
      *run(s) {
        const b = D(s, 'bezik'), e = D(s, 'elsa'); let held = 0, last = s.time;
        yield* s.task({ key: 'g.look', p: { dog: 'Bezik' }, hint: 'pan', target: () => b }, () => { const q = s.sight(b), ok = !!q && Math.abs(q.angle) < 0.3; held = ok ? held + (s.time - last) : 0; last = s.time; return held > 0.35; });
        b.wag = 1; b.tilt = 0.35; yield 1; b.tilt = 0; e.do(e.playWith(b));
        s.robot.aim(0, 0); yield 0.4;
      },
    },
    { // ---------------------------------------------------- 9:45 drive to another room
      id: 'find', at: hm(9, 45),
      stage(s) { const e = D(s, 'elsa'); for (const d of s.dogs) d.auto = false; nap(D(s, 'bezik'), 'sofaR'); nap(D(s, 'teddy'), 'bed1'); const k = s.world.layout.points.kitchenMid; e.put(k.x, k.z, k.yaw); e.do(e.sniff(400)); },
      *run(s) {
        const e = D(s, 'elsa'); yield* s.task({ key: 'g.find', p: { dog: 'Elsa' }, hint: 'drive', target: () => e }, () => near(s, e, 2.5, 40));
        s.bus.emit('activity', { key: 'f.found', p: { dog: 'Elsa' } }); e.do(e.visit()); yield 1.5;
      },
    },
    { // ---------------------------------------------------- 11:00 Silent Guardian
      id: 'guardian', at: hm(11),
      stage(s) { const b = D(s, 'bezik'); for (const d of s.dogs) d.auto = false; const p = s.spot(1.75, 10); b.put(p.x, p.z, 0, 'sit'); b.yaw = faceBot(s, b); b.gaze = 'robot'; nap(D(s, 'teddy'), 'sofaL'); const q = s.spot(2.6, -22); D(s, 'elsa').put(q.x, q.z, 1, 'lie'); },
      *run(s) {
        const b = D(s, 'bezik'), e = D(s, 'elsa'), door = s.world.layout.points.door;
        yield* s.task({ key: 'g.sg', hint: 'guardian' }, () => s.robot.mode === 'silent_guardian');
        s.bus.emit('sound', { name: 'doorbell' }); s.notify('bell', 'n.door.t', 'n.door.b'); s.bus.emit('activity', { key: 'f.door' }); e.gaze = { ...door, y: 0.8 }; e.ears = 1;
        s.rewardTo('bezik'); const ate = s.once('treat.eaten', (x: { dog: string }) => x.dog === 'bezik'); b.do(b.alarm(door, null, 30));
        const t0 = s.time; s.goal = { key: 'g.sgwait', hint: 'wait', since: s.time }; yield () => ate() || s.time - t0 > 38;
        yield* s.task({ key: 'g.sgdone', p: { dog: 'Bezik' }, hint: 'wait' }, () => true); yield 1.2; s.command('set_mode', { mode: 'manual' });
      },
    },
    { // ---------------------------------------------------- 12:00 training
      id: 'train', at: hm(12),
      stage(s) { const b = D(s, 'bezik'); for (const d of s.dogs) d.auto = false; s.robot.aim(0, 0); const p = s.spot(1.5, 8); b.put(p.x, p.z, 0); b.yaw = faceBot(s, b); b.gaze = 'robot'; nap(D(s, 'teddy'), 'sofaL'); const q = s.spot(2.5, 24); const e = D(s, 'elsa'); e.put(q.x, q.z, 2, 'sit'); e.gaze = { dog: b }; },
      *run(s) {
        const b = D(s, 'bezik'); let tries = 0; s.selected = 'bezik'; s.rewardTo('bezik'); s.obey = (_, c) => (c === 'spin' ? ++tries > 1 : true); b.do(b.comeToRobot(undefined, false)); s.setMode('coach');
        yield* s.task({ key: 'g.sit', p: { dog: 'Bezik' }, hint: 'coach', cue: 'sit' }, s.once('trick', (e: { cue: string; ok: boolean }) => e.cue === 'sit' && e.ok));
        yield* s.task({ key: 'g.reward', p: { dog: 'Bezik' }, hint: 'treat' }, s.once('treat.eaten'));
        const spun = s.once('trick', (e: { cue: string; ok: boolean }) => e.cue === 'spin' && e.ok), shy = s.once('trick', (e: { cue: string; ok: boolean }) => e.cue === 'spin' && !e.ok);
        s.goal = { key: 'g.spin', p: { dog: 'Bezik' }, hint: 'coach', cue: 'spin', since: s.time }; yield () => spun() || shy();
        yield* s.task({ key: spun() ? 'g.spin' : 'g.again', p: { dog: 'Bezik' }, hint: 'coach', cue: 'spin' }, spun);
        yield* s.task({ key: 'g.reward2', p: { dog: 'Bezik' }, hint: 'treat' }, s.once('treat.eaten'));
        s.setMode('manual'); s.selected = null;
      },
    },
    { // ---------------------------------------------------- 1:30 autonomous check
      id: 'patrol', at: hm(13, 30),
      stage(s) { for (const d of s.dogs) d.auto = false; nap(D(s, 'bezik'), 'sofaR'); nap(D(s, 'elsa'), 'sofaL'); const t = D(s, 'teddy'), p = s.spot(1.4, 25); t.put(p.x, p.z, 0); t.gaze = 'robot'; },
      *run(s) {
        const t = D(s, 'teddy'); yield* s.task({ key: 'g.patrol', hint: 'patrol' }, () => s.robot.mode === 'patrol');
        s.goal = { key: 'g.patrolling', hint: 'wait', since: s.time }; const t0 = s.time; t.do(t.limited(t.reach(() => s.robot.local(-0.8), 0.3, t.body.trot, 12), 12));
        let look = 0; yield () => { if (s.time > look) { look = s.time + 1.1; const d = [D(s, 'bezik'), D(s, 'elsa'), t].map((q) => ({ q, v: s.sight(q) })).filter((o) => o.v && o.v.range < 4.5 && Math.abs(o.v.angle) < 1.4)[0]; s.robot.aim(d ? s.robot.pan + (d.v!.angle * 180) / Math.PI * 0.8 : 0, 0); } return (!s.robot.following && s.time - t0 > 4) || s.time - t0 > 13 || s.robot.mode !== 'patrol'; };
        s.bus.emit('activity', { key: 'f.patrol' }); yield* s.task({ key: 'g.patroldone', hint: 'wait' }, () => true); s.setMode('manual'); s.robot.aim(0, 0); yield 0.5;
      },
    },
    { // ---------------------------------------------------- 3:00 activity alert
      id: 'alert', at: hm(15),
      stage(s) {
        const e = D(s, 'elsa'), t = D(s, 'teddy'), P = s.world.layout.points; for (const d of s.dogs) d.auto = false; nap(D(s, 'bezik'), 'sofaR');
        const far = [P.diningSpot, P.livingCenter, P.kitchenMid].filter((p) => dist(p.x, p.z, s.robot.x, s.robot.z) > 2.6).sort((a, b) => dist(a.x, a.z, s.robot.x, s.robot.z) - dist(b.x, b.z, s.robot.x, s.robot.z))[0] ?? P.kitchenMid;
        e.put(far.x, far.z, 0); t.put(far.x + 0.7, far.z + 0.3, 3);
      },
      *run(s) {
        const e = D(s, 'elsa'), t = D(s, 'teddy'); const romp = function* (): Generator<number | (() => boolean), void, void> { for (;;) { e.state = 'playing'; e.posture = 'bow'; e.wag = 1; yield 1.1; s.bus.emit('sound', { name: 'squeak', x: e.x, z: e.z }); e.posture = 'stand'; yield* e.go(e.x + s.rng.range(-0.7, 0.7), e.z + s.rng.range(-0.7, 0.7), e.body.run * 0.6); yield 0.3; } }; e.do(romp()); t.do(t.chase(e, 300)); e.auto = t.auto = false;
        const id = s.notify('paw', 'n.play.t', 'n.play.b', { a: 'Elsa', b: 'Teddy' }, 'locate'); s.bus.emit('activity', { key: 'f.play', p: { a: 'Elsa', b: 'Teddy' } });
        yield* s.task({ key: 'g.notice', hint: 'notice' }, s.once('notify.open', (x: { id: number }) => x.id === id));
        yield* s.task({ key: 'g.go', p: { dog: 'Elsa' }, hint: 'drive', target: () => e }, () => near(s, e, 2.5, 42) || near(s, t, 1.9, 42)); yield 1.4;
      },
    },
    { // ---------------------------------------------------- 4:30 remote interaction
      id: 'remote', at: hm(16, 30),
      stage(s) { const t = D(s, 'teddy'), b = D(s, 'bezik'), e = D(s, 'elsa'); for (const d of s.dogs) d.auto = false; s.robot.aim(0, 0); const p = s.spot(2.8, 18); t.put(p.x, p.z, 1, 'lie'); const q = s.spot(3.1, -18); e.put(q.x, q.z, 2, 'sit'); nap(b, 'sofaR'); },
      *run(s) {
        const t = D(s, 'teddy'), e = D(s, 'elsa'); s.selected = 'teddy'; s.rewardTo('teddy'); s.obey = () => true;
        yield* s.task({ key: 'g.talk', hint: 'talk' }, s.once('command', (x: { type: string }) => x.type === 'ptt_play')); for (const d of [t, e]) { d.posture = 'stand'; d.ears = 1; d.gaze = 'robot'; d.tilt = 0.4; d.wag = 0.8; } yield 1.3; t.tilt = e.tilt = 0;
        yield* s.task({ key: 'g.call', p: { dog: 'Teddy' }, hint: 'call' }, s.once('trick', (x: { dog: string; ok: boolean }) => x.dog === 'teddy' && x.ok));
        yield* s.task({ key: 'g.treat', p: { dog: 'Teddy' }, hint: 'treat' }, s.once('treat.eaten')); s.selected = null;
      },
    },
    { // ---------------------------------------------------- 6:00 daily report
      id: 'report', at: hm(18),
      stage(s) { for (const d of s.dogs) d.auto = true; },
      *run(s) { s.notify('chart', 'n.report.t', 'n.report.b', undefined, 'report'); yield 0.6; s.reportOpen = true; yield* s.task({ key: 'g.report', hint: 'report' }, () => !s.reportOpen); },
    },
    { // ---------------------------------------------------- 8:30 evening, charge, lights out
      id: 'night', at: hm(20, 30),
      stage(s) { const t = D(s, 'teddy'); for (const d of s.dogs) d.auto = false; nap(D(s, 'bezik'), 'sofaR'); nap(D(s, 'elsa'), 'sofaL'); const p = s.spot(1.6, 20); t.put(p.x, p.z, 0); t.auto = true; },
      *run(s) {
        const dock = s.world.layout.points.dock, b = D(s, 'bezik'), e = D(s, 'elsa'), t = D(s, 'teddy');
        s.notify('battery', 'n.batt.t', 'n.batt.b', { n: Math.round(s.robot.battery) });
        yield* s.task({ key: 'g.dock', hint: 'drive', target: () => dock }, () => s.robot.docked); s.robot.halt(); s.bus.emit('sound', { name: 'dock' }); yield 0.6;
        const yaw = s.robot.yaw; s.robot.place(dock.x, dock.z, Math.abs(yaw) < 1.2 ? yaw : 0); s.robot.aim(0, 0); s.robot.locked = true; s.jump(hm(22), 2.2); yield 1.1;
        t.reset(); t.auto = false; const q = s.spot(0.95, -24); t.put(q.x, q.z, 0, 'sleep'); t.yaw = faceBot(s, t) + 1; b.reset(); b.perch = null; const p = s.spot(1.25, 20); b.put(p.x, p.z, 0, 'sleep'); b.yaw = faceBot(s, b) - 0.9; e.reset(); e.auto = false; e.putPerch('sofaR', 'sleep');
        yield () => !s.clock.jumping; s.robot.locked = false; s.bus.emit('activity', { key: 'f.lights' });
        yield* s.task({ key: 'g.ir', hint: 'night' }, () => s.robot.night === 'on'); yield 2.6; s.bus.emit('activity', { key: 'f.night' });
      },
    },
  ],
};
