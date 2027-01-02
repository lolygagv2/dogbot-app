import type { Sound } from '../core/bus.mts';
import { clamp } from '../core/geom.mts';
import type { Simulation } from '../sim/simulation.mts';
import { soft } from '../sim/dog.mts';
/**
 * Every sound is synthesised here, so there are no recordings to license and
 * nothing to download. No microphone is ever requested.
 */
export class Audio {
  ctx: AudioContext | null = null; private out!: GainNode; private room!: ConvolverNode; private wet!: GainNode; private nbuf!: AudioBuffer; private brown!: AudioBuffer; enabled = true;
  private motor: { o: OscillatorNode; o2: OscillatorNode; g: GainNode; n: AudioBufferSourceNode; ng: GainNode } | null = null; private loops: { rain?: GainNode; wind?: GainNode; night?: GainNode; day?: GainNode; music?: GainNode } = {}; private loopSrc: AudioScheduledSourceNode[] = []; private musicT = 0; private sim: Simulation | null = null; private offs: (() => void)[] = []; private step = 0;
  /** Browsers only allow sound after a touch; call from a pointer handler. */
  unlock(make?: () => AudioContext): void {
    if (this.ctx) { if (this.ctx.state === 'suspended' && this.enabled) void this.ctx.resume(); return; }
    try { this.ctx = make ? make() : new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.ctx; this.out = c.createGain(); this.out.gain.value = this.enabled ? 0.9 : 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.attack.value = 0.003; lim.release.value = 0.2; this.out.connect(lim).connect(c.destination);
    const len = c.sampleRate * 2; this.nbuf = c.createBuffer(1, len, c.sampleRate); this.brown = c.createBuffer(1, len, c.sampleRate); const a = this.nbuf.getChannelData(0), b = this.brown.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { a[i] = Math.random() * 2 - 1; l = (l + 0.02 * a[i]) / 1.02; b[i] = l * 3.5; }
    this.room = c.createConvolver(); this.wet = c.createGain(); this.wet.gain.value = 0.18; this.room.connect(this.wet).connect(this.out); this.reverb(0.5); if (this.sim) this.begin();
  }
  private reverb(sec: number): void { const c = this.ctx!, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.6; } this.room.buffer = b; }
  setEnabled(v: boolean): void { this.enabled = v; if (this.ctx) this.out.gain.setTargetAtTime(v ? 0.9 : 0, this.ctx.currentTime, 0.05); }
  suspend(): void { void this.ctx?.suspend(); } resume(): void { if (this.enabled) void this.ctx?.resume(); }
  attach(s: Simulation): void {
    this.detach(); this.sim = s; const B = s.bus;
    this.offs = [
      B.on('bark', (e) => { const d = s.dog(e.dog); if (!d) return; const v = d.p.voice, p = { x: d.x, z: d.z }; if (e.growl) this.growl(v.pitch, v.rough, p); else this.bark(v.pitch, v.rough, d.p.species === 'dobe', p); }),
      B.on('sound', (e) => this.play(e.name, e.x === undefined ? undefined : { x: e.x, z: e.z! }, e.gain ?? 1)), B.on('lightning', (e) => this.thunder(e.power)), B.on('bump', (e) => this.thud(0.3 + e.speed * 0.4)), B.on('notify', () => this.ping()),
    ];
    if (this.ctx) this.begin();
  }
  detach(): void { this.offs.forEach((f) => f()); this.offs = []; for (const q of this.loopSrc) { try { q.stop(); } catch { /* not started */ } q.disconnect(); } this.loopSrc = []; this.loops = {}; this.motor = null; this.sim = null; }
  private begin(): void {
    const c = this.ctx!, big = this.sim!.env.id === 'mansion'; this.reverb(big ? 2.4 : 0.45); this.wet.gain.value = big ? 0.42 : 0.14;
    const loop = (buf: AudioBuffer, type: BiquadFilterType, f: number, q = 0.6): GainNode => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const bq = c.createBiquadFilter(); bq.type = type; bq.frequency.value = f; bq.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(bq).connect(g).connect(this.out); s.start(); this.loopSrc.push(s); return g; };
    if (big) { this.loops.rain = loop(this.nbuf, 'bandpass', 2600, 0.35); this.loops.wind = loop(this.brown, 'bandpass', 320, 1.6); } else { this.loops.day = loop(this.brown, 'lowpass', 420); }
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'triangle'; lp.type = 'lowpass'; lp.frequency.value = 700; g.gain.value = 0; o.connect(lp); o2.connect(lp); lp.connect(g).connect(this.out); o.start(); o2.start();
    const n = c.createBufferSource(); n.buffer = this.nbuf; n.loop = true; const nb = c.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 1500; nb.Q.value = 0.8; const ng = c.createGain(); ng.gain.value = 0; n.connect(nb).connect(ng).connect(this.out); n.start(); this.motor = { o, o2, g, n, ng }; this.loopSrc.push(o, o2, n);
    const m = c.createGain(); m.gain.value = 0; m.connect(this.out); m.connect(this.room); this.loops.music = m;
  }
  update(dt: number): void {
    const c = this.ctx, s = this.sim; if (!c || !s || c.state !== 'running') return; const t = c.currentTime, r = s.robot, v = Math.max(Math.abs(r.vl), Math.abs(r.vr)), k = clamp(v / 0.7, 0, 1);
    if (this.motor) { this.motor.o.frequency.setTargetAtTime(46 + k * 92, t, 0.05); this.motor.o2.frequency.setTargetAtTime(184 + k * 372, t, 0.05); this.motor.g.gain.setTargetAtTime(k > 0.02 ? 0.018 + k * 0.03 : 0, t, 0.06); this.motor.ng.gain.setTargetAtTime(k * 0.012, t, 0.06); }
    const L = this.loops, st = s.storm, J = s.clock.jumping ? 0.5 : 1; L.rain?.gain.setTargetAtTime(0.045 * st * J, t, 0.4); L.wind?.gain.setTargetAtTime((0.10 + 0.06 * Math.sin(s.time * 0.4) * Math.sin(s.time * 0.17)) * (0.25 + st * 0.75) * J, t, 0.5); L.day?.gain.setTargetAtTime(0.02, t, 0.8);
    L.music?.gain.setTargetAtTime(s.music ? 0.16 : 0, t, 0.6); if (s.music) { this.musicT -= dt; if (this.musicT <= 0) { this.musicT = 1.9; this.chord(); } }
    this.step -= dt * s.dogs.reduce((a, d) => a + (d.moving && !d.perch ? d.v : 0), 0); if (this.step < 0) { const d = s.dogs.find((q) => q.moving && !q.perch); if (d) { this.step = d.p.species === 'dobe' ? 0.34 : 0.15; this.click(d, d.p.species === 'dobe' ? 1500 : 2900); } }
  }
  /** pan, distance and muffling for a place in the world */
  private at(p: { x: number; z: number } | undefined, gain: number): { n: AudioNode; g: number } {
    const c = this.ctx!, g = c.createGain(); if (!p || !this.sim) { g.gain.value = gain; g.connect(this.out); return { n: g, g: gain }; }
    const l = this.sim.lens(), dx = p.x - l.x, dz = p.z - l.z, d = Math.hypot(dx, dz), a = Math.atan2(dx, dz) - l.yaw, blocked = !this.sim.world.sees(l.x, l.z, p.x, p.z, 1.5, soft), v = (gain / (1 + d * 0.28)) * (blocked ? 0.7 : 1); g.gain.value = v;
    const pan = c.createStereoPanner(); pan.pan.value = clamp(-Math.sin(a) * 0.85, -1, 1); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = blocked ? 900 : 14000 / (1 + d * 0.15); g.connect(f).connect(pan).connect(this.out); const w = c.createGain(); w.gain.value = blocked ? 1.2 : 0.8; f.connect(w).connect(this.room); return { n: g, g: v };
  }
  private env(g: GainNode, t: number, pts: [number, number][]): void { g.gain.setValueAtTime(0.0001, t); for (const [dt, v] of pts) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + dt); }
  private tone(f: number, t: number, d: number, v: number, to: AudioNode, type: OscillatorType = 'sine', f2?: number): void { const c = this.ctx!, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d); this.env(g, t, [[0.008, v], [d, 0.0001]]); o.connect(g).connect(to); o.start(t); o.stop(t + d + 0.05); }
  private noise(t: number, d: number, v: number, to: AudioNode, type: BiquadFilterType, f: number, q = 1, f2?: number, att = 0.005, buf = this.nbuf): void { const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (f2) b.frequency.exponentialRampToValueAtTime(f2, t + d); this.env(g, t, [[att, v], [d, 0.0001]]); s.connect(b).connect(g).connect(to); s.start(t, Math.random() * 1.5); s.stop(t + d + 0.05); }
  private get ready(): boolean { return !!this.ctx && this.ctx.state !== 'closed' && this.enabled; }
  /** Glottal buzz through three moving formants plus breath: reads clearly as a bark. */
  bark(pitch: number, rough: number, big: boolean, p?: { x: number; z: number }): void {
    if (!this.ready) return; const c = this.ctx!, t = c.currentTime + 0.01, { n } = this.at(p, big ? 1.1 : 0.62), d = big ? 0.24 : 0.13, f0 = (big ? 175 : 520) * pitch * (0.94 + Math.random() * 0.12), src = c.createGain(), o = c.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * 0.75, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.45, t + d * 0.28); o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + d); const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = big ? 62 : 95; lg.gain.value = f0 * 0.16 * rough; lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + d + 0.1); this.env(src, t, [[0.012, 0.9], [d * 0.45, 0.7], [d, 0.0001]]); o.connect(src); o.start(t); o.stop(t + d + 0.1);
    for (const [f, q, g] of big ? [[430, 3, 1], [950, 4, 0.8], [2300, 5, 0.28]] : [[1050, 3, 1], [1900, 4, 0.75], [3900, 5, 0.3]]) { const b = c.createBiquadFilter(), bg = c.createGain(); b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f * 0.8, t); b.frequency.linearRampToValueAtTime(f * 1.2, t + d * 0.35); b.frequency.linearRampToValueAtTime(f * 0.75, t + d); bg.gain.value = g * 1.6; src.connect(b).connect(bg).connect(n); }
    this.noise(t, d * 0.8, 0.22 + rough * 0.2, n, 'bandpass', big ? 900 : 2400, 0.9);
  }
  growl(pitch: number, rough: number, p?: { x: number; z: number }): void {
    if (!this.ready) return; const c = this.ctx!, t = c.currentTime + 0.01, { n } = this.at(p, 0.85), d = 1.5 + Math.random() * 0.5, o = c.createOscillator(), g = c.createGain(), am = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.setValueAtTime(72 * pitch * 1.3, t); o.frequency.linearRampToValueAtTime(96 * pitch * 1.3, t + d * 0.5); o.frequency.linearRampToValueAtTime(64 * pitch * 1.3, t + d);
    lfo.type = 'sawtooth'; lfo.frequency.value = 27 + Math.random() * 5; lg.gain.value = 0.45 * rough + 0.1; am.gain.value = 0.6; lfo.connect(lg).connect(am.gain); lp.type = 'lowpass'; lp.frequency.value = 620; lp.Q.value = 2; this.env(g, t, [[0.25, 0.55], [d * 0.7, 0.5], [d, 0.0001]]); o.connect(am).connect(lp).connect(g).connect(n); o.start(t); lfo.start(t); o.stop(t + d + 0.1); lfo.stop(t + d + 0.1); this.noise(t, d, 0.16, n, 'bandpass', 480, 1.2, 380, 0.25);
  }
  private thunder(power: number): void { if (!this.ready) return; const c = this.ctx!, { n } = this.at(undefined, Math.min(1, power)), t = c.currentTime + 0.25 + (1.3 - Math.min(1.3, power)) * 1.6; if (power > 0.85) this.noise(t, 0.35, 0.5, n, 'highpass', 900, 0.5, 300); this.noise(t, 3.8, 1.5, n, 'lowpass', 240, 0.7, 50, 0.06, this.brown); this.noise(t + 0.5, 2.9, 0.9, n, 'lowpass', 130, 0.8, 45, 0.3, this.brown); this.noise(t + 1.3, 3, 0.7, n, 'lowpass', 90, 0.8, 40, 0.5, this.brown); }
  private thud(v: number): void { if (!this.ready) return; const c = this.ctx!, { n } = this.at(undefined, 1); this.tone(120, c.currentTime, 0.14, v * 0.5, n, 'sine', 52); this.noise(c.currentTime, 0.07, v * 0.25, n, 'lowpass', 900); }
  private ping(): void { if (!this.ready) return; const t = this.ctx!.currentTime, { n } = this.at(undefined, 0.16); this.tone(880, t, 0.18, 1, n); this.tone(1318, t + 0.1, 0.32, 0.9, n); }
  private click(p: { x: number; z: number }, f: number): void { if (!this.ready) return; const { n } = this.at(p, 0.05); this.noise(this.ctx!.currentTime, 0.028, 1, n, 'bandpass', f, 2.5); }
  private chord(): void { const c = this.ctx!, t = c.currentTime, set = [[220, 277.2, 329.6], [196, 246.9, 293.7], [174.6, 220, 261.6], [196, 246.9, 329.6]][this.ci++ % 4]; for (const f of set) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.4); o.connect(g).connect(this.loops.music!); o.start(t); o.stop(t + 3.5); } this.tone(set[1] * 2, t + 0.9, 1.3, 0.16, this.loops.music!); }
  private ci = 0;
  play(name: Sound, p?: { x: number; z: number }, gain = 1): void {
    if (!this.ready) return; const t = this.ctx!.currentTime + 0.01, a = (g: number): AudioNode => this.at(p, g * gain).n;
    switch (name) {
      case 'doorbell': { const n = a(0.9); for (const [f, d] of [[659.3, 0], [523.3, 0.55]]) { this.tone(f, t + d, 1.5, 0.5, n); this.tone(f * 2.01, t + d, 0.9, 0.16, n); this.tone(f * 3.02, t + d, 0.5, 0.07, n); } break; }
      case 'knock': { const n = a(1); for (const d of [0, 0.17, 0.34]) { this.tone(170, t + d, 0.07, 0.9, n, 'sine', 90); this.noise(t + d, 0.04, 0.5, n, 'bandpass', 900, 1); } break; }
      case 'door': { const n = a(0.6); this.noise(t, 0.3, 0.25, n, 'bandpass', 500, 1, 240); this.tone(90, t + 0.42, 0.2, 1, n, 'sine', 45); this.noise(t + 0.42, 0.1, 0.6, n, 'lowpass', 900); this.noise(t + 0.62, 0.03, 0.4, n, 'bandpass', 2600, 3); break; }
      case 'thunder': this.thunder(1); break;
      case 'chime': { const n = a(1.4); for (let i = 0; i < 4; i++) for (const [m, v] of [[1, 0.5], [2.76, 0.18], [5.4, 0.06], [0.5, 0.25]]) this.tone(196 * m, t + i * 0.95, 2.6 / Math.sqrt(m), v, n); break; }
      case 'clock': this.noise(t, 0.02, 0.4, a(0.3), 'bandpass', 2200, 4); break;
      case 'creak': { const n = a(0.8); for (let i = 0; i < 9; i++) this.tone(260 + Math.random() * 160, t + i * 0.085 + Math.random() * 0.03, 0.07, 0.22, n, 'sawtooth', 210 + i * 18); this.noise(t, 0.9, 0.1, n, 'bandpass', 700, 5, 1100, 0.2); break; }
      case 'squeak': { const n = a(0.35); this.tone(1100, t, 0.11, 0.6, n, 'triangle', 1900); this.tone(1700, t + 0.13, 0.12, 0.5, n, 'triangle', 950); break; }
      case 'voice': { const n = a(0.3); this.tone(392, t, 0.13, 0.7, n, 'triangle', 440); this.tone(523, t + 0.14, 0.2, 0.7, n, 'triangle', 494); break; }
      case 'dock': { const n = a(0.5); this.noise(t, 0.03, 0.8, n, 'bandpass', 1800, 2); for (const [f, d] of [[392, 0.1], [523, 0.2], [659, 0.3]]) this.tone(f, t + d, 0.32, 0.3, n); break; }
      case 'dispense': { const n = a(0.55); this.tone(210, t, 0.34, 0.16, n, 'sawtooth', 330); this.noise(t + 0.3, 0.05, 0.7, n, 'bandpass', 1500, 2); break; }
      case 'land': { const n = a(0.4); this.noise(t, 0.035, 0.8, n, 'bandpass', 2300, 2.5); this.tone(300, t, 0.04, 0.4, n); break; }
      case 'munch': { const n = a(0.7); for (let i = 0; i < 5; i++) this.noise(t + i * 0.155 + Math.random() * 0.02, 0.06, 0.6, n, 'bandpass', 1300 + Math.random() * 900, 1.6); break; }
      case 'servo': { const n = a(0.07); this.tone(620, t, 0.13, 0.5, n, 'sawtooth', 760); break; }
      case 'tap': this.tone(1400, t, 0.03, 0.25, a(0.2)); break;
      case 'success': { const n = a(0.16); this.tone(659, t, 0.2, 0.7, n); this.tone(988, t + 0.09, 0.4, 0.7, n); break; }
      case 'shutter': { const n = a(0.5); this.noise(t, 0.03, 0.8, n, 'highpass', 2500); this.noise(t + 0.07, 0.04, 0.6, n, 'highpass', 1800); break; }
      case 'howl': { const c = this.ctx!, n = a(1.3), o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); o.type = 'sawtooth'; f.type = 'bandpass'; f.frequency.value = 620; f.Q.value = 2.2; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(392, t + 0.55); o.frequency.setValueAtTime(392, t + 1.5); o.frequency.exponentialRampToValueAtTime(260, t + 2.6); const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 5.2; vg.gain.value = 7; v.connect(vg).connect(o.frequency); this.env(g, t, [[0.35, 0.8], [1.7, 0.7], [2.7, 0.0001]]); o.connect(f).connect(g).connect(n); o.start(t); v.start(t); o.stop(t + 2.8); v.stop(t + 2.8); break; }
      case 'page': this.noise(t, 0.16, 0.3, a(0.3), 'bandpass', 2800, 0.8, 1400, 0.04); break;
      case 'music': break;
    }
  }
  dispose(): void { this.detach(); void this.ctx?.close(); this.ctx = null; }
}
