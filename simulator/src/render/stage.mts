import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { EnvConfig } from '../config/environment.mts';
import { G, patchLit, ProbeUniforms } from './lighting.mts';
import type { Layout } from '../sim/world.mts';
import { clamp } from '../core/geom.mts';

/** Extra surface behaviour by material name, kept out of the exported assets. */
const TWEAK: Record<string, (m: THREE.MeshStandardMaterial) => void> = {
  floor_oak: (m) => { m.envMapIntensity = 1.1; }, checker: (m) => { m.envMapIntensity = 1.5; },
};

export class Stage {
  readonly scene = new THREE.Scene(); readonly root = new THREE.Group();
  /** position-only copy of the static world used for sun shadows: one draw call */
  caster: THREE.Mesh | null = null;
  readonly glow: THREE.MeshStandardMaterial[] = []; readonly glass: THREE.Mesh[] = []; door: THREE.Object3D | null = null; tv: THREE.MeshBasicMaterial | null = null; led: THREE.MeshStandardMaterial | null = null;
  readonly named = new Map<string, THREE.Object3D>();
  private probe: { d: Uint8ClampedArray; n: number } | null = null; private owned: { dispose(): void }[] = [];
  tris = 0;
  layout: Layout; env: EnvConfig;
  constructor(layout: Layout, env: EnvConfig) { this.layout = layout; this.env = env; this.scene.add(this.root); this.scene.matrixWorldAutoUpdate = true; }

  static loaders(r: THREE.WebGLRenderer, base: string): { gltf: GLTFLoader; ktx: KTX2Loader } {
    const ktx = new KTX2Loader().setTranscoderPath(`${base}basis/`).detectSupport(r).setWorkerLimit(2);
    return { ktx, gltf: new GLTFLoader().setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder) };
  }
  async load(base: string, L: { gltf: GLTFLoader }, aniso: number): Promise<void> {
    const id = this.env.id, tl = new THREE.TextureLoader();
    const [g, lm, pi] = await Promise.all([L.gltf.loadAsync(`${base}assets/${id}.glb`), tl.loadAsync(`${base}assets/${id}_lm.webp`), new THREE.ImageLoader().loadAsync(`${base}assets/${id}_probe.webp`)]);
    lm.channel = 1; lm.flipY = false; lm.colorSpace = THREE.NoColorSpace; lm.generateMipmaps = false; lm.minFilter = THREE.LinearFilter; lm.anisotropy = 1; this.owned.push(lm);
    const c = document.createElement('canvas'); c.width = c.height = pi.width; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(pi, 0, 0); this.probe = { d: x.getImageData(0, 0, pi.width, pi.width).data, n: pi.width };
    const meshes: THREE.Mesh[] = []; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    const seen = new Map<THREE.Material, THREE.Material>(); const solid: THREE.BufferGeometry[] = [];
    for (const m of meshes) {
      const geo = m.geometry, src = m.material as THREE.MeshStandardMaterial; const top = this.topName(m, g.scene); m.matrixAutoUpdate = false;
      this.tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      if (/^(static|props)/.test(top)) {
        const vertex = top.startsWith('props');
        if (vertex && geo.attributes.color) { geo.setAttribute('bake', geo.attributes.color); geo.deleteAttribute('color'); }
        let mat = seen.get(src) as THREE.MeshStandardMaterial | undefined;
        if (!mat) {
          mat = src; mat.vertexColors = false; if (!vertex) { mat.lightMap = lm; mat.lightMapIntensity = 1; }
          for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) { t.anisotropy = aniso; }
          if (mat.transparent || mat.alphaTest > 0) { mat.transparent = false; mat.alphaTest = 0.42; mat.alphaToCoverage = true; mat.side = THREE.DoubleSide; }
          mat.metalnessMap = mat.metalness === 0 ? null : mat.metalnessMap; mat.aoMap = null; mat.normalScale.multiplyScalar(vertex ? 1 : 0.9);
          TWEAK[mat.name]?.(mat); patchLit(mat, vertex ? 'vertex' : 'map'); seen.set(src, mat); this.owned.push(mat);
        }
        m.material = mat; m.receiveShadow = true; this.named.set(`${top}:${mat.name}`, m);
        const pos = this.positions(geo, m.matrixWorld); solid.push(pos);
      } else this.special(m, top, src);
      this.owned.push(geo);
    }
    const merged = mergeGeometries(solid, false); solid.forEach((q) => q.dispose());
    const cm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }); this.caster = new THREE.Mesh(merged, cm); this.caster.castShadow = true; this.caster.matrixAutoUpdate = false; this.caster.frustumCulled = false; this.owned.push(merged, cm);
    this.root.add(g.scene, this.caster);
  }
  private topName(o: THREE.Object3D, root: THREE.Object3D): string { let n = o; while (n.parent && n.parent !== root) n = n.parent; return n.name; }
  /** dequantised, world-space positions */
  private positions(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
    const p = g.attributes.position, a = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; }
    const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(a, 3)); o.setIndex(g.index ? [...g.index.array] : [...Array(p.count).keys()]); return o;
  }
  private special(m: THREE.Mesh, top: string, src: THREE.MeshStandardMaterial): void {
    if (/glass/.test(top)) {
      const mat = glassMaterial(this.env.storm > 0); m.material = mat; m.renderOrder = 5; this.glass.push(m); this.owned.push(mat);
    } else if (/lampglow/.test(top)) {
      const mat = new THREE.MeshStandardMaterial({ color: 0xd9d0c0, roughness: 0.9, side: THREE.DoubleSide, emissive: new THREE.Color(...this.env.lampColor), emissiveIntensity: 0 }); patchLit(mat, 'probe', staticProbe(this, m)); mat.userData.base = /pendant|globe|candle|flame/.test(top) ? 5 : 1.5; m.material = mat; this.glow.push(mat); this.owned.push(mat);
    } else if (top === 'tv_screen') { const mat = new THREE.MeshBasicMaterial({ color: 0x050506 }); m.material = mat; this.tv = mat; this.owned.push(mat); }
    else if (top === 'dock_led') { const mat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffffff, emissiveIntensity: 1.2 }); patchLit(mat, 'probe', staticProbe(this, m)); m.material = mat; this.led = mat; this.owned.push(mat); }
    else {
      patchLit(src, 'probe', staticProbe(this, m)); m.receiveShadow = m.castShadow = true; this.owned.push(src);
      if (top === 'front_door' || /door_dyn/.test(top)) { let n: THREE.Object3D = m; while (n.parent && n.name !== top) n = n.parent; this.door = n; m.matrixAutoUpdate = true; }
    }
    this.named.set(top, m);
  }
  /** Three light groups at a floor position, decoded to linear. */
  sample(x: number, z: number, out: [number, number, number]): void {
    const p = this.layout.probe, q = this.probe; if (!p || !q) { out[0] = out[1] = out[2] = 0.3; return; }
    const u = clamp(((x - p.x0) / (p.x1 - p.x0)) * q.n - 0.5, 0, q.n - 1.001), v = clamp(((z - p.z0) / (p.z1 - p.z0)) * q.n - 0.5, 0, q.n - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    for (let c = 0; c < 3; c++) { const g = (a: number, b: number): number => { const k = q.d[(b * q.n + a) * 4 + c] / 255; return k * k; }; out[c] = (g(i, j) * (1 - fu) + g(i + 1, j) * fu) * (1 - fv) + (g(i, j + 1) * (1 - fu) + g(i + 1, j + 1) * fu) * fv; }
  }
  dispose(): void {
    const tex = new Set<THREE.Texture>(); for (const o of this.owned) { for (const v of Object.values(o)) if (v instanceof THREE.Texture) tex.add(v); o.dispose(); } tex.forEach((t) => t.dispose()); this.scene.clear();
  }
}
function staticProbe(s: Stage, m: THREE.Mesh): ProbeUniforms {
  const p: ProbeUniforms = { uUp: { value: new THREE.Color() }, uDown: { value: new THREE.Color() }, uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Color(0, 0, 0) } };
  m.userData.probe = p; statics.push({ s, m, p }); return p;
}
/** non-baked fixtures (doors) relit whenever the light changes */
export const statics: { s: Stage; m: THREE.Mesh; p: ProbeUniforms }[] = [];

function glassMaterial(rain: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: G.uTime, uSky: { value: new THREE.Color() }, uRain: { value: rain ? 1 : 0 } },
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec2 vU; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; vN = normalize(mat3(modelMatrix)*normal); vU = abs(vN.x) > 0.5 ? w.zy : w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vP; varying vec3 vN; varying vec2 vU; uniform float uTime, uRain; uniform vec3 uSky;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float drops(vec2 p, float s, float sp){ p.x *= s; float c = floor(p.x); float o = h(vec2(c, 3.0)); p.y = p.y * s * 0.35 + uTime * sp * (0.4 + o) + o * 9.0; float r = floor(p.y); vec2 f = fract(p) - 0.5; float n = h(vec2(c, r)); f.x += (n - 0.5) * 0.5; float d = smoothstep(0.16, 0.05, length(f * vec2(1.0, 0.55)) ); float tr = smoothstep(0.07, 0.0, abs(f.x)) * smoothstep(-0.1, 0.5, f.y) * 0.45; return (d + tr) * step(0.45, n); }
      void main(){ vec3 V = normalize(cameraPosition - vP); float f = pow(1.0 - abs(dot(V, vN)), 4.0);
        float a = 0.02 + f * 0.45; vec3 c = uSky * (0.25 + f * 0.8);
        if (uRain > 0.01) { float w = drops(vU, 26.0, 0.9) + drops(vU + 3.7, 41.0, 0.55) * 0.7; c += uSky * w * 3.0 * uRain; a += w * 0.5 * uRain; }
        gl_FragColor = vec4(c, clamp(a, 0.0, 0.9)); }`,
  });
}
