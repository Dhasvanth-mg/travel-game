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
  const lights = [];
  for (const { u, v, kind, seed } of items) {
    const base = sample(u, v);
    if (kind === "lamp") {
      lights.push({ x: u, y: base + 5.02, z: v });
      slab(u, base + 2.7, v, 0.119, 5.5, 0.119, 0x303b3f, 0, true);
      slab(u, base + 0.43, v, 0.245, 0.85, 0.245, 0x303b3f);
      slab(u, base + 5.37, v, 0.55, 0.16, 0.55, 0xffe9ad);
      slab(u, base + 5.5, v, 0.634, 0.12, 0.634, 0x303b3f);
      slab(u, base + 5.37, v, 0.34, 0.14, 0.34, 0xfff1c9);
      continue;
    }
    const mature = u > 3 && u < 16 && v < 50 && v > -160;
    const r = (mature ? 4.3 : 2.45) + (seed % 11) * 0.135;
    const trunk = 3 + r * 0.72;
    const bark = 0x524637;
    const bx = u - x,
      bz = v - z;
    slab(u, base + trunk / 2, v, 0.34, trunk, 0.34, bark, 0, true);
    for (let j = 0; j < 5; j++) {
      const angle = j * 2.4 + seed;
      const dx = Math.sin(angle),
        dz = Math.cos(angle);
      const spread = j === 4 ? 0 : r * 0.52;
      const y = base + trunk + r * (j === 4 ? 0.93 : 0.08 + 0.07 * j);
      if (j !== 4) {
        const branch = new T.CylinderGeometry(0.065, 0.17, r * 0.82, 5)
          .rotateX(0.8)
          .rotateY(angle)
          .translate(
            bx + dx * spread * 0.49,
            base + trunk - r * 0.16,
            bz + dz * spread * 0.49,
          );
        add(branch, bark);
      }
      for (let k = 0; k < 2; k++) {
        const crown = new T.PlaneGeometry(r * 1.85, r * 1.72)
          .rotateX(k ? 0.42 : -0.21)
          .rotateY(angle + 1.57 * k)
          .translate(bx + dx * spread, y, bz + dz * spread);
        add(crown, "leaves");
      }
    }
  }
  return lights;
}
