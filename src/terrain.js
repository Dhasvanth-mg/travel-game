import * as C from "cannon-es";
import * as T from "three";
import terrain from "../data/terrain.json" with { type: "json" };
const field = new C.Heightfield(terrain.grid, { elementSize: 10 });
export const elevation = (x, z) => field.getHeightAt(x + 600, 600 - z, true);
export function installGround(world) {
  const body = new C.Body({
    material: world.defaultMaterial,
    shape: field,
    position: new C.Vec3(-600, 0, 600),
  });
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(body);
}
export const size = 100;
export function ground(x, z) {
  // Cannon splits each square from lower right to upper left.
  const mesh = new T.PlaneGeometry(size, size, 10, 10)
    .rotateX(-Math.PI / 2)
    .translate(x + size / 2, 0, z + size / 2);
  const p = mesh.attributes.position;
  const indices = [];
  for (let i = 0; i < p.count; i++) {
    p.setY(i, elevation(p.getX(i), p.getZ(i)));
    if (i % 11 < 10 && i < 110)
      indices.push(i, i + 11, i + 12, i, i + 12, i + 1);
  }
  mesh.setIndex(indices);
  // Central differences keep lighting continuous across tile edges.
  const n = mesh.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i),
      v = p.getZ(i);
    const normal = new T.Vector3(
      elevation(u - 10, v) - elevation(u + 10, v),
      20,
      elevation(u, v - 10) - elevation(u, v + 10),
    ).normalize();
    n.setXYZ(i, ...normal);
  }
  return mesh;
}
export function pavement(segments, left, top) {
  const canvas = new OffscreenCanvas(512, 512);
  const ctx = canvas.getContext("2d");
  ctx.scale(512 / size, 512 / size);
  ctx.translate(-left, -top);
  ctx.fillStyle = "#92a875";
  ctx.fillRect(left, top, size, size);
  for (const [width, color, offset] of [
    [15, "#bdb6a4", 0],
    [12, "#424956", 0],
    [0.22, "#ffcc65", 0],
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
      ctx.moveTo(x + dx, z + dz);
      ctx.lineTo(u + dx, v + dz);
    }
    ctx.stroke();
  }
  return canvas.transferToImageBitmap();
}
