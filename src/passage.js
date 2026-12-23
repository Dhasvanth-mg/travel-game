import { roadWidth } from "./terrain.js";
import { CLEARANCE } from "./profile.js";

// Mapped roads run through and under buildings: arcades, station forecourts,
// offices that bridge a street. Those are left open rather than walled off.
const STEP = 0.5,
  MARGIN = 0.6,
  LOWEST = 3.6;

export function inside(x, z, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
}

// The shortest distance between two segments, zero where they cross.
export function gap(a, b, c, d) {
  const turn = (p, q, r) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0)
    return 0;
  return Math.min(
    distance(a[0], a[1], { a: c, b: d }),
    distance(b[0], b[1], { a: c, b: d }),
    distance(c[0], c[1], { a, b }),
    distance(d[0], d[1], { a, b }),
  );
}

function distance(x, z, { a, b }) {
  const dx = b[0] - a[0],
    dz = b[1] - a[1];
  const t = Math.max(
    0,
    Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)),
  );
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

// Cut p to q into stretches over which `label` stays the same.
function stretches(p, q, label) {
  const count = Math.max(
    1,
    Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / STEP),
  );
  const at = (t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const out = [];
  let from = 0,
    current;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const next = label(...at(t), t);
    if (i && next !== current) {
      out.push({ p: at(from / count), q: at(i / count), label: current });
      from = i;
    }
    current = next;
  }
  out.push({ p: at(from / count), q, label: current });
  return out;
}

// The parts of `spans` left after taking `cuts` away.
export const subtract = (spans, cuts) =>
  cuts.reduce(
    (left, [low, high]) =>
      left.flatMap(([a, b]) =>
        [
          [a, Math.min(b, low)],
          [Math.max(a, high), b],
        ].filter(([c, d]) => d - c > 0.05),
      ),
    spans,
  );

const joints = new WeakMap();
const corner = (p) => p[0].toFixed(1) + "," + p[1].toFixed(1);
function deadEnd(roads, point) {
  let counts = joints.get(roads);
  if (!counts) {
    counts = new Map();
    for (const [a, b] of roads)
      for (const p of [a, b])
        counts.set(corner(p), (counts.get(corner(p)) ?? 0) + 1);
    joints.set(roads, counts);
  }
  return counts.get(corner(point)) === 1;
}

// How a building with footprint `ring`, walls from `base` to `top`, makes way
// for the roads entering it. Null when none does.
export function passage(ring, roads, base, top) {
  const xs = ring.map((p) => p[0]),
    zs = ring.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    z0 = Math.min(...zs),
    z1 = Math.max(...zs);
  const low = [],
    high = [];
  // Metres of street, as opposed to service lane, running inside the walls.
  let street = 0;
  for (const [a, b, , , profile] of roads) {
    const half = roadWidth(profile) / 2;
    if (
      Math.max(a[0], b[0]) < x0 - half ||
      Math.min(a[0], b[0]) > x1 + half ||
      Math.max(a[1], b[1]) < z0 - half ||
      Math.min(a[1], b[1]) > z1 + half
    )
      continue;
    // The stretches running through the building itself.
    const parts = stretches(a, b, (x, z) => inside(x, z, ring)).filter(
      (s) => s.label,
    );
    // Failing that, a wall may still stand on the paving.
    const crowded =
      !parts.length &&
      ring.some(
        (p, i) => i && gap(a, b, ring[i - 1], p) < half - 0.3,
      );
    if (!parts.length && !crowded) continue;
    if (profile.kind !== "service")
      for (const s of parts)
        street += Math.hypot(s.q[0] - s.p[0], s.q[1] - s.p[1]);
    const h = profile.h ?? [base + 1, base + 1];
    const raised = profile.deck && Math.min(...h) - base > 3.5;
    (raised ? high : low).push({
      a,
      b,
      h,
      r: half + MARGIN,
      parts,
    });
  }
  if (!low.length && !high.length) return null;

  // The heights left open for roads on the ground, then for raised ones.
  const ranges = [];
  let peak = top;
  if (low.length) {
    const road = Math.max(...low.flatMap((c) => c.h));
    const lintel =
      road + Math.max(LOWEST, Math.min(CLEARANCE, top - road - 1.5));
    ranges[0] = [base - 1, lintel];
    peak = Math.max(peak, lintel + 1);
  }
  if (high.length) {
    const h = high.flatMap((c) => c.h);
    ranges[1] = [Math.min(...h) - 1, Math.max(...h) + CLEARANCE];
    peak = Math.max(peak, ranges[1][1] + 1);
  }
  const groups = [low, high];
  // Which openings a point in plan falls within.
  const cover = (x, z) =>
    groups.reduce(
      (mask, group, i) =>
        mask | (group.some((c) => distance(x, z, c) < c.r) ? 1 << i : 0),
      0,
    );
  const solids = (mask) =>
    subtract(
      [[base, peak]],
      ranges.filter((range, i) => range && mask & (1 << i)),
    );

  // Walls lining each opening inside the building.
  const lining = [],
    soffits = [];
  groups.forEach((group, i) => {
    if (!group.length) return;
    const y0 = Math.max(base, ranges[i][0]),
      y1 = Math.min(peak, ranges[i][1]);
    const blocked = (c, x, z, slack) =>
      group.some((o) => o !== c && distance(x, z, o) < o.r + slack);
    for (const c of group) {
      const { a, b, r } = c;
      for (const { p, q } of c.parts)
        soffits.push({ p, q, r, y: ranges[i][1] });
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.1) continue;
      const d = [(b[0] - a[0]) / length, (b[1] - a[1]) / length],
        n = [-d[1], d[0]];
      const line = (p, q, out, keep) => {
        for (const s of stretches(p, q, keep))
          if (s.label) lining.push({ p: s.p, q: s.q, out, y0, y1 });
      };
      for (const side of [-1, 1]) {
        const out = [n[0] * side, n[1] * side];
        // A little long at both ends, to close the outside of bends.
        const end = (p, way) => [
          p[0] + out[0] * r + d[0] * MARGIN * way,
          p[1] + out[1] * r + d[1] * MARGIN * way,
        ];
        line(end(a, -1), end(b, 1), out, (x, z, t) => {
          const along = t * (length + 2 * MARGIN) - MARGIN;
          const slack = along < 0 || along > length ? 0.05 : -0.05;
          return inside(x, z, ring) && !blocked(c, x, z, slack);
        });
      }
      for (const [point, way] of [
        [a, -1],
        [b, 1],
      ]) {
        if (!deadEnd(roads, point)) continue;
        line(
          [point[0] + n[0] * r, point[1] + n[1] * r],
          [point[0] - n[0] * r, point[1] - n[1] * r],
          [d[0] * way, d[1] * way],
          (x, z) => inside(x, z, ring) && !blocked(c, x, z, 0.05),
        );
      }
    }
  });
  return {
    // A street runs right through, which Google's solid mesh cannot show.
    bridges: street >= 8,
    top: peak,
    solids,
    // Bands solid right across the footprint.
    full: solids(3),
    runs: (p, q) => stretches(p, q, cover),
    lining,
    soffits,
  };
}
