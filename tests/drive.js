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

import { setup, configure, tireGrip } from "../src/setup.js";
import { shift } from "../src/drivetrain.js";
configure({ gearbox: "Sequential", tires: "Winter", fuel: 0 });
assert(tireGrip(0.43) > 0.86);
assert(!shift(1, 0));
drive.gear = 1;
assert(shift(1, 10));
assert(!shift(-1, 48));
assert.equal(drive.gear, 2);
assert(!shift(1, 100));
assert.equal(setup.fuel, 0);
assert.equal(car.mass, 1200);
tick({ w: true }, false, 0, 0.43);
assert.equal(drive.rpm, 0);
console.log("setup ok");
