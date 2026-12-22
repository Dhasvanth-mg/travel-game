import assert from "node:assert/strict";
import { isSolid } from "../src/google.js";

const grid = (height) =>
  Array.from({ length: 81 }, (_, i) => height(i % 9, Math.floor(i / 9)));
assert(!isSolid(grid(() => 10), 9), "flat imagery is not coverage");
assert(!isSolid(grid((x, z) => x * 4 + z * 3), 9), "nor is a steep hill");
assert(
  !isSolid(
    grid((x, z) => (x === 4 && z === 4 ? 40 : 0)),
    9,
  ),
  "one spike is not enough",
);
assert(isSolid(grid((x) => (x % 3 === 0 ? 25 : 0)), 9), "streets of blocks");
assert(!isSolid([], 9));
console.log("google coverage ok");
