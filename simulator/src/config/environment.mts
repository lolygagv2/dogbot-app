import type { DogProfile } from '../sim/dog.mts';
import type { Scene } from '../sim/guided.mts';
import type { Simulation } from '../sim/simulation.mts';
/** One moment of the light schedule. Colours are linear RGB multipliers; angles are degrees. */
export interface LightKey {
  t: number; // minutes, may pass 1440
  sky: [number, number, number]; // light that enters through the windows
  sun: [number, number, number]; az: number; el: number; // direct sun or moon; az from +Z towards +X
  lamps: number; // 0..1
  zenith: [number, number, number]; horizon: [number, number, number];
  exposure: number; stars?: number;
}
export interface EnvConfig {
  id: 'apartment' | 'mansion';
  dogs: DogProfile[]; scenes: Scene[];
  /** rooms WIM-Z visits on patrol */
  patrol: string[];
  /** world minutes per real second in the tour and in free play */
  liveRate: number; freeRate: number;
  storm: number; lampColor: [number, number, number]; fog: number; backdrop: 'city' | 'forest';
  light: LightKey[];
  free(s: Simulation): void; ambient(s: Simulation): void;
}
