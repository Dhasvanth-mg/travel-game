import { sheltered } from "./pavilion.js";
import * as T from "three";

export const climates = {
  Clear: { grip: 1, wind: 1.5 },
  Rain: { grip: 0.7, wind: 5 },
  Snow: { grip: 0.43, wind: 2.2 },
  Fog: { grip: 0.5, wind: 0.5 },
};
export function conditions(saved = {}) {
  const { weather, minutes, rate } = saved;
  return {
    weather: Object.hasOwn(climates, weather)
      ? weather
      : saved.fog
        ? "Fog"
        : "Clear",
    minutes:
      Number.isFinite(minutes) && minutes >= 0 && minutes < 1440
        ? minutes
        : saved.dusk
          ? 1110
          : 660,
    rate: [1, 30, 120, 600].includes(rate) ? rate : 0,
  };
}
export function timeLabel(minutes) {
  return [Math.floor(minutes / 60), Math.floor(minutes % 60)]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
}
export function advanceClock(state, elapsed) {
  state.minutes = (state.minutes + (elapsed * state.rate) / 60) % 1440;
}

export function precipitation(scene) {
  const count = 2800;
  const group = new T.Group(),
    seed = [];
  for (let i = 0; i < count; i++)
    seed.push(
      new T.Vector3(Math.random() * 42, Math.random() * 22, Math.random() * 42),
    );
  function make(snow) {
    const g = new T.BufferGeometry();
    const a = new T.BufferAttribute(
      new Float32Array(count * (snow ? 3 : 6)),
      3,
    );
    a.setUsage(T.DynamicDrawUsage);
    g.setAttribute("position", a);
    const options = { transparent: true, depthWrite: false, fog: true };
    const mesh = snow
      ? new T.Points(
          g,
          new T.PointsMaterial({
            ...options,
            color: 0xf7faff,
            size: 0.052,
            opacity: 0.87,
          }),
        )
      : new T.LineSegments(
          g,
          new T.LineBasicMaterial({
            ...options,
            color: 0xb6d4f1,
            opacity: 0.38,
          }),
        );
    mesh.frustumCulled = false;
    group.add(mesh);
    return mesh;
  }
  const snow = make(true),
    rain = make(false);
  group.visible = false;
  scene.add(group);
  const wrap = (n, d) => n - d * Math.floor(n / d);
  let t = 0;
  return function fall(dt, weather, camera, origin, room) {
    t += dt;
    snow.visible = weather === "Snow";
    rain.visible = weather === "Rain";
    group.visible = snow.visible || rain.visible;
    if (!group.visible) return;
    const c = camera.position;
    const flake = snow.visible;
    const positions = (flake ? snow : rain).geometry.attributes.position;
    const wind = climates[weather].wind;
    for (let i = 0; i < count; i++) {
      const p = seed[i],
        sway = flake ? Math.sin(t * 1.3 + p.z) * 0.6 : 0;
      const x = wrap(p.x + wind * t + sway - origin.x - c.x, 42) + c.x - 21;
      const z = wrap(p.z + wind * t * 0.24 - origin.z - c.z, 42) + c.z - 21;
      const y = wrap(p.y - (flake ? 1.3 : 16) * t - c.y, 22) + c.y - 6;
      const inside =
        sheltered(room, x + origin.x, y, z + origin.z) ||
        (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2 < 2.5;
      const k = flake ? i : i * 2;
      positions.setXYZ(k, x, inside ? c.y - 50 : y, z);
      if (!flake)
        positions.setXYZ(
          k + 1,
          x - 0.089,
          inside ? c.y - 50 : y + 0.29,
          z - 0.021,
        );
    }
    positions.needsUpdate = true;
  };
}
