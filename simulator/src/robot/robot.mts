import type { RobotConfig } from '../config/robot.mts';
import type { Bus, Mode } from '../core/bus.mts';
import { approach, clamp, dist, headingTo, P2, wrap } from '../core/geom.mts';
import type { World } from '../sim/world.mts';

/** Kinematic differential-drive WIM-Z: two tracks, a pan/tilt camera, a treat bay and a battery. */
export class Robot {
  x = 0; z = 0; yaw = 0;
  vl = 0; vr = 0; // track speeds, m/s
  private cl = 0; private cr = 0; private since = 9; // commanded -1..1, age of the command
  pan = 0; tilt = 0; panT = 0; tiltT = 0; // degrees; + pan is left, + tilt is up
  battery: number; treats: number; mode: Mode = 'manual';
  docked = false; charging = false; lightsOn = true; night: 'auto' | 'on' | 'off' = 'auto';
  travel = 0; trackL = 0; trackR = 0;
  /** 0..1 while the treat door works */
  dispense = 0;
  locked = false; // input is suspended during time jumps
  private route: P2[] = []; private bumpT = 0;
  readonly cfg: RobotConfig; private world: World; private bus: Bus;
  constructor(cfg: RobotConfig, world: World, bus: Bus) { this.cfg = cfg; this.world = world; this.bus = bus; this.battery = cfg.battery.start; this.treats = cfg.treat.capacity; }

  get speed(): number { return (this.vl + this.vr) / 2; }
  get turn(): number { return clamp((this.vr - this.vl) / this.cfg.trackWidth, -this.cfg.maxTurn, this.cfg.maxTurn); }
  get moving(): boolean { return Math.abs(this.vl) + Math.abs(this.vr) > 0.02; }
  get following(): boolean { return this.route.length > 0; }

  place(x: number, z: number, yaw: number): void { this.x = x; this.z = z; this.yaw = yaw; this.halt(); }
  /** The app's wire command: each track -1..1. */
  motor(left: number, right: number): void {
    const l = Number(left), r = Number(right);
    this.cl = Number.isFinite(l) ? clamp(l, -1, 1) : 0; this.cr = Number.isFinite(r) ? clamp(r, -1, 1) : 0; this.since = 0;
    if (this.cl || this.cr) this.route.length = 0;
  }
  halt(): void { this.cl = this.cr = this.vl = this.vr = 0; this.route.length = 0; }
  aim(pan: number, tilt: number): void { const c = this.cfg.camera; if (Number.isFinite(pan)) this.panT = clamp(pan, -c.panMax, c.panMax); if (Number.isFinite(tilt)) this.tiltT = clamp(tilt, -c.tiltDown, c.tiltUp); }
  /** Drive a planned route (autonomous patrol). */
  follow(points: P2[]): void {
    this.route = []; let a: P2 = this;
    for (const p of points) { const seg = this.world.path(a.x, a.z, p.x, p.z, 0.27, false); this.route.push(...seg); a = seg[seg.length - 1]; }
  }
  /** World position in front of / beside the robot. */
  local(fwd: number, left = 0): P2 { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return { x: this.x + s * fwd + c * left, z: this.z + c * fwd - s * left }; }

  update(dt: number, obstacles: { x: number; z: number; r: number }[]): void {
    const C = this.cfg; this.since += dt; this.bumpT -= dt;
    if (this.locked || this.since > C.watchdog) this.cl = this.cr = 0;
    let l = this.cl, r = this.cr;
    if (this.route.length && !this.locked) {
      const p = this.route[0], d = dist(this.x, this.z, p.x, p.z), a = wrap(headingTo(this.x, this.z, p.x, p.z) - this.yaw);
      if (d < (this.route.length > 1 ? 0.22 : 0.08)) this.route.shift();
      else { const f = Math.abs(a) > 0.55 ? 0 : 0.62 * clamp(d * 2.2, 0.3, 1) * (1 - Math.abs(a)), w = clamp(a * 0.6, -0.26, 0.26); l = f - w; r = f + w; }
      for (const o of obstacles) { const q = this.local(0.38); if (dist(q.x, q.z, o.x, o.z) < o.r + 0.16) { l = Math.min(l, 0); r = Math.min(r, 0); } } // wait for a dog in the way
    }
    // turning in place needs less track speed than driving; scale so full stick is controllable
    const m = C.maxSpeed, mean = (l + r) / 2, diff = (r - l) / 2, lim = (C.maxTurn * C.trackWidth) / 2;
    const tl = mean * m - diff * lim, tr = mean * m + diff * lim;
    const step = (v: number, t: number): number => approach(v, t, (Math.abs(t) < Math.abs(v) || t * v < 0 ? C.brake : C.accel) * dt);
    this.vl = step(this.vl, tl); this.vr = step(this.vr, tr);
    const v = this.speed, w = this.turn, x0 = this.x, z0 = this.z;
    this.yaw = wrap(this.yaw + w * dt);
    this.x += Math.sin(this.yaw) * v * dt; this.z += Math.cos(this.yaw) * v * dt;
    this.trackL += this.vl * dt; this.trackR += this.vr * dt;
    // body = two circles nose and tail; contact can also swing the hull round
    const R = C.width / 2, o = C.length / 2 - R; let hit = false;
    for (let it = 0; it < 2; it++) for (const e of [o, -o]) {
      const px = this.x + Math.sin(this.yaw) * e, pz = this.z + Math.cos(this.yaw) * e;
      let q = this.world.resolve(px, pz, R);
      for (const ob of obstacles) { const d = dist(q.x, q.z, ob.x, ob.z), need = R + ob.r; if (d < need && d > 1e-4) q = { x: q.x + ((q.x - ob.x) / d) * (need - d), z: q.z + ((q.z - ob.z) / d) * (need - d), hit: true }; }
      if (!q.hit) continue;
      hit = true; const dx = q.x - px, dz = q.z - pz;
      this.x += dx; this.z += dz;
      this.yaw = wrap(this.yaw + clamp((dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) * Math.sign(e) * 1.6, -0.03, 0.03));
    }
    const moved = dist(x0, z0, this.x, this.z); this.travel += moved;
    if (hit && Math.abs(v) > 0.05 && moved < Math.abs(v) * dt * 0.55) {
      if (this.bumpT <= 0 && Math.abs(v) > 0.2) { this.bus.emit('bump', { speed: Math.abs(v) }); }
      this.bumpT = 0.6; this.vl *= 0.5; this.vr *= 0.5;
    }
    const s = C.camera.slew * dt; this.pan = approach(this.pan, this.panT, s); this.tilt = approach(this.tilt, this.tiltT, s);
    if (moved > 0) this.battery = Math.max(0, this.battery - moved * C.battery.perMetre);
    this.updateDock();
  }
  private updateDock(): void {
    const d = this.world.layout.points.dock; if (!d) return;
    // the contacts are under the tail, so WIM-Z parks nose-out; either way round counts in the demo
    const on = dist(this.x, this.z, d.x, d.z) < 0.17;
    if (on !== this.docked) { this.docked = on; this.charging = on; this.bus.emit('dock', { on }); }
  }
  /** World hours pass: use or regain charge. */
  elapse(minutes: number): void {
    const b = this.cfg.battery, h = minutes / 60;
    this.battery = clamp(this.battery + (this.charging ? b.chargePerHour : -b.idlePerHour) * h, 0, 100);
  }
}
