# Environment guide

A place is three things: a Blender script, a story file and two strings files. The engine is shared.

## Change a room

1. Edit `simulator/tools/build_apartment.py` or `build_mansion.py`. Units are metres. `box`, `cyl` and `prop` place things; `collider(...)` decides where the robot and dogs cannot go; named points (`start`, `dock`, ...) go into the layout file.
2. Point `tools/env.sh` at Blender 4.5, KTX-Software 4.4 and a Python environment with numpy, scipy and Pillow.
3. The first time only: `python tools/fetch_assets.py`, `python tools/prep_textures.py`, and `python tools/make_paintings.py`.
4. `tools/build.sh apartment 1536 64` bakes the light and writes the packed files to `public/assets`. Use `1024 12` for a quick draft.
5. `npm test` proves that the whole story can still be played. Then run `npm run build`.

Two rules learned the hard way: nothing visible should be thinner than 2 cm on a face that catches light (it bakes black), and keep the scene below about 220,000 triangles.

## Change a story

Scenes are in `simulator/src/env/<place>.mts`. Each has a start time and a script that waits for real events in the simulated world:

```ts
yield* s.task({ key: 'g.sit', p: { dog: 'Bezik' }, hint: 'coach', cue: 'sit' },
  s.once('trick', (e) => e.cue === 'sit' && e.ok));
```

- A scene ends when its script ends. Time then jumps to the next scene by itself.
- Never complete a scene on a timer alone if the player is meant to do something.
- Never reward a barking dog. A test checks this.
- `hint` chooses which control is highlighted. All text goes in `src/i18n/en.mts` and `ko.mts`. A test checks that they match.

Light through the day is the `light` table in the same file: sun, sky, lamp and exposure values by time.

## Add a place

Copy a story file, add it to `ENVS` in `src/app/session.mts`, add its card in `src/ui/screens.mts`, write its build script, then run `node tools/media.mjs still <place>` and `node tools/media.mjs video <place>` for its preview.

## Add a dog

Body shapes are made by `tools/sculpt.py` and `tools/make_dogs.py`. Colours are in `src/dogs/looks.mts`. Personality (energy, obedience, how much it barks, favourite pastimes, voice) is in the place's story file.

## Licences

Only use assets that allow commercial use. Add names to `tools/models.txt` or `tools/texs.txt`, then run `python tools/licences.py` to update [ASSET_LICENSES.md](simulator/ASSET_LICENSES.md).
