// Runs the whole Google 3D path against a stand-in tileset made here: a flat
// street-level plane with blocks on it. No API key or Google request is used.
// Needs the network for the game's own map data.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { Matrix4 } from "three";
import { WGS84_ELLIPSOID } from "3d-tiles-renderer";
import { coords } from "../src/projection.js";
import terrain from "../data/terrain.json" with { type: "json" };
import { installedBrowser } from "./browser.js";

// A minimal binary glTF. Axes are east, up and south, in metres.
function city() {
  const points = [],
    index = [];
  function quad(a, b, c, d) {
    const n = points.length / 3;
    points.push(...a, ...b, ...c, ...d);
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const roof = (x, z, w, y) =>
    quad([x - w, y, z - w], [x - w, y, z + w], [x + w, y, z + w], [x + w, y, z - w]);
  roof(0, 0, 500, 0);
  for (let x = -150; x <= 150; x += 50)
    for (let z = -150; z <= 150; z += 50) {
      const u = x + 25,
        v = z + 25,
        w = 9,
        h = 24;
      roof(u, v, w, h);
      const corners = [[-w, -w], [w, -w], [w, w], [-w, w]];
      corners.forEach(([a, b], i) => {
        const [c, d] = corners[(i + 1) % 4];
        quad([u + a, 0, v + b], [u + c, 0, v + d], [u + c, h, v + d], [u + a, h, v + b]);
      });
    }
  const position = Buffer.from(new Float32Array(points).buffer),
    faces = Buffer.from(new Uint32Array(index).buffer);
  const json = {
    asset: { version: "2.0", copyright: "Stand-in tiles" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    materials: [{ doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.75, 0.3, 0.55, 1], metallicFactor: 0 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: points.length / 3, type: "VEC3", min: [-500, 0, -500], max: [500, 24, 500] },
      { bufferView: 1, componentType: 5125, count: index.length, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: position.length },
      { buffer: 0, byteOffset: position.length, byteLength: faces.length },
    ],
    buffers: [{ byteLength: position.length + faces.length }],
  };
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (text.length % 4)) % 4);
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32LE(data.length, 0);
    head.writeUInt32LE(type, 4);
    return [head, data];
  };
  const body = [...chunk(0x4e4f534a, Buffer.from(text)), ...chunk(0x004e4942, Buffer.concat([position, faces]))];
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + body.reduce((n, b) => n + b.length, 0), 8);
  return Buffer.concat([header, ...body]);
}

const [lon, lat] = coords(0, 0);
// Google heights include the geoid, which the game has to discover.
const height = terrain.base - 33.5;
const frame = WGS84_ELLIPSOID.getEastNorthUpFrame(
  (lat * Math.PI) / 180,
  (lon * Math.PI) / 180,
  height,
  new Matrix4(),
);
const tileset = {
  asset: { version: "1.1" },
  geometricError: 500,
  root: {
    transform: frame.toArray(),
    boundingVolume: { sphere: [0, 0, 0, 750] },
    geometricError: 0,
    refine: "REPLACE",
    content: { uri: "/v1/3dtiles/city.glb?session=stand-in" },
  },
};
const model = city();
const page = process.argv[2] ?? resolve("dist/live.html");
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-gpu", "--ignore-gpu-blocklist"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("https://tile.googleapis.com/**", (route) => {
    const root = route.request().url().includes("root.json");
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: root ? "application/json" : "model/gltf-binary",
      body: root ? JSON.stringify(tileset) : model,
    });
  });
  await p.addInitScript(() => {
    localStorage.googleKey = "stand-in";
    localStorage.traffic = "off";
    window.readbacks = 0;
    const read = WebGL2RenderingContext.prototype.readPixels;
    WebGL2RenderingContext.prototype.readPixels = function (...args) {
      window.readbacks++;
      return read.apply(this, args);
    };
  });
  await p.goto(pathToFileURL(page).href);
  await p.waitForSelector('#stream[data-ready="true"]', { timeout: 90000 });
  await p.waitForSelector("#googleCredit:not([hidden])", { timeout: 30000 });
  await p.waitForTimeout(8000);
  const before = await p.evaluate(() => window.readbacks);
  await p.waitForTimeout(20000);
  const parked = (await p.evaluate(() => window.readbacks)) - before;
  await p.screenshot({ path: "dist/google-stand-in.png" });
  await p.keyboard.down("w");
  await p.waitForTimeout(5000);
  await p.keyboard.up("w");
  await p.waitForTimeout(2000);
  const driven = (await p.evaluate(() => window.readbacks)) - before - parked;
  assert(await p.isVisible("#googleCredit"), "3D view stayed active while driving");
  assert(driven > 0, "moving starts new surveys");
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ active: true, readbacksParked20s: parked, readbacksDriving7s: driven }));
} finally {
  await browser.close();
}
