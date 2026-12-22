import assert from "node:assert/strict";
import { drive, transmission } from "../src/drivetrain.js";
import { box, tick, car } from "../src/physics.js";
const result = transmission(12, -1, 1, false, 1 / 90);
assert(
  result.braking && result.force === 0 && drive.angle > 0 && drive.angle < 0.02,
);
box(0, -1, 0, 500, 2, 500);
for (let i = 0; i < 450; i++) tick({ w: true }, false, 0, false);
console.log("forward", car.velocity.z, drive);
assert(drive.gear >= 2 && car.velocity.z < -15);
for (let i = 0; i < 240; i++) tick({ " ": true }, false, 0, false);
console.log("stop", car.velocity.z);
assert(Math.abs(car.velocity.z) < 0.3);
assert(drive.braking);
for (let i = 0; i < 150; i++) tick({ s: true }, false, 0, false);
assert(!drive.braking);
assert(drive.gear === -1 && car.velocity.z > 3);
