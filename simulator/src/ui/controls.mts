import { clamp } from '../core/geom.mts';
import { t } from '../i18n/index.mts';
import { h, icon } from './dom.mts';
type Cmd = (type: string, p?: Record<string, unknown>) => void;
/** Same feel as the app's Drive screen: 10% dead zone, arcade mix, a command every 50 ms. */
export const mix = (x: number, y: number): { left: number; right: number } => { const m = Math.hypot(x, y); if (m < 0.1) return { left: 0, right: 0 }; const k = Math.min(1, (m - 0.1) / 0.9) / m; return { left: clamp((y + x) * k, -1, 1), right: clamp((y - x) * k, -1, 1) }; };
export class Stick {
  readonly el: HTMLElement; private knob = h('i.knob'); private id: number | null = null; private x = 0; private y = 0; private kx = 0; private ky = 0; private acc = 0; private live = false; private cmd: Cmd;
  constructor(cmd: Cmd) {
    this.cmd = cmd; this.el = h('div.stick', { role: 'application', 'aria-label': t('drive') }, h('span.lab', null, t('drive')), this.knob, h('i.ghost')); const el = this.el;
    el.addEventListener('pointerdown', (e) => { if (this.id !== null) return; this.id = e.pointerId; try { el.setPointerCapture(e.pointerId); } catch { /* synthetic */ } this.move(e); e.preventDefault(); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === this.id) this.move(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(n, (e) => { if (e.pointerId === this.id) this.release(); });
  }
  private move(e: PointerEvent): void { const r = this.el.getBoundingClientRect(), R = r.width / 2 - 18; let x = (e.clientX - r.left - r.width / 2) / R, y = -(e.clientY - r.top - r.height / 2) / R; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } this.x = x; this.y = y; }
  release(): void { this.id = null; this.x = this.y = 0; }
  keys(x: number, y: number): void { this.kx = x; this.ky = y; }
  get active(): boolean { return Math.hypot(this.x + this.kx, this.y + this.ky) > 0.1; }
  update(dt: number): void {
    const x = clamp(this.x + this.kx, -1, 1), y = clamp(this.y + this.ky, -1, 1), on = this.active; this.knob.style.transform = `translate(${(x * 42).toFixed(1)}px,${(-y * 42).toFixed(1)}px)`; this.el.classList.toggle('live', on);
    this.acc += dt; if (this.acc < 0.05 && on === this.live) return; this.acc = 0;
    if (on) this.cmd('motor', mix(x, y)); else if (this.live) this.cmd('motor', { left: 0, right: 0 }); this.live = on;
  }
}
/** Camera D-pad: one step per tap, repeats while held. Positive pan is left, as on the robot. */
export class Pad {
  readonly el: HTMLElement; private held = new Map<string, number>(); private btn: Record<string, HTMLElement> = {}; private step: (dx: number, dy: number) => void;
  constructor(step: (dx: number, dy: number) => void) {
    this.step = step; this.el = h('div.pad', { role: 'group', 'aria-label': t('camera') }, h('span.lab', null, t('camera')));
    for (const [k, n] of [['u', 'up'], ['d', 'down'], ['l', 'left'], ['r', 'right']]) { const b = h('button', { class: k, 'aria-label': `${t('camera')} ${n}` }, icon(n)); this.btn[k] = b; b.addEventListener('pointerdown', (e) => { this.press(k); e.preventDefault(); }); for (const q of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(q, () => this.lift(k)); b.addEventListener('click', (e) => { if (e.detail === 0) { this.press(k); this.lift(k); } }); this.el.append(b); }
  }
  press(k: string): void { if (this.held.has(k)) return; this.held.set(k, 0.34); this.btn[k].classList.add('dn'); this.fire(k); }
  lift(k: string): void { this.held.delete(k); this.btn[k].classList.remove('dn'); }
  release(): void { for (const k of [...this.held.keys()]) this.lift(k); }
  private fire(k: string): void { this.step(k === 'l' ? 1 : k === 'r' ? -1 : 0, k === 'u' ? 1 : k === 'd' ? -1 : 0); }
  update(dt: number): void { for (const [k, v] of this.held) { if (v - dt <= 0) { this.fire(k); this.held.set(k, 0.11); } else this.held.set(k, v - dt); } }
}
