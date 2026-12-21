import * as C from "cannon-es";
import * as T from "three";
import terrain from "../data/terrain.json" with { type: "json" };
const field = new C.Heightfield(terrain.grid, { elementSize: 10 });
export const elevation = (x, z) => field.getHeightAt(x + 600, 600 - z, true);
export function ground(world) {
  const body = new C.Body({
    material: world.defaultMaterial,
    shape: field,
    position: new C.Vec3(-600, 0, 600),
  });
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(body);
  // Cannon splits each square from lower right to upper left.
  const mesh = new T.PlaneGeometry(1200, 1200, 120, 120).rotateX(-Math.PI / 2);
  const p = mesh.attributes.position;
  const indices = [];
  for (let i = 0; i < p.count; i++) {
    p.setY(i, elevation(p.getX(i), p.getZ(i)));
    if (i % 121 < 120 && i < 121 * 120)
      indices.push(i, i + 121, i + 122, i, i + 122, i + 1);
  }
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
export function pavement(segments) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 4096;
  const ctx = canvas.getContext("2d");
  ctx.scale(4096 / 1200, 4096 / 1200);
  ctx.translate(600, 600);
  ctx.fillStyle = "#92a875";
  ctx.fillRect(-600, -600, 1200, 1200);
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
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({ map });
}
