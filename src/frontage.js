import * as T from "three";

// Corners in the reference camera frame, clockwise from the upper left.
// These are individual facade measurements, never a whole street painted on a box.
const patches = {
  pharmacy: [
    "585",
    960,
    [
      [43, 310],
      [181, 337],
      [180, 354],
      [42, 340],
    ],
  ],
  pharmacyBrick: [
    "585",
    960,
    [
      [62, 69],
      [263, 193],
      [261, 325],
      [46, 267],
    ],
  ],
  route26: [
    "585",
    960,
    [
      [838, 216],
      [878, 215],
      [884, 278],
      [844, 279],
    ],
  ],
  arches: [
    "586",
    800,
    [
      [102, 37],
      [268, 175],
      [266, 244],
      [88, 171],
    ],
  ],
  theatre: [
    "588",
    960,
    [
      [134, 313],
      [245, 338],
      [245, 352],
      [134, 331],
    ],
  ],
  corner: [
    "corner",
    800,
    [
      [301, 205],
      [631, 211],
      [630, 295],
      [300, 289],
    ],
  ],
  shutters: [
    "corner",
    800,
    [
      [637, 211],
      [771, 217],
      [771, 299],
      [637, 296],
    ],
  ],
};
function mappedPlane(w, h, key) {
  const [image, width, points] = patches[key];
  const g = new T.PlaneGeometry(w, h, 20, 10);
  // Homogeneous interpolation removes perspective from oblique street views.
  const [[a, b], [c, d], [e, f], [j, k]] = points;
  const sx = a - c + e - j,
    sy = b - d + f - k;
  const det = (c - e) * (k - f) - (j - e) * (d - f);
  const u = ((k - f) * sx - (j - e) * sy) / det,
    v = ((c - e) * sy - (d - f) * sx) / det;
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i),
      y = 1 - uv.getY(i);
    const denom = 1 + u * x + v * y;
    const px = (a + ((1 + u) * c - a) * x + ((1 + v) * j - a) * y) / denom;
    const py = (b + ((1 + u) * d - b) * x + ((1 + v) * k - b) * y) / denom;
    uv.setXY(i, px / width, 1 - py / (width * 0.75));
  }
  return [g, "photo:" + image];
}

export function frontage(ox, oz, sample, slab, add) {
  function face(key, x, y, z, w, h, rotation = Math.PI / 2) {
    const [g, material] = mappedPlane(w, h, key);
    add(g.rotateY(rotation).translate(x - ox, y, z - oz), material);
  }
  function roadSign() {
    const x = 6.6,
      z = -11.8,
      y = sample(x, z);
    slab(x, y + 1.64, z, 0.075, 3.28, 0.075, 0x696d69, 0, true);
    slab(x, y + 2.91, z, 0.76, 1.12, 0.055, 0x393937);
    face("route26", x, y + 2.91, z + 0.032, 0.75, 1.11, 0);
  }
  if (ox === 0 && oz === -100) roadSign();
  // Key by OSM way instead of assuming a particular import order.
  const businesses = {
    66159114: [-11.28, 1.6, 21.6, "pharmacy", 0x7a3838],
    66159142: [-11.53, -18.87, 13.7, "arches", 0x244d3d],
    66159138: [-11.54, -30.43, 8.55, "HELLO BISTRO", 0x51483e],
    66159131: [-11.54, -44.5, 19.1, "theatre", 0x302f32],
    66159108: [-11.64, -59.6, 10.3, "SNAP  PIZZA", 0x914333],
    66159102: [-11.61, -71.4, 12.9, "FIDDLEHEAD", 0x274639],
    66159103: [-7.55, 39, 11.2, "corner", 0x24303a],
    66159104: [-11.23, 16, 6.8, "", 0x433b33],
    66097532: [-11.46, -116.3, 13.4, "TADASHI", 0x643132],
  };
  return function storefront(way, top) {
    const shop = businesses[way];
    if (!shop) return;
    const [x, z, width, name, accent] = shop;
    const base = sample(x, z);
    const trim = 0xd4c7ae,
      frame = 0x352f2c;
    function panel(dx, y, dz, depth, height, length, color) {
      slab(x + dx, base + y, z + dz, depth, height, length, color);
    }
    panel(0.14, 1.16, 0, 0.15, 3.65, width, frame);
    const count = Math.max(3, Math.round(width / 2.2));
    for (let j = 0; j < count; j++) {
      const w = width / count,
        offset = (j + 0.5) * w - width / 2,
        door = j === Math.floor(count / 2);
      const ground = sample(x, z + offset) - base;
      const low = ground + (door ? 0.08 : 0.33);
      panel(
        0.24,
        (2.7 + low) / 2,
        offset,
        0.08,
        2.7 - low,
        w - 0.14,
        "glazing" + ((j + (way % 3)) % 3),
      );
      panel(0.285, 2.21, offset, 0.04, 0.065, w - 0.1, trim);
      panel(0.29, 1.15, offset, 0.045, 2.4, 0.05, frame);
      if (door) {
        panel(0.32, 1.12 + ground, offset + 0.12, 0.075, 0.42, 0.042, trim);
        panel(0.39, ground + 0.045, offset, 0.52, 0.095, w, 0xb4ada0);
      } else {
        panel(0.34, low, offset, 0.22, 0.11, w - 0.12, trim);
        panel(0.288, 2.44, offset, 0.03, 0.34, w - 0.18, 0x6c828b);
      }
    }
    const h = top - base;
    panel(0.2, 2.99, 0, 0.25, 0.79, width, accent);
    panel(0.33, 3.39, 0, 0.45, 0.14, width + 0.12, trim);
    for (const side of [-1, 1])
      panel(0.27, 1.48, side * (width / 2 - 0.15), 0.25, 3.05, 0.28, trim);
    if (name === "pharmacy") {
      face("pharmacyBrick", x + 0.11, base + (h + 3.15) / 2, z, width, h - 3.8);
      face("pharmacy", x + 0.35, base + 2.99, z, 6.2, 0.82);
      panel(0.35, 3.58, 0, 0.68, 0.17, width, frame);
    } else if (name === "arches") {
      face("arches", x + 0.12, base + (h + 3.15) / 2, z, width, h - 3.8);
      for (const side of [-1, 1])
        panel(
          0.18,
          h / 2,
          side * (width / 2 - 0.2),
          0.3,
          h - 0.4,
          0.48,
          0x855841,
        );
      panel(0.52, 2.63, 0, 0.92, 0.16, 3.3, accent);
    } else if (name === "theatre") {
      const stone = "stone";
      panel(0.1, (h + 3) / 2, 0, 0.25, h - 3.2, width, stone);
      // A stepped gable, central oculus and a marquee with exposed bulbs.
      const peak = new T.Shape();
      peak.moveTo(-8, 4.6);
      peak.lineTo(0, h - 0.06);
      peak.lineTo(8, 4.6);
      peak.closePath();
      add(
        new T.ExtrudeGeometry(peak, { depth: 0.45, bevelEnabled: false })
          .rotateY(Math.PI / 2)
          .translate(x + 0.26 - ox, base, z - oz),
        0x9c9081,
      );
      const slope = Math.atan2(h - 4.6, 8);
      for (const side of [-1, 1]) {
        add(
          new T.BoxGeometry(0.75, 0.29, Math.hypot(8, h - 4.6) + 0.35)
            .rotateX(side * slope)
            .translate(x + 0.52 - ox, base + (h + 4.6) / 2, z + side * 4 - oz),
          trim,
        );
      }
      add(
        new T.CylinderGeometry(0.79, 0.79, 0.16, 20)
          .rotateZ(Math.PI / 2)
          .translate(x + 0.8 - ox, base + 6.4, z - oz),
        frame,
      );
      for (const [dy, dz] of [
        [0.09, 1.45],
        [1.45, 0.09],
      ])
        panel(0.9, 6.4, 0, 0.04, dy, dz, trim);
      panel(1.28, 3.49, 0, 2.4, 1.05, 12.4, 0x302f32);
      face("theatre", x + 2.49, base + 3.49, z, 12.2, 1.04);
      panel(1.28, 4.09, 0, 2.5, 0.16, 12.55, trim);
      for (let j = -14; j <= 14; j++)
        panel(2.28, 2.89, j * 0.41, 0.11, 0.14, 0.14, 0xffde88);
    } else if (name === "corner") {
      panel(0.2, 4.93, 0, 0.41, 3.6, width, 0xe8e4da);
      face("corner", x + 0.421, base + 4.98, z, width, 3.15);
      face("shutters", x + 0.16, base + 8.6, z, width, 3.68);
      panel(0.32, 6.73, 0, 1, 0.19, width + 0.4, accent);
    } else if (name) {
      panel(0.55, 2.66, 0, 1.05, 0.15, width - 0.4, accent);
      add(
        new T.PlaneGeometry(Math.min(width - 1, 6.7), 0.65)
          .rotateY(Math.PI / 2)
          .translate(x + 0.35 - ox, base + 3, z - oz),
        "sign:" + name,
      );
    }
  };
}
