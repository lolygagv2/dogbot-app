/**
 * Every number that describes the simulated WIM-Z lives here. See
 * ROBOT_SIMULATION_CONFIG.md for the source of each value: [doc] comes from
 * the repository or spec sheet, [sim] is an assumption made for the simulator.
 */
export interface RobotConfig {
  length: number; width: number; height: number;
  trackWidth: number; maxSpeed: number; maxTurn: number; accel: number; brake: number;
  camera: { height: number; forward: number; hfov: number; vfov: number; crop: number; panMax: number; tiltUp: number; tiltDown: number; slew: number; step: number };
  treat: { capacity: number; slot: [number, number, number]; speed: number; dropTime: number };
  battery: { start: number; idlePerHour: number; perMetre: number; chargePerHour: number; low: number };
  watchdog: number;
  guardian: { barks: number; window: number; quiet: number; cooldown: number };
  ir: number;
}

export const ROBOT: RobotConfig = {
  length: 0.42, width: 0.30, height: 0.28, //                 [doc] spec sheet
  trackWidth: 0.20, //                                        [doc] hardware_specs.md
  maxSpeed: 0.72, maxTurn: 2.1, accel: 1.5, brake: 3.2, //    [sim]
  camera: {
    height: 0.2496, forward: 0.052, //                        [sim] from the model
    hfov: 102, vfov: 67, //                                   [doc] IMX708 Wide
    crop: 0.90, //                                            [sim] share of the lens shown full-screen
    panMax: 90, tiltUp: 45, tiltDown: 30, //                  [doc] the app's own limits; the turret itself reaches +-135
    slew: 150, step: 10, //                                   [doc] the app's 10 degree D-pad step
  },
  treat: { capacity: 33, slot: [0, 0.098, 0.17], speed: 0.55, dropTime: 0.55 }, // [doc] smaller container; 44 with the large one
  battery: { start: 100, idlePerHour: 6.2, perMetre: 0.045, chargePerHour: 40, low: 20 }, // [doc] 8-12 h run time, 2-3 h charge
  watchdog: 0.5, //                                           [doc] motors stop after 500 ms without a command
  guardian: { barks: 3, window: 6, quiet: 2.6, cooldown: 8 }, // [sim] shortened for the demo
  ir: 5.5, //                                                 [sim] infrared strength
};
