import { closest } from "./routes.js";
import { roadWidth } from "./terrain.js";

// A path crossing a street suggests a crosswalk, not proof of its paint.
// Require a continuous surface path on both sides of the centreline. Many
// ways end at the centre, with the other half recorded as a separate line.
export function streetCrossings(paths, roads) {
  if (!paths?.length) return [];
  const key = ([x, z]) => Math.round(x * 2) + "," + Math.round(z * 2);
  const links = new Map(),
    walks = [];
  for (const [a, b] of paths) {
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (d < 0.1) continue;
    const dx = (b[0] - a[0]) / d,
      dz = (b[1] - a[1]) / d;
    walks.push({ a, b, d, dx, dz });
    for (const [p, sign] of [
      [a, 1],
      [b, -1],
    ]) {
      const id = key(p);
      if (!links.has(id)) links.set(id, []);
      links.get(id).push([dx * sign, dz * sign, d]);
    }
  }
  function extension(p, dx, dz) {
    let best = 0;
    for (const [u, v, d] of links.get(key(p)) ?? []) {
      const along = u * dx + v * dz;
      if (along > 0.72) best = Math.max(best, along * d);
    }
    return best;
  }
  const candidates = [];
  for (const [a, b, , layer, p] of roads) {
    if (
      layer ||
      p.deck ||
      p.tunnel ||
      p.ramp ||
      p.unpaved ||
      ["motorway", "trunk", "service"].includes(p.kind)
    )
      continue;
    const x = b[0] - a[0],
      z = b[1] - a[1],
      length = Math.hypot(x, z);
    const radius = roadWidth(p) / 2;
    for (const walk of walks) {
      const { dx, dz, d } = walk;
      const det = x * dz - z * dx;
      const across = Math.abs(det) / length;
      if (across < 0.66) continue;
      const u = walk.a[0] - a[0],
        v = walk.a[1] - a[1];
      const t = (u * dz - v * dx) / det,
        s = (u * z - v * x) / det;
      if (t < 0 || t > 1 || s < -0.05 || s > d + 0.05) continue;
      const reach = (radius * 0.8) / across;
      if (
        s + extension(walk.a, -dx, -dz) < reach ||
        d - s + extension(walk.b, dx, dz) < reach
      )
        continue;
      candidates.push({
        point: [a[0] + t * x, a[1] + t * z, dx, dz],
        across,
        radius,
      });
    }
  }
  const result = [];
  candidates.sort((a, b) => b.across - a.across);
  const ground = roads.filter((r) => !r[4]?.deck && !r[4]?.tunnel && !r[3]);
  for (const { point, radius, across } of candidates) {
    const [x, z, dx, dz] = point;
    if (result.some((p) => Math.hypot(p[0] - x, p[1] - z) < 5.5)) continue;
    // Across a skewed intersection the other kerb may be further away
    // than half a standard lane. Stop at the actual edge in each direction.
    function extent(sign) {
      let d = radius / across;
      for (; d < 20; d += 0.4) {
        const test = [x + dx * d * sign, z + dz * d * sign];
        if (!ground.some((r) => closest(test, [r])?.gap < roadWidth(r[4]) / 2))
          return d;
      }
    }
    const before = extent(-1),
      after = extent(1);
    if (before && after) result.push([...point, before, after]);
  }
  return result;
}
