// Follow distances along the player's recent route. Unlike straight-line
// steering this keeps the unit on the same side of barriers and on the right
// deck after the player has left an intersection or crossed a streaming seam.
const empty = () => ({
  trail: [],
  unit: null,
  active: false,
  reason: "",
  timer: 0,
  stops: 0,
  escapes: 0,
  window: 0,
  excessive: 0,
  cool: 0,
  lost: 0,
  still: 0,
  result: "",
  resultTime: 0,
  count: 0,
});
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function along(points, d) {
  let i = 1;
  while (i < points.length - 1 && points[i].d < d) i++;
  const a = points[i - 1],
    b = points[i],
    t = Math.max(0, Math.min(1, (d - a.d) / (b.d - a.d)));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}
export function pursuit() {
  let s = empty();
  function begin(reason = "Practice chase") {
    if (s.active) return;
    Object.assign(s, {
      active: true,
      reason,
      timer: 0,
      still: 0,
      lost: 0,
      window: 0,
      excessive: 0,
      resultTime: 0,
    });
  }
  function end(result) {
    if (result === "Pulled over") s.stops++;
    if (result === "Escaped") s.escapes++;
    Object.assign(s, {
      active: false,
      unit: null,
      cool: 16,
      window: 0,
      excessive: 0,
      result,
      resultTime: 4,
    });
  }
  function update(
    dt,
    p,
    speed,
    rule,
    others = [],
    enabled = true,
    walking = false,
  ) {
    const path = s.trail;
    const prev = path.at(-1);
    const step = prev ? distance(prev, p) : 0;
    if (!walking && (!prev || step >= 0.8))
      path.push({ x: p.x, y: p.y, z: p.z, d: (prev?.d ?? 0) + step });
    const last = path.at(-1);
    const newest = last?.d ?? 0;
    const newViolations = Math.max(0, rule.total - s.count);
    s.count = rule.total;
    s.cool = Math.max(0, s.cool - dt);
    s.window = Math.max(0, s.window - dt);
    s.resultTime = Math.max(0, s.resultTime - dt);
    if (!enabled && s.active) end("Pursuit off");
    if (enabled && !walking && !s.active && !s.cool) {
      if (newViolations) {
        if (s.window || newViolations > 1) begin("Repeated violations");
        else s.window = 40;
      }
      s.excessive =
        rule.limit && speed * 3.6 >= rule.limit.kph + 25 ? s.excessive + dt : 0;
      if (s.excessive >= 3) begin("Excessive speed");
    }
    while (
      path.length > 2 &&
      path[1].d < newest - 80 &&
      (!s.unit || path[1].d < s.unit.d - 5)
    )
      path.shift();
    if (!s.active) return;
    s.timer += dt;
    if (!s.unit) {
      if (walking || (s.timer > 18 && newest - (path[0]?.d ?? 0) < 27))
        return end("Dispatch cancelled");
      if (!last || newest - path[0].d < 27) return;
      for (let gap = Math.min(43, newest - path[0].d); gap >= 22; gap -= 5) {
        const at = along(path, newest - gap);
        if (
          distance(p, at) < 18 ||
          others.some((o) => distance(at, o) < 6 && Math.abs(at.y - o.y) < 3)
        )
          continue;
        s.unit = {
          ...at,
          d: newest - gap,
          speed: Math.min(20, speed * 0.8),
          yaw: 0,
          pitch: 0,
        };
        break;
      }
      if (!s.unit) return;
    }
    const u = s.unit,
      gap = newest - u.d;
    const back = along(path, u.d - 1.6),
      front = along(path, u.d + 2.1);
    const yaw = Math.atan2(back.x - front.x, back.z - front.z);
    const dx = -Math.sin(yaw),
      dz = -Math.cos(yaw);
    const bend = along(path, u.d + Math.min(18, gap));
    const curve = Math.abs((bend.x - u.x) * dz - (bend.z - u.z) * dx);
    const max = s.timer > 24 ? 34 : 29;
    let target = Math.min(
      max,
      Math.sqrt(Math.max(0, 13 * (gap - 7))),
      Math.max(7, max / (1 + curve * 0.17)),
    );
    for (const o of others) {
      const x = o.x - u.x,
        z = o.z - u.z;
      if (
        Math.abs(o.y - u.y) > 2.7 ||
        Math.abs(x * dz - z * dx) > (o.walker ? 1.7 : 2.05)
      )
        continue;
      const ahead = x * dx + z * dz;
      if (ahead > 0 && ahead < 50)
        target = Math.min(target, Math.max(0, (ahead - 5) * 0.85));
    }
    u.speed = Math.max(
      0,
      u.speed + Math.max(-10 * dt, Math.min(5.5 * dt, target - u.speed)),
    );
    const travel = Math.min(u.speed * dt, Math.max(0, gap - 6.8));
    u.d += travel;
    Object.assign(u, along(path, u.d), {
      yaw,
      pitch: Math.atan2(front.y - back.y, 3.7),
      vx: (dx * travel) / dt,
      vz: (dz * travel) / dt,
    });
    u.distance = distance(u, p);
    const close =
      u.distance < 20 && Math.abs(p.y - u.y) < 3 && newest - u.d < 29;
    s.still = close && speed < 0.85 ? s.still + dt : 0;
    s.lost = u.distance > 100 || newest - u.d > 170 ? s.lost + dt : 0;
    if (s.still >= 3) end("Pulled over");
    else if (s.lost >= 6) end("Escaped");
  }
  return {
    begin,
    update,
    state: () => s,
    restore: (save, count = 0) => {
      s = { ...empty(), count, ...save };
    },
  };
}
