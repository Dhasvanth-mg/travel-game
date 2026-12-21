import { ground, elevation, installGround } from "../src/terrain.js";
import * as C from "cannon-es";
import assert from "node:assert/strict";
const world = new C.World();

assert.equal(elevation(0, 0), 0);
for (const [x, z] of [
  [24032.1, -17006.4],
  [-1210.1, 634.5],
  [-599.9, 600.1],
  [32.1, 106.4],
  [-182.4, -154.8],
  [330.8, -301.3],
]) {
  const u = Math.floor(x / 100) * 100,
    v = Math.floor(z / 100) * 100;
  installGround(world, u, v, ground(u, v).attributes.position.array);
  const hit = new C.RaycastResult();
  assert(
    world.raycastClosest(new C.Vec3(x, 70, z), new C.Vec3(x, -70, z), {}, hit),
  );
  assert(Math.abs(hit.hitPointWorld.y - elevation(x, z)) < 0.05);
}
for (let x = -600; x < 500; x += 100) {
  const a = ground(x, 0),
    b = ground(x + 100, 0);
  assert.equal(a.index.count, 600);
  for (let j = 0; j < 11; j++)
    for (const attr of ["position", "normal"]) {
      const l = a.attributes[attr],
        r = b.attributes[attr];
      for (let c = 0; c < 3; c++)
        assert.equal(l.getComponent(j * 11 + 10, c), r.getComponent(j * 11, c));
    }
}
