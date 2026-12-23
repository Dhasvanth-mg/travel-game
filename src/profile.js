import { roadWidth } from "./terrain.js";

// Gives every road a height: level on the ground, raised over what it bridges,
// sunk where it passes through a short tunnel. The terrain is then fitted to
// the roads, and whatever ends up clear of the terrain is built as a deck.
export const CLEARANCE = 5.8;
const DIP = 5.6,
  LONG_TUNNEL = 220,
  PIECE = 20,
  CELL = 32,
  // Steepest approach, and the much gentler sag allowed along a bridge.
  RAMP = 0.085,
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
  function node(x, z) {
    for (const n of index.near(x, z))
      if (Math.hypot(n.x - x, n.z - z) < 1.2) return n;
    const n = point(x, z);
    index.add(n, x, z, x, z);
    return n;
  }
  for (const road of roads) {
    const [[x, z], [u, v], name, layer = 0, profile = {}] = road;
    // Parking ramps and station decks are too tangled to drive.
    if (profile.kind === "service" && (profile.bridge || profile.tunnel))
      continue;
    const length = Math.hypot(u - x, v - z);
    const count = Math.max(1, Math.ceil(length / PIECE));
    let a = node(x, z);
    const end = node(u, v);
    const pair = a.id < end.id ? a.id + "-" + end.id : end.id + "-" + a.id;
    if (a === end || seen.has(pair)) continue;
    seen.add(pair);
    for (let k = 1; k <= count; k++) {
      const t = k / count;
      const b = k === count ? end : point(x + (u - x) * t, z + (v - z) * t);
      const piece = {
        a,
        b,
        name,
        layer: profile.bridge ? Math.max(1, layer) : layer,
        profile,
        length: Math.hypot(b.x - a.x, b.z - a.z),
        width: roadWidth(profile),
        bridge: !!profile.bridge,
        tunnel: !!profile.tunnel,
      };
      pieces.push(piece);
      a.links.push(piece);
      b.links.push(piece);
      a = b;
    }
  }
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

  // Even out the longitudinal profile of roads on the ground.
  for (let pass = 0; pass < 3; pass++) {
    const next = nodes.map((n) => {
      const around = n.links
        .filter((p) => !p.bridge)
        .map((p) => other(p, n).base);
      if (around.length < 2) return n.base;
      return (n.base + around.reduce((a, b) => a + b, 0) / around.length) / 2;
    });
    nodes.forEach((n, i) => (n.base = next[i]));
  }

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
        const weight = 1 / Math.max(0.1, distance.get(n) ?? 1e9) ** 2;
        sum += height * weight;
        total += weight;
      }
      n.base = sum / total;
    }
  }

  // Short tunnels become cuttings, so the road above them spans the gap.
  const low = [];
  for (const p of pieces)
    if (p.tunnel) low.push([p.a, DIP], [p.b, DIP]);
  // Cuttings shallow out before they reach a bridge.
  const banks = new Map(
    pieces.filter((p) => p.bridge).flatMap((p) => [
      [p.a, 0],
      [p.b, 0],
    ]),
  );
  const depth = ceilings(banks);
  spread(
    low,
    "down",
    (p) => (p.bridge ? null : p.tunnel ? 0 : RAMP),
    (n) => depth.get(n) ?? Infinity,
  );

  // Lift bridges over what crosses beneath them, lowest layer first.
  const index = cells(CELL);
  for (const p of pieces)
    index.add(
      p,
      Math.min(p.a.x, p.b.x),
      Math.min(p.a.z, p.b.z),
      Math.max(p.a.x, p.b.x),
      Math.max(p.a.z, p.b.z),
    );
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

  // Terrain follows the roads lying on it.
  const ground = cells(CELL);
  for (const p of pieces) {
    p.h = [height(p.a), height(p.b)];
    p.raised = [p.a, p.b].some((n) => n.up > 0.3 || n.down > 0.3);
    if (!p.bridge)
      ground.add(
        p,
        Math.min(p.a.x, p.b.x),
        Math.min(p.a.z, p.b.z),
        Math.max(p.a.x, p.b.x),
        Math.max(p.a.z, p.b.z),
      );
  }
  function terrain(x, z) {
    const near = [];
    let stacked = false;
    for (const p of ground.near(x, z)) {
      const dx = p.b.x - p.a.x,
        dz = p.b.z - p.a.z;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((x - p.a.x) * dx + (z - p.a.z) * dz) / (dx * dx + dz * dz || 1),
        ),
      );
      const d = Math.hypot(x - p.a.x - dx * t, z - p.a.z - dz * t);
      // Wide enough that every grid square under the road is flattened.
      const inner = p.width / 2 + 11;
      if (d >= inner + 12) continue;
      near.push({ d, inner, h: p.h[0] + (p.h[1] - p.h[0]) * t, p });
      if (d < inner && p.raised) stacked = true;
    }
    const natural = dem(x, z);
    if (!near.length) return natural;
    let group = near.filter((n) => n.d < n.inner);
    if (!group.length) group = near;
    else if (stacked) {
      // Where one road passes over another the ground belongs to the lower.
      const floor = Math.min(...group.map((n) => n.h));
      group = group.filter((n) => n.h < floor + 2);
    }
    let sum = 0,
      total = 0,
      edge = Infinity;
    for (const n of group) {
      const weight = 1 / (n.d ** 3 + 1);
      sum += n.h * weight;
      total += weight;
      edge = Math.min(edge, n.d - n.inner);
    }
    const hold = 1 - smooth(edge / 12);
    return natural + (sum / total - natural) * hold;
  }

  const out = pieces.map((p) => {
    const deck =
      p.bridge ||
      [0, 0.5, 1].some(
        (t) =>
          p.h[0] +
            (p.h[1] - p.h[0]) * t -
            terrain(
              p.a.x + (p.b.x - p.a.x) * t,
              p.a.z + (p.b.z - p.a.z) * t,
            ) >
          0.45,
      );
    return [
      [p.a.x, p.a.z],
      [p.b.x, p.b.z],
      p.name,
      p.layer,
      { ...p.profile, h: p.h, deck },
    ];
  });
  return { roads: out, terrain };
}
