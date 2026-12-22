import assert from "node:assert/strict";
import * as T from "three";
import { hasBuildings } from "../src/google.js";

// Synthetic stand-ins for Google tiles: flat imagery, then raised blocks.
const group = new T.Group();
const add = (x, y, z, w, h) => {
  const mesh = new T.Mesh(
    new T.BoxGeometry(w, h, w),
    new T.MeshBasicMaterial(),
  );
  mesh.position.set(x, y, z);
  mesh.updateMatrixWorld();
  group.add(mesh);
};
add(0, 99, 0, 400, 2);
const footprints = [
  [20, 20],
  [-20, 20],
  [20, -20],
  [-20, -20],
  [60, 0],
];
assert(!hasBuildings(group, 100, footprints), "flat imagery is not coverage");
for (const [x, z] of footprints.slice(0, 2)) add(x, 106, z, 10, 12);
assert(!hasBuildings(group, 100, footprints), "two bumps are not enough");
add(20, 106, -20, 10, 12);
assert(hasBuildings(group, 100, footprints));
assert(!hasBuildings(group, 100, []));
// Flat ground up a hill is level with its own footprint, not a building.
const hill = footprints.map(([x, z]) => [x, z, 100]);
assert(!hasBuildings(new T.Group().add(group.children[0].clone()), 80, hill));
console.log("google coverage ok");
