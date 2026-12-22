import * as C from "cannon-es";
import * as T from "three";
import { world } from "./physics.js";
import { roadWidth } from "./terrain.js";
import { vehicle, finishes } from "./vehicle.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const COUNT = 16;
const colors = [0x2f5f8f, 0xd9d9d4, 0x8d2f2c, 0x2e3438, 0x6f8a63, 0xcfa23a];
const lamp = (color) => new T.MeshBasicMaterial({ color });
const tail = lamp(0xa81d14),
  marker = lamp(0x54120f),
  clear = lamp(0x7c7777);

function model(color) {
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
    mesh.castShadow = !material.isMeshBasicMaterial;
    merged.add(mesh);
  }
  return merged;
}

// Directed links between road endpoints, so one-way streets are respected.
function links(roads) {
  const nodes = new Map();
  const key = (p, level) =>
    Math.round(p[0]) + "," + Math.round(p[1]) + "/" + level;
  const edges = [];
  for (const [a, b, , level, profile] of roads) {
    const width = roadWidth(profile);
    if (width < 6 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) continue;
    const ways = profile?.oneway ? [[a, b]] : [
      [a, b],
      [b, a],
    ];
    for (const [from, to] of ways) {
      const edge = {
        from,
        to,
        start: key(from, level),
        end: key(to, level),
        offset: profile?.oneway ? Math.min(1.7, width / 4) : width / 4,
        length: Math.hypot(to[0] - from[0], to[1] - from[1]),
      };
      edges.push(edge);
      if (!nodes.has(edge.start)) nodes.set(edge.start, []);
      nodes.get(edge.start).push(edge);
    }
  }
  return { nodes, edges };
}

export function traffic(scene, stream) {
  const models = colors.map(model);
  const cars = [];
  let graph = { nodes: new Map(), edges: [] },
    revision = -1,
    enabled = localStorage.traffic !== "off";

  function place(car) {
    const { edge, travelled } = car;
    const dx = (edge.to[0] - edge.from[0]) / edge.length,
      dz = (edge.to[1] - edge.from[1]) / edge.length;
    return {
      x: edge.from[0] + dx * travelled - dz * edge.offset,
      z: edge.from[1] + dz * travelled + dx * edge.offset,
      dx,
      dz,
    };
  }

  function remove(car) {
    scene.remove(car.mesh);
    world.removeBody(car.body);
    cars.splice(cars.indexOf(car), 1);
  }

  function spawn(focus) {
    if (!graph.edges.length) return;
    for (let attempt = 0; attempt < 20; attempt++) {
      const edge = graph.edges[(Math.random() * graph.edges.length) | 0];
      const car = {
        edge,
        travelled: Math.random() * edge.length,
        speed: 0,
        cruise: 7 + Math.random() * 4,
        waiting: 0,
      };
      const p = place(car);
      const away = Math.hypot(p.x - focus.x, p.z - focus.z);
      if (away < 35 || away > 150) continue;
      if (cars.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < 14)) continue;
      const y = stream.height(p);
      if (!Number.isFinite(y)) continue;
      car.mesh = models[(Math.random() * models.length) | 0].clone();
      car.body = new C.Body({
        type: C.Body.KINEMATIC,
        shape: new C.Box(new C.Vec3(0.9, 0.5, 2.07)),
        position: new C.Vec3(p.x, y + 0.7, p.z),
        collisionFilterGroup: 4,
      });
      Object.assign(car, { x: p.x, y, z: p.z, yaw: Math.atan2(-p.dx, -p.dz) });
      world.addBody(car.body);
      scene.add(car.mesh);
      cars.push(car);
      return;
    }
  }

  // Anything in the lane ahead makes a driver slow to a stop.
  function blocked(car, p, obstacle) {
    const ox = obstacle.x - car.x,
      oz = obstacle.z - car.z;
    const ahead = ox * p.dx + oz * p.dz,
      side = Math.abs(oz * p.dx - ox * p.dz);
    return ahead > 0.5 && ahead < 7.5 + car.speed * 1.2 && side < 2.1;
  }

  function step(dt, focus, obstacles) {
    if (!enabled) return;
    if (revision !== stream.revision()) {
      revision = stream.revision();
      graph = links(stream.maps().flatMap((t) => t.roads));
    }
    if (cars.length < COUNT) spawn(focus);
    for (const car of [...cars]) {
      let p = place(car);
      car.waiting -= dt;
      const stop =
        car.waiting > 0 ||
        obstacles.some((o) => blocked(car, p, o)) ||
        cars.some((c) => c !== car && blocked(car, p, c));
      car.speed = stop
        ? Math.max(0, car.speed - 9 * dt)
        : Math.min(car.cruise, car.speed + 2.5 * dt);
      car.travelled += car.speed * dt;
      while (car.travelled > car.edge.length) {
        const options = (graph.nodes.get(car.edge.end) ?? []).filter(
          (e) => e.end !== car.edge.start,
        );
        if (!options.length) break;
        car.travelled -= car.edge.length;
        car.edge = options[(Math.random() * options.length) | 0];
      }
      p = place(car);
      const y = stream.height(p);
      if (
        car.travelled > car.edge.length ||
        !Number.isFinite(y) ||
        Math.hypot(p.x - focus.x, p.z - focus.z) > 170
      ) {
        remove(car);
        continue;
      }
      // Ease across lane offsets at road joints.
      const blend = Math.min(1, dt * 6);
      const x = car.x + (p.x - car.x) * blend,
        z = car.z + (p.z - car.z) * blend;
      const turn = Math.atan2(-p.dx, -p.dz) - car.yaw;
      car.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * blend;
      car.body.velocity.set((x - car.x) / dt, (y - car.y) / dt, (z - car.z) / dt);
      Object.assign(car, { x, y, z });
      car.body.position.set(x, y + 0.7, z);
      car.body.quaternion.setFromAxisAngle(new C.Vec3(0, 1, 0), car.yaw);
      car.body.aabbNeedsUpdate = true;
    }
  }

  function render(origin) {
    for (const car of cars) {
      car.mesh.position.set(car.x - origin.x, car.y + 0.68, car.z - origin.z);
      car.mesh.rotation.y = car.yaw;
    }
  }

  // A driver who has been hit stays put for a moment.
  function hit(body) {
    const car = cars.find((c) => c.body === body);
    if (car) Object.assign(car, { waiting: 4, speed: 0 });
  }

  function clear() {
    for (const car of [...cars]) remove(car);
  }

  function toggle() {
    enabled = !enabled;
    localStorage.traffic = enabled ? "on" : "off";
    if (!enabled) clear();
    return enabled;
  }

  return { step, render, hit, clear, toggle, count: () => cars.length };
}
