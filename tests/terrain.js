import { ground, elevation } from "../src/terrain.js";
import * as C from "cannon-es";
import assert from "node:assert/strict";
const world = new C.World();
const surface = ground(world);
assert.equal(elevation(0, 0), 0);
for (const [x, z] of [
  [32.1, 106.4],
  [-182.4, -154.8],
  [330.8, -301.3],
]) {
  const hit = new C.RaycastResult();
  assert(
    world.raycastClosest(new C.Vec3(x, 70, z), new C.Vec3(x, -70, z), {}, hit),
  );
  assert(Math.abs(hit.hitPointWorld.y - elevation(x, z)) < 0.001);
}
assert.equal(surface.index.count, 86400);
