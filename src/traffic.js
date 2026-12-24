import { roadLimit, nodeKey } from "./controls.js";
import * as C from "cannon-es";
import * as T from "three";
import { world, GROUND } from "./physics.js";
import { roadWidth, laneCount } from "./terrain.js";
import { vehicle, finishes } from "./vehicle.js";
import { coords } from "./projection.js";
import { dent, undent, severity } from "./damage.js";
import {
  demand,
  localTime,
  busyness,
  speedFor,
  carsFor,
  keepsLeft,
  accelerate,
} from "./flow.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const colors = [0x2f5f8f, 0xd9d9d4, 0x8d2f2c, 0x2e3438, 0x6f8a63, 0xcfa23a];
const lamp = (color) => new T.MeshBasicMaterial({ color });
const tail = lamp(0xa81d14),
  marker = lamp(0x54120f),
  clear = lamp(0x7c7777);
const signalLeft = lamp(0x4d240a),
  signalRight = lamp(0x4d240a);
const blinking = lamp(0xff9617),
  brakeRed = lamp(0xff331b);
blinking.color.multiplyScalar(3);
brakeRed.color.multiplyScalar(3);
const up = new C.Vec3(0, 1, 0);

export function model(color) {
  const { body, wheels } = vehicle({ bare: true });
  wheels.forEach((wheel, i) => {
    wheel.position.set(i % 2 ? 0.86 : -0.86, -0.34, i < 2 ? -1.34 : 1.34);
    body.add(wheel);
  });
  const own = finishes.paint.clone();
  own.color.set(color);
  own.envMap = null;
  // Own lamps, so the player's brake lights do not light every car.
  const swap = new Map([
    [finishes.paint, own],
    [finishes.red, tail],
    [finishes.stop, marker],
    [finishes.reverse, clear],
    [finishes.left, signalLeft],
    [finishes.right, signalRight],
  ]);
  body.updateMatrixWorld(true);
  const batches = new Map();
  body.traverse((m) => {
    if (!m.isMesh) return;
    const material = swap.get(m.material) ?? m.material;
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(m.geometry.clone().applyMatrix4(m.matrixWorld));
  });
  const merged = new T.Group();
  for (const [material, parts] of batches) {
    const mesh = new T.Mesh(mergeGeometries(parts), material);
    if (material === signalLeft || material === signalRight)
      mesh.userData.signal = material === signalLeft ? -1 : 1;
    if (material === tail || material === marker)
      mesh.userData.brake = material === tail ? "tail" : "marker";
    mesh.castShadow = !material.isMeshBasicMaterial;
    merged.add(mesh);
  }
  return merged;
}

// Directed links between road ends, so one-way streets are respected.
export function links(roads, side = 1, lat = 0, lon = 0) {
  const nodes = new Map();
  const key = (p) => nodeKey(...p);
  const edges = [];
  let metres = 0;
  for (const [a, b, , , profile = {}] of roads) {
    const width = roadWidth(profile);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // Nobody cruises the parking aisles.
    if (profile.kind === "service" || length < 0.05 || key(a) === key(b))
      continue;
    metres += length;
    const lanes = laneCount(profile);
    const h = profile.h ?? [0, 0];
    const ways = profile.oneway
      ? [[a, b, h[0], h[1]]]
      : [
          [a, b, h[0], h[1]],
          [b, a, h[1], h[0]],
        ];
    for (const [from, to, y0, y1] of ways) {
      const each = profile.oneway ? lanes : Math.max(1, lanes / 2);
      // Lane centres, measured toward the kerb from the middle of the road.
      const offsets = Array.from({ length: each }, (_, i) =>
        profile.oneway
          ? ((i + 0.5 - each / 2) * (width - 1)) / each
          : ((i + 0.5) * (width / 2 - 0.5)) / each,
      );
      const edge = {
        from,
        to,
        y0,
        y1,
        start: key(from),
        end: key(to),
        kind: profile.kind,
        radius: profile.radius,
        limit: roadLimit(profile, lat, lon).kph / 3.6,
        side,
        offsets,
        length,
        dx: (to[0] - from[0]) / length,
        dz: (to[1] - from[1]) / length,
      };
      edges.push(edge);
      if (!nodes.has(edge.start)) nodes.set(edge.start, []);
      nodes.get(edge.start).push(edge);
    }
  }
  return { nodes, edges, metres };
}

// Do two car-sized boxes on the ground plane touch?
export function overlap(a, b, margin = 0) {
  const axes = [a, b].flatMap(({ yaw }) => [
    [Math.sin(yaw), Math.cos(yaw)],
    [Math.cos(yaw), -Math.sin(yaw)],
  ]);
  const reach = (car, [x, z]) =>
    Math.abs(x * Math.sin(car.yaw) + z * Math.cos(car.yaw)) * 2.12 +
    Math.abs(x * Math.cos(car.yaw) - z * Math.sin(car.yaw)) * 0.93;
  return axes.every(
    (axis) =>
      Math.abs((b.x - a.x) * axis[0] + (b.z - a.z) * axis[1]) <
      reach(a, axis) + reach(b, axis) + margin,
  );
}

const headingOf = (body) => {
  const f = body.quaternion.vmult(new C.Vec3(0, 0, 1));
  return Math.atan2(f.x, f.z);
};

export function traffic(
  scene,
  stream,
  { honk = () => {}, clock = () => null, rules } = {},
) {
  const models = colors.map(model);
  const cars = [];
  let graph = { nodes: new Map(), edges: [], metres: 0 },
    revision = -1,
    setting = localStorage.traffic === "off" ? "off" : "average",
    level = 0.5,
    hour = 12,
    basedOnLocalTime = true,
    wanted = 8,
    refresh = 0,
    serial = 0;
  const surface = (p) => (stream.surface ?? stream.height)(p);

  function place(car) {
    const { edge, travelled } = car;
    const lane = edge.offsets[car.lane % edge.offsets.length];
    const off = (lane + car.shift) * edge.side;
    return {
      x: edge.from[0] + edge.dx * travelled - edge.dz * off,
      z: edge.from[1] + edge.dz * travelled + edge.dx * off,
      road: edge.y0 + ((edge.y1 - edge.y0) * travelled) / edge.length,
    };
  }

  function remove(car) {
    const i = cars.indexOf(car);
    if (i < 0) return;
    scene.remove(car.mesh);
    undent(car.mesh);
    world.removeBody(car.body);
    cars.splice(i, 1);
  }

  function onward(edge) {
    const options = (graph.nodes.get(edge.end) ?? []).filter(
      (e) => e.end !== edge.start && Math.abs(e.y0 - edge.y1) < 1.8,
    );
    if (!options.length) return null;
    // Mostly carry straight on.
    const weights = options.map(
      (e) => 0.15 + Math.max(0, e.dx * edge.dx + e.dz * edge.dz) ** 6,
    );
    let pick = Math.random() * weights.reduce((a, b) => a + b, 0);
    return options.find((_, i) => (pick -= weights[i]) <= 0) ?? options[0];
  }

  // Match a dispatch to a real lane ahead, including the direction of traffic.
  function dispatch(focus, forward, restore, model) {
    const origin = restore ?? focus,
      reach = restore ? 0 : 42;
    const tx = origin.x + forward.x * reach,
      tz = origin.z + forward.z * reach;
    const options = [];
    for (const edge of graph.edges) {
      const d = Math.max(
        0,
        Math.min(
          edge.length,
          (tx - edge.from[0]) * edge.dx + (tz - edge.from[1]) * edge.dz,
        ),
      );
      const x = edge.from[0] + edge.dx * d,
        z = edge.from[1] + edge.dz * d;
      const dot = edge.dx * forward.x + edge.dz * forward.z;
      const dist = Math.hypot(x - focus.x, z - focus.z);
      if (!restore && (dist < 35 || dist > 115 || dot < -0.25)) continue;
      const score =
        Math.hypot(tx - x, tz - z) +
        24 * (1 - dot) +
        Math.abs(origin.y - edge.y0) * 4;
      options.push({ edge, score, d });
    }
    for (const option of options
      .sort((a, b) => a.score - b.score)
      .slice(0, 24)) {
      const target = spawn(focus, { ...option, restore, model });
      if (target) return target;
    }
  }
  function release(car) {
    if (!car) return;
    car.offender = false;
    car.fleeing = false;
    car.yielding = false;
    if (setting === "off") remove(car);
  }
  function spawn(focus, order) {
    if (!graph.edges.length) return;
    for (let attempt = 0; attempt < (order ? 1 : 20); attempt++) {
      const edge =
        order?.edge ?? graph.edges[(Math.random() * graph.edges.length) | 0];
      const car = {
        id: ++serial,
        edge,
        lane: order
          ? (order.restore?.lane ?? 0)
          : (Math.random() * edge.offsets.length) | 0,
        offender: !!order,
        travelled: order?.d ?? Math.random() * edge.length,
        shift: 0,
        aim: 0,
        speed: 0,
        keen: 0.86 + Math.random() * 0.24,
        stuck: 0,
        backing: 0,
        passing: null,
        route: [],
        state: "drive",
        calm: 0,
        harm: 0,
        age: 0,
      };
      const p = place(car);
      const away = Math.hypot(p.x - focus.x, p.z - focus.z);
      if (away < (order?.restore ? 4.5 : 32) || away > 160) continue;
      if (cars.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < (order ? 6 : 12)))
        continue;
      const y = surface({ x: p.x, y: p.road, z: p.z });
      if (!Number.isFinite(y)) continue;
      car.speed = Math.min(edge.limit, speedFor(edge.kind, level) * 0.6);
      if (order) car.speed = order.restore?.speed ?? edge.limit + 5.6;
      const modelIndex = order
        ? (order.restore?.model ?? order.model ?? 2)
        : (Math.random() * models.length) | 0;
      car.mesh = models[modelIndex].clone();
      car.mesh.userData.modelIndex = modelIndex;
      car.body = new C.Body({
        type: C.Body.KINEMATIC,
        material: world.defaultMaterial,
        shape: new C.Box(new C.Vec3(0.9, 0.5, 2.07)),
        position: new C.Vec3(p.x, y + 0.7, p.z),
        collisionFilterGroup: 4,
      });
      Object.assign(car, {
        x: p.x,
        y,
        z: p.z,
        yaw: Math.atan2(-edge.dx, -edge.dz),
      });
      car.body.quaternion.setFromAxisAngle(up, car.yaw);
      car.body.addEventListener("collide", (e) => crash(car, e));
      world.addBody(car.body);
      scene.add(car.mesh);
      cars.push(car);
      return car;
    }
  }

  // Once shoved, a car is a loose weight until it settles.
  function knock(car) {
    if (car.state !== "drive") return;
    const b = car.body;
    b.type = C.Body.DYNAMIC;
    b.mass = 1250;
    b.updateMassProperties();
    b.linearFactor.set(1, 0, 1);
    b.angularFactor.set(0, 1, 0);
    b.collisionFilterMask = ~GROUND;
    b.velocity.set(car.edge.dx * car.speed, 0, car.edge.dz * car.speed);
    b.angularVelocity.setZero();
    Object.assign(car, { state: "knocked", calm: 0, passing: null, route: [] });
  }

  function crash(car, { contact, body }) {
    const speed = Math.abs(contact.getImpactVelocityAlongNormal());
    const hard = severity(speed);
    if (!hard || body.collisionFilterGroup === GROUND) return;
    if (car.age - (car.struck ?? -1) < 0.3) return;
    car.struck = car.age;
    car.harm += hard;
    if (car.offender && body.collisionFilterGroup === 2) car.hitByPlayer = true;
    const mine = contact.bi === car.body;
    const arm = mine ? contact.ri : contact.rj;
    const normal = contact.ni.scale(mine ? -1 : 1);
    const turn = car.body.quaternion.inverse();
    dent(
      car.mesh,
      new T.Vector3().copy(turn.vmult(arm)),
      new T.Vector3().copy(turn.vmult(normal)),
      hard,
    );
  }

  // Back onto the road from wherever the shove left it.
  function recover(car) {
    const facing = [-Math.sin(car.yaw), -Math.cos(car.yaw)];
    let best = null,
      score = Infinity;
    for (const edge of graph.edges) {
      const t = Math.max(
        0,
        Math.min(
          edge.length,
          (car.x - edge.from[0]) * edge.dx + (car.z - edge.from[1]) * edge.dz,
        ),
      );
      const gap = Math.hypot(
        car.x - edge.from[0] - edge.dx * t,
        car.z - edge.from[1] - edge.dz * t,
      );
      if (
        Math.abs(edge.y0 + ((edge.y1 - edge.y0) * t) / edge.length - car.y) >
        2.5
      )
        continue;
      const value = gap + 4 * (1 - edge.dx * facing[0] - edge.dz * facing[1]);
      if (value < score) [best, score] = [{ edge, t }, value];
    }
    if (!best) return remove(car);
    const b = car.body;
    b.type = C.Body.KINEMATIC;
    b.mass = 0;
    b.updateMassProperties();
    b.velocity.setZero();
    b.angularVelocity.setZero();
    const { edge, t } = best;
    car.edge = edge;
    car.travelled = t;
    // Rejoin from where it stands rather than jumping back into lane.
    const across =
      ((car.x - edge.from[0]) * -edge.dz + (car.z - edge.from[1]) * edge.dx) *
      edge.side;
    car.lane = 0;
    car.shift = across - edge.offsets[0];
    Object.assign(car, {
      aim: 0,
      speed: 0,
      stuck: 0,
      backing: 0,
      route: [],
      state: "drive",
    });
  }

  // The stretches of lane this car is about to drive, about 50 m of them.
  function path(car) {
    let last = car.route.at(-1) ?? car.edge,
      length = car.route.reduce((sum, e) => sum + e.length, 0);
    while (length < 50 + car.travelled - car.edge.length && last) {
      last = onward(last);
      if (last) {
        car.route.push(last);
        length += last.length;
      }
    }
    let at = -car.travelled;
    return [car.edge, ...car.route].map((edge) => {
      const off =
        (edge.offsets[car.lane % edge.offsets.length] + car.shift) * edge.side;
      const leg = {
        edge,
        at,
        x: edge.from[0] - edge.dz * off,
        z: edge.from[1] + edge.dx * off,
      };
      at += edge.length;
      return leg;
    });
  }

  // The nearest thing in the way.
  function ahead(car, others, legs) {
    let gap = Infinity,
      lead = 0,
      who = null;
    for (const o of others) {
      if (o === car || o === car.ignore || Math.abs(o.y - car.y) > 2.5)
        continue;
      if (Math.hypot(o.x - car.x, o.z - car.z) > 50) continue;
      for (const leg of legs) {
        const { dx, dz, length } = leg.edge;
        // Where it is now, and where a crossing car is about to be.
        const crossing =
          o.edge && Math.abs(o.edge.dx * dx + o.edge.dz * dz) < 0.7;
        let found = null;
        for (const soon of crossing ? [0, 0.9] : [0]) {
          const rx = o.x + (o.vx ?? 0) * soon - leg.x,
            rz = o.z + (o.vz ?? 0) * soon - leg.z;
          const t = rx * dx + rz * dz,
            side = Math.abs(rz * dx - rx * dz);
          if (t < -1 || t > length + 1 || side > (o.walker ? 1.4 : 2.1))
            continue;
          if (leg.at + t > 0.5 && (found === null || leg.at + t < found.along))
            found = { along: leg.at + t, side };
        }
        if (!found) continue;
        if (o.edge && o.state === "drive") {
          const same = o.edge.dx * dx + o.edge.dz * dz;
          // Oncoming cars keep to their own lane, and of two cars waiting on
          // each other the older one goes first.
          if (same < -0.5 && found.side > 1.3) continue;
          if (o.waitingOn === car && car.id < o.id) continue;
        }
        // Hang well back from the player, so the chase camera stays clear.
        const room = found.along - (o.walker ? 2.6 : o.solid ? 7 : 4.4);
        if (room >= gap) continue;
        gap = room;
        lead = (o.vx ?? 0) * dx + (o.vz ?? 0) * dz;
        who = o;
      }
    }
    return { gap, lead, who };
  }

  // Would moving here put this car inside something it is not inside already?
  function collides(car, pose, others) {
    return others.find(
      (o) =>
        o !== car &&
        Math.abs(o.y - car.y) < 1.8 &&
        Math.hypot(o.x - pose.x, o.z - pose.z) < 7 &&
        overlap(pose, { x: o.x, z: o.z, yaw: o.yaw ?? 0 }) &&
        !overlap(car, { x: o.x, z: o.z, yaw: o.yaw ?? 0 }),
    );
  }

  // Is a lane beside this one empty enough to pull into?
  function free(car, others, shift) {
    const { edge } = car;
    const off = (shift - car.shift) * edge.side;
    const x = car.x - edge.dz * off,
      z = car.z + edge.dx * off;
    return others.every((o) => {
      if (o === car || Math.abs(o.y - car.y) > 2.5) return true;
      const rx = o.x - x,
        rz = o.z - z;
      const along = rx * edge.dx + rz * edge.dz,
        side = Math.abs(rz * edge.dx - rx * edge.dz);
      const oncoming =
        (o.vx ?? 0) * edge.dx + (o.vz ?? 0) * edge.dz < -1 ? 30 : 0;
      return side > 2.1 || along < -6 || along > 20 + oncoming;
    });
  }

  function drive(car, dt, others, focus) {
    const legs = path(car);
    const initialSpeed = car.speed;
    // Signal before committing to the chosen branch, including while
    // waiting at red. A smooth road bend needs no direction indicator.
    car.signal = 0;
    for (let i = 1; i < legs.length && legs[i].at < 24; i++) {
      const prev = legs[i - 1].edge,
        next = legs[i].edge;
      const turn = prev.dx * next.dz - prev.dz * next.dx;
      if (Math.abs(turn) > 0.53 && !prev.radius && !next.radius) {
        car.signal = Math.sign(turn);
        break;
      }
    }
    const line = rules?.driver(car, legs, dt, others) ?? Infinity;
    car.holding = Number.isFinite(line);
    let pace = Math.min(
      car.edge.limit,
      speedFor(car.edge.kind, level) * car.keen,
    );
    const excess = car.fleeing ? 10 : car.offender ? 6 : 0;
    if (car.offender) pace = car.edge.limit + excess;
    // Small arc samples have mild individual heading changes. Brake for
    // the whole radius using a comfortable lateral acceleration of 2.6 m/s².
    for (const { edge, at } of legs)
      if (edge.radius)
        pace = Math.min(
          pace,
          Math.sqrt(Math.max(9, 2.6 * edge.radius) + 5 * Math.max(0, at)),
        );
    // Slow for turns coming up, and for the end of the mapped road.
    for (let i = 1; i < legs.length; i++) {
      const from = legs[i - 1].edge,
        turn = legs[i].edge.dx * from.dx + legs[i].edge.dz * from.dz;
      if (turn > 0.92) continue;
      const through = Math.max(4, 16 * Math.max(0, turn));
      pace = Math.min(pace, Math.sqrt(through ** 2 + 5 * legs[i].at));
    }
    const end = legs.at(-1).at + legs.at(-1).edge.length;
    if (end < 45) pace = Math.min(pace, 3 + end / 4);
    if (Math.abs(car.shift) > 0.4) pace = Math.min(pace, 6);

    const { gap, lead, who } = ahead(car, others, legs);
    car.waitingOn = car.speed < 0.7 && gap < 7 ? who : null;
    let a = accelerate(car.speed, pace, gap, car.speed - lead);
    // A queue at a controlled intersection is not a blocked lane. Keep
    // the pass and reverse behaviour out of the queue until it clears.
    const queued = car.holding || who?.queued;
    car.queued =
      car.holding ||
      (!!who?.queued &&
        gap < 10 &&
        who.edge &&
        Math.abs(who.edge.dx * car.edge.dx + who.edge.dz * car.edge.dz) > 0.8);
    if (queued) {
      car.stuck = car.backing = car.aim = 0;
      car.passing = null;
    }
    const halted = !queued && car.speed < 0.7 && gap < 7 && who;
    car.stuck = halted ? car.stuck + dt : Math.max(0, car.stuck - dt * 2);

    // Something is stopped in the way: back up if need be and go round it.
    const still = who && Math.hypot(who.vx ?? 0, who.vz ?? 0) < 0.6;
    if (car.stuck > 1.2 && still && !car.passing) {
      const lane = car.edge.offsets[car.lane % car.edge.offsets.length];
      const pick = [-3.3, 3.3, -6.4]
        .map((s) => car.aim + s)
        .find((s) => lane + s > -8 && free(car, others, s));
      if (pick !== undefined) {
        car.passing = who;
        car.aim = pick;
        car.backing = gap + (who.solid ? 2.6 : 0) < 4.5 ? 2.2 : 0;
      }
    }
    if (car.backing > 0) {
      car.backing -= dt;
      const behind = others.some(
        (o) =>
          o !== car &&
          Math.hypot(o.x - car.x, o.z - car.z) < 8 &&
          (o.x - car.x) * car.edge.dx + (o.z - car.z) * car.edge.dz < -2,
      );
      car.speed = behind || (car.passing && gap > 5) ? 0 : -1.8;
      if (!car.speed) car.backing = 0;
    } else {
      if (car.passing) {
        // Committed to going round, so pull out before worrying about it.
        const o = car.passing;
        const past =
          (o.x - car.x) * car.edge.dx + (o.z - car.z) * car.edge.dz < -6;
        if (past || !others.includes(o)) {
          car.passing = null;
          car.aim = 0;
        } else if (who === o && Math.abs(car.aim - car.shift) > 0.4) {
          // Creep up while swinging out, reversing first if there is no room.
          const room = gap + (o.solid ? 2.6 : 0);
          a = room > 0.5 ? accelerate(car.speed, 3) : -9;
          if (room < 1.2 && car.speed < 0.2) car.backing = 1.3;
        }
      }
      car.speed = Math.max(0, car.speed + a * dt);
    }
    // Smooth deceleration with a hard stop before the front bumper
    // reaches the line, even if an amber phase ended during a long frame.
    if (car.holding)
      car.speed = Math.min(
        car.speed,
        Math.sqrt(6.4 * Math.max(0, line - 0.35)),
        Math.max(0, line - 0.3) / dt,
      );
    car.speed = Math.min(car.speed, car.edge.limit + excess);
    if (car.yielding) {
      car.speed = Math.min(car.speed, Math.max(0, initialSpeed - 5 * dt));
      if (car.holding)
        car.speed = Math.min(car.speed, Math.max(0, line - 0.3) / dt);
      car.backing = car.stuck = 0;
      car.passing = null;
    }
    car.braking =
      initialSpeed - car.speed > 0.6 * dt ||
      (car.speed < 0.25 && (car.queued || gap < 5));
    // Change lanes only while moving.
    const slide = Math.min(2.6, Math.abs(car.speed) * 0.8) * dt;
    car.shift += Math.max(-slide, Math.min(slide, car.aim - car.shift));

    // Nothing to be done: sound the horn, and give way in a deadlock.
    if (car.stuck > 6) {
      if (!car.honked) honk(car);
      car.honked = true;
      if (who?.edge && who.id > car.id) {
        car.ignore = who;
        car.patience = 3;
      }
    } else if (car.stuck === 0) car.honked = false;
    if (car.patience > 0 && (car.patience -= dt) <= 0) car.ignore = null;
    if (car.stuck > 14 && Math.hypot(car.x - focus.x, car.z - focus.z) > 45)
      return remove(car);

    const before = { edge: car.edge, travelled: car.travelled };
    car.travelled += car.speed * dt;
    if (car.travelled < 0) car.travelled = 0;
    while (car.travelled > car.edge.length) {
      const next = car.route.shift() ?? onward(car.edge);
      if (!next) return remove(car);
      car.travelled -= car.edge.length;
      car.edge = next;
    }
    const p = place(car);
    // Ease across lane offsets at road joints.
    const blend = Math.min(1, dt * 6);
    const x = car.x + (p.x - car.x) * blend,
      z = car.z + (p.z - car.z) * blend;
    // Follow the actual wheel location on grades, not the point ahead of
    // the car used to steer it. Otherwise cars float on uphill bends.
    const y = surface({ x, y: p.road + 0.4, z });
    if (!Number.isFinite(y)) return remove(car);
    const turn = Math.atan2(-car.edge.dx, -car.edge.dz) - car.yaw;
    const want = Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
    const most = (Math.abs(car.speed) < 3 ? 1.4 : 4) * dt;
    const yaw = car.yaw + Math.max(-most, Math.min(most, want));
    const touched = collides(car, { x, z, yaw }, others);
    if (touched) {
      // Stop short, and if two are wedged the newer one backs away.
      if (car.edge !== before.edge) car.route.unshift(car.edge);
      Object.assign(car, before);
      car.speed = 0;
      car.stuck += dt;
      car.waitingOn = touched;
      if (car.stuck > 3 && touched.id < car.id) car.backing = 1.5;
      car.body.velocity.setZero();
      return;
    }
    car.yaw = yaw;
    car.pitch = Math.atan2(car.edge.y1 - car.edge.y0, car.edge.length);
    car.body.velocity.set((x - car.x) / dt, (y - car.y) / dt, (z - car.z) / dt);
    Object.assign(car, { x, y, z });
    car.body.position.set(x, y + 0.7, z);
    car.body.quaternion.setFromAxisAngle(up, car.yaw);
    car.body.aabbNeedsUpdate = true;
  }

  function slide(car, dt, focus) {
    const b = car.body;
    const speed = Math.hypot(b.velocity.x, b.velocity.z);
    const keep = speed > 0 ? Math.max(0, speed - 5.5 * dt) / speed : 0;
    b.velocity.set(b.velocity.x * keep, 0, b.velocity.z * keep);
    const spin = b.angularVelocity.y;
    b.angularVelocity.y =
      Math.sign(spin) * Math.max(0, Math.abs(spin) - 3 * dt);
    const y = surface({ x: b.position.x, y: car.y + 0.6, z: b.position.z });
    if (Number.isFinite(y)) b.position.y = y + 0.7;
    b.aabbNeedsUpdate = true;
    Object.assign(car, {
      x: b.position.x,
      y: b.position.y - 0.7,
      z: b.position.z,
      yaw: headingOf(b),
      speed: 0,
      pitch: 0,
    });
    car.calm = speed < 0.3 && Math.abs(spin) < 0.2 ? car.calm + dt : 0;
    const far = Math.hypot(car.x - focus.x, car.z - focus.z);
    // A dented car drives on; a wrecked one is left until out of sight.
    if (car.calm > 0.8) {
      if (car.harm < 1.1) recover(car);
      else if (car.calm > 20 && far > 60) remove(car);
    }
  }

  function step(dt, focus, obstacles) {
    if (setting === "off" && !cars.length && revision === stream.revision())
      return;
    if (revision !== stream.revision()) {
      revision = stream.revision();
      const [lon, lat] = coords(focus.x, focus.z);
      graph = links(
        stream.maps().flatMap((t) => t.roads),
        keepsLeft(lat, lon) ? -1 : 1,
        lat,
        lon,
      );
      refresh = 0;
    }
    if ((refresh -= dt) <= 0) {
      refresh = 4;
      const now = localTime(coords(focus.x, focus.z)[0]);
      const simulated = clock();
      basedOnLocalTime = simulated == null;
      hour = simulated ?? now.hour;
      level = setting === "rush" ? 1 : demand(hour, now.day);
      wanted = carsFor(level, graph.metres);
    }
    if (setting !== "off" && cars.length < wanted) spawn(focus);

    const others = cars.concat(obstacles);
    for (const car of [...cars]) {
      car.age += dt;
      const far = Math.hypot(car.x - focus.x, car.z - focus.z);
      if (
        far > 190 ||
        (!car.offender &&
          cars.length > wanted &&
          car.state === "drive" &&
          far > 130)
      ) {
        remove(car);
        continue;
      }
      // Get loose before contact, so a knock shoves rather than hits a wall.
      if (car.state === "drive")
        for (const o of obstacles) {
          if (!o.solid || Math.abs(o.y - car.y) > 1.8) continue;
          if (Math.hypot(o.vx, o.vz) < 0.6) continue;
          if (Math.hypot(o.x - car.x, o.z - car.z) > 9) continue;
          const closing = Math.hypot(
            (o.vx ?? 0) - car.edge.dx * car.speed,
            (o.vz ?? 0) - car.edge.dz * car.speed,
          );
          if (closing > 0.5 && overlap(car, o, 0.1 + closing * dt * 2)) {
            knock(car);
            break;
          }
        }
      if (car.state === "drive") {
        drive(car, dt, others, focus);
        Object.assign(car, {
          vx: car.edge.dx * car.speed,
          vz: car.edge.dz * car.speed,
        });
        continue;
      }
      slide(car, dt, focus);
      // A sliding car knocks the next one loose too.
      const v = car.body.velocity;
      if (Math.hypot(v.x, v.z) > 1)
        for (const c of cars)
          if (
            c !== car &&
            c.state === "drive" &&
            Math.abs(c.y - car.y) < 1.8 &&
            overlap(c, car, 0.2)
          )
            knock(c);
      Object.assign(car, { vx: v.x, vz: v.z });
    }
  }

  function lampState(mesh, braking, blink) {
    for (const part of mesh.children) {
      const { signal, brake } = part.userData;
      if (signal)
        part.material =
          blink === signal ? blinking : signal === 1 ? signalRight : signalLeft;
      if (brake)
        part.material = braking ? brakeRed : brake === "tail" ? tail : marker;
    }
  }
  function render(origin) {
    for (const car of cars) {
      car.blink = car.age % 0.76 < 0.38 ? car.signal : 0;
      lampState(car.mesh, car.braking, car.blink);
      car.mesh.position.set(car.x - origin.x, car.y + 0.68, car.z - origin.z);
      car.mesh.rotation.set(car.pitch ?? 0, car.yaw, 0, "YXZ");
    }
  }

  function clear() {
    for (const car of [...cars]) remove(car);
  }

  const names = {
    average: "Average traffic",
    off: "Traffic off",
    rush: "Rush hour",
  };
  // Average traffic for the hour, none, or the evening peak.
  function cycle() {
    setting = { average: "off", off: "rush", rush: "average" }[setting];
    localStorage.traffic = setting === "off" ? "off" : "on";
    if (setting === "off")
      for (const car of [...cars]) if (!car.offender) remove(car);
    refresh = 0;
    return names[setting];
  }

  function report() {
    if (setting === "off") return "No traffic";
    if (setting === "rush") return "Rush hour";
    const label = busyness(level) + " traffic";
    if (!basedOnLocalTime) return label;
    return (
      label + " · Local " + String(Math.floor(hour)).padStart(2, "0") + ":00"
    );
  }

  return {
    step,
    dispatch,
    release,
    render,
    clear,
    cycle,
    report,
    count: () => cars.length,
    cars: () => cars,
    replica: (i) => models[i].clone(),
    lampState,
  };
}
