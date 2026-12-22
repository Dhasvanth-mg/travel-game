import { frontage } from "./frontage.js";
import { setOrigin, away } from "./projection.js";
import { landmarks } from "./landmarks.js";
import { facade, roof, commercial } from "./buildings.js";
import { wallUV } from "./facade.js";
import { plantings, details } from "./streetscape.js";
import { clipRoad } from "./routes.js";
import { relief, matchEdges } from "./relief.js";
import { streets } from "./geography.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import data from "../data/downtown.json" with { type: "json" };
import { ground, elevation, pavement, size } from "./terrain";
const local = ([x, z]) => [
  -(x + 214) * 0.695 - (z + 123) * 0.719,
  (x + 214) * 0.719 - (z + 123) * 0.695,
];

const roads = data.roads.map(([a, b, ...info]) => [
  local(a),
  local(b),
  ...info,
]);
const crossings = data.crossings.map(local);
const lots = new Map();
const center = (values) => (Math.max(...values) + Math.min(...values)) / 2;
export const keyAt = (x, z) =>
  Math.floor(x / size) + "," + Math.floor(z / size);
data.blocks.forEach((b, i) => {
  const pts = b.map(local);
  const key = keyAt(center(pts.map((p) => p[0])), center(pts.map((p) => p[1])));
  if (!lots.has(key)) lots.set(key, []);
  lots
    .get(key)
    .push({ pts, i, height: data.floors[i] ? data.floors[i] * 3.2 : null });
});
const props = new Map();
const trees = plantings(
  roads,
  data.blocks.map((b) => b.map(local)),
  data.trees.map(local),
);
for (const [kind, points] of [
  ["tree", trees],
  ["lamp", data.lamps.map(local)],
]) {
  points.forEach(([u, v], seed) => {
    const key = keyAt(u, v);
    if (!props.has(key)) props.set(key, []);
    props.get(key).push({ u, v, kind, seed });
  });
}
export function generate(key, geo, sample) {
  const [x, z] = key.split(",").map((n) => Number(n) * size);
  const ox = x,
    oz = z;
  const boxes = [];
  const box = (...args) => boxes.push(args);
  const batches = new Map();
  function add(g, c) {
    if (!batches.has(c)) batches.set(c, []);
    batches.get(c).push(g);
  }
  function slab(x, y, z, w, h, d, c, a = 0, solid = false) {
    add(new T.BoxGeometry(w, h, d).rotateY(a).translate(x - ox, y, z - oz), c);
    if (solid) box(x, y, z, w, h, d, a);
  }
  const storefront = away ? () => {} : frontage(ox, oz, sample, slab, add);
  if (!away) details(x, z, props.get(key) ?? [], sample, add, slab);
  const sites = landmarks(x, z, size, sample, { add, box, slab });
  const outlines = [];
  const segments = geo?.roads ?? [...roads];
  if (!geo && Math.max(Math.abs(x + 50), Math.abs(z + 50)) >= 450) {
    for (let i = -1; i <= 1; i++) {
      const u = x + i * 100,
        v = z + i * 100;
      if (u % 300 === 0 && Math.max(Math.abs(u), Math.abs(z + 50)) >= 450)
        segments.push([
          [u, z - 10],
          [u, z + 110],
        ]);
      if (v % 300 === 0 && Math.max(Math.abs(v), Math.abs(x + 50)) >= 450)
        segments.push([
          [x - 10, v],
          [x + 110, v],
        ]);
    }
  }
  if (!geo && Math.max(Math.abs(x + 50), Math.abs(z + 50)) > 600) {
    let seed = Math.imul(x / 100, 73856093) ^ Math.imul(z / 100, 19349663);
    const random = () =>
      ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 9; i++) {
      const u = x + 16 + 34 * (i % 3) + random() * 6,
        v = z + 16 + 34 * Math.floor(i / 3) + random() * 6;
      const y = sample(u, v);
      if (random() < 0.15) {
        outlines.push([
          [u - 7, v - 5.5],
          [u + 7, v - 5.5],
          [u + 7, v + 5.5],
          [u - 7, v + 5.5],
        ]);
        const h = 3 + Math.floor(random() * 3) * 3;
        slab(u, y + h / 2 - 1, v, 14, h + 2, 11, 0xc9ac8a, 0, true);
        slab(u, y + h, v, 15, 0.6, 12, 0x534943);
        for (let s of [-1, 1])
          slab(u, y + 1.7, v + s * 5.51, 9, 1.1, 0.1, 0x384d58);
      } else if (random() < 0.65) {
        slab(u, y + 1, v, 0.55, 4, 0.55, 0x624331, 0, true);
        add(
          new T.ConeGeometry(2 + random() * 2, 6 + random() * 4, 7).translate(
            u - ox,
            y + 5,
            v - oz,
          ),
          i % 2 ? 0x386148 : 0x57794c,
        );
      }
    }
  }
  (geo?.blocks ?? lots.get(key) ?? []).forEach(({ pts, i, height, color }) => {
    if (sites.covers(pts)) return;
    outlines.push(pts);
    const levels = pts.map(([x, z]) => sample(x, z)),
      base = Math.min(...levels) - 1,
      h = (height ?? 6 + (i % 5) * 3) + Math.max(...levels) - base;
    const way = geo ? null : data.ways[i];
    if (way) storefront(way, base + h);
    const shape = new T.Shape(
      pts.map(([x, z]) => new T.Vector2(x - ox, oz - z)),
    );
    const style = facade(pts, height ?? 6 + (i % 5) * 3, i, color);
    add(
      new T.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: false,
        UVGenerator: wallUV,
      })
        .rotateX(-Math.PI / 2)
        .translate(0, base, 0),
      way === 431253547 ? "campus" : style,
    );
    if (!way) roof(pts, base + h, height ?? 6 + (i % 5) * 3, i, { add, slab, ox, oz });
    for (let j = 1; j < pts.length; j++) {
      let [x, z] = pts[j - 1],
        [u, v] = pts[j],
        l = Math.hypot(u - x, v - z),
        a = Math.atan2(x - u, z - v);
      if (l < 0.05) continue;
      box((x + u) / 2, base + h / 2, (z + v) / 2, 0.24, h, l, a);
      if (l > 1.4) {
        slab(
          (x + u) / 2,
          base + h - 0.12,
          (z + v) / 2,
          0.47,
          0.24,
          l + 0.12,
          0xeee0cd,
          a,
        );
        slab(
          (x + u) / 2,
          base + h - 0.33,
          (z + v) / 2,
          0.27,
          0.17,
          l + 0.05,
          0x534944,
          a,
        );
        if (l > 6 && !way && commercial(pts, height ?? 7)) {
          const band = new T.BoxGeometry(0.34, 3.5, l);
          // Repeat the frontage along the wall rather than stretching it.
          const uv = band.attributes.uv;
          for (let n = 0; n < 8; n++) uv.setX(n, (uv.getX(n) * l) / 18);
          add(
            band
              .rotateY(a)
              .translate(
                (x + u) / 2 - ox,
                Math.min(...levels) + 1.75,
                (z + v) / 2 - oz,
              ),
            "shopfront",
          );
        } else if (l > 6)
          slab(
            (x + u) / 2,
            base + 1.43,
            (z + v) / 2,
            0.31,
            2.86,
            l,
            0x716b61,
            a,
          );
      }
    }
  });
  // Roadside pavilion with an open central entrance.
  function pavilion(x, z, w, d) {
    outlines.push([
      [x - w / 2, z - d / 2],
      [x + w / 2, z - d / 2],
      [x + w / 2, z + d / 2],
      [x - w / 2, z + d / 2],
    ]);
    const wall = (dx, dz, width, depth) =>
      slab(x + dx, 2, z + dz, width, 4, depth, "stone", 0, true);
    wall(w / 2, 0, 0.3, d);
    for (let s of [-1, 1]) {
      wall(0, (s * d) / 2, w, 0.3);
      wall(-w / 2, (s * (d + 2.6)) / 4, 0.3, (d - 2.6) / 2);
    }
    slab(x, 4, z, w + 1, 0.35, d + 1, 0x394442, 0, true);
    for (const side of [-1, 1]) {
      slab(x - w / 2 - 0.17, 1.98, z + side * 3.6, 0.09, 2.64, 3.5, 0x324654);
      for (let n = -1; n <= 1; n++)
        slab(
          x - w / 2 - 0.22,
          1.98,
          z + side * 3.6 + n * 1.7,
          0.08,
          2.75,
          0.09,
          0xbcb9b1,
        );
      slab(x - w / 2 - 0.22, 2.8, z + side * 3.6, 0.08, 0.09, 3.5, 0xbcb9b1);
      slab(x - w / 2 - 0.24, 0.65, z + side * 3.6, 0.2, 0.09, 3.6, 0xbcb9b1);
    }
    slab(x - w / 2 - 0.45, 3.1, z, 1.55, 0.17, 3.65, 0x393634);
    slab(x, 0.04, z, w, 0.05, d, 0xc69669);
    slab(x - w / 2, 3.4, z, 0.5, 1, 3, 0xf8853b, 0, true);
    slab(x + 2, 0.52, z, 1, 1, 5, 0x176667, 0, true);
    for (let s of [-1, 1])
      slab(x, 2, z + s * (d / 2 - 0.2), 5, 2, 0.1, 0x315561);
  }
  if (!away && key === keyAt(13, 0)) pavilion(13, 0, 10, 12);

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
  pack(ground(x, z, sample), null);
  for (const [color, list] of batches) pack(mergeGeometries(list), color);
  const map = {
    outlines,
    roads: segments.map((road) => clipRoad(road, x, z, size)).filter(Boolean),
  };
  return {
    key,
    boxes,
    meshes,
    map,
    bitmap: pavement(segments, x, z, away ? [] : crossings),
  };
}
self.onmessage = async ({ data: { key, online, anchors, frame } }) => {
  if (frame) setOrigin(...frame);
  const [x, z] = key.split(",").map((v) => Number(v) * size);
  const outside = Math.max(Math.abs(x + 50), Math.abs(z + 50)) > 200;
  const distance = Math.max(Math.abs(x + 50), Math.abs(z + 50));
  let [geo, measured] = await Promise.all([
    outside || away ? streets(x, z, online) : null,
    distance >= 550 || away ? relief(x, z, online).catch(() => null) : null,
  ]);
  // Elsewhere in the world there is no bundled district to fall back to.
  const mapped = !!geo;
  if (away) geo ??= { roads: [], blocks: [] };
  const sample = matchEdges(measured ?? elevation, anchors);
  let tile;
  try {
    tile = generate(key, geo, sample);
  } catch (error) {
    if (!geo) throw error;
    geo = away ? { roads: [], blocks: [] } : null;
    tile = generate(key, geo, sample);
    console.warn(error.message);
  }
  tile.source = mapped
    ? "map"
    : outside && online
      ? "fallback"
      : Math.max(Math.abs(x + 50), Math.abs(z + 50)) > 400
        ? "procedural"
        : "local";
  tile.relief =
    distance < 600 && !away ? "USGS" : measured ? "Mapzen" : "Generated";
  tile.features = geo ? geo.roads.length + geo.blocks.length : 0;

  const buffers = tile.meshes.flatMap((m) => [
    m.position.buffer,
    m.normal.buffer,
    m.uv.buffer,
    ...(m.index ? [m.index.buffer] : []),
  ]);
  self.postMessage(tile, [tile.bitmap, ...buffers]);
};
