import * as T from "three";
import { inside, gap } from "./passage.js";

// Choose a finish and roof from what the map says about a footprint.
function extent(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = pts[i],
      [c, d] = pts[(i + 1) % pts.length];
    area += a * d - c * b;
  }
  return Math.abs(area) / 2;
}
const seed = (pts, i) =>
  Math.abs(Math.round(pts[0][0] * 7 + pts[0][1] * 13) + i);

export const commercial = (pts, height) => height >= 7 && extent(pts) >= 220;

// Without mapped colours, buildings take after the part of the world they are in.
const regions = {
  desert: {
    walls: ["#e2cfa8", "#d6bb90", "#efe4cc", "#c9a87c"],
    styles: [5, 1, 5],
    flat: true,
    street: 0.2,
  },
  europe: {
    walls: ["#ead9bb", "#e0b597", "#d8d3c6", "#f0e6d0"],
    styles: [5, 1, 5, 6],
    roofs: ["slate|#a4543c", "slate|#8a4a3a", "slate|#6d6255"],
    street: 0.4,
  },
  eastasia: {
    walls: ["#f0f0ec", "#d6d9dc", "#c3c8cc", "#e6ddd0"],
    styles: [5, 3, 5],
    flat: true,
    street: 0.3,
  },
  southasia: {
    walls: ["#e9c9a3", "#cfe0d4", "#f2e3c4", "#d9a98c"],
    styles: [5, 1, 5],
    flat: true,
    street: 0.45,
  },
  tropical: {
    walls: ["#efdbbc", "#d8dfd1", "#ddd0be", "#e1e2d2"],
    styles: [1, 3, 5, 6],
    roofs: ["slate|#9d5947", "slate|#6f7878", "slate|#795d51"],
  },
  other: { street: 0.6 },
};
export function region(lat, lon) {
  const within = (a, b, c, d) => lat >= a && lat <= b && lon >= c && lon <= d;
  if (within(12, 36, -17, 63)) return regions.desert;
  if (within(36, 71, -12, 45)) return regions.europe;
  if (within(20, 46, 100, 148)) return regions.eastasia;
  if (within(-10, 35, 63, 141)) return regions.southasia;
  if (within(-24, 24, -180, 180)) return regions.tropical;
  return regions.other;
}
const towns = [
  "#b08270",
  "#cdbfa6",
  "#a2867c",
  "#d9d2c3",
  "#8ea3b2",
  "#e6e2d8",
  "#bba98f",
];
export const farColor = (pts, i, color, climate) =>
  color ??
  (climate.walls
    ? climate.walls[Math.floor(seed(pts, i) / 4) % climate.walls.length]
    : towns[seed(pts, i) % towns.length]);

export function facade(pts, height, i, color, climate = regions.other) {
  const n = seed(pts, i),
    area = extent(pts);
  // Use light cladding under a mapped tint. Brick or blue glass would
  // multiply that color twice and can make light walls appear almost black.
  if (color)
    return (
      "facade" +
      (height > 30 || area > 1200 ? 3 : 5) +
      "|" +
      color.toLowerCase()
    );
  if (climate.walls && height <= 30)
    return (
      "facade" +
      climate.styles[n % climate.styles.length] +
      "|" +
      climate.walls[Math.floor(n / 4) % climate.walls.length]
    );
  let style;
  if (height > 30) style = [4, 4, 3, 6][n % 4];
  else if (height <= 9 && area < 260) style = [5, 5, 0, 6, 1][n % 5];
  else if (area > 1500) style = [3, 6, 1][n % 3];
  else style = [0, 1, 2, 6][n % 4];
  return "facade" + style;
}

// Three emits bottom and top caps, followed by the walls. Share their vertex
// buffers until the final material merge. Projecting the cap in tile space
// also lets it use the same orthophoto as the ground without painting the walls.
export function addBlock(prism, finish, size, add) {
  const sides = prism.groups[1]?.start;
  const top = sides / 2;
  if (!top || prism.attributes.normal.getY(top) < 0.99) {
    add(prism, finish);
    return;
  }
  function slice(start, end) {
    const part = new T.BufferGeometry();
    for (const [name, { array, itemSize }] of Object.entries(prism.attributes))
      part.setAttribute(
        name,
        new T.BufferAttribute(
          array.subarray(start * itemSize, end * itemSize),
          itemSize,
        ),
      );
    return part;
  }
  const cap = slice(top, sides);
  const { position, uv } = cap.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, position.getX(i) / size, position.getZ(i) / size);
  add(cap, "roofDeck");
  add(slice(0, top), finish);
  add(slice(sides, prism.attributes.position.count), finish);
}

// A complete bay at each corner keeps display windows and doors intact.
// Vary the starting shop from wall to wall without adding new materials.
export function shopBand(span, x, z) {
  const band = new T.BoxGeometry(0.34, 3.5, span);
  const { uv, normal } = band.attributes;
  const bays = Math.max(1, Math.round(span / 4.6));
  const first = Math.floor(Math.abs(x * 7.35 + z * 3.48)) % 6;
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(normal.getX(i)) > 0.5)
      uv.setX(i, (first + uv.getX(i) * bays) / 6);
    else uv.setXY(i, 0.001, 0.001);
  }
  return band;
}

// Keep doors at sidewalk height when opposite ends of the same wall are on
// different grades. Flat frontages still use a single box for the entire run.
export function addShops(p, q, floorA, floorB, { ox, oz, add }) {
  const dx = q[0] - p[0],
    dz = q[1] - p[1];
  const length = Math.hypot(dx, dz);
  const count = Math.max(
    1,
    Math.min(
      6,
      Math.ceil(Math.abs(floorA - floorB) / 0.55),
      Math.round(length / 4.6),
    ),
  );
  const angle = Math.atan2(-dx, -dz);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const x = p[0] + dx * t,
      z = p[1] + dz * t;
    const y = floorA + (floorB - floorA) * t;
    const band = shopBand(length / count, x, z);
    add(band.rotateY(angle).translate(x - ox, y + 1.75, z - oz), "shopfront");
  }
}

// Houses get pitched roofs. Larger flat roofs get plant and vents.
export function roof(
  pts,
  top,
  height,
  i,
  { add, ox, oz },
  climate = regions.other,
) {
  const area = extent(pts),
    n = seed(pts, i);
  let longest = 0,
    angle = 0;
  for (let k = 0; k < pts.length; k++) {
    const [a, b] = pts[k],
      [c, d] = pts[(k + 1) % pts.length];
    const length = Math.hypot(c - a, d - b);
    if (length > longest) {
      longest = length;
      angle = Math.atan2(d - b, c - a);
    }
  }
  const cos = Math.cos(angle),
    sin = Math.sin(angle);
  const us = pts.map(([x, z]) => x * cos + z * sin),
    vs = pts.map(([x, z]) => -x * sin + z * cos);
  const [u0, u1, v0, v1] = [
    Math.min(...us),
    Math.max(...us),
    Math.min(...vs),
    Math.max(...vs),
  ];
  const long = u1 - u0,
    wide = v1 - v0;
  const world = (u, v, y) => [
    u * cos - v * sin - ox,
    y,
    u * sin + v * cos - oz,
  ];
  const middle = (v0 + v1) / 2;
  if (
    !climate.flat &&
    height <= 10 &&
    area < 300 &&
    area > 0.72 * long * wide
  ) {
    const rise = Math.min(3, wide * 0.32);
    const a = world(u0 - 0.3, v0 - 0.3, top),
      b = world(u1 + 0.3, v0 - 0.3, top),
      c = world(u1 + 0.3, v1 + 0.3, top),
      d = world(u0 - 0.3, v1 + 0.3, top),
      e = world(u0 - 0.3, middle, top + rise),
      f = world(u1 + 0.3, middle, top + rise);
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute(
        [a, f, b, a, e, f, d, c, f, d, f, e, a, d, e, b, f, c].flat(),
        3,
      ),
    );
    g.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(36), 2));
    g.computeVertexNormals();
    const roofs = climate.roofs ?? [
      "slate|#8a4a3a",
      "slate|#56606a",
      "slate|#6d6255",
    ];
    // Slates run along the eaves with a consistent scale on either side.
    const { position, uv } = g.attributes;
    for (let k = 0; k < position.count; k++) {
      const x = position.getX(k) + ox,
        z = position.getZ(k) + oz;
      const u = x * cos + z * sin - u0,
        v = -x * sin + z * cos - v0;
      const along = k < 12 ? u : v;
      const slope = Math.hypot(
        position.getY(k) - top,
        k < 12 ? Math.min(v, wide - v) : 0,
      );
      uv.setXY(k, along / 2.8, slope / 2.8);
    }
    add(g, roofs[n % 3]);
  } else if (area > 350) {
    // Never suspend a fan over the concave parts of an L-shaped footprint.
    // Leave space around the unit and reject overlapping placements.
    const units = [];
    const count = Math.min(5, 1 + Math.floor(area / 600));
    for (let k = 0; k < count * 3 && units.length < count; k++) {
      const u = u0 + long * (0.12 + (0.76 * ((n + k * 7) % 17)) / 16),
        v = v0 + wide * (0.12 + (0.76 * ((n + k * 13) % 23)) / 22);
      const [x, , z] = world(u, v, 0);
      const p = [x + ox, z + oz];
      if (
        !inside(...p, pts) ||
        units.some(([a, b]) => Math.hypot(a - p[0], b - p[1]) < 3.3) ||
        pts.some((a, j) => gap(p, p, a, pts[(j + 1) % pts.length]) < 1.68)
      )
        continue;
      units.push(p);
      const h = k % 2 ? 1.12 : 0.83;
      const unit = new T.BoxGeometry(2.4, h, 1.7);
      const { uv, normal } = unit.attributes;
      for (let j = 0; j < uv.count; j++)
        uv.setY(j, (normal.getY(j) > 0.5 ? 0.5 : 0) + uv.getY(j) * 0.5);
      add(unit.rotateY(-angle).translate(x, top + h / 2, z), "plantUnit");
    }
  }
}
