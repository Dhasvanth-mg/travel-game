// Coordinates in this module are ground-plane [x, z] in metres.
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = ([a, b], t) => [
  a[0] + t * (b[0] - a[0]),
  a[1] + t * (b[1] - a[1]),
];
const clamp = (t) => Math.max(0, Math.min(1, t));
export function closest(point, roads) {
  let best = null;
  for (const segment of roads) {
    const [a, b] = segment,
      dx = b[0] - a[0],
      dz = b[1] - a[1];
    const len2 = dx * dx + dz * dz;
    if (len2 < 0.0001) continue;
    const t = clamp(((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / len2);
    const position = along(segment, t),
      gap = distance(position, point);
    if (!best || gap < best.gap) best = { segment, position, gap, t };
  }
  return best;
}
// Clip to the owning tile so a distant segment never extends across unloaded land.
export function clipRoad(road, x, z, size) {
  const [a, b, name, level] = road;
  let start = 0,
    end = 1;
  for (const [axis, min] of [
    [0, x],
    [1, z],
  ]) {
    const delta = b[axis] - a[axis];
    if (!delta) {
      if (a[axis] < min || a[axis] > min + size) return null;
      continue;
    }
    const p = (min - a[axis]) / delta,
      q = (min + size - a[axis]) / delta;
    start = Math.max(start, Math.min(p, q));
    end = Math.min(end, Math.max(p, q));
    if (start >= end) return null;
  }
  return [along(road, start), along(road, end), name, level ?? 0];
}
function crossing([a, b], [c, d]) {
  const ux = b[0] - a[0],
    uz = b[1] - a[1],
    vx = d[0] - c[0],
    vz = d[1] - c[1];
  const det = ux * vz - uz * vx;
  if (Math.abs(det) < 1e-7) return null;
  const dx = c[0] - a[0],
    dz = c[1] - a[1];
  const t = (dx * vz - dz * vx) / det,
    u = (dx * uz - dz * ux) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

export function network(roads) {
  const cuts = roads.map(() => [0, 1]);
  for (let i = 0; i < roads.length; i++) {
    for (let j = 0; j < i; j++) {
      if (roads[i][3] !== roads[j][3]) continue;
      const split = crossing(roads[i], roads[j]);
      if (split) {
        cuts[i].push(split[0]);
        cuts[j].push(split[1]);
      }
    }
  }
  const nodes = new Map(),
    edges = [];
  function vertex(p, level) {
    const key =
      Math.round(p[0] * 10) + "," + Math.round(p[1] * 10) + "/" + level;
    if (!nodes.has(key)) nodes.set(key, { p, links: new Map() });
    return nodes.get(key);
  }
  for (const [i, road] of roads.entries()) {
    const parts = cuts[i].sort((a, b) => a - b);
    for (let k = 1; k < parts.length; k++) {
      const a = vertex(along(road, parts[k - 1]), road[3]),
        b = vertex(along(road, parts[k]), road[3]);
      if (a === b || a.links.has(b)) continue;
      const length = distance(a.p, b.p);
      a.links.set(b, length);
      b.links.set(a, length);
      edges.push([a.p, b.p, road[2], road[3], a, b]);
    }
  }
  // The rendered network lacks turn restrictions. Use undirected paths for game guidance.
  return function path(start, finish) {
    const src = closest(start, edges),
      end = closest(finish, edges);
    if (!src || src.gap > 12 || end.gap > 12) return null;
    const first = src.position,
      last = end.position;
    if (src.segment === end.segment)
      return { points: [first, last], length: distance(first, last) };
    const pending = new Set(),
      dist = new Map(),
      prev = new Map();
    function relax(node, d, parent) {
      if ((dist.get(node) ?? Infinity) <= d) return;
      dist.set(node, d);
      pending.add(node);
      prev.set(node, parent);
    }
    for (const n of src.segment.slice(4)) relax(n, distance(n.p, first), null);
    let best = Infinity,
      tail;
    while (pending.size) {
      let next;
      for (const candidate of pending)
        if (!next || dist.get(candidate) < dist.get(next)) next = candidate;
      pending.delete(next);
      const cost = dist.get(next);
      if (cost >= best) break;
      if (next === end.segment[4] || next === end.segment[5]) {
        const total = cost + distance(next.p, last);
        if (total < best) {
          best = total;
          tail = next;
        }
      }
      for (const [node, length] of next.links) relax(node, cost + length, next);
    }
    if (!tail) return null;
    const points = [last];
    for (let n = tail; n; n = prev.get(n)) points.push(n.p);
    return { points: [first, ...points.reverse()], length: best };
  };
}
