import assert from "node:assert/strict";
import { box, car, rig, tick } from "../src/physics.js";
import { drive } from "../src/drivetrain.js";
import { driftScore } from "../src/drift.js";
import { measure, wheelInput } from "../src/wheel.js";
const score = driftScore();
for (let i = 0; i < 90; i++) {
  score.update(1 / 90, 2, 2, true);
  score.update(1 / 90, 10, 5, false);
  score.update(1 / 90, 25, 0, true);
}
assert.equal(score.report().chain, 0);
box(0, -1, 0, 500, 2, 500);
for (let i = 0; i < 290; i++) tick({ w: true }, false, 0, false);
let peak = 0;
for (let i = 0; i < 220; i++) {
  tick(
    { w: true, a: i < 60, shift: i < 60, d: i >= 60 && i < 110 },
    false,
    0,
    false,
  );
  const v = car.vectorToLocalFrame(car.velocity);
  score.update(
    1 / 90,
    -v.z,
    v.x,
    rig.wheelInfos.every((w) => w.isInContact),
  );
  peak = Math.max(peak, score.report().angle);
  if (i === 50) {
    assert(drive.handbrake);
    assert.equal(rig.wheelInfos[0].brake, 0);
    assert(rig.wheelInfos[2].brake > 0);
  }
}
assert(peak >= 18 && peak < 50);
assert(score.report().angle < 2);
const earned = score.snapshot();
assert(earned.total > 25);
for (let i = 0; i < 30; i++) score.update(0.02, 18, 8, true);
score.update(0.02, 18, 8, true, true);
for (let i = 0; i < 50; i++) score.update(0.02, 18, 0, true);
assert.deepEqual(score.snapshot(), earned);
const pad = { axes: [0.4, -0.7], buttons: [{ pressed: false, value: 0 }] };
const settings = {
  left: { index: 0, base: 0, range: 1 },
  right: { index: 0, base: 0, range: -1 },
  gas: { index: 1, base: 0, range: -1 },
  brake: { index: 1, base: 0, range: 1 },
  buttons: { reverse: 0 },
  dead: 0.03,
};
assert.equal(measure([0, 0, 0], pad).index, 1);
assert(
  wheelInput(settings, pad).gas > 0.6 && wheelInput(settings, pad).turn > 0.3,
);
pad.buttons[0].pressed = true;
assert(wheelInput(settings, pad).gas < 0);
pad.axes[1] = 1;
assert.equal(wheelInput(settings, pad).pedal, 1);
tick({ pad: { pedal: 0.5, gas: 1 } }, false, 0, false);
assert.equal(rig.wheelInfos[2].brake, 22.5);
assert.equal(rig.wheelInfos[0].engineForce, 0);
console.log(
  "Recovered slide",
  peak,
  earned,
  "combined pedals, reverse and analog braking passed",
);
