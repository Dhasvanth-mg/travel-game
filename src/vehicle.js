import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { spec } from "./drivetrain.js";

const material = (color, roughness = 0.6, metalness = 0.05) =>
  new T.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    side: T.DoubleSide,
  });
const paint = new T.MeshPhysicalMaterial({
    color: 0xe23a0a,
    roughness: 0.3,
    metalness: 0.55,
    clearcoat: 0.75,
    clearcoatRoughness: 0.06,
    side: T.DoubleSide,
  }),
  trim = material(0x181f25),
  rubber = material(0x15171b, 0.94),
  glass = material(0x1b2e3b, 0.06, 0.55),
  rim = material(0xbec6cc, 0.32, 0.44),
  graphite = material(0x41494e, 0.35, 0.2);
const lamp = (color) => new T.MeshBasicMaterial({ color });
const red = lamp(0xc12016),
  stop = lamp(0x471312),
  reverse = lamp(0x7c7777),
  front = lamp(0xfef8db),
  left = lamp(0x54290c),
  right = lamp(0x54290c);

// Sky reflections on the glossy parts only; the world keeps its own lighting.
export function reflect(texture) {
  for (const [m, strength] of [
    [paint, 0.72],
    [glass, 1.4],
    [rim, 0.9],
    [graphite, 0.4],
  ]) {
    m.envMap = texture;
    m.envMapIntensity = strength;
    m.needsUpdate = true;
  }
}

// Bake rigid details by material. The wheels and instruments remain independent.
export function assembly() {
  const batches = new Map();
  function add(g, m) {
    if (!batches.has(m)) batches.set(m, []);
    batches.get(m).push(g.index ? g.toNonIndexed() : g);
  }
  function box(m, x, y, z, w, h, d, r = 0, rx = 0, ry = 0, rz = 0) {
    const g = r
      ? new RoundedBoxGeometry(w, h, d, 2, r)
      : new T.BoxGeometry(w, h, d);
    add(g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), m);
  }
  function beam(m, a, b, width, depth = width) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const direction = end.clone().sub(start);
    const q = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 0, 1),
      direction.clone().normalize(),
    );
    add(
      new T.BoxGeometry(width, depth, direction.length())
        .applyQuaternion(q)
        .translate(...start.lerp(end, 0.5)),
      m,
    );
  }
  function panel(m, a, b, c, d) {
    const g = new T.BufferGeometry();
    g.setAttribute(
      "position",
      new T.Float32BufferAttribute([...a, ...b, ...d, ...d, ...b, ...c], 3),
    );
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1], 2),
    );
    g.computeVertexNormals();
    add(g, m);
  }
  function finish() {
    const group = new T.Group();
    for (const [m, gs] of batches) {
      const mesh = new T.Mesh(mergeGeometries(gs), m);
      mesh.castShadow = !m.isMeshBasicMaterial;
      group.add(mesh);
    }
    return group;
  }
  return { add, box, beam, panel, finish };
}

function wheel() {
  const { add, box, finish } = assembly();
  const cylinder = (m, r, depth, x) =>
    add(
      new T.CylinderGeometry(r, r, depth, 32)
        .rotateZ(Math.PI / 2)
        .translate(x, 0, 0),
      m,
    );
  cylinder(rubber, spec.radius, 0.202, 0);
  for (const s of [-1, 1]) {
    add(
      new T.TorusGeometry(0.292, 0.046, 8, 32)
        .rotateY(Math.PI / 2)
        .translate(s * 0.072, 0, 0),
      rubber,
    );
    cylinder(graphite, 0.223, 0.023, s * 0.102);
    cylinder(trim, 0.193, 0.016, s * 0.112);
    add(
      new T.TorusGeometry(0.211, 0.009, 6, 32)
        .rotateY(Math.PI / 2)
        .translate(s * 0.119, 0, 0),
      rim,
    );
    for (let n = 0; n < 5; n++) {
      const a = (n * Math.PI) / 5;
      box(rim, s * 0.123, 0, 0, 0.014, 0.396, 0.028, 0, a);
    }
    cylinder(graphite, 0.057, 0.022, s * 0.127);
    cylinder(rim, 0.022, 0.024, s * 0.13);
  }
  return finish();
}
function plate() {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 152;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f3f2da";
  ctx.fillRect(0, 0, 384, 152);
  ctx.fillStyle = "#17365a";
  ctx.fillRect(0, 0, 384, 29);
  ctx.textAlign = "center";
  ctx.font = "bold 22px sans-serif";
  ctx.fillStyle = "#fff";
  ctx.fillText("PENNSYLVANIA", 192, 23);
  ctx.fillStyle = "#142e49";
  ctx.font = "bold 85px monospace";
  ctx.fillText("TRV  01", 192, 111);
  ctx.fillStyle = "#e8a62b";
  ctx.fillRect(0, 131, 384, 21);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(0.43, 0.17),
    // Dimmed so the white plate does not bloom like a lamp.
    new T.MeshBasicMaterial({ map, color: 0xaaaaaa }),
  );
  mesh.position.set(0, -0.042, 2.129);
  return mesh;
}
export const finishes = { paint, rim, red, stop, reverse, left, right };

// A bare shell has no plate or headlight beams, for use as traffic.
export function vehicle({ bare = false } = {}) {
  const { box, beam, add, panel, finish } = assembly();
  // Cross sections of the lower shell, measured from the chassis center.

  box(paint, 0, -0.165, 0.02, 1.79, 0.29, 1.85, 0.055);
  box(trim, 0, -0.334, 0, 1.83, 0.096, 1.94, 0.03);
  box(trim, 0, -0.145, 0, 1.39, 0.275, 3.87, 0.04);
  for (const end of [-1, 1]) {
    box(paint, 0, -0.13, 1.926 * end, 1.82, 0.305, 0.37, 0.078);
    box(trim, 0, -0.305, 1.928 * end, 1.82, 0.11, 0.37, 0.034);
  }
  // Sloped hood and shoulder panels.
  panel(
    paint,
    [-0.804, 0.24, -2.03],
    [0.804, 0.24, -2.03],
    [0.818, 0.36, -0.91],
    [-0.818, 0.36, -0.91],
  );
  // Raised centre, fender creases and shut lines, following the hood's slope.
  const slope = -Math.atan2(0.12, 1.12);
  box(paint, 0, 0.297, -1.46, 0.62, 0.034, 1.04, 0.015, slope);
  for (const s of [-1, 1]) {
    box(paint, s * 0.56, 0.307, -1.47, 0.055, 0.024, 1.1, 0.01, slope);
    box(trim, s * 0.71, 0.303, -1.47, 0.012, 0.006, 1.12, 0, slope);
    box(trim, s * 0.17, 0.326, -1.24, 0.11, 0.008, 0.2, 0, slope);
  }
  panel(
    paint,
    [-0.842, 0.37, 1.799],
    [0.842, 0.37, 1.799],
    [0.855, 0.256, 2.028],
    [-0.855, 0.256, 2.028],
  );
  box(trim, 0, 0.876, 0.454, 1.46, 0.088, 1.52, 0.044);
  box(paint, 0, 0.872, 0.46, 1.478, 0.046, 1.53, 0.02);
  box(trim, 0, 0.916, 0.53, 1.186, 0.022, 1.19, 0.01);
  for (const s of [-1, 1]) {
    const X = (v) => s * v;
    box(paint, X(0.84), 0.265, 0.462, 0.15, 0.144, 2.85, 0.058);
    panel(
      paint,
      [X(0.904), 0.23, -1.96],
      [X(0.804), 0.24, -2.03],
      [X(0.818), 0.36, -0.91],
      [X(0.904), 0.3, -0.91],
    );
    beam(
      paint,
      [X(0.608), 0.249, -1.977],
      [X(0.682), 0.366, -0.91],
      0.026,
      0.015,
    );
    beam(
      paint,
      [X(0.824), 0.325, -0.955],
      [X(0.692), 0.877, -0.29],
      0.083,
      0.07,
    );
    beam(trim, [X(0.856), 0.355, 1.81], [X(0.69), 0.871, 1.183], 0.165, 0.123);
    beam(trim, [X(0.842), 0.315, 0.471], [X(0.724), 0.857, 0.476], 0.06, 0.095);
    beam(
      trim,
      [X(0.844), 0.341, -0.907],
      [X(0.856), 0.341, 1.806],
      0.055,
      0.046,
    );
    beam(rim, [X(0.869), 0.332, -0.8], [X(0.87), 0.332, 1.473], 0.012, 0.014);
    box(trim, X(0.897), 0.407, -0.642, 0.204, 0.038, 0.066, 0.014);
    box(trim, X(1.002), 0.44, -0.622, 0.173, 0.105, 0.228, 0.043);
    box(paint, X(1.007), 0.458, -0.648, 0.179, 0.067, 0.194, 0.028);
    box(rim, X(1.003), 0.434, -0.505, 0.13, 0.063, 0.01);
    for (const z of [0.301, 1.21])
      box(trim, X(0.923), 0.18, z, 0.022, 0.032, 0.18, 0.008);
    for (const z of [-0.827, 0.45, 0.904])
      box(graphite, X(0.899), -0.131, z, 0.006, 0.348, 0.008);
    // Raised lips follow the four wheel openings.
    for (const z of [-1.34, 1.34]) {
      for (let j = 0; j < 12; j++) {
        const edge = (n, r) => [
          X(0.938),
          -0.328 + r * Math.sin((n * Math.PI) / 12),
          z + r * Math.cos((n * Math.PI) / 12),
        ];
        panel(
          trim,
          edge(j, 0.391),
          edge(j, 0.449),
          edge(j + 1, 0.449),
          edge(j + 1, 0.391),
        );
        panel(
          trim,
          edge(j, 0.391),
          edge(j + 1, 0.391),
          [X(0.69), ...edge(j + 1, 0.391).slice(1)],
          [X(0.69), ...edge(j, 0.391).slice(1)],
        );
        panel(
          paint,
          edge(j, 0.449),
          [X(0.916), 0.175, edge(j, 0.449)[2]],
          [X(0.916), 0.175, edge(j + 1, 0.449)[2]],
          edge(j + 1, 0.449),
        );
      }
    }
    box(trim, X(0.599), 0.129, -2.044, 0.508, 0.149, 0.07, 0.025);
    box(front, X(0.599), 0.159, -2.082, 0.432, 0.032, 0.017, 0.007);
    box(front, X(0.778), 0.124, -2.082, 0.035, 0.096, 0.019);
    box(trim, X(0.705), -0.137, -2.096, 0.232, 0.141, 0.044, 0.019);
    box(graphite, X(0.714), -0.126, -2.121, 0.165, 0.018, 0.012);
    const indicator = s < 0 ? left : right;
    box(indicator, X(0.69), 0.088, -2.091, 0.19, 0.046, 0.02, 0.006);
    box(indicator, X(0.733), 0.168, 2.103, 0.2, 0.048, 0.02, 0.006);
    // Tail lamps, reverse strips and exhausts.
    box(red, X(0.63), 0.211, 2.089, 0.426, 0.044, 0.018, 0.007);
    box(red, X(0.79), 0.163, 2.089, 0.078, 0.11, 0.018, 0.007);
    box(red, X(0.675), 0.122, 2.089, 0.292, 0.022, 0.018);
    box(reverse, X(0.549), 0.159, 2.09, 0.142, 0.022, 0.015);
    box(stop, X(0.675), -0.164, 2.114, 0.23, 0.031, 0.018, 0.006);
    add(
      new T.CylinderGeometry(0.061, 0.061, 0.16, 18)
        .rotateX(Math.PI / 2)
        .translate(X(0.634), -0.299, 2.065),
      rim,
    );
    add(
      new T.CylinderGeometry(0.047, 0.047, 0.016, 18)
        .rotateX(Math.PI / 2)
        .translate(X(0.634), -0.299, 2.149),
      trim,
    );
  }
  box(trim, 0, 0.107, -2.032, 0.765, 0.154, 0.092, 0.039);
  box(trim, 0, -0.152, -2.097, 1.045, 0.186, 0.036, 0.016);
  for (let i = -1; i <= 1; i++)
    box(graphite, 0, -0.152 + i * 0.043, -2.117, 0.981, 0.009, 0.01);
  box(trim, 0, 0.167, 2.048, 1.758, 0.204, 0.076, 0.032);
  box(rim, 0, 0.17, 2.091, 0.115, 0.049, 0.015, 0.007);
  box(trim, 0, -0.039, 2.11, 0.497, 0.207, 0.033, 0.013);
  box(graphite, 0, -0.296, 2.097, 1.168, 0.128, 0.07, 0.019);
  for (let i = -3; i <= 3; i++)
    box(trim, i * 0.143, -0.302, 2.132, 0.023, 0.13, 0.06, 0.01);
  box(trim, 0, 0.863, 1.266, 1.553, 0.066, 0.294, 0.025);
  box(stop, 0, 0.846, 1.417, 0.641, 0.024, 0.013);
  box(trim, 0, 0.366, 1.803, 1.427, 0.042, 0.044, 0.014);
  beam(trim, [0.1, 0.381, 1.803], [-0.386, 0.434, 1.732], 0.018, 0.027);
  const body = finish();
  if (!bare) body.add(plate());
  const panes = assembly();
  panes.box(paint, 0, 0.128, 0, 1.85, 0.314, 4.12, 0.105);
  panes.panel(
    glass,
    [-0.821, 0.334, -0.97],
    [0.821, 0.334, -0.97],
    [0.706, 0.854, -0.264],
    [-0.706, 0.854, -0.264],
  );
  panes.panel(
    glass,
    [-0.853, 0.351, 1.82],
    [0.853, 0.351, 1.82],
    [0.72, 0.851, 1.17],
    [-0.72, 0.851, 1.17],
  );
  for (const s of [-1, 1])
    panes.panel(
      glass,
      [s * 0.841, 0.321, -0.939],
      [s * 0.841, 0.321, 1.81],
      [s * 0.716, 0.854, 1.19],
      [s * 0.716, 0.854, -0.285],
    );
  const windows = panes.finish();
  body.add(windows);
  const tire = wheel();
  const wheels = [tire, tire.clone(), tire.clone(), tire.clone()];
  const beams = (bare ? [] : [-0.6, 0.6]).map((side) => {
    const spot = new T.SpotLight(0xfff0cf, 0, 70, 0.52, 0.65, 1.05);
    spot.position.set(side, 0.15, -2.1);
    spot.target.position.set(side * 1.4, -0.9, -14);
    body.add(spot, spot.target);
    return spot;
  });
  function lights(braking, reversing, dark, broken = [], blink = 0) {
    for (const side of [-1, 1]) {
      const lit = blink === 2 || blink === side;
      (side < 0 ? left : right).color
        .set(lit ? 0xff941c : 0x54290c)
        .multiplyScalar(lit ? 4 : 1);
    }
    beams.forEach((spot, i) => (spot.intensity = dark && !broken[i] ? 230 : 0));
    // Values above one are what the bloom pass picks up.
    red.color.set(braking ? 0xff4230 : 0xbb221c);
    red.color.multiplyScalar(braking ? 4 : dark ? 2.4 : 1);
    stop.color.set(braking ? 0xff3429 : 0x601611);
    stop.color.multiplyScalar(braking ? 4 : 1);
    reverse.color.set(reversing ? 0xfffbea : 0x736f71);
    front.color.set(0xfef8db).multiplyScalar(dark ? 5 : 1);
  }
  return { body, windows, wheels, lights };
}
