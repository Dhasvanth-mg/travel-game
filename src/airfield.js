import { away, project } from "./projection.js";

// State College Regional. Distances are metres from the southwest threshold.
// Positive offsets are to the right when travelling toward runway 24.
const start = project(-77.85719991, 40.84446727);
const end = project(-77.8379631, 40.85557746);
export const angle = Math.atan2(end[1] - start[1], end[0] - start[0]);
const dx = Math.cos(angle),
  dz = Math.sin(angle);
export const length = 6701 * 0.3048;
export const at = (d, v) => [
  start[0] + d * dx - v * dz,
  start[1] + d * dz + v * dx,
];
export const local = (x, z) => [
  (x - start[0]) * dx + (z - start[1]) * dz,
  (z - start[1]) * dx - (x - start[0]) * dz,
];
export function nearField(x, z) {
  if (away || Math.abs(x - start[0]) > 1200 || Math.abs(z - start[1]) > 2700)
    return false;
  const [d, v] = local(x, z);
  return d > -360 && d < length + 360 && v > -760 && v < 500;
}
export function onField(x, z) {
  if (!nearField(x, z)) return false;
  const [d, v] = local(x, z);
  return d >= -65 && d < length + 65 && v < 101 && v > -394;
}
export function fieldHeight(ground) {
  return (x, z) => {
    const [d, v] = local(x, z);
    const f = Math.min(
      1,
      Math.max(0, -d - 32, d - length - 32, -v - 370, v - 74) / 180,
    );
    if (f >= 1) return ground(x, z);
    const t = f * f * (3 - 2 * f);
    const h = (1231 - (39 * d) / length) * 0.3048 - 347.941887;
    return t ? ground(x, z) * t + h * (1 - t) : h;
  };
}
export function siteArrival(x, z) {
  if (!onField(x, z)) return null;
  const [d, v] = local(x, z);
  if (Math.abs(v) < 48)
    return {
      heading: Math.atan2(-dx, -dz) + (d > length / 2 ? Math.PI : 0),
      label: "Runway " + (d > length / 2 ? "24" : "06"),
    };
  const [a, b] = at(892, -219);
  return {
    heading: Math.atan2(x - a, z - b),
    label: "State College Regional · Apron",
  };
}
export function sce() {
  const lines = [];
  function add(d, v, u, w, kind = "taxiway", ref = "A", width = 16) {
    lines.push({ a: at(d, v), b: at(u, w), kind, ref, width });
  }
  add(0, 0, length, 0, "runway", "06/24", 45.72);
  add(30, -124, length - 30, -124);
  for (const [i, d] of [31, 200, 560, 1100, 1538, 1823, length - 31].entries())
    add(d, 0, d, -124, "taxiway", "A" + (i + 1));
  for (const d of [495, 808, 1010, 1100, 1440, 1580, 1795])
    add(d, -124, d, d < 1050 ? -250 : -313, "taxiway");
  add(788, -212, 1072, -212, "apron", "Terminal", 96);
  add(460, -240, 530, -240, "apron", "Cargo", 48);
  add(1048, -339, 1850, -339, "apron", "Hangars", 72);
  return lines;
}
export function airways(x, z, geo) {
  const nearby = nearField(x + 50, z + 50);
  return (nearby ? sce() : (geo?.airways ?? [])).filter(
    ({ a, b, width }) =>
      Math.min(a[0], b[0]) < x + 110 + width &&
      Math.max(a[0], b[0]) > x - 10 - width &&
      Math.min(a[1], b[1]) < z + 110 + width &&
      Math.max(a[1], b[1]) > z - 10 - width,
  );
}
export function alongStrip(x, z, lines) {
  const near = ({ a, b, width }) => {
    const u = b[0] - a[0],
      v = b[1] - a[1],
      t = Math.max(
        0,
        Math.min(1, ((x - a[0]) * u + (z - a[1]) * v) / (u * u + v * v)),
      );
    return Math.hypot(x - a[0] - t * u, z - a[1] - t * v) < width / 2 + 3;
  };
  return lines.find((r) => r.kind === "runway" && near(r)) ?? lines.find(near);
}
export function drawStrips(ctx, lines, line) {
  for (const kind of ["apron", "taxiway", "runway"]) {
    for (const r of lines) {
      if (kind !== r.kind) continue;
      ctx.beginPath();
      line([r.a, r.b]);
      ctx.lineWidth = r.width;
      ctx.strokeStyle = kind === "runway" ? "#616d76" : "#495b5a";
      ctx.stroke();
      if (kind === "apron") continue;
      ctx.lineWidth = kind === "runway" ? 1.25 : 0.72;
      ctx.strokeStyle = kind === "runway" ? "#f6f1dd" : "#edc86a";
      ctx.stroke();
    }
  }
}

export function paintAirfield(ctx, x, z, lines) {
  if (!lines.length) return;
  const localSite = nearField(x + 50, z + 50);
  const rect = (u, v, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(u, v, w, h);
  };
  const white = "#eeeade",
    yellow = "#ecc353";
  for (const pass of ["apron", "taxiway", "mark", "runway"]) {
    for (const { a, b, width: w, kind, ref } of lines) {
      if (pass === "mark" ? kind !== "taxiway" : kind !== pass) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      ctx.save();
      ctx.translate(a[0] - x, a[1] - z);
      ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
      if (pass === "apron") {
        rect(0, -w / 2, len, w, "#949391");
        for (let i = 0; i < len; i += 6) rect(i, -w / 2, 0.09, w, "#5554539e");
        for (let i = 0; i < w; i += 6)
          rect(0, i - w / 2, len, 0.09, "#5554539e");
        if (localSite && ref === "Terminal") {
          rect(1, 20, len - 2, 0.28, yellow);
          rect(0, -41, len, 0.32, "#d85734");
          for (const station of [54, 111, 169, 229]) {
            rect(station, -20, 0.3, 40, yellow);
            rect(station - 3, -20, 6, 0.27, yellow);
            for (const s of [-1, 1])
              rect(station + s * 22, -40, 0.16, 49, white);
          }
        }
      } else if (pass === "taxiway") {
        rect(-0.45, -w / 2, len + 0.9, w, "#555759");
        for (const s of [-1, 1]) rect(0, s * (w / 2 - 0.32), len, 0.13, yellow);
      } else if (pass === "mark") {
        rect(0, -0.13, len, 0.26, yellow);
        if (localSite && /^A\d/.test(ref)) {
          for (let i = 0; i < 4; i++) {
            if (i < 2)
              for (let j = 0; j < w; j += 2)
                rect(51 + 0.55 * i, j - w / 2, 0.3, 1, yellow);
            else rect(51 + 0.55 * i, -w / 2, 0.3, w, yellow);
          }
        }
      } else {
        rect(-0.35, -w / 2, len + 0.7, w, "#48494c");
        for (const s of [-1, 1]) {
          rect(0, (w / 2 - 1.05) * s, len, 0.43, white);
          for (let j = 0; j < 8; j++)
            rect(0, s * (2.9 + j * 0.24), len, 0.18, "#14151919");
        }
        const first = localSite ? 111 : 0;
        for (let i = first; i < len - first; i += 60)
          rect(i, -0.36, Math.min(30, len - first - i), 0.72, white);
        if (localSite)
          for (const side of [0, 1]) {
            ctx.save();
            if (side) {
              ctx.translate(len, 0);
              ctx.rotate(Math.PI);
            }
            rect(2, -w / 2, 1.5, w, white);
            for (const s of [-1, 1]) {
              for (let j = 0; j < 6; j++)
                rect(6, s * (2.45 + j * 3.25) - 0.86, 30, 1.72, white);
              for (const d of [150, 450, 600]) {
                for (let j = 0; j < (d === 150 ? 3 : 2); j++)
                  rect(d, s * (9.4 + j * 2.7) - 0.85, 22, 1.7, white);
              }
              rect(298, s * 11.2 - 3, 44, 6, white);
            }
            ctx.translate(65, 0);
            ctx.rotate(Math.PI / 2);
            ctx.scale(0.58, 1);
            ctx.font = "900 26px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = white;
            ctx.fillText(side ? "24" : "6", 0, 0);
            ctx.restore();
          }
      }
      ctx.restore();
    }
  }
}
