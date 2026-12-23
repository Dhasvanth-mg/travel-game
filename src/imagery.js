import { cached, remember } from "./cache.js";
import { mercator } from "./geography.js";
import { unwrap, coords } from "./projection.js";
import {
  imageryPlan,
  sources,
  tileURL,
  keyFor,
  tilePart,
} from "./imagery-sources.js";

const online = location.pathname.endsWith("/live.html");
const tiles = new Map(),
  queue = [],
  backoff = new Map();
let active = 0;

async function decode(bytes, kind) {
  const image = await createImageBitmap(new Blob([bytes]));
  const size = sources[kind].pixels ?? 256;
  if (image.width === size && image.height === size) {
    const ctx = new OffscreenCanvas(12, 12).getContext("2d");
    ctx.drawImage(image, 0, 0, 12, 12);
    const rgba = ctx.getImageData(0, 0, 12, 12).data;
    let valid = 0,
      variation = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i + 3] < 220) continue;
      variation = Math.max(
        variation,
        Math.abs(rgba[i] - rgba[0]),
        Math.abs(rgba[i + 1] - rgba[1]),
        Math.abs(rgba[i + 2] - rgba[2]),
      );
      if (
        rgba[i] + rgba[i + 1] + rgba[i + 2] > 12 &&
        rgba[i] + rgba[i + 1] + rgba[i + 2] < 753
      )
        valid++;
    }
    // Border tiles sometimes arrive as an empty JPEG or transparent PNG with HTTP 200.
    if (valid > 20 && variation > 1) return image;
  }
  image.close();
  throw Error("No imagery");
}

async function read({ key, kind, z, x, y }) {
  const sample = PHOTO_TILES[key];
  if (sample)
    return decode(
      Uint8Array.from(atob(sample), (c) => c.charCodeAt(0)),
      kind,
    );
  const id = "imagery/v1/" + key,
    persistent = !sources[kind].transient;
  if (persistent) {
    const bytes = await cached(id);
    if (bytes) {
      try {
        return await decode(bytes, kind);
      } catch {
        /* Replace invalid cached data. */
      }
    }
  }
  if (!online || (backoff.get(kind) ?? 0) > Date.now()) return null;
  let response;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      response = await fetch(tileURL(kind, z, x, y), {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(kind === "usgs" ? 3500 : 5500),
      });
      break;
    } catch (error) {
      if (attempt || error.name === "TimeoutError") throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 350 + Math.random() * 250),
      );
    }
  }
  if (!response.ok) {
    if ([429, 503].includes(response.status)) {
      const pause = Number(response.headers.get("retry-after")) || 60;
      backoff.set(kind, Date.now() + Math.max(30, pause) * 1000);
    }
    return null;
  }
  const bytes = await response.arrayBuffer();
  const image = await decode(bytes, kind);
  if (persistent) void remember(id, bytes);
  return image;
}

function trim() {
  if (tiles.size <= 192) return;
  for (const [key, item] of tiles) {
    if (item.image === undefined) continue;
    item.image?.close();
    tiles.delete(key);
    if (tiles.size <= 192) break;
  }
}

function pump() {
  while (active < 4 && queue.length) {
    const item = queue.shift();
    if (!item.listeners.size) {
      tiles.delete(item.key);
      continue;
    }
    active++;
    read(item)
      .then((image) => {
        item.image = image;
      })
      .catch(() => {
        item.image = null;
      })
      .finally(() => {
        active--;
        item.expires = item.image ? Infinity : Date.now() + 60000;
        for (const notify of item.listeners) notify();
        item.listeners.clear();
        trim();
        pump();
      });
  }
}

function tile(kind, z, x, y, notify, priority) {
  const key = keyFor(kind, z, x, y);
  let item = tiles.get(key);
  tiles.delete(key);
  if (!item || item.expires < Date.now()) {
    item = { key, kind, z, x, y, priority, listeners: new Set() };
    queue.push(item);
    queue.sort((a, b) => a.priority - b.priority);
  }
  tiles.set(key, item);
  if (item.image === undefined) {
    item.listeners.add(notify);
    if (priority < item.priority) {
      item.priority = priority;
      queue.sort((a, b) => a.priority - b.priority);
    }
    pump();
  }
  return item.image;
}

export function unsubscribe(notify) {
  for (const item of tiles.values()) item.listeners.delete(notify);
}

// Work at a shared XYZ level so each missing patch can use the exact
// sub-rectangle of a coarser parent, including across the date line.
export function drawImagery(
  ctx,
  layer,
  [x, z],
  worldToCanvas,
  notify,
  priority = 0,
  detailedOnly = false,
) {
  const dims = { loaded: 0, pending: 0, total: 0, kinds: [], detail: 0 };
  const [lon, lat] = coords(x, z);
  if (Math.abs(lat) > 85) return dims;
  const regional = layer === "weld";
  const scale = Math.hypot(worldToCanvas.a, worldToCanvas.b);
  const diagonal = Math.hypot(ctx.canvas.width, ctx.canvas.height) / scale;
  const maxZoom = Math.max(
    1,
    Math.min(
      regional ? 14 : 17,
      Math.floor(
        Math.log2(
          (5 * 40075016.69 * Math.cos((lat * Math.PI) / 180)) / diagonal,
        ),
      ),
    ),
  );
  const plan = imageryPlan(lon, lat, regional, online, maxZoom);
  // A cached national parent can be shared between four NAIP quadrants.
  if (plan[0]?.kind === "naip") plan.unshift({ kind: "usgs", z: 16 });
  const level = Math.max(...plan.map((l) => l.z)),
    n = 2 ** level;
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
    y0 = Math.max(0, Math.min(...vs)),
    y1 = Math.min(n - 1, Math.max(...vs));
  if (!Number.isFinite(x0 + y0 + x1 + y1) || (x1 - x0 + 1) * (y1 - y0 + 1) > 49)
    return dims;
  ctx.save();
  ctx.setTransform(toScreen);
  const margin = 0.55 / Math.hypot(toScreen.a, toScreen.b);
  const kinds = new Set();
  for (let i = x0; i <= x1; i++) {
    for (let j = y0; j <= y1; j++) {
      dims.total++;
      const bundled = level === 17 && PHOTO_TILES[keyFor("naip", 17, i, j)];
      for (const candidate of plan) {
        const { kind, z: zoom } = candidate;
        if (detailedOnly && zoom < 16) continue;
        if (kind === "usgs" && bundled) continue;
        const part = tilePart(i, j, level, zoom);
        const image = tile(kind, zoom, part.x, part.y, notify, priority);
        if (image === undefined) {
          dims.pending++;
          break;
        }
        if (!image) continue;
        const w = image.width;
        ctx.drawImage(
          image,
          part.u * w,
          part.v * w,
          part.span * w,
          part.span * w,
          i - o[0] - margin,
          j - o[1] - margin,
          1 + 2 * margin,
          1 + 2 * margin,
        );
        dims.loaded++;
        if (zoom >= 16) dims.detail++;
        kinds.add(kind);
        break;
      }
    }
  }
  ctx.restore();
  dims.kinds = [...kinds];
  return dims;
}

const shown = new Map();
let lastCredit = "";
function showCredits() {
  const kinds = [...new Set([...shown.values()].flat())].sort();
  const key = kinds.join("/");
  if (key === lastCredit) return;
  lastCredit = key;
  renderCredits(document.getElementById("photoCredits"), kinds);
}

export function renderCredits(target, kinds) {
  target.replaceChildren();
  for (const kind of kinds) {
    const { link, credit } = sources[kind];
    if (target.childNodes.length) target.append(" · ");
    if (!link) target.append(credit);
    else {
      const a = document.createElement("a");
      a.href = link;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = credit;
      target.append(a);
    }
  }
}
export function paintGround(texture, tile, x, z, size, report) {
  const { bitmap: pavement, cover } = tile;
  const ctx = texture.image.getContext("2d");
  const transform = new DOMMatrix()
    .scale(ctx.canvas.width / size)
    .translate(-x, -z);
  let disposed = false,
    scheduled = false,
    retry;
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
    if (cover) ctx.drawImage(cover, 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.filter = "saturate(1.16) contrast(1.06) brightness(0.91)";
    const result = drawImagery(
      ctx,
      "naip",
      [x + size / 2, z + size / 2],
      transform,
      refresh,
      tile.far ? 2 : 1,
    );
    ctx.filter = "none";
    shown.set(texture, result.kinds);
    showCredits();
    report(result);
    ctx.drawImage(pavement, 0, 0);
    texture.needsUpdate = true;
    clearTimeout(retry);
    if (online && !result.pending && result.loaded < result.total)
      retry = setTimeout(refresh, 65000 + Math.random() * 8000);
  }
  paint();
  return () => {
    disposed = true;
    clearTimeout(retry);
    shown.delete(texture);
    showCredits();
    unsubscribe(refresh);
    pavement.close();
    cover?.close();
  };
}

// Roof footprints are assigned to a block by their centre. Use their actual
// bounds rather than clipping the photograph at the block boundary.
export function paintRoofs(texture, x, z, size) {
  const ctx = texture.image.getContext("2d");
  const transform = new DOMMatrix()
    .scale(ctx.canvas.width / size)
    .translate(-x, -z);
  let disposed = false,
    queued = false;
  function refresh() {
    if (disposed || queued) return;
    queued = true;
    queueMicrotask(paint);
  }
  function paint() {
    if (disposed) return;
    queued = false;
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    const result = drawImagery(
      ctx,
      "naip",
      [x + size / 2, z + size / 2],
      transform,
      refresh,
      2,
      true,
    );
    shown.set(texture, result.kinds);
    showCredits();
    texture.needsUpdate = true;
  }
  paint();
  return () => {
    disposed = true;
    shown.delete(texture);
    unsubscribe(refresh);
    showCredits();
  };
}
