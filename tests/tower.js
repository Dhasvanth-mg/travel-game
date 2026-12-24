import assert from "node:assert/strict";
import { setOrigin } from "../src/projection.js";
import { landmarks, towerCentre } from "../src/landmarks.js";

setOrigin(48.85837, 2.29448);
const [x, z] = towerCentre(),
  meshes = [],
  boxes = [];
const tools = {
  add: (g) => meshes.push(g),
  box: (...args) => boxes.push(args),
};
const site = landmarks(-100, -100, 100, () => -310, tools);
assert(site.covers([[x, z]]));
assert(!site.covers([[x + 150, z]]));
assert(landmarks(0, 0, 100, () => -310, tools).covers([[x + 25, z + 25]]));
assert.equal(meshes.length, 5);
assert.equal(boxes.length, 4);
for (const [u, , v] of boxes)
  assert(Math.hypot(x - u, z - v) > 65, "open plaza");
for (const mesh of meshes) mesh.computeBoundingBox();
assert.equal(Math.max(...meshes.map((m) => m.boundingBox.max.y)), 20);
console.log("tower and plaza ok");
