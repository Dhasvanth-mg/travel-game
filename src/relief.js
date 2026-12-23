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
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function raster(i, j, online) {
  const key = i + "," + j;
  if (cache.has(key)) return cache.get(key);
  const id = "terrarium13/" + key;
  const stored = await cached(id);
  let bytes = stored;
  try {
    if (!bytes) {
      if (!online || Date.now() < retry) return null;
      // A missing tile would flatten the ground, so try hard before giving up.
      for (let attempt = 0; !bytes; attempt++)
        try {
          const r = await fetch(
            "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/" +
              (((i % 8192) + 8192) % 8192) +
              "/" +
              j +
              ".png",
            { credentials: "omit", signal: AbortSignal.timeout(8000) },
          );
          if (!r.ok) throw Error("Elevation HTTP " + r.status);
          bytes = await r.arrayBuffer();
        } catch (e) {
          if (attempt >= 2) throw e;
          await pause(700);
        }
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
    retry = Date.now() + 8000;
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
// City elevation data includes rooftops and noise, which read as random humps.
// Cutting away anything narrower than the window (a morphological opening) and
// blurring the result keeps real hills and valleys and drops the rest.
export function smoother(raw) {
  const memo = () => new Map();
  const low = memo(),
    opened = memo(),
    high = memo(),
    closed = memo();
  const cached = (map, i, j, make) => {
    const key = i * 4194304 + j;
    let value = map.get(key);
    if (value === undefined) map.set(key, (value = make()));
    return value;
  };
  const window = (i, j, read, pick, radius = 2) => {
    let best = read(i, j);
    for (let a = -radius; a <= radius; a++)
      for (let b = -radius; b <= radius; b++)
        best = pick(best, read(i + a, j + b));
    return best;
  };
  const lowest = (i, j) => cached(low, i, j, () => window(i, j, raw, Math.min));
  const open = (i, j) =>
    cached(opened, i, j, () => window(i, j, lowest, Math.max));
  // A narrow negative outlier (often a drainage channel or missing
  // sample) survives opening. Close just those small pits before filtering.
  const highest = (i, j) =>
    cached(high, i, j, () => window(i, j, open, Math.max, 1));
  const close = (i, j) =>
    cached(closed, i, j, () => window(i, j, highest, Math.min, 1));
  return (i, j) => {
    let sum = 0;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        sum += close(i + a, j + b) * (2 - Math.abs(a)) * (2 - Math.abs(b));
    return sum / 16;
  };
}
export async function relief(x, z, online) {
  // Wide enough for the roads a tile needs around itself, plus the filter.
  const corners = [
    [-520, -520],
    [-520, 620],
    [620, -520],
    [620, 620],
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
    return tile?.[(j & 255) * 256 + (i & 255)] ?? NaN;
  }
  // Long streets and bridge ends can extend beyond the requested raster.
  // Keep the full filter footprint in bounds rather than invent a zero
  // height at the remote end and spreading it down the approach.
  const clampPixel = (pixels) => {
    const min = Math.floor(Math.min(...pixels) / 256) * 256 + 7;
    const max = (Math.floor((Math.max(...pixels) + 1) / 256) + 1) * 256 - 9;
    return (v) => Math.min(max, Math.max(min, v));
  };
  const east = clampPixel(us),
    south = clampPixel(vs);
  const smooth = smoother(sample);
  return (a, b) => {
    const [raw, row] = pixel(a, b);
    const u = east(wrap(raw)),
      v = south(row);
    const i = Math.floor(u),
      j = Math.floor(v),
      dx = u - i,
      dz = v - j;
    const h =
      (1 - dz) * ((1 - dx) * smooth(i, j) + dx * smooth(i + 1, j)) +
      dz * ((1 - dx) * smooth(i, j + 1) + dx * smooth(i + 1, j + 1));
    return Number.isFinite(h) ? blend(a, b, h) : elevation(a, b);
  };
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
