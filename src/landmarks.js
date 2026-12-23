import * as T from "three";
import stadium from "../data/stadium.json" with { type: "json" };
import { project } from "./projection.js";
import { towerAxis, towerCentre, buildTower } from "./tower.js";

export { towerCentre };

// Hand-modelled places the generic extruder cannot describe. Positions come
// from OpenStreetMap; heights and structure are approximations.
const AXIS = 134.5; // compass bearing of the playing field

function inside([x, z], polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i],
      [c, d] = polygon[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}

function mesh(quads) {
  const position = [],
    uv = [];
  for (const { p, t } of quads)
    for (const k of [0, 1, 2, 0, 2, 3]) {
      position.push(...p[k]);
      uv.push(...t[k]);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function beaver(ox, oz, sample, { add, box, slab }, outline, center) {
  const [cx, cz] = center;
  const [lat, lon] = stadium.center;
  const r = (AXIS * Math.PI) / 180;
  const ahead = project(
    lon + (Math.sin(r) * 100) / 84300,
    lat + (Math.cos(r) * 100) / 111060,
  );
  const length = Math.hypot(ahead[0] - cx, ahead[1] - cz);
  const ax = (ahead[0] - cx) / length,
    az = (ahead[1] - cz) / length;
  // u runs along the field, v across it.
  const at = (u, v, y) => [
    cx + u * ax - v * az - ox,
    y,
    cz + u * az + v * ax - oz,
  ];
  const base = Math.min(...outline.map(([x, z]) => sample(x, z)));
  const turf = Math.max(
    ...[-60, 0, 60].flatMap((u) =>
      [-30, 0, 30].map((v) =>
        sample(cx + u * ax - v * az, cz + u * az + v * ax),
      ),
    ),
  );
  const floor = turf + 0.25;

  const count = 96;
  const ring = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const dx = c * ax - s * az,
      dz = c * az + s * ax;
    // Rounded rectangle just outside the sidelines.
    const inner = (Math.abs(c / 66) ** 6 + Math.abs(s / 39) ** 6) ** (-1 / 6);
    let outer = Infinity;
    for (let k = 0; k < outline.length; k++) {
      const [px, pz] = outline[k],
        [qx, qz] = outline[(k + 1) % outline.length];
      const ex = qx - px,
        ez = qz - pz,
        det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = ((px - cx) * ez - (pz - cz) * ex) / det,
        w = ((px - cx) * dz - (pz - cz) * dx) / det;
      if (t > 0 && w >= 0 && w <= 1) outer = Math.min(outer, t);
    }
    outer = Math.max(inner + 30, Math.min(outer, 150));
    // Tall double decks along the sidelines, a high south end, a lower north.
    const height = 27 + 21 * Math.abs(s) ** 3 + (c > 0.7 ? 15 : 0);
    const point = (d, y) => [cx + dx * d - ox, y, cz + dz * d - oz];
    return { inner, outer, height, point, dx, dz };
  });

  const seats = [],
    steel = [],
    concrete = [],
    banner = [],
    gates = [];
  for (let i = 0; i < count; i++) {
    const a = ring[i],
      b = ring[(i + 1) % count];
    const profile = (s) => {
      const span = s.outer - s.inner;
      return [
        [s.inner, floor],
        [s.inner, floor + 2.6],
        [s.inner + span * 0.56, base + s.height * 0.5],
        [s.inner + span * 0.6, base + s.height * 0.64],
        [s.outer - 1, base + s.height],
      ];
    };
    const p = profile(a),
      q = profile(b);
    const strip = (list, k, rows) =>
      list.push({
        p: [
          a.point(...p[k]),
          b.point(...q[k]),
          b.point(...q[k + 1]),
          a.point(...p[k + 1]),
        ],
        t: [
          [i, 0],
          [i + 1, 0],
          [i + 1, rows],
          [i, rows],
        ],
      });
    strip(concrete, 0, 1);
    strip(seats, 1, 4);
    strip(steel, 2, 1);
    strip(seats, 3, 3);
    // Undersides of the stands, seen through the frame.
    for (const k of [1, 2, 3]) {
      const under = (side, row) => [side[row][0], side[row][1] - 0.7];
      concrete.push({
        p: [
          a.point(...under(p, k)),
          b.point(...under(q, k)),
          b.point(...under(q, k + 1)),
          a.point(...under(p, k + 1)),
        ],
        t: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      });
    }
    // Open steel frame: columns, level beams and one brace per bay.
    const top = (s) => base + s.height + 1.4;
    const bar = (from, to, thick) => {
      const [x0, y0, z0] = from,
        [x1, y1, z1] = to;
      const across = Math.hypot(x1 - x0, z1 - z0) < 0.01;
      const w = across
        ? [
            b.point(b.outer, 0)[0] - a.point(a.outer, 0)[0],
            0,
            b.point(b.outer, 0)[2] - a.point(a.outer, 0)[2],
          ]
        : [0, 1, 0];
      const k = thick / (Math.hypot(...w) || 1);
      steel.push({
        p: [
          from,
          to,
          [x1 + w[0] * k, y1 + w[1] * k, z1 + w[2] * k],
          [x0 + w[0] * k, y0 + w[1] * k, z0 + w[2] * k],
        ],
        t: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      });
    };
    for (const depth of [0, 7]) {
      const x = a.outer - depth,
        high = depth ? top(a) - 9 : top(a);
      bar(a.point(x, base - 2), a.point(x, high), 0.55);
    }
    for (let y = base + 9; y < Math.min(top(a), top(b)); y += 8)
      bar(a.point(a.outer, y), b.point(b.outer, y), 0.45);
    bar(a.point(a.outer, top(a)), b.point(b.outer, top(b)), 0.9);
    for (let y = base + 9; y + 8 < Math.min(top(a), top(b)); y += 8)
      if (i % 2) bar(a.point(a.outer, y), b.point(b.outer, y + 8), 0.25);
      else bar(a.point(a.outer, y + 8), b.point(b.outer, y), 0.25);
    // Concrete base with a dark gate every few bays.
    const wall = (list, out, low, high) =>
      list.push({
        p: [
          a.point(a.outer + out, low),
          b.point(b.outer + out, low),
          b.point(b.outer + out, high),
          a.point(a.outer + out, high),
        ],
        t: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      });
    wall(concrete, 0.1, base - 2, base + 5);
    if (i % 8 === 4) wall(gates, 0.2, base - 1, base + 3.6);
    // Wall collision follows the outer ring.
    const x0 = cx + a.dx * a.outer,
      z0 = cz + a.dz * a.outer,
      x1 = cx + b.dx * b.outer,
      z1 = cz + b.dz * b.outer;
    box(
      (x0 + x1) / 2,
      base + 6,
      (z0 + z1) / 2,
      0.8,
      14,
      Math.hypot(x1 - x0, z1 - z0),
      Math.atan2(x1 - x0, z1 - z0),
    );
  }
  // Name boards on the two long sides of the outer wall.
  for (const i of [count / 4, (count * 3) / 4])
    for (let k = -3; k < 3; k++) {
      const a = ring[i + k],
        b = ring[i + k + 1];
      const y = base + 15;
      // Read left to right from outside, spread across six wall panels.
      banner.push({
        p: [
          a.point(a.outer + 0.3, y),
          b.point(b.outer + 0.3, y),
          b.point(b.outer + 0.3, y + 6),
          a.point(a.outer + 0.3, y + 6),
        ],
        t: [
          [(3 - k) / 6, 0],
          [(2 - k) / 6, 0],
          [(2 - k) / 6, 1],
          [(3 - k) / 6, 1],
        ],
      });
    }
  add(mesh(seats), "seats");
  add(mesh(steel), "roof|#aeb4b9");
  add(mesh(gates), "roof|#14181c");
  add(mesh(concrete), "roof|#8f99a3");

  // Field, laid with its long side on the stadium axis.
  add(
    mesh([
      {
        p: [
          at(-55, -25, floor),
          at(-55, 25, floor),
          at(55, 25, floor),
          at(55, -25, floor),
        ],
        t: [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ],
      },
    ]),
    "turf",
  );
  add(
    mesh([
      {
        p: [
          at(-68, -42, floor - 0.08),
          at(-68, 42, floor - 0.08),
          at(68, 42, floor - 0.08),
          at(68, -42, floor - 0.08),
        ],
        t: [
          [0, 0],
          [0, 1],
          [1, 1],
          [1, 0],
        ],
      },
    ]),
    "roof|#3d6b35",
  );
  const yaw = Math.atan2(ax, az);
  const block = (u, v, y, w, h, d, color) => {
    const [x, , z] = at(u, v, 0);
    slab(x + ox, y, z + oz, w, h, d, color, yaw);
  };
  // Goal posts.
  for (const u of [-54.8, 54.8]) {
    block(u, 0, floor + 1.5, 0.22, 3, 0.22, 0xf2d21f);
    block(u, 0, floor + 3, 5.8, 0.18, 0.18, 0xf2d21f);
    for (const v of [-2.8, 2.8])
      block(u, v, floor + 6, 0.16, 6, 0.16, 0xf2d21f);
  }
  // Scoreboards above both ends, lettered on each face.
  for (const [index, side] of [
    [0, 1],
    [count / 2, -1],
  ]) {
    const s = ring[index];
    const u = side * (s.outer - 4),
      y = base + s.height;
    block(u, 0, y + 6, 34, 11, 2, 0x1a2430);
    for (const face of [-1.1, 1.1]) {
      const w = u + face;
      const flip = face > 0 ? -1 : 1;
      banner.push({
        p: [
          at(w, -16 * flip, y + 3),
          at(w, 16 * flip, y + 3),
          at(w, 16 * flip, y + 10),
          at(w, -16 * flip, y + 10),
        ],
        t: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      });
    }
  }
  add(mesh(banner), "banner");
  // Light towers at the four corners of the bowl.
  for (const index of [13, count / 2 - 13, count / 2 + 13, count - 13]) {
    const s = ring[index];
    const d = s.outer + 2;
    const x = cx + s.dx * d,
      z = cz + s.dz * d,
      top = base + s.height + 24;
    slab(x, (top + base) / 2, z, 1.3, top - base, 1.3, 0x9aa1a6, 0, true);
    const face = Math.atan2(s.dx, s.dz);
    slab(x, top, z, 11, 4.5, 1, 0x2d353b, face);
    slab(x - s.dx * 0.7, top, z - s.dz * 0.7, 10, 3.5, 0.3, 0xfff1c9, face);
  }
}

export const landmarkCentre = () =>
  project(stadium.center[1], stadium.center[0]);

export function landmarks(x, z, size, sample, tools) {
  // Only the tile containing the centre emits a landmark. All tiles touching
  // its footprint still suppress the map's opaque building extrusions.
  const overlaps = ([u, v], pad = 0) =>
    u >= x - pad && u < x + size + pad && v >= z - pad && v < z + size + pad;
  const center = landmarkCentre();
  const tower = towerCentre();
  const covers = [];
  if (overlaps(center, 210)) {
    const outline = stadium.outline.map(([lat, lon]) => project(lon, lat));
    if (overlaps(center)) beaver(x, z, sample, tools, outline, center);
    covers.push((point) => inside(point, outline));
  }
  if (overlaps(tower, 105)) {
    const angle = towerAxis(tower),
      c = Math.cos(angle),
      s = Math.sin(angle);
    if (overlaps(tower)) buildTower(x, z, sample, tools, tower, angle);
    covers.push(([u, v]) => {
      const dx = u - tower[0],
        dz = v - tower[1];
      return (
        Math.max(Math.abs(dx * c - dz * s), Math.abs(dx * s + dz * c)) < 65
      );
    });
  }
  return {
    covers(pts) {
      if (!covers.length) return false;
      const mid = [0, 1].map(
        (k) => pts.reduce((sum, p) => sum + p[k], 0) / pts.length,
      );
      return covers.some((hit) => hit(mid));
    },
  };
}
