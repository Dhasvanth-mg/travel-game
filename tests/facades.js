import assert from "node:assert/strict";
import * as T from "three";
import {
  addBlock,
  addShops,
  roof,
  shopBand,
  facade,
  region,
} from "../src/buildings.js";
import { wallUV } from "../src/facade.js";
import { inside } from "../src/passage.js";

const close = (a, b) => assert(Math.abs(a - b) < 1e-5, `${a} != ${b}`);
// A non-convex building straddling the edge of a 100 m owner tile.
const footprint = [
  [80, 20],
  [114, 20],
  [114, 29],
  [92, 29],
  [92, 58],
  [80, 58],
  [80, 20],
];
const shape = new T.Shape(footprint.map(([x, z]) => new T.Vector2(x, -z)));
const block = new T.ExtrudeGeometry(shape, {
  depth: 19,
  bevelEnabled: false,
  UVGenerator: wallUV,
})
  .rotateX(-Math.PI / 2)
  .translate(0, 4, 0);
const geometry = [];
addBlock(block, "facade2", 100, (g, material) =>
  geometry.push({ g, material }),
);
assert.equal(
  geometry.reduce((n, item) => n + item.g.attributes.position.count, 0),
  block.attributes.position.count,
);
const roofs = geometry.filter((t) => t.material === "roofDeck");
assert.equal(roofs.length, 1);
const { uv, normal, position } = roofs[0].g.attributes;
let overhang = false;
for (let i = 0; i < position.count; i++) {
  close(position.getY(i), 23);
  close(normal.getY(i), 1);
  close(uv.getX(i), position.getX(i) / 100);
  close(uv.getY(i), position.getZ(i) / 100);
  if (uv.getX(i) > 1) overhang = true;
}
assert(overhang, "leave coordinates for neighboring roof imagery unclamped");
for (const { g, material } of geometry) {
  if (material === "roofDeck") continue;
  assert.equal(material, "facade2");
  const { normal } = g.attributes;
  for (let i = 0; i < normal.count; i++) assert(normal.getY(i) < 0.5);
}

function units(seed) {
  const result = [];
  roof(footprint, 23, 19, seed, {
    add: (g, key) => {
      assert.equal(key, "plantUnit");
      const { position, uv } = g.attributes;
      for (let j = 0; j < position.count; j++) {
        assert(inside(position.getX(j) + 100, position.getZ(j), footprint));
        assert(position.getY(j) >= 23);
        assert(uv.getY(j) >= 0 && uv.getY(j) <= 1);
      }
      g.computeBoundingBox();
      result.push(g.boundingBox.getCenter(new T.Vector3()));
    },
    ox: 100,
    oz: 0,
  });
  return result;
}
let total = 0;
for (let i = 0; i < 25; i++) {
  const items = units(i);
  assert.deepEqual(items, units(i));
  total += items.length;
  for (let j = 0; j < items.length; j++)
    for (let k = j + 1; k < items.length; k++)
      assert(items[j].distanceTo(items[k]) > 3.2);
}
assert(total >= 18);

const house = [
  [0, 0],
  [16, 0],
  [16, 9],
  [0, 9],
  [0, 0],
];
const pitched = [];
roof(
  house,
  8,
  7,
  1,
  { ox: 0, oz: 0, add: (g, key) => pitched.push({ g, key }) },
  region(40, -77),
);
assert.equal(pitched.length, 1);
assert.match(pitched[0].key, /^slate[|]#/);
const slate = pitched[0].g.attributes.uv;
assert(slate.array.every(Number.isFinite));
assert(slate.getX(1) - slate.getX(0) > 3);
assert.match(facade(house, 7, 1, "#ABCDEF", region(40, -77)), /[|]#abcdef$/);

for (const span of [6.1, 9.6, 15.5, 43.2]) {
  const { uv, normal } = shopBand(span, 17, 20).attributes;
  for (let j = 0; j < uv.count; j++) {
    const n = uv.getX(j) * 6;
    if (Math.abs(normal.getX(j)) > 0.5) close(n, Math.round(n));
    else close(uv.getX(j), 0.001);
  }
}
const wall = (x) =>
  wallUV.generateSideWallUV(
    null,
    [x, 0, 0, x + 8, 0, 0, x + 8, 0, 16],
    0,
    1,
    2,
  );
const [a, b, c] = wall(0);
close((b.x - a.x) * 6, 2);
close(c.y - b.y, 1);
assert.notDeepEqual(wall(0), wall(8));
const shopHeights = (y1) => {
  const heights = [];
  addShops([102, 2], [102, 22], 1, y1, {
    ox: 100,
    oz: 0,
    add: (g, key) => {
      assert.equal(key, "shopfront");
      g.computeBoundingBox();
      close(g.boundingBox.min.x, 1.83);
      heights.push(g.boundingBox.min.y);
    },
  });
  return heights;
};
assert.deepEqual(shopHeights(1), [1]);
const uphill = shopHeights(3);
assert.equal(uphill.length, 4);
close(uphill[0], 1.25);
close(uphill[3], 2.75);
console.log(
  "Roof projection, HVAC clearance, roof tiling, window bays and shop grades passed",
);
