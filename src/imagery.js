import { cached, remember } from "./cache.js";
import { mercator } from "./geography.js";
import { unwrap } from "./projection.js";

const online = location.pathname.endsWith("/live.html");
const tiles = new Map(),
  queue = [];
let active = 0;

function address(kind, x, y) {
  if (kind === "usgs")
    return (
      "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/16/" +
      y +
      "/" +
      x
    );
  if (kind === "weld")
    return (
      "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual/default/2000-12-01/GoogleMapsCompatible_Level12/12/" +
      y +
      "/" +
      x +
      ".jpeg"
    );
  const edge = (n) => (n / 131072 - 0.5) * 40075016.68557849;
  const box = [edge(x), -edge(y + 1), edge(x + 1), -edge(y)]
    .map((n) => n.toFixed(5))
    .join(",");
  return (
    "https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage?bbox=" +
    box +
    "&bboxSR=3857&imageSR=3857&size=512,512&format=jpg&f=image"
  );
}

async function decode(bytes, kind) {
  const image = await createImageBitmap(
    new Blob([bytes], { type: "image/jpeg" }),
  );
  const size = kind === "naip" ? 512 : 256;
  if (image.width !== size || image.height !== size)
    throw Error("Unexpected imagery tile size");
  // ImageServer returns an empty image for some locations beyond coverage.
  const preview = new OffscreenCanvas(8, 8).getContext("2d");
  preview.drawImage(image, 0, 0, 8, 8);
  const pixels = preview.getImageData(0, 0, 8, 8).data;
  if (!pixels.some((v, i) => i % 4 !== 3 && v > 4 && v < 251))
    throw Error("No imagery");
  return image;
}

// Prefer the fast national orthoimage cache for streaming outside the bundled sample.
// Four z17 children can use different quarters of a single z16 response.
const parents = new Map();
async function load(item) {
  const { kind, key, x, y } = item;
  if (kind !== "naip" || PHOTO_TILES[key]) return read(item);
  const parent = { kind: "usgs", x: x >> 1, y: y >> 1 };
  parent.key = "usgs-" + parent.x + "-" + parent.y;
  if (!parents.has(parent.key)) {
    parents.set(
      parent.key,
      read(parent).catch(() => null),
    );
    if (parents.size > 24) parents.delete(parents.keys().next().value);
  }
  const image = await parents.get(parent.key);
  if (!image) {
    parents.delete(parent.key);
    return read(item);
  }
  return createImageBitmap(image, (x % 2) * 128, (y % 2) * 128, 128, 128);
}

async function read({ key, kind, x, y }) {
  const sample = PHOTO_TILES[key];
  if (sample)
    return decode(
      Uint8Array.from(atob(sample), (c) => c.charCodeAt(0)),
      kind,
    );
  const id = "imagery/v1/" + key;
  const bytes = await cached(id);
  if (bytes) return decode(bytes, kind);
  if (!online) return null;
  const response = await fetch(address(kind, x, y), {
    credentials: "omit",
    signal: AbortSignal.timeout(kind === "usgs" ? 3500 : 8500),
  });
  if (!response.ok) throw Error("Imagery HTTP " + response.status);
  const body = await response.arrayBuffer();
  const image = await decode(body, kind);
  await remember(id, body);
  return image;
}
function pump() {
  while (active < 4 && queue.length) {
    const item = queue.shift();
    active++;
    load(item)
      .then((image) => {
        item.image = image;
      })
      .catch(() => {
        item.image = null;
      })
      .finally(() => {
        active--;
        item.expires = item.image ? Infinity : Date.now() + 45000;
        for (const notify of item.listeners) notify();
        item.listeners.clear();
        pump();
      });
  }
}
function tile(kind, x, y, notify) {
  const key = kind + "-" + x + "-" + y;
  let item = tiles.get(key);
  tiles.delete(key);
  if (!item || item.expires < Date.now()) {
    item = { kind, x, y, key, listeners: new Set() };
    if (queue.length > 200) {
      const expired = queue.shift();
      expired.image = null;
      expired.expires = Date.now() + 6000;
      for (const listener of expired.listeners) listener();
      expired.listeners.clear();
    }
    queue.push(item);
    pump();
  }
  tiles.set(key, item);
  if (tiles.size > 220) tiles.delete(tiles.keys().next().value);
  if (item.image === undefined) item.listeners.add(notify);
  return item.image;
}

// Compute a local Jacobian from world metres to fractional XYZ tile coordinates.
// Subtract the origin before drawing to preserve precision far from spawn.
export function drawImagery(ctx, kind, [x, z], worldToCanvas, notify) {
  const level = kind === "naip" ? 17 : 12,
    n = 2 ** level;
  const dims = { loaded: 0, pending: 0, total: 0 };
  const xyz = (a, b) => mercator(a, b).map((v) => (v * n) / 16384);
  let o, dx, dz;
  try {
    o = xyz(x, z);
    dx = xyz(x + 1, z);
    dz = xyz(x, z + 1);
  } catch {
    return dims;
  }
  const toWorld = new DOMMatrix([
    unwrap(dx[0], o[0], n) - o[0],
    dx[1] - o[1],
    unwrap(dz[0], o[0], n) - o[0],
    dz[1] - o[1],
    0,
    0,
  ]).inverse();
  const toScreen = worldToCanvas.translate(x, z).multiply(toWorld);
  const inverse = toScreen.inverse();
  const corners = [0, ctx.canvas.width].flatMap((u) =>
    [0, ctx.canvas.height].map((v) =>
      inverse.transformPoint(new DOMPoint(u, v)),
    ),
  );
  const us = corners.map((p) => Math.floor(p.x + o[0])),
    vs = corners.map((p) => Math.floor(p.y + o[1]));
  const x0 = Math.min(...us),
    x1 = Math.max(...us),
    y0 = Math.min(...vs),
    y1 = Math.max(...vs);
  if (!Number.isFinite(x0 + y0 + x1 + y1) || (x1 - x0 + 1) * (y1 - y0 + 1) > 40)
    return dims;
  ctx.save();
  ctx.setTransform(toScreen);
  for (let i = x0; i <= x1; i++)
    for (let j = y0; j <= y1; j++) {
      dims.total++;
      const col = ((i % n) + n) % n;
      if (kind === "naip" && (col / n > 0.33 || j / n < 0.14 || j / n > 0.47))
        continue;
      const image = tile(kind, col, j, notify);
      if (image === undefined) dims.pending++;
      if (!image) continue;
      const margin = 0.45 / Math.hypot(toScreen.a, toScreen.b);
      ctx.drawImage(
        image,
        i - o[0] - margin,
        j - o[1] - margin,
        1 + 2 * margin,
        1 + 2 * margin,
      );
      dims.loaded++;
    }
  ctx.restore();
  return dims;
}

export function paintGround(texture, tile, x, z, size, report) {
  const { bitmap: pavement, cover } = tile;
  const ctx = texture.image.getContext("2d");
  const transform = new DOMMatrix()
    .scale(ctx.canvas.width / size)
    .translate(-x, -z);
  let disposed = false,
    scheduled = false;
  function refresh() {
    if (disposed || scheduled) return;
    scheduled = true;
    queueMicrotask(paint);
  }
  function paint() {
    scheduled = false;
    if (disposed) return;
    ctx.fillStyle = tile.base ?? "#587c3c";
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    // Parks and water from the map, until photographs cover them.
    if (cover) ctx.drawImage(cover, 0, 0, ctx.canvas.width, ctx.canvas.height);
    // Richer, darker orthophotos sit better beside lit geometry.
    ctx.filter = "saturate(1.4) contrast(1.1) brightness(0.8)";
    const result = drawImagery(
      ctx,
      "naip",
      [x + size / 2, z + size / 2],
      transform,
      refresh,
    );
    ctx.filter = "none";
    ctx.drawImage(pavement, 0, 0);
    texture.needsUpdate = true;
    report(result);
  }
  paint();
  return () => {
    disposed = true;
    pavement.close();
    cover?.close();
  };
}
