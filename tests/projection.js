import assert from "node:assert/strict";
import { frame } from "../src/teleport.js";
import {
  coords,
  project,
  navigation,
  unwrap,
  setOrigin,
  HOME,
} from "../src/projection.js";
for (const [lon, lat] of [
  [-74, 40.71],
  [139.69, 35.68],
  [-179.999, -12],
  [179.999, -12],
  [0, 51.5],
]) {
  const [x, z] = project(lon, lat);
  const [a, b] = coords(x, z);
  assert(Math.abs(a - lon) < 1e-8 && Math.abs(b - lat) < 1e-8);
}
// Forward is negative Z. The first segment runs west and south.
const roadBearing =
  ((Math.atan2(-270.75 + 183.73, 68.44 - 152.5) * 180) / Math.PI + 360) % 360;
assert(Math.abs(navigation(0, 0, 0).bearing - roadBearing) < 0.1);
assert(Math.abs(unwrap(0.1, 16383.9, 16384) - 16384.1) < 1e-9);
// The right side of a car facing southwest must point northwest.
const [west, north] = coords(100, 0);
const [originLon, originLat] = coords(0, 0);
assert(west < originLon && north > originLat);
assert(
  Math.abs(navigation(0, 0, -Math.PI / 2).bearing - (roadBearing + 90)) < 0.1,
);
const [x, z] = project(-74, 40.71);
assert(Math.hypot(x, z) > 325000 && Math.hypot(x, z) < 330000);

// A destination on the same latitude may be thousands of kilometres from home.
setOrigin(HOME[0], 20);
assert.deepEqual(frame(), [HOME[0], 20]);
setOrigin(...HOME);
assert.equal(frame(), null);
