import * as THREE from 'three';
import type { LightKey } from '../config/environment.mts';
import { clamp, lerp, smooth } from '../core/geom.mts';
import { loadDog, DogModel, clearDogCache } from '../dogs/model.mts';
import { LOOKS } from '../dogs/looks.mts';
import { soft } from '../sim/dog.mts';
import type { Simulation } from '../sim/simulation.mts';
import type { Layout } from '../sim/world.mts';
import type { EnvConfig } from '../config/environment.mts';
import { G, ProbeUniforms } from './lighting.mts';
import { Post } from './post.mts';
import { RobotView } from './robotview.mts';
import { Sky } from './sky.mts';
import { Stage, statics } from './stage.mts';
import { Fx } from './fx.mts';

export type Quality = 'low' | 'medium' | 'high';
interface Preset { dpr: number; shells: number; samples: number; shadow: number; bloom: boolean; aniso: number; shafts: boolean; every: number }
export const PRESETS: Record<Quality, Preset> = {
  low: { dpr: 1, shells: 9, samples: 0, shadow: 1024, bloom: false, aniso: 2, shafts: false, every: 3 },
  medium: { dpr: 1.5, shells: 14, samples: 2, shadow: 1536, bloom: true, aniso: 4, shafts: true, every: 2 },
  high: { dpr: 2, shells: 20, samples: 4, shadow: 2048, bloom: true, aniso: 8, shafts: true, every: 1 },
};
export interface Perf { fps: number; ms: number; scale: number; calls: number; triangles: number; textures: number; geometries: number; quality: Quality; loadMs: number; textureMB: number }
export type CamMode = 'robot' | 'demo';

const KEY0 = 1440;
/** Blend the light schedule at a world time. */
export function lightAt(keys: LightKey[], t: number): LightKey {
  const f = keys[0].t; t = f + ((((t - f) % KEY0) + KEY0) % KEY0);
  let i = keys.length - 1; while (i > 0 && keys[i].t > t) i--;
  const a = keys[i], b = keys[i + 1] ?? { ...keys[0], t: f + KEY0 }, k = smooth(0, 1, (t - a.t) / Math.max(1, b.t - a.t));
  const v = (x: [number, number, number], y: [number, number, number]): [number, number, number] => [lerp(x[0], y[0], k), lerp(x[1], y[1], k), lerp(x[2], y[2], k)];
  const off = a.sun[0] + a.sun[1] < 1e-3 ? b.az : b.sun[0] + b.sun[1] < 1e-3 ? a.az : lerp(a.az, b.az, k); // no swinging while the light is off
  return { t, sky: v(a.sky, b.sky), sun: v(a.sun, b.sun), az: off, el: lerp(a.el, b.el, k), lamps: lerp(a.lamps, b.lamps, k), zenith: v(a.zenith, b.zenith), horizon: v(a.horizon, b.horizon), exposure: lerp(a.exposure, b.exposure, k), stars: lerp(a.stars ?? 0, b.stars ?? 0, k) };
}

export class View {
  readonly renderer: THREE.WebGLRenderer; readonly cam = new THREE.PerspectiveCamera(60, 1, 0.03, 120);
  readonly stage: Stage; readonly robot = new RobotView(); readonly dogs = new Map<string, DogModel>(); readonly post = new Post(); readonly fx: Fx; private sky: Sky; private sun = new THREE.DirectionalLight(0xffffff, 1);
  mode: CamMode = 'robot'; free: { p: THREE.Vector3; t: THREE.Vector3; fov: number } | null = null;
  quality: Quality = 'medium'; private scale = 1; private ema = 16; private cool = 2; adaptive = true; private frame = 0; private cube: THREE.WebGLCubeRenderTarget; private cubeCam: THREE.CubeCamera; private pmrem: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null; private envDirty = true;
  private cp = new THREE.Vector3(); private ct = new THREE.Vector3(); private camInit = false; private dip = 0; private ir = 0; private bump = 0; private flash = 0; private flashT = 9; private s3: [number, number, number] = [0, 0, 0]; private w = 1; private h = 1; private light!: LightKey; loadMs = 0; private bob = 0; private orbit = 0; private side = 0;
  private sim: Simulation | null = null; private offs: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement, private base: string, private layout: Layout, private cfg: EnvConfig) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false });
    const r = this.renderer; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = false; r.info.autoReset = true;
    this.stage = new Stage(layout, cfg); this.sky = new Sky(cfg.backdrop === 'city', cfg.storm); this.stage.scene.add(this.sky.mesh, this.sun, this.sun.target, this.robot.root);
    this.fx = new Fx(layout, cfg); this.stage.scene.add(this.fx.root);
    const b = layout.bounds, R = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + 0.3, sh = this.sun.shadow; sh.camera.left = sh.camera.bottom = -R; sh.camera.right = sh.camera.top = R; sh.camera.near = 1; sh.camera.far = 2 * R + 14; sh.bias = -0.0004; sh.normalBias = 0.018; this.sun.castShadow = true;
    this.sun.target.position.set((b.x0 + b.x1) / 2, 0, (b.z0 + b.z1) / 2);
    this.cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cubeCam = new THREE.CubeCamera(0.1, 60, this.cube); this.pmrem = new THREE.PMREMGenerator(r);
    if (cfg.fog) this.stage.scene.fog = new THREE.FogExp2(0x000000, 0.02);
  }
  async load(onStep: (k: number) => void): Promise<void> {
    const t0 = performance.now(), L = Stage.loaders(this.renderer, this.base); const P = PRESETS[this.quality]; let n = 0; const total = 2 + this.cfg.dogs.length, step = <T,>(p: Promise<T>): Promise<T> => p.then((v) => { onStep(++n / total); return v; });
    await Promise.all([step(this.stage.load(this.base, L, P.aniso)), step(this.robot.load(this.base, L.gltf)), ...this.cfg.dogs.map((d) => step(loadDog(`${this.base}assets/`, LOOKS[d.look], P.shells).then((m) => { this.dogs.set(d.id, m); this.stage.scene.add(m.root); })))]);
    L.ktx.dispose(); this.loadMs = performance.now() - t0;
  }
  attach(sim: Simulation): void {
    this.offs.forEach((f) => f()); this.sim = sim; this.camInit = false; this.envDirty = true; const B = sim.bus;
    this.offs = [
      B.on('bark', (e) => { const d = this.dogs.get(e.dog); if (!d) return; if (!e.growl) d.rig.doBark(); }), B.on('dog.pose', (e) => { if (e.posture === 'shake') this.dogs.get(e.dog)?.rig.doShake(); }),
      B.on('restage', () => { this.dip = 1; for (const d of sim.dogs) this.dogs.get(d.id)!.rig.snap = true; }), B.on('time.arrived', () => { this.envDirty = true; }), B.on('bump', (e) => { this.bump = Math.min(1, e.speed * 1.4); }),
      B.on('lightning', (e) => { this.flash = e.power; this.flashT = 0; }),
    ];
  }
  setQuality(q: Quality): void { this.quality = q; const P = PRESETS[q], s = this.sun.shadow; if (s.mapSize.x !== P.shadow) { s.mapSize.set(P.shadow, P.shadow); s.map?.dispose(); s.map = null; } for (const d of this.dogs.values()) d.setShells(P.shells); this.fx.shafts.visible = P.shafts; this.resize(this.w, this.h); this.renderer.shadowMap.needsUpdate = true; }
  resize(w: number, h: number): void {
    this.w = w; this.h = h; const P = PRESETS[this.quality], d = Math.min(globalThis.devicePixelRatio || 1, P.dpr), k = d * this.scale; this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false); this.post.size(w * k, h * k, P.samples, P.bloom);
  }

  private relight(t: number, dt: number): void {
    const S = this.sim!, K = (this.light = lightAt(this.cfg.light, S.clock.now)), U = this.sky.u; this.flashT += dt;
    const ft = this.flashT, fl = ft < 0.9 ? this.flash * (Math.max(0, 1 - ft * 9) + Math.max(0, 1 - Math.abs(ft - 0.19) * 16) * 0.75 + Math.exp(-ft * 6) * 0.35) : 0;
    const flick = this.cfg.storm > 0 ? 0.86 + 0.14 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + 0.05 * Math.sin(t * 23) - (Math.sin(t * 0.7) > 0.985 ? 0.35 : 0) : 1;
    const PI = Math.PI, k0 = PI * (this.cfg.storm > 0 ? 2.6 : 2.5), lc = this.cfg.lampColor, kl = PI * (this.cfg.storm > 0 ? 6.5 : 3.4) * K.lamps * flick;
    const warm = this.cfg.storm > 0 ? 0 : 0.07; G.uLm0.value.setRGB(K.sky[0] * k0 * (1 + warm) + fl * 2.2, K.sky[1] * k0 + fl * 2.6, K.sky[2] * k0 * (1 - warm * 2) + fl * 3.6); G.uLm2.value.setRGB(lc[0] * kl, lc[1] * kl, lc[2] * kl);
    const az = (K.az * PI) / 180, el = (K.el * PI) / 180; U.uSunD.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); const face = clamp(Math.cos(az) * 1.15, this.cfg.storm > 0 ? 0.5 : 0.12, 1);
    G.uLm1.value.setRGB(K.sun[0] * PI * 1.5 * face, K.sun[1] * PI * 1.35 * face, K.sun[2] * PI * 1.2 * face);
    this.sun.position.copy(this.sun.target.position).addScaledVector(U.uSunD.value, this.sun.shadow.camera.far * 0.5); this.sun.color.setRGB(K.sun[0] * 1.5 + fl * 2.2, K.sun[1] * 1.5 + fl * 2.7, K.sun[2] * 1.5 + fl * 3.8); this.sun.intensity = 1; this.sun.visible = this.sun.color.r + this.sun.color.b > 0.01;
    U.uZen.value.setRGB(...K.zenith); U.uHor.value.setRGB(...K.horizon); U.uSunC.value.setRGB(...K.sun); U.uStars.value = K.stars ?? 0; U.uFlash.value = fl; U.uLit.value = clamp(1.3 - K.horizon[2] * 2.2, 0, 1); U.uGain.value = this.cfg.storm > 0 ? 1.25 : 1.5; U.uCloud.value = lerp(0.42, 0.95, S.storm);
    for (const g of this.stage.glow) g.emissiveIntensity = (g.userData.base as number) * K.lamps * flick; for (const g of this.stage.glass) { const u = (g.material as THREE.ShaderMaterial).uniforms; (u.uSky.value as THREE.Color).setRGB(K.horizon[0] + fl, K.horizon[1] + fl * 1.1, K.horizon[2] + fl * 1.4); u.uRain.value = S.storm; }
    if (this.stage.tv) this.stage.tv.color.setRGB(0.004, 0.004, 0.005);
    const fog = this.stage.scene.fog as THREE.FogExp2 | null; if (fog) { const q = 0.16; fog.color.setRGB(K.horizon[0] * q + K.sun[0] * 0.012 + fl * 0.07 + lc[0] * K.lamps * 0.008, K.horizon[1] * q + K.sun[1] * 0.012 + fl * 0.08 + lc[1] * K.lamps * 0.006, K.horizon[2] * q + K.sun[2] * 0.014 + fl * 0.11 + lc[2] * K.lamps * 0.004); fog.density = 0.034; }
    this.fx.light(K, U.uSunD.value, fl, this.cfg.storm > 0 ? 0.3 + 0.7 * S.storm : 0.5);
    for (const q of statics) if (q.s === this.stage) { const c = q.m.getWorldPosition(tv); this.probeAt(q.p, c.x, 1, c.z, 1); }
  }
  /** Light a moving thing from the baked floor probe, the nearest window and the nearest lamp. */
  private probeAt(p: ProbeUniforms, x: number, y: number, z: number, k: number, gain = 1): void {
    const s = this.s3; this.stage.sample(x, z, s); s[0] *= gain; s[1] *= gain; s[2] *= gain; const a = G.uLm0.value, b = G.uLm1.value, c = G.uLm2.value;
    const r = a.r * s[0] + b.r * s[1] + c.r * s[2], g = a.g * s[0] + b.g * s[1] + c.g * s[2], bl = a.b * s[0] + b.b * s[1] + c.b * s[2], m = 1 - Math.exp(-9 * k);
    tc.setRGB(r * 0.85, g * 0.85, bl * 0.85); p.uUp.value.lerp(tc, m); tc.setRGB(r * 0.40 + 0.004, g * 0.33 + 0.004, bl * 0.27 + 0.004); p.uDown.value.lerp(tc, m);
    let best = 0; tv2.set(0, 1, 0); tc.setRGB(0, 0, 0);
    for (const l of this.layout.lamps) { const dx = l.x - x, dy = l.y - y, dz = l.z - z, d2 = dx * dx + dy * dy + dz * dz + 0.15, e = (l.power / (4 * Math.PI * d2)) * 0.3 * c.r; if (e > best && e > 0.01 && this.seesCached(x, z, l.x, l.z)) { best = e; tv2.set(dx, dy, dz); tc.setRGB(e, e * (c.g / (c.r + 1e-5)), e * (c.b / (c.r + 1e-5))); } }
    const wl = (a.r + a.g + a.b) / 3 * s[0] * 0.9; if (wl > best) { let bd = 1e9; for (const w of this.layout.windows) { const cx = w.axis === 'x' ? clamp(x, w.a0, w.a1) : w.at, cz = w.axis === 'x' ? -w.at : clamp(z, -w.a1, -w.a0), d = Math.hypot(cx - x, cz - z); if (d < bd) { bd = d; tv2.set(cx - x, 1.1, cz - z); } } tc.setRGB(a.r * s[0] * 0.9, a.g * s[0] * 0.9, a.b * s[0] * 0.9); }
    p.uKeyDir.value.lerp(tv2.normalize(), m).normalize(); p.uKeyCol.value.lerp(tc.multiplyScalar(gain), m);
  }
  private seen = new Map<number, boolean>();
  private seesCached(ax: number, az: number, bx: number, bz: number): boolean { const k = ((ax * 4) | 0) * 73856093 ^ ((az * 4) | 0) * 19349663 ^ ((bx * 4) | 0) * 83492791 ^ ((bz * 4) | 0) * 2971215073; let v = this.seen.get(k); if (v === undefined) { v = this.sim!.world.sees(ax, az, bx, bz, 1.2); if (this.seen.size > 4000) this.seen.clear(); this.seen.set(k, v); } return v; }

  update(dt: number): void {
    const S = this.sim; if (!S) return; const t = S.time; G.uTime.value = t; this.frame++;
    this.relight(t, dt);
    for (const d of S.dogs) {
      const m = this.dogs.get(d.id)!; m.root.position.set(d.x, d.y, d.z); m.root.rotation.y = d.yaw; const I = m.rig.input;
      I.speed = d.v; I.turn = d.w; I.posture = d.posture; I.wag = d.wag; I.tail = d.tail; I.ears = d.ears; I.mouth = d.mouth; I.pant = d.pant; I.snarl = d.snarl; I.tilt = d.tilt; I.lid = d.lid; m.fur.uHackle.value = lerp(m.fur.uHackle.value as number, d.snarl, 0.08);
      const g = d.gaze; I.look = g === null || d.asleep ? null : g === 'robot' ? tl.set(S.robot.x, 0.25, S.robot.z).clone() : 'dog' in g ? tl.set(g.dog.x, g.dog.headY, g.dog.z).clone() : tl.set(g.x, g.y, g.z).clone();
      if (m.rig.snap) { m.rig.snap = false; for (let i = 0; i < 90; i++) m.update(1 / 30); } m.update(dt); this.probeAt(m.probe, d.perch?.fx ?? d.x, d.y + 0.25, d.perch?.fz ?? d.z, dt, d.p.species === 'dobe' ? 0.62 : 1);
    }
    const onboard = this.mode === 'robot' && !this.free && !S.shot; this.robot.update(S, t, !onboard || this.sun.visible); this.probeAt(this.robot.probe, S.robot.x, 0.2, S.robot.z, dt); this.robot.headMesh.visible = !onboard;
    if (this.stage.door) this.stage.door.rotation.y = S.door * 1.45;
    this.camera(S, dt, onboard); this.fx.update(S, this.dogs, t, dt, onboard);
    const irOn = S.robot.night === 'on' || (S.robot.night === 'auto' && false); this.ir += clamp((irOn && onboard ? 1 : 0) - this.ir, -dt * 3, dt * 3);
    G.uIR.value = this.ir * S.robot.cfg.ir; G.uIRPos.value.copy(this.cam.position); this.dip = Math.max(0, this.dip - dt * 2.4); this.bump = Math.max(0, this.bump - dt * 3.5);
    const J = S.clock.jumping ? Math.sin(S.clock.progress * Math.PI) : 0; const u = this.post.u; u.uExp.value = this.light.exposure * lerp(1, 0.9, this.ir); u.uIR.value = this.ir; u.uDip.value = smooth(0, 1, this.dip) * 0.92; u.uRush.value = J * 0.7; u.uTime.value = t; u.uVig.value = onboard ? 0.34 : 0.26;
  }
  private camera(S: Simulation, dt: number, onboard: boolean): void {
    const C = this.cam, r = S.robot, K = r.cfg.camera, a = this.w / this.h;
    if (this.free) { C.position.copy(this.free.p); C.fov = this.free.fov; C.lookAt(this.free.t); }
    else if (onboard) {
      const hv = 2 * Math.atan(Math.tan((K.hfov * K.crop * Math.PI) / 360) / a) * 180 / Math.PI; C.fov = Math.min(a < 1 ? 74 : K.vfov * K.crop, hv);
      this.robot.lens.getWorldPosition(C.position); this.bob = r.moving ? this.bob + dt * 22 : this.bob; const v = r.moving ? 0.0009 * Math.min(1, Math.abs(r.speed) * 2) : 0; C.position.y += Math.sin(this.bob) * v;
      C.rotation.set(0, 0, 0, 'YXZ'); C.rotation.y = r.yaw + (r.pan * Math.PI) / 180 + Math.PI; C.rotation.x = (r.tilt * Math.PI) / 180 + Math.sin(this.bob * 0.5) * v * 2 - this.bump * 0.03 * Math.sin(this.bump * 20); C.rotation.z = this.bump * 0.02 * Math.sin(this.bump * 26); this.camInit = false;
    } else {
      const fin = S.shot === 'finale'; if (fin) this.orbit += dt * 0.07; else this.orbit = 0;
      const back = fin ? -3.3 : 1.45, hgt = fin ? 0.95 : a < 1 ? 1.0 : 0.82, at = (o: number): [number, number, number] => { const y = r.yaw + (fin ? 0.55 - this.orbit : o), x = r.x - Math.sin(y) * back, z = r.z - Math.cos(y) * back; return [x, z, S.world.cast(r.x, r.z, x, z, hgt - 0.22, soft, 0.14)]; };
      // behind WIM-Z when there is room, otherwise swing round to the clearest side
      let [px, pz, f] = at(this.side); if (!fin) { if (Math.abs(this.side) > 0.01 && at(0)[2] > 0.95) this.side = 0; else if (f < 0.6) { let bf = f; for (const o of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) { const q = at(o)[2]; if (q > bf + 0.15) { bf = q; this.side = o; if (q > 0.9) break; } } [px, pz, f] = at(this.side); } }
      if (f < 1) { const q = Math.max(0.12, f - 0.04); px = r.x + (px - r.x) * q; pz = r.z + (pz - r.z) * q; }
      const ty = fin ? 0.42 : 0.3, fw = fin ? 0 : 0.55 * Math.cos(this.side) ** 2, k = this.camInit ? 1 - Math.exp(-dt * 5) : 1; tv.set(px, hgt + (1 - f) * 0.5, pz); this.cp.lerp(tv, k); tv.set(r.x + Math.sin(r.yaw) * fw, ty, r.z + Math.cos(r.yaw) * fw); this.ct.lerp(tv, this.camInit ? 1 - Math.exp(-dt * 8) : 1); this.camInit = true;
      C.position.copy(this.cp); C.fov = a < 1 ? 66 : fin ? 46 : 54; C.lookAt(this.ct);
    }
    C.aspect = a; C.updateProjectionMatrix(); C.updateMatrixWorld();
  }
  private capture(): void {
    const R = this.renderer, c = this.layout.points.reflect ?? this.layout.points.livingCenter, hide: THREE.Object3D[] = [this.robot.root, this.fx.root, ...[...this.dogs.values()].map((d) => d.root)]; const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const fog = this.stage.scene.fog; this.stage.scene.fog = null; this.cubeCam.position.set(c.x, 1.25, c.z); this.cubeCam.update(R, this.stage.scene); const old = this.env; this.env = this.pmrem.fromCubemap(this.cube.texture); this.stage.scene.environment = this.env.texture; old?.dispose(); this.stage.scene.fog = fog; hide.forEach((o, i) => { o.visible = vis[i]; });
  }
  render(ms: number): void {
    const P = PRESETS[this.quality];
    if (this.frame % P.every === 0 || this.frame < 3 || this.flashT < 0.6) this.renderer.shadowMap.needsUpdate = this.sun.visible;
    if (this.envDirty && !this.sim?.clock.jumping) { this.envDirty = false; this.capture(); this.capture(); }
    this.post.render(this.renderer, this.stage.scene, this.cam);
    if (ms > 0 && ms < 200) this.ema += (ms - this.ema) * 0.05; this.cool -= ms / 1000;
    if (this.adaptive && this.cool <= 0 && this.frame > 60) {
      if (this.ema > 30 && this.scale > 0.55) { this.scale = Math.max(0.55, this.scale - 0.12); this.cool = 1.5; this.resize(this.w, this.h); } else if (this.ema > 34 && this.quality !== 'low') { this.setQuality(this.quality === 'high' ? 'medium' : 'low'); this.cool = 3; }
      else if (this.ema < 19 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.08); this.cool = 4; this.resize(this.w, this.h); }
    }
  }
  /** Compile every shader before the first visible frame. */
  async warm(): Promise<void> { this.update(1 / 60); await this.renderer.compileAsync(this.stage.scene, this.cam); this.render(0); }
  perf(): Perf {
    let mb = 0; const seen = new Set<THREE.Texture>(); this.stage.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m)) for (const v of Object.values(m)) if (v instanceof THREE.Texture && !seen.has(v)) { seen.add(v); const c = v as THREE.CompressedTexture; if (c.isCompressedTexture) mb += c.mipmaps.reduce((a, q) => a + ((q.data as unknown as { byteLength?: number })?.byteLength ?? 0), 0) / 1048576; else { const i = v.image as { width?: number; height?: number } | undefined; mb += ((i?.width ?? 0) * (i?.height ?? 0) * 4) / 1048576; } } });
    return { fps: Math.round(1000 / this.ema), ms: +this.ema.toFixed(1), scale: +this.scale.toFixed(2), calls: this.post.calls, triangles: this.post.tris, textures: this.renderer.info.memory.textures, geometries: this.renderer.info.memory.geometries, quality: this.quality, loadMs: Math.round(this.loadMs), textureMB: +mb.toFixed(1) };
  }
  dispose(): void {
    this.offs.forEach((f) => f()); this.dogs.forEach((d) => d.dispose()); this.robot.dispose(); this.fx.dispose(); this.sky.dispose(); this.stage.dispose(); this.post.dispose(); this.env?.dispose(); this.cube.dispose(); this.pmrem.dispose(); this.sun.dispose(); clearDogCache();
    for (let i = statics.length - 1; i >= 0; i--) if (statics[i].s === this.stage) statics.splice(i, 1); this.renderer.dispose(); this.renderer.forceContextLoss(); this.sim = null;
  }
}
const tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tl = new THREE.Vector3(), tc = new THREE.Color();
