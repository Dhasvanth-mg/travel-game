import { setup, tireGrip, consume, presets } from "./setup.js";
import { spec, drive, transmission } from "./drivetrain.js";
import * as C from "cannon-es";
const V = C.Vec3;
// Cannon can reject both adjacent triangles on a shared edge. Retry a
// missed suspension ray a fraction of a millimetre inside the next face.
export class DrivingWorld extends C.World {
  rayTest(from, to, result) {
    super.rayTest(from, to, result);
    if (!(result instanceof C.RaycastResult) || result.hasHit || to.y >= from.y)
      return;
    const offset = new V(0.0002, 0, 0.0001);
    super.rayTest(from.vadd(offset), to.vadd(offset), result);
    if (result.hasHit) result.hitPointWorld.vsub(offset, result.hitPointWorld);
  }
}
export const world = new DrivingWorld({ gravity: new V(0, -9.81, 0) });
// A dense city has thousands of walls, so they are filed by where they stand and
// only what moves is kept in a list.
const CELL = 24;
class Streets extends C.Broadphase {
  cells = new Map();
  moving = new Set();
  stamp = 0;
  each(aabb, visit) {
    for (
      let i = Math.floor(aabb.lowerBound.x / CELL);
      i <= Math.floor(aabb.upperBound.x / CELL);
      i++
    )
      for (
        let j = Math.floor(aabb.lowerBound.z / CELL);
        j <= Math.floor(aabb.upperBound.z / CELL);
        j++
      )
        visit(i * 1048576 + j);
  }
  insert(body) {
    if (body.type !== C.Body.STATIC) return this.moving.add(body);
    body.updateAABB();
    const [shape] = body.shapes;
    if (shape instanceof C.Heightfield) {
      // The library calls these infinitely large. A ground tile is square and
      // reaches toward negative Z from its corner.
      const span = (shape.data.length - 1) * shape.elementSize,
        { x, z } = body.position;
      body.aabb.lowerBound.set(x, -1e5, z - span);
      body.aabb.upperBound.set(x + span, 1e5, z);
    }
    body.filed = [];
    this.each(body.aabb, (key) => {
      if (!this.cells.has(key)) this.cells.set(key, new Set());
      this.cells.get(key).add(body);
      body.filed.push(key);
    });
  }
  delete(body) {
    this.moving.delete(body);
    for (const key of body.filed ?? []) {
      const cell = this.cells.get(key);
      cell?.delete(body);
      if (cell && !cell.size) this.cells.delete(key);
    }
    body.filed = null;
  }
  aabbQuery(world, aabb, result = []) {
    const stamp = ++this.stamp;
    this.each(aabb, (key) => {
      for (const b of this.cells.get(key) ?? []) {
        if (b.seen === stamp) continue;
        b.seen = stamp;
        if (b.aabb.overlaps(aabb)) result.push(b);
      }
    });
    for (const b of this.moving) {
      if (b.aabbNeedsUpdate) b.updateAABB();
      if (b.aabb.overlaps(aabb)) result.push(b);
    }
    return result;
  }
  collisionPairs(world, first, second) {
    for (const a of this.moving) {
      if (a.type !== C.Body.DYNAMIC) continue;
      if (a.aabbNeedsUpdate) a.updateAABB();
      for (const b of this.aabbQuery(world, a.aabb)) {
        if (a === b || (b.type === C.Body.DYNAMIC && b.id < a.id)) continue;
        if (this.needBroadphaseCollision(a, b))
          this.intersectionTest(a, b, first, second);
      }
    }
  }
}
world.broadphase = new Streets();
world.addEventListener("addBody", ({ body }) => world.broadphase.insert(body));
world.addEventListener("removeBody", ({ body }) =>
  world.broadphase.delete(body),
);
// The default contact table grows with the square of the body count and is
// cleared every step.
world.collisionMatrix = new C.ObjectCollisionMatrix();
world.collisionMatrixPrevious = new C.ObjectCollisionMatrix();
// Ground and road decks, which a shoved car rides on rather than collides with.
export const GROUND = 8;
export function box(x, y, z, w, h, d, angle = 0, mass = 0) {
  const b = new C.Body({
    mass,
    material: world.defaultMaterial,
    position: new V(x, y, z),
    shape: new C.Box(new V(w / 2, h / 2, d / 2)),
  });
  b.quaternion.setFromAxisAngle(new V(0, 1, 0), angle);
  world.addBody(b);
  return b;
}
// A sloping piece of bridge: deck, rail or pillar.
export function slab(x, y, z, w, h, d, yaw, pitch) {
  const b = new C.Body({
    material: world.defaultMaterial,
    position: new V(x, y, z),
    shape: new C.Box(new V(w / 2, h / 2, d / 2)),
  });
  b.quaternion.setFromEuler(pitch, yaw, 0, "YXZ");
  if (h < 0.9 && w > 2) b.collisionFilterGroup = GROUND;
  world.addBody(b);
  return b;
}
export const car = box(1.8, 1, 0, 1.84, 0.78, 4.2, 0, 1200);
car.collisionFilterGroup = 2;
car.linearDamping = 0.01;
// Glancing off a wall should slide, not snag.
car.material = new C.Material("bodywork");
world.addContactMaterial(
  new C.ContactMaterial(car.material, world.defaultMaterial, {
    friction: 0.08,
    restitution: 0.18,
  }),
);
// What damage has done to the running gear.
export const wear = { engine: 1, pull: 0 };
export const rig = new C.RaycastVehicle({
  chassisBody: car,
  indexRightAxis: 0,
  indexUpAxis: 1,
  indexForwardAxis: 2,
});
world.removeBody(car);
for (const z of [-1.34, 1.34])
  for (const x of [-0.86, 0.86])
    rig.addWheel({
      radius: spec.radius,
      directionLocal: new V(0, -1, 0),
      axleLocal: new V(1, 0, 0),
      chassisConnectionPointLocal: new V(x, 0, z),
      suspensionRestLength: 0.4,
      suspensionStiffness: 35,
      dampingCompression: 4,
      dampingRelaxation: 5,
      frictionSlip: 2,
      rollInfluence: 0.08,
    });
rig.addToWorld(world);
export const foot = new C.Body({
  material: new C.Material({ friction: 0 }),
  mass: 75,
  shape: new C.Sphere(0.36),
  fixedRotation: true,
});
world.addContactMaterial(
  new C.ContactMaterial(foot.material, world.defaultMaterial, { friction: 0 }),
);
export function jump() {
  const grounded = world.contacts.some(
    (c) => (c.bi === foot && c.ni.y < -0.6) || (c.bj === foot && c.ni.y > 0.6),
  );
  if (grounded && foot.velocity.y < 0.5) {
    foot.velocity.y = 4.6;
    return true;
  }
  return false;
}
export function tick(keys, walking, yaw, wet) {
  const gas = +!!keys.w - !!keys.s || keys.pad?.gas || 0;
  const turn = +!!keys.a - !!keys.d || keys.pad?.turn || 0;
  if (walking) {
    const pace =
      (keys.z || keys.pad?.crouch
        ? 1.35
        : keys.shift || keys.pad?.sprint
          ? 6.7
          : 4) / Math.max(1, Math.hypot(gas, turn));
    foot.velocity.x = -pace * (Math.sin(yaw) * gas + Math.cos(yaw) * turn);
    foot.velocity.z = pace * (Math.sin(yaw) * turn - Math.cos(yaw) * gas);
  }
  const speed = -car.vectorToLocalFrame(car.velocity).z;
  const pedal = walking ? 0 : (keys.pad?.pedal ?? 0);
  const lock = !walking && !!(keys.shift || keys.pad?.handbrake);
  const { braking, force } = transmission(
    speed,
    walking || pedal > 0.02 ? 0 : gas,
    walking ? 0 : turn,
    walking || keys[" "] || keys.pad?.brake,
    1 / 90,
  );
  drive.braking = braking || pedal > 0.02 || lock;
  drive.handbrake = lock;
  const rear = drive.slide ?? 0;
  drive.slide = Math.max(0, Math.min(1, rear + (lock ? 1 / 10 : -1 / 29)));
  // Air and rolling resistance set the top speed; a little downforce keeps the
  // car planted when it gets there.
  const vx = car.velocity.x,
    vz = car.velocity.z,
    pace = Math.hypot(vx, vz);
  if (pace > 0.5) {
    const drag = 0.4 * pace * pace + 180;
    car.force.x -= (vx / pace) * drag;
    car.force.z -= (vz / pace) * drag;
    car.force.y -= 0.3 * pace * pace;
  }
  // Reduce the yaw overshoot on a quick handbrake release. Countersteering
  // brings the rear tyres back in line more quickly than holding lock.
  if (
    drive.slide > 0 &&
    rig.wheelInfos.slice(2).some((w) => w.raycastResult.hasHit)
  ) {
    const rate = car.angularVelocity.y;
    car.torque.y -= car.inertia.y * rate * (turn * rate < 0 ? 8 : 2.85);
  }
  const power =
    setup.fuel > 0
      ? force * presets.engine[setup.engine] * (0.35 + 0.65 * wear.engine)
      : 0;
  consume(power, pace, 1 / 90, walking);
  // Gravity on the load behind the axle centre also pitches the body.
  if (setup.payload) {
    const offset = car.vectorToWorldFrame(new V(0, 0.12, 1.18));
    offset.cross(new V(0, -setup.payload * 9.81, 0), offset);
    car.torque.vadd(offset, car.torque);
  }
  // Bent steering pulls to one side once rolling.
  const pull = wear.pull * Math.min(1, pace / 12);
  for (let i = 0; i < 4; i++) {
    const rearWheel = i >= 2;
    const slip = rearWheel ? drive.slide : 0;
    rig.wheelInfos[i].frictionSlip = tireGrip(wet) * (1 - 0.79 * slip);
    // With no pedal held a near-stationary car stays put, even on a hill.
    rig.setBrake(
      lock && rearWheel
        ? 70
        : braking
          ? 45
          : pedal > 0.02
            ? 45 * pedal
            : !gas && pace < 1.2
              ? 16
              : 0,
      i,
    );
    rig.applyEngineForce(lock && rearWheel ? 0 : power / 4, i);
    if (i < 2) rig.setSteeringValue(drive.angle + pull, i);
  }
  world.step(1 / 90);
}
