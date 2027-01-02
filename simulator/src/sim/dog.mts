import type { Posture } from '../dogs/rig.mts';
import type { Cue } from '../core/bus.mts';
import { approach, clamp, dist, headingTo, lerp, P2, TAU, wrap } from '../core/geom.mts';
import { Script, ScriptRunner } from '../core/script.mts';
import type { Simulation } from './simulation.mts';
import type { Perch } from './world.mts';
import type { Treat } from './treats.mts';

export type Idle = 'nap' | 'rest' | 'wander' | 'sniff' | 'follow' | 'play' | 'visit' | 'watch' | 'shake' | 'stretch' | 'door' | 'drink' | 'pace' | 'stalk' | 'lurk';
export type DogState = 'sleeping' | 'resting' | 'walking' | 'running' | 'exploring' | 'barking' | 'growling' | 'watching' | 'approaching' | 'following' | 'sniffing' | 'sitting' | 'waiting' | 'eating' | 'playing' | 'ignoring' | 'stalking' | 'listening';

export interface DogProfile {
  id: string; name: string; look: string; species: 'pom' | 'dobe'; scale: number;
  /** personality, each 0..1 */
  energy: number; obedience: number; food: number; barky: number; curious: number; affection: number;
  voice: { pitch: number; rough: number };
  idles: Partial<Record<Idle, number>>;
  /** favourite places, most loved first */
  naps: string[];
  feral?: boolean;
}
const BODY = {
  pom: { radius: 0.14, nav: 0.16, head: 0.13, headR: 0.08, reach: 0.215, walk: 0.42, trot: 0.95, run: 1.9, turn: 6, hop: 0.22, eye: 0.26, front: 0.62 },
  dobe: { radius: 0.22, nav: 0.27, head: 0.42, headR: 0.13, reach: 0.62, walk: 0.8, trot: 1.7, run: 3.2, turn: 3.6, hop: 0.3, eye: 0.84, front: 1.15 },
};
export type Gaze = 'robot' | { x: number; y: number; z: number } | { dog: Dog } | null;

/** One dog: a body that walks on the nav grid and a brain made of small scripts. */
export class Dog {
  x = 0; z = 0; y = 0; yaw = 0; v = 0; w = 0;
  posture: Posture = 'stand'; state: DogState = 'waiting';
  wag = 0.2; tail = 0.6; ears = 0.7; mouth = 0; pant = 0; snarl = 0; tilt = 0; lid = 0;
  gaze: Gaze = null;
  /** set for dogs that start the night hostile; cleared for good once WIM-Z wins them over */
  feral: boolean;
  /** false while a scene directs this dog */
  auto = true;
  perch: Perch | null = null;
  hushed = false; lastBark = -99; barkUntilHush = false;
  eating = false;
  readonly body: (typeof BODY)['pom']; readonly p: DogProfile;
  readonly brain = new ScriptRunner();
  private sim: Simulation;
  private path: P2[] = []; private gait = 0; private stuck = 0; private lx = 0; private lz = 0; private turnTo: number | null = null;
  private hop: { t: number; d: number; x0: number; z0: number; y0: number; x1: number; z1: number; y1: number } | null = null;
  private spin = 0; private lastIdle: Idle | null = null;
  constructor(p: DogProfile, sim: Simulation) { this.p = p; this.sim = sim; const b = BODY[p.species]; this.body = { ...b, radius: b.radius * p.scale, reach: b.reach * p.scale, head: b.head * p.scale }; this.feral = !!p.feral; this.tail = p.species === 'pom' ? 0.9 : 0.3; }

  get id(): string { return this.p.id; }
  get moving(): boolean { return this.path.length > 0 || this.hop !== null; }
  get barking(): boolean { return this.sim.time - this.lastBark < 1.4; }
  get asleep(): boolean { return this.posture === 'sleep'; }
  get headY(): number { const h = this.body.eye * this.p.scale; return this.y + (this.posture === 'sleep' ? h * 0.3 : this.posture === 'lie' ? h * 0.6 : h); }

  put(x: number, z: number, yaw: number, posture: Posture = 'stand'): void {
    const q = this.sim.world.nearestFree(x, z, this.body.nav);
    this.reset(); this.x = q.x; this.z = q.z; this.y = 0; this.yaw = yaw; this.posture = posture; this.perch = null; this.settle(posture);
  }
  putPerch(name: string, posture: Posture = 'sleep'): void {
    const p = this.sim.world.layout.perches.find((q) => q.name === name);
    if (!p) { const s = this.sim.world.layout.points[name]; this.put(s?.x ?? this.x, s?.z ?? this.z, s?.yaw ?? 0, posture); return; }
    this.reset(); this.perch = p; this.x = p.x; this.z = p.z; this.y = p.y; this.yaw = p.yaw; this.posture = posture; this.settle(posture);
  }
  private settle(p: Posture): void { this.lid = p === 'sleep' ? 1 : 0; this.state = p === 'sleep' ? 'sleeping' : p === 'lie' ? 'resting' : p === 'sit' ? 'sitting' : 'waiting'; }
  /** Drop whatever the dog was doing. */
  reset(): void { this.brain.stop(); this.path.length = 0; this.hop = null; this.turnTo = null; this.spin = 0; this.gaze = null; this.mouth = this.pant = this.tilt = 0; this.snarl = 0; this.eating = false; this.hushed = this.barkUntilHush = false; this.v = this.w = 0; this.lid = 0; if (this.posture === 'eat') this.posture = 'stand'; }
  /** Give the dog a directed script; afterwards it holds still unless `free`. */
  do(s: Script, free = false): void {
    this.brain.stop(); this.path.length = 0; this.turnTo = null; this.spin = 0; this.eating = false; this.mouth = 0; this.tilt = 0; this.lid = 0; this.barkUntilHush = false;
    this.auto = free; this.brain.play(s);
  }

  // ---- building blocks -------------------------------------------------
  *rise(): Script {
    this.lid = 0; this.mouth = 0;
    if (this.posture === 'sleep' || this.posture === 'lie') { this.posture = 'stand'; yield 0.45; }
    if (this.posture !== 'stalk') this.posture = 'stand';
    if (this.perch) {
      const p = this.perch; yield* this.face(headingTo(p.x, p.z, p.fx, p.fz));
      const q = this.sim.world.nearestFree(p.fx, p.fz, this.body.nav); this.perch = null;
      this.hop = { t: 0, d: 0.42, x0: this.x, z0: this.z, y0: this.y, x1: q.x, z1: q.z, y1: 0 }; yield () => !this.hop; this.sim.bus.emit('sound', { name: 'land', x: this.x, z: this.z, gain: 0.3 });
    }
  }
  *face(a: number, tol = 0.12): Script { this.turnTo = a; const t0 = this.sim.time; yield () => this.turnTo === null || Math.abs(wrap(a - this.yaw)) < tol || this.sim.time - t0 > 2.5; this.turnTo = null; }
  *faceRobot(): Script { yield* this.face(headingTo(this.x, this.z, this.sim.robot.x, this.sim.robot.z)); this.gaze = 'robot'; }
  *go(x: number, z: number, speed = this.body.walk): Script {
    yield* this.rise();
    this.path = this.sim.world.path(this.x, this.z, x, z, this.body.nav); this.gait = speed; this.stuck = 0;
    if (this.state !== 'following' && this.state !== 'approaching' && this.state !== 'playing' && this.state !== 'exploring' && this.state !== 'stalking') this.state = speed > this.body.trot * 1.1 ? 'running' : 'walking';
    yield () => this.path.length === 0;
  }
  /** Close in on something that may move. */
  *reach(t: () => P2, stop: number, speed: number, limit = 9): Script {
    const t0 = this.sim.time;
    for (;;) {
      const p = t(); if (dist(this.x, this.z, p.x, p.z) <= stop + 0.06 || this.sim.time - t0 > limit) break;
      const d = dist(this.x, this.z, p.x, p.z), k = Math.max(0, 1 - stop / d);
      // stand on our side of the target, or the nearest free spot round it
      let gx = this.x + (p.x - this.x) * k, gz = this.z + (p.z - this.z) * k;
      if (!this.sim.world.isFree(gx, gz, this.body.nav) || !this.sim.world.sees(gx, gz, p.x, p.z, 0.1, soft)) { const q = this.sim.around(p, stop, this); gx = q.x; gz = q.z; }
      const px = p.x, pz = p.z, st = this.sim.time;
      if (dist(this.x, this.z, gx, gz) < 0.07) break;
      const s = this.state; yield* this.rise(); this.state = s;
      this.path = this.sim.world.path(this.x, this.z, gx, gz, this.body.nav); this.gait = speed; this.stuck = 0;
      yield () => { const q = t(); return this.path.length === 0 || (this.sim.time - st > 0.5 && dist(px, pz, q.x, q.z) > 0.25); };
      if (this.path.length === 0) { const q = t(); if (dist(px, pz, q.x, q.z) <= 0.25) break; }
    }
    this.path.length = 0;
  }
  bark(growl = false): void { if (!growl) this.lastBark = this.sim.time; this.sim.bus.emit('bark', { dog: this.id, growl }); }

  // ---- behaviours ------------------------------------------------------
  *sit(hold = 2): Script { yield* this.rise(); this.posture = 'sit'; this.state = 'sitting'; this.sim.bus.emit('dog.pose', { dog: this.id, posture: 'sit' }); yield hold; }
  *lie(hold = 4): Script { yield* this.rise(); this.posture = 'lie'; this.state = 'resting'; this.sim.bus.emit('dog.pose', { dog: this.id, posture: 'lie' }); yield hold; }
  *nap(hold: number, where?: string): Script {
    const w = where ?? (this.sim.rng.chance(0.7) ? this.p.naps[0] : this.sim.rng.pick(this.p.naps));
    const taken = (n: string): boolean => this.sim.dogs.some((d) => d !== this && ((d.perch && d.perch.name === n) || (this.sim.world.layout.points[n] && dist(d.x, d.z, this.sim.world.layout.points[n].x, this.sim.world.layout.points[n].z) < 0.5)));
    const name = [w, ...this.p.naps].find((n) => !taken(n)); const perch = this.sim.world.layout.perches.find((p) => p.name === name), pt = name ? this.sim.world.layout.points[name] : undefined;
    if (perch && this.perch !== perch) {
      yield* this.go(perch.fx, perch.fz, this.body.walk); yield* this.face(headingTo(this.x, this.z, perch.x, perch.z));
      if (dist(this.x, this.z, perch.fx, perch.fz) < 0.5) { this.perch = perch; this.hop = { t: 0, d: 0.5, x0: this.x, z0: this.z, y0: 0, x1: perch.x, z1: perch.z, y1: perch.y }; yield () => !this.hop; yield* this.face(perch.yaw); }
    } else if (pt && !this.perch) { yield* this.go(pt.x, pt.z); yield* this.face(wrap(this.yaw + 2.2)); yield* this.face(pt.yaw); }
    this.posture = 'lie'; this.state = 'resting'; this.gaze = null; this.tail = this.p.species === 'pom' ? 0.6 : 0; yield 1.2;
    this.posture = 'sleep'; this.state = 'sleeping'; this.lid = 1; this.sim.bus.emit('dog.pose', { dog: this.id, posture: 'sleep' });
    yield hold; this.lid = 0;
  }
  *sniff(hold = 1.6): Script { yield* this.rise(); this.state = 'sniffing'; this.posture = 'eat'; this.wag = 0.3; yield hold; this.posture = 'stand'; yield 0.3; }
  *wander(n = 2): Script {
    for (let i = 0; i < n; i++) { const p = this.sim.randomSpot(this); this.state = 'exploring'; yield* this.go(p.x, p.z, this.sim.rng.chance(0.35 * this.p.energy) ? this.body.trot : this.body.walk); if (this.sim.rng.chance(0.7)) yield* this.sniff(this.sim.rng.range(0.8, 2)); else yield 0.6; }
  }
  *comeToRobot(speed = this.body.trot, sit = true): Script {
    this.state = 'approaching'; this.ears = 0.9; this.wag = 0.5 + this.p.affection * 0.5; this.gaze = 'robot';
    yield* this.reach(() => this.sim.robotFront(this), 0.05, speed); yield* this.faceRobot();
    if (sit) yield* this.sit(0.6); this.state = sit ? 'sitting' : 'watching';
  }
  *visit(): Script { this.state = 'approaching'; this.gaze = 'robot'; this.wag = 0.6; yield* this.reach(() => this.sim.robot, this.body.front * 0.9, this.body.walk); yield* this.faceRobot(); this.state = 'watching'; if (this.sim.rng.chance(0.5)) this.tilt = this.sim.rng.chance(0.5) ? 0.35 : -0.35; yield 1.6; this.tilt = 0; if (this.sim.rng.chance(0.4)) yield* this.sit(2.5); }
  *follow(o: Dog, secs: number): Script { const t0 = this.sim.time; this.state = 'following'; while (this.sim.time - t0 < secs) { this.gaze = { dog: o }; if (dist(this.x, this.z, o.x, o.z) > 0.9 * this.scaleGap(o)) yield* this.reach(() => o, 0.7 * this.scaleGap(o), this.body.trot, 3); yield 0.4; } this.gaze = null; }
  private scaleGap(o: Dog): number { return (this.body.radius + o.body.radius) * 2.6; }
  /** Play bow, then a chase if the other dog is up for it. */
  *playWith(o: Dog): Script {
    this.state = 'playing'; this.wag = 1; this.ears = 1; yield* this.reach(() => o, 0.75 * this.scaleGap(o) + 0.2, this.body.trot, 4);
    yield* this.face(headingTo(this.x, this.z, o.x, o.z)); this.posture = 'bow'; this.sim.bus.emit('dog.pose', { dog: this.id, posture: 'bow' }); yield 0.9; this.bark(); this.lastBark = -99; yield 0.5; this.posture = 'stand';
    if (o.auto && !o.asleep && !o.feral) o.do(o.chase(this, 4.5), true);
    for (let i = 0; i < 3; i++) { const p = this.sim.randomSpot(this, 2.6); this.state = 'playing'; yield* this.go(p.x, p.z, this.body.run * 0.8); }
    this.pant = 0.8; yield 1.5; this.pant = 0.3;
  }
  *chase(o: Dog, secs: number): Script { const t0 = this.sim.time; while (this.sim.time - t0 < secs) { this.state = 'playing'; this.wag = 0.9; this.gaze = { dog: o }; yield* this.reach(() => o, this.scaleGap(o), this.body.run * 0.72, 2); yield 0.15; } this.gaze = null; this.pant = 0.8; yield 1.2; this.pant = 0.2; }
  /** A noise at a place: look, run over, bark until hushed (or until bored). */
  *alarm(at: P2, go: P2 | null, limit = 20): Script {
    this.hushed = false; this.barkUntilHush = true; this.lid = 0; this.ears = 1; this.wag = 0; this.state = 'listening'; this.gaze = { x: at.x, y: 0.8, z: at.z }; yield 0.35;
    if (go) yield* this.go(go.x, go.z, this.body.run * 0.7); else yield* this.rise();
    yield* this.face(headingTo(this.x, this.z, at.x, at.z)); this.gaze = { x: at.x, y: 0.8, z: at.z }; this.state = 'barking'; this.tail = 0.9;
    const t0 = this.sim.time;
    while (!this.hushed && this.sim.time - t0 < limit) { const n = this.sim.rng.chance(0.5) ? 2 : 3; for (let i = 0; i < n && !this.hushed; i++) { this.bark(); yield this.p.species === 'pom' ? 0.27 : 0.36; } yield this.sim.rng.range(0.35, 0.75); }
    this.barkUntilHush = false; this.state = 'listening'; this.ears = 0.6; yield* this.faceRobot(); this.tilt = 0.3; yield 0.9; this.tilt = 0;
    yield* this.sit(1); this.state = 'sitting';
  }
  hush(): void { this.hushed = true; }

  *eat(t: Treat): Script {
    this.eating = true; this.ears = 1; this.gaze = { x: t.x, y: 0.02, z: t.z }; this.state = 'listening'; this.snarl = 0;
    yield 0.25; t.by = this.id;
    this.state = 'approaching'; this.wag = 0.7;
    yield* this.reach(() => t, this.body.reach, this.body.trot, 8);
    if (t.gone) { this.eating = false; return; }
    yield* this.face(headingTo(this.x, this.z, t.x, t.z), 0.06);
    // line the muzzle up with the treat before the head goes down
    const d = dist(this.x, this.z, t.x, t.z), k = clamp(d - this.body.reach, -0.12, 0.4); this.nudge = { x: Math.sin(this.yaw) * k, z: Math.cos(this.yaw) * k, t: 0.35 };
    this.state = 'sniffing'; this.posture = 'eat'; yield 0.75;
    this.state = 'eating'; this.mouth = 0.5; this.sim.treats.eaten(t, this.id); this.sim.bus.emit('sound', { name: 'munch', x: this.x, z: this.z }); yield 0.85;
    this.posture = 'stand'; this.mouth = 0.35; yield 0.5; this.mouth = 0; this.wag = 0.9; this.eating = false;
    yield* this.faceRobot(); this.state = 'watching'; yield 0.7;
  }
  private nudge: { x: number; z: number; t: number } | null = null;

  /** Answer a cue. `ok` false plays a believable "not now". */
  *respond(c: Cue, ok: boolean): Script {
    this.ears = 1; this.gaze = 'robot'; this.state = 'listening'; this.snarl = 0; yield* this.rise(); yield 0.2;
    if (!ok) { this.tilt = 0.35; yield 0.9; this.tilt = 0; this.state = 'ignoring'; this.gaze = null; yield* this.face(wrap(this.yaw + (this.sim.rng.chance(0.5) ? 1.3 : -1.3))); this.sim.bus.emit('trick', { dog: this.id, cue: c, ok: false }); yield* this.sniff(1.2); return; }
    yield* this.faceRobot();
    switch (c) {
      case 'sit': case 'good': this.wag = 0.5; yield* this.sit(0.9); break;
      case 'laydown': yield* this.lie(1.1); break;
      case 'spin': { const a = this.yaw; this.spin = this.sim.rng.chance(0.5) ? TAU : -TAU; this.wag = 0.6; this.gaze = null; yield () => this.spin === 0; this.yaw = a; this.gaze = 'robot'; yield 0.2; break; }
      case 'speak': this.bark(); yield 0.4; this.bark(); yield 0.5; this.lastBark = -99; break;
      case 'come': yield* this.comeToRobot(this.body.trot); break;
      case 'quiet': yield* this.sit(0.8); break;
    }
    this.sim.bus.emit('trick', { dog: this.id, cue: c, ok: true });
    this.wag = 0.7; yield () => false; // hold the position until rewarded or redirected
  }
  /** Hostile, for the mansion only: growl, circle, stalk. */
  *menace(centre: () => P2, r: number): Script {
    this.snarl = 1; this.ears = -0.6; this.tail = -0.1; this.wag = 0; this.posture = 'stalk'; this.gaze = 'robot'; let side = this.sim.rng.chance(0.5) ? 1 : -1;
    for (;;) {
      this.state = 'growling'; this.posture = 'stalk'; yield* this.faceRobot(); this.bark(true); yield this.sim.rng.range(0.9, 1.6);
      if (this.sim.rng.chance(0.35)) { this.posture = 'stand'; this.bark(); this.lastBark = this.sim.time; yield 0.4; this.bark(); yield 0.6; this.posture = 'stalk'; }
      const c = centre(), a = Math.atan2(this.x - c.x, this.z - c.z) + side * this.sim.rng.range(0.35, 0.8);
      const q = this.sim.world.nearestFree(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r, this.body.nav); side = this.sim.rng.chance(0.75) ? side : -side;
      this.state = 'stalking'; this.path = this.sim.world.path(this.x, this.z, q.x, q.z, this.body.nav); this.gait = 0.55; yield () => this.path.length === 0;
    }
  }
  tame(): void { if (!this.feral) return; this.feral = false; this.sim.bus.emit('tamed', { dog: this.id }); this.calm(); }
  calm(): void { this.snarl = 0; this.ears = 0.9; this.tail = this.p.species === 'pom' ? 0.9 : 0.45; if (this.posture === 'stalk') this.posture = 'stand'; }

  /** Choose something to do alone: personality, hour and company decide. */
  private *idle(): Script {
    const s = this.sim, R = s.rng, h = (s.clock.now / 60) % 24, late = h > 21 || h < 6 ? 2.2 : h > 12.5 && h < 15.5 ? 1.6 : 1;
    const w: Partial<Record<Idle, number>> = { ...this.p.idles };
    if (this.feral) { w.nap = w.rest = w.play = w.visit = w.drink = w.door = w.stretch = 0; w.stalk = 3; w.pace = 3; w.lurk = 1.5; w.sniff = 0.5; } else { w.stalk = w.lurk = 0; w.nap = (w.nap ?? 0) * late; }
    if (this.lastIdle) w[this.lastIdle] = (w[this.lastIdle] ?? 0) * 0.25;
    const others = s.dogs.filter((d) => d !== this && !d.feral && !d.asleep && d.auto);
    if (!others.length) w.follow = w.play = 0;
    const k = R.weighted(w); this.lastIdle = k; this.gaze = null; this.wag = 0.15 + 0.3 * this.p.affection; this.pant = 0; if (!this.feral) this.calm();
    switch (k) {
      case 'nap': yield* this.nap(R.range(14, 32)); break;
      case 'rest': yield* this.lie(R.range(5, 11)); break;
      case 'wander': yield* this.wander(R.chance(0.5) ? 2 : 3); break;
      case 'sniff': yield* this.sniff(R.range(1, 2.4)); break;
      case 'follow': yield* this.follow(R.pick(others), R.range(4, 8)); break;
      case 'play': yield* this.playWith(R.pick(others)); break;
      case 'visit': yield* this.visit(); break;
      case 'watch': yield* this.rise(); yield* this.faceRobot(); this.state = 'watching'; yield* this.sit(R.range(2, 5)); break;
      case 'shake': yield* this.rise(); s.bus.emit('dog.pose', { dog: this.id, posture: 'shake' }); yield 1.1; break;
      case 'stretch': yield* this.rise(); this.posture = 'bow'; yield 1.4; this.posture = 'stand'; yield 0.4; break;
      case 'door': { const d = s.world.layout.points.door; if (d) { yield* this.go(d.x, d.z); yield* this.face(d.yaw); this.state = 'waiting'; yield* this.sit(R.range(3, 6)); } break; }
      case 'drink': { const b = s.world.layout.points.bowls; if (b) { yield* this.go(b.x, b.z); yield* this.face(b.yaw); this.posture = 'eat'; this.state = 'eating'; this.mouth = 0.3; yield 2.2; this.mouth = 0; this.posture = 'stand'; yield 0.4; } break; }
      case 'pace': { for (let i = 0; i < 3; i++) { const q = s.randomSpot(this, 4); this.state = 'walking'; yield* this.go(q.x, q.z, this.body.walk); } break; }
      case 'stalk': this.do(this.limited(this.menace(() => s.robot, 2.6), R.range(6, 12)), true); return;
      case 'lurk': this.posture = 'stalk'; this.gaze = 'robot'; this.snarl = 0.7; this.state = 'growling'; this.bark(true); yield 3; this.snarl = 0; break;
    }
    yield R.range(0.3, 1.4);
  }
  *limited(g: Script, secs: number): Script { const end = this.sim.time + secs; try { for (const w of g) { if (typeof w === 'number') yield w; else yield () => w() || this.sim.time > end; if (this.sim.time > end) break; } } finally { g.return(); this.calm(); } }

  // ---- per-frame -------------------------------------------------------
  update(dt: number): void {
    this.brain.update(dt);
    if (this.auto && !this.brain.active) this.brain.play(this.idle());
    const B = this.body;
    if (this.hop) {
      const h = this.hop; h.t += dt; const k = Math.min(1, h.t / h.d);
      this.x = lerp(h.x0, h.x1, k); this.z = lerp(h.z0, h.z1, k); this.y = lerp(h.y0, h.y1, k) + 4 * B.hop * k * (1 - k) * (h.y1 > h.y0 ? 1 : 0.55);
      this.v = Math.hypot(h.x1 - h.x0, h.z1 - h.z0) / h.d; if (k >= 1) { this.y = h.y1; this.hop = null; this.v = 0; } return;
    }
    if (this.nudge) { const n = this.nudge, k = Math.min(dt / 0.35, n.t / 0.35); this.x += n.x * k; this.z += n.z * k; n.t -= dt; if (n.t <= 0) this.nudge = null; }
    let goalV = 0, goalW = 0;
    if (this.path.length) {
      const p = this.path[0], last = this.path.length === 1, d = dist(this.x, this.z, p.x, p.z);
      if (d < (last ? 0.045 : 0.16)) { this.path.shift(); }
      else {
        let hx = (p.x - this.x) / d, hz = (p.z - this.z) / d;
        for (const o of this.sim.bodies(this)) { // lean round whoever is in the way
          const ox = o.x - this.x, oz = o.z - this.z, od = Math.hypot(ox, oz), rr = o.r + B.radius + 0.16;
          if (od > rr + 0.5 || od < 1e-3 || d < od * 0.8) continue;
          const ahead = (ox * hx + oz * hz) / od; if (ahead < 0.25) continue;
          const side = Math.sign(hx * oz - hz * ox) || 1, k = clamp(1.4 - (od - rr) * 2, 0, 1.3) * ahead;
          const nx = hx + (hz * side) * k, nz = hz - (hx * side) * k, l = Math.hypot(nx, nz) || 1; hx = nx / l; hz = nz / l;
        }
        const a = wrap(Math.atan2(hx, hz) - this.yaw); goalW = clamp(a * 7, -B.turn, B.turn);
        const slow = last ? Math.sqrt(2 * 2.6 * d) : 9; goalV = Math.min(this.gait, slow) * clamp(1.25 - Math.abs(a) * 1.05, Math.abs(a) > 1.3 ? 0 : 0.12, 1);
      }
      this.stuck += dt;
      if (this.stuck > 0.9) { const m = dist(this.x, this.z, this.lx, this.lz); this.lx = this.x; this.lz = this.z; this.stuck = 0; if (m < 0.05) { this.jams++; if (this.jams > 2 || last) { this.path.length = 0; this.jams = 0; } else { const e = this.path[this.path.length - 1], q = this.sim.world.nearestFree(this.x + this.sim.rng.range(-0.5, 0.5), this.z + this.sim.rng.range(-0.5, 0.5), B.nav); this.path = [q, ...this.sim.world.path(q.x, q.z, e.x, e.z, B.nav)]; } } else this.jams = 0; }
    } else if (this.spin) { const s = Math.sign(this.spin) * Math.min(Math.abs(this.spin), 5.6 * dt); this.spin -= s; if (Math.abs(this.spin) < 1e-4) this.spin = 0; this.yaw = wrap(this.yaw + s); this.w = s / dt; this.v = 0; return; }
    else if (this.turnTo !== null) goalW = clamp(wrap(this.turnTo - this.yaw) * 7, -B.turn * 0.8, B.turn * 0.8);
    this.v = approach(this.v, goalV, (goalV < this.v ? 5 : 2.8) * dt * (this.p.species === 'dobe' ? 1.5 : 1)); this.w = approach(this.w, goalW, 34 * dt);
    this.yaw = wrap(this.yaw + this.w * dt);
    if (this.perch) return;
    this.x += Math.sin(this.yaw) * this.v * dt; this.z += Math.cos(this.yaw) * this.v * dt;
    // body and head stay out of walls, furniture, WIM-Z and each other
    const W = this.sim.world; let q = W.resolve(this.x, this.z, B.radius * 0.8, soft, 0.6); this.x = q.x; this.z = q.z;
    const s = Math.sin(this.yaw) * B.head, c = Math.cos(this.yaw) * B.head;
    if (this.posture !== 'eat') { q = W.resolve(this.x + s, this.z + c, B.headR, soft, 0.6); this.x = q.x - s; this.z = q.z - c; }
    if (this.posture === 'sleep') return;
    for (const o of this.sim.bodies(this)) {
      const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz), need = o.r + B.radius * 0.85; if (d >= need || d < 1e-4) continue;
      const k = Math.min(need - d, dt * 1.2); this.x += (dx / d) * k; this.z += (dz / d) * k;
    }
  }
  private jams = 0;
}
/** things a dog may step on */
export const soft = (tag: string): boolean => tag === 'dogbed';
