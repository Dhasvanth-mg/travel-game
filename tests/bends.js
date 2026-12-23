import assert from "node:assert/strict";
import { Vec3 } from "cannon-es";
import { elevate } from "../src/profile.js";
import { decks } from "../src/decks.js";
import { closest, network, clipRoad } from "../src/routes.js";
import { yellowCentre } from "../src/terrain.js";
import { car, slab, tick } from "../src/physics.js";

const way = (a, b, options = {}) => [
  a,
  b,
  "Lake Drive",
  options.bridge ? 1 : 0,
  { kind: "minor", oneway: true, ...options },
];
const points = [
  [0, 58],
  [0, 0],
  [35, -35],
  [35, -88],
];
const original = points
  .slice(1)
  .map((p, i) => way(points[i], p, { bridge: true }));
const { roads } = elevate(original, () => 11);
assert(roads.some((r) => r[4].radius));
const path = network(roads);
assert(path(points[0], points.at(-1)));
assert.equal(path(points.at(-1), points[0]), null);
let prior, phase;
for (const [a, b, , , p] of roads) {
  assert(closest(a, original).gap < 2, "curve stays close to the mapped way");
  const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (prior != null)
    assert(
      Math.cos(heading - prior) > Math.cos((16 * Math.PI) / 180),
      "continuous tangent",
    );
  prior = heading;
  const paint = p.paint;
  assert.equal(paint.start + paint.end, 0, "no gaps in paint on bends");
  if (phase != null)
    assert(
      Math.abs(paint.distance - phase) < 1e-6,
      "stripe continues across a joint",
    );
  phase = paint.distance + paint.sign * Math.hypot(a[0] - b[0], a[1] - b[1]);
}
const clipped = [-100, 0].flatMap((z) =>
  roads.map((r) => clipRoad(r, -20, z, 100)).filter(Boolean),
);
assert(
  network(clipped)(points[0], points.at(-1)),
  "connected across tile boundary",
);
const tee = elevate(
  [...original, way([0, 0], [-10, 0], { bridge: true })],
  () => 11,
);
assert.equal(closest([0, 0], tee.roads).gap, 0);
assert.equal(
  tee.roads.filter(([a, b]) => [a, b].some((p) => p[0] === 0 && p[1] === 0))
    .length,
  3,
);
assert(tee.roads.some((r) => r[4].paint.start > 0 || r[4].paint.end > 0));
const reverse = elevate(
  [way([0, 0], [40, 0]), way([40, 40], [40, 0])],
  () => 0,
);
assert(
  reverse.roads.every((r) => !r[4].radius),
  "no turn between opposing one-way entries",
);
const hairpin = elevate([way([0, 0], [25, 0]), way([25, 0], [0, 3])], () => 0);
assert.equal(closest([25, 0], hairpin.roads).gap, 0);
assert(yellowCentre(40, -77) && !yellowCentre(48, 2));
const stacked = [
  way([-10, 0], [0, 0], { h: [9, 9], bridge: true }),
  way([0, 0], [0, 10], { h: [1, 1] }),
];
assert.equal(
  network(stacked)([-10, 0], [0, 10]),
  null,
  "no turn into the road below",
);

const surfaces = [];
for (const args of decks(roads, () => 0, {
  x: -100,
  z: -100,
  size: 200,
  add: (g, color) => {
    if (typeof color === "string") surfaces.push(g.attributes.position);
  },
}))
  slab(...args);
assert.equal(surfaces.length, roads.length);
for (let i = 1; i < surfaces.length; i++) {
  const left = surfaces[i - 1],
    right = surfaces[i];
  for (const [a, b] of [
    [5, 0],
    [2, 1],
  ])
    for (const k of [0, 1, 2]) {
      assert(
        Math.abs(left.getComponent(a, k) - right.getComponent(b, k)) < 0.0001,
        "deck edges meet",
      );
    }
}

// Use steering, suspension and tire forces to drive an elevated S-bend.
// There is no ground below the deck to catch the car if a seam is open.
car.position.set(0, 11.9, 48);
car.quaternion.set(0, 0, 0, 1);
car.velocity.setZero();
car.angularVelocity.setZero();
for (let i = 0; i < 90; i++) tick({}, false, 0, false);
let maxGap = 0;
for (let i = 0; i < 32 * 90 && car.position.z > -74; i++) {
  const { x, y, z } = car.position;
  assert(
    y > 11.35 && y < 12,
    "car stays on the deck " + JSON.stringify(car.position),
  );
  const near = closest([x, z], roads);
  maxGap = Math.max(maxGap, near.gap);
  let aim = near.position,
    remaining = 5;
  for (let k = roads.indexOf(near.segment); k < roads.length; k++) {
    const [, end] = roads[k],
      d = Math.hypot(end[0] - aim[0], end[1] - aim[1]);
    if (d > remaining) {
      aim = aim.map((v, j) => v + ((end[j] - v) * remaining) / d);
      break;
    }
    aim = end;
    remaining -= d;
  }
  const forward = car.quaternion.vmult(new Vec3(0, 0, -1));
  const error =
    Math.atan2(x - aim[0], z - aim[1]) - Math.atan2(-forward.x, -forward.z);
  const turn = Math.max(
    -1,
    Math.min(1, 3.1 * Math.atan2(Math.sin(error), Math.cos(error))),
  );
  tick({ w: car.velocity.length() < 5.8, pad: { turn } }, false, 0, false);
}
console.log("S-bend drive", car.position, "max gap", maxGap);
assert(car.position.z <= -74 && maxGap < 1.3);
