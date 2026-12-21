import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import data from "../data/downtown.json";
import { ground, elevation, pavement } from "./terrain";
import { box, world } from "./physics";
export function district(scene) {
  const batches = new Map();
  function add(g, c) {
    if (!batches.has(c)) batches.set(c, []);
    batches.get(c).push(g);
  }
  function slab(x, y, z, w, h, d, c, a = 0, solid = false) {
    add(new T.BoxGeometry(w, h, d).rotateY(a).translate(x, y, z), c);
    if (solid) box(x, y, z, w, h, d, a);
  }
  const local = ([x, z]) => [
    (x + 214) * 0.695 + (z + 123) * 0.719,
    (x + 214) * 0.719 - (z + 123) * 0.695,
  ];
  scene.add(
    new T.Mesh(
      ground(world),
      pavement(data.roads.map(([a, b]) => [local(a), local(b)])),
    ),
  );
  for (let side of [-575, 575])
    for (let t = -570; t <= 570; t += 20) {
      for (let [x, z, w, d] of [
        [side, t, 1, 20],
        [t, side, 20, 1],
      ])
        slab(x, elevation(x, z), z, w, 5, d, 0x96948a, 0, true);
    }
  data.blocks.forEach((b, i) => {
    const pts = b.map(local),
      levels = pts.map(([x, z]) => elevation(x, z)),
      base = Math.min(...levels) - 1,
      h = 6 + (i % 5) * 3 + Math.max(...levels) - base;
    const shape = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)));
    add(
      new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false })
        .rotateX(-Math.PI / 2)
        .translate(0, base, 0),
      [0xba745c, 0xd6bd9a, 0x997065, 0xe3dacc][i % 4],
    );
    for (let j = 1; j < pts.length; j++) {
      let [x, z] = pts[j - 1],
        [u, v] = pts[j],
        l = Math.hypot(u - x, v - z),
        a = Math.atan2(x - u, z - v);
      if (l < 0.05) continue;
      box((x + u) / 2, base + h / 2, (z + v) / 2, 0.24, h, l, a);
      if (l > 3)
        for (let y = 2; y < h; y += 3)
          slab(
            (x + u) / 2,
            base + y,
            (z + v) / 2,
            0.19,
            1.45,
            l - 0.8,
            0x345065,
            a,
          );
    }
  });
  // Roadside pavilion with an open central entrance.
  function pavilion(x, z, w, d) {
    const wall = (dx, dz, width, depth) =>
      slab(x + dx, 2, z + dz, width, 4, depth, 0xf4d6a0, 0, true);
    wall(-w / 2, 0, 0.3, d);
    for (let s of [-1, 1]) {
      wall(0, (s * d) / 2, w, 0.3);
      wall(w / 2, (s * (d + 2.6)) / 4, 0.3, (d - 2.6) / 2);
    }
    slab(x, 4, z, w + 1, 0.35, d + 1, 0x12605f, 0, true);
    slab(x, 0.04, z, w, 0.05, d, 0xc69669);
    slab(x + w / 2, 3.4, z, 0.5, 1, 3, 0xf8853b, 0, true);
    slab(x - 2, 0.52, z, 1, 1, 5, 0x176667, 0, true);
    for (let s of [-1, 1])
      slab(x, 2, z + s * (d / 2 - 0.2), 5, 2, 0.1, 0x315561);
  }
  pavilion(-13, 0, 10, 12);
  for (const [color, list] of batches) {
    const m = new T.Mesh(
      mergeGeometries(list),
      new T.MeshStandardMaterial({ color }),
    );
    m.receiveShadow = true;
    scene.add(m);
  }
}
