import { clamp, P2 } from '../core/geom.mts';

export interface Collider { x: number; z: number; hx: number; hz: number; rot: number; y0: number; y1: number; tag: string }
export interface Room { name: string; label: string; x0: number; x1: number; z0: number; z1: number }
export interface Spot { x: number; z: number; yaw: number }
export interface Perch extends Spot { name: string; y: number; fx: number; fz: number }
export interface Lamp { x: number; y: number; z: number; power: number; color: [number, number, number]; flicker: number; group: number }
export interface Layout {
  colliders: Collider[]; rooms: Room[]; points: Record<string, Spot>; perches: Perch[]; lamps: Lamp[];
  windows: { axis: 'x' | 'y'; a0: number; a1: number; y0: number; y1: number; at: number }[];
  bounds: { x0: number; x1: number; z0: number; z1: number }; height: number;
  probe?: { x0: number; x1: number; z0: number; z1: number; n: number };
  [k: string]: unknown;
}

interface Box extends Collider { c: number; s: number }
interface Grid { w: number; h: number; free: Uint8Array; region: Int32Array; main: number }

/** Static geometry queries: collision, line of sight and path finding. */
export class World {
  readonly layout: Layout;
  private boxes: Box[];
  private grids = new Map<string, Grid>();
  readonly cell: number;
  constructor(layout: Layout) {
    this.layout = layout;
    this.boxes = layout.colliders.map((c) => ({ ...c, c: Math.cos(c.rot), s: Math.sin(c.rot) }));
    const b = layout.bounds;
    this.cell = Math.max(b.x1 - b.x0, b.z1 - b.z0) > 16 ? 0.10 : 0.06;
  }

  /** Signed push needed to move a circle out of one box, or null. */
  private sep(b: Box, x: number, z: number, r: number): { x: number; z: number; d: number } | null {
    const dx = x - b.x, dz = z - b.z;
    const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c; // world -> box axes
    const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
    let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
    if (d >= r) return null;
    let push: number;
    if (d > 1e-6) { ex /= d; ez /= d; push = r - d; }
    else { // centre inside: leave through the nearest face
      const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz);
      if (px < pz) { ex = lx < 0 ? -1 : 1; ez = 0; push = px + r; } else { ex = 0; ez = lz < 0 ? -1 : 1; push = pz + r; }
      d = 0;
    }
    return { x: (ex * b.c + ez * b.s) * push, z: (-ex * b.s + ez * b.c) * push, d };
  }
  /** Push a circle out of everything up to `top` metres high. */
  resolve(x: number, z: number, r: number, skip?: (tag: string) => boolean, top = 0.28): { x: number; z: number; hit: boolean } {
    let hit = false;
    for (let it = 0; it < 4; it++) {
      let any = false;
      for (const b of this.boxes) {
        if (b.y0 > top || skip?.(b.tag)) continue;
        if (Math.abs(x - b.x) > b.hx + b.hz + r || Math.abs(z - b.z) > b.hx + b.hz + r) continue;
        const p = this.sep(b, x, z, r);
        if (p) { x += p.x; z += p.z; any = hit = true; }
      }
      if (!any) break;
    }
    return { x, z, hit };
  }
  /** Is the straight line between two points clear of anything taller than `h`? */
  sees(ax: number, az: number, bx: number, bz: number, h: number, skip?: (tag: string) => boolean): boolean {
    return this.cast(ax, az, bx, bz, h, skip) >= 1;
  }
  /** Fraction of the segment that is clear (1 = all of it). */
  cast(ax: number, az: number, bx: number, bz: number, h: number, skip?: (tag: string) => boolean, pad = 0): number {
    let best = 1;
    for (const b of this.boxes) {
      if (b.y1 < h || b.y0 > h || skip?.(b.tag)) continue;
      const f = (px: number, pz: number): [number, number] => { const dx = px - b.x, dz = pz - b.z; return [dx * b.c - dz * b.s, dx * b.s + dz * b.c]; };
      const [x0, z0] = f(ax, az), [x1, z1] = f(bx, bz);
      let t0 = 0, t1 = 1, ok = true;
      for (const [p, d, e] of [[x0, x1 - x0, b.hx + pad], [z0, z1 - z0, b.hz + pad]]) {
        if (Math.abs(d) < 1e-9) { if (Math.abs(p) > e) { ok = false; break; } continue; }
        let a = (-e - p) / d, c = (e - p) / d; if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        if (t0 > t1) { ok = false; break; }
      }
      if (ok && t0 < best) best = t0;
    }
    return best;
  }
  roomAt(x: number, z: number): string | null {
    for (const r of this.layout.rooms) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.name;
    return null;
  }

  // ---- navigation ------------------------------------------------------
  private grid(r: number, dog: boolean): Grid {
    const key = `${r.toFixed(3)}${dog}`; let g = this.grids.get(key);
    if (g) return g;
    const b = this.layout.bounds, c = this.cell, w = Math.ceil((b.x1 - b.x0) / c), h = Math.ceil((b.z1 - b.z0) / c);
    const free = new Uint8Array(w * h).fill(1);
    for (const q of this.boxes) {
      if (q.y0 > 0.6 || (dog && q.tag === 'dogbed')) continue;
      const e = Math.hypot(q.hx, q.hz) + r;
      const i0 = Math.max(0, Math.floor((q.x - e - b.x0) / c)), i1 = Math.min(w - 1, Math.ceil((q.x + e - b.x0) / c));
      const j0 = Math.max(0, Math.floor((q.z - e - b.z0) / c)), j1 = Math.min(h - 1, Math.ceil((q.z + e - b.z0) / c));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (free[j * w + i] && this.sep(q, b.x0 + (i + 0.5) * c, b.z0 + (j + 0.5) * c, r)) free[j * w + i] = 0;
    }
    // connected regions: a target in a closed room must never be chosen
    const region = new Int32Array(w * h).fill(-1); const size: number[] = []; const st: number[] = [];
    for (let s = 0; s < w * h; s++) {
      if (!free[s] || region[s] >= 0) continue;
      const id = size.length; let n = 0; st.push(s); region[s] = id;
      while (st.length) { const k = st.pop()!; n++; const x = k % w; for (const q of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (q >= 0 && q < w * h && free[q] && region[q] < 0) { region[q] = id; st.push(q); } }
      size.push(n);
    }
    g = { w, h, free, region, main: size.indexOf(Math.max(...size, 0)) };
    this.grids.set(key, g);
    return g;
  }
  private at(x: number, z: number, g: Grid): number { const b = this.layout.bounds, c = this.cell; return clamp(Math.floor((z - b.z0) / c), 0, g.h - 1) * g.w + clamp(Math.floor((x - b.x0) / c), 0, g.w - 1); }
  private pos(k: number, g: Grid): P2 { const b = this.layout.bounds, c = this.cell; return { x: b.x0 + ((k % g.w) + 0.5) * c, z: b.z0 + (Math.floor(k / g.w) + 0.5) * c }; }
  /** Nearest reachable floor cell. */
  private near(x: number, z: number, g: Grid): number {
    const k = this.at(x, z, g); if (g.free[k] && g.region[k] === g.main) return k;
    const x0 = k % g.w, z0 = Math.floor(k / g.w); let best = -1, bd = Infinity;
    for (let r = 1; r < 60; r++) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const a = x0 + i, b = z0 + j; if (a < 0 || b < 0 || a >= g.w || b >= g.h) continue;
        const q = b * g.w + a; if (g.free[q] && g.region[q] === g.main) { const d = i * i + j * j; if (d < bd) { bd = d; best = q; } }
      }
      if (best >= 0 && bd <= r * r) return best;
    }
    return best >= 0 ? best : k;
  }
  isFree(x: number, z: number, r: number, dog = true): boolean { const g = this.grid(r, dog), k = this.at(x, z, g); return g.free[k] === 1 && g.region[k] === g.main; }
  nearestFree(x: number, z: number, r: number, dog = true): P2 { if (this.isFree(x, z, r, dog)) return { x, z }; const g = this.grid(r, dog); return this.pos(this.near(x, z, g), g); }
  private clear(ax: number, az: number, bx: number, bz: number, g: Grid): boolean {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (this.cell * 0.5));
    for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (!g.free[this.at(ax + (bx - ax) * t, az + (bz - az) * t, g)]) return false; }
    return true;
  }
  /** A* over the floor, then string-pulled. Always ends at a reachable point. */
  path(ax: number, az: number, bx: number, bz: number, r: number, dog = true): P2[] {
    const g = this.grid(r, dog), s = this.near(ax, az, g), e = this.near(bx, bz, g), { w, h } = g;
    const end = e === this.at(bx, bz, g) ? { x: bx, z: bz } : this.pos(e, g);
    if (this.clear(ax, az, end.x, end.z, g)) return [end];
    const cost = new Float32Array(w * h).fill(Infinity), from = new Int32Array(w * h).fill(-1), done = new Uint8Array(w * h);
    const ex = e % w, ez = Math.floor(e / w);
    const H = (k: number): number => { const dx = Math.abs((k % w) - ex), dz = Math.abs(Math.floor(k / w) - ez); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); };
    const heap: [number, number][] = [[H(s), s]]; cost[s] = 0;
    const push = (n: [number, number]): void => { let i = heap.push(n) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= n[0]) break; heap[i] = heap[p]; i = p; } heap[i] = n; };
    const pop = (): [number, number] => { const top = heap[0], l = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= l[0]) break; heap[i] = heap[c]; i = c; } heap[i] = l; } return top; };
    while (heap.length) {
      const k = pop()[1]; if (k === e) break; if (done[k]) continue; done[k] = 1;
      const x = k % w, z = Math.floor(k / w);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        if (!i && !j) continue; const a = x + i, b = z + j; if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const q = b * w + a; if (!g.free[q] || (i && j && (!g.free[z * w + a] || !g.free[b * w + x]))) continue;
        const c = cost[k] + (i && j ? 1.4142 : 1); if (c < cost[q]) { cost[q] = c; from[q] = k; push([c + H(q), q]); }
      }
    }
    if (from[e] < 0) return [this.pos(s, g)];
    const pts: P2[] = [end]; for (let k = from[e]; k >= 0 && k !== s; k = from[k]) pts.push(this.pos(k, g));
    pts.reverse();
    const out: P2[] = []; let cx = ax, cz = az, i = 0;
    while (i < pts.length) { let j = pts.length - 1; while (j > i && !this.clear(cx, cz, pts[j].x, pts[j].z, g)) j = j - i > 24 ? i + ((j - i) * 0.8 | 0) : j - 1; out.push(pts[j]); cx = pts[j].x; cz = pts[j].z; i = j + 1; }
    return out;
  }
}
