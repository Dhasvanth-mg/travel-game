import * as T from "three";
import { closest } from "./routes.js";
import { roadWidth, laneCount } from "./terrain.js";

// Road that stands clear of the ground: surface, sides, guard rails, pillars.
const THICK = 0.8,
  SHOULDER = 0.7,
  CONCRETE = 0x9b978d,
  RAIL = 0xb9b5aa;

function mesh(corners, faces, uvs) {
  const position = [],
    uv = [];
  faces.forEach((face, n) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      position.push(...corners[face[k]]);
      uv.push(...(uvs?.[n]?.[k] ?? [0, 0]));
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

export function decks(roads, terrain, { x, z, size, add }) {
  const bodies = [];
  const near = roads.filter(
    ([[a, b], [c, d]]) =>
      Math.max(a, c) >= x - 30 &&
      Math.min(a, c) <= x + size + 30 &&
      Math.max(b, d) >= z - 30 &&
      Math.min(b, d) <= z + size + 30,
  );
  // Collision boxes: centre, size, heading and slope.
  const solid = (a, b, ha, hb, width, thick, drop) => {
    const flat = Math.hypot(b[0] - a[0], b[1] - a[1]);
    bodies.push([
      (a[0] + b[0]) / 2,
      (ha + hb) / 2 + drop,
      (a[1] + b[1]) / 2,
      width,
      thick,
      Math.hypot(flat, hb - ha) + 0.3,
      Math.atan2(b[0] - a[0], b[1] - a[1]),
      -Math.atan2(hb - ha, flat),
    ]);
  };
  for (const road of near) {
    const [a, b, , , profile] = road;
    if (!profile.deck) continue;
    const mx = (a[0] + b[0]) / 2,
      mz = (a[1] + b[1]) / 2;
    // Each piece is built once, by the tile holding its middle.
    if (mx < x || mx >= x + size || mz < z || mz >= z + size) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.3) continue;
    const dx = (b[0] - a[0]) / length,
      dz = (b[1] - a[1]) / length;
    const [ha, hb] = profile.h,
      hm = (ha + hb) / 2;
    const road_ = roadWidth(profile),
      half = road_ / 2 + SHOULDER;
    // Overlap neighbours a little so bends leave no cracks.
    const lap = 0.35,
      rise = ((hb - ha) / length) * lap;
    const ends = [
      [a[0] - dx * lap, ha - rise, a[1] - dz * lap],
      [b[0] + dx * lap, hb + rise, b[1] + dz * lap],
    ];
    const edge = (end, side, y = 0) => {
      const [u, h, v] = ends[end];
      return [u + dz * side * half - x, h + y, v - dx * side * half - z];
    };
    const v = length / 12;
    add(
      mesh(
        [edge(0, 1, 0.03), edge(0, -1, 0.03), edge(1, -1, 0.03), edge(1, 1, 0.03)],
        [[0, 1, 2, 3]],
        [
          [
            [0, 0],
            [1, 0],
            [1, v],
            [0, v],
          ],
        ],
      ),
      "road|" +
        [laneCount(profile), +!!profile.oneway, road_.toFixed(1)].join("|"),
    );
    // A low ramp with nothing beneath is filled in; a high one is a slab.
    const depth = (end) => {
      const [u, h, w] = ends[end];
      const gap = h - terrain(u, w);
      return !profile.bridge && gap < 3.5
        ? Math.max(THICK, gap + 0.4)
        : THICK;
    };
    const da = depth(0),
      db = depth(1);
    add(
      mesh(
        [
          edge(0, 1),
          edge(0, -1),
          edge(1, -1),
          edge(1, 1),
          edge(0, 1, -da),
          edge(0, -1, -da),
          edge(1, -1, -db),
          edge(1, 1, -db),
        ],
        [
          [0, 3, 7, 4],
          [2, 1, 5, 6],
          [4, 7, 6, 5],
          [1, 0, 4, 5],
          [3, 2, 6, 7],
        ],
      ),
      CONCRETE,
    );
    solid(a, b, ha, hb, half * 2, THICK, -THICK / 2);

    // Guard rails, left open wherever another road joins at this height.
    for (const side of [-1, 1]) {
      const off = side * (half - 0.15);
      const open = near.some((other) => {
        if (other === road) return false;
        const [c, d, , , p] = other;
        const hit = closest([mx + dz * off, mz - dx * off], [[c, d]]);
        if (!hit) return false;
        const h = p.h[0] + (p.h[1] - p.h[0]) * hit.t;
        return hit.gap < roadWidth(p) / 2 + 0.25 && Math.abs(h - hm) < 2.2;
      });
      if (open) continue;
      const from = [a[0] + dz * off, a[1] - dx * off],
        to = [b[0] + dz * off, b[1] - dx * off];
      const rail = new T.BoxGeometry(0.24, 0.9, Math.hypot(length, hb - ha))
        .rotateX(-Math.atan2(hb - ha, length))
        .rotateY(Math.atan2(dx, dz))
        .translate(
          (from[0] + to[0]) / 2 - x,
          hm + 0.45,
          (from[1] + to[1]) / 2 - z,
        );
      add(rail, RAIL);
      solid(from, to, ha, hb, 0.28, 1.1, 0.55);
    }

    // Pillars under the higher spans, never standing in a road below.
    const floor = terrain(mx, mz);
    if (hm - floor > 3.2 && Math.abs(Math.round(mx / 14 + mz / 14)) % 2 === 0) {
      const blocked = near.some(([c, d, , , p]) => {
        const hit = closest([mx, mz], [[c, d]]);
        return (
          hit &&
          p.h[0] + (p.h[1] - p.h[0]) * hit.t < hm - 2 &&
          hit.gap < roadWidth(p) / 2 + 1.6
        );
      });
      if (!blocked) {
        const tall = hm - THICK - floor + 1;
        add(
          new T.BoxGeometry(1.3, tall, 1.3).translate(
            mx - x,
            floor - 1 + tall / 2,
            mz - z,
          ),
          CONCRETE,
        );
        bodies.push([mx, floor - 1 + tall / 2, mz, 1.3, tall, 1.3, 0, 0]);
      }
    }
  }
  return bodies;
}
