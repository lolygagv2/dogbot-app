import type { AnalyticsSink } from '../analytics/analytics.mts';
import type { Audio } from '../audio/audio.mts';
import type { HostBridge } from '../bridge/bridge.mts';
import type { EnvConfig } from '../config/environment.mts';
import { APARTMENT } from '../env/apartment.mts';
import { MANSION } from '../env/mansion.mts';
import { Quality, View } from '../render/view.mts';
import { Companion } from '../sim/companion.mts';
import { Simulation } from '../sim/simulation.mts';
import type { Layout } from '../sim/world.mts';
import { h } from '../ui/dom.mts';
import { Hud } from '../ui/hud.mts';
import { ending, EnvId, loading, menu, message, report } from '../ui/screens.mts';
export const ENVS: Record<EnvId, EnvConfig> = { apartment: APARTMENT, mansion: MANSION };
export interface SessionHost { bridge: HostBridge; audio: Audio; analytics: AnalyticsSink; toSelection(): void; play(e: EnvId, guided: boolean): void; exit: (() => void) | null; cta(): void; prefs: Prefs }
export interface Prefs { sound: boolean; quality: 'auto' | Quality; seed: number; perf: boolean; embed: boolean }
/** One visit to one environment: owns the loop, the view, the HUD and the simulation, and frees all of them. */
export class Session {
  sim!: Simulation; view: View | null = null; hud: Hud | null = null; readonly el = h('div.fill.play'); private canvas = h('canvas.view'); private lost = false; private lostAt = -1e9; private sheet: HTMLElement | null = null; private endEl: HTMLElement | null = null; private raf = 0; private last = 0; private gone = false; private hidden = false; private layout!: Layout; private host: SessionHost; readonly id: EnvId; private guided: boolean; private keys = new Set<string>(); private offs: (() => void)[] = []; private perfEl: HTMLElement | null = null; private perfT = 0; private t0 = 0; private debt = 0; ready = false; timeScale = 1; private companion: Companion | null = null;
  constructor(id: EnvId, guided: boolean, host: SessionHost) { this.id = id; this.guided = guided; this.host = host; this.el.classList.toggle('embed', host.prefs.embed); }
  async start(): Promise<void> {
    const L = loading(this.id, () => this.host.toSelection()); this.el.append(this.canvas, L.el); const t0 = performance.now();
    try {
      const base = new URL('./', document.baseURI).href; this.layout = (await (await fetch(`${base}assets/${this.id}.layout.json`)).json()) as Layout; if (this.gone) return;
if (!(await this.open(base, L.step))) return; this.begin(this.guided); this.sim.paused = false; L.step(0.96); await this.view!.warm(); if (this.gone) return; L.step(1);
    } catch (e) { if (this.gone) return; console.error(e); this.fail(String(e)); return; }
    this.host.analytics.track({ name: 'load', env: this.id, ms: Math.round(performance.now() - t0) });
    const on = (o: EventTarget, n: string, f: (e: never) => void): void => { o.addEventListener(n, f as EventListener); this.offs.push(() => o.removeEventListener(n, f as EventListener)); };
    on(window, 'resize', () => this.size()); on(document, 'visibilitychange', () => this.setHidden(document.hidden)); on(window, 'blur', () => { this.keys.clear(); this.hud?.stick.release(); this.hud?.stick.keys(0, 0); });
    on(window, 'keydown', (e: KeyboardEvent) => this.key(e, true)); on(window, 'keyup', (e: KeyboardEvent) => this.key(e, false)); 
    L.done(); this.ready = true; this.last = performance.now(); this.loop(this.last);
  }
  /** Renderer and assets on the current canvas. False when the visit ended meanwhile. */
  private async open(base: string, step: (k: number) => void): Promise<boolean> {
    const c = this.canvas, v = (this.view = new View(c, base, this.layout, ENVS[this.id])); v.quality = this.pick(); v.adaptive = this.host.prefs.quality === 'auto';
    c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.gone || this.canvas !== c || !this.ready) return; this.ready = false; cancelAnimationFrame(this.raf); if (this.hidden) this.lost = true; else void this.revive(); });
    await v.load((k) => step(k * 0.9)); if (this.gone) { v.dispose(); this.view = null; return false; } v.setQuality(v.quality); this.size(); return true;
  }
  /** Phones take the graphics away from apps in the background. The world does not depend on it: keep it, and build a new picture. */
  private async revive(): Promise<void> {
    this.lost = false; const now = performance.now(); if (now - this.lostAt < 20000) { this.fail('context_lost'); return; } this.lostAt = now;
    const mode = this.view?.mode ?? 'robot', L = loading(this.id, () => this.host.toSelection()); this.hud?.stick.release(); this.sim.robot.halt(); this.el.append(L.el); try { this.view?.dispose(); } catch { /* its context is gone */ } this.view = null; const c = h('canvas.view'); this.canvas.replaceWith(c); this.canvas = c;
    try { if (!(await this.open(new URL('./', document.baseURI).href, L.step))) return; this.view!.mode = mode; this.view!.attach(this.sim); await this.view!.warm(); if (this.gone) return; } catch (e) { if (!this.gone) { console.error(e); this.fail(String(e)); } return; }
    L.done(); this.ready = true; if (!this.hidden) { this.last = performance.now(); this.loop(this.last); }
  }
  private pick(): Quality { const q = this.host.prefs.quality; if (q !== 'auto') return q; const n = navigator as Navigator & { deviceMemory?: number }, touch = matchMedia('(pointer: coarse)').matches; if (!touch) return 'high'; return (n.deviceMemory ?? 6) <= 3 || (n.hardwareConcurrency ?? 6) <= 4 ? 'low' : 'medium'; }
  private fail(where: string): void { cancelAnimationFrame(this.raf); this.ready = false; this.host.audio.detach(); this.host.analytics.track({ name: 'error', where }); this.host.bridge.send({ t: 'error', where: 'session', message: where.slice(0, 200) }); this.el.append(message(() => this.host.play(this.id, this.guided), () => this.host.toSelection())); }
  /** (Re)start the world in this environment without reloading any asset. */
  private begin(guided: boolean, from?: Simulation): void {
    this.hud?.dispose(); this.sheet?.remove(); this.sheet = null; this.endEl?.remove(); this.endEl = null; this.host.bridge.detach(); if (this.sim) { this.sim.guided?.dispose(); this.sim.bus.clear(); } this.guided = guided;
    const s = (this.sim = new Simulation(ENVS[this.id], this.layout, { guided, seed: this.host.prefs.seed }));
    if (from) { const a = from.robot, b = s.robot; if (!a.docked) b.place(a.x, a.z, a.yaw); b.battery = Math.max(35, a.battery); b.treats = a.treats > 3 ? a.treats : b.treats; if (from.guided?.phase === 'done') for (const d of s.dogs) if (d.feral) d.tame(); }
    this.companion = this.host.prefs.embed ? new Companion(s) : null; this.view!.mode = 'robot'; this.view!.attach(s); this.host.audio.attach(s); this.host.bridge.attach(s, guided ? 'guided' : 'free'); this.t0 = performance.now(); const A = this.host.analytics; A.track({ name: 'demo_start', env: this.id, mode: guided ? 'guided' : 'free' }); let st = 0, skips = 0;
    s.bus.on('scene.start', () => { st = s.time; }); s.bus.on('scene.complete', (e) => { const sk = s.guided?.skipped ?? 0; A.track({ name: 'scene_complete', env: this.id, scene: e.id, seconds: Math.round(s.time - st), skipped: sk > skips }); skips = sk; });
    s.bus.on('demo.finished', (e) => { A.track({ name: 'demo_finish', env: this.id, seconds: Math.round(s.time), skipped: e.skipped }); this.finish(); });
    this.hud = new Hud(s, { command: (c, p) => s.command(c, p), pause: () => this.openMenu(), toggleView: () => { const v = this.view!; v.mode = v.mode === 'robot' ? 'demo' : 'robot'; }, viewMode: () => this.view?.mode ?? 'robot', tap: (k) => this.host.bridge.send({ t: 'haptic', kind: k }), report: () => this.openReport(), skip: () => s.guided?.skip() });
    this.canvas.after(this.hud.el, this.hud.overlay); if (this.host.prefs.perf) { this.perfEl ??= h('div.perf'); this.hud.el.append(this.perfEl); }
  }
  private show(p: HTMLElement): void { this.sheet?.remove(); const e = (this.sheet = h('div.sheet', null, p)); this.el.append(e); requestAnimationFrame(() => e.classList.add('on')); (p.querySelector('button.solid') as HTMLElement | null)?.focus({ preventScroll: true }); }
  private closeSheet(): void { const e = this.sheet; if (!e) return; this.sheet = null; e.classList.remove('on'); setTimeout(() => e.remove(), 280); }
  openMenu(): void {
    if (!this.ready || this.sim.paused || this.endEl) return; const s = this.sim, P = this.host.prefs, v = this.view!; s.paused = true; this.hud?.stick.release(); this.host.audio.suspend(); const go = (f: () => void) => () => { this.resume(); f(); };
    this.show(menu({ guided: !!s.guided && s.guided.phase !== 'done', finished: s.guided?.phase === 'done', sound: P.sound, time: s.timeFlows, quality: P.quality, night: this.id === 'mansion', resume: () => this.resume(), skip: go(() => s.guided?.skip()), restart: go(() => this.begin(this.guided)), free: go(() => this.begin(false, s)), guide: go(() => this.begin(true)), env: () => this.host.toSelection(), exit: this.host.exit, report: go(() => this.openReport()),
      setSound: (q) => { P.sound = q; this.host.audio.setEnabled(q); }, setTime: (q) => { s.timeFlows = q; }, setQuality: (q) => { P.quality = q as Prefs['quality']; v.adaptive = q === 'auto'; v.setQuality(q === 'auto' ? this.pick() : (q as Quality)); } }));
  }
  resume(): void { if (!this.sim?.paused) return; this.sim.paused = false; this.closeSheet(); this.host.audio.resume(); this.last = performance.now(); }
  openReport(): void { const s = this.sim; s.reportOpen = true; s.bus.emit('sound', { name: 'page' }); this.show(report(s.history.report(), this.id === 'mansion', () => { s.reportOpen = false; this.closeSheet(); })); }
  private finish(): void { const s = this.sim; this.hud?.el.classList.add('hide'); const e = (this.endEl = ending(this.id, s.history.report(), { cta: () => this.host.cta(), free: () => this.begin(false, s), other: () => this.host.play(this.id === 'mansion' ? 'apartment' : 'mansion', true), again: () => this.begin(true) })); this.el.append(e); requestAnimationFrame(() => e.classList.add('on')); }
  /** Android back: close what is open, else pause. Returns false when there is nothing to close. */
  back(): void { if (this.sheet && this.sim.paused) this.resume(); else if (this.sheet) (this.sheet.querySelector('[data-done]') as HTMLElement | null)?.click(); else if (this.ready && !this.endEl) this.openMenu(); else this.host.toSelection(); }
  setHidden(v: boolean): void { if (v === this.hidden) return; this.hidden = v; if (v) { cancelAnimationFrame(this.raf); this.hud?.stick.release(); this.sim?.robot.halt(); this.host.audio.suspend(); } else if (this.lost) { this.host.audio.resume(); void this.revive(); } else if (this.ready) { this.host.audio.resume(); this.last = performance.now(); this.loop(this.last); } }
  private size(): void { const r = this.canvas.getBoundingClientRect(); this.view?.resize(Math.max(1, Math.round(r.width || innerWidth)), Math.max(1, Math.round(r.height || innerHeight))); }
  private loop = (now: number): void => {
    if (this.gone || this.hidden || !this.ready) return; this.raf = requestAnimationFrame(this.loop); const ms = now - this.last; if (ms < (this.companion ? 30 : 14)) return; this.last = now; const v = this.view!, s = this.sim; // 120 Hz screens still run the world at 60
    let dt = Math.min(0.1, ms / 1000) * this.timeScale; if (this.timeScale !== 1) { dt += this.debt; while (dt > 0.1) { s.update(0.1); dt -= 0.1; } this.debt = 0; } const r = s.reportOpen && !this.sheet; this.companion?.update(dt); s.update(dt); if (r || (s.reportOpen && !this.sheet)) this.openReport();
    v.update(s.paused ? 0 : Math.min(0.1, dt)); this.hud?.update(ms / 1000); this.host.audio.update(dt); this.host.bridge.update(dt); v.render(ms);
    if (this.perfEl && (this.perfT -= dt) < 0) { this.perfT = 1; const p = v.perf(); this.perfEl.textContent = `${p.fps} fps  ${p.ms} ms  x${p.scale} ${p.quality}\n${p.calls} draws  ${(p.triangles / 1000).toFixed(0)}k tris\n${p.textureMB} MB tex  load ${(p.loadMs / 1000).toFixed(1)} s`; }
  };
  private key(e: KeyboardEvent, down: boolean): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key.toLowerCase(); if (down) this.keys.add(k); else this.keys.delete(k); const K = this.keys, H = this.hud; if (!H) return;
    H.stick.keys((K.has('d') ? 1 : 0) - (K.has('a') ? 1 : 0), (K.has('w') ? 1 : 0) - (K.has('s') ? 1 : 0)); const arrow = ({ arrowup: 'u', arrowdown: 'd', arrowleft: 'l', arrowright: 'r' } as Record<string, string>)[k]; if (arrow && !this.sheet) { if (down) H.pad.press(arrow); else H.pad.lift(arrow); e.preventDefault(); return; }
    if (!down || e.repeat) return; if (k === 'escape' || k === 'p') { this.back(); return; } if (this.sheet || this.endEl) return; const s = this.sim;
    if (k === 't') s.command('dispense_treat'); else if (k === 'c') s.command('call_dog'); else if (k === 'x') s.command('servo_center'); else if (k === ' ') { s.command('ptt_play'); e.preventDefault(); } else if (k === 'v') this.view!.mode = this.view!.mode === 'robot' ? 'demo' : 'robot'; else if (k === 'n') s.command('set_night_mode_override', { mode: s.robot.night === 'on' ? 'off' : 'on' });
    else if (k >= '1' && k <= '7') s.command('force_trick', { trick: ['sit', 'laydown', 'spin', 'speak', 'come', 'quiet', 'good'][Number(k) - 1] });
  }
  dispose(): void {
    if (this.gone) return; this.gone = true; this.ready = false; cancelAnimationFrame(this.raf); this.offs.forEach((f) => f()); if (this.sim) this.host.analytics.track({ name: 'demo_exit', env: this.id, scene: this.sim.guided ? this.sim.guided.scenes[this.sim.guided.index]?.id ?? null : null }); void this.t0;
    this.hud?.dispose(); this.host.audio.detach(); this.host.bridge.detach(); this.sim?.guided?.dispose(); this.sim?.bus.clear(); this.view?.dispose(); this.view = null; this.el.remove();
  }
}
