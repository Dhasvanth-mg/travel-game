import * as C from "cannon-es";
import * as T from "three";
import terrain from "../data/terrain.json" with { type: "json" };
const field = new C.Heightfield(terrain.grid, { elementSize: 10 });

export function elevation(x, z) {
  const distance = Math.max(Math.abs(x), Math.abs(z));
  const edge = field.getHeightAt(
    600 + Math.max(-600, Math.min(x, 600)),
    600 - Math.max(-600, Math.min(z, 600)),
    true,
  );
  if (distance <= 600) return edge;
  const t = Math.min(1, (distance - 600) / 600);
  const hills =
    12 * Math.sin(x / 370) +
    18 * Math.sin(z / 510) +
    6 * Math.sin((x + z) / 240) +
    3 * Math.cos((x - z) / 130);
  return edge + (hills - edge) * t * t * (3 - 2 * t);
}
export function installGround(world, x, z, heights) {
  const grid = Array.from({ length: 11 }, (_, i) =>
    Array.from({ length: 11 }, (_, j) =>
      heights
        ? heights[((10 - j) * 11 + i) * 3 + 1]
        : elevation(x + i * 10, z + 100 - j * 10),
    ),
  );
  const body = new C.Body({
    material: world.defaultMaterial,
    shape: new C.Heightfield(grid, { elementSize: 10 }),
    position: new C.Vec3(x, 0, z + 100),
  });
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(body);
  return body;
}
export const size = 100;
export function ground(x, z, sample = elevation) {
  // Cannon splits each square from lower right to upper left.
  const mesh = new T.PlaneGeometry(size, size, 10, 10)
    .rotateX(-Math.PI / 2)
    .translate(size / 2, 0, size / 2);
  const p = mesh.attributes.position;
  const indices = [];
  for (let i = 0; i < p.count; i++) {
    p.setY(i, sample(x + p.getX(i), z + p.getZ(i)));
    if (i % 11 < 10 && i < 110)
      indices.push(i, i + 11, i + 12, i, i + 12, i + 1);
  }
  mesh.setIndex(indices);
  // Central differences keep lighting continuous across tile edges.
  const n = mesh.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const u = x + p.getX(i),
      v = z + p.getZ(i);
    const normal = new T.Vector3(
      sample(u - 10, v) - sample(u + 10, v),
      20,
      sample(u, v - 10) - sample(u, v + 10),
    ).normalize();
    n.setXYZ(i, ...normal);
  }
  return mesh;
}
const nominalWidth = {
  service: 4.4,
  living_street: 5.4,
  minor: 6.4,
  residential: 6.4,
  unclassified: 6.4,
  tertiary: 7.4,
  secondary: 8.4,
  primary: 9.4,
  motorway: 11,
  trunk: 11,
};
export function roadWidth(profile = {}) {
  return profile.lanes
    ? Math.min(17, Math.max(4.4, profile.lanes * 3.2 + 1))
    : (nominalWidth[profile.kind] ?? 7.4);
}
export function pavement(segments, left, top) {
  const canvas = new OffscreenCanvas(512, 512);
  const ctx = canvas.getContext("2d");
  ctx.scale(512 / size, 512 / size);
  ctx.fillStyle = "#809f58";
  ctx.fillRect(0, 0, size, size);
  const paths = new Map();
  for (const [[x, z], [u, v], , , profile] of segments) {
    if (
      Math.max(x, u) < left - 11 ||
      Math.min(x, u) > left + size + 11 ||
      Math.max(z, v) < top - 11 ||
      Math.min(z, v) > top + size + 11
    )
      continue;
    const width = roadWidth(profile);
    const key = width;
    if (!paths.has(key)) paths.set(key, { width, path: new Path2D() });
    const { path } = paths.get(key);
    path.moveTo(x - left, z - top);
    path.lineTo(u - left, v - top);
  }
  // Finish the entire curb pass before filling any road intersections.
  ctx.lineCap = "round";
  for (const [extra, color] of [
    [4, "#797969"],
    [3.8, "#c9c5b8"],
    [0.46, "#e4ded2"],
    [0.2, "#313940"],
    [0, "#41464b"],
  ]) {
    ctx.strokeStyle = color;
    for (const { width, path } of paths.values()) {
      ctx.lineWidth = width + extra;
      ctx.stroke(path);
    }
  }
  ctx.lineCap = "butt";
  for (const [[x, z], [u, v], , , profile] of segments) {
    const width = roadWidth(profile);
    if (width < 6) continue;
    const angle = Math.atan2(u - x, v - z);
    const line = (offset, color, dashed = false) => {
      const dx = offset * Math.cos(angle),
        dz = -offset * Math.sin(angle);
      ctx.lineWidth = 0.18;
      ctx.setLineDash(dashed ? [3, 5] : []);
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(x - left + dx, z - top + dz);
      ctx.lineTo(u - left + dx, v - top + dz);
      ctx.stroke();
    };
    if (profile?.oneway) {
      const lanes = Math.min(5, profile.lanes ?? 2);
      for (let i = 1; i < lanes; i++)
        line(width * (i / lanes - 0.5), "#faf8e7", true);
    } else {
      line(-0.17, "#f4b642");
      line(0.17, "#f4b642");
    }
    for (const sign of [-1, 1]) line(sign * (width / 2 - 0.36), "#dadbd2");
  }
  return canvas.transferToImageBitmap();
}
