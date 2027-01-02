import type { Simulation } from '../sim/simulation.mts';
/**
 * Messages between the simulator page and the app that hosts it. The app side
 * is a WebView JavaScript channel named WimzBridge; on a website there is no
 * channel and every send is a no-op. Commands use the same names and payloads
 * as the app's robot protocol.
 */
export type ToHost =
  | { t: 'ready' } | { t: 'session'; env: string | null; mode: 'guided' | 'free' | null } | { t: 'state'; state: RobotState } | { t: 'event'; name: string; data: unknown }
  | { t: 'ack'; id: string; ok: boolean; reason?: string } | { t: 'exit' } | { t: 'cta' } | { t: 'haptic'; kind: 'light' | 'medium' | 'success' } | { t: 'analytics'; event: unknown } | { t: 'error'; where: string; message: string };
export type FromHost = { t: 'command'; id?: string; type: string; payload?: Record<string, unknown> } | { t: 'lifecycle'; state: 'paused' | 'resumed' } | { t: 'back' } | { t: 'locale'; locale: string } | { t: 'sound'; on: boolean } | { t: 'insets'; top: number; right: number; bottom: number; left: number };
export interface RobotState { simulated: true; battery: number; charging: boolean; treats_remaining: number; treats_capacity: number; mode: string; pan: number; tilt: number; speed: number; night_vision: boolean; music: boolean; dogs_in_view: string[]; behavior: string | null; world_minutes: number; guided_scene: string | null }
interface Channel { postMessage(s: string): void }
/** Simulation events that the app's own code understands. */
const FORWARD = new Set(['bark', 'treat.dispensed', 'treat.eaten', 'treat.refused', 'notify', 'mode', 'dock', 'trick', 'guardian', 'scene.start', 'scene.complete', 'demo.finished', 'time.jump', 'time.arrived', 'photo']);
export class HostBridge {
  onMessage: ((m: FromHost) => void) | null = null; private ch: Channel | undefined; private off: (() => void) | null = null; private sim: Simulation | null = null; private t = 0; private last = '';
  constructor() { const g = globalThis as unknown as { WimzBridge?: Channel; wimzHost?: (s: unknown) => void }; this.ch = g.WimzBridge; g.wimzHost = (s) => this.receive(s); }
  get hosted(): boolean { return !!this.ch; }
  send(m: ToHost): void { try { this.ch?.postMessage(JSON.stringify(m)); } catch { /* the host went away */ } }
  receive(s: unknown): void {
    let m: FromHost; try { m = (typeof s === 'string' ? JSON.parse(s) : s) as FromHost; } catch { return; }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    if (m.t === 'command') { const r = typeof m.type !== 'string' ? { ok: false, reason: 'bad_message' } : this.sim ? this.sim.command(m.type, m.payload && typeof m.payload === 'object' ? m.payload : {}) : { ok: false, reason: 'not_running' }; if (m.id) this.send({ t: 'ack', id: m.id, ...r }); this.t = 0; return; }
    this.onMessage?.(m);
  }
  attach(sim: Simulation, mode: 'guided' | 'free'): void { this.detach(); this.sim = sim; this.off = sim.bus.onAny((k, e) => { if (FORWARD.has(k)) this.send({ t: 'event', name: k, data: e }); }); this.send({ t: 'session', env: sim.env.id, mode }); this.t = 0; this.last = ''; }
  detach(): void { this.off?.(); this.off = null; if (this.sim) { this.sim = null; this.send({ t: 'session', env: null, mode: null }); } }
  update(dt: number): void {
    if (!this.sim || !this.ch || (this.t -= dt) > 0) return; this.t = 0.5; const state = robotState(this.sim), s = JSON.stringify(state); if (s !== this.last) { this.last = s; this.send({ t: 'state', state }); }
  }
}
export function robotState(s: Simulation): RobotState {
  const r = s.robot, view = s.inView(), near = [...view].sort((a, b) => Math.hypot(a.x - r.x, a.z - r.z) - Math.hypot(b.x - r.x, b.z - r.z))[0]; return { simulated: true, battery: Math.round(r.battery), charging: r.charging, treats_remaining: r.treats, treats_capacity: r.cfg.treat.capacity, mode: r.mode, pan: Math.round(r.pan), tilt: Math.round(r.tilt), speed: +r.speed.toFixed(2), night_vision: r.night === 'on', music: s.music, dogs_in_view: view.map((d) => d.p.name), behavior: near ? (near.barking ? 'barking' : ({ sit: 'sitting', lie: 'lying', sleep: 'lying' } as Record<string, string>)[near.posture] ?? 'standing') : null, world_minutes: Math.floor(s.clock.now), guided_scene: s.guided ? s.guided.scenes[s.guided.index]?.id ?? null : null };
}
