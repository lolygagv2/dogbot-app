import * as THREE from 'three';
import { G } from './lighting.mts';
/** Out-of-focus world beyond the windows: sky, clouds, sun or moon, and a skyline or a tree line. */
export class Sky {
  readonly mesh: THREE.Mesh; readonly u = { uTime: G.uTime, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uStars: { value: 0 }, uFlash: { value: 0 }, uCloud: { value: 0.45 }, uCity: { value: 1 }, uLit: { value: 0 }, uGain: { value: 1 } };
  constructor(city: boolean, storm: number) {
    this.u.uCity.value = city ? 1 : 0; this.u.uCloud.value = storm > 0 ? 0.95 : 0.42;
    const m = new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uZen, uHor, uSunD, uSunC; uniform float uTime, uStars, uFlash, uCloud, uCity, uLit, uGain;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fb(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
      void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.0);
        vec3 c = mix(uHor, uZen, pow(smoothstep(-0.02, 0.62, d.y), 0.62));
        float sd = max(dot(d, uSunD), 0.0); c += uSunC * (pow(sd, 6.0) * 0.10 + pow(sd, 60.0) * 0.35);
        float disc = smoothstep(0.9992, 0.9997, sd) ; 
        vec2 cp = d.xz / (y + 0.16) * 1.1 + uTime * 0.006; float cl = smoothstep(1.0 - uCloud, 1.35 - uCloud * 0.5, fb(cp) + 0.25);
        vec3 cc = mix(uHor * 1.25, uZen * 1.6 + uSunC * 0.10, 0.4) + uFlash * vec3(0.55, 0.62, 0.85) * (0.3 + fb(cp * 1.7));
        c += uStars * step(0.9985, h(floor(d.xz / (y + 0.3) * 260.0))) * 0.35 * (1.0 - cl);
        c += uSunC * disc * 6.0 * (1.0 - cl); c = mix(c, cc, cl * smoothstep(0.02, 0.25, d.y) * 0.85);
        float az = atan(d.x, d.z); 
        if (uCity > 0.5) {
          for (int k = 0; k < 3; k++) { float fk = float(k); float w = 13.0 + fk * 7.0; float id = floor(az * w + fk * 5.3); float bh = (0.03 + 0.15 * h(vec2(id, fk + 2.0)) * (1.0 - fk * 0.22)) * (0.75 + 0.5 * n(vec2(az * 1.3, fk)));
            float e = 0.012; float fx = fract(az * w + fk * 5.3); float m = smoothstep(bh + e, bh - e, d.y) * smoothstep(0.0, 0.07, fx) * smoothstep(1.0, 0.93, fx);
            vec3 bc = mix(vec3(0.20, 0.20, 0.21), vec3(0.36, 0.29, 0.23), h(vec2(id, 7.0))) * (uHor * 0.55 + uZen * 0.5 + uSunC * 0.05) * (0.75 + fk * 0.15);
            vec2 wn = vec2(fx * 6.0, d.y * 130.0); float on = step(0.62, h(floor(wn) + id * 3.1)) * smoothstep(0.5, 0.2, abs(fract(wn.x) - 0.5)) * smoothstep(0.5, 0.2, abs(fract(wn.y) - 0.5));
            bc += on * uLit * vec3(0.9, 0.55, 0.25) * 0.55; bc = mix(bc, uHor * 0.8, 0.10 + fk * 0.16); c = mix(c, bc, m); }
          float tl = 0.015 + 0.05 * fb(vec2(az * 7.0, 1.0)); float gr = smoothstep(tl + 0.012, tl - 0.012, d.y);
          float dn = clamp(-d.y * 2.2, 0.0, 1.0); vec2 gp = vec2(az * (16.0 - dn * 9.0), d.y * 22.0); float lf = fb(gp) * 0.65 + fb(gp * 2.7 + 5.0) * 0.35;
          vec3 tc = mix(vec3(0.05, 0.085, 0.03), vec3(0.22, 0.30, 0.10), smoothstep(0.25, 0.75, lf)) * (uHor * 0.45 + uZen * 0.75 + uSunC * 0.10);
          tc = mix(tc, vec3(0.34, 0.32, 0.30) * (uHor * 0.5 + uSunC * 0.07), smoothstep(0.62, 0.72, n(vec2(az * 5.0, d.y * 9.0))) * smoothstep(0.0, 0.2, dn) * 0.7);
          tc = mix(tc, uHor * 0.8, 0.45 * (1.0 - dn)); c = mix(c, tc, gr);
        } else {
          for (int k = 2; k >= 0; k--) { float fk = float(k); float s = 15.0 + fk * 13.0; float m = 0.0;
            float ridge = 0.045 + 0.05 * fb(vec2(az * 3.0 + fk * 4.0, 2.0)) + fk * 0.03;
            for (int j = -1; j <= 1; j++) { float x = az * s + fk * 9.0; float id = floor(x) + float(j); float r1 = h(vec2(id, fk)), r2 = h(vec2(id + 7.0, fk + 3.0)); float fx = abs(x - id - 0.5 - (r2 - 0.5) * 0.7); float th = (0.13 + 0.17 * r1) * (1.0 - fk * 0.12);
              float v = (th - d.y) / th; float rag = n(vec2(x * 16.0, d.y * (110.0 + 40.0 * r1) + id * 9.0)); float hw = (0.06 + 0.62 * pow(clamp(v, 0.0, 1.0), 0.85)) * (0.62 + 0.5 * rag) * step(0.0, v); m = max(m, smoothstep(0.05, -0.05, fx - hw) * smoothstep(-0.01, 0.06, v)); }
            m = max(m, smoothstep(0.014, -0.014, d.y - ridge)); c = mix(c, uHor * (0.09 + fk * 0.17) + uFlash * 0.03, m); }
          float mist = smoothstep(0.16, 0.0, abs(d.y - 0.01)) * (0.5 + 0.5 * fb(vec2(az * 5.0 + uTime * 0.02, d.y * 9.0))); c = mix(c, uHor * 0.8 + uFlash * 0.12, mist * 0.55);
        }
        gl_FragColor = vec4(c * uGain, 1.0); }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -10;
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
