import * as THREE from 'three';
import type { EnvConfig, LightKey } from '../config/environment.mts';
import type { DogModel } from '../dogs/model.mts';
import type { Simulation } from '../sim/simulation.mts';
import type { Layout } from '../sim/world.mts';
import { G, makeProbe, patchLit } from './lighting.mts';

/** Contact shadows, treats, window light shafts, drifting motes, floor mist and the objective ring. */
export class Fx {
  readonly root = new THREE.Group(); readonly shafts: THREE.Mesh; private blobs: THREE.InstancedMesh; private treats: THREE.InstancedMesh; private ring: THREE.Mesh; private motes: THREE.Points; private mist: THREE.Mesh | null = null; private owned: { dispose(): void }[] = []; private su; private ru; private mu; private probe = makeProbe(); private kb: THREE.InstancedBufferAttribute;
  constructor(layout: Layout, cfg: EnvConfig) {
    // soft ground contact, multiplied over the floor
    const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); const ka = (this.kb = new THREE.InstancedBufferAttribute(new Float32Array(48 * 2), 2)); q.setAttribute('kb', ka);
    const bm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, vertexShader: 'attribute vec2 kb; varying vec2 vU; varying vec2 vK; void main(){ vU = uv * 2.0 - 1.0; vK = kb; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vU; varying vec2 vK; void main(){ vec2 p = abs(vU); float d = vK.y > 0.5 ? length(max(p - 0.55, 0.0)) / 0.45 : length(p); float a = pow(clamp(1.0 - d, 0.0, 1.0), 1.5) * vK.x; gl_FragColor = vec4(vec3(1.0 - a), 1.0); }' });
    this.blobs = new THREE.InstancedMesh(q, bm, 48); this.blobs.frustumCulled = false; this.blobs.renderOrder = 1;
    const tg = new THREE.CapsuleGeometry(0.0085, 0.012, 4, 10); tg.rotateZ(Math.PI / 2); const tm = new THREE.MeshStandardMaterial({ color: 0xa8743c, roughness: 0.8 }); patchLit(tm, 'probe', this.probe); this.treats = new THREE.InstancedMesh(tg, tm, 8); this.treats.frustumCulled = false; this.treats.castShadow = true;
    this.ru = { uT: G.uTime, uA: { value: 0 } }; const rg = new THREE.PlaneGeometry(1.5, 1.5); rg.rotateX(-Math.PI / 2);
    const rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.ru, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec2 vU; uniform float uT, uA; void main(){ float d = length(vU), k = fract(uT * 0.55); float r = smoothstep(0.045, 0.0, abs(d - 0.52)) * 0.9 + smoothstep(0.05, 0.0, abs(d - 0.52 - k * 0.42)) * (1.0 - k) * 0.6 + smoothstep(0.52, 0.0, d) * 0.10; gl_FragColor = vec4(vec3(1.0, 0.72, 0.34) * r * uA, 1.0); }' });
    this.ring = new THREE.Mesh(rg, rm); this.ring.renderOrder = 2;
    // light shafts: thin sheets hung from each window along the sun direction
    const pos: number[] = [], dat: number[] = [], idx: number[] = [], K = 7;
    for (const w of layout.windows) for (let i = 0; i < K; i++) { const a = w.a0 + ((i + 0.5) / K) * (w.a1 - w.a0), b = pos.length / 3; for (let j = 0; j <= 1; j++) for (let l = 0; l <= 1; l++) { const y = w.y0 + j * (w.y1 - w.y0); if (w.axis === 'x') pos.push(a, y, -w.at); else pos.push(w.at, y, -a); dat.push(l, j, w.axis === 'x' ? 0 : 1, (i + 0.5) / K); } idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setAttribute('dat', new THREE.Float32BufferAttribute(dat, 4)); sg.setIndex(idx);
    const cb = layout.bounds; this.su = { uD: { value: new THREE.Vector3(0, -1, 0) }, uC: { value: new THREE.Color() }, uT: G.uTime, uIn: { value: new THREE.Vector3((cb.x0 + cb.x1) / 2, 0, (cb.z0 + cb.z1) / 2) } };
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: this.su, vertexShader: 'attribute vec4 dat; uniform vec3 uD, uIn; varying vec3 vP; varying vec3 vK; void main(){ float len = min(4.5, position.y / max(0.12, -uD.y)); vec3 p = position + uD * dat.x * len; vec3 n = dat.z > 0.5 ? vec3(sign(uIn.x - position.x), 0.0, 0.0) : vec3(0.0, 0.0, sign(uIn.z - position.z)); vK = vec3(dat.x, dat.y, smoothstep(0.05, 0.4, dot(n, uD))); vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }', fragmentShader: 'varying vec3 vP; varying vec3 vK; uniform vec3 uC; uniform float uT; float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); } void main(){ float a = (1.0 - vK.x) * smoothstep(0.0, 0.14, vK.y) * smoothstep(1.0, 0.86, vK.y) * vK.z; a *= 0.6 + 0.6 * n(vP.xy * 2.3 + vP.z * 1.7 + uT * 0.05); a *= smoothstep(0.3, 1.4, distance(vP, cameraPosition)); gl_FragColor = vec4(uC * a, 1.0); }' });
    this.shafts = new THREE.Mesh(sg, sm); this.shafts.frustumCulled = false; this.shafts.renderOrder = 6;
    // motes
    const N = 260, mp = new Float32Array(N * 3); for (let i = 0; i < N * 3; i++) mp[i] = Math.random(); const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3)); this.mu = { uT: G.uTime, uC: { value: new THREE.Color() }, uO: { value: new THREE.Vector3() } };
    const mm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: this.mu, vertexShader: 'uniform float uT; uniform vec3 uO; varying float vA; void main(){ vec3 b = vec3(6.0, 2.4, 6.0); vec3 p = position * b + vec3(sin(uT * 0.11 + position.y * 40.0), sin(uT * 0.07 + position.x * 50.0) * 0.6, cos(uT * 0.09 + position.z * 30.0)) * 0.25; p.xz = mod(p.xz - uO.xz, b.xz) + uO.xz - b.xz * 0.5; vec4 m = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = clamp(5.0 / -m.z, 1.0, 4.5); vA = smoothstep(0.2, 0.8, -m.z) * smoothstep(6.0, 2.5, -m.z) * (0.4 + 0.6 * sin(uT * 0.9 + position.x * 90.0)); }', fragmentShader: 'varying float vA; uniform vec3 uC; void main(){ float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(uC * smoothstep(0.5, 0.1, d) * max(vA, 0.0), 1.0); }' });
    this.motes = new THREE.Points(mg, mm); this.motes.frustumCulled = false; this.motes.renderOrder = 7;
    this.root.add(this.blobs, this.treats, this.ring, this.shafts, this.motes); this.owned.push(q, bm, tg, tm, rg, rm, sg, sm, mg, mm);
    if (cfg.fog) { // ankle-deep mist
      const b = layout.bounds, L = 5, ps: number[] = [], id: number[] = []; for (let i = 0; i < L; i++) { const y = 0.05 + i * 0.07, o = ps.length / 3; ps.push(b.x0, y, b.z0, b.x1, y, b.z0, b.x0, y, b.z1, b.x1, y, b.z1); id.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ps, 3)); g.setIndex(id);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: G.uTime, uC: this.mu.uC, uK: { value: 1 } }, vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vP; uniform float uT, uK; uniform vec3 uC; float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); } void main(){ float a = n(vP.xz * 0.9 + vec2(uT * 0.05, uT * 0.03) + vP.y * 7.0) * 0.6 + n(vP.xz * 2.1 - uT * 0.06) * 0.4; a = smoothstep(0.42, 0.85, a) * (1.0 - vP.y * 2.2) * 0.20 * uK; a *= smoothstep(0.25, 1.3, distance(vP, cameraPosition)); gl_FragColor = vec4(uC * 0.22 + 0.002, a); }' });
      this.mist = new THREE.Mesh(g, m); this.mist.frustumCulled = false; this.mist.renderOrder = 4; this.root.add(this.mist); this.owned.push(g, m);
    }
  }
  light(K: LightKey, sun: THREE.Vector3, flash: number, k: number): void {
    this.su.uD.value.copy(sun).negate(); const q = 0.026 * k * (this.mist ? 2.6 : 1); this.su.uC.value.setRGB(K.sun[0] * q + flash * 0.05, K.sun[1] * q + flash * 0.06, K.sun[2] * q + flash * 0.09); this.shafts.visible = this.su.uC.value.r + this.su.uC.value.b > 0.0006; 
    const m = this.mu.uC.value; m.setRGB(K.sky[0] * 0.06 + K.sun[0] * 0.04 + K.lamps * 0.05 + flash * 0.3, K.sky[1] * 0.06 + K.sun[1] * 0.036 + K.lamps * 0.035 + flash * 0.36, K.sky[2] * 0.06 + K.sun[2] * 0.03 + K.lamps * 0.02 + flash * 0.5);
  }
  update(s: Simulation, dogs: Map<string, DogModel>, t: number, _dt: number, onboard: boolean): void {
    let n = 0; const M = m4, put = (x: number, y: number, z: number, yaw: number, sx: number, sz: number, a: number, box = 0): void => { if (n >= 48) return; M.compose(v.set(x, y, z), Q.setFromAxisAngle(up, yaw), sc.set(sx, 1, sz)); this.blobs.setMatrixAt(n, M); this.kb.setXY(n, a, box); n++; };
    const r = s.robot; put(r.x, 0.004, r.z, r.yaw, 0.50, 0.62, 0.72, 1); 
    for (const d of s.dogs) {
      const g = dogs.get(d.id)!, H = g.rig.H * d.p.scale, low = d.posture === 'lie' || d.posture === 'sleep' ? 1 : d.posture === 'sit' ? 0.5 : 0, pom = d.p.species === 'pom', y = (d.perch ? d.y : Math.max(0, d.y > 0.02 ? 0 : 0)) + 0.006, air = Math.max(0, 1 - d.y * (d.perch ? 0 : 2.5));
      const L = pom ? 0.50 : 1.25, W = pom ? 0.34 : 0.50; put(d.x, y, d.z, d.yaw, W * (1 + low * 0.25) * d.p.scale, L * d.p.scale, (0.34 + low * 0.4) * air);
      if (low < 1) for (const k of ['f4_L', 'f4_R', 'h4_L', 'h4_R']) { const b = g.rig.bones.find((q) => q.name === k)!; b.getWorldPosition(v2); const hgt = Math.max(0, v2.y - y - H * 0.08); put(v2.x, y + 0.001, v2.z, d.yaw, pom ? 0.075 : 0.15, pom ? 0.09 : 0.18, 0.62 * Math.max(0, 1 - hgt / (H * 0.25))); }
    }
    for (const q of s.treats.list) put(q.x, 0.004, q.z, 0, 0.05, 0.05, 0.6 * Math.max(0, 1 - q.y * 6));
    this.blobs.count = n; this.blobs.instanceMatrix.needsUpdate = true; this.kb.needsUpdate = true;
    let k = 0; for (const q of s.treats.list) { if (q.gone || k >= 8) continue; M.compose(v.set(q.x, q.y, q.z), Q.setFromEuler(E.set(q.rx, q.ry, 0)), sc.set(1, 1, 1)); this.treats.setMatrixAt(k++, M); } this.treats.count = k; this.treats.instanceMatrix.needsUpdate = true; this.probe.uUp.value.copy(dogs.values().next().value!.probe.uUp.value).multiplyScalar(1.1); this.probe.uDown.value.copy(this.probe.uUp.value).multiplyScalar(0.5);
    const g = s.goal, tg = g?.hint === 'drive' ? g.target?.() : undefined; this.ring.visible = !!tg; if (tg) { this.ring.position.set(tg.x, 0.012, tg.z); this.ru.uA.value = 0.55 * Math.min(1, (s.time - g!.since) * 1.5); }
    this.mu.uO.value.set(r.x, 0, r.z); void t; void onboard; if (this.mist) (this.mist.material as THREE.ShaderMaterial).uniforms.uK.value = s.storm > 0.5 ? 1 : 0.6;
  }
  dispose(): void { this.owned.forEach((o) => o.dispose()); this.blobs.dispose(); this.treats.dispose(); this.root.removeFromParent(); }
}
const m4 = new THREE.Matrix4(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), sc = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), up = new THREE.Vector3(0, 1, 0);
