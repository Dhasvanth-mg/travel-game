import * as T from "three";
import { Vec3, RaycastResult } from "cannon-es";
import { world } from "./physics.js";

export const modes = ["Chase", "Hood", "Driver"];
const heading = new T.Euler(0, 0, 0, "YXZ"),
  aim = new T.Vector3(),
  arm = new T.Vector3();
const from = new Vec3(),
  to = new Vec3(),
  hit = new RaycastResult();

export function cameraRig(camera, canvas) {
  const view = { mode: 0, pitch: 0, range: 6.3 };
  canvas.onwheel = (event) => {
    event.preventDefault();
    view.range = T.MathUtils.clamp(
      view.range * Math.exp(event.deltaY * 0.001),
      4.75,
      12,
    );
  };
  let trail = null,
    before = 0;
  // Ease after the car through turns; jumps such as loading snap straight.
  function follow(target) {
    const now = performance.now(),
      dt = Math.min(0.1, (now - before) / 1000);
    before = now;
    const turn =
      trail === null
        ? 0
        : Math.atan2(Math.sin(target - trail), Math.cos(target - trail));
    trail =
      trail === null || Math.abs(turn) > 1.2
        ? target
        : trail + turn * (1 - Math.exp(-dt * 7));
    return trail;
  }
  function hood(body, yaw, pitch) {
    camera.position
      .set(0, 0.623, -1.005)
      .applyQuaternion(body.quaternion)
      .add(body.position);
    camera.rotation.set(-0.12 + pitch, yaw, 0, "YXZ");
    camera.quaternion.premultiply(body.quaternion);
  }
  function position(body, origin, yaw) {
    if (view.mode === 2) {
      camera.position
        .set(-0.35, 0.635, 0.235)
        .applyQuaternion(body.quaternion)
        .add(body.position);
      camera.rotation.set(-0.191 + view.pitch, yaw, 0, "YXZ");
      camera.quaternion.premultiply(body.quaternion);
      return;
    }
    if (view.mode === 1) return hood(body, yaw, view.pitch);
    const angle =
      follow(heading.setFromQuaternion(body.quaternion, "YXZ").y) + yaw;
    const pitch = 0.29 + view.pitch;
    aim.copy(body.position);
    aim.y += 0.59;
    arm.set(
      Math.cos(pitch) * Math.sin(angle),
      Math.sin(pitch),
      Math.cos(pitch) * Math.cos(angle),
    );
    from.set(aim.x + origin.x, aim.y, aim.z + origin.z);
    to.set(
      from.x + arm.x * view.range,
      from.y + arm.y * view.range,
      from.z + arm.z * view.range,
    );
    const blocked = world.raycastClosest(
      from,
      to,
      { collisionFilterMask: 1 },
      hit,
    );
    const distance = blocked ? Math.max(0.25, hit.distance - 0.22) : view.range;
    if (distance < 2.45) return hood(body, 0, 0);
    camera.position.copy(aim).addScaledVector(arm, distance);
    aim.y += Math.max(-0.3, (distance - 5) * 0.101);
    camera.lookAt(aim);
  }
  return { view, position };
}
