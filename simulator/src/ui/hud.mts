import type { Cue, Mode } from '../core/bus.mts';
import { clockText, spanText, t } from '../i18n/index.mts';
import { headingTo, P2, dist, wrap } from '../core/geom.mts';
import type { Hint, Simulation } from '../sim/simulation.mts';
import { Pad, Stick } from './controls.mts';
import { h, icon } from './dom.mts';
export interface HudHost { command(type: string, p?: Record<string, unknown>): { ok: boolean; reason?: string }; pause(): void; toggleView(): void; viewMode(): 'robot' | 'demo'; tap(kind: 'light' | 'medium' | 'success'): void; report(): void; skip(): void }
const MODES: [Mode, string][] = [['manual', 'stick'], ['silent_guardian', 'shield'], ['coach', 'whistle'], ['patrol', 'route']]; const CUES: Cue[] = ['sit', 'laydown', 'spin', 'speak', 'come', 'quiet', 'good'];
export const sceneTitle = (env: string, id: string): string => t(env === 'mansion' && (id === 'remote' || id === 'patrol') ? `s.${id}2` : `s.${id}`);
/** Everything drawn over the camera picture while playing. It reads the simulation and sends commands; it never changes the world itself. */
export class Hud {
  readonly el: HTMLElement; readonly stick: Stick; readonly pad: Pad; private sim: Simulation; private host: HudHost; private offs: (() => void)[] = []; private timers = new Set<number>();
  private clock = h('div.clock'); private goal = h('div.goal.off', { role: 'status', 'aria-live': 'polite' }); private gt = h('span'); private ga = icon('needle', 18); private gp = h('span.pg'); private sub = h('div.sub'); private batt = h('span'); private battE; private treats = h('span'); private treatsE; private toastE = h('div.toast', { role: 'status' }); private notice = h('button.notice'); private dcam;
  private modeB; private modeT = h('span'); private modeI = h('span.ic'); private tray = h('div.tray.modes'); private cues = h('div.tray.cues'); private who = new Map<string | null, HTMLElement>(); private b: Record<string, HTMLElement> = {}; private ff = h('div.ff'); private fft = h('div.t'); private ffs = h('span'); private skipB;
  private cur: unknown = null; private curT = 0; private subT = 0; private last: Record<string, unknown> = {}; private ping: HTMLElement | null = null; private way: P2[] = []; private wayT = 0; private nid: { id: number; action?: string } | null = null; private free: boolean;
  constructor(sim: Simulation, host: HudHost) {
    this.sim = sim; this.host = host; this.free = !sim.guided; const cmd = (c: string, p?: Record<string, unknown>) => () => { host.tap('light'); host.command(c, p); this.touch(); };
    const round = (k: string, ic: string, label: string, f: () => void, cls = ''): HTMLButtonElement => { const e = h('button.round', { 'aria-label': label, title: label, onclick: () => { f(); this.touch(); } }, icon(ic, 22)); if (cls) e.classList.add(cls); this.b[k] = e; return e; };
    const act = (k: string, ic: string, label: string, f: () => void): HTMLButtonElement => { const e = h('button', { class: k, 'aria-label': label, onclick: f }, h('span.c', null, icon(ic, k === 'treat' ? 30 : 25)), h('span', null, label)); this.b[k] = e; return e; };
    this.stick = new Stick((c, p) => { host.command(c, p); }); this.pad = new Pad((dx, dy) => { const s = sim.robot.cfg.camera.step; host.tap('light'); host.command('servo', { pan: sim.robot.panT + dx * s, tilt: sim.robot.tiltT + dy * s }); });
    this.battE = h('span.stat', { 'aria-label': t('battery') }, icon('battery', 21), this.batt); this.treatsE = h('span.stat', { 'aria-label': t('treats') }, icon('treat', 20), this.treats); this.goal.append(this.ga, this.gt, this.gp);
    this.modeB = h('button.modeb', { 'aria-label': t('mode'), 'aria-haspopup': 'menu', onclick: () => { host.tap('light'); this.tray.classList.toggle('on'); this.mark(); } }, this.modeI, this.modeT); this.b.mode = this.modeB;
    for (const [m, ic] of MODES) { const e = h('button', { 'data-mode': m, onclick: () => { host.tap('medium'); this.tray.classList.remove('on'); host.command('set_mode', { mode: m }); this.mark(); } }, icon(ic, 22), t(`mode.${m}`)); this.b[`m.${m}`] = e; this.tray.append(e); }
    if (this.free) { const row = h('div.seg'); for (const [id, n] of [['all', t('all')], ...sim.dogs.map((d) => [d.id, d.p.name])] as [string, string][]) { const e = h('button', { onclick: () => { sim.selected = sim.selected === id ? null : id; } }, n); this.who.set(id, e); row.append(e); } this.cues.append(row); }
    for (const c of CUES) { const e = h('button', { 'data-cue': c, onclick: cmd('force_trick', { trick: c }) }, t(`cue.${c}`)); this.b[`c.${c}`] = e; this.cues.append(e); }
    this.dcam = h('div.dcam', null, h('b', null, t('view.demo')), ' ', t('view.note')); this.skipB = h('button.btn.plain', { style: 'display:none;min-height:36px;color:#fff;text-shadow:0 1px 4px #000', onclick: () => host.skip() }, t('skip'));
    this.notice.addEventListener('click', () => { if (!this.nid) return; const n = this.nid; this.closeNotice(); host.tap('light'); sim.bus.emit('notify.open', n); if (n.action === 'report') host.report(); });
    this.ff.append(this.fft, h('div.s', null, icon('ff', 24), this.ffs));
    this.el = h('div.hud', null,
      h('div.top', null, h('div.tl', null, round('pause', 'pause', t('pause'), () => host.pause()), h('span.simtag', null, t('sim'))), h('div.mid', null, this.clock, this.goal, this.notice, this.sub, this.dcam, this.skipB), h('div.tr', null, this.battE, this.treatsE, round('stop', 'stop', t('stop'), () => { host.tap('medium'); host.command('emergency_stop'); this.stick.release(); }, 'stop'))),
      h('div.left2', null, this.modeB), h('div.rail', null, round('music', 'music', t('music'), () => host.command('audio_toggle')), round('photo', 'camera', t('photo'), () => host.command('take_photo')), round('night', 'moon', t('night'), () => host.command('set_night_mode_override', { mode: sim.robot.night === 'on' ? 'off' : 'on' })), round('view', 'view', t('view'), () => host.toggleView())),
      this.tray, h('div.low', null, this.toastE, this.cues), this.stick.el, this.pad.el,
      h('div.act', null, act('talk', 'mic', t('talk'), cmd('ptt_play')), act('call', 'call', t('call'), cmd('call_dog')), act('treat', 'paw', t('treat'), () => { host.tap('medium'); host.command('dispense_treat'); this.touch(); }), act('center', 'center', t('center'), cmd('servo_center'))));
    const B = sim.bus; this.offs = [
      B.on('notify', (e) => { this.nid = { id: e.id, action: e.action }; this.notice.replaceChildren(icon(e.icon, 26), h('span.w', null, h('b', null, t(e.title, e.p)), h('span.b', null, t(e.body, e.p))), h('time', null, t('n.now'))); this.notice.classList.add('on'); this.el.classList.add('noticed'); host.tap('medium'); if (e.action !== 'locate') this.later(4.5, () => { if (this.nid?.id === e.id) this.closeNotice(); }); }),
      B.on('notify.open', () => this.closeNotice()), B.on('treat.refused', (e) => this.toast(t(`r.${e.reason}`))), B.on('photo', () => this.toast(t('ok.photo'))),
      B.on('cue', (e) => this.toast(e.cue === 'quiet' ? t('ok.quiet') : t('ok.cue', { cue: `@cue.${e.cue}` }))), B.on('trick', (e) => { if (!e.ok) this.toast(t('no.cue', { dog: sim.dog(e.dog)!.p.name })); }), B.on('guardian', (e) => { if (e.stage === 'quiet') this.toast(t('sg.wait')); }),
      B.on('treat.dispensed', () => { this.treatsE.classList.remove('pop'); void this.treatsE.offsetWidth; this.treatsE.classList.add('pop'); }), B.on('objective', () => { this.flash(); host.tap('success'); }), B.on('scene.start', () => this.scene()), B.on('time.jump', (e) => { this.ffs.textContent = spanText(e.to - e.from); this.closeNotice(); this.tray.classList.remove('on'); this.stick.release(); this.pad.release(); }),
      B.on('scene.complete', () => this.closeNotice()), B.on('mode', () => this.mark()),
    ];
    if (sim.guided) this.scene(); else this.say(t('free.hello'), 5);
  }
  /** overlay that must stay visible while the HUD fades out */
  get overlay(): HTMLElement { return this.ff; }
  private later(s: number, f: () => void): void { const id = window.setTimeout(() => { this.timers.delete(id); f(); }, s * 1000); this.timers.add(id); }
  private scene(): void { const g = this.sim.guided; if (!g || g.index < 0) return; const id = g.scenes[g.index].id; this.say(g.index === 0 ? t(`intro.${id}`) : `${sceneTitle(this.sim.env.id, id)}  ·  ${t('step', { n: g.index + 1, m: g.scenes.length })}`, g.index === 0 ? 5 : 3.2); }
  private say(s: string, secs: number): void { this.sub.textContent = s; this.sub.style.opacity = '1'; this.subT = this.sim.time + secs; }
  toast(s: string): void { this.toastE.textContent = s; this.toastE.classList.add('on'); const n = (this.last.toast = ((this.last.toast as number) ?? 0) + 1); this.later(2.6, () => { if (this.last.toast === n) this.toastE.classList.remove('on'); }); }
  private closeNotice(): void { this.notice.classList.remove('on'); this.el.classList.remove('noticed'); this.nid = null; }
  private touch(): void { this.tray.classList.remove('on'); }
  private flash(): void { if (this.goal.classList.contains('off')) return; this.goal.classList.add('done'); this.ga.style.display = 'none'; this.later(0.75, () => { this.goal.classList.remove('done'); if (!this.sim.goal) this.goal.classList.add('off'); }); }
  private set(k: string, v: unknown, f: () => void): void { if (this.last[k] !== v) { this.last[k] = v; f(); } }
  /** ring the control the objective asks for */
  private mark(): void {
    const g = this.sim.goal, open = this.tray.classList.contains('on'), map: Partial<Record<Hint, string>> = { treat: 'treat', call: 'call', talk: 'talk', night: 'night', coach: g?.cue ? `c.${g.cue}` : 'treat', guardian: open ? 'm.silent_guardian' : 'mode', patrol: open ? 'm.patrol' : 'mode' };
    const e = g && map[g.hint] ? this.b[map[g.hint]!] : null; if (e !== this.ping) { this.ping?.classList.remove('ping'); this.ping = e; e?.classList.add('ping'); }
    this.notice.classList.toggle('ping', g?.hint === 'notice'); this.pad.el.classList.toggle('hint', g?.hint === 'pan');
  }
  update(dt: number): void {
    const s = this.sim, r = s.robot, g = s.goal, locked = s.locked; if (!locked) { this.stick.update(dt); this.pad.update(dt); }
    const c = clockText(s.clock.now), txt = `${c.h}:${c.m}${c.ap}`; this.set('clock', txt, () => { const ko = document.documentElement.lang === 'ko', mk = (): (Node | string)[] => (ko ? [h('small', null, c.ap), `${c.h}:${c.m}`] : [`${c.h}:${c.m}`, h('small', null, c.ap)]); this.clock.replaceChildren(...mk()); this.fft.replaceChildren(...mk()); });
    this.set('ff', s.clock.jumping, () => { this.ff.classList.toggle('on', s.clock.jumping); this.el.classList.toggle('hide', s.clock.jumping); });
    this.set('batt', Math.round(r.battery), () => { this.batt.textContent = `${Math.round(r.battery)}%`; this.battE.classList.toggle('low', r.battery < r.cfg.battery.low); }); this.set('treats', r.treats, () => { this.treats.textContent = String(r.treats); });
    this.set('mode', r.mode, () => { this.modeT.textContent = t(`mode.${r.mode}`); const ic = MODES.find((m) => m[0] === r.mode)?.[1] ?? 'stick'; const e = icon(ic, 22); this.modeI.replaceWith(e); this.modeI = e; for (const [m] of MODES) this.b[`m.${m}`].classList.toggle('sel1', m === r.mode); });
    this.set('night', r.night, () => this.b.night.classList.toggle('on', r.night === 'on')); this.set('music', s.music, () => this.b.music.classList.toggle('on', s.music));
    const demo = this.host.viewMode() === 'demo' || !!s.shot; this.set('demo', demo, () => { this.dcam.classList.toggle('on', demo); this.b.view.classList.toggle('on', demo); });
    const coach = r.mode === 'coach' || g?.hint === 'coach'; this.set('coach', coach, () => { this.cues.classList.toggle('on', coach); this.el.classList.toggle('coach', coach); }); for (const [id, e] of this.who) e.classList.toggle('sel1', s.selected === id);
    if (g !== this.cur) { this.cur = g; this.curT = s.time; this.way = []; this.wayT = 0; this.mark(); if (g) { this.gt.textContent = t(g.key, g.p); this.goal.classList.remove('off', 'done'); this.ga.style.display = g.target ? '' : 'none'; } else if (!this.goal.classList.contains('done')) this.goal.classList.add('off'); }
    const age = s.time - this.curT; this.stick.el.classList.toggle('show', g?.hint === 'drive' && !r.moving && !this.stick.active && age > 1 && (age > 7 || r.travel < 0.3));
    const p = g?.progress?.(); this.set('prog', p === undefined ? null : Math.round(p * 3), () => { this.gp.textContent = p === undefined ? '' : `${Math.round(p * 3)}/3`; });
    if (g?.target) this.aim(g.target(), g.hint === 'pan', dt);
    if (this.sub.style.opacity !== '0' && s.time > this.subT) { const hint = g?.hint === 'drive' && r.travel < 0.3 ? (matchMedia('(pointer: fine)').matches ? t('hint.keys') : t('hint.drive')) : g?.hint === 'pan' && age < 9 ? t('hint.pan') : ''; if (hint && g) { if (this.sub.textContent !== hint) this.sub.textContent = hint; } else this.sub.style.opacity = '0'; } else if (g?.hint === 'pan' && age < 9 && s.time > this.subT) this.say(t('hint.pan'), 0.2);
    const stuck = !!g && !!s.guided && g.hint !== 'wait' && age > 25; this.set('stuck', stuck, () => { this.skipB.style.display = stuck ? '' : 'none'; });
  }
  /** Point the needle along a drivable route, not through the walls. */
  private aim(to: P2, look: boolean, dt: number): void {
    const s = this.sim, r = s.robot, l = s.lens(); let q: P2 = to;
    if (!look) { this.wayT -= dt; if (this.wayT <= 0) { this.wayT = 0.5; this.way = s.world.path(r.x, r.z, to.x, to.z, 0.24, false); } while (this.way.length > 1 && dist(r.x, r.z, this.way[0].x, this.way[0].z) < 0.7) this.way.shift(); q = this.way[0] ?? to; }
    const yaw = this.host.viewMode() === 'demo' ? r.yaw : l.yaw, a = wrap(headingTo(l.x, l.z, q.x, q.z) - yaw); this.ga.style.transform = `rotate(${((-a * 180) / Math.PI).toFixed(0)}deg)`;
  }
  dispose(): void { this.offs.forEach((f) => f()); this.timers.forEach((i) => clearTimeout(i)); this.el.remove(); this.ff.remove(); }
}
