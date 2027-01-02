import * as THREE from 'three';

/**
 * Light model shared by every material in the simulator.
 *
 * Static geometry carries a three-channel bake (one channel per light group,
 * sqrt-encoded) in either a lightmap (uv1) or the vertex colour. The runtime
 * only changes the three group colours, so a whole day passes for the price
 * of three uniforms. Moving things are lit by a probe (up / down ambient), one
 * dominant lamp, and the real-time sun with shadows.
 */
export const G = {
  uLm0: { value: new THREE.Color(1, 1, 1) }, // group 0: sky / moon through the windows
  uLm1: { value: new THREE.Color(0, 0, 0) }, // group 1: sun bounce / lightning
  uLm2: { value: new THREE.Color(0, 0, 0) }, // group 2: lamps / candles
  uIR: { value: 0 }, //                          onboard infrared illuminator
  uIRPos: { value: new THREE.Vector3() },
  uTime: { value: 0 },
  uWind: { value: 0 },
};

export interface ProbeUniforms {
  uUp: { value: THREE.Color };
  uDown: { value: THREE.Color };
  uKeyDir: { value: THREE.Vector3 };
  uKeyCol: { value: THREE.Color };
}

export const makeProbe = (): ProbeUniforms => ({
  uUp: { value: new THREE.Color(0.6, 0.6, 0.6) },
  uDown: { value: new THREE.Color(0.25, 0.22, 0.2) },
  uKeyDir: { value: new THREE.Vector3(0.3, 0.8, 0.5).normalize() },
  uKeyCol: { value: new THREE.Color(0, 0, 0) },
});

const VARY = 'varying vec3 vWPos;\nvarying vec3 vWNor;\n';
const WPOS = `
  #ifdef USE_SKINNING
    vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vec4 wp_ = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      wp_ = instanceMatrix * wp_;
    #endif
    vWPos = (modelMatrix * wp_).xyz;
  #endif
  vWNor = inverseTransformDirection(normalize(transformedNormal), viewMatrix);
`;
const IR = `
  if (uIR > 0.0) {
    vec3 toIR = uIRPos - vWPos;
    float d2 = dot(toIR, toIR);
    float f = max(dot(normal, normalize((viewMatrix * vec4(toIR, 0.0)).xyz)), 0.0) * 0.85 + 0.15;
    irradiance += vec3(uIR * f / (0.35 + d2 * 0.55));
  }
`;

export type BakeKind = 'map' | 'vertex' | 'probe';

/** Patch a built-in lit material into the shared light model. */
export function patchLit(mat: THREE.Material, kind: BakeKind, probe?: ProbeUniforms, extra?: (s: THREE.WebGLProgramParametersWithUniforms) => void): void {
  const key = kind + (extra ? extra.toString().length : '');
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G, probe ?? {});
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${VARY}${kind === 'vertex' ? 'attribute vec3 bake;\ncentroid varying vec3 vBake;\n' : ''}${kind === 'map' ? 'centroid varying vec2 vLmC;\n' : ''}`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${WPOS}${kind === 'vertex' ? 'vBake = bake;\n' : ''}${kind === 'map' ? 'vLmC = vLightMapUv;\n' : ''}`);
    const head = `${VARY}uniform vec3 uLm0, uLm1, uLm2, uIRPos;\nuniform float uIR, uTime;\n` +
      (kind === 'vertex' ? 'centroid varying vec3 vBake;\n' : kind === 'map' ? 'centroid varying vec2 vLmC;\n' : '') +
      (kind === 'probe' ? 'uniform vec3 uUp, uDown, uKeyDir, uKeyCol;\n' : '');
    const gi = kind === 'probe'
      ? `{ float u_ = vWNor.y * 0.5 + 0.5;
           irradiance += mix(uDown, uUp, u_ * u_ * (3.0 - 2.0 * u_));
           irradiance += uKeyCol * max(dot(normalize(vWNor), uKeyDir) * 0.75 + 0.25, 0.0); }`
      : `{ vec3 b_ = ${kind === 'map' ? 'texture2D(lightMap, vLmC).rgb' : 'max(vBake, 0.0)'}; b_ *= b_;
           bakeL = uLm0 * b_.r + uLm1 * b_.g + uLm2 * b_.b; irradiance += bakeL; }`;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${head}`)
      .replace('#include <lights_fragment_begin>', `vec3 bakeL = vec3(1.0);\n#include <lights_fragment_begin>\n`)
      .replace('#include <lights_fragment_maps>', `
        #if defined( RE_IndirectDiffuse )
          irradiance = vec3(0.0);
          ${gi}
          ${IR}
        #endif
        #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
          radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
          #ifdef USE_CLEARCOAT
            clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
          #endif
          ${kind === 'probe' ? 'bakeL = uUp * 0.8 + uDown * 0.4 + uKeyCol * 0.5;' : ''}
          { float k_ = clamp(dot(bakeL, vec3(0.4)) + uIR * 0.05, 0.03, 1.6); radiance *= k_;
          #ifdef USE_CLEARCOAT
            clearcoatRadiance *= k_;
          #endif
          }
        #endif`);
    extra?.(s);
  };
}
