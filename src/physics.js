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
world.broadphase = new C.SAPBroadphase(world);
export function box(x, y, z, w, h, d, angle = 0, mass = 0) {
  const b = new C.Body({
    mass,
    position: new V(x, y, z),
    shape: new C.Box(new V(w / 2, h / 2, d / 2)),
  });
  b.quaternion.setFromAxisAngle(new V(0, 1, 0), angle);
  world.addBody(b);
  return b;
}
export const car = box(1.8, 1, 0, 1.84, 0.78, 4.2, 0, 1200);
car.collisionFilterGroup = 2;
car.linearDamping = 0.09;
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
export function tick(keys, walking, yaw, wet) {
  const gas = +!!keys.w - !!keys.s,
    turn = +!!keys.a - !!keys.d;
  if (walking) {
    foot.velocity.x = -4 * (Math.sin(yaw) * gas + Math.cos(yaw) * turn);
    foot.velocity.z = 4 * (Math.sin(yaw) * turn - Math.cos(yaw) * gas);
  }

  const speed = -car.vectorToLocalFrame(car.velocity).z;
  const { braking, force } = transmission(
    speed,
    walking ? 0 : gas,
    walking ? 0 : turn,
    walking || keys[" "],
    1 / 90,
  );
  drive.braking = braking;
  for (let i = 0; i < 4; i++) {
    rig.wheelInfos[i].frictionSlip = wet ? 1 : 2;
    rig.setBrake(braking ? 35 : 0, i);
    rig.applyEngineForce(force / 4, i);
    if (i < 2) rig.setSteeringValue(drive.angle, i);
  }
  world.step(1 / 90);
}
