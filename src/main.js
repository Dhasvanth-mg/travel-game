import { streetView } from "./street-view.js";
import { roadMap } from "./map.js";
import { cockpit } from "./cockpit.js";
import { vehicle } from "./vehicle.js";
import { cameraRig, modes } from "./camera.js";
import { daylight } from "./light.js";
import { navigation } from "./projection.js";
import { sharedSession } from "./session.js";
import { drive } from "./drivetrain.js";
import * as T from "three";
import { district } from "./stream";
import { world, car, foot, rig, tick } from "./physics";
const el = (id) => document.getElementById(id);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(65, 1, 0.06, 1200),
  renderer = new T.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
onresize = () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
onresize();
const lighting = daylight(scene, renderer);
const { view, position: placeCamera } = cameraRig(camera, renderer.domElement);
// Only the rendered world moves. Physics and saves retain double precision coordinates.
const terrainRoot = new T.Group(),
  origin = new T.Vector3();
scene.add(terrainRoot);
const stream = district(terrainRoot);
stream(car.position);
const { body, windows, wheels, lights } = vehicle();
const dashboard = cockpit(body);
scene.add(body, ...wheels);
let keys = {},
  walking = false,
  yaw = 0,
  fog = false,
  dusk = false;
function atmosphere() {
  lighting.set(dusk, fog);
  el("status").textContent =
    (dusk ? "18:30" : "11:00") + (fog ? "   /   Fog" : "   /   Clear");
}
atmosphere();
const audio = new Audio();
let tracks = [],
  index = 0;
function play() {
  audio.src = tracks[index].url;
  audio
    .play()
    .then(() => (el("radio").textContent = tracks[index].name))
    .catch(() => (el("radio").textContent = "Playback unavailable"));
}
el("tracks").onchange = (e) => {
  audio.pause();
  tracks.forEach((t) => URL.revokeObjectURL(t.url));
  tracks = Array.from(e.target.files, (f) => ({
    url: URL.createObjectURL(f),
    name: f.name,
  }));
  index = 0;
  if (tracks.length) play();
  e.target.blur();
};
audio.onended = () => {
  index = (index + 1) % tracks.length;
  play();
};
let timer;
const message = (text) => {
  el("msg").textContent = text;
  el("msg").hidden = false;
  el("help").hidden = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    el("msg").hidden = true;
    el("help").hidden = false;
  }, 1900);
};
const plan = roadMap(stream);
const compare = streetView(scene, renderer, lighting, stream, terrainRoot, [
  body,
  ...wheels,
]);
if (location.hash === "#map") plan.full.open();
const menu = el("menu");
el("pause").onclick = () => {
  keys = {};
  menu.showModal();
};
el("continue").onclick = () => menu.close();
menu.onclose = () => {
  el("pause").blur();
  keys = {};
};
function toggleAudio() {
  if (!tracks.length) return;
  if (audio.paused) audio.play().catch(() => message("Playback unavailable"));
  else audio.pause();
}
el("play").onclick = toggleAudio;
audio.onplay = () => {
  el("play").hidden = false;
  el("play").textContent = "Pause music";
};
audio.onpause = () => {
  el("play").textContent = "Play music";
};

function mode(on) {
  if (on !== walking) {
    if (on) world.addBody(foot);
    else world.removeBody(foot);
  }
  walking = on;
  view.pitch = 0;
}
let pendingHeight = null;
function restore(s) {
  plan.state.waypoint = s.waypoint ?? null;
  nextFix = 0;
  pendingHeight = s;
  mode(s.walking);
  Object.assign(drive, s.drive ?? { gear: 1, rpm: 850, angle: 0 });
  for (const [b, state] of [
    [car, s.car],
    [foot, s.foot],
  ]) {
    for (let k of ["position", "velocity", "angularVelocity", "quaternion"])
      b[k].copy(state[k]);
    b.aabbNeedsUpdate = true;
  }
  ({ yaw, dusk, fog } = s);
  Object.assign(view, s.view ?? { mode: 0, pitch: 0, range: 6.3 });
  atmosphere();
}
const state = (b) => ({
  clearance: b.position.y - stream.height(b.position),
  position: b.position,
  velocity: b.velocity,
  angularVelocity: b.angularVelocity,
  quaternion: b.quaternion,
});
const snapshot = () =>
  JSON.stringify({
    walking,
    waypoint: plan.state.waypoint,
    view,
    yaw,
    dusk,
    fog,
    car: state(car),
    foot: state(foot),
    drive,
  });
const initial = snapshot();
const share = sharedSession(el("resume"), restore, message);
onkeydown = (e) => {
  const k = e.key.toLowerCase();
  if (menu.open) return;
  if (k === "m" || plan.full.active) {
    keys = {};
    if (e.repeat) return;
    if (k === "m" || k === "escape") {
      e.preventDefault();
      if (compare.active && k === "escape") compare.close();
      else if (plan.full.active) plan.full.close();
      else plan.full.open();
    }
    if (k === "x") plan.clear();
    return;
  }
  if (k === "escape") {
    e.preventDefault();
    if (!e.repeat) el("pause").click();
    return;
  }
  if (k === " " && e.target.tagName === "BUTTON") e.target.blur();
  if (k === " ") e.preventDefault();
  keys[k] = true;
  if (e.repeat) return;
  if (k === "c" && !walking) {
    view.mode = (view.mode + 1) % modes.length;
    yaw = view.pitch = 0;
    message(modes[view.mode] + " camera");
  }
  if (k === "e") {
    if (walking) {
      if (foot.position.distanceTo(car.position) < 3.3) {
        mode(false);
        yaw = 0;
        message("Driving");
      } else message("Move closer to the car");
    } else if (car.velocity.length() < 1) {
      car.pointToWorldFrame({ x: 1.8, y: 0.15, z: 0 }, foot.position);
      foot.velocity.setZero();
      yaw = new T.Euler().setFromQuaternion(body.quaternion, "YXZ").y;
      mode(true);
      message("On foot · Drag to look");
    } else message("Stop before exiting");
  }
  if (k === "n") plan.cycle();
  if (k === "x") plan.clear();
  if (k === "h") el("hud").hidden = !el("hud").hidden;
  if (k === "p") toggleAudio();
  if (k === "g") el("gps").hidden = !el("gps").hidden;
  if (k === "f") fog = !fog;
  if (k === "t") dusk = !dusk;
  if (k === "r") {
    restore(JSON.parse(initial));
    message("West College Ave");
  }
  try {
    if (k === "k") {
      const saved = snapshot();
      localStorage.setItem("district1", saved);
      void share(saved);
      message("Saved");
    }
    if (k === "l") {
      restore(JSON.parse(localStorage.getItem("district1")));
      message("Loaded");
    }
  } catch {
    message("Save unavailable");
  }
  atmosphere();
};
onkeyup = (e) => (keys[e.key.toLowerCase()] = false);
onblur = () => (keys = {});
renderer.domElement.onpointermove = (e) => {
  if (e.buttons !== 1) return;
  yaw -= e.movementX * 0.005;
  const orbit = !walking && view.mode === 0;
  view.pitch = T.MathUtils.clamp(
    view.pitch + e.movementY * (orbit ? 0.004 : -0.004),
    orbit ? -0.38 : -1.35,
    1.12,
  );
  if (!walking && !orbit) yaw = T.MathUtils.clamp(yaw, -1.35, 1.35);
};
let last = performance.now(),
  acc = 0;
let nextFix = 0;
function frame(t) {
  const ready =
    !menu.open &&
    stream(
      walking ? foot.position : car.position,
      walking ? car.position : null,
    );
  if (plan.full.active) {
    keys = {};
    last = t;
    const focus = walking ? foot.position : car.position;
    const heading = walking
      ? yaw
      : new T.Euler().setFromQuaternion(
          new T.Quaternion().copy(car.quaternion),
          "YXZ",
        ).y;
    plan.draw(
      focus,
      heading,
      walking ? car.position : null,
      navigation(focus.x, focus.z, heading).bearing,
    );
    compare.render();
    requestAnimationFrame(frame);
    return;
  }
  if (!ready) {
    last = t;
    requestAnimationFrame(frame);
    return;
  }
  if (pendingHeight) {
    for (const [b, s, clearance] of [
      [car, pendingHeight.car, 0.85],
      [foot, pendingHeight.foot, 0.36],
    ]) {
      if (b === foot && !walking) continue;
      const ground = stream.height(b.position);
      if (Number.isFinite(ground))
        b.position.y =
          ground + (Number.isFinite(s.clearance) ? s.clearance : clearance);
      b.aabbNeedsUpdate = true;
    }
    pendingHeight = null;
  }
  acc += Math.min(0.12, (t - last) / 1000);
  last = t;
  while (acc >= 1 / 90) {
    tick(keys, walking, yaw, fog);
    acc -= 1 / 90;
  }
  const focus = walking ? foot.position : car.position;
  origin.set(
    Math.floor(focus.x / 100) * 100,
    0,
    Math.floor(focus.z / 100) * 100,
  );
  terrainRoot.position.copy(origin).negate();
  body.position.copy(car.position).sub(origin);
  body.quaternion.copy(car.quaternion);
  wheels.forEach((m, i) => {
    rig.updateWheelTransform(i);
    let w = rig.wheelInfos[i].worldTransform;
    m.position.copy(w.position).sub(origin);
    m.quaternion.copy(w.quaternion);
  });
  if (walking) {
    camera.position.copy(foot.position).sub(origin);
    camera.position.y += 1.29;
    camera.rotation.set(view.pitch, yaw, 0, "YXZ");
  } else placeCamera(body, origin, yaw);
  lights(drive.braking, drive.gear < 0);
  lighting.follow(camera, walking ? camera.position : body.position);
  const speed = Math.round(Math.hypot(car.velocity.x, car.velocity.z) * 3.6);
  const inside = !walking && view.mode === 2;
  windows.visible = !inside;
  dashboard.cabin.visible = inside;
  if (inside) dashboard.update(speed, drive, t, renderer, scene);
  el("instruments").hidden = walking || inside;
  el("speed").textContent = speed;
  el("gear").textContent = drive.gear < 0 ? "R" : "D" + drive.gear;
  el("rpm").textContent = Math.round(drive.rpm) + " rpm";
  el("braking").hidden = !drive.braking;
  el("tach").firstElementChild.style.transform =
    "scaleX(" + Math.min(1, drive.rpm / 6500) + ")";
  el("help").style.display = walking || inside || speed > 3 ? "none" : "";
  if (!el("hud").hidden && t >= nextFix) {
    const heading = walking
      ? yaw
      : new T.Euler().setFromQuaternion(body.quaternion, "YXZ").y;
    const { lat, lon, bearing } = navigation(focus.x, focus.z, heading);
    plan.draw(focus, heading, walking ? car.position : null, bearing);
    el("gps").textContent =
      lat.toFixed(5) +
      ", " +
      lon.toFixed(5) +
      " / " +
      String(Math.round(bearing) % 360).padStart(3, "0") +
      String.fromCharCode(176);
    nextFix = t + 75;
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
