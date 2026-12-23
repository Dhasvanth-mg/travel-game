import * as T from "three";
import { Body, Box, Vec3 } from "cannon-es";

// Coordinates are in the local geographic frame, shared by the tile worker,
// the moving doors and the weather renderer.
export const lodge = {
  x: 13,
  z: 0,
  width: 10,
  depth: 12,
  height: 4,
  entrance: 2.6,
};
export function sheltered(room, x, y, z) {
  return (
    !!room &&
    y < room.height &&
    y > -0.25 &&
    Math.abs(x - room.x) < room.width / 2 &&
    Math.abs(z - room.z) < room.depth / 2
  );
}

export function furnish(room, slab) {
  const { x, z, width, depth } = room;
  const wood = 0x985936,
    trim = 0x48392f,
    leather = 0x925335;
  for (const s of [-1, 1]) {
    const end = z + s * (depth / 2 - 0.75);
    // Banquette, cushions and a timber coffee table.
    slab(x - 1, 0.29, end, 3.8, 0.46, 0.9, trim, 0, true);
    slab(x - 1, 0.84, end + s * 0.33, 3.8, 0.8, 0.24, leather, 0, true);
    for (let i = -1; i <= 1; i++)
      slab(x - 1 + i * 1.25, 0.54, end - s * 0.08, 1.21, 0.16, 0.77, leather);
    slab(x - 1, 0.49, end - s * 1.38, 2.3, 0.12, 0.84, wood, 0, true);
    for (const i of [-1, 1])
      slab(
        x - 1 + i * 0.92,
        0.24,
        end - s * 1.38,
        0.12,
        0.48,
        0.65,
        trim,
        0,
        true,
      );
    slab(x - 1, 0.26, end - s * 1.38, 2.1, 0.4, 0.65, trim, 0, true);
    // Shelves behind the service counter.
    const back = x + width / 2 - 0.37;
    for (let j = 0; j < 3; j++) {
      slab(back, 0.93 + j * 0.55, z + s * 2.8, 0.49, 0.06, 2.25, wood);
      for (let i = 0; i < 9; i++)
        slab(
          back,
          0.96 + j * 0.55 + 0.14,
          z + s * 2.8 + i * 0.19 - 0.84,
          0.29,
          0.28 + (i % 3) * 0.045,
          0.162,
          [0x395363, 0xecd6b7, 0x913d2d, 0x364c49][(i * 3 + j) % 4],
        );
    }
    // Banded paneling, front desk and trim.
    slab(x, 0.63, z + s * (depth / 2 - 0.18), width - 0.35, 1.22, 0.11, wood);
    slab(x, 1.27, z + s * (depth / 2 - 0.19), width - 0.34, 0.08, 0.14, trim);

    for (let i = 0; i < 11; i++)
      slab(
        x + 1.48,
        0.63,
        z + s * (0.1 + i * 0.215),
        0.045,
        0.62,
        0.065,
        0x337375,
      );
  }
  slab(x + 2, 1.08, z, 1.22, 0.12, 5.2, wood);
  slab(x + 1.49, 0.3, z, 0.05, 0.08, 5, 0xb59864);
  // Register and a dark runner laid over the original floor.
  slab(x + 2, 1.19, z - 1.2, 0.44, 0.09, 0.66, trim);
  slab(x + 2, 1.38, z - 1.2, 0.085, 0.39, 0.57, 0x202b30);
  slab(x + 1.951, 1.4, z - 1.2, 0.018, 0.285, 0.47, 0x538394);
  slab(x - 1.4, 0.07, z, 6.7, 0.01, 2.47, 0x364d51);
  for (const s of [-1, 1])
    slab(x - 1.4, 0.078, z + s * 1.13, 6.68, 0.006, 0.04, 0xb69b65);
}

// The desk board uses the same loaded road geometry as the driving map.
function visitorBoard(group, room, stream) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext("2d");
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  const board = new T.Mesh(
    new T.PlaneGeometry(2.78, 1.74),
    new T.MeshStandardMaterial({
      map: texture,
      emissiveMap: texture,
      emissive: 0xffffff,
      emissiveIntensity: 0.34,
    }),
  );
  board.rotation.y = -Math.PI / 2;
  board.position.set(room.x + room.width / 2 - 0.24, 2.06, room.z);
  group.add(board);
  let stamp;
  return function redraw(time) {
    const key = stream.revision() + "/" + time;
    if (stamp === key) return;
    stamp = key;
    ctx.fillStyle = "#f3e6cc";
    ctx.fillRect(0, 0, 1024, 640);
    ctx.fillStyle = "#184547";
    ctx.fillRect(15, 15, 994, 610);
    ctx.save();
    ctx.beginPath();
    ctx.rect(36, 135, 952, 418);
    ctx.clip();
    ctx.fillStyle = "#43706a";
    ctx.fillRect(36, 135, 952, 418);
    ctx.translate(512, 344);
    ctx.scale(2.25, 2.25);
    ctx.fillStyle = "#749085";
    for (const tile of stream.maps()) {
      for (const ring of tile.outlines) {
        ctx.beginPath();
        for (const [x, z] of ring) ctx.lineTo(x, z);
        ctx.fill();
      }
    }
    ctx.lineCap = "round";
    for (const tile of stream.maps()) {
      for (const [a, b, name] of tile.roads) {
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.strokeStyle =
          name === "West College Avenue" ? "#e4a555" : "#e6debe";
        ctx.lineWidth = name ? 3.1 : 1.3;
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.arc(room.x, room.z, 7, 0, 2 * Math.PI);
    ctx.fillStyle = "#de562c";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "white";
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#f8efd6";
    ctx.font = "bold 61px system-ui";
    ctx.fillText("STATE COLLEGE", 43, 95);
    ctx.font = "bold 55px monospace";
    ctx.fillText(time, 803, 93);
    ctx.font = "bold 30px system-ui";
    ctx.fillText("West College Avenue", 42, 600);
    ctx.font = "24px system-ui";
    ctx.fillText("© OpenStreetMap contributors", 615, 598);
    texture.needsUpdate = true;
  };
}

export function interior(root, world, room, stream) {
  if (!room) return null;
  const { x, z, width, entrance } = room;
  const threshold = x - width / 2 + 0.22;
  const group = new T.Group();
  root.add(group);
  group.visible = false;
  const cube = new T.BoxGeometry();
  const glass = new T.MeshStandardMaterial({
    color: 0x94bbcf,
    transparent: true,
    opacity: 0.32,
    roughness: 0.13,
    depthWrite: false,
  });
  const metal = new T.MeshStandardMaterial({
    color: 0x303d46,
    metalness: 0.42,
  });
  const strip = new T.MeshStandardMaterial({ color: 0xf1bb63 });
  const diffuser = new T.MeshStandardMaterial({
    color: 0xfbedd6,
    emissive: 0xffd791,
  });
  function block(parent, material, px, py, pz, w, h, d) {
    const mesh = new T.Mesh(cube, material);
    mesh.scale.set(w, h, d);
    mesh.position.set(px, py, pz);
    parent.add(mesh);
    return mesh;
  }
  const light = new T.PointLight(0xffd9a3, 30, 6.8, 1.7);
  light.position.set(x - 0.25, 3.26, z);
  group.add(light);
  const board = stream && visitorBoard(group, room, stream);
  const panels = [];
  const half = entrance / 2;
  for (const s of [-1, 1]) {
    block(group, diffuser, x - 0.3, 3.79, z + s * 1.7, 2.9, 0.08, 0.43);
    const panel = new T.Group();
    group.add(panel);
    block(panel, glass, 0, 0, 0, 0.036, 2.76, half);
    for (const edge of [-1, 1]) {
      block(panel, metal, 0, 0, edge * (half / 2 - 0.024), 0.065, 2.8, 0.048);
      block(panel, metal, 0, edge * 1.34, 0, 0.07, 0.12, half);
    }
    block(panel, strip, 0, 0.06, 0, 0.046, 0.065, half - 0.09);
    const body = new Body({
      type: Body.KINEMATIC,
      shape: new Box(new Vec3(0.04, 1.4, half / 2)),
      position: new Vec3(threshold, 1.43, z + (s * half) / 2),
    });
    panels.push({ s, body, panel });
  }
  let power = true,
    travel = 0,
    hold = 0;
  function setPower(on) {
    power = on;
    light.visible = on;
    diffuser.emissiveIntensity = on ? 3.2 : 0;
  }
  function reset(on) {
    travel = hold = 0;
    setPower(on);
  }
  reset(true);
  function update(dt, focus, walking, enabled) {
    const visible =
      enabled && Math.abs(focus.x - x) < 170 && Math.abs(focus.z - z) < 170;
    if (visible !== group.visible) {
      group.visible = visible;
      for (const { body } of panels)
        if (visible) world.addBody(body);
        else world.removeBody(body);
    }
    if (!visible) return false;
    const gap = Math.abs(focus.x - threshold),
      offset = Math.abs(focus.z - z);
    if (walking && gap < 3.25 && offset < 2.2) hold = 1.1;
    else hold = Math.max(0, hold - dt);
    // A save can restore the player right in the doorway.
    if (walking && gap < 0.7 && offset < 1.72) travel = half;
    travel = T.MathUtils.clamp(travel + (hold ? 3.8 : -1.65) * dt, 0, half);
    for (const { body, panel, s } of panels) {
      body.position.z = z + s * (half / 2 + travel);
      body.aabbNeedsUpdate = true;
      panel.position.copy(body.position);
    }
    return walking && sheltered(room, focus.x, focus.y, focus.z);
  }
  return {
    update,
    reset,
    board,
    powered: () => power,
    toggle: () => setPower(!power),
    open: () => travel / half,
  };
}
