import { poleSite, indication } from "./controls.js";
import * as T from "three";
import { closest } from "./routes.js";
import { roadWidth } from "./terrain.js";

function plate(kind, limit) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const c = canvas.getContext("2d");
  const red = "#c61d25",
    white = "#fffcf1",
    ink = "#16191c";
  c.textAlign = "center";
  c.textBaseline = "middle";
  function label(text, y, size, color = ink) {
    c.fillStyle = color;
    c.font = "bold " + size + "px Arial";
    c.fillText(text, 128, y, 205);
  }
  function shape(n, r, angle, color, cy = 128) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const t = angle + (i * 2 * Math.PI) / n;
      c.lineTo(128 + r * Math.cos(t), cy + r * Math.sin(t));
    }
    c.closePath();
    c.fill();
  }
  function circle(r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(128, 128, r, 0, Math.PI * 2);
    c.fill();
  }
  if (kind === "stop") {
    for (const [r, color] of [
      [127, red],
      [122, white],
      [115, red],
    ])
      shape(8, r, Math.PI / 8, color);
    label("STOP", 130, 73, white);
  } else if (kind === "yield") {
    for (const [r, color] of [
      [141, white],
      [134, red],
      [96, white],
    ])
      shape(3, r, Math.PI / 2, color, 98);
    if (limit.unit === "mph") label("YIELD", 89, 31, red);
  } else if (kind === "entry") {
    circle(124, white);
    circle(116, red);
    c.fillStyle = white;
    c.fillRect(35, 104, 186, 48);
    if (limit.unit === "mph") {
      label("DO NOT", 75, 36, white);
      label("ENTER", 183, 35, white);
    }
  } else if (limit.unit === "mph") {
    c.fillStyle = white;
    c.beginPath();
    c.roundRect(23, 3, 210, 250, 14);
    c.fill();
    c.lineWidth = 6;
    c.strokeStyle = ink;
    c.beginPath();
    c.roundRect(32, 12, 192, 232, 10);
    c.stroke();
    label("SPEED", 46, 41);
    label("LIMIT", 89, 41);
    label(limit.value, 176, 126);
  } else {
    circle(123, white);
    circle(118, red);
    circle(92, white);
    label(limit.value, 132, 108);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return new T.MeshBasicMaterial({ map: texture, alphaTest: 0.5 });
}

// Rebuild the nearby poles only when the streamed road set changes. Each
// kind of board, all steelwork and all the lenses share one draw per finish.
export function roadSigns(scene, stream, rules) {
  const root = new T.Group(),
    batches = new Map(),
    heads = [];
  scene.add(root);
  let revision = -1,
    cx = 0,
    cz = 0;
  const dummy = new T.Object3D(),
    color = new T.Color();
  const box = new T.BoxGeometry(),
    board = new T.PlaneGeometry();
  const face = new T.CircleGeometry(0.5, 16);
  const standard = new T.MeshStandardMaterial({
    roughness: 0.72,
    metalness: 0.16,
  });
  const lamp = new T.MeshBasicMaterial({ toneMapped: false });
  function batch(id, shape, material) {
    if (!batches.has(id)) {
      const mesh = new T.InstancedMesh(
        shape,
        material(),
        id === "steel" ? 2400 : 768,
      );
      mesh.count = 0;
      mesh.frustumCulled = false;
      root.add(mesh);
      batches.set(id, mesh);
    }
    return batches.get(id);
  }
  const metal = batch("steel", box, () => standard);
  const lenses = batch("lights", face, () => lamp);
  function put(mesh, u, h, v, w, t, d, angle, tint) {
    if (mesh.count >= mesh.instanceMatrix.count) return -1;
    dummy.position.set(u - cx, h, v - cz);
    dummy.rotation.y = angle;
    dummy.scale.set(w, t, d);
    dummy.updateMatrix();
    mesh.setMatrixAt(mesh.count, dummy.matrix);
    if (tint != null) mesh.setColorAt(mesh.count, color.set(tint));
    return mesh.count++;
  }
  function rebuild(focus) {
    for (const mesh of batches.values()) mesh.count = 0;
    heads.length = 0;
    cx = focus.x;
    cz = focus.z;
    const roads = stream.maps().flatMap((t) => t.roads);
    const places = [],
      posts = [];
    for (const a of rules.controls()) {
      const { x, z, dx, dz, side, width, limit } = a;
      if (Math.hypot(x - cx, z - cz) > 240) continue;
      // Local positive x is the driver's right, local positive z faces the car.
      const yaw = Math.atan2(-dx, -dz);
      const at = (off, back) => [
        x - dz * off - dx * back,
        z + dx * off - dz * back,
      ];
      const site = poleSite(a, roads, posts);
      if (!site) continue;
      const { kerb, back, x: u, z: v } = site;
      if (a.type !== "priority" || a.oneway) posts.push([u, v]);
      const base = stream.height({ x: u, z: v });
      if (!Number.isFinite(base)) continue;
      const steel = (off, h, setback, w, t, d, tint = 0x666967) => {
        const [sx, sz] = at(off, setback);
        put(metal, sx, base + h, sz, w, t, d, yaw, tint);
      };
      const sign = (kind, off, h, setback, size, reverse = false) => {
        const id = kind + limit.unit + (kind === "limit" ? limit.value : "");
        const mesh = batch(id, board, () => plate(kind, limit));
        const [sx, sz] = at(off, setback);
        put(
          mesh,
          sx,
          base + h,
          sz,
          size,
          size,
          1,
          yaw + (reverse ? Math.PI : 0),
        );
      };
      if (a.type === "signal") {
        const mid = a.oneway ? 0 : width * 0.25 * side;
        steel(kerb, 3.45, back, 0.18, 7.2, 0.18);
        steel(kerb, 0.42, back, 0.33, 1.1, 0.33, 0x464a49);
        steel(
          (kerb + mid) / 2,
          6.55,
          back,
          Math.abs(kerb - mid) + 0.45,
          0.15,
          0.15,
        );
        function head(off, h) {
          steel(off, h, back, 0.6, 1.52, 0.25, 0x171b1e);
          steel(off, h, back + 0.13, 0.53, 1.44, 0.12, 0x303233);
          const [sx, sz] = at(off, back + 0.213);
          for (let i = 0; i < 3; i++) {
            const y = h + 0.46 * (1 - i);
            steel(off, y + 0.2, back + 0.29, 0.44, 0.035, 0.27, 0x222422);
            const index = put(
              lenses,
              sx,
              base + y,
              sz,
              0.36,
              0.36,
              1,
              yaw,
              0x281d1c,
            );
            if (index >= 0) heads.push({ a, index, i });
          }
        }
        head(mid, 5.84);
        head(kerb, 3.65);
      } else if (a.type !== "priority" || a.oneway) {
        steel(kerb, 1.37, back, 0.08, 3.03, 0.08);
        if (a.type !== "priority") sign(a.type, kerb, 2.48, back + 0.08, 1.03);
      }
      if (a.oneway) sign("entry", kerb, 2.47, back - 0.15, 0.94, true);
      // Only place a speed board if the approach actually continues here
      // and the pole is clear of the adjacent and intersecting lanes.
      if (a.type === "yield" || width < 6.5) continue;
      const setback = back + 26;
      const shoulder = (width / 2 + 0.85) * side;
      const [px, pz] = at(shoulder, setback);
      if (places.some(([x, z]) => Math.hypot(px - x, pz - z) < 35)) continue;
      const nearby = roads.filter(
        ([p]) => Math.abs(p[0] - px) < 28 && Math.abs(p[1] - pz) < 28,
      );
      const road = closest(at(0, setback), nearby);
      if (
        !road ||
        road.gap > 0.7 ||
        road.segment[2] !== a.name ||
        road.segment[4]?.deck ||
        nearby.some(
          (r) => closest([px, pz], [r])?.gap < roadWidth(r[4]) / 2 + 0.25,
        )
      )
        continue;
      const level = stream.height({ x: px, z: pz });
      if (!Number.isFinite(level)) continue;
      const dy = level - base;
      steel(shoulder, dy + 1.35, setback, 0.075, 3.0, 0.075);
      sign("limit", shoulder, dy + 2.42, setback + 0.07, 1.14);
      places.push([px, pz]);
    }
    for (const mesh of batches.values()) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
  return (focus, origin, seconds = rules.time()) => {
    if (
      stream.revision() !== revision ||
      Math.hypot(cx - focus.x, cz - focus.z) > 45
    ) {
      revision = stream.revision();
      rebuild(focus);
    }
    root.position.set(cx - origin.x, -origin.y, cz - origin.z);
    let changed = false;
    const on = [0xff3024, 0xffb313, 0x26ff81],
      off = [0x481d20, 0x393222, 0x17372d];
    for (const head of heads) {
      const active =
        indication(head.a, seconds) === ["red", "amber", "green"][head.i];
      if (head.lit === active) continue;
      head.lit = active;
      lenses.setColorAt(
        head.index,
        color.set((active ? on : off)[head.i]).multiplyScalar(active ? 2.8 : 1),
      );
      changed = true;
    }
    if (changed) lenses.instanceColor.needsUpdate = true;
    return heads.length / 3;
  };
}
