import { paintAirfield } from "./airfield.js";
import { closest } from "./routes.js";
import { away } from "./projection.js";
import * as C from "cannon-es";
import * as T from "three";
import terrain from "../data/terrain.json" with { type: "json" };
const field = new C.Heightfield(terrain.grid, { elementSize: 10 });

export function elevation(x, z) {
  if (away) return 0;
  const edge = field.getHeightAt(
    600 + Math.max(-600, Math.min(x, 600)),
    600 - Math.max(-600, Math.min(z, 600)),
    true,
  );
  // Past the surveyed square the ground stays level with its edge.
  return edge;
}
export const size = 100;
export const divisions = 20;
export function installGround(world, x, z, heights) {
  const stride = heights ? Math.sqrt(heights.length / 3) : 11;
  const step = size / (stride - 1);
  const grid = Array.from({ length: stride }, (_, i) =>
    Array.from({ length: stride }, (_, j) =>
      heights
        ? heights[((stride - 1 - j) * stride + i) * 3 + 1]
        : elevation(x + i * step, z + size - j * step),
    ),
  );
  const body = new C.Body({
    material: world.defaultMaterial,
    shape: new C.Heightfield(grid, { elementSize: step }),
    position: new C.Vec3(x, 0, z + size),
  });
  body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(body);
  return body;
}
export function ground(x, z, sample = elevation, count = 10) {
  const mesh = new T.PlaneGeometry(size, size, count, count)
    .rotateX(-Math.PI / 2)
    .translate(size / 2, 0, size / 2);
  const { position, normal } = mesh.attributes;
  const indices = [],
    stride = count + 1,
    step = size / count;
  // Reuse adjacent samples for central differences. Only the outer rim
  // needs extra terrain queries, even with twice as many cells per side.
  const padded = stride + 2,
    heights = new Float64Array(padded * padded);
  for (let j = 0; j < padded; j++)
    for (let i = 0; i < padded; i++)
      heights[j * padded + i] = sample(x + (i - 1) * step, z + (j - 1) * step);
  const n = new T.Vector3();
  for (let j = 0; j < stride; j++)
    for (let i = 0; i < stride; i++) {
      const k = j * stride + i,
        h = (j + 1) * padded + i + 1;
      position.setY(k, heights[h]);
      n.set(
        heights[h - 1] - heights[h + 1],
        2 * step,
        heights[h - padded] - heights[h + padded],
      ).normalize();
      normal.setXYZ(k, n.x, n.y, n.z);
      // Use the same diagonal as Cannon's rotated height field.
      if (i < count && j < count)
        indices.push(k, k + stride, k + stride + 1, k, k + stride + 1, k + 1);
    }
  mesh.setIndex(indices);
  return mesh;
}
// Kerb to kerb, in metres: [two-way, one-way].
const nominalWidth = {
  service: [6, 5],
  living_street: [7, 6],
  minor: [9, 7],
  residential: [9, 7],
  unclassified: [8.5, 7],
  tertiary: [11, 8.5],
  secondary: [12.5, 9.5],
  primary: [14, 11],
  trunk: [15, 11.5],
  motorway: [16, 12.5],
};
export function roadWidth(profile = {}) {
  // Measured: the gap between the buildings either side.
  if (profile.width) return profile.width;
  if (profile.lanes)
    return Math.min(19, Math.max(5, profile.lanes * 3.5 + 1.6));
  const [both, one] = nominalWidth[profile.kind] ?? [9, 7];
  if (profile.ramp) return 7.5;
  return profile.oneway ? one : both;
}
// Painted lanes across the whole width.
export function laneCount(profile = {}) {
  const width = roadWidth(profile);
  if (profile.lanes) return Math.min(5, profile.lanes);
  if (width < 6.5) return 1;
  return profile.oneway
    ? Math.max(2, Math.floor((width - 1) / 3.4))
    : 2 * Math.max(1, Math.floor((width - 1) / 6));
}
// Regional default where vector streets have no paint tags. Match deck
// and ground paint on both sides of a bridge.
export function yellowCentre(lat, lon) {
  return lon >= -170 && lon <= -34 && lat >= -56 && lat <= 73;
}
export function pavement(
  segments,
  left,
  top,
  crossings = [],
  resolution = 1024,
  yellow = true,
  controls = [],
  airways = [],
) {
  const canvas = new OffscreenCanvas(resolution, resolution);
  const ctx = canvas.getContext("2d");
  ctx.scale(resolution / size, resolution / size);
  const paths = new Map(),
    dirt = new Map(),
    roads = [];
  function within(x, z, pad) {
    return (
      x >= left - pad &&
      x <= left + size + pad &&
      z >= top - pad &&
      z <= top + size + pad
    );
  }
  for (const road of segments) {
    const [[x, z], [u, v], , , profile] = road;
    if (
      Math.max(x, u) < left - 12 ||
      Math.min(x, u) > left + size + 12 ||
      Math.max(z, v) < top - 12 ||
      Math.min(z, v) > top + size + 12
    )
      continue;
    const width = roadWidth(profile);
    const len = Math.hypot(u - x, v - z);
    if (len < 0.02) continue;
    roads.push(road);
    const batch = profile?.unpaved ? dirt : paths;
    if (!batch.has(width)) batch.set(width, new Path2D());
    const path = batch.get(width);
    path.moveTo(x - left, z - top);
    path.lineTo(u - left, v - top);
  }
  ctx.lineCap = "round";
  function surface(extra, color, batch = paths) {
    ctx.strokeStyle = color;
    for (const [width, path] of batch) {
      ctx.lineWidth = width + extra;
      ctx.stroke(path);
    }
  }
  surface(1.1, "#84735b99", dirt);
  surface(0, "#99866a", dirt);
  surface(4, "#787870");
  surface(3.8, "#b1aca0");
  // Wider concrete frontage and curb parking observed on West College Avenue.
  function strip(x1, x2, z1, z2, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x1 - left, z1 - top, x2 - x1, z2 - z1);
  }
  if (!away && left >= -100 && left <= 0 && top >= -100 && top <= 0) {
    strip(-12.1, -3, -81, 42, "#a69f94");
    strip(-6.25, -3.4, -80, 41, "#5e6060");
    strip(-6.46, -6.25, -80, 41, "#dbd1bb");
    strip(3.6, 6.3, -80, 41, "#aba9a0");
    for (let z = -80; z <= 41; z += 2) {
      strip(-11.9, -6.46, z, z + 0.065, "#605e58");
      strip(4, 6.25, z, z + 0.065, "#60605b");
    }
    for (const x of [-9.1, -7.2, 5.7]) strip(x, x + 0.07, -80, 41, "#797569");
    for (let z = -73; z < 38; z += 6.6) {
      strip(-6, -5.45, z, z + 0.135, "#dcdaca");
      strip(-4.3, -3.65, z, z + 0.135, "#dcdaca");
    }
  }
  surface(0.49, "#c5beb0");
  surface(0.26, "#303335");
  surface(0, "#595a5b");
  ctx.lineCap = "butt";
  for (const [a, b, , , profile] of roads) {
    const width = roadWidth(profile);
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz);
    const {
      distance = 0,
      sign = 1,
      start = 0,
      end: gap = 0,
      joinA = 0,
      joinB = 0,
    } = profile?.paint ?? {};
    const end = len - gap;
    if (end <= start) continue;
    ctx.save();
    ctx.translate(a[0] - left, a[1] - top);
    ctx.rotate(Math.atan2(dz, dx));
    function mark(offset, color, thickness = 0.16, dashed = false) {
      const from = start + (start === 0 ? joinA * offset : 0);
      const to = end + (gap === 0 ? joinB * offset : 0);
      if (to <= from) return;
      const ratio = (to - from) / (end - start);
      ctx.setLineDash(dashed ? [3.05 * ratio, 6.1 * ratio] : []);
      ctx.lineDashOffset =
        (((sign > 0 ? distance : 3.05 - distance) + start) % 9.15) * ratio;
      ctx.lineWidth = thickness;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(from, offset);
      ctx.lineTo(to, offset);
      ctx.stroke();
    }
    const lanes = laneCount(profile);
    const span = (width - 1) / lanes;
    for (let i = 0; i < lanes; i++) {
      for (const side of [-1, 1]) {
        const track = span * (i + 0.5 - lanes / 2) + side * 0.81;
        mark(track, "#1f1c2116", 0.65);
        mark(track, "#24232b10", 0.34);
      }
    }
    if (profile?.unpaved) {
      ctx.restore();
      continue;
    }
    for (const side of [-1, 1]) {
      mark(side * (width / 2 - 0.14), "#2e2c3040", 0.28);
      mark(side * (width / 2 + 0.13), "#f4eed927", 0.14);
    }
    if (width >= 6) {
      const middle = !profile?.oneway && width >= 7 && lanes % 2 === 0;
      if (middle && yellow) {
        mark(-0.14, "#dba744", 0.13);
        mark(0.14, "#dba744", 0.13);
      } else if (middle) mark(0, "#ebe8d9", 0.145, lanes === 2);
      for (let i = 1; i < lanes; i++)
        if (!middle || i !== lanes / 2)
          mark(span * (i - lanes / 2), "#ebe8d9", 0.145, true);
      for (const sign of [-1, 1])
        mark(sign * (width / 2 - 0.32), "#d3d0c2", 0.115);
    }
    // Space utility covers and gratings by distance along the road.
    // Even the longest ground pieces are shorter than the spacing.
    if (end - start > 1 && profile?.kind !== "motorway") {
      const station = (period, phase) =>
        start +
        (((((phase - distance) * sign - start) % period) + period) % period);
      // Reassure drivers of the travel direction on long one-way blocks.
      const arrow = station(68, 22);
      if (
        profile?.oneway &&
        !profile.radius &&
        !profile.ramp &&
        arrow > start + 1.6 &&
        arrow < end - 1.6 &&
        span > 2.45
      ) {
        ctx.fillStyle = "#e4e2cfda";
        for (let i = 0; i < lanes; i++) {
          const y = span * (i + 0.5 - lanes / 2);
          ctx.beginPath();
          for (const [u, v] of [
            [-1.55, -0.12],
            [0.26, -0.12],
            [0.04, -0.5],
            [1.5, 0],
            [0.04, 0.5],
            [0.26, 0.12],
            [-1.55, 0.12],
          ])
            ctx.lineTo(arrow + u, y + v);
          ctx.closePath();
          ctx.fill();
        }
      }
      const cover = station(57, 6.2);
      if (cover > start + 0.45 && cover < end - 0.45) {
        ctx.setLineDash([]);
        ctx.fillStyle = "#3b3c3c";
        ctx.beginPath();
        ctx.arc(cover, sign * 0.2 * width, 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#777470";
        ctx.lineWidth = 0.066;
        ctx.stroke();
      }
      for (let t = station(22, 9); t < end - 1; t += 22) {
        ctx.fillStyle = "#272726";
        ctx.fillRect(t, width / 2 - 0.32, 0.72, 0.27);
        ctx.fillStyle = "#615f5c";
        for (let i = 0; i < 5; i++)
          ctx.fillRect(t + 0.12 * i, width / 2 - 0.32, 0.05, 0.27);
      }
    }
    ctx.restore();
  }
  for (const point of crossings) {
    const [x, z, dx, dz, before, after] = point;
    if (!within(x, z, 22)) continue;
    const hit = before ? null : closest([x, z], roads);
    if (!before && (!hit || hit.gap > 1.2)) continue;
    const [a, b, , , profile] = hit?.segment ?? [];
    const start = before ?? roadWidth(profile) / 2;
    const end = after ?? start;
    const [u, v] = hit?.position ?? point;
    ctx.save();
    ctx.translate(u - left, v - top);
    ctx.rotate(
      before ? Math.atan2(-dx, dz) : Math.atan2(b[1] - a[1], b[0] - a[0]),
    );
    ctx.fillStyle = "#595a5b";
    ctx.fillRect(-1.83, -start, 3.66, start + end);
    ctx.fillStyle = "#e6e3d6";
    for (let i = -start + 0.24; i < end - 0.35; i += 0.84)
      ctx.fillRect(-1.5, i, 3, 0.4);
    for (const sign of [-1, 1])
      ctx.fillRect(sign * 1.6, -start, 0.12, start + end);
    ctx.restore();
  }
  for (const a of controls) {
    if (a.type === "priority") continue;
    const x = a.x - a.back * a.dx,
      z = a.z - a.back * a.dz;
    if (!within(x, z, 15)) continue;
    const span = a.width / 2 - 0.25;
    const from = a.oneway || a.side < 0 ? -span : 0.1;
    const to = a.oneway || a.side > 0 ? span : -0.1;
    ctx.save();
    ctx.translate(x - left, z - top);
    ctx.rotate(Math.atan2(a.dz, a.dx));
    ctx.fillStyle = "#ece9dc";
    if (a.type === "yield") {
      for (let i = from + 0.3; i <= to - 0.2; i += 0.7) {
        ctx.beginPath();
        ctx.moveTo(0, i - 0.23);
        ctx.lineTo(0, i + 0.23);
        ctx.lineTo(-0.65, i);
        ctx.fill();
      }
    } else ctx.fillRect(-0.28, from, 0.35, to - from);
    ctx.restore();
  }
  paintAirfield(ctx, left, top, airways);
  return canvas.transferToImageBitmap();
}
