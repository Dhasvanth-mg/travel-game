import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import data from "../data/downtown.json" with { type: "json" };
import { ground, elevation, pavement, size } from "./terrain";
const local = ([x, z]) => [
  (x + 214) * 0.695 + (z + 123) * 0.719,
  (x + 214) * 0.719 - (z + 123) * 0.695,
];

const roads = data.roads.map(([a, b]) => [local(a), local(b)]);
const lots = new Map();
const center = (values) => (Math.max(...values) + Math.min(...values)) / 2;
export const keyAt = (x, z) =>
  Math.floor(x / size) + "," + Math.floor(z / size);
data.blocks.forEach((b, i) => {
  const pts = b.map(local);
  const key = keyAt(center(pts.map((p) => p[0])), center(pts.map((p) => p[1])));
  if (!lots.has(key)) lots.set(key, []);
  lots.get(key).push({ pts, i });
});
export function generate(key) {
  const [x, z] = key.split(",").map((n) => Number(n) * size);
  const boxes = [];
  const box = (...args) => boxes.push(args);
  const batches = new Map();
  function add(g, c) {
    if (!batches.has(c)) batches.set(c, []);
    batches.get(c).push(g);
  }
  function slab(x, y, z, w, h, d, c, a = 0, solid = false) {
    add(new T.BoxGeometry(w, h, d).rotateY(a).translate(x, y, z), c);
    if (solid) box(x, y, z, w, h, d, a);
  }
  for (let side of [-575, 575])
    for (let t = -570; t <= 570; t += 20) {
      for (let [x, z, w, d] of [
        [side, t, 1, 20],
        [t, side, 20, 1],
      ])
        if (keyAt(x, z) === key)
          slab(x, elevation(x, z), z, w, 5, d, 0x96948a, 0, true);
    }
  (lots.get(key) ?? []).forEach(({ pts, i }) => {
    const levels = pts.map(([x, z]) => elevation(x, z)),
      base = Math.min(...levels) - 1,
      h = 6 + (i % 5) * 3 + Math.max(...levels) - base;
    const shape = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)));
    add(
      new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
        .rotateX(-Math.PI / 2)
        .translate(0, base, 0),
      [0xba745c, 0xd6bd9a, 0x997065, 0xe3dacc][i % 4],
    );
    for (let j = 1; j < pts.length; j++) {
      let [x, z] = pts[j - 1],
        [u, v] = pts[j],
        l = Math.hypot(u - x, v - z),
        a = Math.atan2(x - u, z - v);
      if (l < 0.05) continue;
      box((x + u) / 2, base + h / 2, (z + v) / 2, 0.24, h, l, a);
      if (l > 3)
        for (let y = 2; y < h; y += 3)
          slab(
            (x + u) / 2,
            base + y,
            (z + v) / 2,
            0.19,
            1.45,
            l - 0.8,
            0x345065,
            a,
          );
    }
  });
  // Roadside pavilion with an open central entrance.
  function pavilion(x, z, w, d) {
    const wall = (dx, dz, width, depth) =>
      slab(x + dx, 2, z + dz, width, 4, depth, 0xf4d6a0, 0, true);
    wall(-w / 2, 0, 0.3, d);
    for (let s of [-1, 1]) {
      wall(0, (s * d) / 2, w, 0.3);
      wall(w / 2, (s * (d + 2.6)) / 4, 0.3, (d - 2.6) / 2);
    }
    slab(x, 4, z, w + 1, 0.35, d + 1, 0x12605f, 0, true);
    slab(x, 0.04, z, w, 0.05, d, 0xc69669);
    slab(x + w / 2, 3.4, z, 0.5, 1, 3, 0xf8853b, 0, true);
    slab(x - 2, 0.52, z, 1, 1, 5, 0x176667, 0, true);
    for (let s of [-1, 1])
      slab(x, 2, z + s * (d / 2 - 0.2), 5, 2, 0.1, 0x315561);
  }
  if (key === keyAt(-13, 0)) pavilion(-13, 0, 10, 12);

  const meshes = [];
  function pack(g, color) {
    meshes.push({
      position: g.attributes.position.array,
      normal: g.attributes.normal.array,
      uv: g.attributes.uv.array,
      index: g.index?.array,
      color,
    });
  }
  pack(ground(x, z), null);
  for (const [color, list] of batches) pack(mergeGeometries(list), color);
  return { key, boxes, meshes, bitmap: pavement(roads, x, z) };
}
self.onmessage = ({ data: key }) => {
  const tile = generate(key);
  const buffers = tile.meshes.flatMap((m) => [
    m.position.buffer,
    m.normal.buffer,
    m.uv.buffer,
    ...(m.index ? [m.index.buffer] : []),
  ]);
  self.postMessage(tile, [tile.bitmap, ...buffers]);
};
