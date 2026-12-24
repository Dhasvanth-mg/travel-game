import assert from "node:assert/strict";
import { fitGround, groundSamples, surveyGate } from "../src/google.js";

const road = (a, b, h = [0, 0]) => [a, b, null, 0, { width: 7, h }];
const maps = [
  { roads: [road([-100, 0], [100, 0], [0, 4]), road([5000, 0], [5100, 0])] },
];
const origin = { x: 0, z: 0 };
const samples = groundSamples(maps, () => -20, origin, origin, 3);
assert(samples.length > 20, "nearby road is sampled");
assert(
  samples.every((s) => Math.abs(s.x) <= 150),
  "distant roads are ignored",
);
// need = current lift + road height - photographed height
assert(samples.every((s) => s.need >= 23 && s.need <= 27));
const roofed = [
  { roads: maps[0].roads, under: [[[-10, -5], [10, -5], [10, 5], [-10, 5], [-10, -5]]] },
];
assert(
  groundSamples(roofed, () => -20, origin, origin, 3).every(
    (s) => Math.abs(s.x) > 30,
  ),
  "nothing is read under or beside a bridged building",
);

assert.equal(fitGround(samples.slice(0, 7)), null, "too little to fit");
const flat = (x, need) => ({ x, z: 1, need });
const fit = fitGround([
  ...[1, 3, 5, 7, 9].map((x) => flat(x, 10)),
  ...[21, 23, 25].map((x) => flat(x, 10.5)),
  // A lone low reading, and a square where every reading is a treetop.
  flat(45, 4),
  ...[61, 63, 65].map((x) => flat(x, -8)),
]);
assert(Math.abs(fit.level - 10) <= 0.5);
assert.deepEqual([...fit.cells.keys()].sort(), ["0,0", "1,0"]);

const gate = surveyGate(4000),
  here = { x: 0, z: 0 };
assert.equal(gate.reuse(0, here, "a"), null, "first survey always runs");
gate.record(0, here, "a", true, 2);
assert.equal(gate.reuse(500, here, "a"), null, "still converging");
gate.record(500, here, "a", true, 0.1);
assert.equal(gate.reuse(1400, here, "a"), true);
assert.equal(gate.reuse(1400, here, "b"), null, "tiles or roads changed");
assert.equal(gate.reuse(1400, { x: 6, z: 0 }, "a"), null, "car moved");
assert.equal(gate.reuse(4600, here, "a"), null, "refreshed periodically");
gate.record(5000, here, "a", false, 0);
assert.equal(gate.reuse(5500, here, "a"), false, "keeps a negative answer");
gate.reset();
assert.equal(gate.reuse(5600, here, "a"), null);
console.log("Ground sampling, outlier rejection and survey reuse passed");
