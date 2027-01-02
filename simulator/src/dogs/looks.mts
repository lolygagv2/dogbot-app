/** Appearance only. Personalities live with the behaviour engine. */
export interface DogLook {
  kind: 'pom' | 'dobe'; variant?: 'a' | 'b' | 'c'; scale: number;
  coat: { base: number; accent: number; skin: number; pink: number; len: number; density: number; rootDark: number };
  eye: { iris: number; sclera: number; lid: number; pupil: number; rough: number; shine: number };
  collar?: { r: number; w: number; flat: number; pos: [number, number, number]; pitch: number; color: number; tag: number; tagColor: number; worn?: boolean; studs?: boolean };
}
const POM_EYE = { iris: 0x1a0c05, sclera: 0x0d0806, lid: 0xc9b49a, pupil: 0.5, rough: 0.06, shine: 1.2 };
const DEAD_EYE = { iris: 0xaeb8b4, sclera: 0x8f8a78, lid: 0x1a1210, pupil: 0.16, rough: 0.12, shine: 3.0 };
const DOBE = { base: 0, accent: 0, skin: 0, pink: 0, len: 1, density: 16, rootDark: 1 };
const COLLAR = { r: 0.0735, w: 0.0070, flat: 1.9, pos: [0, 0.075, 0.046] as [number, number, number], pitch: -0.98, tag: 0.014, worn: true };

export const LOOKS: Record<string, DogLook> = {
  // Elsa: smaller, bright white, rose collar. Bezik: bigger ruff, warm cream, ink collar.
  elsa: { kind: 'pom', scale: 0.93, coat: { base: 0xf6f1ea, accent: 0xecdcc6, skin: 0x0c0908, pink: 0xd99a8c, len: 0.88, density: 13.5, rootDark: 0.66 }, eye: POM_EYE, collar: { r: 0.0610, w: 0.0042, flat: 1.6, pos: [0, 0.020, 0.012], pitch: -0.75, color: 0xb5475f, tag: 0.0085, tagColor: 0xc8a45a } },
  bezik: { kind: 'pom', scale: 1.08, coat: { base: 0xf1e2c9, accent: 0xdcb98a, skin: 0x0c0908, pink: 0xd39a86, len: 1.10, density: 12.5, rootDark: 0.62 }, eye: POM_EYE, collar: { r: 0.0610, w: 0.0045, flat: 1.6, pos: [0, 0.020, 0.012], pitch: -0.75, color: 0x1c1b1b, tag: 0.0085, tagColor: 0xc8a45a } },
  teddy: { kind: 'pom', scale: 0.97, coat: { base: 0xd9924a, accent: 0xa85c22, skin: 0x0c0908, pink: 0xc98a72, len: 1.0, density: 13, rootDark: 0.5 }, eye: POM_EYE, collar: { r: 0.0610, w: 0.0042, flat: 1.6, pos: [0, 0.020, 0.012], pitch: -0.75, color: 0x3d67a9, tag: 0.0085, tagColor: 0xd9d7d8 } },
  a: { kind: 'dobe', variant: 'a', scale: 1, coat: DOBE, eye: DEAD_EYE, collar: { ...COLLAR, color: 0x3a1512, tagColor: 0x6b5a3a, studs: true } },
  b: { kind: 'dobe', variant: 'b', scale: 0.95, coat: DOBE, eye: { ...DEAD_EYE, iris: 0xc4b98a }, collar: { ...COLLAR, color: 0x231d16, tagColor: 0x777067 } },
  c: { kind: 'dobe', variant: 'c', scale: 1.04, coat: DOBE, eye: { ...DEAD_EYE, iris: 0x9fb4c4 }, collar: { ...COLLAR, color: 0x15191c, tagColor: 0x5b4a33, studs: true } },
};
