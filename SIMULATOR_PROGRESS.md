# Simulator progress

Status on 2 January 2027, branch `main`. **Not yet run on a phone or tablet.**

## Milestones

| | Milestone | State |
|---|---|---|
| 1 | Engine, robot, driving, collisions | Done |
| 2 | Apartment, lighting, day and night | Done |
| 3 | Dogs and behaviour | Done |
| 4 | Treats, Silent Guardian, Coach, night vision, patrol | Done |
| 5 | Guided day: 10 scenes, 8 AM to 10 PM | Done |
| 6 | The Night Shift: 9 scenes, 8 PM to 6 AM | Done |
| 7 | App integration, chooser, report, Korean | Done in code; native builds not made here |
| 8 | The dogs on the sample-data demo's home screen, with Demo Drive | Done in code |
| 9 | Performance and release checks on devices | **Open** |

## Test results

| Check | Result |
|---|---|
| Simulation tests (`npm test`) | 111 passed. Both guided demos finish with 12 random seeds each; Silent Guardian checked with 40 |
| App tests (`flutter test`) | 260 passed, 2 skipped (they were skipped before this work) |
| `flutter analyze` on the new code | No issues |
| Both whole demos by touch, built files, Chromium, English | Passed, no outside requests, no errors |
| Whole mansion demo by touch, built files, WebKit, Korean | Passed, no outside requests, no errors |
| Background, resume, rotate, back, lost graphics, reset (Chromium and WebKit) | 15 of 15 each |
| Layouts looked at | 844×390, 667×375, 390×844, 320×568, 1180×820 |

The home-screen demo was tested in two halves: the app screen with a stand-in for the 3D page, and the 3D page alone in a desktop browser. The two have not been seen running together; that needs a phone. One test presses every button on that screen and checks that nothing reaches the microphone, the network, the saved account or the real robot link.

In the touch runs the long drives were steered by an autopilot and the clock ran 4 to 8 times faster. Everything else was pressed on screen. A scripted player finishes either demo in about 2 minutes 10 seconds; a person should need about 3.

Frame rate was **not** measured: this computer draws browser graphics without a graphics card.

## Before release

1. Make iOS and Android builds on Codemagic and play both demos on real devices.
2. On iOS, confirm that the page loads from 127.0.0.1 and that the preview videos play. Then open "Browse the app with sample data", tap Connect, press the buttons, and go into Demo Drive and back.
3. Measure with `perf=1`: target 60 frames per second on recent phones, steady 30 on mid-range ones. If it falls short, lower the `medium` preset in `simulator/src/render/view.mts`.
4. Confirm the robot's size, top speed and turning speed ([ROBOT_SIMULATION_CONFIG.md](ROBOT_SIMULATION_CONFIG.md)).
5. Have a native speaker read the Korean text.

## Limitations

- The demo needs iOS 15 or later (WebGL 2). On iOS 13 and 14 the rest of the app works, but the demo shows "The 3D demo could not start", after up to 20 seconds.
- The app grows by about 24 MB.
- Furniture and decoration are ready-made CC0 models, not original designs ([list](simulator/ASSET_LICENSES.md)). The buildings, robot and dogs are original. The apartment's lounge chair resembles a well-known design; consider swapping it before advertising with it.
- The robot is modelled from the app's pictures and measurements, not from CAD files.
- Dogs are fully animated by code. They look good at robot height, but close-up fur is made of layers and can look grainy on the low setting.
- Dogs, WIM-Z's voice and the music are recordings; other effects are synthesised. WIM-Z speaks English in the Korean version too. The rights to the three music tracks must be confirmed before release.
- "Talk" does not use the microphone; WIM-Z plays a recorded greeting.
- The sample-data home screen has no AI button, song upload or treat-box sheet: they need the microphone, the relay or a real box.
- Returning from Demo Drive loads the small picture again, so it starts a fresh scene.
- Usage events reach the app but are not sent to any analytics service.
