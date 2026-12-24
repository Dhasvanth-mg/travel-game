import * as T from "three";
import { roadWidth } from "./terrain.js";
import { away } from "./projection.js";
import { inside, gap } from "./passage.js";
import { closest } from "./routes.js";

// Offset the walk from the lane centre and reject paths through footprints.
// A crossing has its own segment so a walker can wait at either kerb.
export function paths(tiles, focus) {
  const roads = tiles.flatMap((t) => t.roads);
  const lots = tiles
    .flatMap((t) => t.outlines)
    .map((ring) => {
      const xs = ring.map((p) => p[0]),
        zs = ring.map((p) => p[1]);
      return {
        ring,
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        z0: Math.min(...zs),
        z1: Math.max(...zs),
      };
    })
    .filter(
      (b) =>
        b.x1 > focus.x - 105 &&
        b.x0 < focus.x + 105 &&
        b.z1 > focus.z - 105 &&
        b.z0 < focus.z + 105,
    );
  const results = [];
  const distance = (x, z) => Math.hypot(x - focus.x, z - focus.z);
  // A footpath can run into a parallel carriageway or a side road.
  // Index local road bounds so we only test the handful near each path.
  const cells = new Map();
  function visit(a, b, pad, callback) {
    const loX = Math.floor((Math.min(a[0], b[0]) - pad) / 20);
    const hiX = Math.floor((Math.max(a[0], b[0]) + pad) / 20);
    const loZ = Math.floor((Math.min(a[1], b[1]) - pad) / 20);
    const hiZ = Math.floor((Math.max(a[1], b[1]) + pad) / 20);
    for (let x = loX; x <= hiX; x++)
      for (let z = loZ; z <= hiZ; z++) callback(x + "," + z);
  }
  for (const [a, b, , , profile] of roads) {
    if (
      profile?.deck ||
      profile?.tunnel ||
      Math.min(a[0], b[0]) > focus.x + 175 ||
      Math.max(a[0], b[0]) < focus.x - 175 ||
      Math.min(a[1], b[1]) > focus.z + 175 ||
      Math.max(a[1], b[1]) < focus.z - 175
    )
      continue;
    const lane = { a, b, margin: roadWidth(profile) / 2 + 0.38 };
    visit(a, b, lane.margin, (key) => {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(lane);
    });
  }
  function sidewalk(x, z, dx, dz, length) {
    const at = (t) => [x + t * dx, z + t * dz];
    const p = at(0),
      q = at(length);
    if (distance(...at(length / 2)) > 100) return;
    const nearby = new Set();
    visit(p, q, 0, (key) => {
      for (const lane of cells.get(key) ?? []) nearby.add(lane);
    });
    const blocked = [...nearby].filter((r) => gap(p, q, r.a, r.b) < r.margin);
    if (!blocked.length) return add(x, z, dx, dz, length, false);
    // Retain the clear stretches on either side. A whole metre is excluded
    // even when a road only clips the end of it.
    let start = 0;
    for (let i = 0; i < length; i++) {
      const end = Math.min(i + 1, length);
      const a = at(i),
        b = at(end);
      if (blocked.some((r) => gap(a, b, r.a, r.b) < r.margin)) {
        if (i - start >= 7) add(...at(start), dx, dz, i - start, false);
        start = end;
      }
    }
    if (length - start >= 7) add(...at(start), dx, dz, length - start, false);
  }
  function add(x, z, dx, dz, length, crossing) {
    const mx = x + (dx * length) / 2,
      mz = z + (dz * length) / 2;
    if (distance(mx, mz) > 100) return;
    for (const b of lots) {
      if (
        b.x1 < mx - length / 2 ||
        b.x0 > mx + length / 2 ||
        b.z1 < mz - length / 2 ||
        b.z0 > mz + length / 2
      )
        continue;
      for (let i = 0; i <= Math.ceil(length); i++)
        if (inside(x + dx * i, z + dz * i, b.ring)) return;
    }
    const id = [x, z, dx, dz, length].map((n) => n.toFixed(2)).join("/");
    results.push({
      id,
      x,
      z,
      dx,
      dz,
      length,
      crossing,
      rank: distance(mx, mz) - (crossing ? 13 : 0),
    });
  }
  for (const [a, b, , , profile] of tiles.flatMap((t) => t.walks ?? t.roads)) {
    if (
      !profile ||
      profile.deck ||
      profile.ramp ||
      ["motorway", "trunk", "service"].includes(profile.kind)
    )
      continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 21 || distance(a[0], a[1]) > 150) continue;
    const dx = (b[0] - a[0]) / length,
      dz = (b[1] - a[1]) / length;
    for (const sign of [-1, 1]) {
      const parking =
        !away &&
        Math.abs(a[0]) < 1 &&
        Math.abs(b[0]) < 1 &&
        a[1] > -90 &&
        a[1] < 43 &&
        dz * sign > 0;
      const offset = sign * (roadWidth(profile) / 2 + (parking ? 3.65 : 1.05));
      sidewalk(
        a[0] + dx * 6 - dz * offset,
        a[1] + dz * 6 + dx * offset,
        dx,
        dz,
        length - 12,
      );
    }
  }
  for (const point of tiles.flatMap((t) => t.crossings ?? [])) {
    const [x,z]=point;
    if (distance(x, z) > 100) continue;
    const road = closest([x, z], roads);
    if (!road || road.gap > 1) continue;
    const [a,b,,,profile]=road.segment;
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const [,,dx=(b[1]-a[1])/length,dz=(a[0]-b[0])/length,before=roadWidth(profile)/2,after=before]=point;
    add(x-dx*(before+1),z-dz*(before+1),dx,dz,before+after+2,true);
  }
  return results.sort((a, b) => a.rank - b.rank);
}

export function people(scene, stream, rules) {
  const crowd = new Map(),
    density = document.getElementById("population");
  const coats = [0x254758, 0x943e29, 0xb09364, 0x3c6353, 0x536287, 0x383a42];
  const skin = [0xd89a6b, 0x865336, 0xdcb091, 0x684634];
  let revision = -1,
    last = "",
    lastFocus;
  const boxes = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial(),
    512,
  );
  const heads = new T.InstancedMesh(
    new T.SphereGeometry(0.5, 9, 7),
    new T.MeshStandardMaterial(),
    512,
  );
  const limbs = new T.InstancedMesh(
    new T.CapsuleGeometry(0.5, 2, 3, 9).scale(1, 1 / 3, 1),
    new T.MeshStandardMaterial({ roughness: 0.89 }),
    384,
  );
  const batches = [boxes, heads, limbs];
  for (const mesh of batches) {
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(mesh);
  }
  const dummy = new T.Object3D(),
    root = new T.Object3D(),
    paint = new T.Color();
  function part(mesh, color, x, y, z, w, h, d, angle = 0) {
    const i = mesh.count++;
    dummy.position.set(x, y, z);
    dummy.scale.set(w, h, d);
    dummy.rotation.x = angle;
    dummy.updateMatrix();
    dummy.matrix.premultiply(root.matrix);
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, paint.set(color));
  }
  function human(
    x,
    y,
    z,
    heading,
    seed,
    phase,
    pace,
    crouch = false,
    player = false,
  ) {
    root.position.set(x, y, z);
    root.rotation.y = heading;
    root.scale.setScalar(0.94 + (seed % 7) * 0.018);
    root.updateMatrix();
    const shirt = coats[seed % coats.length],
      face = skin[seed % skin.length];
    const swing = Math.sin(phase) * Math.min(0.61, pace * 0.29);
    const hip = (crouch ? 0.54 : 0.877) - 0.055 * Math.abs(swing);
    const lean = crouch ? -0.38 : -Math.min(0.21, pace * 0.03);
    const shoulders = hip + 0.487 * Math.cos(lean);
    const front = 0.487 * Math.sin(lean);
    const hair = [0x493024, 0x281f1a, 0x815535, 0x4e4543][seed % 4];
    const trousers = [0x233245, 0x293344, 0x413833][seed % 3];
    part(
      limbs,
      shirt,
      0,
      (hip + shoulders) / 2,
      front / 2,
      0.398,
      0.648,
      0.261,
      lean,
    );
    part(heads, shirt, 0, shoulders - 0.015, front, 0.462, 0.201, 0.266, lean);
    part(limbs, face, 0, shoulders + 0.096, front, 0.137, 0.21, 0.13);
    part(heads, face, 0, shoulders + 0.23, front - 0.023, 0.241, 0.303, 0.265);
    part(heads, hair, 0, shoulders + 0.308, front + 0.003, 0.262, 0.19, 0.291);
    part(heads, hair, 0, shoulders + 0.242, front + 0.063, 0.235, 0.214, 0.17);
    for (const side of [-1, 1]) {
      part(
        heads,
        face,
        side * 0.117,
        shoulders + 0.222,
        front - 0.01,
        0.034,
        0.066,
        0.04,
      );
      part(
        heads,
        0x251f1f,
        side * 0.049,
        shoulders + 0.234,
        front - 0.144,
        0.025,
        0.021,
        0.014,
      );
    }
    if (player || seed % 3 === 0) {
      const packZ = front / 2 + 0.15;
      part(limbs, 0x192e38, 0, hip + 0.256, packZ, 0.323, 0.455, 0.204, lean);
      part(
        limbs,
        0x34505b,
        0,
        hip + 0.189,
        packZ + 0.076,
        0.29,
        0.243,
        0.105,
        lean,
      );
      part(
        boxes,
        0xf6ac58,
        0,
        hip + 0.307,
        packZ + 0.116,
        0.085,
        0.027,
        0.019,
        lean,
      );
      for (const side of [-1, 1]) {
        part(
          limbs,
          0x1c303a,
          side * 0.132,
          hip + 0.332,
          front / 2 - 0.106,
          0.053,
          0.42,
          0.05,
          lean,
        );
        part(
          heads,
          0x1c303a,
          side * 0.132,
          shoulders + 0.041,
          front,
          0.056,
          0.083,
          0.228,
          lean,
        );
      }
    }
    for (const side of [-1, 1]) {
      const step = side * swing;
      // Solve each two-link leg to keep the supporting shoe on the pavement.
      const lift =
        Math.max(0, side * Math.cos(phase)) * Math.min(0.21, pace * 0.065);
      const ankleY = 0.071 + lift;
      const ankleZ = -step * (crouch ? 0.26 : 0.61);
      const dy = hip - ankleY;
      const bend = Math.acos(Math.min(1, Math.hypot(dy, ankleZ) / 0.82));
      const axis = Math.atan2(-ankleZ, dy);
      const thigh = axis + bend,
        shin = axis - bend;
      const kneeY = hip - 0.41 * Math.cos(thigh),
        kneeZ = -0.41 * Math.sin(thigh);
      const offset = side * 0.096;
      part(
        limbs,
        trousers,
        offset,
        (hip + kneeY) / 2,
        kneeZ / 2,
        0.17,
        0.53,
        0.187,
        thigh,
      );
      part(
        limbs,
        trousers,
        offset,
        (kneeY + ankleY) / 2,
        (kneeZ + ankleZ) / 2,
        0.138,
        0.49,
        0.155,
        shin,
      );
      part(heads, 0x272726, offset, ankleY, ankleZ - 0.045, 0.151, 0.13, 0.296);
      part(
        heads,
        0xcac5b6,
        offset,
        ankleY - 0.045,
        ankleZ - 0.05,
        0.153,
        0.05,
        0.293,
      );
      const arm = -step - 0.09,
        fore = arm + 0.28 + Math.min(0.78, pace * 0.134);
      const elbowY = shoulders - 0.282 * Math.cos(arm),
        elbowZ = front - 0.282 * Math.sin(arm);
      const handY = elbowY - 0.275 * Math.cos(fore),
        handZ = elbowZ - 0.275 * Math.sin(fore);
      part(
        limbs,
        shirt,
        side * 0.229,
        (shoulders + elbowY) / 2,
        (front + elbowZ) / 2,
        0.139,
        0.397,
        0.149,
        arm,
      );
      part(
        limbs,
        shirt,
        side * 0.23,
        (elbowY + handY) / 2,
        (elbowZ + handZ) / 2,
        0.115,
        0.344,
        0.122,
        fore,
      );
      part(
        heads,
        face,
        side * 0.229,
        handY - 0.034,
        handZ - 0.016,
        0.105,
        0.147,
        0.109,
        fore,
      );
    }
  }
  function update(dt, focus, hour, cars, player) {
    const count = Math.min(28, Number(density.value));
    const key = [count, hour < 6 || hour >= 21].join("/");
    if (
      revision !== stream.revision() ||
      last !== key ||
      !lastFocus ||
      Math.hypot(focus.x - lastFocus.x, focus.z - lastFocus.z) > 30
    ) {
      revision = stream.revision();
      last = key;
      lastFocus = { x: focus.x, z: focus.z };
      const limit = hour < 6 || hour >= 21 ? Math.floor(count / 3) : count;
      const walks = limit ? paths(stream.maps(), focus).slice(0, limit) : [];
      const ids = new Set(walks.map((p) => p.id));
      for (const id of crowd.keys()) if (!ids.has(id)) crowd.delete(id);
      for (const path of walks) {
        if (crowd.has(path.id)) continue;
        const seed = Math.abs(Math.floor(path.x * 913 + path.z * 31));
        const at = path.crossing ? 0 : (0.15 + (seed % 71) / 100) * path.length;
        crowd.set(path.id, {
          ...path,
          seed,
          at,
          dir: 1,
          phase: at * 4,
          wait: path.crossing ? 2 : 0,
        });
      }
    }
    const obstacles = [];
    for (const p of crowd.values()) {
      p.wait = Math.max(0, p.wait - dt);
      let x = p.x + p.dx * p.at,
        z = p.z + p.dz * p.at;
      if (p.crossing && (p.at === 0 || p.at === p.length)) {
        const traffic = [player, ...cars];
        if(rules && !rules.canCross(p))p.wait=Math.max(p.wait,0.4);
        if (
          traffic.some(
            (c) =>
              Math.hypot(x - c.x, z - c.z) <
              Math.min(33, 5 + 2 * Math.hypot(c.vx ?? 0, c.vz ?? 0)),
          )
        )
          p.wait = Math.max(p.wait, 0.4);
      }
      p.pace = p.wait ? 0 : 1.1 + 0.085 * (p.seed % 7);
      p.at = T.MathUtils.clamp(p.at + dt * p.pace * p.dir, 0, p.length);
      if ((p.at === 0 && p.dir < 0) || (p.at === p.length && p.dir > 0)) {
        p.dir *= -1;
        p.wait = p.crossing ? 16 + (p.seed % 19) : 1.6;
      }
      p.phase += dt * p.pace * 4.8;
      x = p.x + p.dx * p.at;
      z = p.z + p.dz * p.at;
      p.ground = stream.height({ x, z });
      if (!Number.isFinite(p.ground)) continue;
      if (p.crossing && p.at > 0 && p.at < p.length)
        obstacles.push({ x, z, y: p.ground, walker: true });
    }
    return obstacles;
  }
  let gait = 0;
  function render(origin, avatar, yaw, dt, crouch) {
    boxes.visible = heads.visible = limbs.visible = true;
    boxes.count = heads.count = limbs.count = 0;
    for (const p of crowd.values()) {
      if (!Number.isFinite(p.ground)) continue;
      human(
        p.x + p.dx * p.at - origin.x,
        p.ground + 0.02,
        p.z + p.dz * p.at - origin.z,
        Math.atan2(-p.dir * p.dx, -p.dir * p.dz),
        p.seed,
        p.phase,
        p.pace,
      );
    }
    if (avatar) {
      const speed = Math.hypot(avatar.velocity.x, avatar.velocity.z);
      gait += dt * speed * 2.85;
      human(
        avatar.position.x - origin.x,
        avatar.position.y - 0.35,
        avatar.position.z - origin.z,
        yaw,
        1,
        gait,
        speed,
        crouch,
        true,
      );
    }
    for (const mesh of batches) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    density.dataset.count = crowd.size;
  }
  return {
    update,
    render,
    hide: () => {
      boxes.visible = heads.visible = limbs.visible = false;
    },
  };
}
