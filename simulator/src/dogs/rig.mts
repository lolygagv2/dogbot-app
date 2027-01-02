import * as THREE from 'three';

/**
 * Procedural quadruped rig. Every bone orientation is computed in dog space
 * (Y up, +Z forward, ground at y = 0) and converted to local rotations at the
 * end, so gait, posture, gaze, tail and breathing layer without clip blending.
 */
export type Posture = 'stand' | 'sit' | 'lie' | 'sleep' | 'bow' | 'eat' | 'stalk' | 'beg';

const Q = THREE.Quaternion, V = THREE.Vector3;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);

/** All numbers are fractions of hip height unless they are angles (rad). */
interface Pose {
  hy: number; hz: number; pitch: number; bend: number; roll: number; curl: number;
  neck: number; head: number; // pitch: + is nose down
  fz: number; hzf: number; fy: number; spread: number; hock: number;
  crouch: number;
}
const P = (p: Partial<Pose>): Pose => ({ hy: 1, hz: 0, pitch: 0, bend: 0, roll: 0, curl: 0, neck: 0, head: 0, fz: 0, hzf: 0, fy: 0, spread: 0, hock: 0, crouch: 0, ...p });

const POSES: Record<'pom' | 'dobe', Record<Posture, Pose>> = {
  pom: {
    stand: P({}),
    sit: P({ hy: 0.50, hz: 0.10, pitch: -0.78, bend: 0.12, neck: 0.62, head: 0.12, fz: -0.06, hzf: 0.34, spread: 0.10, hock: 0.9 }),
    beg: P({ hy: 0.50, hz: 0.10, pitch: -0.86, bend: 0.10, neck: 0.50, head: -0.10, fz: -0.04, hzf: 0.34, spread: 0.10, hock: 0.9 }),
    lie: P({ hy: 0.46, hz: 0.02, pitch: 0.0, bend: -0.04, neck: -0.10, head: 0.05, fz: 0.34, hzf: 0.28, spread: 0.18, hock: 1.0, fy: 0.01 }),
    sleep: P({ hy: 0.43, pitch: 0.10, bend: 0.10, roll: 0.10, curl: 0.34, neck: 1.02, head: -0.28, fz: 0.30, hzf: 0.34, spread: 0.14, hock: 1.0 }),
    bow: P({ hy: 1.04, pitch: 0.50, bend: 0.10, neck: -0.75, head: -0.1, fz: 0.36, hzf: -0.06 }),
    eat: P({ hy: 1.0, pitch: 0.42, bend: 0.12, neck: 1.42, head: 0.30, fz: 0.20 }),
    stalk: P({ hy: 0.90, pitch: 0.06, neck: 0.55, head: 0.02 }),
  },
  dobe: {
    stand: P({}),
    sit: P({ hy: 0.43, hz: 0.20, pitch: -0.86, bend: 0.10, neck: 0.66, head: 0.05, fz: -0.06, hzf: 0.34, spread: 0.08, hock: 0.9 }),
    beg: P({ hy: 0.43, hz: 0.20, pitch: -0.90, bend: 0.08, neck: 0.55, head: -0.18, fz: -0.05, hzf: 0.34, spread: 0.08, hock: 0.9 }),
    lie: P({ hy: 0.27, hz: 0.05, pitch: -0.04, bend: -0.03, neck: 0.10, head: 0.10, fz: 0.52, hzf: 0.40, spread: 0.12, hock: 1.0, fy: 0.01 }),
    sleep: P({ hy: 0.245, pitch: 0.02, bend: 0.06, roll: 0.06, curl: 0.20, neck: 1.42, head: -0.80, fz: 0.50, hzf: 0.36, spread: 0.12, hock: 1.0 }),
    bow: P({ hy: 1.02, pitch: 0.52, bend: 0.10, neck: -0.70, head: -0.05, fz: 0.34 }),
    eat: P({ hy: 0.98, pitch: 0.40, bend: 0.14, neck: 1.72, head: 0.10, fz: 0.26 }),
    stalk: P({ hy: 0.88, pitch: 0.05, neck: 0.92, head: 0.04, crouch: 1 }),
  },
};

export interface RigInput {
  speed: number; //     forward m/s
  turn: number; //      yaw rate rad/s
  posture: Posture;
  look: THREE.Vector3 | null; // world-space gaze target
  wag: number; //       0..1
  tail: number; //      -1 tucked .. 1 high
  ears: number; //      -1 pinned .. 1 pricked
  mouth: number; //     0..1 open
  pant: number; //      0..1
  snarl: number; //     0..1 (tension: stiff legs, head low, trembling)
  tilt: number; //      head tilt rad
  lid: number; //       0 open .. 1 shut
}

export const restInput = (): RigInput => ({ speed: 0, turn: 0, posture: 'stand', look: null, wag: 0, tail: 0.5, ears: 0.6, mouth: 0, pant: 0, snarl: 0, tilt: 0, lid: 0 });

const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);
const ease = (x: number) => x * x * (3 - 2 * x);

interface Leg { a: number; b: number; c: number; d: number; front: boolean; side: 1 | -1; L1: number; L2: number; L3: number; L4: number; foot: THREE.Vector3; phase: number }

export class DogRig {
  readonly bones: THREE.Bone[];
  readonly input = restInput();
  private idx: Record<string, number> = {};
  private rest: THREE.Vector3[] = []; //      model-space rest joint positions
  private parent: number[] = [];
  private q: THREE.Quaternion[] = []; //      model-space orientation
  private p: THREE.Vector3[] = [];
  private legs: Leg[] = [];
  private pose: Pose;
  private gait = 0; private amp = 0; private t = Math.random() * 20;
  private bark = 0; private shake = 0;
  private yaw = 0; private pit = 0; private tilt = 0; private wagPh = 0; private wagA = 0; private tailC = 0.5; private ear = 0.6; private mouth = 0; private lean = 0; private snarl = 0;
  lid = 0;
  /** jump straight to the current posture instead of easing into it */
  snap = false;
  /** world-space head position after the last update */
  readonly headPos = new V();
  readonly mouthPos = new V();
  readonly H: number; // rest hip height
  readonly kind: 'pom' | 'dobe';

  constructor(root: THREE.Object3D, kind: 'pom' | 'dobe') {
    this.kind = kind;
    this.bones = [];
    root.traverse((o) => { if ((o as THREE.Bone).isBone) this.bones.push(o as THREE.Bone); });
    this.bones.forEach((b, i) => { this.idx[b.name] = i; });
    this.bones.forEach((b, i) => {
      const par = b.parent && (b.parent as THREE.Bone).isBone ? this.bones.indexOf(b.parent as THREE.Bone) : -1;
      this.parent[i] = par;
      this.rest[i] = b.position.clone().add(par >= 0 ? this.rest[par] : new V());
      this.q[i] = new Q(); this.p[i] = new V();
    });
    this.H = this.rest[this.idx.hips].y;
    this.bones[this.idx.head].scale.setScalar(kind === 'pom' ? 1.10 : 1.08);
    this.pose = { ...POSES[kind].stand };
    for (const [pre, front] of [['f', true], ['h', false]] as const) for (const [s, side] of [['L', 1], ['R', -1]] as const) {
      const [a, b, c, d] = [1, 2, 3, 4].map((n) => this.idx[`${pre}${n}_${s}`]);
      const r = this.rest;
      this.legs.push({ a, b, c, d, front, side, L1: r[a].distanceTo(r[b]), L2: r[b].distanceTo(r[c]), L3: r[c].distanceTo(r[d]), L4: r[d].y, foot: new V(r[d].x, 0, r[d].z), phase: 0 });
    }
  }

  /** One bark: jaw snap, chest jolt, small hop of the forequarters. */
  doBark(): void { this.bark = 1; }
  doShake(): void { this.shake = 1; }

  private setDir(i: number, dir: THREE.Vector3, roll?: THREE.Quaternion): void {
    const ch = this.bones.findIndex((_, j) => this.parent[j] === i);
    const rd = tmp.a.copy(this.rest[ch]).sub(this.rest[i]).normalize();
    this.q[i].setFromUnitVectors(rd, tmp.b.copy(dir).normalize());
    if (roll) this.q[i].multiply(roll);
  }
  private place(i: number): void {
    const par = this.parent[i];
    if (par < 0) return;
    this.p[i].copy(this.rest[i]).sub(this.rest[par]).applyQuaternion(this.q[par]).add(this.p[par]);
  }

  update(dt: number, root: THREE.Object3D): void {
    dt = Math.min(dt, 0.05);
    const I = this.input, H = this.H, ix = this.idx, pom = this.kind === 'pom';
    this.t += dt;
    const t = this.t;
    // ---- posture springs ----
    const goal = POSES[this.kind][I.posture];
    const k = I.posture === 'sleep' ? 3.2 : I.posture === 'eat' ? 7 : 5.5;
    const ps = this.pose as unknown as Record<string, number>;
    for (const key in goal) ps[key] = damp(ps[key], (goal as unknown as Record<string, number>)[key], k, dt);
    const ps_ = this.pose;
    // ---- gait ----
    const sp = Math.abs(I.speed) + Math.abs(I.turn) * H * 0.55;
    const moving = sp > 0.03;
    this.amp = damp(this.amp, moving ? 1 : 0, moving ? 9 : 7, dt);
    const fr = sp / Math.sqrt(9.8 * H); // Froude-like speed: picks walk, trot, canter
    const run = ease(THREE.MathUtils.clamp((fr - 0.42) / 0.35, 0, 1));
    const gallop = ease(THREE.MathUtils.clamp((fr - 1.15) / 0.5, 0, 1));
    const stride = H * (0.95 + 1.15 * THREE.MathUtils.clamp(fr, 0, 1.6));
    this.gait = (this.gait + (moving ? sp / stride : 0.0) * dt * Math.sign(I.speed || 1) + 1) % 1;
    const duty = THREE.MathUtils.lerp(0.66, 0.44, run);
    const lift = H * THREE.MathUtils.lerp(0.13, 0.24, run);
    this.lean = damp(this.lean, THREE.MathUtils.clamp(-I.turn * I.speed * 0.10, -0.22, 0.22), 6, dt);
    this.snarl = damp(this.snarl, I.snarl, 5, dt);
    const bob = this.amp * H * (Math.cos(this.gait * Math.PI * 4) * 0.022 * (0.4 + run) + gallop * Math.sin(this.gait * Math.PI * 2) * 0.05);
    const pitchG = this.amp * (gallop * Math.sin(this.gait * Math.PI * 2 + 1) * 0.16 + Math.sin(this.gait * Math.PI * 4 + 1) * 0.015);
    const breath = Math.sin(t * (I.posture === 'sleep' ? 1.6 : 2.4 + I.pant * 14)) * (0.006 + I.pant * 0.004);
    const tremble = this.snarl * Math.sin(t * 61) * 0.0035;
    this.bark = Math.max(0, this.bark - dt * 4.6);
    const bk = Math.sin(Math.min(1, 1 - this.bark) * Math.PI) * (this.bark > 0 ? 1 : 0);
    this.shake = Math.max(0, this.shake - dt * 1.1);
    const shk = this.shake > 0 ? Math.sin(t * 46) * 0.42 * Math.sin(this.shake * Math.PI) : 0;

    // ---- trunk ----
    const hips = ix.hips, spine = ix.spine, chest = ix.chest, neck = ix.neck, head = ix.head;
    const wagBody = Math.sin(this.wagPh) * this.wagA * (pom ? 0.10 : 0.07) * (1 - Math.min(1, ps_.curl));
    this.p[hips].set(wagBody * H * 0.25, H * (ps_.hy - 0.03 * this.snarl) + bob + tremble * H, this.rest[hips].z + H * ps_.hz);
    const e = tmp.e;
    const pitch0 = ps_.pitch + pitchG;
    this.q[hips].setFromEuler(e.set(pitch0, wagBody - ps_.curl * 0.55, this.lean + ps_.roll + shk * 0.5, 'YXZ'));
    this.q[spine].setFromEuler(e.set(pitch0 + ps_.bend * 0.5 - breath, ps_.curl * 0.10 - I.turn * 0.05, this.lean + ps_.roll * 0.8 + shk * 0.8, 'YXZ'));
    this.q[chest].setFromEuler(e.set(pitch0 * 0.96 + ps_.bend - bk * 0.05, ps_.curl * 0.75 + I.turn * 0.07, this.lean + ps_.roll * 0.5 + shk, 'YXZ'));
    this.place(spine); this.place(chest); this.place(neck);

    // ---- gaze ----
    let yawT = 0, pitT = 0;
    if (I.look && ps_.curl < 0.35) {
      const l = root.worldToLocal(tmp.l.copy(I.look)).sub(this.p[neck]);
      const s = root.scale.x; l.multiplyScalar(s > 0 ? 1 : 1);
      yawT = Math.atan2(l.x, l.z);
      if (Math.abs(yawT) > 2.3) yawT = 0; // behind: face front, body will turn
      yawT = THREE.MathUtils.clamp(yawT, -1.25, 1.25);
      pitT = THREE.MathUtils.clamp(-Math.atan2(l.y - (this.rest[head].y - this.rest[neck].y), Math.hypot(l.x, l.z)), -0.75, 0.75);
    } else if (I.posture !== 'sleep') {
      yawT = Math.sin(t * 0.31) * 0.22 + Math.sin(t * 0.83 + 2) * 0.10;
    }
    this.yaw = damp(this.yaw, yawT, 6.5, dt);
    this.pit = damp(this.pit, pitT, 6.5, dt);
    this.tilt = damp(this.tilt, I.tilt, 6, dt);
    const hb = this.amp * Math.sin(this.gait * Math.PI * 4 + 0.6) * 0.035;
    const headDown = ps_.neck + this.snarl * (pom ? 0.2 : 0.42);
    const eatNod = I.posture === 'eat' ? Math.sin(t * 15) * 0.05 * I.mouth : 0;
    this.q[neck].setFromEuler(e.set(headDown + pitch0 * 0.15 + this.pit * 0.35 + hb - bk * 0.16, this.yaw * 0.45 + ps_.curl * 1.35, shk * 0.9 + this.lean * 0.4, 'YXZ'));
    this.place(head);
    this.q[head].setFromEuler(e.set(ps_.head + (I.posture === 'eat' || I.posture === 'sleep' ? headDown * 0.35 : 0) + this.pit - hb * 0.6 - bk * 0.14 - this.snarl * 0.10 + eatNod, this.yaw + ps_.curl * 2.0, this.tilt + shk * 1.1 + ps_.curl * 0.25, 'YXZ'));

    // ---- jaw & ears ----
    this.mouth = damp(this.mouth, Math.max(I.mouth * (I.posture === 'eat' ? 0.5 + 0.5 * Math.sin(t * 17) : 1), I.pant * (0.55 + 0.14 * Math.sin(t * 15)), this.snarl * 0.32), 16, dt);
    const open = Math.max(this.mouth, bk) * (pom ? 0.46 : 0.50);
    this.place(ix.jaw); this.q[ix.jaw].copy(this.q[head]).multiply(tmp.q.setFromAxisAngle(X, open));
    this.ear = damp(this.ear, I.ears, 8, dt);
    const back = (1 - this.ear) * 0.42 + bk * 0.2;
    for (const s of [1, -1]) {
      const b = ix[s > 0 ? 'ear_L' : 'ear_R'];
      const tw = Math.max(0, Math.sin(t * 0.9 + s * 2) - 0.965) * 9;
      this.place(b);
      this.q[b].copy(this.q[head]).multiply(tmp.q.setFromEuler(e.set(-back, s * (0.1 - tw * 0.5), -s * back * 0.75, 'YXZ')));
    }
    this.lid = damp(this.lid, Math.max(I.lid, Math.sin(t * 0.37 + Math.sin(t * 0.11) * 3) > 0.992 ? 1 : 0), I.lid > 0.5 ? 4 : 22, dt);

    // ---- tail ----
    this.wagA = damp(this.wagA, I.wag, 4, dt);
    this.wagPh += dt * (7 + 11 * this.wagA);
    this.tailC = damp(this.tailC, I.tail, 4, dt);
    const sw = Math.sin(this.wagPh);
    for (let i = 1; i <= 4; i++) {
      const b = ix['tail' + i];
      this.place(b);
      const lag = Math.sin(this.wagPh - i * 0.55) * this.wagA;
      if (pom) {
        // plume lies over the back; drops when asleep or unsure
        const drop = (1 - THREE.MathUtils.clamp(this.tailC, 0, 1)) * (0.55 + i * 0.12) + ps_.curl * 0.6;
        this.q[b].setFromEuler(e.set(pitch0 * 0.8 - drop * 0.9, lag * 0.28 + ps_.curl * 1.1, lag * (0.25 + 0.16 * i), 'YXZ'));
      } else {
        const up = (this.tailC * 0.62 + (this.tailC < 0 ? this.tailC * 0.5 : 0)) * (0.55 + i * 0.18);
        this.q[b].setFromEuler(e.set(Math.max(-0.2, pitch0) + up, lag * (0.38 + i * 0.13) + ps_.curl * i * 0.35, 0, 'YXZ'));
        // rest the tail on the floor instead of through it
        const nx = i < 4 ? tmp.a.copy(this.rest[ix['tail' + (i + 1)]]).sub(this.rest[b]) : tmp.a.set(0, -0.08, -0.003);
        for (let n = 0; n < 14; n++) {
          if (tmp.b.copy(nx).applyQuaternion(this.q[b]).y + this.p[b].y > H * 0.035) break;
          this.q[b].multiply(tmp.q.setFromAxisAngle(X, 0.13));
        }
      }
    }
    void sw;

    // ---- legs ----
    for (const L of this.legs) {
      const r = this.rest;
      // walk: lateral sequence; trot: diagonal pairs; gallop: fore pair then hind pair
      const w = L.front ? (L.side > 0 ? 0.25 : 0.75) : (L.side > 0 ? 0 : 0.5);
      const tr = (L.front ? L.side > 0 : L.side < 0) ? 0 : 0.5;
      const ga = (L.front ? 0 : 0.5) + (L.side > 0 ? 0 : 0.1);
      let off = THREE.MathUtils.lerp(w, tr + (tr < w - 0.5 ? 1 : 0), run);
      off = THREE.MathUtils.lerp(off, ga, gallop);
      const ph = (this.gait + off + 2) % 1;
      const S = stride * duty * this.amp;
      let fz: number, fy = 0, sw01 = 0;
      if (ph < duty) fz = 0.5 - ph / duty;
      else { sw01 = (ph - duty) / (1 - duty); fz = -0.5 + ease(sw01); fy = Math.sin(sw01 * Math.PI); }
      const par = L.front ? chest : hips;
      const baseZ = r[L.d].z + (L.front ? ps_.fz : ps_.hzf) * H + (L.front ? 0 : ps_.hz * H);
      const dirS = I.speed === 0 ? 0 : 1;
      const tx = -I.turn * (r[L.d].z) * 0.0;
      const foot = L.foot;
      const latTurn = THREE.MathUtils.clamp(I.turn * (L.front ? 1 : -1) * 0.12, -0.25, 0.25) * H * fz * this.amp * (dirS ? 0.4 : 1.4);
      foot.set(r[L.d].x * (1 + ps_.spread * (L.front ? 0.4 : 1)) + latTurn + tx, r[L.d].y + lift * fy * this.amp + ps_.fy * H, baseZ + fz * S * (dirS ? 1 : 0.35));
      if (ps_.curl > 0.02) { // tuck paws under a curled sleeper
        const c = ps_.curl; foot.x += c * H * (L.front ? 0.42 : 0.30); foot.z += L.front ? -c * H * 0.10 : c * H * 0.05;
      }
      if (L.front && bk > 0) foot.y += bk * H * 0.03;
      this.place(L.a);
      // pastern: paw joint -> wrist/hock. Folds in swing; lies flat when down.
      const flat = L.front ? THREE.MathUtils.clamp((0.72 - this.p[chest].y / r[chest].y) * 4, 0, 1) : ps_.hock;
      const fold = fy * this.amp * (L.front ? 1.0 : 0.55);
      const restAng = Math.atan2(r[L.c].z - r[L.d].z, r[L.c].y - r[L.d].y);
      const ang = L.front ? THREE.MathUtils.lerp(restAng, -1.50, flat) - fold * 1.0 : THREE.MathUtils.lerp(restAng, -1.45, flat) - fold * 0.9 + (ph < duty ? -Math.max(0, -fz) * 0.55 * this.amp : 0);
      const wrist = tmp.w.set(foot.x, foot.y + Math.cos(ang) * L.L3, foot.z + Math.sin(ang) * L.L3);
      wrist.y = Math.max(wrist.y, L.L4 * 0.9);
      // two-bone IK with an anatomical bend hint
      const A = this.p[L.a];
      const d = tmp.d.copy(wrist).sub(A);
      let D = d.length();
      const maxD = (L.L1 + L.L2) * 0.985;
      if (D > maxD) { d.multiplyScalar(maxD / D); D = maxD; wrist.copy(A).add(d); }
      D = Math.max(D, Math.abs(L.L1 - L.L2) + 1e-4);
      const cosA = THREE.MathUtils.clamp((L.L1 * L.L1 + D * D - L.L2 * L.L2) / (2 * L.L1 * D), -1, 1);
      const sinA = Math.sqrt(1 - cosA * cosA);
      const u = tmp.u.copy(d).normalize();
      const hint = tmp.h.set(L.side * (0.10 + ps_.spread * 1.2 + (L.front ? flat * 0.35 : 0)), flat * (L.front ? 0.85 : 0.1), L.front ? -1 : 1);
      hint.addScaledVector(u, -hint.dot(u)).normalize();
      const knee = tmp.k.copy(A).addScaledVector(u, L.L1 * cosA).addScaledVector(hint, L.L1 * sinA);
      this.setDir(L.a, tmp.v.copy(knee).sub(A));
      this.p[L.b].copy(knee);
      this.setDir(L.b, tmp.v.copy(wrist).sub(knee));
      this.p[L.c].copy(wrist);
      this.setDir(L.c, tmp.v.copy(foot).sub(wrist));
      this.p[L.d].copy(foot);
      this.q[L.d].setFromAxisAngle(X, fold * 0.9);
      void par;
    }

    // ---- model space -> local ----
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i], par = this.parent[i];
      if (par < 0) { b.position.copy(this.p[i]); b.quaternion.copy(this.q[i]); }
      else b.quaternion.copy(tmp.q.copy(this.q[par]).invert()).multiply(this.q[i]);
    }
    root.updateMatrixWorld(true);
    this.bones[head].getWorldPosition(this.headPos);
    this.mouthPos.copy(pom ? MP : MD).applyQuaternion(this.q[head]).add(this.p[head]);
    root.localToWorld(this.mouthPos);
  }
}
const MP = new V(0, -0.002, 0.092), MD = new V(0, -0.02, 0.26);
void Y; void Z;
const tmp = { a: new V(), b: new V(), d: new V(), h: new V(), k: new V(), l: new V(), u: new V(), v: new V(), w: new V(), q: new Q(), e: new THREE.Euler() };
