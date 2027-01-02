import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { en } from '../../simulator/src/i18n/en.mts';
const root = `${process.cwd().replace(/\/simulator$/, '')}/simulator`, have = new Set(fs.readdirSync(`${root}/public/sounds`).map((f) => f.replace('.mp3', ''))), code = fs.readFileSync(`${root}/src/audio/audio.mts`, 'utf8');
describe('recorded sounds', () => {
  it('has a voice line for every cue a player can press, both modes and Talk', () => { for (const k of Object.keys(en).filter((q) => q.startsWith('cue.'))) expect(have.has(`v_${k.slice(4)}`), k).toBe(true); for (const k of ['coach', 'guardian', 'talk']) expect(have.has(`v_${k}`)).toBe(true); });
  it('has every clip the two places ask for, and ships nothing unused', () => { const want = new Set([...'sit laydown spin speak come quiet good coach guardian talk'.split(' ').map((n) => `v_${n}`), 'theme_apartment', 'theme_mansion', 'classical', 'z_eat', 'z_pant', ...[0, 1, 2].flatMap((i) => [`z_growl${i}`, `z_bark${i}`]), ...Array.from({ length: 10 }, (_, i) => `pom${i}`)]); expect([...have].sort()).toEqual([...want].sort()); for (const n of ['theme_apartment', 'z_eat', 'z_pant', 'classical']) expect(code).toContain(`'${n}'`); });
});
