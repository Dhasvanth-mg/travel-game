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

export function decks(roads, terrain, { x, z, size, add, yellow = true }) {
  const bodies = [];
  const near = roads.filter(
    ([[a, b], [c, d]]) =>
      Math.max(a, c) >= x - 30 &&
      Math.min(a, c) <= x + size + 30 &&
      Math.max(b, d) >= z - 30 &&
      Math.min(b, d) <= z + size + 30,
  );
  // Collision boxes: centre, size, heading and slope.
  const solid = (a, b, ha, hb, width, thick, drop, pad = 0.15) => {
    const flat = Math.hypot(b[0] - a[0], b[1] - a[1]);
    bodies.push([
      (a[0] + b[0]) / 2,
      (ha + hb) / 2 + drop,
      (a[1] + b[1]) / 2,
      width,
      thick,
      Math.hypot(flat, hb - ha) + 2 * pad,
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
    const {
      joinA = 0,
      joinB = 0,
      distance = 0,
      sign = 1,
    } = profile.paint ?? {};
    // A common cross-section at each joint avoids triangular gaps and
    // overlap on bends. Match both rail ends to the same section.
    const ends = [
      [a[0], ha, a[1]],
      [b[0], hb, b[1]],
    ];
    const edge = (end, side, y = 0) => {
      const [u, h, v] = ends[end],
        off = side * half;
      const along = -(end ? joinB : joinA) * off;
      return [
        u + dz * off + dx * along - x,
        h + y,
        v - dx * off + dz * along - z,
      ];
    };
    const start = (distance % 9.15) / 9.15;
    const v = start + (sign * length) / 9.15;
    add(
      mesh(
        [
          edge(0, 1, 0.03),
          edge(0, -1, 0.03),
          edge(1, -1, 0.03),
          edge(1, 1, 0.03),
        ],
        [[0, 1, 2, 3]],
        [
          [
            [0, start],
            [1, start],
            [1, v],
            [0, v],
          ],
        ],
      ),
      "road|" +
        [laneCount(profile), +!!profile.oneway, road_.toFixed(1), +yellow].join(
          "|",
        ),
    );
    // A low ramp with nothing beneath is filled in; a high one is a slab.
    const depth = (end) => {
      const [u, h, w] = ends[end];
      const gap = h - terrain(u, w);
      return !profile.bridge && gap < 3.5 ? Math.max(THICK, gap + 0.4) : THICK;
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
    // Cover the outside wedge of the bend for wheel rays as well.
    const pad = 0.08 + half * Math.max(Math.abs(joinA), Math.abs(joinB));
    solid(a, b, ha, hb, half * 2, THICK, -THICK / 2, pad);

    // Guard rails, left open wherever another road joins at this height.
    for (const side of [-1, 1]) {
      const off = side * (half - 0.15);
      // Where the rail is at `t` along the piece.
      const at = (t) => {
        const along = t * length - off * (joinA + (joinB - joinA) * t);
        return [a[0] + dx * along + dz * off, a[1] + dz * along - dx * off];
      };
      const joined = (t) =>
        near.some((other) => {
          if (other === road) return false;
          const [c, d, , , p] = other;
          const hit = closest(at(t), [[c, d]]);
          if (!hit) return false;
          const h = p.h[0] + (p.h[1] - p.h[0]) * hit.t;
          return (
            hit.gap < roadWidth(p) / 2 + 0.25 &&
            Math.abs(h - ha - (hb - ha) * t) < 2.2
          );
        });
      // Checked every couple of metres, so no rail pokes into a merging lane.
      const count = Math.max(1, Math.ceil(length / 2));
      let from = null;
      for (let i = 0; i <= count; i++) {
        const clear =
          i < count && ![0, 0.5, 1].some((s) => joined((i + s) / count));
        if (clear) from ??= i / count;
        else if (from !== null) {
          rail(at(from), at(i / count), from, i / count);
          from = null;
        }
      }
      function rail(start, end, s, e) {
        const low = ha + (hb - ha) * s,
          high = ha + (hb - ha) * e,
          run = Math.hypot(end[0] - start[0], end[1] - start[1]);
        if (run < 0.04) return;
        add(
          new T.BoxGeometry(0.24, 0.9, Math.hypot(run, high - low))
            .rotateX(-Math.atan2(high - low, run))
            .rotateY(Math.atan2(end[0] - start[0], end[1] - start[1]))
            .translate(
              (start[0] + end[0]) / 2 - x,
              (low + high) / 2 + 0.45,
              (start[1] + end[1]) / 2 - z,
            ),
          RAIL,
        );
        solid(start, end, low, high, 0.28, 1.1, 0.55);
      }
    }

    // Pillars under the higher spans, never standing in a road below.
    const floor = terrain(mx, mz);
    if (
      hm - floor > 3.2 &&
      Math.floor(distance / 28) !== Math.floor((distance + length * sign) / 28)
    ) {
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
