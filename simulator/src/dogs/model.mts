import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { G, makeProbe, patchLit, ProbeUniforms } from '../render/lighting.mts';
import { furMaterial, FurUniforms, setShells, shellGeometry, uvScale } from '../render/fur.mts';
import { DogRig } from './rig.mts';
import type { DogLook } from './looks.mts';

export interface DogModel {
  root: THREE.Group; rig: DogRig; probe: ProbeUniforms; fur: FurUniforms;
  setShells(n: number): void; update(dt: number): void; dispose(): void;
}

const cache = new Map<string, Promise<THREE.Group>>();
export const clearDogCache = () => cache.clear();
const texCache = new Map<string, Promise<THREE.Texture>>();
const tex = (url: string, srgb = false) => {
  let p = texCache.get(url);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url).then((t) => { t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.NoColorSpace; return t; });
    texCache.set(url, p);
  }
  return p;
};

/** Eyes: sphere with its pole forward; uv.y is the angle from the pupil. */
function eyeMaterial(look: DogLook, probe: ProbeUniforms): { m: THREE.MeshStandardMaterial; lid: { value: number } } {
  const lid = { value: 0 };
  const m = new THREE.MeshStandardMaterial({ roughness: look.eye.rough, metalness: 0, envMapIntensity: 1.2 });
  const U = { uLid: lid, uIris: { value: new THREE.Color(look.eye.iris) }, uSclera: { value: new THREE.Color(look.eye.sclera) }, uLidC: { value: new THREE.Color(look.eye.lid) }, uPup: { value: look.eye.pupil }, uGlow: { value: look.eye.shine } };
  patchLit(m, 'probe', probe, (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vEuv;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEuv = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vEuv; uniform float uLid, uPup, uGlow; uniform vec3 uIris, uSclera, uLidC; float lidM;')
      .replace('#include <map_fragment>', `
        float th = vEuv.y * PI, ph = vEuv.x * 2.0 * PI;
        float ey = sin(th) * sin(ph);
        lidM = smoothstep(0.02, -0.02, 1.0 - 1.85 * uLid - ey - 0.12 * abs(sin(th) * cos(ph)));
        vec3 ec = mix(uIris * (0.7 + 0.5 * sin(ph * 23.0) * sin(ph * 7.0) * 0.4), uIris * 0.25, smoothstep(0.55, 0.82, th));
        ec = mix(vec3(0.004), ec, smoothstep(uPup - 0.06, uPup + 0.05, th));
        ec = mix(ec, uSclera, smoothstep(0.82, 0.95, th));
        diffuseColor.rgb = mix(ec, uLidC, lidM);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 0.8, lidM);')
      .replace('#include <emissivemap_fragment>', `
        // a fixed catch-light keeps the eyes alive, tapetum glows back in the IR beam
        { vec3 R_ = reflect(-normalize(vViewPosition), normalize(vNormal));
          float c_ = smoothstep(0.955, 0.985, dot(R_, normalize(vec3(0.35, 0.75, 0.55))));
          totalEmissiveRadiance += (vec3(0.55) * c_ * (0.15 + dot(uUp, vec3(0.5)) + uIR * 0.15) + vec3(uGlow) * uIR * smoothstep(1.0, 0.1, th) * 0.6) * (1.0 - lidM); }`);
  });
  return { m, lid };
}

export async function loadDog(base: string, look: DogLook, shells: number): Promise<DogModel> {
  const url = `${base}${look.kind}.glb`;
  if (!cache.has(url)) cache.set(url, new GLTFLoader().loadAsync(url).then((g) => g.scene as THREE.Group));
  const src = await cache.get(url)!;
  const inner = skClone(src) as THREE.Group;
  const root = new THREE.Group();
  root.add(inner);
  root.scale.setScalar(look.scale);
  const probe = makeProbe();
  const [map, map2] = look.kind === 'pom'
    ? [await tex(`${base}pom_mask.webp`), undefined]
    : await Promise.all([tex(`${base}dobe_${look.variant}_col.webp`, true), tex(`${base}dobe_${look.variant}_hrf.webp`)]);
  let fur!: FurUniforms, geo!: THREE.InstancedBufferGeometry, lid = { value: 0 };
  const owned: { dispose(): void }[] = [];
  const meshes: THREE.SkinnedMesh[] = [];
  inner.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  for (const m of meshes) {
    m.frustumCulled = false; // the rig moves far from the bind-pose bounds; culled per dog instead
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat.name === 'coat') {
      const body = m.geometry;
      const sc = uvScale(body);
      geo = shellGeometry(body, 24); setShells(geo, shells);
      const f = furMaterial({ ...look.coat, kind: look.kind, map, map2 }, probe, sc);
      fur = f.u; m.geometry = geo; m.material = f.mat; m.castShadow = false; m.receiveShadow = true;
      owned.push(geo, f.mat);
      // one-layer inflated caster: shells in the shadow pass would be wasted work
      const cast = m.clone() as THREE.SkinnedMesh;
      cast.geometry = body; cast.castShadow = true; cast.receiveShadow = false;
      const cm = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
      cast.material = cm; owned.push(cm);
      cast.bind(m.skeleton, m.bindMatrix);
      const dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      dm.onBeforeCompile = (s) => {
        s.uniforms.uLen = f.u.uLen as THREE.IUniform;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _fur; uniform float uLen;')
          .replace('#include <begin_vertex>', 'vec3 transformed = position + normal * _fur.w * uLen * 0.5;');
      };
      cast.customDepthMaterial = dm; owned.push(dm);
      m.parent!.add(cast);
    } else if (mat.name === 'eye') {
      const e = eyeMaterial(look, probe); m.material = e.m; lid = e.lid; owned.push(e.m);
    } else {
      const c = mat.clone(); if (c.name === 'nose') c.roughness = 0.55; patchLit(c, 'probe', probe); m.material = c; owned.push(c);
    }
  }
  const rig = new DogRig(inner, look.kind);
  if (look.collar) addCollar(rig, look, probe, owned);
  return {
    root, rig, probe, fur,
    setShells: (n) => { setShells(geo, n); },
    update(dt) { rig.update(dt, inner); lid.value = rig.lid; },
    dispose() { owned.forEach((d) => d.dispose()); root.removeFromParent(); },
  };
}

function addCollar(rig: DogRig, look: DogLook, probe: ProbeUniforms, owned: { dispose(): void }[]): void {
  const c = look.collar!;
  const neck = rig.bones.find((b) => b.name === 'neck')!;
  const g = new THREE.TorusGeometry(c.r, c.w, 6, 40);
  g.scale(1, 1.08, c.flat);
  const m = new THREE.MeshStandardMaterial({ color: c.color, roughness: 0.75, metalness: 0 });
  patchLit(m, 'probe', probe);
  const t = new THREE.Mesh(g, m);
  t.position.set(...c.pos); t.rotation.x = c.pitch;
  neck.add(t); owned.push(g, m);
  const tg = new THREE.CylinderGeometry(c.tag, c.tag, c.tag * 0.22, 20);
  const tm = new THREE.MeshStandardMaterial({ color: c.tagColor, roughness: c.worn ? 0.7 : 0.25, metalness: 1 });
  patchLit(tm, 'probe', probe);
  const tag = new THREE.Mesh(tg, tm);
  tag.rotation.x = Math.PI / 2; tag.position.set(0, -c.r * 1.08 - c.tag * 0.9, c.w * 0.5);
  t.add(tag); owned.push(tg, tm);
  if (c.studs) {
    const sg = new THREE.ConeGeometry(c.w * 0.55, c.w * 1.5, 5);
    const im = new THREE.InstancedMesh(sg, tm, 14);
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
      M4.compose(new THREE.Vector3(Math.cos(a) * (c.r + c.w), Math.sin(a) * (c.r + c.w) * 1.08, 0), q, new THREE.Vector3(1, i % 5 === 3 ? 0.2 : 1, 1));
      im.setMatrixAt(i, M4);
    }
    t.add(im); owned.push(sg, im);
  }
  void G;
}
