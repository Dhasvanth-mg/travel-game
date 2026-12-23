import assert from "node:assert/strict";
import { elevate, CLEARANCE } from "../src/profile.js";
import { smoother } from "../src/relief.js";

const flat = () => 10;
const road = (a, b, layer = 0, extra = {}) => [
  a,
  b,
  "Road",
  layer,
  { kind: "primary", ...extra },
];
const at = (roads, x, z, pick) =>
  roads.filter(pick).flatMap(([[a, b], [c, d], , , p]) => {
    const dx = c - a,
      dz = d - b,
      t = Math.max(
        0,
        Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)),
      );
    return Math.hypot(x - a - dx * t, z - b - dz * t) < 0.5
      ? [p.h[0] + (p.h[1] - p.h[0]) * t]
      : [];
  });
const grade = (roads) =>
  Math.max(
    ...roads.map(
      ([[a, b], [c, d], , , p]) =>
        Math.abs(p.h[1] - p.h[0]) / Math.max(1, Math.hypot(c - a, d - b)),
    ),
  );

// An overpass: a bridge with approaches, crossing a road on flat ground.
const overpass = [
  road([-200, 0], [-25, 0]),
  road([-25, 0], [25, 0], 1, { bridge: true }),
  road([25, 0], [200, 0]),
  road([0, -200], [0, 200]),
];
const over = elevate(overpass, flat);
const deck = Math.min(...at(over.roads, 0, 0, (r) => r[4].bridge));
const under = Math.max(...at(over.roads, 0, 0, (r) => !r[4].bridge));
assert(deck - under >= CLEARANCE - 0.1, "bridge clears the road " + deck);
assert(Math.abs(under - 10) < 0.01, "road below stays put");
assert(Math.abs(over.terrain(0, 0) - 10) < 0.05, "ground stays below");
assert(Math.abs(over.terrain(5, 30) - 10) < 0.3, "no bank across the road");
assert(Math.abs(at(over.roads, -190, 0, () => true)[0] - 10) < 0.01);
assert(grade(over.roads) < 0.1, "drivable approaches " + grade(over.roads));
assert(over.roads.some((r) => r[4].deck && r[4].bridge));
const ramp = at(over.roads, -60, 0, () => true)[0];
assert(ramp > 12 && ramp < deck, "approach climbs " + ramp);

const river = elevate(
  [road([0, 0], [160, 0], 1, { bridge: true, kind: "service", oneway: true })],
  flat,
);
assert(
  river.roads.length >= 8 && river.roads.every((r) => r[4].deck && r[4].oneway),
);

// An underpass: a short tunnel beneath a road.
const below = elevate(
  [
    road([-200, 0], [-20, 0]),
    road([-20, 0], [20, 0], -1, { tunnel: true }),
    road([20, 0], [200, 0]),
    road([0, -200], [0, 200]),
  ],
  flat,
);
const dip = at(below.roads, 0, 0, (r) => r[4].tunnel)[0];
const top = Math.max(...at(below.roads, 0, 0, (r) => !r[4].tunnel));
assert(dip < 5 && Math.abs(top - 10) < 0.01, "underpass " + dip + " " + top);
assert(below.terrain(0, 0) < 5, "a cutting is dug");
assert(
  below.roads.some((r) => r[4].deck && !r[4].tunnel && r[0][0] === 0),
  "the road above spans it",
);
assert(grade(below.roads) < 0.11);

// Long tunnels are not drivable and are left out.
const long = elevate(
  [road([0, 0], [400, 0], -2, { tunnel: true }), road([0, 50], [50, 50])],
  flat,
);
assert(long.roads.every((r) => !r[4].tunnel));

// Ground is level across a road on a side slope.
const slope = (x, z) => z * 0.2;
const level = elevate([road([-100, 0], [100, 0])], slope);
assert(Math.abs(level.terrain(0, 6) - level.terrain(0, -6)) < 0.05);
assert(Math.abs(level.terrain(0, 80) - 16) < 0.01, "far ground untouched");

// Two tiles seeing slightly different road lists agree where they overlap.
const extra = road([900, 900], [950, 900]);
const again = elevate([...overpass, extra], flat);
for (const x of [-80, -20, 0, 33])
  assert(Math.abs(again.terrain(x, 4) - over.terrain(x, 4)) < 1e-9);

// Smoothing removes a rooftop-sized spike and keeps a real slope.
const hill = smoother((i, j) => i * 2 + (i === 20 && j === 20 ? 40 : 0));
assert(Math.abs(hill(20, 20) - 40) < 0.01, "spike gone " + hill(20, 20));
assert(Math.abs(hill(33, 7) - 66) < 0.01, "slope kept");
console.log("road profile ok");
