import { closest } from "./routes.js";
import { roadWidth } from "./terrain.js";

// Away from the surveyed downtown the map has no street furniture, so trees and
// lamps are placed along roads and across parks and woods. Positions depend
// only on the ground itself, so a tile always comes back the same.
const COLORS = {
  water: "#1d3f55",
  wood: "#3a5730",
  grass: "#5f8040",
  farm: "#8d8a55",
  sand: "#cdb98c",
  rock: "#8b867e",
  snow: "#e8edf2",
  paved: "#7f7c76",
  pitch: "#4c8749",
};

const chance = (x, z, salt = 0) => {
  const n = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return n - Math.floor(n);
};

function inside([x, z], ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}
// Even-odd across all rings, so holes stay empty.
const covers = (area, p) =>
  area.rings.reduce((hit, ring) => hit !== inside(p, ring), false);

export function scenery(x, z, size, { roads, areas, blocks }, climate) {
  const items = [];
  const nearby = blocks.filter(({ pts }) =>
    pts.some(([u, v]) => Math.abs(u - x - 50) < 90 && Math.abs(v - z - 50) < 90),
  );
  const owned = ([u, v]) => u >= x && u < x + size && v >= z && v < z + size;
  const free = (p, gap) =>
    !roads.some((r) => {
      const hit = closest(p, [r]);
      return hit && hit.gap < roadWidth(r[4]) / 2 + gap;
    }) && !nearby.some(({ pts }) => inside(p, pts));
  const wet = (p) => areas.some((a) => a.kind === "water" && covers(a, p));
  const plant = ([u, v], kind) =>
    items.push({ u, v, kind, seed: Math.floor(chance(u, v, 3) * 97) });

  for (const [a, b, , , profile] of roads) {
    if (profile.deck || profile.tunnel || items.length > 70) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 4) continue;
    const dx = (b[0] - a[0]) / length,
      dz = (b[1] - a[1]) / length;
    const busy = ["primary", "secondary", "tertiary", "trunk"].includes(
      profile.kind,
    );
    const off = roadWidth(profile) / 2 + 2.4;
    // Stations are fixed along the line, whichever way the road was cut.
    const start = a[0] * dx + a[1] * dz;
    for (let s = Math.ceil(start / 11) * 11; s < start + length; s += 11) {
      const n = s - start;
      for (const side of [-1, 1]) {
        const p = [
          a[0] + dx * n + dz * off * side,
          a[1] + dz * n - dx * off * side,
        ];
        if (!owned(p)) continue;
        const slot = Math.round(s / 11);
        const lamp = busy && slot % 3 === 0 && side > 0;
        if (!lamp && chance(p[0], p[1]) > climate.street) continue;
        if (free(p, 1.2) && !wet(p)) plant(p, lamp ? "lamp" : "tree");
      }
    }
  }
  for (const area of areas) {
    const step = area.kind === "wood" ? 9 : area.kind === "grass" ? 21 : 0;
    if (!step) continue;
    for (let u = Math.ceil(x / step) * step; u < x + size; u += step)
      for (let v = Math.ceil(z / step) * step; v < z + size; v += step) {
        if (items.length > 150) return items;
        const p = [
          u + (chance(u, v, 1) - 0.5) * step * 0.8,
          v + (chance(u, v, 2) - 0.5) * step * 0.8,
        ];
        if (chance(u, v) > (area.kind === "wood" ? 0.8 : 0.3)) continue;
        if (owned(p) && covers(area, p) && !wet(p) && free(p, 3)) plant(p, "tree");
      }
  }
  return items;
}

// Parks, water and other ground cover as a picture to lie under the roads.
export function groundCover(areas, left, top, size) {
  if (!areas.length) return {};
  const scale = 512 / size;
  const path = (area) => {
    const shape = new Path2D();
    for (const ring of area.rings) {
      ring.forEach(([u, v], i) =>
        shape[i ? "lineTo" : "moveTo"](
          (u - left) * scale,
          (v - top) * scale,
        ),
      );
      shape.closePath();
    }
    return shape;
  };
  const cover = new OffscreenCanvas(512, 512),
    paint = cover.getContext("2d");
  for (const area of areas) {
    paint.fillStyle = COLORS[area.kind];
    paint.fill(path(area), "evenodd");
  }
  // Water is glossy; everything else stays matt.
  let shine;
  const water = areas.filter((a) => a.kind === "water");
  if (water.length) {
    const canvas = new OffscreenCanvas(512, 512),
      ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = "#585858";
    for (const area of water) ctx.fill(path(area), "evenodd");
    shine = canvas.transferToImageBitmap();
  }
  return { cover: cover.transferToImageBitmap(), shine };
}
