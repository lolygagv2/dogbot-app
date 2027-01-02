# Robot simulation settings

All values are in `simulator/src/config/robot.mts`. Change them there, then run `npm test` and `npm run build`. "Assumed" values were chosen for the demo and **must not be quoted as specifications**.

| Setting | Value | Source |
|---|---|---|
| Length × width × height | 42 × 30 × 28 cm | Spec sheet. **Conflict:** an older document says 35 × 28 × 25 cm and the website says about 18 × 12 × 10 in. Please confirm |
| Track width | 20 cm | Hardware specification |
| Top speed | 0.72 m/s | **Assumed** |
| Turn speed | 2.1 rad/s | **Assumed** |
| Speeding up / braking | 1.5 / 3.2 m/s² | **Assumed** |
| Motor stop without commands | 0.5 s | Robot behaviour |
| Camera height | 25 cm | **Assumed**, from the 3D model |
| Field of view | 102° × 67° | Camera Module 3 Wide (IMX708) |
| Share of the view shown full screen | 90% | **Assumed** |
| Pan | ±90° | App limit; the mount turns further |
| Tilt | 45° up, 30° down | App limit is ±45°; down is **reduced** so the camera does not fill with the robot's own body |
| Pan and tilt step | 10° | The app's direction pad |
| Pan and tilt speed | 150°/s | **Assumed** |
| Treats | 33 | Smaller container; the larger one holds 44 |
| Treat exit and throw | front, 10 cm high, 0.55 m/s | **Assumed** |
| Battery use | 6.2% per hour, plus 0.045% per metre | From 8 to 12 hours of run time |
| Charging | 40% per hour | From 2 to 3 hours to full |
| Low battery warning | 20% | **Assumed** |
| Silent Guardian | 3 barks in 6 s, then 2.6 s of quiet | **Assumed**; shortened for the demo |
| Infrared strength | 5.5 | **Assumed** |

The robot has two tracks, so it cannot move sideways, climb stairs, or pass through walls, furniture or dogs. It has no bumper or cliff sensors in the demo because the product does not have them enabled.
