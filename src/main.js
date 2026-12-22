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
const sun = new T.DirectionalLight(0xffe4bb, 2),
  sky = new T.HemisphereLight(0xe6f6ff, 0xffdfc2, 2);
sun.position.set(40, 60, -25);
scene.add(sun, sky);
// Only the rendered world moves. Physics and saves retain double precision coordinates.
const terrainRoot = new T.Group(),
  origin = new T.Vector3();
scene.add(terrainRoot);
const stream = district(terrainRoot);
stream(car.position);
const body = new T.Group();
scene.add(body);
function part(x, y, z, w, h, d, color) {
  const m = new T.Mesh(
    new T.BoxGeometry(w, h, d),
    new T.MeshStandardMaterial({ color }),
  );
  m.position.set(x, y, z);
  body.add(m);
}
part(0, 0, 0, 1.84, 0.58, 4.2, 0xde5429);
part(0, 0.54, 0.18, 1.59, 0.53, 2.52, 0x203747);
part(0, 0.83, 0.18, 1.65, 0.09, 2.6, 0xf37536);
part(0, -0.18, 2.11, 1.86, 0.15, 0.09, 0x22282c);
part(0, 0, 2.11, 0.42, 0.15, 0.04, 0xffedc7);
for (let s of [-1, 1]) {
  part(s * 0.68, 0.13, 2.11, 0.42, 0.14, 0.04, 0xb01010);
  part(s * 0.68, 0.13, -2.11, 0.42, 0.14, 0.04, 0xffefc4);
  for (let z of [-1, 0.3, 1.4])
    part(s * 0.8, 0.53, z, 0.06, 0.55, 0.09, 0xd85626);
}
const wheels = rig.wheelInfos.map(() => {
  let m = new T.Mesh(
    new T.CylinderGeometry(0.34, 0.34, 0.24, 20).rotateZ(Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0x181922 }),
  );
  scene.add(m);
  return m;
});
let keys = {},
  walking = false,
  yaw = 0,
  fog = false,
  dusk = false;
function atmosphere() {
  scene.background = new T.Color(dusk ? 0xe39778 : 0x9acbec);
  scene.fog = new T.Fog(scene.background, fog ? 4 : 90, fog ? 65 : 180);
  sky.intensity = dusk ? 0.85 : 2;
  sun.intensity = dusk ? 1 : 2.2;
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
const message = (t) => (el("msg").textContent = t);
function mode(on) {
  if (on !== walking) {
    if (on) world.addBody(foot);
    else world.removeBody(foot);
  }
  walking = on;
}
let pendingHeight = null;
function restore(s) {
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
  keys[k] = true;
  if (e.repeat) return;
  if (k === "e") {
    if (walking) {
      if (foot.position.distanceTo(car.position) < 3.3) {
        mode(false);
        yaw = 0;
        message("Driving");
      } else message("Move closer to the car");
    } else if (car.velocity.length() < 1) {
      car.pointToWorldFrame({ x: -1.8, y: 0.15, z: 0 }, foot.position);
      foot.velocity.setZero();
      yaw = new T.Euler().setFromQuaternion(body.quaternion, "YXZ").y;
      mode(true);
      message("On foot · Drag to look");
    } else message("Stop before exiting");
  }
  if (k === "m" && tracks.length) {
    if (audio.paused) audio.play();
    else audio.pause();
  }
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
  if (e.buttons === 1) yaw -= e.movementX * 0.005;
};
let last = performance.now(),
  acc = 0;
let nextFix = 0;
function frame(t) {
  if (
    !stream(
      walking ? foot.position : car.position,
      walking ? car.position : null,
    )
  ) {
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
    camera.rotation.set(0, yaw, 0, "YXZ");
  } else {
    const angle =
      yaw + new T.Euler().setFromQuaternion(body.quaternion, "YXZ").y;
    camera.position
      .set(7 * Math.sin(angle), 3, 7 * Math.cos(angle))
      .add(body.position);
    camera.lookAt(body.position.x, body.position.y + 0.65, body.position.z);
  }
  el("speed").textContent = walking
    ? "On foot"
    : Math.round(Math.hypot(car.velocity.x, car.velocity.z) * 3.6) +
      " km/h / " +
      (drive.gear < 0 ? "R" : "D" + drive.gear) +
      " / " +
      Math.round(drive.rpm) +
      " rpm";
  if (!el("gps").hidden && t >= nextFix) {
    const heading = walking
      ? yaw
      : new T.Euler().setFromQuaternion(body.quaternion, "YXZ").y;
    const { lat, lon, bearing } = navigation(focus.x, focus.z, heading);
    el("gps").textContent =
      lat.toFixed(5) +
      ", " +
      lon.toFixed(5) +
      " / " +
      String(Math.round(bearing) % 360).padStart(3, "0") +
      String.fromCharCode(176);
    nextFix = t + 150;
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
