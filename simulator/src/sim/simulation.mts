import { ROBOT, RobotConfig } from '../config/robot.mts';
import type { EnvConfig } from '../config/environment.mts';
import { Bus, Cue, Mode, NoticeIcon } from '../core/bus.mts';
import { SimClock } from '../core/clock.mts';
import { clamp, dist, headingTo, P2, wrap } from '../core/geom.mts';
import { Rng } from '../core/rng.mts';
import type { Script } from '../core/script.mts';
import type { Params } from '../i18n/index.mts';
import { Robot } from '../robot/robot.mts';
import { Dog, soft } from './dog.mts';
import { Guardian } from './guardian.mts';
import { Guided } from './guided.mts';
import { History } from './history.mts';
import { Treats } from './treats.mts';
import { Layout, World } from './world.mts';

export type Hint = 'drive' | 'pan' | 'treat' | 'guardian' | 'coach' | 'call' | 'talk' | 'notice' | 'patrol' | 'night' | 'wait' | 'report';
export interface Goal { key: string; p?: Params; hint: Hint; cue?: Cue; target?: () => P2; progress?: () => number; since: number }

const CUES: Cue[] = ['sit', 'laydown', 'spin', 'speak', 'come', 'quiet', 'good'];
/**
 * The whole simulated world with no rendering, audio or DOM in it. The views
 * read it every frame; the app, the HUD and the tests all drive it through
 * command(), which speaks the same messages as a real WIM-Z.
 * It has no network code: nothing here can reach a robot or a server.
 */
export class Simulation {
  readonly bus = new Bus(); readonly world: World; readonly clock: SimClock; readonly robot: Robot; readonly dogs: Dog[]; readonly treats: Treats;
  readonly guardian: Guardian; readonly history: History; readonly rng: Rng; readonly env: EnvConfig;
  guided: Guided | null = null; goal: Goal | null = null;
  time = 0; paused = false; timeFlows = true;
  /** storm 0..1, door 0..1 open, tv on */
  storm = 0; door = 0; doorT = 0; music = false; talking = 0;
  /** dog the next cue is for; 'all' addresses everyone */
  selected: string | null = null;
  /** the daily report sheet is open */
  reportOpen = false;
  /** cinematic framing asked for by a scene; always shown as a demo camera */
  shot: 'finale' | null = null;
  private noticeId = 0; private want: string | null = null; private by: 'user' | 'guardian' = 'user'; private acc = 0; private nextAmbient = 20; private nextBolt = 6; private follow: string | null = null;

  constructor(env: EnvConfig, layout: Layout, o: { guided: boolean; seed?: number; robot?: RobotConfig }) {
    this.env = env; this.rng = new Rng(o.seed ?? 7); this.world = new World(layout);
    this.clock = new SimClock(env.scenes[0].at, env.liveRate); this.robot = new Robot(o.robot ?? ROBOT, this.world, this.bus);
    this.treats = new Treats(this); this.dogs = env.dogs.map((p) => new Dog(p, this));
    const st = layout.points.start; this.robot.place(st.x, st.z, st.yaw); this.storm = env.storm;
    this.guardian = new Guardian(this); this.history = new History(this);
    this.bus.on('treat.landed', (e) => this.assign(e.id));
    this.bus.on('time.jump', (e) => { this.robot.elapse(e.to - e.from); this.history.elapse(e.from, e.to); });
    if (o.guided) { this.guided = new Guided(this, env.scenes); this.guided.start(); } else { this.clock.rate = env.freeRate; env.free(this); }
  }
  dog(id: string): Dog | undefined { return this.dogs.find((d) => d.id === id); }
  get locked(): boolean { return this.robot.locked || this.paused; }

  update(dt: number): void {
    if (this.paused) return;
    dt = Math.min(dt, 0.1); this.acc += dt;
    while (this.acc >= 1 / 60) { this.acc -= 1 / 60; this.step(1 / 60); }
  }
  private step(dt: number): void {
    this.time += dt;
    const jump = this.clock.jumping, m = this.timeFlows || jump ? this.clock.update(dt) : 0;
    if (!jump && m > 0) { this.robot.elapse(m); this.history.tick(m); }
    this.door += clamp(this.doorT - this.door, -dt * 1.6, dt * 1.6); this.talking = Math.max(0, this.talking - dt);
    this.robot.update(dt, this.dogs.filter((d) => !d.perch).map((d) => ({ x: d.x, z: d.z, r: d.body.radius })));
    if (this.robot.dispense > 0) { const was = this.robot.dispense; this.robot.dispense = Math.max(0, was - dt / this.robot.cfg.treat.dropTime); if (was > 0.45 && this.robot.dispense <= 0.45) this.treats.spawn(this.want); }
    for (const d of this.dogs) d.update(dt);
    this.treats.update(dt); this.guardian.update(dt); this.guided?.update(dt);
    if (this.storm > 0.05 && !jump) { this.nextBolt -= dt * this.storm; if (this.nextBolt <= 0) { this.nextBolt = this.rng.range(5, 13); this.bus.emit('lightning', { power: this.rng.range(0.4, 0.9) }); } }
    if (!this.guided) { this.nextAmbient -= dt; if (this.nextAmbient <= 0) { this.nextAmbient = this.rng.range(32, 60); this.env.ambient(this); } }
  }
  jump(to: number, secs: number): boolean { const from = this.clock.now; if (!this.clock.jumpTo(to, secs)) return false; this.bus.emit('time.jump', { from, to }); return true; }

  // ---- commands (same names and payloads as the app's wire protocol) ----
  command(type: string, p: Record<string, unknown> = {}): { ok: boolean; reason?: string } {
    const r = this.robot, no = (reason: string): { ok: boolean; reason: string } => ({ ok: false, reason });
    if (this.paused) return no('paused');
    if (r.locked) { if (type === 'motor') r.motor(0, 0); return no('time_jump'); }
    this.bus.emit('command', { type, payload: p });
    switch (type) {
      case 'motor': if ((p.left || p.right) && r.mode === 'patrol') this.setMode('manual'); r.motor(p.left as number, p.right as number); return { ok: true };
      case 'servo': { const was = r.panT + r.tiltT; r.aim((p.pan as number) ?? r.panT, (p.tilt as number) ?? r.tiltT); if (r.panT + r.tiltT !== was) this.bus.emit('sound', { name: 'servo' }); return { ok: true }; }
      case 'servo_center': case 'center_camera': r.aim(0, 0); this.bus.emit('sound', { name: 'servo' }); return { ok: true };
      case 'emergency_stop': case 'motor_stop': r.halt(); if (r.mode === 'patrol') this.setMode('manual'); return { ok: true };
      case 'dispense_treat': case 'treat': return this.dispense('user');
      case 'call_dog': case 'name_call': this.cue('come', p.dog as string | undefined); return { ok: true };
      case 'force_trick': case 'trick': { const c = String(p.trick ?? p.cue ?? '') as Cue; if (!CUES.includes(c)) return no('unknown_trick'); this.cue(c, p.dog as string | undefined); return { ok: true }; }
      case 'set_mode': { const m = String(p.mode) as Mode; if (!['manual', 'silent_guardian', 'coach', 'idle', 'patrol'].includes(m)) return no('unknown_mode'); this.setMode(m); return { ok: true }; }
      case 'audio': case 'audio_toggle': this.music = type === 'audio' ? true : !this.music; return { ok: true };
      case 'audio_stop': this.music = false; return { ok: true };
      case 'play_voice': { const v = String(p.voice_type ?? ''); if (CUES.includes(v as Cue)) { this.cue(v as Cue, p.dog as string | undefined); return { ok: true }; } if (v === 'treat' || v === 'no') { this.bus.emit('sound', { name: 'voice' }); if (v === 'treat') this.hear(); return { ok: true }; } } // falls through to talking
      case 'ptt_play': this.talking = 3.1; this.bus.emit('sound', { name: 'talk' }); this.hear(); return { ok: true };
      case 'set_night_mode_override': r.night = (['auto', 'on', 'off'] as const).find((m) => m === (p.override ?? p.mode)) ?? 'auto'; return { ok: true };
      case 'take_photo': { const d = this.inView().map((q) => q.p.name); this.bus.emit('sound', { name: 'shutter' }); this.bus.emit('photo', { dogs: d }); return { ok: true }; }
      default: return no('unknown_command');
    }
  }
  setMode(m: Mode): void { if (this.robot.mode === m) return; if (this.robot.mode === 'patrol') this.robot.halt(); this.robot.mode = m; this.guardian.reset(); this.bus.emit('mode', { mode: m }); if (m === 'patrol') this.robot.follow(this.env.patrol.map((n) => this.world.layout.points[n])); }
  dispense(by: 'user' | 'guardian', want: string | null = null): { ok: boolean; reason?: string } {
    const r = this.robot, refuse = (reason: 'empty' | 'barking' | 'busy'): { ok: boolean; reason: string } => { this.bus.emit('treat.refused', { reason }); return { ok: false, reason }; };
    if (r.treats <= 0) return refuse('empty');
    if (r.dispense > 0) return refuse('busy');
    if (this.dogs.some((d) => d.barking && d.barkUntilHush)) return refuse('barking'); // never pay for barking
    r.treats--; r.dispense = 1; this.want = want ?? this.follow; this.by = by;
    this.bus.emit('sound', { name: 'dispense' }); this.bus.emit('treat.dispensed', { left: r.treats, by: this.by }); return { ok: true };
  }
  /** Scenes name the dog the next treat is meant for. */
  rewardTo(id: string | null): void { this.follow = id; }
  private assign(id: number): void {
    const t = this.treats.list.find((q) => q.id === id); if (!t) return;
    const near = (d: Dog): number => dist(d.x, d.z, t.x, t.z) * (d.asleep ? 3 : 1) * (1.5 - d.p.food * 0.6);
    const d = (t.want && this.dog(t.want)) || [...this.dogs].filter((q) => !q.feral && !q.eating && !q.barkUntilHush).sort((a, b) => near(a) - near(b))[0];
    if (!d || d.eating) return; const was = d.auto; d.do(d.eat(t), was); if (d.feral) d.tame();
  }
  /** The closest dog that could be listening. */
  listener(): Dog | undefined { const v = this.inView(); const c = (v.length ? v : this.dogs).filter((d) => !d.eating); return [...c].sort((a, b) => dist(a.x, a.z, this.robot.x, this.robot.z) - dist(b.x, b.z, this.robot.x, this.robot.z))[0]; }
  /** decides whether a dog obeys; scenes override it so the tour always moves on */
  obey: ((d: Dog, c: Cue) => boolean | null) | null = null;
  cue(c: Cue, who?: string): void {
    this.bus.emit('cue', { cue: c, by: 'user' }); this.bus.emit('sound', { name: 'voice' });
    const to = who ?? this.selected; const list = to === 'all' ? this.dogs : who ? [this.dog(who) ?? this.listener()] : [this.selected ? this.dog(this.selected) : this.listener()];
    for (const d of list) { if (!d || d.eating) continue; const ok = this.obey?.(d, c) ?? this.rng.chance(0.45 + d.p.obedience * 0.55); const was = d.auto; if (d.feral && ok) d.tame(); d.do(was ? d.limited(d.respond(c, ok), 6) : d.respond(c, ok), was); }
  }
  /** Someone talks through WIM-Z: awake dogs listen. */
  private hear(): void { for (const d of this.dogs) if (d.auto && !d.asleep && !d.eating && dist(d.x, d.z, this.robot.x, this.robot.z) < 6) d.do(d.visit(), true); }
  notify(icon: NoticeIcon, title: string, body: string, p?: Params, action?: string): number { const id = ++this.noticeId; this.bus.emit('notify', { id, icon, title, body, p, action }); return id; }

  // ---- queries --------------------------------------------------------
  bodies(me: Dog): { x: number; z: number; r: number }[] { const o = this.dogs.filter((d) => d !== me && !d.perch).map((d) => ({ x: d.x, z: d.z, r: d.body.radius })); o.push({ x: this.robot.x, z: this.robot.z, r: 0.21 }); return o; }
  lens(): { x: number; z: number; yaw: number } { const c = this.robot.cfg.camera, y = this.robot.yaw + (this.robot.pan * Math.PI) / 180; return { x: this.robot.x + Math.sin(y) * c.forward, z: this.robot.z + Math.cos(y) * c.forward, yaw: y }; }
  /** Angle from the centre of the picture (rad, + left) and distance, or null when hidden. This is the simulated detector. */
  sight(d: { x: number; z: number; headY?: number }): { angle: number; range: number } | null {
    const l = this.lens(), range = dist(l.x, l.z, d.x, d.z), h = Math.max(0.16, Math.min(0.5, (d.headY ?? 0.2)));
    if (!this.world.sees(l.x, l.z, d.x, d.z, h, (t) => soft(t) || ((d.headY ?? 0) > 0.5 && (t === 'sofa' || t === 'bed')))) return null;
    return { angle: wrap(headingTo(l.x, l.z, d.x, d.z) - l.yaw), range };
  }
  inView(maxDeg = 42, maxRange = 9): Dog[] { return this.dogs.filter((d) => { const s = this.sight(d); return s && Math.abs(s.angle) < (maxDeg * Math.PI) / 180 && s.range < maxRange; }); }
  /** A free, visible place `d` metres away at `deg` left of where the camera points. */
  spot(d: number, deg: number, nav = 0.2, far = 0.5): P2 {
    const l = this.lens(); let best: P2 | null = null, bs = Infinity;
    for (let i = 0; i < 90; i++) {
      const a = ((i % 2 ? 1 : -1) * Math.ceil((i % 30) / 2) * 6 * Math.PI) / 180, k = i < 30 ? 1 : i < 60 ? 0.78 : 1.3, r = d * k, y = l.yaw + (deg * Math.PI) / 180 + a, x = l.x + Math.sin(y) * r, z = l.z + Math.cos(y) * r;
      if (!this.world.isFree(x, z, nav) || !this.world.sees(l.x, l.z, x, z, 0.2, soft) || this.dogs.some((q) => dist(q.x, q.z, x, z) < far)) continue;
      const s = Math.abs(a) + Math.abs(k - 1) * 1.6; if (s < bs) { bs = s; best = { x, z }; }
    }
    return best ?? this.world.nearestFree(l.x + Math.sin(l.yaw) * d, l.z + Math.cos(l.yaw) * d, nav);
  }
  /** Where a dog should stop in front of WIM-Z: inside the picture, clear of the other dogs. */
  robotFront(me: Dog): P2 {
    const r = this.robot, base = r.yaw + clamp((r.pan * Math.PI) / 180, -0.9, 0.9), d = me.body.front + 0.2;
    for (const k of [1, 1.35, 0.8, 1.8]) for (const a of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.4, -2.4, 3.1]) {
      const x = r.x + Math.sin(base + a) * d * k, z = r.z + Math.cos(base + a) * d * k;
      if (this.world.isFree(x, z, me.body.nav) && this.world.sees(r.x, r.z, x, z, 0.15, soft) && !this.dogs.some((o) => o !== me && !o.perch && dist(o.x, o.z, x, z) < me.body.radius + o.body.radius + 0.12)) return { x, z };
    }
    return this.world.nearestFree(r.x, r.z, me.body.nav);
  }
  around(p: P2, r: number, me: Dog): P2 {
    let best: P2 = this.world.nearestFree(p.x, p.z, me.body.nav), bd = Infinity;
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r; if (!this.world.isFree(x, z, me.body.nav) || !this.world.sees(x, z, p.x, p.z, 0.1, soft)) continue; const d = dist(x, z, me.x, me.z); if (d < bd) { bd = d; best = { x, z }; } }
    return best;
  }
  randomSpot(me: Dog, near = 99): P2 {
    const b = this.world.layout.bounds;
    for (let i = 0; i < 60; i++) { const x = this.rng.range(b.x0, b.x1), z = this.rng.range(b.z0, b.z1); if (this.world.isFree(x, z, me.body.nav + 0.05) && dist(x, z, me.x, me.z) < near && dist(x, z, me.x, me.z) > 0.6) return { x, z }; }
    return { x: me.x, z: me.z };
  }

  // ---- scene helpers ---------------------------------------------------
  clearStage(): void { this.treats.clear(); this.goal = null; this.obey = null; this.follow = null; this.selected = null; this.guardian.reset(); for (const d of this.dogs) { d.reset(); d.auto = true; if (!d.feral) d.calm(); } if (this.robot.mode === 'patrol') this.setMode('manual'); }
  /** Show an objective until `done` holds, then mark it complete once. */
  *task(g: Omit<Goal, 'since'>, done: () => boolean): Script { this.goal = { ...g, since: this.time }; const me = this.goal; yield done; if (this.goal === me) this.goal = null; this.bus.emit('objective', { done: true }); this.bus.emit('sound', { name: 'success' }); yield 0.45; }
  once<K extends 'treat.eaten' | 'trick' | 'notify.open' | 'guardian' | 'treat.dispensed' | 'command' | 'mode' | 'photo'>(k: K, test: (e: never) => boolean = () => true): () => boolean { let hit = false; const off = this.bus.on(k, ((e: never) => { if (!hit && test(e)) { hit = true; off(); } }) as never); return () => hit; }
}
