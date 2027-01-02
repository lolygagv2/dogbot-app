import * as THREE from 'three';
/** HDR target with MSAA, small bloom pyramid, filmic grade, night vision and scene dips. */
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Post {
  readonly u = { tMain: { value: null as THREE.Texture | null }, tB0: { value: null as THREE.Texture | null }, tB1: { value: null as THREE.Texture | null }, uExp: { value: 1 }, uIR: { value: 0 }, uDip: { value: 0 }, uTime: { value: 0 }, uVig: { value: 0.32 }, uBloom: { value: 0.5 }, uRush: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uRes: { value: new THREE.Vector2(1, 1) }, uLens: { value: 0 } };
  private main!: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget[] = []; private q: THREE.Mesh; private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private fin: THREE.ShaderMaterial; private dn: THREE.ShaderMaterial; private bl: THREE.ShaderMaterial; private s = new THREE.Scene(); private samples = 4; private w = 0; private h = 0;
  constructor() {
    this.dn = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, p: { value: new THREE.Vector2() }, k: { value: 1 } }, vertexShader: VS, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 p; uniform float k; void main(){ vec3 c = texture2D(t, vUv + p*vec2(-1,-1)).rgb + texture2D(t, vUv + p*vec2(1,-1)).rgb + texture2D(t, vUv + p*vec2(-1,1)).rgb + texture2D(t, vUv + p*vec2(1,1)).rgb; c *= 0.25; c = min(c, vec3(12.0)); float l = dot(c, vec3(0.3,0.5,0.2)); gl_FragColor = vec4(c * mix(1.0, smoothstep(0.8, 2.6, l), k), 1.0); }' });
    this.bl = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null }, p: { value: new THREE.Vector2() } }, vertexShader: VS, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; uniform vec2 p; void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227; c += (texture2D(t, vUv + p*1.385).rgb + texture2D(t, vUv - p*1.385).rgb) * 0.316; c += (texture2D(t, vUv + p*3.23).rgb + texture2D(t, vUv - p*3.23).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }' });
    this.fin = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: this.u, vertexShader: VS, fragmentShader: `varying vec2 vUv; uniform sampler2D tMain, tB0, tB1; uniform float uExp, uIR, uDip, uTime, uVig, uBloom, uRush, uLens; uniform vec3 uTint; uniform vec2 uRes;
      vec3 film(vec3 x){ x *= 0.82; vec3 a = x * (x * 2.51 + 0.03), b = x * (x * 2.43 + 0.59) + 0.14; return clamp(a / b, 0.0, 1.0); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){ vec2 q = vUv - 0.5; float r2 = dot(q * vec2(1.0, uRes.y / uRes.x * 1.25), q * vec2(1.0, uRes.y / uRes.x * 1.25));
        vec2 uv = vUv; vec3 c;
        if (uRush > 0.01) { c = vec3(0.0); for (int i = 0; i < 5; i++) c += texture2D(tMain, vUv - q * float(i) * 0.008 * uRush).rgb; c *= 0.2; } else c = texture2D(tMain, uv).rgb;
        vec3 bl = texture2D(tB0, uv).rgb * 0.6 + texture2D(tB1, uv).rgb * 0.8; c += bl * uBloom * 0.35;
        c *= uExp * uTint; 
        if (uIR > 0.01) { float l = dot(c, vec3(0.42, 0.42, 0.16)); l = l / (l + 0.55) * 1.35; float g = h(floor(vUv * uRes * 0.6) + fract(uTime) * 61.0) - 0.5; vec3 ir = vec3(l) * vec3(0.93, 1.0, 0.97) + g * 0.05 * (1.0 - l * 0.6); c = mix(c, ir * ir * 1.1, uIR); }
        c *= 1.0 - uVig * smoothstep(0.08, 0.42, r2);
        c = film(c); c = pow(c, vec3(1.0 / 2.2)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
        c += (h(vUv * uRes + fract(uTime)) - 0.5) * 0.012; c *= 1.0 - uDip;
        gl_FragColor = vec4(c, 1.0); }` });
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fin); this.q.frustumCulled = false; this.s.add(this.q);
  }
  size(w: number, h: number, samples: number, bloom: boolean): void {
    w = Math.max(2, w | 0); h = Math.max(2, h | 0); if (w === this.w && h === this.h && samples === this.samples && this.main) return;
    this.w = w; this.h = h; this.samples = samples; this.main?.dispose(); this.b.forEach((t) => t.dispose());
    this.main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false });
    const t = (d: number): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(Math.max(2, w >> d), Math.max(2, h >> d), { type: THREE.HalfFloatType, depthBuffer: false });
    this.b = [t(2), t(2), t(4), t(4)]; this.u.uBloom.value = bloom ? 0.5 : 0; this.u.uRes.value.set(w, h);
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void { this.q.material = m; r.setRenderTarget(to); r.render(this.s, this.cam); }
  render(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera): void {
    r.setRenderTarget(this.main); r.render(scene, cam); const calls = r.info.render.calls, tris = r.info.render.triangles;
    if (this.u.uBloom.value > 0) {
      const [a, b, c, d] = this.b, D = this.dn.uniforms, B = this.bl.uniforms;
      D.t.value = this.main.texture; D.p.value.set(1 / this.w, 1 / this.h); D.k.value = 1; this.pass(r, this.dn, a); B.t.value = a.texture; B.p.value.set(1 / a.width, 0); this.pass(r, this.bl, b); B.t.value = b.texture; B.p.value.set(0, 1 / a.height); this.pass(r, this.bl, a);
      D.t.value = a.texture; D.p.value.set(1 / a.width, 1 / a.height); D.k.value = 0; this.pass(r, this.dn, c); B.t.value = c.texture; B.p.value.set(1 / c.width, 0); this.pass(r, this.bl, d); B.t.value = d.texture; B.p.value.set(0, 1 / c.height); this.pass(r, this.bl, c);
    }
    this.u.tMain.value = this.main.texture; this.u.tB0.value = this.b[0].texture; this.u.tB1.value = this.b[2].texture; this.pass(r, this.fin, null); this.calls = calls; this.tris = tris;
  }
  calls = 0; tris = 0;
  dispose(): void { this.main?.dispose(); this.b.forEach((t) => t.dispose()); this.fin.dispose(); this.dn.dispose(); this.bl.dispose(); this.q.geometry.dispose(); }
}
