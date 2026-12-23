import {
  conflict,
  indication,
  mustWait,
  roadLimit,
  toLine,
} from "./controls.js";
import { closest } from "./routes.js";
import { roadWidth } from "./terrain.js";
import { coords } from "./projection.js";

export function roadRules(stream) {
  let revision = -1,
    seconds = 0,
    total = 0,
    controls = [],
    roads = [],
    byNode = new Map(),
    next = null;
  let limit = null,
    warning = "",
    until = 0,
    over = 0,
    wrong = 0,
    stationary = 0;
  let lastPoint = null,
    lat = 0,
    lon = 0,
    counts = {};
  const player = { arrival: null };
  let previousWalk = Infinity,
    walkPenalty = 0;
  const phase = (a) => indication(a, seconds);
  function step(dt) {
    seconds += dt;
    if (revision === stream.revision()) return;
    revision = stream.revision();
    const tiles = stream.maps();
    roads = tiles.flatMap((t) => t.roads);
    controls = tiles.flatMap((t) => t.controls ?? []);
    byNode = new Map();
    for (const a of controls) {
      if (!byNode.has(a.key)) byNode.set(a.key, []);
      byNode.get(a.key).push(a);
    }
  }
  function driver(car, legs, dt, others) {
    let stop = Infinity,
      active = null;
    for (const { at, edge } of legs) {
      const options = byNode.get(edge.end);
      if (!options) continue;
      const a = options.find(
        (a) =>
          edge.dx * a.dx + edge.dz * a.dz > 0.965 &&
          Math.abs(edge.y1 - a.y) < 1.8,
      );
      if (!a) continue;
      const gap = at + edge.length - a.back - 2.15;
      if (gap < -0.05) continue;
      active = a.id;
      if (mustWait(car, a, gap, seconds, dt, others)) {
        stop = gap;
        break;
      }
      if (gap < 18) break;
    }
    if (active !== car.stopping) {
      car.stopping = null;
      car.arrival = null;
      car.still = 0;
    }
    if (active !== car.committed) car.committed = null;
    return stop;
  }
  function violation(text) {
    total++;
    counts[text] = (counts[text] ?? 0) + 1;
    warning = text;
    until = seconds + 4;
  }
  function observe(p, forward, speed, dt, others) {
    if (!lastPoint || Math.hypot(p.x - lastPoint.x, p.z - lastPoint.z) > 500) {
      [lon, lat] = coords(p.x, p.z);
      lastPoint = { x: p.x, z: p.z };
    }
    let best = Infinity;
    limit = null;
    let against = false;
    for (const r of roads) {
      const [a, b, , , profile] = r;
      if (
        Math.min(a[0], b[0]) > p.x + 12 ||
        Math.max(a[0], b[0]) < p.x - 12 ||
        Math.min(a[1], b[1]) > p.z + 12 ||
        Math.max(a[1], b[1]) < p.z - 12
      )
        continue;
      const hit = closest([p.x, p.z], [r]);
      if (!hit || hit.gap > roadWidth(profile) / 2 + 0.6) continue;
      const h = profile?.h;
      if (h && Math.abs(p.y - 0.7 - h[0] - (h[1] - h[0]) * hit.t) > 2.2)
        continue;
      const dx = b[0] - a[0],
        dz = b[1] - a[1];
      const dot = (forward.x * dx + forward.z * dz) / Math.hypot(dx, dz);
      const score = hit.gap + 3 * (1 - Math.abs(dot));
      if (score >= best) continue;
      best = score;
      limit = roadLimit(profile, lat, lon);
      against = profile?.oneway && dot < -0.66;
    }
    let ahead = Infinity;
    for (const o of others) {
      if (!o.walker || Math.abs((o.y ?? p.y) - p.y) > 2.5) continue;
      const dx = o.x - p.x,
        dz = o.z - p.z;
      const along = dx * forward.x + dz * forward.z - 2.15;
      const across = dx * forward.z - dz * forward.x;
      if (along > -3 && along < 30 && Math.abs(across) < 2.2)
        ahead = Math.min(ahead, along);
    }
    if (
      previousWalk >= 0 &&
      previousWalk < 6 &&
      ahead < 0 &&
      speed > 3 &&
      seconds >= walkPenalty
    ) {
      violation("Pedestrian priority");
      walkPenalty = seconds + 3;
    }
    previousWalk = ahead;
    const check = (old, active, threshold, label) => {
      if (!active) return 0;
      if (old < threshold && old + dt >= threshold) violation(label);
      return old + dt;
    };
    wrong = check(wrong, against && speed > 5, 1, "Wrong way");
    over = check(over, limit && speed > limit.kph + 3, 2, "Speeding");

    // Only count a line crossing after approaching it. Loading a save,
    // reversing away from a light or spawning inside a junction is exempt.
    if (next) {
      const { a, d } = next;
      const current = toLine(a, p);
      if (current >= 0 && current < 4 && speed < 1) {
        stationary += dt;
        if (a.type === "stop")
          player.arrival ??= { key: a.key, time: seconds, id: 0 };
      } else if (stationary < 0.8) {
        stationary = 0;
        player.arrival = null;
      }
      if (
        d >= 0 &&
        current < 0 &&
        d - current < 9 &&
        forward.x * a.dx + forward.z * a.dz > 0.6
      ) {
        const state = phase(a);
        if (state === "red") violation("Red light");
        else if (state === "stop" && stationary < 0.8)
          violation("Rolling stop");
        else if (
          (state === "stop" || state === "yield") &&
          conflict(
            a,
            others.filter((o) => !o.walker),
            player,
          )
        )
          violation("Failed to yield");
      }
    }
    let chosen = null;
    for (const a of controls) {
      if (a.type === "priority" || Math.abs(a.y - p.y) > 14) continue;
      const d = toLine(a, p);
      if (d < 0 || d > 100 || d >= (chosen?.d ?? Infinity)) continue;
      const cross = (p.z - a.z) * a.dx - (p.x - a.x) * a.dz;
      if (
        Math.abs(cross) > a.width / 2 + 1.5 ||
        forward.x * a.dx + forward.z * a.dz < 0.83
      )
        continue;
      if (Math.abs(p.y - 0.7 - a.y) > 2.1 + 0.145 * (d + a.back)) continue;
      chosen = { a, d };
    }
    if (next?.a.id !== chosen?.a.id) {
      stationary = 0;
      player.arrival = null;
    }
    next = chosen;
    const state = next ? phase(next.a) : "";
    const waiting =
      state === "yield" || (state === "stop" && stationary >= 0.8);
    const clear = waiting && !conflict(next.a, others, player);
    return {
      limit,
      total,
      warning:
        seconds < until
          ? warning
          : ahead >= 0 && ahead < 30
            ? "Yield to pedestrian"
            : wrong > 0.65
              ? "Wrong way"
              : over > 0
                ? "Slow down"
                : "",
      state,
      clear,
      held: state === "stop" && stationary >= 0.8,
      metres: next ? Math.round(next.d) : null,
      mapped: !!next?.a.mapped,
    };
  }
  function canCross(p) {
    const x = p.x + (p.dx * p.length) / 2,
      z = p.z + (p.dz * p.length) / 2;
    return !controls.some(
      (a) =>
        a.type === "signal" &&
        Math.hypot(a.x - x, a.z - z) < 19 &&
        Math.abs(p.dx * a.dx + p.dz * a.dz) < 0.67 &&
        phase(a) !== "red",
    );
  }
  return {
    step,
    observe,
    driver,
    phase,
    canCross,
    controls: () => controls,
    arrival: () => player.arrival,
    time: () => seconds,
    snapshot: () => ({ seconds, total, counts: { ...counts } }),
    restore: (s) => {
      seconds = s?.seconds ?? 0;
      total = s?.total ?? 0;
      counts = { ...s?.counts };
      player.arrival = null;
      previousWalk = Infinity;
      walkPenalty = 0;
      next = lastPoint = limit = null;
      stationary = wrong = over = until = 0;
    },
  };
}
