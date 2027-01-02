import type { Sound } from '../core/bus.mts';
import { clamp } from '../core/geom.mts';
import type { Simulation } from '../sim/simulation.mts';
import { soft } from '../sim/dog.mts';
const VOICES = ['sit', 'laydown', 'spin', 'speak', 'come', 'quiet', 'good', 'coach', 'guardian', 'talk'].map((n) => `v_${n}`), range = (n: string, k: number): string[] => Array.from({ length: k }, (_, i) => n + i);
const CLIPS: Record<string, string[]> = { apartment: ['theme_apartment', ...range('pom', 10)], mansion: ['theme_mansion', ...range('z_growl', 3), ...range('z_bark', 3), 'z_eat', 'z_pant'] };
/** Each dog keeps to its own recordings and pitch, so they can be told apart by ear. */
const POM: Record<string, [number[], number]> = { bezik: [[0, 1, 2, 3], 0.94], elsa: [[4, 5, 8], 1.03], teddy: [[6, 7, 9], 1.1] }, DOBE: Record<string, number> = { grim: 0.92, hex: 1.06, morrow: 0.82 };
/**
 * Recordings (public/sounds, made by tools/sounds.py) for dogs, voice and music;
 * everything else is synthesised, and so is anything whose file has not
 * arrived yet. Nothing plays noise continuously: it is heard as static. No
 * microphone is ever requested.
 */
export class Audio {
  ctx: AudioContext | null = null; private out!: GainNode; private room!: ConvolverNode; private wet!: GainNode; private nbuf!: AudioBuffer; private brown!: AudioBuffer; enabled = true;
  private motor: { o: OscillatorNode; o2: OscillatorNode; g: GainNode } | null = null; private loops: { music?: GainNode } = {}; private loopSrc: AudioScheduledSourceNode[] = []; private musicT = 0; private sim: Simulation | null = null; private offs: (() => void)[] = []; private step = 0; private clips = new Map<string, AudioBuffer>(); private asked = new Set<string>(); private line: { s: AudioBufferSourceNode; g: GainNode; end: number } | null = null; /** background music; off when the page is only a camera picture */ theme = true; private said = false; private dropT = 0; private pawT = 0; private duck = 0; private tracks: { theme?: GainNode; song?: GainNode; pant?: GainNode; pan?: StereoPannerNode } = {};
  /** Browsers only allow sound after a touch; call from a pointer handler. */
  unlock(make?: () => AudioContext): void {
    if (this.ctx) { if (this.ctx.state === 'suspended' && this.enabled) void this.ctx.resume(); return; }
    try { this.ctx = make ? make() : new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
    const c = this.ctx; this.out = c.createGain(); this.out.gain.value = this.enabled ? 0.9 : 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.attack.value = 0.003; lim.release.value = 0.2; this.out.connect(lim).connect(c.destination);
    const len = c.sampleRate * 2; this.nbuf = c.createBuffer(1, len, c.sampleRate); this.brown = c.createBuffer(1, len, c.sampleRate); const a = this.nbuf.getChannelData(0), b = this.brown.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { a[i] = Math.random() * 2 - 1; l = (l + 0.02 * a[i]) / 1.02; b[i] = l * 3.5; }
    this.room = c.createConvolver(); this.wet = c.createGain(); this.wet.gain.value = 0.18; const soften = c.createBiquadFilter(); soften.type = 'lowpass'; soften.frequency.value = 2400; this.room.connect(soften).connect(this.wet).connect(this.out); // echoes lose their highs; bright ones sound like hiss
    this.reverb(0.5); if (this.sim) this.begin();
  }
  private reverb(sec: number): void { const c = this.ctx!, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.6; } this.room.buffer = b; }
  setEnabled(v: boolean): void { this.enabled = v; if (this.ctx) this.out.gain.setTargetAtTime(v ? 0.9 : 0, this.ctx.currentTime, 0.05); }
  suspend(): void { void this.ctx?.suspend(); } resume(): void { if (this.enabled) void this.ctx?.resume(); }
  attach(s: Simulation): void {
    this.detach(); this.sim = s; const B = s.bus;
    this.offs = [
      B.on('bark', (e) => { const d = s.dog(e.dog); if (!d) return; const v = d.p.voice, p = { x: d.x, z: d.z }; if (this.recorded(d.id, d.p.species === 'dobe', !!e.growl, p)) return; if (e.growl) this.growl(v.pitch, v.rough, p); else this.bark(v.pitch, v.rough, d.p.species === 'dobe', p); }),
      B.on('sound', (e) => this.play(e.name, e.x === undefined ? undefined : { x: e.x, z: e.z! }, e.gain ?? 1)), B.on('lightning', (e) => this.thunder(e.power)), B.on('bump', (e) => this.thud(0.3 + e.speed * 0.4)), B.on('notify', () => this.ping()),
      B.on('cue', (e) => { this.said = this.say(`v_${e.cue}`); }), B.on('mode', (e) => { if (e.mode === 'coach') this.say('v_coach'); else if (e.mode === 'silent_guardian') this.say('v_guardian'); }),
    ];
    if (this.ctx) this.begin();
  }
  detach(): void { this.offs.forEach((f) => f()); this.offs = []; for (const q of this.loopSrc) { try { q.stop(); } catch { /* not started */ } q.disconnect(); } this.loopSrc = []; this.loops = {}; this.tracks = {}; this.hushLine(); this.motor = null; this.sim = null; }
  private begin(): void {
    const c = this.ctx!, big = this.sim!.env.id === 'mansion'; for (const k of Object.keys(CLIPS)) if (k !== this.sim!.env.id) for (const n of CLIPS[k]) { this.clips.delete(n); this.asked.delete(n); } for (const n of [...VOICES, ...CLIPS[this.sim!.env.id]]) this.want(n); this.reverb(big ? 2.4 : 0.45); this.wet.gain.value = big ? 0.3 : 0.12;
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'triangle'; lp.type = 'lowpass'; lp.frequency.value = 700; g.gain.value = 0; o.connect(lp); o2.connect(lp); lp.connect(g).connect(this.out); o.start(); o2.start();
    this.motor = { o, o2, g }; this.loopSrc.push(o, o2);
    const m = c.createGain(); m.gain.value = 0; m.connect(this.out); m.connect(this.room); this.loops.music = m;
  }
  update(dt: number): void {
    const c = this.ctx, s = this.sim; if (!c || !s || c.state !== 'running') return; const t = c.currentTime, r = s.robot, v = Math.max(Math.abs(r.vl), Math.abs(r.vr)), k = clamp(v / 0.7, 0, 1);
    if (this.motor) { this.motor.o.frequency.setTargetAtTime(46 + k * 92, t, 0.05); this.motor.o2.frequency.setTargetAtTime(184 + k * 372, t, 0.05); this.motor.g.gain.setTargetAtTime(k > 0.02 ? 0.018 + k * 0.03 : 0, t, 0.06); }
    const L = this.loops, st = s.storm, J = s.clock.jumping ? 0.5 : 1; if (st > 0.05 && J === 1 && (this.dropT -= dt) < 0) { this.dropT = (0.1 + Math.random() * 0.35) / st; const q = c.createGain(), f = 900 + Math.random() * 1500; q.gain.value = 0.012 + Math.random() * 0.02; const w = c.createStereoPanner(); w.pan.value = Math.random() * 1.6 - 0.8; q.connect(w).connect(this.out); w.connect(this.room); this.tone(f, t, 0.03 + Math.random() * 0.03, 1, q, 'sine', f * 0.6); } // rain as single drops on the glass
    this.music(s, t, dt); if (s.music && !this.clips.has('classical')) { L.music?.gain.setTargetAtTime(0.16, t, 0.6); this.musicT -= dt; if (this.musicT <= 0) { this.musicT = 1.9; this.chord(); } }
    this.step -= dt * s.dogs.reduce((a, d) => a + (d.moving && !d.perch ? d.v : 0), 0); if (this.step < 0) { const d = s.dogs.find((q) => q.moving && !q.perch); if (d && t - this.pawT > 0.16) { this.pawT = t; this.step = d.p.species === 'dobe' ? 0.34 : 0.22; this.click(d, d.p.species === 'dobe' ? 700 : 1100); } }
  }
  /** Fetch one recording from this page's own folder. */
  private want(n: string): void {
    if (this.asked.has(n) || !this.ctx) return; this.asked.add(n); const base = new URL('./', document.baseURI).href;
    void fetch(`${base}sounds/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then((b) => this.ctx!.decodeAudioData(b)).then((b) => { if (this.asked.has(n)) this.clips.set(n, b); }).catch(() => undefined); // the synthesised sound stands in
  }
  private clip(n: string, gain: number, p?: { x: number; z: number }, rate = 1): boolean {
    const b = this.clips.get(n); if (!b || !this.ready) return false; const s = this.ctx!.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(this.at(p, gain).n); s.start(); return true;
  }
  private recorded(id: string, dobe: boolean, growl: boolean, p: { x: number; z: number }): boolean {
    const j = 0.97 + Math.random() * 0.06, any = (n: number): number => Math.floor(Math.random() * n); this.duck = Math.max(this.duck, 0.6);
    if (dobe) { const r = (DOBE[id] ?? 1) * j; return growl ? this.clip(`z_growl${any(3)}`, 0.95, p, r) : this.clip(`z_bark${any(3)}`, 1.15, p, r); }
    if (growl) return false; const [set, r] = POM[id] ?? [[0, 4, 6], 1]; return this.clip(`pom${set[any(set.length)]}`, 0.75, p, r * j);
  }
  private hushLine(): void { const l = this.line, c = this.ctx; this.line = null; if (!l || !c || c.currentTime > l.end) return; l.g.gain.setTargetAtTime(0, c.currentTime, 0.025); l.s.stop(c.currentTime + 0.15); }
  /** WIM-Z's speaker says one thing at a time: a new line cuts the last one short. */
  private say(n: string): boolean {
    const b = this.clips.get(n); if (!b || !this.ready) return false; this.hushLine(); const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; g.gain.value = 1; s.connect(g).connect(this.at(undefined, 0.8).n); g.connect(this.room); s.start(); this.line = { s, g, end: c.currentTime + b.duration }; this.duck = Math.max(this.duck, b.duration + 0.2); return true;
  }
  private track(k: 'theme' | 'song' | 'pant', n: string): void {
    const b = this.clips.get(n); if (!b || this.tracks[k]) return; const c = this.ctx!, s = c.createBufferSource(), g = (this.tracks[k] = c.createGain()); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g);
    if (k === 'pant') { const q = (this.tracks.pan = c.createStereoPanner()); g.connect(q).connect(this.out); q.connect(this.room); } else g.connect(this.out); s.start(); this.loopSrc.push(s);
  }
  /** Background theme, the song the Music button plays on WIM-Z, and the nearest Doberman's breath. */
  private music(s: Simulation, t: number, dt: number): void {
    const big = s.env.id === 'mansion', T = this.tracks; this.duck -= dt; if (this.theme) this.track('theme', `theme_${s.env.id}`); if (s.music) { this.want('classical'); this.track('song', 'classical'); }
    const h = (s.clock.now / 60) % 24, late = !big && (h >= 20 || h < 6) ? 0.45 : 1, low = this.duck > 0 ? 0.4 : 1; T.theme?.gain.setTargetAtTime(s.music || !this.theme ? 0 : (big ? 0.3 : 0.21) * late * low, t, low < 1 ? 0.12 : 0.6); T.song?.gain.setTargetAtTime(s.music ? 0.42 * low : 0, t, low < 1 ? 0.12 : 0.6);
    if (!big) return; this.track('pant', 'z_pant'); const l = s.lens(); let g = 0, a = 0; for (const d of s.dogs) { if (d.barking || d.eating || d.snarl > 0.3 || d.asleep) continue; const q = Math.hypot(d.x - l.x, d.z - l.z), v = clamp(1 - q / 4.5, 0, 1) ** 1.5 * (s.world.sees(l.x, l.z, d.x, d.z, 1.5, soft) ? 1 : 0.3); if (v > g) { g = v; a = Math.atan2(d.x - l.x, d.z - l.z) - l.yaw; } }
    T.pant?.gain.setTargetAtTime(g * 0.4, t, 0.35); T.pan?.pan.setTargetAtTime(clamp(-Math.sin(a) * 0.7, -1, 1), t, 0.2);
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
  private click(p: { x: number; z: number }, f: number): void { if (!this.ready) return; const { n } = this.at(p, 0.05); this.tone(f, this.ctx!.currentTime, 0.022, 0.6, n, 'triangle', f * 0.6); }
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
      case 'talk': if (this.say('v_talk')) break; // falls through to the made-up voice
      case 'voice': { if (name === 'voice' && this.said) { this.said = false; break; } const n = a(0.3); this.tone(392, t, 0.13, 0.7, n, 'triangle', 440); this.tone(523, t + 0.14, 0.2, 0.7, n, 'triangle', 494); break; }
      case 'dock': { const n = a(0.5); this.noise(t, 0.03, 0.8, n, 'bandpass', 1800, 2); for (const [f, d] of [[392, 0.1], [523, 0.2], [659, 0.3]]) this.tone(f, t + d, 0.32, 0.3, n); break; }
      case 'dispense': { const n = a(0.55); this.tone(210, t, 0.34, 0.16, n, 'sawtooth', 330); this.noise(t + 0.3, 0.05, 0.7, n, 'bandpass', 1500, 2); break; }
      case 'land': { const n = a(0.4); this.noise(t, 0.035, 0.8, n, 'bandpass', 2300, 2.5); this.tone(300, t, 0.04, 0.4, n); break; }
      case 'munch': { if (this.sim?.env.id === 'mansion' && this.clip('z_eat', 0.9 * gain, p)) break; const n = a(0.7); for (let i = 0; i < 5; i++) this.noise(t + i * 0.155 + Math.random() * 0.02, 0.06, 0.6, n, 'bandpass', 1300 + Math.random() * 900, 1.6); break; }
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
