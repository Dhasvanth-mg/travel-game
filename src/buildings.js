import * as T from "three";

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

export const commercial = (pts, height) =>
  height >= 7 && extent(pts) >= 220;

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
    roofs: ["roof|#a4543c", "roof|#8a4a3a", "roof|#6d6255"],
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
  other: { street: 0.6 },
};
export function region(lat, lon) {
  const within = (a, b, c, d) => lat >= a && lat <= b && lon >= c && lon <= d;
  if (within(12, 36, -17, 63)) return regions.desert;
  if (within(36, 71, -12, 45)) return regions.europe;
  if (within(20, 46, 100, 148)) return regions.eastasia;
  if (within(-10, 35, 63, 141)) return regions.southasia;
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
  color ?? (climate.walls ?? towns)[seed(pts, i) % (climate.walls ?? towns).length];

export function facade(pts, height, i, color, climate = regions.other) {
  const n = seed(pts, i),
    area = extent(pts);
  if (!color && climate.walls && height <= 30)
    return (
      "facade" +
      climate.styles[n % climate.styles.length] +
      "|" +
      climate.walls[(n >> 2) % climate.walls.length]
    );
  let style;
  if (height > 30) style = [4, 4, 3, 6][n % 4];
  else if (height <= 9 && area < 260) style = [5, 5, 0, 6, 1][n % 5];
  else if (area > 1500) style = [3, 6, 1][n % 3];
  else style = [0, 1, 2, 6][n % 4];
  return "facade" + style + (color ? "|" + color.toLowerCase() : "");
}

// Houses get pitched roofs; larger flat roofs get plant and vents.
export function roof(
  pts,
  top,
  height,
  i,
  { add, slab, ox, oz },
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
      "roof|#8a4a3a",
      "roof|#56606a",
      "roof|#6d6255",
    ];
    add(g, roofs[n % 3]);
  } else if (area > 350) {
    for (let k = 0; k < Math.min(5, 1 + area / 600); k++) {
      const u = u0 + long * (0.3 + 0.4 * ((n * (k + 3)) % 7) / 7),
        v = v0 + wide * (0.3 + 0.4 * ((n * (k + 5)) % 11) / 11);
      const [x, , z] = world(u, v, 0);
      slab(x + ox, top + 0.55, z + oz, 2.4, 1.1, 1.7, 0x8d9294, -angle);
    }
  }
}
