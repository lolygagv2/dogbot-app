import * as THREE from 'three';
import { G, ProbeUniforms } from './lighting.mts';

/** Tileable strand map: R = strand cone height, G = per-strand tint. */
let strandTex: THREE.DataTexture | null = null;
export function strandTexture(): THREE.DataTexture {
  if (strandTex) return strandTex;
  const N = 256, C = 36; // C x C strands per tile
  const data = new Uint8Array(N * N * 4);
  let seed = 1234567;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pts: number[][] = [];
  for (let i = 0; i < C * C; i++) pts.push([(i % C + 0.1 + rnd() * 0.8) / C, (Math.floor(i / C) + 0.1 + rnd() * 0.8) / C, 0.35 + 0.65 * Math.pow(rnd(), 0.7), rnd()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = (x + 0.5) / N, v = (y + 0.5) / N;
    let best = 0, tint = 0.5;
    const cx = Math.floor(u * C), cy = Math.floor(v * C);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = pts[((cy + j + C) % C) * C + ((cx + i + C) % C)];
      let dx = Math.abs(u - p[0]), dy = Math.abs(v - p[1]);
      dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const h = p[2] * (1 - Math.sqrt(dx * dx + dy * dy) * C / 0.92);
      if (h > best) { best = h; tint = p[3]; }
    }
    const o = (y * N + x) * 4;
    data[o] = Math.max(0, best) * 255; data[o + 1] = tint * 255; data[o + 2] = 0; data[o + 3] = 255;
  }
  strandTex = new THREE.DataTexture(data, N, N);
  strandTex.wrapS = strandTex.wrapT = THREE.RepeatWrapping;
  strandTex.generateMipmaps = true;
  strandTex.minFilter = THREE.LinearMipmapLinearFilter;
  strandTex.magFilter = THREE.LinearFilter;
  strandTex.anisotropy = 4;
  strandTex.needsUpdate = true;
  return strandTex;
}

export interface Coat {
  kind: 'pom' | 'dobe';
  base: number; accent: number; skin: number; pink: number;
  len: number; //      fur length multiplier
  density: number; //  strands per metre / 36
  rootDark: number; // how dark the undercoat gets
  map: THREE.Texture; // pom: masks, dobe: painted albedo
  map2?: THREE.Texture; // dobe: height / roughness / fur coverage
}

export interface FurUniforms { [k: string]: { value: unknown } }

/** World metres per UV unit, so strand density is physical on any mesh. */
export function uvScale(g: THREE.BufferGeometry): number {
  const p = g.attributes.position, u = g.attributes.uv, ix = g.index!;
  let a3 = 0, a2 = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let i = 0; i < ix.count; i += 3) {
    const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
    A.fromBufferAttribute(p, a); B.fromBufferAttribute(p, b).sub(A); C.fromBufferAttribute(p, c).sub(A);
    a3 += B.cross(C).length();
    a2 += Math.abs((u.getX(b) - u.getX(a)) * (u.getY(c) - u.getY(a)) - (u.getX(c) - u.getX(a)) * (u.getY(b) - u.getY(a)));
  }
  return Math.sqrt(a3 / a2);
}

export function furMaterial(coat: Coat, probe: ProbeUniforms, scale: number): { mat: THREE.MeshLambertMaterial; u: FurUniforms } {
  const u: FurUniforms = {
    uStrand: { value: strandTexture() }, uMap: { value: coat.map }, uMap2: { value: coat.map2 ?? coat.map },
    uBase: { value: new THREE.Color(coat.base) }, uAccent: { value: new THREE.Color(coat.accent) },
    uSkin: { value: new THREE.Color(coat.skin) }, uPink: { value: new THREE.Color(coat.pink) },
    uLen: { value: coat.len }, uDens: { value: coat.density * scale }, uRoot: { value: coat.rootDark },
    uShells: { value: 16 }, uHackle: { value: 0 },
  };
  const mat = new THREE.MeshLambertMaterial({ side: THREE.FrontSide });
  mat.alphaToCoverage = true;
  const dobe = coat.kind === 'dobe';
  mat.customProgramCacheKey = () => 'fur-' + coat.kind;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, probe, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 _fur; attribute float aShell;
      uniform float uLen, uHackle, uTime, uWind;
      varying float vH; varying vec2 vFuv; varying vec3 vWPos, vWNor; varying float vLen;`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = position;
        vH = aShell; vFuv = uv;
        float flen = _fur.w * uLen;
        ${dobe ? 'flen *= 1.0 + uHackle * smoothstep(0.012, 0.022, _fur.w);' : ''}
        vLen = flen;
        float h_ = aShell;
        // strands rise along the normal, then lie over into the groom direction
        vec3 dir_ = normal * (1.0 - ${dobe ? '0.55' : '0.42'} * h_) + _fur.xyz * h_ * ${dobe ? '0.95' : '0.80'};
        ${dobe ? 'dir_ = mix(dir_, normal, uHackle * 0.7 * smoothstep(0.012, 0.022, _fur.w));' : ''}
        float sway_ = sin(uTime * 2.1 + position.x * 40.0 + position.z * 30.0) * 0.06 + uWind * 0.1;
        dir_ += vec3(sway_, -0.10 * h_, sway_ * 0.5) * h_;
        transformed += dir_ * h_ * flen;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNor = inverseTransformDirection(normalize(transformedNormal), viewMatrix);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uStrand, uMap, uMap2;
      uniform vec3 uBase, uAccent, uSkin, uPink, uUp, uDown, uKeyDir, uKeyCol, uIRPos;
      uniform float uDens, uRoot, uIR, uTime, uShells;
      varying float vH; varying vec2 vFuv; varying vec3 vWPos, vWNor; varying float vLen;
      float furTip; float bare_;`)
      .replace('#include <map_fragment>', `
        vec2 suv = vFuv * uDens;
        // clumps: neighbouring strands lean towards a shared tip
        vec2 cl = texture2D(uStrand, suv * 0.17).rg;
        vec2 cl2 = texture2D(uStrand, suv * 0.17 + 0.37).rg;
        suv += (vec2(cl.r, cl2.r) - 0.3) * vH * vH * ${dobe ? '0.06' : '0.20'};
        vec4 st = texture2D(uStrand, suv);
        float cover = 1.0;
        ${dobe ? 'vec3 m2 = texture2D(uMap2, vFuv).rgb; cover = m2.b; bare_ = 1.0 - m2.b;' : 'vec3 mk = texture2D(uMap, vFuv).rgb; bare_ = max(mk.g, mk.b);'}
        float a_ = 1.0;
        if (vH > 0.0) {
          if (vLen < 0.0012 || cover < vH * 0.9) discard;
          // dither the layer height so close-ups show strands, not slices
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float hh = vH + (ign - 0.5) / uShells;
          float edge = fwidth(st.r) * 0.7 + 0.03;
          a_ = smoothstep(hh - edge, hh + edge, st.r * ${dobe ? 'cover * 1.15' : '1.12 * (0.72 + 0.55 * cl.r)'});
          if (a_ < 0.30) discard;
        }
        furTip = vH;
        ${dobe
          ? 'vec3 col_ = texture2D(uMap, vFuv).rgb; col_ = pow(col_, vec3(2.2)); col_ *= mix(1.0, 0.75 + 0.6 * st.g, step(0.001, vH)) * (1.0 + 0.5 * vH);'
          : `vec3 col_ = mix(uBase, uAccent, mk.r);
             col_ *= 0.90 + 0.20 * st.g;
             col_ = mix(col_, uPink, mk.b * 0.75 * (1.0 - vH));
             col_ = mix(col_, uSkin, mk.g);
             float fl_ = smoothstep(0.003, 0.016, vLen);
             col_ *= mix(1.0, mix(uRoot, 1.06, smoothstep(0.0, 0.85, vH)), fl_ * (1.0 - mk.g));`}
        diffuseColor = vec4(col_, a_);`)
      .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>`)
      .replace('#include <lights_fragment_maps>', `
        { vec3 N_ = normalize(vWNor);
          float u_ = N_.y * 0.5 + 0.5;
          irradiance = mix(uDown, uUp, u_ * u_ * (3.0 - 2.0 * u_));
          irradiance += uKeyCol * max(dot(N_, uKeyDir) * 0.6 + 0.4, 0.0);
          // light scattering through the silhouette fringe
          vec3 V_ = normalize(cameraPosition - vWPos);
          float rim = pow(1.0 - max(dot(N_, V_), 0.0), 3.0) * (0.25 + 0.75 * vH);
          irradiance += (uUp * 0.55 + uKeyCol * max(dot(-V_, uKeyDir) * 0.5 + 0.5, 0.0) * 1.1) * rim * ${dobe ? '0.45' : '1.0'};
          if (uIR > 0.0) { vec3 t_ = uIRPos - vWPos; float d2 = dot(t_, t_); irradiance += vec3(uIR * (0.25 + 0.75 * max(dot(N_, normalize(t_)), 0.0)) / (0.35 + d2 * 0.55)); }
        }`);
  };
  return { mat, u };
}

/** Wrap a skinned geometry for instanced shells (one draw call per coat). */
export function shellGeometry(src: THREE.BufferGeometry, maxShells: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.index = src.index;
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]);
  const a = new Float32Array(maxShells + 1);
  g.setAttribute('aShell', new THREE.InstancedBufferAttribute(a, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 1.2);
  setShells(g, maxShells);
  return g;
}

export function setShells(g: THREE.InstancedBufferGeometry, n: number): void {
  const a = g.attributes.aShell as THREE.InstancedBufferAttribute;
  n = Math.min(n, a.count - 1);
  for (let i = 0; i <= n; i++) a.setX(i, i / n);
  a.needsUpdate = true;
  g.instanceCount = n + 1;
}
