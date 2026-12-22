import { unwrap, away } from "./projection.js";
import { cached, remember } from "./cache.js";
import { mercator } from "./geography.js";
import { elevation } from "./terrain.js";
import terrain from "../data/terrain.json" with { type: "json" };

// Pixel centers in the zoom 13 Terrarium grid.
function pixel(x, z) {
  return mercator(x, z).map((v) => v * 128 - 0.5);
}
const cache = new Map();
let retry = 0;
async function raster(i, j, online) {
  const key = i + "," + j;
  if (cache.has(key)) return cache.get(key);
  const id = "terrarium13/" + key;
  const stored = await cached(id);
  let bytes = stored;
  try {
    if (!bytes) {
      if (!online || Date.now() < retry) return null;
      const r = await fetch(
        "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/" +
          (((i % 8192) + 8192) % 8192) +
          "/" +
          j +
          ".png",
        { credentials: "omit", signal: AbortSignal.timeout(5000) },
      );
      if (!r.ok) throw Error("Elevation HTTP " + r.status);
      bytes = await r.arrayBuffer();
    }
    const image = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
      {
        colorSpaceConversion: "none",
      },
    );
    const ctx = new OffscreenCanvas(256, 256).getContext("2d");
    ctx.drawImage(image, 0, 0);
    image.close();
    const data = ctx.getImageData(0, 0, 256, 256).data;
    const heights = new Float32Array(256 * 256);
    for (let n = 0; n < heights.length; n++)
      heights[n] =
        data[4 * n] * 256 +
        data[4 * n + 1] +
        data[4 * n + 2] / 256 -
        32768 -
        terrain.base;
    if (!stored) await remember(id, bytes);
    cache.set(key, heights);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
    return heights;
  } catch (e) {
    retry = Date.now() + 30000;
    console.warn("Elevation unavailable", e.message);
    return null;
  }
}
export function blend(x, z, height) {
  if (away) return height;
  const t = Math.min(
    1,
    Math.max(0, (Math.max(Math.abs(x), Math.abs(z)) - 600) / 200),
  );
  return elevation(x, z) + (height - elevation(x, z)) * t * t * (3 - 2 * t);
}
export async function relief(x, z, online) {
  const corners = [
    [-120, -120],
    [-120, 220],
    [220, -120],
    [220, 220],
  ].map(([a, b]) => pixel(x + a, z + b));
  const wrap = (u) => unwrap(u, corners[0][0], 8192 * 256);
  const us = corners.map((p) => wrap(p[0])),
    vs = corners.map((p) => p[1]);
  const tiles = new Map();
  const jobs = [];
  for (
    let i = Math.floor(Math.min(...us) / 256);
    i <= Math.floor((Math.max(...us) + 1) / 256);
    i++
  )
    for (
      let j = Math.floor(Math.min(...vs) / 256);
      j <= Math.floor((Math.max(...vs) + 1) / 256);
      j++
    )
      jobs.push(
        raster(i, j, online).then((data) => tiles.set(i + "," + j, data)),
      );
  await Promise.all(jobs);
  if ([...tiles.values()].some((v) => !v)) return null;
  function sample(i, j) {
    const tile = tiles.get(Math.floor(i / 256) + "," + Math.floor(j / 256));
    return tile?.[(j & 255) * 256 + (i & 255)];
  }
  const read = (a, b) => {
    const [raw, v] = pixel(a, b);
    const u = wrap(raw);
    const i = Math.floor(u),
      j = Math.floor(v),
      dx = u - i,
      dz = v - j;
    const h =
      (1 - dz) * ((1 - dx) * sample(i, j) + dx * sample(i + 1, j)) +
      dz * ((1 - dx) * sample(i, j + 1) + dx * sample(i + 1, j + 1));
    return Number.isFinite(h) ? blend(a, b, h) : elevation(a, b);
  };
  if (!away) return read;
  const spread = [
    [0, 0],
    [35, 0],
    [-35, 0],
    [0, 35],
    [0, -35],
  ];
  return (a, b) =>
    spread.reduce((sum, [u, v]) => sum + read(a + u, b + v), 0) / spread.length;
}

// Preserve mounted boundaries even when the network changes mid-drive.
// Corrections fade over a tile, including at arbitrary building sample points.
export function matchEdges(sample, anchors) {
  const offsets = anchors.map(([x, z, h]) => [x, z, h - sample(x, z)]);
  if (!offsets.some((a) => Math.abs(a[2]) > 0.0001)) return sample;
  return (x, z) => {
    const h = sample(x, z);
    let sum = 0,
      total = 0;
    for (const [u, v, delta] of offsets) {
      const d = Math.hypot(u - x, v - z);
      if (d === 0) return h + delta;
      if (d >= 100) continue;
      const weight = (1 / d - 0.01) ** 2;
      sum += weight * delta;
      total += weight;
    }
    return h + sum / (total + 0.001);
  };
}
