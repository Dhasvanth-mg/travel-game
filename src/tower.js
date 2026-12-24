import * as T from "three";
import { project } from "./projection.js";

// Centre of the 330 m summit footprint in the OpenStreetMap extract.
const lat = 48.85826082,
  lon = 2.29450236;
export const towerCentre = () => project(lon, lat);

// Project a second point along the Champ de Mars axis. A teleport changes
// both the origin and the relationship between compass and scene bearings.
export function towerAxis([x, z]) {
  const [u, v] = project(lon - 0.00098, lat + 0.000624);
  return Math.atan2(z - v, u - x);
}

// Dimensions from the operator's published figures. The individual iron
// members are an interpretation of the structure, not engineering drawings.
// https://www.toureiffel.paris/fr/le-monument/chiffres-cle
const iron = 0x775849,
  brace = 0x98755b,
  trim = 0x5a4035,
  stone = 0xc9b9a0,
  glass = 0x465156;

// Build one pier and one facade, then rotate that quadrant about the summit
// for the other three. All beams sharing a finish become a single draw.
function framework() {
  const parts = new Map();
  function beam(a, b, width, finish = iron, depth = width, cap = false) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const along = end.clone().sub(start).normalize();
    const side = new T.Vector3(-along.z, 0, along.x);
    if (side.lengthSq() < 1e-10) side.set(1, 0, 0);
    side.normalize();
    const up = new T.Vector3().crossVectors(along, side);
    side.multiplyScalar(width / 2);
    up.multiplyScalar(depth / 2);
    const ring = (point) => [
      point.clone().add(side).add(up),
      point.clone().sub(side).add(up),
      point.clone().sub(side).sub(up),
      point.clone().add(side).sub(up),
    ];
    const p = ring(start),
      q = ring(end);
    if (!parts.has(finish)) parts.set(finish, []);
    const positions = parts.get(finish);
    function face(v0, v1, v2, v3) {
      for (const v of [v0, v1, v2, v0, v2, v3]) positions.push(v.x, v.y, v.z);
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face(p[i], p[j], q[j], q[i]);
    }
    if (cap) {
      face(p[3], p[2], p[1], p[0]);
      face(q[0], q[1], q[2], q[3]);
    }
  }
  const block = (x, y, z, w, h, d, finish) =>
    beam([x - w / 2, y, z], [x + w / 2, y, z], d, finish, h, true);
  function emit(add, x, y, z, angle) {
    for (const [finish, part] of parts) {
      const array = new Float32Array(part.length * 4);
      for (let k = 0; k < 4; k++) {
        const r = angle + (k * Math.PI) / 2,
          c = Math.cos(r),
          s = Math.sin(r);
        for (let i = 0; i < part.length; i += 3) {
          const offset = k * part.length + i;
          array[offset] = x + c * part[i] + s * part[i + 2];
          array[offset + 1] = y + part[i + 1];
          array[offset + 2] = z - s * part[i] + c * part[i + 2];
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.BufferAttribute(array, 3));
      // Tile geometry is merged with an intercompatible position/normal/UV layout.
      g.setAttribute(
        "uv",
        new T.BufferAttribute(new Float32Array((array.length / 3) * 2), 2),
      );
      g.computeVertexNormals();
      add(g, finish);
    }
  }
  return { beam, block, emit };
}

export function buildTower(ox, oz, sample, { add, box }, [cx, cz], angle) {
  const { beam, block, emit } = framework();
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const feet = [-50, 50].flatMap((x) =>
    [-50, 50].map((z) => [cx + x * c + z * s, cz - x * s + z * c]),
  );
  const ground = feet.map((p) => sample(...p)).sort((a, b) => a - b);
  const base = (ground[1] + ground[2]) / 2;
  const low = Math.min(-3, ground[0] - base - 3);
  // The tower occupies four 25 m footings, leaving the full plaza open.
  block(50, (low + 4) / 2, 50, 25, 4 - low, 25, stone);
  block(50, 4.25, 50, 24, 0.65, 24, trim);
  block(50, 4.9, 50, 23, 0.7, 23, iron);
  for (const [x, z] of feet)
    box(x, base + (low + 5) / 2, z, 25, 5 - low, 25, angle);

  // Height, outside and inside offsets for one splayed, hollow pier.
  const levels = [
    [5, 60.5, 39.5],
    [14, 55.2, 35.5],
    [24, 49.8, 31.2],
    [34, 44.7, 27],
    [44, 40.1, 23.5],
    [55, 35.6, 20.5],
    [65, 32.1, 18],
    [76, 28.9, 15.8],
    [88, 25.5, 13.3],
    [100, 22.5, 11.2],
    [114, 19.3, 9.2],
  ];
  const corners = ([h, a, b]) => [
    [a, h, a],
    [b, h, a],
    [b, h, b],
    [a, h, b],
  ];
  for (let k = 1; k < levels.length; k++) {
    const p = corners(levels[k - 1]),
      q = corners(levels[k]);
    const thickness = k <= 5 ? 1.72 : 1.15;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      beam(p[i], q[i], thickness);
      beam(q[i], q[j], thickness * 0.64);
      beam(p[i], q[j], thickness * 0.39, brace);
      beam(p[j], q[i], thickness * 0.39, brace);
    }
    // Paired inclined lift guides inside the ironwork.
    const mid = ([h, a, b]) => [(a + b) / 2, h, (a + b) / 2];
    beam(mid(levels[k - 1]), mid(levels[k]), 2.3, trim);
  }

  // Curved decorative girders under the first floor. The arches follow
  // the inward slope of the legs so the endpoints meet the pier frames.
  const arch = (t) => {
    const y = 8 + 32 * Math.sin(t);
    return [-40 * Math.cos(t), y, 62 - 0.51 * y];
  };
  const bays = 22;
  for (let i = 0; i < bays; i++) {
    const a = arch((Math.PI * i) / bays),
      b = arch((Math.PI * (i + 1)) / bays);
    const crown = ([x, y, z]) => [x, y + 2.1, z - 1];
    const u = crown(a),
      v = crown(b);
    beam(a, b, 1.28, iron);
    beam(u, v, 0.83, iron);
    beam(a, v, 0.42, brace);
    beam(b, u, 0.42, brace);
    if (Math.abs(u[0]) < 30) {
      const top = [u[0] * 0.8, 53, 36];
      beam(u, top, 0.49, brace);
      if (Math.abs(v[0]) < 30) beam(v, top, 0.36, iron);
    }
  }
  // Square balconies with open wells, deep perimeter trusses, dark glazing
  // and a railing on top. Each quarter uses mitre-free offset butt joints.
  function deck(y, r, hole, height, rooms, count) {
    const span = r - hole;
    block(-span / 2, y - 0.45, r - span / 2, r + hole, 0.9, span, trim);
    block(0, y - height, r - 0.9, 2 * r, 1.1, 1.8, iron);
    block(0, y + 0.22, r - 0.3, 2 * r, 0.44, 0.62, brace);
    block(0, y + 1.5, r - 0.35, 2 * r, 0.23, 0.35, iron);
    const step = (2 * r) / count;
    for (let i = 0; i < count; i++) {
      const x = -r + i * step;
      beam([x, y - height, r - 1], [x + step, y - 0.8, r - 1], 0.49, brace);
      beam([x + step, y - height, r - 1], [x, y - 0.8, r - 1], 0.49, brace);
      beam([x, y, r - 0.35], [x, y + 1.5, r - 0.35], 0.24);
    }
    block(0, y + rooms / 2, r - 4, 2 * r - 10, rooms, 2.3, glass);
    block(0, y + rooms, r - 4, 2 * r - 9, 0.68, 4, iron);
    for (let x = 5 - r; x <= r - 5; x += 3)
      block(x, y + rooms / 2, r - 2.8, 0.32, rooms, 0.38, brace);
  }
  deck(57, 36, 13, 5.25, 4.3, 20);
  deck(115, 21, 6, 4.65, 4.5, 13);
  // The four legs converge above the second floor. The long spire then
  // narrows gradually around a central lift shaft.
  const shaft = [
    [116, 18.6],
    [129, 16.1],
    [142, 14],
    [155, 12.3],
    [168, 10.85],
    [181, 9.52],
    [194, 8.37],
    [207, 7.45],
    [220, 6.72],
    [233, 6.2],
    [246, 5.69],
    [259, 5.11],
    [273, 4.6],
  ];
  for (let k = 1; k < shaft.length; k++) {
    const [lo, r] = shaft[k - 1],
      [hi, v] = shaft[k];
    const p = [r, lo, r],
      q = [v, hi, v];
    beam(p, q, k < 5 ? 2.1 : 1.42);
    beam([-v, hi, v], q, 0.88);
    beam([0, lo, 1.35], [0, hi, 1.35], 2.7, trim, 1.15);
    const n = k < 6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const a = (2 * i) / n - 1,
        b = (2 * (i + 1)) / n - 1;
      beam([a * r, lo, r], [b * v, hi, v], 0.65, brace);
      beam([b * r, lo, r], [a * v, hi, v], 0.65, brace);
    }
  }
  deck(276, 8, 0, 4.6, 4, 7);
  block(0, 283, 5, 10, 6, 2, iron);
  block(0, 286.5, 3.5, 7, 1, 7, trim);
  beam([4.7, 287, 4.7], [1, 299, 1], 1.35);
  beam([0, 287, 0.83], [0, 310, 0.83], 1.66, stone, 0.8);
  beam([0, 310, 0.39], [0, 330, 0.39], 0.78, stone, 0.62);
  for (const h of [294, 299, 304, 309, 313]) block(0, h, 1.8, 4, 0.76, 2, iron);
  emit(add, cx - ox, base, cz - oz, angle);
}
