import assert from "node:assert/strict";
import {
  imageryPlan,
  tileURL,
  tilePart,
  keyFor,
} from "../src/imagery-sources.js";

for (const [lon, lat, kind] of [
  [-77.86, 40.79, "naip"],
  [2.29, 48.85, "ign"],
  [139.7, 35.66, "gsi"],
  [4.9, 52.36, "pdok"],
  [16.37, 48.2, "austria"],
  [8.54, 47.38, "swiss"],
  [-3.7, 40.42, "pnoa"],
  [-15.43, 28.12, "pnoa"],
  [-61.56, 16.25, "ign"],
  [-43.17, -22.9, "sentinel"],
  [36.82, -1.28, "sentinel"],
  [151.21, -33.86, "sentinel"],
]) {
  const plan = imageryPlan(lon, lat, false, true);
  assert.equal(plan[0].kind, kind);
  assert(plan.some((s) => s.kind === "sentinel"));
  assert.equal(plan.at(-1).kind, "weld");
}
assert(!imageryPlan(8.54, 47.38, false, false).some((s) => s.kind === "swiss"));
assert.equal(imageryPlan(-77.86, 40.79, true, false)[0].kind, "weld");
assert.equal(imageryPlan(139.7, 35.66, true, true, 10)[0].z, 10);
assert.equal(keyFor("weld", 12, 1, 2), "weld-1-2");
assert.notEqual(keyFor("sentinel", 12, 3, 4), keyFor("sentinel", 14, 3, 4));
assert.match(tileURL("pnoa", 17, 64187, 49422), /64187\/81649.jpeg$/);
assert.match(tileURL("sentinel", 14, 32, 5), /g\/14\/5\/32.jpg$/);
assert.match(tileURL("gsi", 17, 32, 5), /17\/32\/5.jpg$/);
assert.deepEqual(tilePart(-1, 3, 17, 16), {
  x: 65535,
  y: 1,
  u: 0.5,
  v: 0.5,
  span: 0.5,
});
assert.deepEqual(tilePart(131072, 13, 17, 14), {
  x: 0,
  y: 1,
  u: 0,
  v: 0.625,
  span: 0.125,
});
console.log(
  "National selection, global fallback, cache addresses, parent crops and antimeridian passed",
);
