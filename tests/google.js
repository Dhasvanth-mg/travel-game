import assert from "node:assert/strict";
import { Vector3 } from "three";
import { WGS84_ELLIPSOID } from "3d-tiles-renderer";
import { build } from "esbuild";
import { chromium } from "playwright";
import { coords, setOrigin, HOME } from "../src/projection.js";
import { coverage, isSolid, localFrame } from "../src/google.js";
import { installedBrowser } from "./browser.js";

const grid = (height) =>
  Array.from({ length: 81 }, (_, i) => height(i % 9, Math.floor(i / 9)));
assert(
  !isSolid(
    grid(() => 10),
    9,
  ),
  "flat imagery is not coverage",
);
assert(
  !isSolid(
    grid((x, z) => x * 4 + z * 3),
    9,
  ),
  "nor is a steep hill",
);
assert(
  !isSolid(
    grid((x, z) => (x === 4 && z === 4 ? 40 : 0)),
    9,
  ),
  "one spike is not enough",
);
assert(
  isSolid(
    grid((x) => (x % 3 === 0 ? 25 : 0)),
    9,
  ),
  "streets of blocks",
);
assert(!isSolid([], 9));
assert(
  !isSolid(
    grid((x, z) => x * 9 + z * 15),
    9,
  ),
  "a high continuous slope is not a city",
);
assert(
  !isSolid(
    grid((x, z) => (x % 2 === 0 ? NaN : undefined)),
    9,
  ),
);
const check = coverage();
assert.equal(check(0, false), "loading");
assert.equal(check(16000, false), "unavailable");
assert.equal(check(18000, true), "active");
assert.equal(
  check(19000, false, false),
  "loading",
  "never hide generated scenery behind an empty view",
);
assert.equal(check(22000, false), "active", "a brief gap while turning");
assert.equal(check(25000, false), "unavailable", "left the covered area");
assert.equal(check(26000, true), "active", "back in the city");

const position = (x, z, h) => {
  const [lon, lat] = coords(x, z);
  return WGS84_ELLIPSOID.getCartographicToPosition(
    (lat * Math.PI) / 180,
    (lon * Math.PI) / 180,
    h,
    new Vector3(),
  );
};
for (const [lat, lon] of [
  HOME,
  [35.6595, 139.7005],
  [-33.8688, 151.2093],
  [65, 179.9],
]) {
  setOrigin(lat, lon);
  for (const [x, z] of [
    [0, 0],
    [130000, 12000],
    [-140000, 49000],
  ]) {
    const transform = localFrame(x, z);
    const here = position(x, z, 3300).applyMatrix4(transform);
    assert(here.distanceTo(new Vector3(x, 3300, z)) < 0.00001);
    const before = position(x + 100, z + 50, 3300).applyMatrix4(transform);
    const after = position(x + 100, z + 50, 3300).applyMatrix4(
      localFrame(x + 100, z),
    );
    assert(
      before.distanceTo(new Vector3(x + 100, 3300, z + 50)) < 0.12,
      "adjacent road photo alignment",
    );
    assert(before.distanceTo(after) < 0.1, "sub-decimetre origin change");
  }
}
setOrigin(...HOME);
console.log("3D coverage, long-distance tangents and re-entry passed");

// Exercise the same projection and clipping shaders on generated boxes.
// This bundle is kept in memory. No API key, Google tile or network is used.
const bundle = await build({
  stdin: {
    contents: `
    import * as T from "three";
    import {heightProbe} from "./src/google.js";
    import {cutStreet, clip, paintStreets, setShift, SHIFT_CELLS} from "./src/hybrid.js";
    Object.assign(window,{T,heightProbe,cutStreet,clip,paintStreets,setShift,SHIFT_CELLS});
  `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  define: { "import.meta.url": JSON.stringify("https://example.invalid/") },
});
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ offline: true });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => errors.push(r.url()));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const result = await page.evaluate(async () => {
    const renderer = new T.WebGLRenderer({ alpha: true });
    const scene = new T.Scene();
    const group = new T.Group();
    group.visible = false;
    scene.add(group);
    const material = new T.MeshBasicMaterial({ color: 0x559944 });
    for (const [x, y, z] of [
      [25, -327.55, 40],
      [-20, 3370.25, -40],
    ]) {
      const mesh = new T.Mesh(new T.BoxGeometry(12, 20, 12), material);
      mesh.position.set(x, y, z);
      group.add(mesh);
    }
    const target = new T.WebGLRenderTarget(128, 128);
    renderer.setRenderTarget(target);
    const probe = heightProbe(renderer);
    const [above, below] = await Promise.all([
      probe(group, 0, 0, false),
      probe(group, 0, 0, true),
    ]);
    const restored =
      renderer.getRenderTarget() === target &&
      group.parent === scene &&
      !group.visible;
    const signed = [
      above(25, 40),
      below(25, 40),
      above(-20, -40),
      below(-20, -40),
    ];
    const empty = above(0, 0) === undefined;
    const corner = paintStreets(
      [[[0.1, -35], [0.1, 35], null, 0, { width: 7.3, h: [0, 0] }]],
      0,
      0,
      0,
    );
    clip.uCorner.value.set(...corner);
    clip.uHybrid.value = 1;
    setShift(new Float32Array(SHIFT_CELLS ** 2));
    const plane = new T.Mesh(new T.PlaneGeometry(62, 62), material);
    plane.rotation.x = -Math.PI / 2;
    scene.add(plane);
    const camera = new T.OrthographicCamera(-32, 32, 32, -32, 1, 100);
    // Offset the view so a pixel centre samples the filtered edge, where
    // blending a road height into the black background used to leave a sliver.
    camera.position.set(0.28125, 45, 0.046875);
    camera.rotation.x = -Math.PI / 2;
    const solid = (x, z) => {
      const pixel = new Uint8Array(4);
      renderer.readRenderTargetPixels(
        target,
        64 + 2 * x,
        64 - 2 * z,
        1,
        1,
        pixel,
      );
      return pixel.some(Boolean);
    };
    const passes = [];
    for (const shader of [
      material,
      new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }),
    ]) {
      shader.onBeforeCompile = cutStreet;
      plane.material = shader;
      renderer.render(scene, camera);
      passes.push([solid(0, 0), solid(4, -8), solid(12, 0)]);
    }
    return { restored, signed, empty, passes };
  });
  assert.deepEqual(errors, []);
  assert(result.restored && result.empty);
  for (const [i, y] of [-317.55, -337.55, 3380.25, 3360.25].entries())
    assert(
      Math.abs(result.signed[i] - y) < 0.02,
      "height reading " + result.signed[i],
    );
  assert.deepEqual(result.passes, [
    [false, false, true],
    [false, false, true],
  ]);
  console.log(
    "Offline WebGL depth, signed altitude, road cutouts and shadow pass passed",
  );
} finally {
  await browser.close();
}
