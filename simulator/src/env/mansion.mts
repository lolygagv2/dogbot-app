import type { EnvConfig } from '../config/environment.mts';
import { hm } from '../core/clock.mts';
import { headingTo } from '../core/geom.mts';
import type { Dog, DogProfile } from '../sim/dog.mts';
import type { Simulation } from '../sim/simulation.mts';

const IDLE = { pace: 1.6, watch: 2, rest: 2, nap: 1.4, visit: 1.4, sniff: 1.2, wander: 1, follow: 1, play: 0.8, stretch: 0.5, shake: 0.5 } as const;
/** Fictional undead Dobermans. Training changes what they do, never how they look. */
const DOGS: DogProfile[] = [
  { id: 'grim', name: 'Grim', look: 'a', species: 'dobe', scale: 1, energy: 0.5, obedience: 0.85, food: 0.9, barky: 0.5, curious: 0.5, affection: 0.7, voice: { pitch: 0.62, rough: 0.9 }, idles: { ...IDLE, watch: 3 }, naps: ['hearth', 'stairFoot'], feral: true },
  { id: 'hex', name: 'Hex', look: 'b', species: 'dobe', scale: 0.95, energy: 0.8, obedience: 0.65, food: 0.8, barky: 0.9, curious: 0.9, affection: 0.6, voice: { pitch: 0.74, rough: 0.8 }, idles: { ...IDLE, pace: 2.6, wander: 2 }, naps: ['stairFoot', 'hearth'], feral: true },
  { id: 'morrow', name: 'Morrow', look: 'c', species: 'dobe', scale: 1.04, energy: 0.4, obedience: 0.7, food: 0.85, barky: 0.4, curious: 0.6, affection: 0.9, voice: { pitch: 0.54, rough: 1 }, idles: { ...IDLE, follow: 2.4, visit: 2 }, naps: ['rugHall', 'hearth'], feral: true },
];
const D = (s: Simulation, id: string): Dog => s.dog(id)!;
const faceBot = (s: Simulation, d: { x: number; z: number }): number => headingTo(d.x, d.z, s.robot.x, s.robot.z);
const near = (s: Simulation, d: Dog, range: number, deg = 36): boolean => { const q = s.sight(d); return !!q && q.range < range && Math.abs(q.angle) < (deg * Math.PI) / 180; };
const away = (s: Simulation, ids: string[]): void => { const L = ['lairA', 'lairB', 'lairC']; for (const id of ids) { const d = D(s, id), p = L.map((n) => s.world.layout.points[n]).sort((a, b) => Math.hypot(b.x - s.robot.x, b.z - s.robot.z) - Math.hypot(a.x - s.robot.x, a.z - s.robot.z))[ids.indexOf(id)]; d.auto = false; d.put(p.x, p.z, p.yaw); } };
const seat = (s: Simulation, d: Dog, r: number, deg: number): void => { const p = s.spot(r, deg, 0.27, 0.7); d.put(p.x, p.z, 0, 'sit'); d.yaw = faceBot(s, d); d.gaze = 'robot'; d.auto = false; };
const M = (h: number, m = 0): number => hm(h < 12 ? h + 24 : h, m);

export const MANSION: EnvConfig = {
  id: 'mansion', dogs: DOGS, patrol: ['corridorS', 'corridorN', 'corridorS', 'hallMid'], liveRate: 0.5, freeRate: 2, storm: 1, lampColor: [1, 0.55, 0.24], fog: 1, backdrop: 'forest',
  light: [
    { t: hm(12), sky: [0.2, 0.22, 0.26], sun: [0.3, 0.3, 0.3], az: 30, el: 40, lamps: 0.5, zenith: [0.16, 0.18, 0.22], horizon: [0.3, 0.32, 0.35], exposure: 1.2 },
    { t: hm(18, 30), sky: [0.1, 0.11, 0.16], sun: [0, 0, 0], az: 30, el: 20, lamps: 1, zenith: [0.06, 0.07, 0.1], horizon: [0.16, 0.14, 0.15], exposure: 1.35 },
    { t: hm(20), sky: [0.075, 0.095, 0.155], sun: [0.16, 0.24, 0.42], az: 62, el: 30, lamps: 1, zenith: [0.018, 0.024, 0.042], horizon: [0.05, 0.06, 0.085], exposure: 1.45 },
    { t: M(0), sky: [0.065, 0.09, 0.155], sun: [0.22, 0.33, 0.58], az: 78, el: 42, lamps: 0.92, zenith: [0.012, 0.018, 0.036], horizon: [0.04, 0.052, 0.08], exposure: 1.5 },
    { t: M(3), sky: [0.06, 0.085, 0.15], sun: [0.24, 0.36, 0.62], az: 96, el: 36, lamps: 0.55, zenith: [0.012, 0.018, 0.036], horizon: [0.04, 0.052, 0.08], exposure: 1.6, stars: 0.3 },
    { t: M(5), sky: [0.09, 0.11, 0.18], sun: [0.05, 0.06, 0.1], az: 100, el: 12, lamps: 0.45, zenith: [0.03, 0.045, 0.1], horizon: [0.2, 0.15, 0.17], exposure: 1.5, stars: 0.5 },
    { t: M(6), sky: [0.62, 0.46, 0.42], sun: [4.6, 2.3, 1.0], az: 74, el: 11, lamps: 0.25, zenith: [0.16, 0.24, 0.46], horizon: [1.25, 0.66, 0.36], exposure: 1.12 },
    { t: M(7), sky: [0.8, 0.7, 0.62], sun: [4.6, 3.0, 1.7], az: 62, el: 18, lamps: 0.1, zenith: [0.2, 0.36, 0.66], horizon: [1.0, 0.8, 0.6], exposure: 1.05 },
    { t: M(11), sky: [0.8, 0.84, 0.9], sun: [3.4, 3.0, 2.4], az: 30, el: 40, lamps: 0, zenith: [0.2, 0.4, 0.75], horizon: [0.8, 0.84, 0.9], exposure: 1.05 },
  ],
  free(s) { const P = s.world.layout.points; for (const [i, n] of ['stairFoot', 'corridorN', 'lairA'].entries()) { const d = s.dogs[i]; d.put(P[n].x, P[n].z, P[n].yaw); d.auto = true; } },
  ambient(s) {
    const k = s.rng.weighted({ thunder: 3, creak: 2, howl: 1, chime: 1 });
    if (k === 'thunder') { s.bus.emit('lightning', { power: 1 }); for (const d of s.dogs) if (!d.eating && !d.feral && s.rng.chance(d.p.barky * 0.8)) d.do(d.alarm({ x: d.x + s.rng.range(-4, 4), z: d.z + s.rng.range(-4, 4) }, null, 12), true); return; }
    s.bus.emit('sound', { name: k, x: s.rng.range(-8, 8), z: s.rng.range(-12, 0) });
  },
  scenes: [
    { // ---------------------------------------------------- 8:00 PM arrival
      id: 'arrival', at: hm(20),
      stage(s) { for (const d of s.dogs) d.auto = false; const g = D(s, 'grim'), p = s.world.layout.points.noise; away(s, ['hex', 'morrow']); g.put(p.x, p.z, p.yaw, 'stalk'); g.snarl = 1; },
      *run(s) {
        const p = s.world.layout.points.noise, g = D(s, 'grim'); s.bus.emit('sound', { name: 'creak', x: 0, z: 0 }); s.bus.emit('lightning', { power: 1 }); yield 0.8; g.bark(true); s.bus.emit('activity', { key: 'f.arrive' });
        let next = s.time + 3; yield* s.task({ key: 'g.noise', hint: 'drive', target: () => p }, () => { if (s.time > next) { next = s.time + 4; g.bark(true); } return Math.hypot(s.robot.x - p.x, s.robot.z - p.z) < 3.0 || near(s, g, 4.2, 40); });
        s.bus.emit('lightning', { power: 1 }); yield 0.5;
      },
    },
    { // ---------------------------------------------------- 9:00 first encounter
      id: 'encounter', at: hm(21),
      stage(s) { s.robot.aim(0, 0); away(s, ['hex', 'morrow']); const g = D(s, 'grim'), p = s.spot(3.1, 4, 0.27); g.auto = false; g.put(p.x, p.z, 0, 'stalk'); g.yaw = faceBot(s, g); g.gaze = 'robot'; g.snarl = 1; g.ears = -0.6; g.tail = -0.1; },
      *run(s) {
        const g = D(s, 'grim'); s.obey = () => true; s.selected = 'grim'; s.rewardTo('grim'); g.do(g.menace(() => s.robot, 2.5)); s.bus.emit('lightning', { power: 0.8 }); yield 1.6;
        yield* s.task({ key: 'g.firstsit', p: { dog: 'Grim' }, hint: 'coach', cue: 'sit' }, s.once('trick', (e: { ok: boolean }) => e.ok)); g.tilt = 0.42; yield 0.9;
        yield* s.task({ key: 'g.reward', p: { dog: 'Grim' }, hint: 'treat' }, s.once('treat.eaten')); g.tilt = 0; s.selected = null;
      },
    },
    { // ---------------------------------------------------- 10:30 Silent Guardian in the storm
      id: 'storm', at: hm(22, 30),
      stage(s) { s.robot.aim(0, 0); away(s, ['morrow']); seat(s, D(s, 'grim'), 2.9, -24); const h = D(s, 'hex'), p = s.spot(2.6, 14, 0.27, 0.9); h.auto = false; h.put(p.x, p.z, 0); h.yaw = faceBot(s, h) + 1.2; h.gaze = null; h.ears = -0.3; },
      *run(s) {
        const h = D(s, 'hex'); yield* s.task({ key: 'g.sg', hint: 'guardian' }, () => s.robot.mode === 'silent_guardian');
        s.bus.emit('lightning', { power: 1.3 }); s.rewardTo('hex'); const ate = s.once('treat.eaten', (e: { dog: string }) => e.dog === 'hex'); yield 0.5; h.do(h.alarm({ x: h.x + Math.sin(h.yaw) * 3, z: h.z + Math.cos(h.yaw) * 3 }, null, 30)); h.snarl = 0.5;
        s.goal = { key: 'g.sgstorm', p: { dog: 'Hex' }, hint: 'wait', since: s.time }; const t0 = s.time; yield () => { if (!h.barkUntilHush) h.snarl = 0; return ate() || s.time - t0 > 38; }; h.tame();
        yield* s.task({ key: 'g.sgdone', p: { dog: 'Hex' }, hint: 'wait' }, () => true); yield 1; s.command('set_mode', { mode: 'manual' });
      },
    },
    { // ---------------------------------------------------- 11:45 the missing dog
      id: 'missing', at: hm(23, 45),
      stage(s) {
        const m = D(s, 'morrow'), P = s.world.layout.points; const from = (n: string): number => s.world.path(s.robot.x, s.robot.z, P[n].x, P[n].z, 0.25, false).reduce((a, p, i, l) => a + (i ? Math.hypot(p.x - l[i - 1].x, p.z - l[i - 1].z) : Math.hypot(p.x - s.robot.x, p.z - s.robot.z)), 0);
        const hide = ['hideDining', 'hideCorridor', 'hideHall'].map((n) => ({ n, d: from(n) })).filter((o) => o.d > 4.5).sort((a, b) => a.d - b.d)[0]?.n ?? 'hideCorridor';
        m.auto = false; m.put(P[hide].x, P[hide].z, P[hide].yaw, 'lie'); m.ears = -0.3; seat(s, D(s, 'grim'), 2.4, 22); seat(s, D(s, 'hex'), 2.6, -24);
      },
      *run(s) {
        const m = D(s, 'morrow'), g = D(s, 'grim'), h = D(s, 'hex'); let next = 0; for (const d of [g, h]) d.do(d.limited(d.reach(() => s.robot.local(-1.3, d === g ? 0.7 : -0.7), 0.3, d.body.walk, 40), 40));
        yield* s.task({ key: 'g.missing', p: { dog: 'Morrow' }, hint: 'drive', target: () => m }, () => { if (s.time > next) { next = s.time + 5; s.bus.emit('sound', { name: 'howl', x: m.x, z: m.z }); } return near(s, m, 3.4, 40); });
        m.posture = 'stalk'; m.snarl = 1; m.gaze = 'robot'; m.bark(true); s.obey = () => true; yield 1.3; s.selected = 'morrow';
        yield* s.task({ key: 'g.callmissing', p: { dog: 'Morrow' }, hint: 'call' }, s.once('trick', (e: { dog: string; ok: boolean }) => e.dog === 'morrow' && e.ok)); m.wag = 1; s.selected = null; yield 0.8;
      },
    },
    { // ---------------------------------------------------- midnight training
      id: 'midnight', at: M(0),
      stage(s) { for (const [i, d] of s.dogs.entries()) { const p = s.spot(2.2, [0, 34, -34][i], 0.27, 0.7); d.auto = false; d.put(p.x, p.z, 0); d.yaw = faceBot(s, d); d.gaze = 'robot'; d.tame(); } },
      *run(s) {
        const P = s.world.layout.points, hall = P.hallMid; s.bus.emit('sound', { name: 'chime', x: P.clock.x, z: P.clock.z }); s.obey = () => true;
        if (s.world.roomAt(s.robot.x, s.robot.z) !== 'hall') { for (const [i, d] of s.dogs.entries()) d.do(d.limited(d.reach(() => s.robot.local(-1.2, [0, 0.8, -0.8][i]), 0.4, d.body.trot, 60), 60)); yield* s.task({ key: 'g.hall', hint: 'drive', target: () => hall }, () => s.world.roomAt(s.robot.x, s.robot.z) === 'hall' && Math.hypot(s.robot.x - hall.x, s.robot.z - hall.z) < 3.4); }
        for (const d of s.dogs) d.do(d.comeToRobot(undefined, false)); yield () => s.dogs.every((d) => !d.brain.active); s.selected = 'all'; const sat = new Set<string>(); const off = s.bus.on('trick', (e) => { if (e.ok && e.cue === 'sit') sat.add(e.dog); });
        yield* s.task({ key: 'g.allsit', hint: 'coach', cue: 'sit', progress: () => sat.size / 3 }, () => sat.size >= 3); off(); s.selected = null;
        let n = 0; const order = s.dogs.map((d) => d.id); s.rewardTo(order[0]); const o2 = s.bus.on('treat.dispensed', () => { n++; s.rewardTo(order[Math.min(2, n)]); });
        yield* s.task({ key: 'g.three', hint: 'treat', progress: () => n / 3 }, () => n >= 3); o2(); yield () => !s.treats.pending && !s.dogs.some((d) => d.eating) && s.robot.dispense <= 0;
      },
    },
    { // ---------------------------------------------------- 1:30 remote interaction
      id: 'remote', at: M(1, 30),
      stage(s) { s.robot.aim(0, 0); const m = D(s, 'morrow'), g = D(s, 'grim'), h = D(s, 'hex'); let p = s.spot(3, 20, 0.27); m.auto = false; m.put(p.x, p.z, 1, 'lie'); p = s.spot(3.2, -20, 0.27, 0.9); h.auto = false; h.put(p.x, p.z, 2, 'sit'); g.auto = false; p = s.spot(2.3, 0, 0.27, 0.9); g.put(p.x, p.z, 0.5, 'lie'); },
      *run(s) {
        s.obey = () => true; s.selected = 'morrow'; yield* s.task({ key: 'g.talk2', hint: 'talk' }, s.once('command', (x: { type: string }) => x.type === 'ptt_play'));
        for (const d of s.dogs) { d.gaze = 'robot'; d.ears = 1; d.wag = 1; d.tail = 0.7; d.tilt = d.id === 'hex' ? -0.35 : 0.35; } yield 1.4; for (const d of s.dogs) d.tilt = 0;
        yield* s.task({ key: 'g.call', p: { dog: 'Morrow' }, hint: 'call' }, s.once('trick', (x: { dog: string; ok: boolean }) => x.ok)); for (const d of s.dogs) d.wag = 1; yield 1; s.selected = null;
      },
    },
    { // ---------------------------------------------------- 3:00 night patrol
      id: 'patrol', at: M(3),
      stage(s) { for (const d of s.dogs) d.auto = false; const P = s.world.layout.points, h = D(s, 'hex'), g = D(s, 'grim'), m = D(s, 'morrow'); h.put(P.corridorWin.x, P.corridorWin.z, P.corridorWin.yaw, 'sit'); g.put(P.stairFoot.x, P.stairFoot.z, P.stairFoot.yaw, 'sleep'); const p = s.spot(1.9, 30, 0.27); m.put(p.x, p.z, 0); m.gaze = 'robot'; },
      *run(s) {
        const m = D(s, 'morrow'); yield* s.task({ key: 'g.ir2', hint: 'night' }, () => s.robot.night === 'on');
        yield* s.task({ key: 'g.patrol2', hint: 'patrol' }, () => s.robot.mode === 'patrol'); s.goal = { key: 'g.patrolling2', hint: 'wait', since: s.time }; const t0 = s.time; m.do(m.limited(m.reach(() => s.robot.local(-1.3, 0.3), 0.4, m.body.walk, 14), 14));
        let look = 0; yield () => { if (s.time > look) { look = s.time + 1.2; const d = s.dogs.filter((q) => q !== m).map((q) => s.sight(q)).filter((v) => v && v.range < 7 && Math.abs(v.angle) < 1.3)[0]; s.robot.aim(d ? s.robot.pan + (d.angle * 180) / Math.PI * 0.8 : Math.sin(s.time * 0.8) * 28, 4); } return (!s.robot.following && s.time - t0 > 4) || s.time - t0 > 13 || s.robot.mode !== 'patrol'; };
        s.bus.emit('activity', { key: 'f.patrol' }); yield* s.task({ key: 'g.patroldone2', hint: 'wait' }, () => true); s.setMode('manual'); s.robot.aim(0, 0); s.command('set_night_mode_override', { mode: 'auto' });
      },
    },
    { // ---------------------------------------------------- 5:00 all quiet
      id: 'quiet', at: M(5),
      stage(s) { s.storm = 0.25; for (const d of s.dogs) d.auto = false; s.robot.aim(0, 0); const m = D(s, 'morrow'); let p = s.spot(1.35, 14, 0.27); m.put(p.x, p.z, 0, 'sleep'); m.yaw = faceBot(s, m) + 1.1; seat(s, D(s, 'grim'), 2.5, -18); const h = D(s, 'hex'); p = s.spot(3.0, 20, 0.27, 0.9); h.put(p.x, p.z, 1, 'lie'); },
      *run(s) { yield 2.2; s.notify('chart', 'n.report.t', 'n.report2.b', undefined, 'report'); yield 0.6; s.reportOpen = true; yield* s.task({ key: 'g.report2', hint: 'report' }, () => !s.reportOpen); },
    },
    { // ---------------------------------------------------- 6:00 sunrise
      id: 'sunrise', at: M(6),
      stage(s) {
        s.storm = 0; s.door = 0; const c = s.world.layout.points.finale; s.robot.place(c.x, c.z, c.yaw); s.robot.aim(0, 0); s.shot = 'finale';
        for (const [i, o] of [[-0.15, 0.85], [-0.15, -0.85], [-0.75, 0.05]].entries()) { const d = s.dogs[i], p = s.robot.local(o[0], o[1]); d.auto = false; d.put(p.x, p.z, c.yaw, 'sit'); d.wag = 0.5; d.ears = 1; d.tail = 0.5; }
      },
      *run(s) { s.bus.emit('activity', { key: 'f.dawn' }); s.goal = { key: 'g.dawn', hint: 'wait', since: s.time }; yield 1.6; D(s, 'hex').tilt = 0.4; yield 1.2; D(s, 'morrow').pant = 0.5; D(s, 'grim').wag = 1; yield 2.6; s.goal = null; },
    },
  ],
};
