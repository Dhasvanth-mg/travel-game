import assert from "node:assert/strict";
import { Scene } from "three";
import { World, RaycastResult, Vec3 } from "cannon-es";
import { interior, lodge, sheltered } from "../src/pavilion.js";

const world = new World();
const doors = interior(new Scene(), world, lodge);
const tick = (x, n = 1) => {
  for (let i = 0; i < n; i++)
    doors.update(1 / 90, { x, y: 0.36, z: 0 }, true, true);
};
const blocked = () =>
  world.raycastClosest(
    new Vec3(6, 1, 0.2),
    new Vec3(10, 1, 0.2),
    {},
    new RaycastResult(),
  );
tick(4);
assert.equal(world.bodies.length, 2);
assert(blocked());
tick(6, 40);
assert.equal(doors.open(), 1);
assert(!blocked());
tick(8, 240);
assert(!blocked());
tick(14, 240);
assert(blocked());
doors.reset(false);
tick(8);
assert(!blocked());
assert(!doors.powered());
tick(400);
assert.equal(world.bodies.length, 0);
assert(sheltered(lodge, 13, 1, 3));
assert(!sheltered(lodge, 13, 4.1, 3));
assert(!sheltered(null, 13, 1, 3));
assert(!sheltered(lodge, 7.3, 1, 3));
console.log("Pavilion door collision, clearance and cover passed");
