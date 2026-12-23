// Simulated rules for the loaded street network. A mapped node tells us
// a control exists. Its timing and the location of the stop line are estimates.
import { roadWidth } from "./terrain.js";
import { keepsLeft } from "./flow.js";

const rank = {
  motorway: 6,
  trunk: 5,
  primary: 4,
  secondary: 3,
  tertiary: 2,
  minor: 1,
  residential: 1,
  unclassified: 1,
};
export function roadLimit(p = {}, lat = 0, lon = 0) {
  const mph =
    !!p.mph ||
    (lat >= 24 && lat <= 49 && lon >= -125 && lon <= -66.8) ||
    (lat >= 50 && lat < 59 && lon >= -6 && lon < 1.8);
  const type = p.ramp ? 2 : (rank[p.kind] ?? 0);
  const value =
    p.mph ??
    (mph ? [10, 20, 25, 30, 35, 45, 60] : [15, 30, 40, 50, 50, 70, 100])[type];
  return {
    value,
    unit: mph ? "mph" : "km/h",
    kph: value * (mph ? 1.609344 : 1),
    mapped: !!p.mph,
  };
}
export const nodeKey = (x, z) => Math.round(x * 10) + "," + Math.round(z * 10);
const dot = (a, b) => a.dx * b.dx + a.dz * b.dz;
const slot = 18; // 13 seconds green, 3 amber, then a two-second clearance.
export function indication(approach, seconds) {
  if (approach.type !== "signal") return approach.type;
  const cycle = slot * approach.phases;
  const t =
    (((seconds + approach.offset - approach.group * slot) % cycle) + cycle) %
    cycle;
  return t < 13 ? "green" : t < 16 ? "amber" : "red";
}

export function controlPlan(roads, markers, crossings, lat, lon) {
  const nodes = new Map(),
    result = [];
  const side = keepsLeft(lat, lon) ? -1 : 1;
  for (const [a, b, name, , p] of roads) {
    if (!p || p.tunnel || p.deck || p.kind === "motorway") continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.05) continue;
    for (const i of [0, 1]) {
      const [x, z] = i ? b : a,
        key = nodeKey(x, z);
      if (!nodes.has(key)) nodes.set(key, { x, z, key, arms: [] });
      const dx = ((b[0] - a[0]) / length) * (i ? 1 : -1),
        dz = ((b[1] - a[1]) / length) * (i ? 1 : -1);
      const arms = nodes.get(key).arms;
      if (arms.some((s) => dx * s.dx + dz * s.dz > 0.996)) continue;
      arms.push({
        dx,
        dz,
        name,
        width: roadWidth(p),
        y: p.h?.[i] ?? 0,
        allowed: !!i || !p.oneway,
        profile: p,
        rank: rank[p.kind] ?? 0,
      });
    }
  }
  for (const { x, z, key, arms } of nodes.values()) {
    if (arms.length < 3) continue;
    const incoming = arms.filter((a) => a.allowed);
    if (incoming.length === 0) continue;
    const mapped = markers.find(
      ([u, v]) => Math.hypot(u - x, v - z) < 1.3,
    )?.[2];
    incoming.sort((a, b) => b.rank - a.rank || a.dx - b.dx || a.dz - b.dz);
    const main = incoming[0];
    // Pair opposite approaches. Unrelated skew branches get their own
    // green interval, including at intersections with more than four arms.
    const groups = [];
    for (const a of incoming) {
      let group = groups.findIndex((g) => !g.paired && dot(g, a) < -0.87);
      if (group < 0) {
        group = groups.length;
        groups.push(a);
      } else groups[group].paired = true;
      a.group = group;
    }
    const signal =
      mapped === "traffic_signals" ||
      (!mapped &&
        main.rank >= 2 &&
        groups
          .slice(1)
          .some(
            (a) =>
              a.rank >= 2 || (a.rank && main.rank >= 3 && arms.length >= 4),
          ));
    const offset = Math.abs(Math.round(3 * x + 7 * z)) % 31;
    for (const a of incoming) {
      const { dx, dz, profile, width, y } = a;
      const ahead = (u, v) => (x - u) * dx + (z - v) * dz;
      const lateral = (u, v) => (v - z) * dx - (u - x) * dz;
      const stop = markers.find(
        ([u, v, tag]) =>
          tag === "stop" &&
          ahead(u, v) > 1.3 &&
          ahead(u, v) < 17 &&
          Math.abs(lateral(u, v)) < 1.2,
      );
      const cross = arms.filter((b) => Math.abs(dot(a, b)) < 0.87);
      if (!cross.length && !mapped && !profile.ramp && !stop) continue;
      const priority = Math.max(...arms.map((b) => b.rank));
      let type;
      if (signal) type = "signal";
      else if (stop || mapped === "stop") type = "stop";
      else if (
        mapped === "give_way" ||
        profile.ramp ||
        (a.rank < priority && a.rank >= 2)
      )
        type = "yield";
      else if (
        a.rank < priority ||
        (priority <= 1 && arms.filter((b) => b.rank === priority).length >= 3)
      )
        type = "stop";
      else type = "priority";
      let back = Math.max(4.6, ...cross.map((b) => b.width / 2 + 1.15));
      for (const [u, v] of crossings) {
        const d = ahead(u, v);
        if (d >= back - 3 && d < 15 && Math.abs(lateral(u, v)) < 1.7)
          back = Math.max(back, d + 2.55);
      }
      if (stop) back = Math.max(back, ahead(...stop));
      const id = key + "/" + Math.round(Math.atan2(dz, dx) * 100);
      result.push({
        id,
        key,
        x,
        z,
        y,
        dx,
        dz,
        width,
        back,
        type,
        side,
        name: a.name,
        oneway: !!profile.oneway,
        limit: roadLimit(profile, lat, lon),
        group: a.group,
        phases: Math.max(groups.length, 2),
        offset,
        mapped: !!mapped || (!!stop && type === "stop"),
      });
    }
  }
  return result;
}

// The centre of a car is about 2.15 m behind its front bumper.
export const toLine = (a, p) =>
  (a.x - p.x) * a.dx + (a.z - p.z) * a.dz - a.back - 2.15;
export function conflict(a, others, self) {
  return others.some((o) => {
    if (o === self || Math.abs((o.y ?? a.y) - a.y) > 3) return false;
    const dx = a.x - o.x,
      dz = a.z - o.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 37) return false;
    const vx = o.vx ?? 0,
      vz = o.vz ?? 0;
    const speed = Math.hypot(vx, vz);
    if (o.walker) return distance < a.back + 3;
    if (distance < 4.8) return true;
    if (speed < 0.6 || Math.abs(a.dx * vx + a.dz * vz) > 0.9 * speed)
      return false;
    const t = (vx * dx + vz * dz) / (speed * speed);
    return t > 0 && t < 2.8 && Math.hypot(dx - vx * t, dz - vz * t) < 6;
  });
}

// Called per AI driver with the distance along its planned route.
export function mustWait(driver, a, distance, seconds, dt, others) {
  if (distance < -0.05 || a.type === "priority") return false;
  const state = indication(a, seconds);
  if (state === "green") return false;
  if (state === "red") return true;
  if (state === "amber") {
    if (driver.committed === a.id) return false;
    if (distance < driver.speed ** 2 / 9 + driver.speed * 0.35) {
      driver.committed = a.id;
      return false;
    }
    return true;
  }
  if (state === "stop") {
    if (driver.stopping !== a.id) {
      driver.stopping = a.id;
      driver.still = 0;
    }
    if (driver.still < 0.9) {
      driver.still =
        distance < 3.2 && driver.speed < 0.25 ? driver.still + dt : 0;
      return true;
    }
  }
  return conflict(a, others, driver);
}
