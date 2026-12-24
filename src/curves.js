// Round only unbranched bends. The tangent points and radius bound how
// far a car can deviate from the mapped way, even for a long sparse line.
export function roundBend(n, point) {
  if (n.links.length !== 2) return;
  const [p, q] = n.links;
  if (
    p.layer !== q.layer ||
    p.bridge !== q.bridge ||
    p.tunnel !== q.tunnel ||
    p.profile.kind !== q.profile.kind ||
    !!p.profile.oneway !== !!q.profile.oneway ||
    (p.profile.oneway && (p.a === n) === (q.a === n)) ||
    (p.name && q.name && p.name !== q.name)
  )
    return;
  const a = p.a === n ? p.b : p.a,
    b = q.a === n ? q.b : q.a;
  const ux = (n.x - a.x) / p.length,
    uz = (n.z - a.z) / p.length;
  const vx = (b.x - n.x) / q.length,
    vz = (b.z - n.z) / q.length;
  const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
  const angle = Math.abs(turn);
  // Leave reversals and tiny survey wobbles alone.
  if (angle < 0.12 || angle > 2.32) return;
  const width = Math.min(p.width, q.width);
  const setback = Math.min(
    0.42 * Math.min(p.length, q.length),
    16,
    Math.min(2.4, width * 0.27) / Math.tan(angle / 4),
    width * 5 * Math.tan(angle / 2),
  );
  const radius = setback / Math.tan(angle / 2);
  // Densely surveyed switchbacks can be sampled every metre. Retain
  // their shape, including short curves, but leave room for both rails
  // wherever an elevated deck has to turn.
  if (radius < (p.bridge ? width * 0.55 : 1)) return;
  const half = Math.min(
    Math.ceil((angle * 6) / Math.PI),
    Math.floor((radius * angle) / (p.bridge ? 2 : 1.12)),
  );
  if (half === 0) return;
  const side = radius * Math.sign(turn);
  const cx = n.x - setback * ux - side * uz,
    cz = n.z - setback * uz + side * ux;
  const arc = [];
  for (let i = 0; i <= 2 * half; i++) {
    const t = (turn * i) / (2 * half),
      c = Math.cos(t),
      s = Math.sin(t);
    const sample = point(
      cx + side * (uz * c + ux * s),
      cz + side * (uz * s - ux * c),
    );
    arc.push(sample);
  }
  // Each original segment keeps its own direction and metadata, sharing
  // the midpoint. This also handles reversed two-way source lines.
  n.bends = new Map([
    [p, arc.slice(0, half + 1)],
    [q, arc.slice(half).reverse()],
  ]);
  n.radius = radius;
}

// Distance along each continuous piece of pavement, including reversed
// two-way segments. A bend is not an intersection. Only break the paint at
// a real branch, even if its setback spans several short samples.
const other = (p, n) => (p.a === n ? p.b : p.a);
function next(p, n) {
  if (n.links.length !== 2) return null;
  return n.links[0] === p ? n.links[1] : n.links[0];
}

function trim(p, n) {
  if (n.links.length < 3) return 0;
  let gap = 0;
  for (const q of n.links) {
    if (Math.abs(p.dx * q.dz - p.dz * q.dx) > 0.32)
      gap = Math.max(gap, q.width / 2 + 0.8);
  }
  return gap;
}

function mitre(p, n) {
  const q = next(p, n);
  if (!q || p.deck !== q.deck) return 0;
  const dir = q.a === n ? 1 : -1;
  const dot = (q.dx * p.dx + q.dz * p.dz) * dir * (p.b === n ? 1 : -1);
  if (dot < 0.15) return 0;
  // Intersection of the two offset lane lines, expressed as a distance
  // along p per metre of lateral offset. Limit the inner edge on tight turns.
  const shift =
    ((p.b === n ? 1 : -1) * dir * (p.dz * q.dx - p.dx * q.dz)) / (1 + dot);
  const cap =
    (0.9 * Math.min(p.length, q.length)) / (Math.max(p.width, q.width) + 1.4);
  return Math.max(-cap, Math.min(cap, shift));
}

export function roadPaint(pieces) {
  function chain(first, start) {
    const list = [];
    let p = first,
      n = start,
      run = 0;
    while (p && !p.paint) {
      const end = other(p, n);
      const forward = n === p.a;
      p.paint = {
        distance: 0,
        sign: forward ? 1 : -1,
        start: 0,
        end: 0,
        joinA: mitre(p, p.a),
        joinB: mitre(p, p.b),
      };
      list.push(p);
      run += p.length;
      n = end;
      p = next(p, n);
    }
    const from = trim(first, start),
      to = trim(list.at(-1), n);
    const origin = (start.x * first.dx + start.z * first.dz) * first.paint.sign;
    let offset = 0;
    for (const part of list) {
      const paint = part.paint;
      const a = Math.max(0, from - offset),
        b = Math.max(0, to - (run - offset - part.length));
      paint.distance = origin + offset + (paint.sign < 0 ? part.length : 0);
      paint.start = paint.sign > 0 ? a : b;
      paint.end = paint.sign > 0 ? b : a;
      offset += part.length;
    }
  }
  // Start at a terminal or junction. Closed loops have neither.
  for (const p of pieces)
    if (!p.paint) {
      if (p.a.links.length !== 2) chain(p, p.a);
      else if (p.b.links.length !== 2) chain(p, p.b);
    }
  for (const p of pieces) if (!p.paint) chain(p, p.a);
}
