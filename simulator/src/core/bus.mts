import type { Params } from '../i18n/index.mts';
/** Everything that happens in the simulation, in one typed list. */
export interface SimEvents {
  'bark': { dog: string; growl?: boolean };
  'whine': { dog: string };
  'treat.dispensed': { left: number; by: 'user' | 'guardian' };
  'treat.landed': { id: number };
  'treat.eaten': { dog: string; id: number };
  'treat.refused': { reason: 'empty' | 'barking' | 'busy' };
  'notify': { id: number; icon: NoticeIcon; title: string; body: string; p?: Params; action?: string };
  'notify.open': { id: number; action?: string };
  'activity': { key: string; p?: Params };
  'objective': { done: boolean };
  'scene.start': { id: string; index: number };
  'scene.complete': { id: string; index: number };
  'demo.finished': { skipped: number };
  'time.jump': { from: number; to: number };
  'time.arrived': { at: number };
  'command': { type: string; payload: Record<string, unknown> };
  'cue': { cue: Cue; by: 'user' | 'guardian' };
  'trick': { dog: string; cue: Cue; ok: boolean };
  'mode': { mode: Mode };
  'bump': { speed: number };
  'dock': { on: boolean };
  'photo': { dogs: string[] };
  'sound': { name: Sound; x?: number; z?: number; gain?: number };
  'dog.pose': { dog: string; posture: string };
  'guardian': { stage: 'heard' | 'cue' | 'quiet' | 'reward' | 'giveup'; dog?: string };
  'tamed': { dog: string };
  'lightning': { power: number };
  'restage': Record<string, never>;
}
export type NoticeIcon = 'bell' | 'paw' | 'shield' | 'battery' | 'moon' | 'chart' | 'bolt' | 'camera';
export type Cue = 'sit' | 'laydown' | 'spin' | 'speak' | 'come' | 'quiet' | 'good';
export type Mode = 'manual' | 'silent_guardian' | 'coach' | 'idle' | 'patrol';
export type Sound = 'doorbell' | 'knock' | 'door' | 'thunder' | 'chime' | 'creak' | 'clock' | 'squeak' | 'music' | 'voice' | 'talk' | 'dock' | 'dispense' | 'land' | 'munch' | 'servo' | 'tap' | 'success' | 'shutter' | 'howl' | 'page';

type Fn<K extends keyof SimEvents> = (e: SimEvents[K]) => void;
export class Bus {
  private m = new Map<string, Set<(e: never) => void>>();
  private any = new Set<(k: keyof SimEvents, e: unknown) => void>();
  on<K extends keyof SimEvents>(k: K, f: Fn<K>): () => void {
    let s = this.m.get(k); if (!s) this.m.set(k, (s = new Set())); s.add(f as never); return () => s.delete(f as never);
  }
  onAny(f: (k: keyof SimEvents, e: unknown) => void): () => void { this.any.add(f); return () => this.any.delete(f); }
  emit<K extends keyof SimEvents>(k: K, e: SimEvents[K]): void { for (const f of [...(this.m.get(k) ?? [])]) (f as Fn<K>)(e); for (const f of [...this.any]) f(k, e); }
  clear(): void { this.m.clear(); this.any.clear(); }
}
