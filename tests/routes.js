import assert from "node:assert/strict";
import { clipRoad, closest, network } from "../src/routes.js";
const line = [[-10, 40], [210, 40], "Main", 0];
const left = clipRoad(line, 0, 0, 100),
  right = clipRoad(line, 100, 0, 100);
assert.deepEqual(left, [[0, 40], [100, 40], "Main", 0]);
assert.equal(clipRoad(line, 0, 100, 100), null);
assert.equal(closest([25, 41], [left]).gap, 1);
const crossing = [[150, 0], [150, 100], "Side", 0];
const path = network([left, right, crossing]);
assert.equal(path([30, 40], [150, 80]).length, 160);
assert.equal(path([35, 42], [15, 41]).length, 20);
assert.equal(path([50, 70], [150, 80]), null);
assert.equal(
  network([left, right, [crossing[0], crossing[1], "Bridge", 1]])(
    [30, 40],
    [150, 80],
  ),
  null,
);

import { roadWidth } from "../src/terrain.js";
assert(roadWidth({ kind: "service" }) < roadWidth({ kind: "primary" }));
assert.equal(roadWidth({ kind: "primary", lanes: 2 }), 7.4);
const directed = clipRoad([...line, { oneway: true }], 0, 0, 100);
assert.equal(network([directed])([90, 40], [10, 40]), null);
assert.equal(network([directed])([10, 40], [90, 40]).length, 80);
assert.equal(network([directed], true)([90, 40], [10, 40]).length, 80);
const detour = [
  [
    [100, 40],
    [100, 60],
  ],
  [
    [100, 60],
    [0, 60],
  ],
  [
    [0, 60],
    [0, 40],
  ],
].map((s) => [...s, "Link", 0]);
assert.equal(network([directed, ...detour])([90, 40], [10, 40]).length, 160);
