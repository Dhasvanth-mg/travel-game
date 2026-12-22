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
export function pavement(segments, left, top) {
  const canvas = new OffscreenCanvas(512, 512);
  const ctx = canvas.getContext("2d");
  ctx.scale(512 / size, 512 / size);

  ctx.fillStyle = "#809f58";
  ctx.fillRect(0, 0, size, size);
  for (const [width, color, offset] of [
    [16, "#797969", 0],
    [15.8, "#c9c5b8", 0],
    [12.5, "#e4ded2", 0],
    [12.2, "#313940", 0],
    [12, "#41464b", 0],
    [0.17, "#ffc54b", -0.19],
    [0.17, "#ffc54b", 0.19],
    [0.2, "#ece6d2", 5.4],
    [0.2, "#ece6d2", -5.4],
  ]) {
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const [[x, z], [u, v]] of segments) {
      const angle = Math.atan2(u - x, v - z);
      const dx = offset * Math.cos(angle),
        dz = -offset * Math.sin(angle);
      ctx.moveTo(x - left + dx, z - top + dz);
      ctx.lineTo(u - left + dx, v - top + dz);
    }
    ctx.stroke();
  }
  return canvas.transferToImageBitmap();
}
