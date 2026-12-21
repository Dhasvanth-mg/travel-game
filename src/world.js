import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import data from "../data/downtown.json";
import { box } from "./physics";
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
  slab(0, -0.5, 0, 1200, 1, 1200, 0x92a875, 0, true);
  for (let i of [-1, 1]) {
    slab(i * 575, 1, 0, 1, 2, 1150, 0x96948a, 0, true);
    slab(0, 1, i * 575, 1150, 2, 1, 0x96948a, 0, true);
  }
  for (let [p, q] of data.roads) {
    const [x, z] = local(p),
      [u, v] = local(q),
      len = Math.hypot(u - x, v - z),
      a = Math.atan2(u - x, v - z);
    slab((x + u) / 2, 0.012, (z + v) / 2, 12, 0.022, len + 1, 0x424956, a);
    slab((x + u) / 2, 0.026, (z + v) / 2, 0.15, 0.005, len, 0xffcc65, a);
    for (let s of [-5.4, 5.4])
      slab(
        (x + u) / 2 + s * Math.cos(a),
        0.026,
        (z + v) / 2 - s * Math.sin(a),
        0.13,
        0.005,
        len,
        0xece6d2,
        a,
      );
  }
  data.blocks.forEach((b, i) => {
    const pts = b.map(local),
      h = 6 + (i % 5) * 3;
    const shape = new T.Shape(pts.map(([x, z]) => new T.Vector2(x, -z)));
    add(
      new T.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false }).rotateX(
        -Math.PI / 2,
      ),
      [0xba745c, 0xd6bd9a, 0x997065, 0xe3dacc][i % 4],
    );
    for (let j = 1; j < pts.length; j++) {
      let [x, z] = pts[j - 1],
        [u, v] = pts[j],
        l = Math.hypot(u - x, v - z),
        a = Math.atan2(x - u, z - v);
      if (l < 0.05) continue;
      box((x + u) / 2, h / 2, (z + v) / 2, 0.24, h, l, a);
      if (l > 3)
        for (let y = 2; y < h; y += 3)
          slab((x + u) / 2, y, (z + v) / 2, 0.19, 1.45, l - 0.8, 0x345065, a);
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
