# WIM-Z 3D demo

The interactive demo that opens from the app's login screen ("Try the 3D demo") and from Settings. It is a self-contained web page: the app shows it in a WebView from files inside the app, and the same build runs in a desktop browser or on a website.

## Run it

```bash
cd simulator
npm install
npm run dev          # http://localhost:5173 (also from Windows when run in WSL)
npm test             # simulation tests, no browser needed
npm run build        # typecheck, then write ../assets/simulator (what the app ships)
```

**Run `npm run build` and commit `assets/simulator` after any change here.** Codemagic builds the Flutter app only; it does not build this folder.

Desktop keys: WASD or arrows drive, Escape pauses. Address options:

| Option | Effect |
|---|---|
| `lang=en\|ko` | Language |
| `env=apartment\|mansion` | Skip the chooser |
| `mode=free` | With `env`: Free Explore |
| `embed=1` | With `env`: the small camera picture on the app's sample-data home screen. No controls; WIM-Z keeps a dog in view by itself |
| `q=low\|medium\|high` | Fix the graphics quality |
| `seed=7` | Same dogs' choices every time |
| `mute=1`, `perf=1` | No sound; show frame time and memory |
| `cta=https://...` | Website only: where "Meet the real WIM-Z" goes |

## Website copy

`WIMZ_OUT=dist npm run build`, then upload `dist/`. All addresses are relative, so any folder works. Define `window.wimzAnalytics = { track(event) {} }` before the page loads to receive usage events; by default nothing leaves the page.

## Browser checks

These need Playwright's Chromium and WebKit, and `npm run dev` running.

```bash
node tools/e2e.mjs apartment 844x390        # plays the whole demo by touch
node tools/e2e.mjs mansion 320x568 ko
node tools/lifecycle.mjs chromium           # background, back button, lost graphics, reset
node tools/lifecycle.mjs webkit             # the engine iOS uses
node tools/serve.mjs                        # serve the built copy under the app's own page policy
```

To run a check against the built copy, set `BASE=http://127.0.0.1:5190`. For `e2e.mjs` also run `npx rolldown src/dev/player.mts --format esm -o .cache/player.js` and set `PLAYER=/__player.js`.

## More

- [SIMULATOR_PLAN.md](../SIMULATOR_PLAN.md): how it is built and why
- [SIMULATOR_PROGRESS.md](../SIMULATOR_PROGRESS.md): what is done, test results, limitations
- [ROBOT_SIMULATION_CONFIG.md](../ROBOT_SIMULATION_CONFIG.md): every robot number and where it came from
- [ENVIRONMENT_GUIDE.md](../ENVIRONMENT_GUIDE.md): changing or adding a place, dog or story
- [ASSET_LICENSES.md](ASSET_LICENSES.md): licence of every asset

Source files end in `.mts` because a repository hook blocks edits to `.ts` files.
