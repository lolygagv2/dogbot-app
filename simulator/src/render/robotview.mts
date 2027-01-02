import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Simulation } from '../sim/simulation.mts';
import { makeProbe, patchLit } from './lighting.mts';
/** The WIM-Z model with moving tracks, turret, treat tray and lights. */
export class RobotView {
  readonly root = new THREE.Group(); readonly probe = makeProbe(); readonly lens = new THREE.Object3D(); readonly head = new THREE.Group();
  private pan!: THREE.Object3D; private tilt!: THREE.Object3D; private cleats!: THREE.InstancedMesh; private led!: THREE.MeshStandardMaterial; private lamp!: THREE.MeshStandardMaterial; private owned: { dispose(): void }[] = []; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1); headMesh!: THREE.Object3D;
  async load(base: string, L: GLTFLoader): Promise<void> {
    const g = (await L.loadAsync(`${base}assets/robot.glb`)).scene; this.root.add(g);
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const s = m.material as THREE.MeshStandardMaterial; s.vertexColors = true; m.castShadow = m.receiveShadow = true; this.owned.push(m.geometry, s);
      if (s.userData.done) return; s.userData.done = true;
      if (s.name === 'led_ring') { this.led = s; s.color.set(0x888888); s.emissive.set(0xffffff); s.emissiveIntensity = 1.2; } if (s.name === 'front_lamp') { this.lamp = s; s.emissive.set(0xffe2b0); s.emissiveIntensity = 1.5; }
      s.envMapIntensity = s.metalness > 0.5 ? 1.5 : 1.15; patchLit(s, 'probe', this.probe); });
    this.pan = g.getObjectByName('pan')!; this.tilt = g.getObjectByName('tilt')!; this.headMesh = g.getObjectByName('robot_head')!; const le = g.getObjectByName('lens_eye')!; le.add(this.lens);
    const N = 34, bg = new THREE.BoxGeometry(0.0475, 0.0045, 0.0085), bm = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.85 }); patchLit(bm, 'probe', this.probe); this.cleats = new THREE.InstancedMesh(bg, bm, N * 2); this.cleats.castShadow = true; this.cleats.frustumCulled = false; this.owned.push(bg, bm); this.root.add(this.cleats);
  }
  private tracks(l: number, r: number): void {
    const R = 0.0392, CY = 0.118, CZ = 0.042, arc = Math.PI * R, len = 4 * CY + 2 * arc, N = this.cleats.count / 2;
    for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) {
      let d = ((i / N) * len + (s ? r : l)) % len; if (d < 0) d += len; let z: number, y: number, a: number;
      // travel: along the ground backwards, up round the rear, forwards on top, down round the nose
      if (d < 2 * CY) { z = CY - d; y = CZ - R; a = 0; } else if (d < 2 * CY + arc) { a = (d - 2 * CY) / R; z = -CY - Math.sin(a) * R; y = CZ - Math.cos(a) * R; } else if (d < 4 * CY + arc) { z = -CY + (d - 2 * CY - arc); y = CZ + R; a = Math.PI; } else { a = Math.PI + (d - 4 * CY - arc) / R; z = CY - Math.sin(a) * R; y = CZ - Math.cos(a) * R; }
      this.m.compose(this.v.set(s ? -0.124 : 0.124, y, z), this.q.setFromEuler(this.e.set(a, 0, 0)), this.one); this.cleats.setMatrixAt(s * N + i, this.m);
    }
    this.cleats.instanceMatrix.needsUpdate = true;
  }
  update(s: Simulation, t: number, visible: boolean): void {
    const r = s.robot; this.root.position.set(r.x, 0, r.z); this.root.rotation.y = r.yaw; this.pan.rotation.y = (r.pan * Math.PI) / 180; this.tilt.rotation.x = (-r.tilt * Math.PI) / 180;
    if (r.moving) { this.root.position.y = Math.abs(Math.sin(r.trackL * 90)) * 0.0006; } if (visible) this.tracks(r.trackL, r.trackR);
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.2), sg = s.guardian.stage !== 'idle'; const c = r.charging ? [0.5, 1, 0.55] : sg ? [0.35, 0.75, 1] : r.mode === 'silent_guardian' ? [0.55, 0.85, 1] : r.mode === 'coach' ? [1, 0.75, 0.35] : [1, 1, 1];
    this.led.emissive.setRGB(c[0], c[1], c[2]); this.led.emissiveIntensity = sg ? 2.2 + pulse * 1.5 : r.charging ? 0.8 + pulse : 1.3; this.lamp.emissiveIntensity = r.lightsOn ? 2 : 0.2; this.root.updateMatrixWorld(true);
  }
  dispose(): void { this.owned.forEach((o) => o.dispose()); }
}
