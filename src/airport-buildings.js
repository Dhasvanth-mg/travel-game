import * as T from "three";
import { angle, at, nearField, alongStrip, length } from "./airfield.js";

// A regional twinjet. Local forward is -Z and the main gear sits on y=0.
function aircraft(emit, tail) {
  const white = 0xe7edea,
    belly = 0x9ca9b2,
    glass = 0x183346,
    tyre = 0x1b2429;
  function cylinder(x, y, z, r, h, c, axis) {
    const g = new T.CylinderGeometry(r, r, h, 20);
    if (axis === "x") g.rotateZ(Math.PI / 2);
    if (axis === "z") g.rotateX(Math.PI / 2);
    emit(g.translate(x, y, z), c);
  }
  function oval(x, y, z, w, h, d, c) {
    emit(new T.SphereGeometry(1, 14, 10).scale(w, h, d).translate(x, y, z), c);
  }
  const profile = [
    [0, -15.7],
    [0.57, -15.3],
    [1.08, -14.6],
    [1.48, -13.5],
    [1.62, -12],
    [1.67, -10],
    [1.67, 8.6],
    [1.55, 10],
    [1.08, 12],
    [0.54, 14.7],
    [0.18, 16],
    [0, 16.2],
  ];
  const hull = new T.LatheGeometry(
    profile.map(([r, z]) => new T.Vector2(r, z)),
    32,
  ).rotateX(Math.PI / 2);
  const p = hull.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setY(
      i,
      p.getY(i) +
        3.68 +
        Math.max(0, p.getZ(i) - 8) * 0.12 -
        Math.max(0, -p.getZ(i) - 12) * 0.12,
    );
  hull.computeVertexNormals();
  emit(hull, white);
  function foil(points, h, depth, c) {
    const shape = new T.Shape(points.map(([x, z]) => new T.Vector2(x, -z)));
    const part = new T.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelSize: 0.055,
      bevelThickness: 0.04,
      bevelSegments: 1,
    });
    emit(part.rotateX(-Math.PI / 2).translate(0, h, 0), c);
  }
  for (const s of [-1, 1]) {
    foil(
      [
        [s, -2],
        [s * 6, -0.65],
        [s * 14.8, 3.6],
        [s * 14.8, 4.85],
        [s * 5.5, 3.28],
        [s, 3.28],
      ],
      2.86,
      0.23,
      white,
    );
    foil(
      [
        [s * 0.3, 10.2],
        [s * 6.1, 13.4],
        [s * 6.1, 14.44],
        [s * 0.3, 13.55],
      ],
      4.72,
      0.18,
      white,
    );
    emit(
      new T.BoxGeometry(0.14, 1.45, 1.26)
        .rotateZ(-s * 0.26)
        .translate(s * 15, 3.68, 4.27),
      tail,
    );
    oval(s * 15.2, 4.38, 3.72, 0.11, 0.09, 0.1, s < 0 ? 0xff3022 : 0x29ec73);
    // Inlets, cowls, fan hubs and exhausts
    const u = s * 5.1;
    cylinder(u, 1.95, -1.58, 1.04, 3.12, tail, "z");
    cylinder(u, 1.95, -3.1, 1.05, 0.17, belly, "z");
    cylinder(u, 1.95, -3.2, 0.89, 0.05, tyre, "z");
    cylinder(u, 1.95, 0.26, 0.65, 0.71, glass, "z");
    oval(u, 1.95, -3.18, 0.21, 0.21, 0.29, belly);
    for (let j = 0; j < 14; j++) {
      const r = (2 * Math.PI * j) / 14;
      emit(
        new T.BoxGeometry(0.052, 0.59, 0.04)
          .rotateZ(r)
          .translate(u - Math.sin(r) * 0.55, 1.95 + Math.cos(r) * 0.55, -3.23),
        0x56646e,
      );
    }
    for (let j = 0; j < 22; j++)
      oval(s * 1.625, 4.03, -9.15 + j * 0.804, 0.08, 0.24, 0.152, glass);
    for (const z of [-10.76, 8.75]) {
      emit(
        new T.BoxGeometry(0.08, 1.83, 0.91).translate(s * 1.618, 3.81, z),
        belly,
      );
      oval(s * 1.667, 4.08, z, 0.057, 0.23, 0.186, glass);
    }
    emit(
      new T.BoxGeometry(0.09, 0.15, 18.84).translate(s * 1.664, 3.48, -0.56),
      tail,
    );
    oval(s * 0.67, 3.87, -14.015, 0.62, 0.35, 0.44, glass);
    oval(s * 1.32, 4, -13.19, 0.235, 0.31, 0.63, glass);
    cylinder(s * 2.55, 1.61, 2.27, 0.106, 2.32, belly);
    for (const i of [-1, 1])
      cylinder(s * 2.55 + i * 0.22, 0.52, 2.27, 0.52, 0.32, tyre, "x");
    cylinder(s * 0.17, 0.34, -10.72, 0.34, 0.24, tyre, "x");
  }
  cylinder(0, 1.47, -10.72, 0.09, 2.37, belly);
  const fin = new T.Shape(
    [
      [6.4, 4.84],
      [12.7, 10.7],
      [14.52, 10.7],
      [13.68, 4.5],
    ].map(([z, y]) => new T.Vector2(z, y)),
  );
  emit(
    new T.ExtrudeGeometry(fin, { depth: 0.35, bevelEnabled: false })
      .rotateY(-Math.PI / 2)
      .translate(0.175, 0, 0),
    tail,
  );
  for (const side of [-1, 1])
    emit(
      new T.BoxGeometry(0.032, 2.1, 0.43)
        .rotateX(0.79)
        .translate(side * 0.19, 8, 12.9),
      white,
    );
}

export function airportScene({
  x,
  z,
  slab,
  box,
  add,
  sample,
  outlines,
  lines,
  far,
}) {
  const owns = (u, v) => u >= x && u < x + 100 && v >= z && v < z + 100;
  const site = nearField(x + 50, z + 50);
  const runways = lines.filter((s) => s.kind === "runway");
  // The same spacing is reused along a full strip across simulation tiles.
  for (const { a, b, kind, width } of lines) {
    if (kind === "apron") continue;
    const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const dx = (b[0] - a[0]) / len,
      dz = (b[1] - a[1]) / len;
    const runway = kind === "runway",
      step = runway ? 50 : 30;
    const here = (x + 50 - a[0]) * dx + (z + 50 - a[1]) * dz;
    for (
      let i = Math.max(0, Math.floor((here - 105) / step));
      i * step < len && i * step < here + 106;
      i++
    )
      for (const s of [-1, 1]) {
        const u = a[0] + i * step * dx - s * dz * (width / 2 + 0.93),
          v = a[1] + i * step * dz + s * dx * (width / 2 + 0.93);
        if (!owns(u, v) || (!runway && alongStrip(u, v, runways))) continue;
        const h = sample(u, v);
        if (!far) slab(u, h + 0.16, v, 0.12, 0.32, 0.12, 0xa67e32);
        slab(u, h + 0.35, v, 0.32, 0.2, 0.32, runway ? 0xfff1c9 : 0x3f98ff);
      }
  }
  if (!site) return;
  // Buildings are owned by a single streamed tile, even across boundaries.
  function building(u, v, make) {
    const [a, b] = at(u, v);
    if (!owns(a, b)) return;
    const floor = sample(a, b);
    function part(i, y, j, w, h, d, c, solid = false) {
      const [p, q] = at(u + i, v + j);
      slab(p, floor + y, q, w, h, d, c, -angle, solid);
      if (solid)
        outlines.push(
          [
            [-1, -1],
            [1, -1],
            [1, 1],
            [-1, 1],
          ].map(([r, s]) => at(u + i + (w * r) / 2, v + j + (d * s) / 2)),
        );
    }
    make(part, floor, a, b);
  }
  const glass = 0x254863,
    steel = 0x485969,
    stone = 0xcabfa9,
    cap = 0xc9d0cf;
  building(889, -282, (part) => {
    part(0, 4.5, 0, 112, 12, 42, stone, true);
    part(0, 6.1, 21, 111, 7, 0.66, glass);
    part(0, 10.75, 0, 115, 0.72, 45, cap);
    part(0, 9.72, 22, 112, 0.86, 1.6, steel);
    for (let i = -54; i <= 54; i += 3) {
      part(i, 5.8, 21.39, 0.23, 7.9, 0.29, cap);
      if (i % 9 === 0) part(i, 2.4, 25, 0.34, 5, 0.35, steel, true);
    }
    part(0, 5.15, 23, 112, 0.4, 7.6, cap);
    for (const s of [-1, 0, 1]) {
      part(s * 39, 11.7, -6, 11, 1.4, 6, steel);
      part(s * 39, 12.5, -6, 12, 0.33, 6.3, cap);
    }
    part(0, 11.27, 22.8, 49, 3.1, 0.32, "airport:SCE");
    for (let i = -50; i <= 50; i += 10) {
      part(i, 4.92, 25, 0.92, 0.08, 0.57, 0xfff1c9);
      part(i, 7.52, 21.44, 9.92, 0.24, 0.19, steel);
    }
    // Glazed boarding bridges, support wheels and vestibules
    for (const i of [-49, 9]) {
      part(i, 3.75, 34, 3.8, 3.36, 26, cap);
      for (const s of [-1, 1])
        part(i + s * 1.92, 3.9, 34, 0.09, 1.4, 24, glass);
      part(i - 1, 2.62, 49, 4.6, 5.6, 4.6, steel, true);
      part(i - 1, 5.6, 49, 4.9, 0.31, 4.9, cap);
      part(
        i - 1,
        6.68,
        49.5,
        2.2,
        2.1,
        0.14,
        i < 0 ? "airport:1" : "airport:2",
      );
    }
  });
  building(997, -277, (part) => {
    part(0, 3, 0, 21, 7.8, 15, stone, true);
    part(0, 16, 0, 7, 25, 6, cap, true);
    for (const s of [-1, 1]) part(s * 3, 16, 3.1, 0.6, 23, 0.4, steel);
    part(0, 27, 0, 11, 1, 10, steel);
    part(0, 29, 0, 9.6, 3.2, 8.7, glass);
    for (let i = -4; i <= 4; i += 2)
      for (const s of [-1, 1]) part(i, 29, s * 4.4, 0.12, 3.17, 0.18, cap);
    part(0, 30.9, 0, 11, 0.5, 10, cap);
    part(0, 33, 0, 0.2, 4, 0.2, steel);
    part(0, 35, 0, 0.46, 0.49, 0.46, 0xff4324);
  });
  for (const [u, v] of [
    [489, -292],
    [1232, -375],
    [1463, -369],
    [1591, -370],
    [1655, -370],
    [1742, -370],
    [1812, -370],
  ])
    building(u, v, (part) => {
      part(0, 5.5, 0, 53, 13, 34, cap, true);
      part(0, 12, 0, 55, 0.48, 36, steel);
      part(0, 4.9, 17.1, 46, 10, 0.3, steel);
      for (let i = -21; i < 22; i += 3)
        part(i, 4.9, 17.31, 2.94, 9.92, 0.15, 0x9ba7ae);
      part(0, 9, 17.4, 44, 1, 0.21, glass);
    });
  for (const [u, v, c] of [
    [842, -222, 0x164f81],
    [900, -222, 0xb83d25],
    [1018, -216, 0x167979],
  ]) {
    building(u, v, (part, h, a, b) => {
      aircraft(
        (g, color) => add(g.rotateY(-angle).translate(a - x, h, b - z), color),
        c,
      );
      box(a, h + 3.4, b, 3.4, 3.7, 29, -angle);
      box(a, h + 2.93, b, 28, 0.46, 2.8, -angle);
      for (const s of [-1, 1]) {
        const [ex, ez] = at(u + s * 5.1, v - 1.55);
        box(ex, h + 1.92, ez, 2, 2, 3.14, -angle);
      }
      // Baggage tractor and two low luggage trailers.
      for (let j = 0; j < 3; j++) {
        part(
          10,
          0.78,
          -13 + j * 4,
          1.65,
          1.02,
          3,
          j ? 0x718294 : 0xe7c056,
          true,
        );
        part(10, 1.6, -13 + j * 4, 1.52, 0.75, 1.78, j ? 0xa6a6a1 : glass);
        for (const i of [-1, 1])
          part(10, 0.34, -13 + j * 4 + i, 1.74, 0.49, 0.45, 0x1a242b);
      }
    });
  }
  for (const u of [1, length - 1])
    for (let i = -6; i <= 6; i++)
      building(u, i * 3.6, (part) =>
        part(0, 0.048, 0, 0.31, 0.064, 0.29, 0x25ec9b),
      );
}
