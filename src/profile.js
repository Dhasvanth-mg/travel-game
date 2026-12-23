import { roundBend, roadPaint } from "./curves.js";
import { roadWidth } from "./terrain.js";

// Gives every road a height: level on the ground, raised over what it bridges,
// sunk where it passes through a short tunnel. The terrain is then fitted to
// the roads, and whatever ends up clear of the terrain is built as a deck.
export const CLEARANCE = 5.8;
const DIP = 5.6,
  LONG_TUNNEL = 220,
  PIECE = 12,
  CELL = 32,
  // Steepest approach, and the much gentler sag allowed along a bridge.
  RAMP = 0.073,
  STEEPEST = 0.13,
  SPAN = 0.015;

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function cells(size) {
  const map = new Map();
  const key = (i, j) => i + "," + j;
  return {
    add(item, x0, z0, x1, z1) {
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++)
        for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
          const k = key(i, j);
          if (!map.has(k)) map.set(k, []);
          map.get(k).push(item);
        }
    },
    near(x, z, reach = 1) {
      const i = Math.floor(x / size),
        j = Math.floor(z / size),
        found = new Set();
      for (let a = -reach; a <= reach; a++)
        for (let b = -reach; b <= reach; b++)
          for (const item of map.get(key(i + a, j + b)) ?? []) found.add(item);
      return found;
    },
  };
}

// Break roads into short pieces. Only mapped points join roads together: the
// points added in between must not, or roads crossing at different levels would
// be wired into one junction.
function graph(roads) {
  const nodes = [],
    pieces = [],
    seen = new Set(),
    index = cells(2);
  function point(x, z) {
    const n = { id: nodes.length, x, z, links: [], up: 0, down: 0 };
    nodes.push(n);
    return n;
  }
  function node(x, z, profile, layer) {
    for (const n of index.near(x, z)) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d >= 0.7) continue;
      // Quantized vector tiles can put a tunnel and flyover almost on
      // top of one another. Never weld those two decks into a single ramp.
      if (
        n.links.some(
          (p) =>
            (p.bridge && profile.tunnel) ||
            (p.tunnel && profile.bridge) ||
            (p.layer !== layer && d > 0.08),
        )
      )
        continue;
      return n;
    }
    const n = point(x, z);
    index.add(n, x, z, x, z);
    return n;
  }
  const original = [];
  for (const road of roads) {
    const [[x, z], [u, v], name, layer = 0, profile = {}] = road;
    // Single-lane service bridges can be the only way across a river.
    if (profile.kind === "service" && profile.tunnel) continue;
    const a = node(x, z, profile, layer);
    const end = node(u, v, profile, layer);
    const pair = a.id < end.id ? a.id + "-" + end.id : end.id + "-" + a.id;
    if (a === end || seen.has(pair)) continue;
    seen.add(pair);
    const way = {
      a,
      b: end,
      name,
      layer: profile.bridge ? Math.max(1, layer) : layer,
      profile,
      length: Math.hypot(end.x - a.x, end.z - a.z),
      width: roadWidth(profile),
      bridge: !!profile.bridge,
      tunnel: !!profile.tunnel,
    };
    original.push(way);
    a.links.push(way);
    end.links.push(way);
  }
  const mapped = nodes.length;
  for (let i = 0; i < mapped; i++) roundBend(nodes[i], point);
  for (const n of nodes) n.links = [];
  for (const way of original) {
    const start = way.a.bends?.get(way) ?? [way.a];
    const finish = way.b.bends?.get(way) ?? [way.b];
    function link(a, b, radius) {
      const piece = {
        ...way,
        a,
        b,
        length: Math.hypot(b.x - a.x, b.z - a.z),
        radius,
      };
      pieces.push(piece);
      a.links.push(piece);
      b.links.push(piece);
    }
    for (let i = start.length - 1; i > 0; i--)
      link(start[i], start[i - 1], way.a.radius);
    const from = start[0],
      end = finish[0];
    const count = Math.ceil(Math.hypot(end.x - from.x, end.z - from.z) / PIECE);
    let a = from;
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const b =
        i === count
          ? end
          : point(from.x + (end.x - from.x) * t, from.z + (end.z - from.z) * t);
      link(a, b);
      a = b;
    }
    for (let i = 1; i < finish.length; i++)
      link(finish[i - 1], finish[i], way.b.radius);
  }
  // Drop the original sharp vertices now replaced by tangent arcs.
  let kept = 0;
  for (const n of nodes)
    if (n.links.length) {
      nodes[kept] = n;
      n.id = kept++;
    }
  nodes.length = kept;
  return { nodes, pieces };
}
const other = (piece, node) => (piece.a === node ? piece.b : piece.a);

// Connected runs of pieces that all satisfy `wanted`.
function runs(pieces, wanted) {
  const done = new Set(),
    found = [];
  for (const start of pieces) {
    if (done.has(start) || !wanted(start)) continue;
    const run = [start];
    done.add(start);
    for (let i = 0; i < run.length; i++)
      for (const node of [run[i].a, run[i].b])
        for (const next of node.links)
          if (!done.has(next) && wanted(next)) {
            done.add(next);
            run.push(next);
          }
    found.push(run);
  }
  return found;
}

// How high each road near a locked point may rise without becoming a wall.
function ceilings(locked) {
  const cap = new Map(locked),
    queue = [...locked.keys()];
  while (queue.length) {
    const node = queue.pop();
    for (const piece of node.links) {
      const next = other(piece, node),
        limit = cap.get(node) + STEEPEST * piece.length;
      if (limit < CLEARANCE && limit < (cap.get(next) ?? Infinity) - 0.02) {
        cap.set(next, limit);
        queue.push(next);
      }
    }
  }
  return cap;
}

// Spread a height change along connected roads, losing height with distance.
function spread(sources, field, rate, most = () => Infinity) {
  const queue = [...sources];
  for (const [node, value] of sources)
    node[field] = Math.max(node[field], value);
  while (queue.length) {
    const [node, value] = queue.pop();
    if (value < node[field] - 1e-6) continue;
    for (const piece of node.links) {
      const cost = rate(piece);
      if (cost === null) continue;
      const next = other(piece, node),
        passed = Math.min(node[field] - cost * piece.length, most(next));
      if (passed > next[field] + 0.02) {
        next[field] = passed;
        queue.push([next, passed]);
      }
    }
  }
}

function crossing(p, q) {
  const ux = p.b.x - p.a.x,
    uz = p.b.z - p.a.z,
    vx = q.b.x - q.a.x,
    vz = q.b.z - q.a.z;
  const det = ux * vz - uz * vx;
  if (Math.abs(det) < 1e-6) return null;
  const dx = q.a.x - p.a.x,
    dz = q.a.z - p.a.z;
  const t = (dx * vz - dz * vx) / det,
    u = (dx * uz - dz * ux) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}

// Grade limits are expressed as rise over horizontal run. Allow real hills
// on local streets while keeping high-speed routes and ramps gentler.
function maxGrade(p) {
  if (p.bridge || p.profile.ramp) return 0.085;
  switch (p.profile.kind) {
    case "motorway":
    case "trunk":
      return 0.085;
    case "primary":
    case "secondary":
      return 0.115;
    default:
      return 0.145;
  }
}

// Smooth by distance. An extra map vertex 1 m from a junction should not
// pull a point on a steady grade halfway towards a neighbour 12 m away.
function fair(nodes, field, passes, keep) {
  const heights = new Float64Array(nodes.length);
  for (let pass = 0; pass < passes; pass++) {
    for (const n of nodes) {
      let sum = 0,
        weights = 0,
        count = 0;
      for (const p of n.links) {
        if (field === "base" && p.bridge) continue;
        const w = 1 / p.length;
        sum += other(p, n)[field] * w;
        weights += w;
        count++;
      }
      heights[n.id] =
        count < 2 || keep?.has(n)
          ? n[field]
          : n[field] * 0.35 + (0.65 * sum) / weights;
    }
    for (const n of nodes) n[field] = heights[n.id];
  }
}

// Project onto the allowable grades in both directions. The upper and lower
// envelopes each obey every link's grade, so their average does too. This
// spreads the correction between a peak and a dip without tilting a flat road.
function gradeLimits(nodes, field) {
  for (const n of nodes) {
    n.low = n.high = n[field];
    n.queued = true;
  }
  const queue = nodes.slice();
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    n.queued = false;
    for (const p of n.links) propagate(other(p, n), maxGrade(p) * p.length);
    for (const [next, cost] of n.adjacent ?? []) {
      if (
        field === "base" ||
        Math.abs(n.up - n.down - next.up + next.down) < 0.75
      )
        propagate(next, cost);
    }

    function propagate(next, cost) {
      if (next.low <= n.low + cost && next.high >= n.high - cost) return;
      next.low = Math.min(next.low, n.low + cost);
      next.high = Math.max(next.high, n.high - cost);
      if (!next.queued) {
        queue.push(next);
        next.queued = true;
      }
    }
  }
  for (const n of nodes) n[field] = (n.low + n.high) * 0.5;
}

export function elevate(roads, dem) {
  const { nodes, pieces: all } = graph(roads);
  // Long tunnels run far underground and are left out of the game. So are
  // ones that lead nowhere here, which are long ones cut off by the map edge.
  for (const run of runs(all, (p) => p.tunnel)) {
    const ends = run.flatMap((p) => [p.a, p.b]);
    if (
      run.reduce((sum, p) => sum + p.length, 0) > LONG_TUNNEL ||
      ends.some((n) => n.links.length === 1)
    )
      for (const p of run) p.dropped = true;
  }
  for (const n of nodes) {
    n.links = n.links.filter((p) => !p.dropped);
    n.base = dem(n.x, n.z);
  }
  const pieces = all.filter((p) => !p.dropped);

  fair(nodes, "base", 5);

  // A bridge runs from bank to bank, ignoring whatever lies beneath.
  for (const run of runs(pieces, (p) => p.bridge)) {
    const members = new Set(run.flatMap((p) => [p.a, p.b]));
    const ends = [...members].filter((n) => n.links.some((p) => !p.bridge));
    if (!ends.length) continue;
    const reach = ends.map((end) => {
      const distance = new Map([[end, 0]]),
        queue = [end];
      while (queue.length) {
        const n = queue.shift();
        for (const p of n.links) {
          if (!p.bridge) continue;
          const m = other(p, n),
            d = distance.get(n) + p.length;
          if (d < (distance.get(m) ?? Infinity)) {
            distance.set(m, d);
            queue.push(m);
          }
        }
      }
      return [end.base, distance];
    });
    for (const n of members) {
      if (ends.includes(n)) continue;
      let sum = 0,
        total = 0;
      for (const [height, distance] of reach) {
        const weight = 1 / Math.max(0.1, distance.get(n) ?? 1e9);
        sum += height * weight;
        total += weight;
      }
      n.base = sum / total;
    }
  }

  // Nearby unconnected ground roads share terrain, even where a driveway
  // stops just short of a street. Fit their elevations together without
  // inventing a turn in the routing graph. Spans are independent.
  const bed = cells(14);
  for (const n of nodes) {
    if (!n.links.some((p) => !p.bridge)) continue;
    for (const m of bed.near(n.x, n.z)) {
      const d = Math.hypot(n.x - m.x, n.z - m.z);
      if (d >= 14) continue;
      const cost = 0.12 * d;
      (n.adjacent ??= []).push([m, cost]);
      (m.adjacent ??= []).push([n, cost]);
    }
    bed.add(n, n.x, n.z, n.x, n.z);
  }
  gradeLimits(nodes, "base");

  const index = cells(CELL);
  for (const p of pieces)
    index.add(
      p,
      Math.min(p.a.x, p.b.x),
      Math.min(p.a.z, p.b.z),
      Math.max(p.a.x, p.b.x),
      Math.max(p.a.z, p.b.z),
    );
  const fixed = new Set();
  // A canopy, building passage or a tunnel under an existing bridge does
  // not require excavating a second 5.6 m cut. Lower only actual crossings
  // with an unraised road and taper back to grade between distant crossings.
  const low = [];
  for (const p of pieces) {
    if (!p.tunnel) continue;
    for (const q of index.near((p.a.x + p.b.x) / 2, (p.a.z + p.b.z) / 2)) {
      if (
        q.bridge ||
        q.tunnel ||
        q.layer < p.layer ||
        q.a === p.a ||
        q.a === p.b ||
        q.b === p.a ||
        q.b === p.b ||
        !crossing(p, q)
      )
        continue;
      low.push([p.a, DIP], [p.b, DIP]);
      for (const n of [p.a, p.b, q.a, q.b]) fixed.add(n);
      break;
    }
  }
  // Cuttings shallow out before they reach a bridge.
  const banks = new Map(
    pieces
      .filter((p) => p.bridge)
      .flatMap((p) => [
        [p.a, 0],
        [p.b, 0],
      ]),
  );
  const depth = ceilings(banks);
  spread(
    low,
    "down",
    (p) => (p.bridge ? null : p.tunnel ? SPAN : RAMP),
    (n) => depth.get(n) ?? Infinity,
  );

  // Lift bridges over what crosses beneath them, lowest layer first.
  const height = (n) => n.base + n.up - n.down;
  const layers = [
    ...new Set(pieces.filter((p) => p.bridge).map((p) => p.layer)),
  ].sort((a, b) => a - b);
  for (const layer of layers) {
    const lifts = [],
      locked = new Map();
    for (const over of pieces) {
      if (!over.bridge || over.layer !== layer) continue;
      for (const under of index.near(
        (over.a.x + over.b.x) / 2,
        (over.a.z + over.b.z) / 2,
      )) {
        if (under.bridge && under.layer >= layer) continue;
        if ([under.a, under.b].some((n) => n === over.a || n === over.b))
          continue;
        const hit = crossing(over, under);
        if (!hit) continue;
        const [t, u] = hit,
          a = height(under.a),
          deck = over.a.base + (over.b.base - over.a.base) * t;
        const need = a + (height(under.b) - a) * u + CLEARANCE - deck;
        if (need > 0) {
          lifts.push([over.a, need], [over.b, need]);
          for (const n of [over.a, over.b, under.a, under.b]) fixed.add(n);
          // What runs underneath must not be carried up with the bridge.
          for (const n of [under.a, under.b]) locked.set(n, n.up);
        }
      }
    }
    const cap = ceilings(locked);
    spread(
      lifts,
      "up",
      (p) => (p.tunnel ? null : p.bridge ? SPAN : RAMP),
      (n) =>
        n.links.some((p) => p.bridge && p.layer === layer)
          ? Infinity
          : (cap.get(n) ?? Infinity),
    );
  }

  // Ease the crest and toe of each approach, protecting the separation
  // at the actual crossing. Bound the final slope including the underlying
  // hill, not just the amount added or cut out for a ramp.
  for (const n of nodes) n.h = height(n);
  gradeLimits(nodes, "h");
  fair(nodes, "h", 4, fixed);
  gradeLimits(nodes, "h");

  // Separate overlapping surfaces before fitting the mesh. Classifying
  // individual terrain vertices by the lowest road in a large radius used to
  // punch holes in neighbouring lanes as soon as a ramp came into range.
  for (const p of pieces) {
    p.h = [p.a.h, p.b.h];
    p.shifted = [p.a, p.b].some((n) => n.up > 0.3 || n.down > 0.3);
    p.dx = (p.b.x - p.a.x) / p.length;
    p.dz = (p.b.z - p.a.z) / p.length;
    p.grade = (p.b.h - p.a.h) / p.length;
  }
  function spansLowerRoad(p) {
    for (const q of index.near((p.a.x + p.b.x) / 2, (p.a.z + p.b.z) / 2)) {
      if (q === p || q.bridge || !(q.shifted || p.shifted)) continue;
      const reach = (q.width + p.width) * 0.5 + 3.5;
      for (let k = 0; k < 3; k++) {
        const u = k * p.length * 0.5,
          x = p.a.x + p.dx * u - q.a.x,
          z = p.a.z + p.dz * u - q.a.z;
        const v = Math.max(0, Math.min(q.length, x * q.dx + z * q.dz));
        if (p.a.h + p.grade * u - q.a.h - q.grade * v < 1.25) continue;
        const ax = x - q.dx * v,
          az = z - q.dz * v;
        if (ax * ax + az * az < reach * reach) return true;
      }
    }
    return false;
  }
  for (const p of pieces) p.deck = p.bridge || spansLowerRoad(p);

  function terrain(x, z) {
    let sum = 0,
      total = 0,
      edge = Infinity;
    const natural = dem(x, z);
    let ceiling = Infinity;
    for (const p of index.near(x, z)) {
      const a = x - p.a.x,
        b = z - p.a.z;
      const along = a * p.dx + b * p.dz;
      const u = Math.max(0, Math.min(p.length, along));
      const dx = a - p.dx * u,
        dz = b - p.dz * u;
      const d2 = dx * dx + dz * dz;
      if (d2 > 26 * 26) continue;
      const margin = Math.sqrt(d2) - p.width * 0.5;
      if (margin >= 16) continue;
      // Continue the tangent a few metres across each joint. Clamping the
      // height at every short segment makes a staircase on a steady slope.
      const h = p.a.h + (u + Math.max(-5, Math.min(5, along - u))) * p.grade;
      if (p.deck) {
        if (margin < 8)
          ceiling = Math.min(ceiling, h + Math.max(0, margin - 2) ** 2 * 0.7);
        continue;
      }
      const weight = (1 - smooth((margin - 4) / 12)) / (1 + (d2 * d2) / 81);
      sum += h * weight;
      total += weight;
      edge = Math.min(edge, margin);
    }
    const h =
      total > 0
        ? natural + (sum / total - natural) * (1 - smooth((edge - 4) / 12))
        : natural;
    return Math.min(h, ceiling);
  }

  roadPaint(pieces);
  const out = pieces.map((p) => {
    const deck = p.deck;
    return [
      [p.a.x, p.a.z],
      [p.b.x, p.b.z],
      p.name,
      p.layer,
      { ...p.profile, h: p.h, deck, paint: p.paint, radius: p.radius },
    ];
  });
  return { roads: out, terrain };
}
