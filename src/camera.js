import * as T from "three";
import { Vec3, RaycastResult } from "cannon-es";
import { world } from "./physics.js";

export const modes = ["Chase", "Hood", "Driver", "Aerial"];
const heading = new T.Euler(0, 0, 0, "YXZ"),
  aim = new T.Vector3(),
  arm = new T.Vector3();
const from = new Vec3(),
  to = new Vec3(),
  hit = new RaycastResult();

export function cameraRig(camera, canvas) {
  const view = { mode: 0, pitch: 0, range: 6.3, height: 92 };
  canvas.onwheel = (event) => {
    event.preventDefault();
    if (view.mode === 3) {
      view.height = T.MathUtils.clamp(
        (view.height ?? 92) * Math.exp(event.deltaY * 0.001),
        25,
        180,
      );
      return;
    }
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
  // `pace` runs from 0 to 1 and pulls the chase camera down and in.
  function position(body, origin, yaw, pace = 0) {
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
    if (view.mode === 3) {
      const tilt = T.MathUtils.clamp(0.38 - view.pitch, 0.015, 0.83);
      const height = view.height ?? 92;
      const reach = height * Math.tan(tilt);
      camera.position.copy(body.position);
      camera.position.y += height;
      camera.position.x += Math.sin(angle) * reach;
      camera.position.z += Math.cos(angle) * reach;
      camera.rotation.set(tilt - Math.PI / 2, angle, 0, "YXZ");
      return;
    }
    const pitch = 0.27 - 0.08 * pace + view.pitch,
      range = view.range * (1 - 0.13 * pace);
    aim.copy(body.position);
    aim.y += 0.59;
    arm.set(
      Math.cos(pitch) * Math.sin(angle),
      Math.sin(pitch),
      Math.cos(pitch) * Math.cos(angle),
    );
    from.set(aim.x + origin.x, aim.y, aim.z + origin.z);
    to.set(
      from.x + arm.x * range,
      from.y + arm.y * range,
      from.z + arm.z * range,
    );
    const blocked = world.raycastClosest(
      from,
      to,
      { collisionFilterMask: 1 | 8 },
      hit,
    );
    const distance = blocked ? Math.max(0.25, hit.distance - 0.22) : range;
    if (distance < 2.45) return hood(body, 0, 0);
    camera.position.copy(aim).addScaledVector(arm, distance);
    aim.y += Math.max(-0.3, (distance - 5) * 0.101);
    camera.lookAt(aim);
    // A shiver at speed, from the road coming through.
    const shake = Math.max(0, pace - 0.35) * 0.028;
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
  }
  return { view, position };
}
