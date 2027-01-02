# Simulator plan

## Goal

Anyone can play with a believable WIM-Z in 3D for about three minutes, without a robot, an account or a network connection.

## Shape

```
Flutter app
  /simulator screen ── WebView ── http://127.0.0.1:<random>/<random token>/   files from assets/simulator
        │                              │
        └── SimulatorBridge ◄── JSON ──┴── HostBridge
                │
        SimWebSocketClient (stands in for WebSocketClient)
                │
        separate ProviderContainer: the app's own motor, servo, treat, call and mode providers
```

Inside the page each part can be replaced alone:

| Part | Folder | Knows about |
|---|---|---|
| World clock, events, scripts | `src/core` | nothing else |
| Robot controller, battery, treats, camera | `src/robot`, `src/config/robot.mts` | core |
| Dogs, navigation, collisions, treats, Silent Guardian, history | `src/sim` | core, robot |
| Stories and light schedules | `src/env` | sim |
| Renderer, fur, lighting, weather | `src/render`, `src/dogs` | reads the sim, never changes it |
| Controls and screens | `src/ui`, `src/app` | sends the same commands as the app |
| Sound, analytics, host messages | `src/audio`, `src/analytics`, `src/bridge` | events only |

`src/core`, `src/sim`, `src/robot`, `src/env` and `src/config` run without a browser. That is why a whole demo can be tested in milliseconds.

## Decisions

| Decision | Reason |
|---|---|
| three.js and WebGL 2 in a WebView | One build for iOS, Android, desktop and the website |
| No physics engine (Rapier was considered) | The robot drives on flat floors and dogs walk. Circle against box collision with differential drive gives exact, repeatable results, and saves a WebAssembly download and its frame time. Revisit if objects need to tumble |
| Pages served from a loopback server, not `file://` | Modules, WebAssembly, workers and iOS video need real HTTP. It listens on 127.0.0.1 only, behind a random path, and serves only `assets/simulator` |
| Strict page policy | The page cannot contact any other address, even by mistake |
| Light baked in Blender, sun shadows live | Soft indirect light at phone cost; the time of day blends three baked groups |
| World time separate from frame time | A time jump moves schedules, battery, light and dogs together; a slow phone never changes the story |
| Kept on lost graphics | Phones drop the graphics of background apps. The world keeps running state and only the picture is rebuilt |
| Built files are committed | The app build service does not run Node |

## Isolation

| Must never | How it is prevented | Checked by |
|---|---|---|
| Command a real robot | The simulated client never opens a socket; the real `WebSocketClient` is not in its container | `sim_robot_link_test.dart` |
| Contact production servers | Page policy, WebView navigation filter, empty account and relay providers | `simulator_asset_server_test.dart`, `isolation.test.mts`, browser run counts outside requests |
| Need a login, robot or subscription | `/simulator` is a public route | Route list in `lib/app.dart` |
| Change user or robot data | Separate container; nothing saved by the page; saved settings compared before and after | `sim_robot_link_test.dart` |
| Send real notifications | Notifications are drawn inside the page | `isolation.test.mts` |
| Use the microphone | "Talk" plays a recorded greeting; no permission is requested | `isolation.test.mts` |

## On the sample-data home screen

"Browse the app with sample data" shows the same dogs. `DemoHomeScope` gives the Home tab its own provider world with a simulated robot, so the app's normal buttons work on the 3D dogs while the real connection, account and dogs stay untouched. Outside the demo it does nothing. Connect starts the picture (`embed=1`); Demo Drive opens the full-screen game. Only one 3D page runs at a time: the small one closes while the game is open.

Pop-ups open above that provider world. A new one on Home must be given the demo's container, as the dog picker is, or be left out of the demo.

## What is real, planned and simulated

**A. In the product today:** driving, camera pan and tilt, treats, talk, call, music, photos, battery and treat count, night vision (on equipped units), Silent Guardian, Coach cues (sit, lie down, spin, speak, come), alerts, daily report, room checks by itself (an improving feature).

**B. Planned or not enabled, so switched off in the demo:** driving onto the charger by itself (the player drives), bumper and cliff sensing.

**C. Only in the simulator:** the demo camera (labelled "For this demo only"), time jumps, the apartment and mansion, all dogs and their reactions, how fast a dog learns, and the undead.

Classification B should be reviewed whenever the robot firmware changes.
