import { coords, project, unwrap } from "./projection.js";
import { cached, remember } from "./cache.js";
import { inside, gap } from "./passage.js";
import { roadWidth } from "./terrain.js";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
const count = 2 ** 14;
const rad = Math.PI / 180;
export function mercator(x, z) {
  const [lon, lat] = coords(x, z);
  if (Math.abs(lat) > 85) throw Error("Beyond Mercator coverage");
  return [
    ((lon + 180) * count) / 360,
    ((1 - Math.asinh(Math.tan(lat * rad)) / Math.PI) * count) / 2,
  ];
}
function local(u, v) {
  return project(
    (u * 360) / count - 180,
    Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / count))) / rad,
  );
}
const DRIVABLE = [
  "motorway",
  "trunk",
  "primary",
  "secondary",
  "tertiary",
  "minor",
  "service",
  "residential",
  "living_street",
  "unclassified",
];
const COVER = {
  wood: "wood",
  forest: "wood",
  grass: "grass",
  farmland: "farm",
  wetland: "grass",
  sand: "sand",
  rock: "rock",
  ice: "snow",
};
const USE = {
  cemetery: "grass",
  pitch: "pitch",
  playground: "pitch",
  commercial: "paved",
  retail: "paved",
  industrial: "paved",
  railway: "paved",
};
const cache = new Map();
let template,
  retry = 0;
async function request(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(4500),
    credentials: "omit",
  });
  if (!r.ok) throw Error("Map HTTP " + r.status);
  return r;
}
async function read(i, j, online) {
  const key = i + "," + j;
  if (cache.has(key)) return cache.get(key);
  const id = "osm14/" + key;
  const stored = await cached(id);
  let bytes = stored;
  if (!bytes) {
    if (!online || Date.now() < retry) return null;
    template ??= request("https://tiles.openfreemap.org/planet")
      .then((r) => r.json())
      .then((t) => t.tiles[0]);
    const url = (await template)
      .replace("{z}", 14)
      .replace("{x}", ((i % count) + count) % count)
      .replace("{y}", j);
    bytes = await (await request(url)).arrayBuffer();
  }
  const data = new VectorTile(new PbfReader(new Uint8Array(bytes)));
  // Road labels are a separate layer. Match only corresponding OSM way IDs.
  const labels = data.layers.transportation_name;
  const names = new Map();
  if (labels)
    for (let n = 0; n < labels.length; n++) {
      const f = labels.feature(n);
      if (f.id && f.properties.name)
        names.set(Math.floor(f.id / 10), f.properties.name);
    }
  const airways = [],
    roads = [],
    paths = [],
    blocks = [],
    areas = [];
  const world = (p, feature) =>
    local(i + p.x / feature.extent, j + p.y / feature.extent);
  const features = (name, visit) => {
    const layer = data.layers[name];
    if (layer)
      for (let n = 0; n < layer.length; n++) visit(layer.feature(n), n);
  };
  features("transportation", (feature) => {
    const props = feature.properties;
    if (feature.type !== 2) return;
    // Surface paths can reveal a pedestrian crossing. Do not treat subway
    // passages, indoor corridors or bridges as walks at street level.
    const walk =
      props.class === "path" &&
      (props.subclass === "footway" || props.subclass === "pedestrian") &&
      !props.indoor &&
      !props.brunnel &&
      !Number(props.layer) &&
      !Number(props.level);
    if (!walk && !DRIVABLE.includes(props.class)) return;
    for (const line of feature.loadGeometry())
      for (let k = 1; k < line.length; k++) {
        // Neighbouring tiles overlap. Cutting at the tile edge makes their
        // road ends meet in the same place instead of doubling up.
        const cut = clipTile(line[k - 1], line[k], feature.extent);
        if (!cut) continue;
        const pts = cut.map((p) => world(p, feature));
        if (walk) {
          paths.push(pts);
          continue;
        }
        roads.push([
          ...(Number(props.oneway) === -1 ? [pts[1], pts[0]] : pts),
          props.name ?? names.get(Math.floor(feature.id / 10)),
          Number(props.layer) || 0,
          {
            kind: props.class,
            unpaved: props.surface === "unpaved",
            lanes: Number(props.lanes) || null,
            oneway: Math.abs(Number(props.oneway)) === 1,
            bridge: props.brunnel === "bridge",
            tunnel: props.brunnel === "tunnel",
            ramp: !!props.ramp,
          },
        ]);
      }
  });
  features("building", (feature, n) => {
    const props = feature.properties;
    // An outline whose parts are mapped separately would be drawn twice.
    if (feature.type !== 3 || props.hide_3d) return;
    for (const line of feature.loadGeometry()) {
      const pts = line.map((p) => world(p, feature));
      if (pts.length < 4) continue;
      const xs = pts.map((p) => p[0]),
        zs = pts.map((p) => p[1]);
      const x = (Math.min(...xs) + Math.max(...xs)) / 2,
        z = (Math.min(...zs) + Math.max(...zs)) / 2;
      const [u, v] = mercator(x, z);
      if (Math.floor(unwrap(u, i, count)) !== i || Math.floor(v) !== j)
        continue;
      blocks.push({
        x,
        z,
        pts,
        i: n,
        color: /^#[0-9a-f]{6}$/i.test(props.colour) ? props.colour : null,
        height: Math.min(400, Math.max(3, Number(props.render_height) || 7)),
      });
    }
  });
  // A tunnel at ground level through a building is an archway, not a dip.
  for (const [a, b, , layer, profile] of roads)
    if (
      profile.tunnel &&
      layer >= 0 &&
      blocks.some(({ pts }) =>
        inside((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pts),
      )
    )
      profile.tunnel = false;
  fit(roads, blocks);
  const area = (feature, kind) => {
    if (!kind || feature.type !== 3) return;
    const rings = feature
      .loadGeometry()
      .map((ring) => ring.map((p) => world(p, feature)));
    const all = rings.flat();
    const xs = all.map((p) => p[0]),
      zs = all.map((p) => p[1]);
    areas.push({
      kind,
      rings,
      box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    });
  };
  // Aviation geometry is separate from public road lanes and routing.
  features("aeroway", (feature) => {
    const { class: kind, ref } = feature.properties;
    if (kind === "apron" && feature.type === 3) {
      area(feature, "paved");
      return;
    }
    if (feature.type !== 2 || !["runway", "taxiway"].includes(kind)) return;
    for (const points of feature.loadGeometry())
      for (let k = 1; k < points.length; k++) {
        const cut = clipTile(points[k - 1], points[k], feature.extent);
        if (!cut) continue;
        const [a, b] = cut.map((p) => world(p, feature));
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05) continue;
        airways.push({ a, b, kind, ref, width: kind === "runway" ? 45 : 16 });
      }
  });
  features("landcover", (f) => area(f, COVER[f.properties.class]));
  features("park", (f) => area(f, "grass"));
  features("landuse", (f) => area(f, USE[f.properties.class]));
  // Water is painted last so that nothing covers it.
  features("water", (f) => area(f, "water"));
  if (!stored) await remember(id, bytes);
  const result = { roads, blocks, areas, paths, airways };
  cache.set(key, result);
  if (cache.size > 16) cache.delete(cache.keys().next().value);
  return result;
}
// Where buildings stand closer together than a road is usually wide, narrow it
// to fit. Buildings the road runs into are archways, and are left out.
export function fit(roads, blocks) {
  const cell = 25,
    walls = new Map();
  const visit = (a, b, reach, see) => {
    const span = (axis) => [
      Math.floor((Math.min(a[axis], b[axis]) - reach) / cell),
      Math.floor((Math.max(a[axis], b[axis]) + reach) / cell),
    ];
    const [u0, u1] = span(0),
      [v0, v1] = span(1);
    for (let u = u0; u <= u1; u++)
      for (let v = v0; v <= v1; v++) see(u + "," + v);
  };
  for (const block of blocks)
    for (let k = 1; k < block.pts.length; k++) {
      const wall = [block.pts[k - 1], block.pts[k], block];
      visit(wall[0], wall[1], 0, (key) => {
        if (!walls.has(key)) walls.set(key, []);
        walls.get(key).push(wall);
      });
    }
  for (const [a, b, , , profile] of roads) {
    if (profile.bridge || profile.tunnel || profile.ramp) continue;
    const width = roadWidth(profile),
      near = new Map();
    visit(a, b, width / 2, (key) => {
      for (const [c, d, block] of walls.get(key) ?? [])
        near.set(block, Math.min(near.get(block) ?? Infinity, gap(a, b, c, d)));
    });
    let room = width / 2;
    for (const [block, distance] of near)
      if (
        distance > 0 &&
        distance < room &&
        !inside((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, block.pts)
      )
        room = distance;
    // Never so narrow that two cars cannot pass.
    if (room < width / 2)
      profile.width = Math.min(width, Math.max(5.2, room * 2 - 0.2));
  }
}
// Liang-Barsky clip of a tile-space segment to the tile itself.
function clipTile(a, b, extent) {
  let start = 0,
    end = 1;
  for (const axis of ["x", "y"]) {
    const delta = b[axis] - a[axis];
    if (!delta) {
      if (a[axis] < 0 || a[axis] > extent) return null;
      continue;
    }
    const p = -a[axis] / delta,
      q = (extent - a[axis]) / delta;
    start = Math.max(start, Math.min(p, q));
    end = Math.min(end, Math.max(p, q));
    if (start >= end) return null;
  }
  return [start, end].map((t) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  }));
}
// Roads reach `margin` beyond the tile so that bridges and their ramps come out
// the same whichever tile works them out.
export async function streets(x, z, online, margin = 12) {
  try {
    const corners = [
      [-margin, -margin],
      [100 + margin, -margin],
      [-margin, 100 + margin],
      [100 + margin, 100 + margin],
    ].map(([a, b]) => mercator(x + a, z + b));
    const us = corners.map((p) =>
        Math.floor(unwrap(p[0], corners[0][0], count)),
      ),
      vs = corners.map((p) => Math.floor(p[1]));
    const requests = [];
    for (let i = Math.min(...us); i <= Math.max(...us); i++)
      for (let j = Math.min(...vs); j <= Math.max(...vs); j++)
        requests.push(read(i, j, online));
    const tiles = await Promise.all(requests);
    if (tiles.some((t) => !t)) return null;
    const within =
      (reach) =>
      ([[a, b], [c, d]]) =>
        Math.max(a, c) >= x - reach &&
        Math.min(a, c) <= x + 100 + reach &&
        Math.max(b, d) >= z - reach &&
        Math.min(b, d) <= z + 100 + reach;
    const around = tiles.flatMap((t) => t.roads.filter(within(margin)));
    return {
      around,
      airways: tiles.flatMap((t) =>
        t.airways.filter((r) => within(70)([r.a, r.b])),
      ),
      paths: tiles.flatMap((t) => t.paths.filter(within(45))),
      // Neighbouring buildings too, so that nothing is planted inside one.
      footprints: tiles.flatMap((t) =>
        t.blocks.filter(
          (b) => b.x > x - 40 && b.x < x + 140 && b.z > z - 40 && b.z < z + 140,
        ),
      ),
      blocks: tiles.flatMap((t) =>
        t.blocks.filter(
          (b) => b.x >= x && b.x < x + 100 && b.z >= z && b.z < z + 100,
        ),
      ),
      areas: tiles.flatMap((t) =>
        t.areas.filter(
          ({ box }) =>
            box[2] >= x &&
            box[0] <= x + 100 &&
            box[3] >= z &&
            box[1] <= z + 100,
        ),
      ),
    };
  } catch (e) {
    console.warn("Local fallback", e.message);
    retry = Date.now() + 30000;
    template = null;
    return null;
  }
}
