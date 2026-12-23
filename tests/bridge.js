import assert from "node:assert/strict";
import { elevate } from "../src/profile.js";
import { decks } from "../src/decks.js";
import { world, car, slab, tick } from "../src/physics.js";
import { ground, installGround, divisions } from "../src/terrain.js";

const road = (a, b, layer = 0, extra = {}) => [
  a,
  b,
  "Road",
  layer,
  { kind: "primary", ...extra },
];
const shaped = elevate(
  [
    road([-250, 0], [-25, 0]),
    road([-25, 0], [25, 0], 1, { bridge: true }),
    road([25, 0], [250, 0]),
    road([0, -250], [0, 250]),
  ],
  () => 0,
);
for (let x = -300; x < 300; x += 100)
  for (let z = -300; z < 300; z += 100)
    installGround(
      world,
      x,
      z,
      ground(x, z, shaped.terrain, divisions).attributes.position.array,
    );
const spans = decks(shaped.roads, shaped.terrain, {
  x: -300,
  z: -300,
  size: 600,
  add: () => {},
});
assert(spans.length > 4, "decks built");
for (const s of spans) slab(...s);

function drive(x, z, heading, seconds, watch) {
  car.position.set(x, 0.9, z);
  car.quaternion.setFromAxisAngle({ x: 0, y: 1, z: 0 }, heading);
  car.velocity.setZero();
  car.angularVelocity.setZero();
  for (let i = 0; i < 90; i++) tick({}, false, 0, false);
  for (let i = 0; i < seconds * 90; i++) {
    const fast = Math.hypot(car.velocity.x, car.velocity.z) > 16;
    tick({ w: !fast }, false, 0, false);
    watch();
  }
}

// Up the approach, across the top and down the other side.
let top = 0,
  lowest = 9;
drive(-160, 0, -Math.PI / 2, 22, () => {
  const { x, y } = car.position;
  if (Math.abs(x) < 20) {
    top = Math.max(top, y);
    lowest = Math.min(lowest, y);
  }
});
assert(lowest > 5.9 && top < 7.6, "rides the deck " + lowest + " " + top);
assert(car.position.x > 100 && car.position.y < 1.5, "and comes down");

// Straight underneath on the other road.
let highest = 0;
drive(2, -150, Math.PI, 22, () => {
  highest = Math.max(highest, car.position.y);
});
assert(car.position.z > 100, "passes under: " + car.position.z);
assert(highest < 1.2, "stays on the ground " + highest);
console.log("bridge drive ok");
