import { coords, project, unwrap } from "./projection.js";
import { cached, remember } from "./cache.js";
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
  const roads = [],
    blocks = [];
  for (const name of ["transportation", "building"]) {
    const layer = data.layers[name];
    if (!layer) continue;
    for (let n = 0; n < layer.length; n++) {
      const feature = layer.feature(n),
        props = feature.properties;
      if (
        name === "transportation" &&
        (feature.type !== 2 ||
          ![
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
          ].includes(props.class))
      )
        continue;
      if (name === "building" && feature.type !== 3) continue;
      for (const line of feature.loadGeometry()) {
        const pts = line.map((p) =>
          local(i + p.x / feature.extent, j + p.y / feature.extent),
        );
        if (name === "transportation") {
          for (let k = 1; k < pts.length; k++)
            roads.push([
              ...(Number(props.oneway) === -1
                ? [pts[k], pts[k - 1]]
                : [pts[k - 1], pts[k]]),
              props.name ?? names.get(Math.floor(feature.id / 10)),
              Number(props.layer) || 0,
              {
                kind: props.class,
                lanes: Number(props.lanes) || null,
                oneway: Math.abs(Number(props.oneway)) === 1,
              },
            ]);
        } else if (pts.length >= 4) {
          const xs = pts.map((p) => p[0]),
            zs = pts.map((p) => p[1]);
          const x = (Math.min(...xs) + Math.max(...xs)) / 2,
            z = (Math.min(...zs) + Math.max(...zs)) / 2;
          const [u, v] = mercator(x, z);
          if (Math.floor(unwrap(u, i, count)) === i && Math.floor(v) === j)
            blocks.push({
              x,
              z,
              pts,
              i: n,
              color: /^#[0-9a-f]{6}$/i.test(props.colour) ? props.colour : null,
              height: Math.min(
                400,
                Math.max(3, Number(props.render_height) || 7),
              ),
            });
        }
      }
    }
  }
  if (!stored) await remember(id, bytes);
  const result = { roads, blocks };
  cache.set(key, result);
  if (cache.size > 12) cache.delete(cache.keys().next().value);
  return result;
}
export async function streets(x, z, online) {
  try {
    const corners = [
      [-12, -12],
      [112, -12],
      [-12, 112],
      [112, 112],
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
    return {
      roads: tiles.flatMap((t) =>
        t.roads.filter(
          ([[a, b], [c, d]]) =>
            Math.max(a, c) >= x - 10 &&
            Math.min(a, c) <= x + 110 &&
            Math.max(b, d) >= z - 10 &&
            Math.min(b, d) <= z + 110,
        ),
      ),
      blocks: tiles.flatMap((t) =>
        t.blocks.filter(
          (b) => b.x >= x && b.x < x + 100 && b.z >= z && b.z < z + 100,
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
