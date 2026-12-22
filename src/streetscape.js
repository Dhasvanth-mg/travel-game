import * as T from "three";
import { closest } from "./routes.js";

function contains([x, z], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a)
      inside = !inside;
  }
  return inside;
}

// Fill long bare verges only when there is room between the road and a facade.
export function plantings(roads, blocks, mapped) {
  const planted = [...mapped];
  const walls = blocks.flatMap((b) => b.slice(1).map((p, i) => [b[i], p]));
  for (const [a, b] of roads) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz);
    if (length < 24) continue;
    for (const side of [-1, 1]) {
      for (let n = 12; n < length - 6; n += 17) {
        const p = [
          a[0] + (dx * n + side * dz * 8.7) / length,
          a[1] + (dz * n - side * dx * 8.7) / length,
        ];
        // The storefront side of West College has a parking lane, not a tree row.
        if (p[0] < 0 && p[0] > -12 && p[1] > -90 && p[1] < 45) continue;
        if (Math.abs(p[0]) < 19 && Math.abs(p[1]) < 10) continue;
        if (planted.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 9))
          continue;
        if (
          closest(p, roads).gap < 8 ||
          closest(p, walls)?.gap < 1.9 ||
          blocks.some((b) => contains(p, b))
        )
          continue;
        planted.push(p);
      }
    }
  }
  return planted;
}

export function details(x, z, items, sample, add, slab) {
  for (const { u, v, kind, seed } of items) {
    const base = sample(u, v);
    if (kind === "lamp") {
      slab(u, base + 2.7, v, 0.119, 5.5, 0.119, 0x303b3f, 0, true);
      slab(u, base + 0.43, v, 0.245, 0.85, 0.245, 0x303b3f);
      slab(u, base + 5.37, v, 0.55, 0.16, 0.55, 0xffe9ad);
      slab(u, base + 5.5, v, 0.634, 0.12, 0.634, 0x303b3f);
      continue;
    }
    const r = 2.15 + (seed % 11) * 0.115;
    const trunk = 3.2 + r * 0.58;
    const color = [0x4a743a, 0x729142, 0x608544, 0x396547][seed % 4];
    slab(u, base + trunk / 2, v, 0.324, trunk, 0.324, 0x614831, 0, true);
    for (let j = 0; j < 4; j++) {
      const angle = j * 2.095 + seed;
      const crown = new T.IcosahedronGeometry(1, 0)
        .rotateY(angle)
        .scale(r * 0.86, j === 3 ? r * 0.95 : r * 0.78, r * 0.865)
        .translate(
          u - x + (j === 3 ? 0 : Math.sin(angle) * r * 0.58),
          base + trunk + (j === 3 ? r * 0.87 : 0),
          v - z + (j === 3 ? 0 : Math.cos(angle) * r * 0.58),
        );
      add(crown, color);
    }
  }
}
