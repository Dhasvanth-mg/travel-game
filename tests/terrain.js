import { DrivingWorld } from "../src/physics.js";
import { ground, elevation, installGround, divisions } from "../src/terrain.js";
import * as C from "cannon-es";
import assert from "node:assert/strict";
const world = new C.World();

assert.equal(elevation(0, 0), 0);
for (const [x, z] of [
  [12345678.3, -7654321.4],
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
        assert.equal(
          l.getComponent(j * 11 + 10, c),
          r.getComponent(j * 11, c) +
            (attr === "position" && c === 0 ? 100 : 0),
        );
    }
}

import { blend } from "../src/relief.js";
const measured = (x, z) => blend(x, z, 25 + Math.sin(x / 60) * 5 + z / 100);
for (const x of [500, 600, 700, 800]) {
  const left = ground(x, 0, measured),
    right = ground(x + 100, 0, measured);
  for (let j = 0; j < 11; j++) {
    for (const attr of ["position", "normal"]) {
      const a = left.attributes[attr],
        b = right.attributes[attr];
      for (let c = 0; c < 3; c++)
        assert.equal(
          a.getComponent(j * 11 + 10, c),
          b.getComponent(j * 11, c) +
            (attr === "position" && c === 0 ? 100 : 0),
        );
    }
  }
  const testWorld = new DrivingWorld();
  installGround(testWorld, x, 0, left.attributes.position.array);
  const vertex = new C.RaycastResult();
  testWorld.rayTest(
    new C.Vec3(x + 50, 100, 50),
    new C.Vec3(x + 50, -100, 50),
    vertex,
  );
  assert(
    vertex.hasHit &&
      Math.abs(vertex.hitPointWorld.y - measured(x + 50, 50)) < 0.001,
  );
  const hit = new C.RaycastResult();
  assert(
    testWorld.raycastClosest(
      new C.Vec3(x + 53, 100, 52),
      new C.Vec3(x + 53, -100, 52),
      {},
      hit,
    ),
  );
  assert(
    Math.abs(
      hit.hitPointWorld.y -
        (0.7 * measured(x + 50, 50) +
          0.1 * measured(x + 60, 50) +
          0.2 * measured(x + 60, 60)),
    ) < 0.001,
  );
}

import { matchEdges } from "../src/relief.js";
const anchors = Array.from({ length: 11 }, (_, n) => [1200, n * 10, 45 + n]);
const fallback = matchEdges(elevation, anchors);
const edgeMesh = ground(1200, 0, fallback);
for (const [x, z, h] of anchors) {
  assert.equal(edgeMesh.attributes.position.getY((z / 10) * 11), h);
  assert.equal(fallback(x + 100, z), elevation(x + 100, z));
}

// The streamed 5 m grid must use the same diagonal for rendering, tile
// boundaries and suspension rays, even on non-planar ground below sea level.
const uneven = (x, z) =>
  -220 + Math.sin(x / 13) + Math.cos(z / 17) + Math.sin((x + z) / 9);
const fine = ground(0, 0, uneven, divisions);
const adjacent = ground(100, 0, uneven, divisions);
const stride = divisions + 1,
  step = 100 / divisions;
for (let j = 0; j < stride; j++) {
  assert.equal(
    fine.attributes.position.getY(j * stride + divisions),
    adjacent.attributes.position.getY(j * stride),
  );
  assert.equal(
    fine.attributes.normal.getX(j * stride + divisions),
    adjacent.attributes.normal.getX(j * stride),
  );
}
const testWorld = new DrivingWorld();
installGround(testWorld, 0, 0, fine.attributes.position.array);
for (const [a, b] of [
  [0.1, 0.8],
  [0.8, 0.1],
  [0.5, 0.5],
]) {
  const result = new C.RaycastResult();
  const x = 50 + a * step,
    z = 50 + b * step;
  testWorld.rayTest(new C.Vec3(x, -210, z), new C.Vec3(x, -235, z), result);
  const expected =
    (1 - Math.max(a, b)) * uneven(50, 50) +
    Math.min(a, b) * uneven(50 + step, 50 + step) +
    Math.abs(a - b) * uneven(50 + (a > b ? step : 0), 50 + (a > b ? 0 : step));
  assert(
    result.hasHit && Math.abs(result.hitPointWorld.y - expected) < 0.00005,
  );
}
