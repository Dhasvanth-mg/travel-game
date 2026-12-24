import * as T from "three";
import { cruiser } from "./patrol.js";
import { finishes } from "./vehicle.js";

// A call uses an ordinary traffic vehicle. It remains subject to signals,
// traffic queues, collisions and the same loaded road network as other cars.
export function duty(scene, body, traffic) {
  const panel = document.getElementById("call");
  const shell = [];
  body.traverse((m) => {
    if (m.material === finishes.paint) shell.push(m);
  });
  const black = finishes.paint.clone();
  black.color.set(0x0b1725);
  let kit,
    lit = false;
  const mark = new T.Mesh(
    new T.ConeGeometry(0.79, 1.12, 4).rotateX(Math.PI),
    new T.MeshBasicMaterial({ color: 0xff5f32 }),
  );
  mark.material.color.multiplyScalar(2);
  scene.add(mark);
  mark.visible = false;
  const defaults = () => ({
    active: false,
    siren: true,
    stopped: 0,
    takedowns: 0,
    blocked: 0,
    intercept: false,
    lost: 0,
    hold: 0,
    close: 0,
    wait: 0,
    clock: 0,
    reason: "",
    resume: null,
  });
  let s = defaults(),
    target;
  function outfit(enabled, siren, time) {
    if (enabled && !kit) {
      kit = cruiser(new T.Group());
      body.add(kit.car);
    }
    if (kit) kit.car.visible = enabled;
    if (enabled !== lit) {
      for (const m of shell) m.material = enabled ? black : finishes.paint;
      lit = enabled;
    }
    if (enabled) kit.flash(time, siren);
  }
  function release() {
    traffic.release(target);
    target = null;
    mark.visible = false;
    s.resume = null;
    s.blocked = s.hold = s.close = 0;
    s.intercept = false;
  }
  function toggle() {
    release();
    s.nextScan = 0;
    s.active = !s.active;
    s.siren = true;
    s.wait = 0;
    panel.hidden = !s.active;
    outfit(s.active, s.siren, s.clock);
  }
  function end(caught) {
    if (caught) s.stopped++;
    else s.lost++;
    if (caught && s.intercept) s.takedowns++;
    s.reason = !caught
      ? "Vehicle lost"
      : s.intercept
        ? "Takedown confirmed"
        : "Driver detained";
    s.wait = 5;
    release();
    display(s.reason, "Stops " + s.stopped + " · Lost " + s.lost, "result");
  }
  function display(title, tip, phase, distance) {
    panel.hidden = false;
    panel.dataset.mode = phase;
    panel.dataset.stopped = s.stopped;
    panel.dataset.takedowns = s.takedowns;
    panel.dataset.distance = distance == null ? "" : Math.round(distance);
    panel.querySelector("b").textContent = title;
    panel.querySelector("span").textContent = tip;
  }
  function update(dt, p, forward, speed, walking, origin) {
    if (!s.active) return;
    s.clock += dt;
    outfit(true, s.siren, s.clock);
    if (s.wait > 0) {
      s.wait -= dt;
      return display(
        s.reason,
        "Stops " +
          s.stopped +
          " · Lost " +
          s.lost +
          " · Next call " +
          Math.ceil(s.wait) +
          " s",
        "result",
      );
    }
    if (!target && !walking && s.clock >= (s.nextScan ?? 0)) {
      s.nextScan = s.clock + 0.65;
      const dir = s.resume?.forward ?? forward;
      target = traffic.dispatch(p, dir, s.resume, (s.stopped + s.lost + 2) % 6);
      if (target) {
        target.yielding = !!s.resume?.yielding;
        target.fleeing = (s.stopped + s.lost) % 2 === 1;
        if (target.fleeing && !s.resume) target.speed = target.edge.limit + 9;
        s.ticket =
          s.resume?.ticket ??
          Math.round(target.speed * 3.6) +
            " in a " +
            Math.round(target.edge.limit * 3.6) +
            " km/h zone";
        s.resume = null;
      } else if (s.resume) {
        s.resume = null;
        s.close = s.hold = 0;
      }
    }
    if (!target)
      return display(
        "On duty",
        "Drive to a mapped street · 6 ends shift",
        "search",
      );
    const d = Math.hypot(p.x - target.x, p.z - target.z);
    if (d > 155 || !traffic.cars().includes(target)) {
      end(false);
      return;
    }
    mark.visible = true;
    mark.position
      .set(target.x, target.y + 3 + 0.18 * Math.sin(s.clock * 4), target.z)
      .sub(origin);
    mark.rotation.y = s.clock * 1.8;
    const close = d < 25 && Math.abs(p.y - 0.7 - target.y) < 2.4 && !walking;
    const targetSpeed = Math.hypot(target.vx ?? 0, target.vz ?? 0);
    // A stationary roadblock counts only if the driver is actually braking
    // for this cruiser. Waiting behind a red light is a routine stop.
    const pressure = target.fleeing ? 6 : 3;
    const range = target.fleeing ? 18 : 25;
    const boxed =
      close &&
      targetSpeed < 1 &&
      speed < 1.2 &&
      d < 14 &&
      (target.waitingOn?.solid ||
        (target.state === "knocked" && target.hitByPlayer));
    if (!target.yielding) {
      s.blocked = boxed ? s.blocked + dt : 0;
      s.close =
        close && s.siren && d < range
          ? s.close + dt
          : Math.max(0, s.close - 2 * dt);
      if (s.blocked >= 0.55) {
        s.intercept = true;
        target.yielding = true;
      } else if (
        s.close >= pressure ||
        (!target.fleeing && s.close >= 1 && targetSpeed < 0.8 && d < 13)
      ) {
        target.yielding = true;
      }
    }
    if (target.yielding) {
      s.hold = close && speed < 1 && targetSpeed < 0.9 ? s.hold + dt : 0;
      if (s.hold >= 2) {
        end(true);
        return;
      }
    }
    const text = target.yielding
      ? s.hold
        ? "Hold still · " + Math.ceil(2 - s.hold) + " s"
        : "Stop within 25 m"
      : !s.siren
        ? "Press 7 for lights and siren"
        : s.close
          ? "Stay close · " + Math.ceil(pressure - s.close) + " s"
          : target.fleeing
            ? "Block the car or stay within 18 m for 6 s"
            : "Close to 25 m · 7 toggles siren";
    display(
      (target.yielding
        ? s.intercept
          ? "Vehicle contained"
          : "Stopping"
        : (target.fleeing ? "Fleeing · " : "") + s.ticket) +
        " · " +
        Math.round(d) +
        " m",
      text,
      target.yielding ? "stop" : "follow",
      d,
    );
  }
  return {
    state: () => s,
    toggle,
    update,
    unit: () => target,
    beacon() {
      if (s.active) s.siren = !s.siren;
    },
    replay(frame) {
      mark.visible = false;
      outfit(!!frame?.active, frame?.siren, frame?.clock);
    },
    snapshot: () => ({
      ...s,
      resume: target
        ? {
            x: target.x,
            y: target.y,
            z: target.z,
            forward: { x: target.edge.dx, z: target.edge.dz },
            speed: target.speed,
            lane: target.lane,
            model: target.mesh.userData.modelIndex,
            yielding: target.yielding,
            ticket: s.ticket,
          }
        : s.resume,
    }),
    restore(save) {
      release();
      s = { ...defaults(), ...save, nextScan: 0 };
      panel.hidden = !s.active;
      outfit(s.active, s.siren, s.clock);
    },
  };
}
