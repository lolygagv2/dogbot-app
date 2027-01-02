import fs from 'node:fs';
import { Simulation } from '../../simulator/src/sim/simulation.mts';
import { APARTMENT } from '../../simulator/src/env/apartment.mts';
import { MANSION } from '../../simulator/src/env/mansion.mts';
import { Player } from '../../simulator/src/dev/player.mts';

export const ENV = { apartment: APARTMENT, mansion: MANSION };
export const layout = (id: 'apartment' | 'mansion') => JSON.parse(fs.readFileSync(`${process.cwd().replace(/\/simulator$/, '')}/simulator/public/assets/${id}.layout.json`, 'utf8'));
export const make = (id: 'apartment' | 'mansion', guided = true, seed = 7) => new Simulation(ENV[id], layout(id), { guided, seed });

export { Player };
export function play(s: Simulation, p: Player, max = 600, each?: () => void): boolean { let end = false; s.bus.on('demo.finished', () => { end = true; }); while (!end && s.time < max) { p.update(); s.update(1 / 60); each?.(); } return end; }
