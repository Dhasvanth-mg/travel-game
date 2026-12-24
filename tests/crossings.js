import { streetCrossings } from "../src/crossings.js";
import assert from "node:assert/strict";
const lane = [[-25, 0], [25, 0], "Centre", 0, { kind: "minor", width: 10 }];
const walk = [
    [-4, -8],
    [4, 8],
  ],
  halves = [
    [walk[0], [0, 0]],
    [[0, 0], walk[1]],
  ];
const result = streetCrossings(halves, [lane]);
assert.equal(result.length, 1);
const [x, z, dx, dz, from, to] = result[0];
assert(Math.hypot(x,z)<1e-6 && Math.abs(dx / dz - 0.5) < 0.001);
assert(Math.abs(from * dz - 5) < 0.5 && Math.abs(to * dz - 5) < 0.5);
assert.equal(streetCrossings(halves.slice(0, 1), [lane]).length, 0);
for (const flags of [
  { deck: true },
  { tunnel: true },
  { kind: "motorway" },
  { unpaved: true },
]) {
  assert.equal(
    streetCrossings([walk], [[...lane.slice(0, 4), flags]]).length,
    0,
  );
}
console.log("Mapped footway crossing and grade filters ok");
