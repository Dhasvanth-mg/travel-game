import assert from "node:assert/strict";
import { paths, people } from "../src/people.js";
import { controls } from "../src/controller.js";
import { gap } from "../src/passage.js";
import { Scene } from "three";

const road = [
  [-42, 0],
  [42, 0],
  "Test Street",
  null,
  { kind: "residential", width: 8 },
];
const focus = { x: 0, z: 0 };
const tile = { roads: [road], outlines: [], crossings: [[4, 0]] };
assert.equal(paths([tile], focus).length, 3);
tile.outlines.push([
  [-27, 4],
  [-27, 10],
  [-25, 10],
  [-25, 4],
]);
const clear = paths([tile], focus);
assert.equal(clear.length, 2);
assert.equal(clear.filter((p) => p.crossing).length, 1);
assert(clear.find((p) => !p.crossing).z < 0);
assert.equal(
  paths(
    [
      {
        ...tile,
        roads: [[...road.slice(0, 4), { kind: "motorway" }]],
        crossings: [],
      },
    ],
    focus,
  ).length,
  0,
);
const setting = { value: "12", dataset: {} };
globalThis.document = { getElementById: () => setting };
const scene = new Scene();
const walkers = people(scene, {
  revision: () => 1,
  maps: () => [tile],
  height: () => 0,
});
for (let i = 0; i < 60; i++)
  assert.equal(
    walkers.update(0.1, focus, 12, [], { x: 4, z: 0, vx: 12 }).length,
    0,
  );
for (let i = 0; i < 8; i++) walkers.update(0.1, focus, 12, [], { x: 40, z: 0 });
assert.equal(walkers.update(0.1, focus, 12, [], { x: 40, z: 0 }).length, 1);
walkers.render(focus, null, 0, 0.1, false);
assert.equal(setting.dataset.count, 2);
for (const mesh of scene.children)
  assert(mesh.instanceMatrix.array.every(Number.isFinite));

const pad = {
  mapping: "standard",
  buttons: Array.from({ length: 16 }, () => ({ value: 0 })),
  axes: [-0.1, -1, 0, 0.03],
};
pad.buttons[7].value = 0.66;
assert.equal(controls(pad, false).gas, 0.66);
assert.equal(Math.abs(controls(pad, false).turn), 0);
assert.equal(controls(pad, true).gas, 1);
pad.buttons[6].value = 1;
assert(controls(pad, false).gas < 0);
assert.deepEqual(controls(null, false), {});
console.log("Sidewalks, crossing waits and analog controls passed");

const sideRoad = [
  [0, -24],
  [0, 24],
  "Cross street",
  null,
  { kind: "residential", width: 10 },
];
const parallel = [
  [-42, 6],
  [42, 6],
  "Parallel",
  null,
  { kind: "residential", width: 6 },
];
const arms = paths(
  [{ roads: [road, sideRoad, parallel], walks: [road], outlines: [] }],
  focus,
);
assert.equal(arms.length, 2);
for (const path of arms) {
  const p = [path.x, path.z],
    q = [path.x + path.dx * path.length, path.z + path.dz * path.length];
  assert(path.z < 0);
  assert(gap(p, q, ...sideRoad.slice(0, 2)) > 5);
}
console.log("Sidewalk paths stop short of intersecting and parallel roads");
