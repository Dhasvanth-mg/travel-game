import * as C from "cannon-es";
import * as T from "three";
import { world } from "./physics.js";
import { model } from "./traffic.js";
import { assembly } from "./vehicle.js";
import { pursuit } from "./pursuit.js";

export function cruiser(car = model(0x10192a)) {
  const red = new T.MeshBasicMaterial(),
    blue = new T.MeshBasicMaterial();
  const dark = new T.MeshStandardMaterial({ color: 0x172230 });
  const { box, finish } = assembly();
  const decal = document.createElement("canvas");
  decal.width = 512;
  decal.height = 128;
  const ctx = decal.getContext("2d");
  ctx.fillStyle = "#f1f6ff";
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = "#15284a";
  ctx.font = "italic 900 100px Arial";
  ctx.textAlign = "center";
  ctx.fillText("POLICE", 256, 98);
  ctx.fillStyle = "#1c73c4";
  ctx.fillRect(0, 112, 512, 12);
  const map = new T.CanvasTexture(decal);
  map.colorSpace = T.SRGBColorSpace;
  const label = new T.MeshStandardMaterial({ map });
  for (const sign of [-1, 1]) {
    const light = sign > 0 ? blue : red;
    box(dark, sign * 0.49, 0.94, 0.21, 0.11, 0.12, 0.16);
    box(light, sign * 0.37, 1.035, 0.21, 0.7, 0.113, 0.24, 0.03);
    box(light, sign * 0.245, -0.002, -2.147, 0.26, 0.065, 0.046);
    box(dark, sign * 0.41, -0.05, -2.18, 0.065, 0.48, 0.12);
    box(label, sign * 0.912, 0.025, 0.02, 0.015, 0.41, 1.84);
  }
  box(dark, 0, 0.975, 0.21, 1.54, 0.04, 0.26);
  box(dark, 0, -0.13, -2.2, 0.91, 0.055, 0.05);
  box(label, 0, 0.32, -1.527, 1.18, 0.016, 0.37, 0, -0.109, Math.PI);
  box(label, 0, 0.085, 2.139, 1.08, 0.233, 0.02);
  car.add(finish());
  const halo = document.createElement("canvas");
  halo.width = halo.height = 96;
  const ink = halo.getContext("2d");
  const glow = ink.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [r, opacity] of [
    [0, 1],
    [0.11, 0.74],
    [0.37, 0.24],
    [1, 0],
  ])
    glow.addColorStop(r, "rgba(255,255,255," + opacity + ")");
  ink.fillStyle = glow;
  ink.fillRect(0, 0, 96, 96);
  const texture = new T.CanvasTexture(halo);
  const beams = [-1, 1].map((sign) => {
    const sprite = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        color: sign === 1 ? 0x126bff : 0xff151a,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    sprite.position.set(sign * 0.46, 1.08, 0.03);
    sprite.scale.set(3.3, 2.1, 1);
    car.add(sprite);
    return sprite;
  });
  return {
    car,
    flash(time, active = true) {
      const left = time % 0.64 < 0.32;
      beams[0].visible = active && left;
      beams[1].visible = active && !left;
      if (!active) {
        red.color.set(0x55030c);
        blue.color.set(0x062052);
        return;
      }
      red.color.set(left ? 0xff1013 : 0x55030c).multiplyScalar(left ? 5 : 1);
      blue.color.set(!left ? 0x166cff : 0x062052).multiplyScalar(left ? 1 : 5);
    },
  };
}

export function patrol(scene, stream) {
  const chase = pursuit(),
    panel = document.getElementById("pursuit");
  const toggle = document.getElementById("policeEnabled");
  const hull = new C.Body({
    type: C.Body.KINEMATIC,
    material: world.defaultMaterial,
    shape: new C.Box(new C.Vec3(0.92, 0.5, 2.07)),
    collisionFilterGroup: 4,
  });
  let unit;
  function render(origin, p = chase.state().unit, time = chase.state().timer) {
    if (!p) {
      if (unit) unit.car.visible = false;
      return;
    }
    if (!unit) {
      unit = cruiser();
      scene.add(unit.car);
    }
    unit.car.visible = true;
    unit.car.position.copy(p).sub(origin);
    unit.car.rotation.set(p.pitch, p.yaw, 0, "YXZ");
    unit.flash(time);
  }
  function sync() {
    const s = chase.state(),
      u = s.unit;
    if (u) {
      const y = stream.surface(u);
      if (Number.isFinite(y)) u.y = y + 0.69;
      hull.position.copy(u);
      hull.quaternion.setFromEuler(u.pitch, u.yaw, 0, "YXZ");
      hull.aabbNeedsUpdate = true;
      if (!hull.world) world.addBody(hull);
    } else if (hull.world) world.removeBody(hull);
    panel.hidden = !s.active && !s.resultTime;
    const mode = !s.active
      ? "ended"
      : !u
        ? "dispatch"
        : s.lost
          ? "search"
          : s.still
            ? "stopping"
            : "chase";
    panel.dataset.mode = mode;
    panel.dataset.distance = u ? Math.round(u.distance) : "";
    panel.dataset.stops = s.stops;
    panel.dataset.escapes = s.escapes;
    if (panel.hidden) return;
    const title = {
      dispatch: "Dispatched",
      chase: "Police pursuit",
      stopping: "Pulling over",
      search: "Losing pursuit",
      ended: s.result,
    }[mode];
    const tip = {
      dispatch: "Drive 27 m to start",
      chase: "Stop for 3 s or lose the unit",
      stopping: "Hold still · " + Math.ceil(3 - s.still) + " s",
      search: "Stay clear · " + Math.ceil(6 - s.lost) + " s",
      ended: s.reason,
    }[mode];
    panel.querySelector("b").textContent =
      title + (u ? " · " + Math.round(u.distance) + " m" : "");
    panel.querySelector("span").textContent = tip;
  }
  return {
    begin() {
      toggle.checked = true;
      chase.begin();
    },
    cancel(total) {
      const { stops, escapes } = chase.state();
      chase.restore({ stops, escapes, count: total });
      sync();
    },
    state: chase.state,
    render,
    restore(save, total) {
      toggle.checked = save?.enabled ?? true;
      chase.restore(save?.data, total);
      sync();
    },
    snapshot: () => ({ enabled: toggle.checked, data: chase.state() }),
    update(dt, p, speed, state, obstacles, walking, duty) {
      if (dt > 0)
        chase.update(
          dt,
          p,
          speed,
          state,
          obstacles,
          toggle.checked && !duty,
          walking,
        );
      sync();
    },
  };
}
