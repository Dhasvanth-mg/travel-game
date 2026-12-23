import assert from "node:assert/strict";
import { buildSync } from "esbuild";
import { world, car, box, tick } from "../src/physics.js";
import { ground, installGround } from "../src/terrain.js";
import { fit } from "../src/geography.js";

// The tile generator, with the canvas it paints on stubbed out.
const ctx = new Proxy(
  {},
  { get: (t, k) => t[k] ?? (() => ctx), set: (t, k, v) => ((t[k] = v), true) },
);
globalThis.OffscreenCanvas = class {
  getContext = () => ctx;
  transferToImageBitmap = () => ({});
};
globalThis.Path2D = class {
  moveTo() {}
  lineTo() {}
};
globalThis.self = globalThis;
const bundle = buildSync({
  entryPoints: ["src/world.js"],
  bundle: true,
  format: "esm",
  mainFields: ["module", "main"],
  write: false,
}).outputFiles[0].text;
const { generate } = await import(
  "data:text/javascript," + encodeURIComponent(bundle)
);

const rectangle = (x0, z0, x1, z1) => ({
  x: (x0 + x1) / 2,
  z: (z0 + z1) / 2,
  i: 0,
  height: 11,
  pts: [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1],
    [x0, z0],
  ],
});
const road = (a, b, profile = { kind: "secondary" }) => [
  a,
  b,
  "Road",
  0,
  profile,
];

// An office block built right across a street.
const block = rectangle(1035, 25, 1065, 75);
const street = [];
for (let x = 940; x < 1140; x += 20) street.push(road([x, 50], [x + 20, 50]));
const tile = generate(
  "10,0",
  { around: street, blocks: [block], footprints: [block], areas: [] },
  () => 0,
);
assert(tile.map.under.length, "drawn in place of Google's building");
assert(tile.meshes.some((m) => m.span));

for (let x = 900; x < 1200; x += 100)
  for (let z = -100; z < 200; z += 100)
    installGround(
      world,
      x,
      z,
      ground(x, z, () => 0).attributes.position.array,
    );
for (const args of tile.boxes) box(...args);

function drive(z, seconds) {
  car.position.set(975, 0.9, z);
  car.quaternion.setFromAxisAngle({ x: 0, y: 1, z: 0 }, -Math.PI / 2);
  car.velocity.setZero();
  car.angularVelocity.setZero();
  for (let i = 0; i < 90; i++) tick({}, false, 0, false);
  let farthest = 0;
  for (let i = 0; i < seconds * 90; i++) {
    tick({ w: Math.hypot(car.velocity.x, car.velocity.z) < 14 }, false, 0, false);
    farthest = Math.max(farthest, car.position.x);
  }
  return farthest;
}
assert(drive(50, 9) > 1080, "drives under the building");
assert(drive(52.5, 9) > 1080, "in either lane");
assert(drive(30, 9) < 1036, "the rest of the wall still stands");

// A lane squeezed between houses narrows to fit; an archway keeps its width.
const lane = road([0, 0], [20, 0], { kind: "minor" });
fit([lane], [rectangle(0, 3.2, 20, 12), rectangle(0, -12, 20, -3.2)]);
assert(Math.abs(lane[4].width - 6.2) < 0.001);
const arch = road([0, 0], [20, 0], { kind: "minor" });
fit([arch], [rectangle(5, -12, 15, 12)]);
assert.equal(arch[4].width, undefined);
console.log("passage ok");
