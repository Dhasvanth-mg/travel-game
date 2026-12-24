import {nearField,onField,fieldHeight,airways,alongStrip} from "./airfield.js";
import {airportScene} from "./airport-buildings.js";
import { lodge, furnish } from "./pavilion.js";
import { frontage } from "./frontage.js";
import { setOrigin, away } from "./projection.js";
import { landmarks } from "./landmarks.js";
import { addBlock, addShops, facade, roof, commercial, region, farColor } from "./buildings.js";
import { elevate } from "./profile.js";
import { controlPlan } from "./controls.js";
import { streetCrossings } from "./crossings.js";
import { decks } from "./decks.js";
import { scenery, groundCover } from "./scenery.js";
import { coords } from "./projection.js";
import { wallUV } from "./facade.js";
import { inside, passage, subtract } from "./passage.js";
import { plantings, details } from "./streetscape.js";
import { clipRoad } from "./routes.js";
import { relief, matchEdges } from "./relief.js";
import { streets } from "./geography.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import data from "../data/downtown.json" with { type: "json" };
import { ground, elevation, pavement, size, divisions, yellowCentre } from "./terrain";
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
const markers = data.controls.map(([p,tag])=>[...local(p),tag]);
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
export function generate(key, geo, dem, { far = false, anchors = [] } = {}) {
  const [x, z] = key.split(",").map((n) => Number(n) * size);
  const ox = x,
    oz = z;
  const boxes = [],
    furniture = [];
  let solids = boxes;
  const box = (...args) => solids.push(args);
  const batches = new Map(),
    // Drawn under Google's buildings too.
    kept = new Map();
  let target = batches;
  function add(g, c) {
    if (!target.has(c)) target.set(c, []);
    target.get(c).push(g.index ? g.toNonIndexed() : g);
  }
  function slab(x, y, z, w, h, d, c, a = 0, solid = false) {
    add(new T.BoxGeometry(w, h, d).rotateY(a).translate(x - ox, y, z - oz), c);
    if (solid) box(x, y, z, w, h, d, a);
  }
  const [lon, lat] = coords(x + 50, z + 50);
  const climate = region(lat, lon);
  const yellow = yellowCentre(lat, lon);
  const outlines = [];
  const site = nearField(x+50, z+50), lines = airways(x, z, geo);
  if(site)geo??={around:[],blocks:[],footprints:[],areas:[]};
  const segments = [...(geo?.around ?? roads)].filter(([a,b])=>!site||!onField((a[0]+b[0])/2,(a[1]+b[1])/2));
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
  const shaped = elevate(segments, site ? fieldHeight(dem) : dem);
  const sample = matchEdges(site ? fieldHeight(shaped.terrain) : shaped.terrain, anchors);
  const near = shaped.roads.filter(
    ([[a, b], [c, d]]) =>
      Math.max(a, c) >= x - 14 &&
      Math.min(a, c) <= x + size + 14 &&
      Math.max(b, d) >= z - 14 &&
      Math.min(b, d) <= z + size + 14,
  );
  const storefront =
    away || far ? () => {} : frontage(ox, oz, sample, slab, add);
  // Trees and lamp posts are solid, but give way to Google's own.
  let streetlights = [];
  const plant = (items) => {
    solids = furniture;
    const clear = site || lines.length
      ? items.filter(({ u, v }) => !onField(u, v) && !alongStrip(u, v, lines))
      : items;
    streetlights = details(x, z, clear, sample, add, slab);
    solids = boxes;
  };
  if (!far) {
    if (!away && !geo) plant(props.get(key) ?? []);
    if (geo)
      plant(
        scenery(
          x,
          z,
          size,
          { roads: near, areas: geo.areas, blocks: geo.footprints },
          climate,
        ),
      );
  }
  const sites = landmarks(x, z, size, sample, { add, box, slab });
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
  // A flat shape in plan, raised between two heights.
  const prism = (points, y0, y1) =>
    new T.ExtrudeGeometry(
      new T.Shape(points.map(([x, z]) => new T.Vector2(x - ox, oz - z))),
      { depth: y1 - y0, bevelEnabled: false, UVGenerator: wallUV },
    )
      .rotateX(-Math.PI / 2)
      .translate(0, y0, 0);
  // A wall from p to q, thickened toward `n`.
  const panel = (p, q, n, y0, y1) =>
    prism(
      [
        p,
        q,
        [q[0] + n[0] * 0.3, q[1] + n[1] * 0.3],
        [p[0] + n[0] * 0.3, p[1] + n[1] * 0.3],
      ],
      y0,
      y1,
    );
  // Footprints of the buildings drawn here in place of Google's.
  const under = [];

  (geo?.blocks ?? lots.get(key) ?? []).forEach(({ pts, i, height, color }) => {
    if (sites.covers(pts)||site&&pts.some(([u,v])=>onField(u,v))) return;
    outlines.push(pts);
    const levels = pts.map(([x, z]) => sample(x, z)),
      base = Math.min(...levels) - 1;
    let h = (height ?? 6 + (i % 5) * 3) + Math.max(...levels) - base;
    const way = geo ? null : data.ways[i];
    if (way) storefront(way, base + h);
    const shape = new T.Shape(
      pts.map(([x, z]) => new T.Vector2(x - ox, oz - z)),
    );
    // The far skyline is one plain mesh per tile.
    if (far) {
      const block = new T.ExtrudeGeometry(shape, {
        depth: h,
        bevelEnabled: false,
        UVGenerator: wallUV,
      })
        .rotateX(-Math.PI / 2)
        .translate(0, base, 0);
      const tone = new T.Color(farColor(pts, i, color, climate));
      const colors = new Float32Array(block.attributes.position.count * 3);
      for (let k = 0; k < colors.length; k += 3) tone.toArray(colors, k);
      block.setAttribute("color", new T.BufferAttribute(colors, 3));
      add(block, "far");
      return;
    }
    const style = facade(pts, height ?? 6 + (i % 5) * 3, i, color, climate);
    const finish = way === 431253547 ? "campus" : style;
    const open = passage(pts, shaped.roads, base, base + h);
    if (open) h = open.top - base;
    target = open?.bridges ? kept : batches;
    if (open?.bridges) under.push(pts);
    for (const [y0, y1] of open?.full ?? [[base, base + h]]) {
      const block = prism(pts, y0, y1);
      if (Math.abs(y1 - base - h) < 0.001) addBlock(block, finish, size, add);
      else add(block, finish);
    }
    const solid = (p, q, y0, y1) =>
      box(
        (p[0] + q[0]) / 2,
        (y0 + y1) / 2,
        (p[1] + q[1]) / 2,
        0.24,
        y1 - y0,
        Math.hypot(q[0] - p[0], q[1] - p[1]),
        Math.atan2(p[0] - q[0], p[1] - q[1]),
      );
    if (open) {
      for (const { p, q, out, y0, y1 } of open.lining) {
        add(panel(p, q, out, y0, y1), finish);
        solid(
          [p[0] + out[0] * 0.15, p[1] + out[1] * 0.15],
          [q[0] + out[0] * 0.15, q[1] + out[1] * 0.15],
          y0,
          y1,
        );
      }
      // Concrete overhead, seen from the road.
      for (const { p, q, r, y } of open.soffits) {
        const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (length < 0.3) continue;
        const nx = (-(q[1] - p[1]) / length) * r,
          nz = ((q[0] - p[0]) / length) * r;
        add(
          prism(
            [
              [p[0] + nx, p[1] + nz],
              [q[0] + nx, q[1] + nz],
              [q[0] - nx, q[1] - nz],
              [p[0] - nx, p[1] - nz],
            ],
            y - 0.12,
            y,
          ),
          0x8d8a83,
        );
      }
    }
    if (!way)
      roof(
        pts,
        base + h,
        height ?? 6 + (i % 5) * 3,
        i,
        { add, ox, oz },
        climate,
      );
    for (let j = 1; j < pts.length; j++) {
      let [x, z] = pts[j - 1],
        [u, v] = pts[j],
        l = Math.hypot(u - x, v - z),
        a = Math.atan2(x - u, z - v);
      if (l < 0.05) continue;
      // A wall a road runs through is open there, up to the headroom.
      const runs = open
        ? open.runs(pts[j - 1], pts[j])
        : [{ p: pts[j - 1], q: pts[j], label: 0 }];
      for (const { p, q, label } of runs) {
        const spans = open ? open.solids(label) : [[base, base + h]];
        for (const [y0, y1] of spans) solid(p, q, y0, y1);
        if (!open) continue;
        // Thicken toward the inside of the building.
        let n = [(v - z) / l, (x - u) / l];
        const mx = (p[0] + q[0]) / 2,
          mz = (p[1] + q[1]) / 2;
        if (!inside(mx + n[0] * 0.15, mz + n[1] * 0.15, pts))
          n = [-n[0], -n[1]];
        for (const [y0, y1] of subtract(spans, open.full))
          add(panel(p, q, n, y0, y1), finish);
      }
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
        for (const { p, q, label } of l > 6 ? runs : []) {
          const span = Math.hypot(q[0] - p[0], q[1] - p[1]),
            mx = (p[0] + q[0]) / 2,
            mz = (p[1] + q[1]) / 2;
          if (label & 1 || span < 0.8) continue;
          if (!way && commercial(pts, height ?? 7)) {
            const start = levels[j - 1], slope = (levels[j] - start) / l;
            const floor = start + slope * Math.hypot(p[0] - x, p[1] - z);
            addShops(p, q, floor, floor + slope * span, { ox, oz, add });
          } else slab(mx, base + 1.43, mz, 0.31, 2.86, span, 0x716b61, a);
        }
      }
    }
    target = batches;
  });
  // Roadside pavilion. The sliding doors move independently of the tile.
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
      wall(
        -w / 2,
        (s * (d + lodge.entrance)) / 4,
        0.3,
        (d - lodge.entrance) / 2,
      );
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
  if (!away && key === keyAt(lodge.x, lodge.z)) {
    pavilion(lodge.x, lodge.z, lodge.width, lodge.depth);
    if (!far) furnish(lodge, slab);
  }

  if(lines.length||site)airportScene({x,z,slab,box,add,sample,outlines,lines,far});
  const spans = decks(near, sample, { x, z, size, add, yellow });

  const meshes = [];
  function pack(g, color, span) {
    meshes.push({
      span,
      position: g.attributes.position.array,
      normal: g.attributes.normal.array,
      uv: g.attributes.uv.array,
      tint: g.attributes.color?.array,
      index: g.index?.array,
      color,
    });
  }
  pack(ground(x, z, sample, divisions), null);
  for (const [color, list] of batches) pack(mergeGeometries(list), color);
  for (const [color, list] of kept) pack(mergeGeometries(list), color, true);
  const streetsHere = far
    ? []
    : shaped.roads.filter(
        ([[a, b], [c, d]]) =>
          Math.max(a, c) >= x - 55 && Math.min(a, c) <= x + size + 55 &&
          Math.max(b, d) >= z - 55 && Math.min(b, d) <= z + size + 55,
      );
  const stripes = far ? [] : geo ? streetCrossings(geo.paths, streetsHere) : away ? [] : crossings;
  const controls = controlPlan(streetsHere, away ? [] : markers, stripes, lat, lon);
  const map = {
    airways:lines,
    controls: controls.filter(
      ({ x: u, z: v }) => u >= x && u < x + size && v >= z && v < z + size,
    ),
    walks: far
      ? []
      : segments
          .filter((r) => !r[4]?.bridge && !r[4]?.tunnel)
          .map((r) => clipRoad(r, x, z, size))
          .filter(Boolean),
    crossings: stripes.filter(
      ([u, v]) => u >= x && u < x + size && v >= z && v < z + size,
    ),
    outlines,
    under,
    roads: near.map((road) => clipRoad(road, x, z, size)).filter(Boolean),
  };
  return {
    key,
    far,
    streetlights,
    boxes: far ? [] : boxes,
    furniture: far ? [] : furniture,
    spans: far ? [] : spans,
    meshes,
    map,
    // Raised road is its own surface, so it is not painted on the ground too.
    bitmap: pavement(
      near.filter((r) => !r[4].deck),
      x,
      z,
      stripes,
      far ? 256 : 1024,
      yellow,
      controls,
      lines,
    ),
    ...groundCover(geo?.areas ?? [], x, z, size),
  };
}
// Ground level last seen, so a failed download does not drop a tile to zero.
let level = null;
self.onmessage = async ({ data: { key, online, anchors, frame, far } }) => {
  if (frame) setOrigin(...frame);
  const [x, z] = key.split(",").map((v) => Number(v) * size);
  const distance = Math.max(Math.abs(x + 50), Math.abs(z + 50));
  const outside = distance > 200;
  let [geo, measured] = await Promise.all([
    // A wide margin keeps bridges and ramps identical from tile to tile.
    outside || away ? streets(x, z, online, far ? 260 : 420) : null,
    // Roads near the edge of the survey reach beyond it.
    distance >= 80 || away ? relief(x, z, online).catch(() => null) : null,
  ]);
  // Elsewhere in the world there is no bundled district to fall back to.
  const mapped = !!geo;
  if (away) geo ??= { around: [], blocks: [], footprints: [], areas: [] };
  if (measured && away) level = measured(x + 50, z + 50);
  const flat = level;
  const dem = measured ?? (away && flat !== null ? () => flat : elevation);
  let tile;
  try {
    tile = generate(key, geo, dem, { far, anchors });
  } catch (error) {
    if (!geo) throw error;
    console.warn(error.message);
    geo = away ? { around: [], blocks: [], footprints: [], areas: [] } : null;
    tile = generate(key, geo, dem, { far, anchors });
  }
  tile.source = mapped
    ? "map"
    : outside && online
      ? "fallback"
      : distance > 400
        ? "procedural"
        : "local";
  tile.relief =
    distance < 600 && !away ? "USGS" : measured ? "Mapzen" : "Generated";
  tile.features = geo ? geo.around.length + geo.blocks.length : 0;

  const buffers = tile.meshes.flatMap((m) => [
    m.position.buffer,
    m.normal.buffer,
    m.uv.buffer,
    ...(m.tint ? [m.tint.buffer] : []),
    ...(m.index ? [m.index.buffer] : []),
  ]);
  self.postMessage(tile, [
    tile.bitmap,
    ...[tile.cover, tile.shine].filter(Boolean),
    ...buffers,
  ]);
};
