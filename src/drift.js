import * as T from "three";
import { puff } from "./damage.js";

export function driftScore() {
  let total = 0,
    best = 0,
    chain = 0,
    angle = 0,
    quiet = 0,
    show = 0,
    last = 0,
    seconds = 0;
  const clear = () => {
    chain = seconds = quiet = 0;
  };
  function update(dt, forward, side, grounded, crash = false) {
    angle = (Math.abs(Math.atan2(side, forward)) * 180) / Math.PI;
    const speed = Math.hypot(forward, side);
    show = Math.max(0, show - dt);
    if (crash || (speed > 5 && angle > 78)) {
      clear();
      show = 0;
      return false;
    }
    if (grounded && speed > 7 && forward > 3 && angle >= 9 && angle < 70) {
      seconds += dt;
      chain +=
        ((dt * speed * Math.min(45, angle)) / 4) *
        (1 + Math.min(2, seconds / 3));
      quiet = 0;
      show = 0;
      return true;
    }
    if (chain && (quiet += dt) > 0.72) {
      if (grounded && angle < 9 && seconds >= 0.14) {
        last = Math.round(chain);
        best = Math.max(best, last);
        total += last;
        show = 2;
      }
      clear();
    }
    return false;
  }
  return {
    update,
    reset(save) {
      clear();
      show = 0;
      total = save?.total ?? 0;
      best = save?.best ?? 0;
    },
    snapshot: () => ({ total, best }),
    report: () => ({
      chain: Math.round(chain),
      last: show ? last : 0,
      angle: Math.round(angle),
    }),
  };
}
export function drift(scene, vehicle, rig) {
  const panel = document.getElementById("drift"),
    score = driftScore(),
    smoke = [];
  let texture,
    clock = 0,
    index = 0,
    hit = false;
  function update(dt, origin, walking, rain) {
    const v = vehicle.vectorToLocalFrame(vehicle.velocity);
    const grounded =
      !walking && rig.wheelInfos.slice(2).every((w) => w.raycastResult.hasHit);
    const sliding = score.update(dt, -v.z, v.x, grounded, hit);
    hit = false;
    const { chain, last, angle } = score.report();
    panel.hidden = !chain && !last;
    panel.textContent = chain
      ? "Drift  " + angle + "°  ·  " + chain + " pts"
      : last
        ? "Drift  +" + last
        : "";
    panel.dataset.points = chain || last;
    clock += dt;
    if (sliding && clock > 0.048) {
      texture ??= puff();
      clock = 0;
      for (const w of rig.wheelInfos.slice(2)) {
        let cloud = smoke[index];
        if (!cloud) {
          cloud = smoke[index] = new T.Sprite(
            new T.SpriteMaterial({
              map: texture,
              depthWrite: false,
              transparent: true,
              color: 0xd2d4d6,
            }),
          );
          scene.add(cloud);
          cloud.at = new T.Vector3();
        }
        cloud.at.copy(w.raycastResult.hitPointWorld);
        cloud.age = 0;
        cloud.visible = true;
        index = (index + 1) % 40;
      }
    }
    for (const c of smoke)
      if (c.visible) {
        c.age += dt;
        c.at.y += dt * 0.68;
        c.position.copy(c.at).sub(origin);
        c.scale.setScalar(0.56 + c.age * 1.8);
        c.material.opacity =
          (rain ? 0.22 : 0.42) * Math.max(0, 1 - c.age / 1.1);
        if (c.age >= 1.1) c.visible = false;
      }
  }
  const hide = () => smoke.forEach((c) => (c.visible = false));
  return {
    update,
    hide,
    snapshot: score.snapshot,
    crash() {
      hit = true;
    },
    restore(save) {
      hide();
      hit = false;
      clock = 0;
      score.reset(save);
    },
  };
}
