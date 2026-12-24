import * as T from "three";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";

// Crumpling. Bodywork is subdivided the first time it is hit, then pushed in
// around the point of impact. Vertices move by where they are, not by which
// triangle owns them, so panels stay joined.
const noise = (x, y, z) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

function prepare(mesh) {
  if (mesh.dents) return mesh.dents;
  const source = mesh.geometry;
  const fine = new TessellateModifier(0.2, 6).modify(source);
  mesh.geometry = fine;
  return (mesh.dents = {
    source,
    position: fine.attributes.position.array.slice(),
    normal: fine.attributes.normal.array.slice(),
  });
}

// The player's body keeps a list so that the cockpit inside it is left alone.
const panels = (body) => body.panels ?? body.children.filter((m) => m.isMesh);

// `point` and `into` are in the body's own coordinates.
export function dent(body, point, into, severity) {
  const radius = 0.55 + 0.85 * severity,
    depth = 0.09 + 0.46 * severity;
  const local = new T.Vector3(),
    v = new T.Vector3(),
    start = new T.Vector3();
  for (const mesh of panels(body)) {
    local.copy(point).sub(mesh.position);
    mesh.geometry.computeBoundingSphere();
    const bounds = mesh.geometry.boundingSphere;
    if (bounds.center.distanceTo(local) > bounds.radius + radius) continue;
    const { position: rest } = prepare(mesh);
    const position = mesh.geometry.attributes.position,
      normal = mesh.geometry.attributes.normal;
    const moved = new Set();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i);
      start.fromArray(rest, i * 3);
      const away = start.distanceTo(local);
      if (away >= radius) continue;
      const fall = (1 - away / radius) ** 1.6;
      const grain = noise(start.x, start.y, start.z);
      v.addScaledVector(into, depth * fall * (0.55 + 0.9 * grain));
      v.y += (grain - 0.5) * 0.16 * fall * severity;
      // Metal folds only so far.
      if (v.distanceTo(start) > 0.55) v.sub(start).setLength(0.55).add(start);
      position.setXYZ(i, v.x, v.y, v.z);
      moved.add(i - (i % 3));
    }
    // Only creased triangles get flat normals; the rest keep their curves.
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3();
    for (const first of moved) {
      a.fromBufferAttribute(position, first);
      b.fromBufferAttribute(position, first + 1).sub(a);
      c.fromBufferAttribute(position, first + 2).sub(a);
      b.cross(c).normalize();
      for (let k = 0; k < 3; k++) normal.setXYZ(first + k, b.x, b.y, b.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  }
}

export function undent(body) {
  for (const mesh of panels(body)) {
    if (!mesh.dents) continue;
    mesh.geometry.dispose();
    mesh.geometry = mesh.dents.source;
    mesh.dents = null;
  }
}

// How hard a knock at `speed` metres a second is, from a scrape to a wreck.
export const severity = (speed) => Math.max(0, Math.min(1, (speed - 3.5) / 20));

export function puff() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

// The player's car: what it looks like and how it runs after being hit.
export function damage(scene, body, wear) {
  const label = document.getElementById("damage");
  const state = { total: 0, broken: [false, false] };
  body.panels = [];
  body.traverse((m) => m.isMesh && body.panels.push(m));
  const impacts = [];
  const smoke = [];
  let texture,
    clock = 0,
    next = 0;

  function show() {
    label.hidden = state.total < 1;
    label.textContent = "Damage " + Math.round(state.total) + "% · U to repair";
  }

  function hit(point, into, speed) {
    const hard = severity(speed);
    if (!hard) return 0;
    impacts.push([point.toArray(), into.toArray(), hard]);
    if (impacts.length > 24) impacts.shift();
    dent(body, point, into, hard);
    state.total = Math.min(100, state.total + 4 + hard * 50);
    const front = point.z < -1.2;
    wear.engine = Math.max(
      0,
      wear.engine - hard * (front ? 0.75 : point.z > 1.2 ? 0.1 : 0.25),
    );
    if (front && Math.abs(point.x) > 0.35) {
      // A bent front corner drags that way.
      const pull = wear.pull - Math.sign(point.x) * hard * 0.06;
      wear.pull = Math.max(-0.07, Math.min(0.07, pull));
      if (hard > 0.15) state.broken[point.x < 0 ? 0 : 1] = true;
    }
    show();
    return hard;
  }

  function repair() {
    impacts.length = 0;
    undent(body);
    state.total = 0;
    state.broken = [false, false];
    wear.engine = 1;
    wear.pull = 0;
    for (const s of smoke) s.visible = false;
    show();
  }

  // Steam and smoke once the engine is badly hurt.
  function update(dt, origin) {
    const hurt = 1 - wear.engine;
    clock += dt;
    if (hurt > 0.45 && clock > 0.16 - hurt * 0.1) {
      clock = 0;
      texture ??= puff();
      let s = smoke[next];
      if (!s) {
        s = smoke[next] = new T.Sprite(
          new T.SpriteMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
          }),
        );
        scene.add(s);
      }
      next = (next + 1) % 26;
      s.material.color.setScalar(hurt > 0.8 ? 0.06 : 0.45);
      const at = body.localToWorld(new T.Vector3(0, 0.3, -1.7));
      // Kept in world coordinates so the plume stays behind the car.
      s.world = at.add(origin);
      s.age = 0;
      s.drift = (Math.random() - 0.5) * 0.6;
      s.visible = true;
    }
    for (const s of smoke) {
      if (!s.visible) continue;
      s.age += dt;
      s.world.y += dt * 1.3;
      s.world.x += dt * s.drift;
      s.position.copy(s.world).sub(origin);
      s.scale.setScalar(0.35 + s.age * 1.1);
      s.material.opacity = Math.max(0, 0.55 * (1 - s.age / 2.4));
      if (s.age > 2.4) s.visible = false;
    }
  }

  function restore(saved) {
    repair();
    if (!saved) return;
    Object.assign(state, saved.state);
    Object.assign(wear, saved.wear);
    for (const [point, into, severity] of saved.impacts.slice(-24)) {
      impacts.push([point, into, severity]);
      dent(body, new T.Vector3(...point), new T.Vector3(...into), severity);
    }
    show();
  }
  return {
    state,
    hit,
    repair,
    update,
    restore,
    snapshot: () => ({ state, wear, impacts }),
  };
}
