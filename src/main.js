import { siteArrival, alongStrip } from "./airfield.js";
import { drift } from "./drift.js";
import { duty } from "./duty.js";
import { patrol } from "./patrol.js";
import { indicators } from "./indicators.js";
import { approachLane } from "./controls.js";
import { roadSigns } from "./road-signs.js";
import { rulePanel } from "./rule-panel.js";
import { roadRules } from "./road-rules.js";
import { radio } from "./radio.js";
import { interior, lodge } from "./pavilion.js";
import { RaycastResult, Vec3 } from "cannon-es";
import { people } from "./people.js";
import { controller } from "./controller.js";
import { playback } from "./replay.js";
import { garage, payload } from "./garage.js";
import { setup } from "./setup.js";
import {
  conditions,
  precipitation,
  timeLabel,
  advanceClock,
  climates,
} from "./weather.js";
import { streetView } from "./street-view.js";
import { roadMap } from "./map.js";
import { cockpit } from "./cockpit.js";
import { streetlights } from "./streetlights.js";
import { vehicle, reflect } from "./vehicle.js";
import { sound } from "./audio.js";
import { effects } from "./effects.js";
import { googleBuildings } from "./google.js";
import { traffic } from "./traffic.js";
import { trips } from "./trips.js";
import { cameraRig, modes } from "./camera.js";
import { daylight } from "./light.js";
import { navigation, away } from "./projection.js";
import { arrival, teleporter, teleport, frame as place } from "./teleport.js";
import { towerAxis } from "./tower.js";
import { closest } from "./routes.js";
import { landmarkCentre, towerCentre } from "./landmarks.js";
import { roadWidth } from "./terrain.js";
import { sharedSession } from "./session.js";
import { drive, shift } from "./drivetrain.js";
import { damage } from "./damage.js";
import { keepsLeft } from "./flow.js";
import * as T from "three";
import { district, nightLights } from "./stream";
import { world, car, foot, rig, tick, wear, GROUND, jump } from "./physics";
const el = (id) => document.getElementById(id);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(65, 1, 0.06, 1200),
  renderer = new T.WebGLRenderer({ powerPreference: "high-performance" });
document.body.append(renderer.domElement);
const post = effects(renderer, scene, camera);
onresize = () => {
  post.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
onresize();
const lighting = daylight(scene, renderer, reflect);
const { view, position: placeCamera } = cameraRig(camera, renderer.domElement);
// Only the rendered world moves. Physics and saves retain double precision coordinates.
const terrainRoot = new T.Group(),
  origin = new T.Vector3();
scene.add(terrainRoot);
const lamps = streetlights(scene, terrainRoot);
// Teleporting must pick the local frame before any world data is requested.
let landing = arrival();
if (landing) {
  car.position.set(landing.x, 2, landing.z);
  car.aabbNeedsUpdate = true;
}
const stream = district(terrainRoot);
const rules = roadRules(stream);
const police = patrol(scene, stream);
const signs = roadSigns(scene, stream, rules);
const guidance = rulePanel();
const signals = indicators();
const crowd = people(scene, stream, rules);
const shelter = interior(terrainRoot, world, away ? null : lodge, stream);
let indoors = false;
const gamepad = controller();
let thirdPerson = false;
stream(car.position);
const { body, windows, wheels, lights } = vehicle();
// Before the cockpit goes in, so that only the bodywork can be dented.
const slides = drift(scene, car, rig);
const harm = damage(scene, body, wear);
const dashboard = cockpit(body);
scene.add(body, ...wheels);
let keys = {},
  walking = false,
  yaw = 0,
  fog = false,
  dusk = false;
const climate = conditions();
const fall = precipitation(scene);
const skyLabel = () => timeLabel(climate.minutes) + "   /   " + climate.weather;
function atmosphere() {
  const { minutes, weather, rate } = climate;
  const old = dusk;
  dusk = minutes >= 1050 || minutes < 420;
  fog = weather === "Fog";
  lighting.set(minutes, weather);
  post.look(dusk);
  if (old !== dusk || el("status").dataset.weather !== weather)
    nightLights(terrainRoot, dusk, weather);
  el("status").dataset.weather = weather;
  el("status").textContent = skyLabel();
  el("climate").value = weather;
  el("clockTime").value = timeLabel(minutes);
  el("clockRate").value = rate;
}
el("clockTime").onchange = (e) => {
  if (e.target.value) climate.minutes = e.target.valueAsNumber / 60000;
  atmosphere();
};
el("clockRate").onchange = (e) => (climate.rate = Number(e.target.value));
el("climate").onchange = (e) => {
  climate.weather = e.target.value;
  atmosphere();
};
atmosphere();
let timer;
const message = (text, duration = 1900) => {
  el("msg").textContent = text;
  el("msg").hidden = false;
  el("help").hidden = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    el("msg").hidden = true;
    el("help").hidden = false;
  }, duration);
};
const plan = roadMap(stream);
const audioFx = sound();
const trafficClock = el("trafficClock");
const others = traffic(scene, stream, {
  rules,
  clock: () => (trafficClock.value === "game" ? climate.minutes / 60 : null),
  honk: (driver) =>
    audioFx.horn(
      Math.hypot(driver.x - car.position.x, driver.z - car.position.z),
    ),
});
const shiftDuty = duty(scene, body, others);
const trip = trips(stream, plan, message, audioFx.chime, payload);
const shop = garage(renderer, scene);
el("garageBack").addEventListener("click", () => menu.close());
teleporter(plan, navigation);
const photoreal = googleBuildings(
  scene,
  camera,
  renderer,
  terrainRoot,
  stream,
  message,
);
if (away) document.getElementById("photos").hidden = true;
const replay = playback({
  scene,
  renderer,
  stream,
  terrainRoot,
  camera,
  body,
  wheels,
  origin,
  others,
  lighting,
  illuminate: (focus) => lamps(focus, dusk),
  post,
  audioFx,
  message,
  dashboard,
  windows,
  lights,
  signs,
  rules,
  police,
  shiftDuty,
});
const struck = new WeakMap();
car.addEventListener("collide", ({ body: other, contact }) => {
  const speed = Math.abs(contact.getImpactVelocityAlongNormal());
  if (speed < 1.2) return;
  const mine = contact.bi === car;
  // The contact normal, turned to point into our car.
  const into = contact.ni.scale(mine ? -1 : 1);
  // Scraping a ramp is not a crash; landing hard on it is.
  if (other.collisionFilterGroup === GROUND && speed < 9) return;
  const now = performance.now();
  if (now - (struck.get(other) ?? -1000) < 300) return;
  struck.set(other, now);
  if (speed > 2) slides.crash();
  audioFx.impact(speed);
  const turn = car.quaternion.inverse();
  const severity = harm.hit(
    new T.Vector3().copy(turn.vmult(mine ? contact.ri : contact.rj)),
    new T.Vector3().copy(turn.vmult(into)),
    speed,
  );
  replay.impact(speed, severity > 0);
});
onpointerdown = () => {
  if (!menu.open && !replay.active()) audioFx.start();
};
const compare = streetView(scene, renderer, lighting, stream, terrainRoot, [
  body,
  ...wheels,
]);
if (location.hash === "#map") plan.full.open();
const menu = el("menu");
el("pause").onclick = () => {
  keys = {};
  audioFx.quiet(true);
  const status = photoreal.status ?? (photoreal.active ? "active" : "off");
  el("surfaceReadout").textContent =
    stream.scenery() +
    " / " +
    (photoreal.active ? "Google 3D buildings" : "Generated buildings") +
    (["error", "unavailable", "loading"].includes(status)
      ? " (Google 3D " + status + ")"
      : "");
  const { total, counts } = rules.snapshot();
  el("ruleRecord").textContent = total
    ? "Violations this drive · " +
      total +
      "   /   " +
      Object.entries(counts)
        .map(([name, count]) => name + " × " + count)
        .join(" · ")
    : "No violations recorded this drive";
  const chase = police.state();
  el("patrolLog").textContent =
    chase.stops + " stops · " + chase.escapes + " escapes";
  el("shiftStats").textContent =
    shiftDuty.state().stopped +
    " detained · " +
    shiftDuty.state().lost +
    " lost · " +
    shiftDuty.state().takedowns +
    " takedowns";
  const driftStats = slides.snapshot();
  el("driftStats").textContent =
    driftStats.total + " pts · Best slide " + driftStats.best;
  menu.showModal();
};
el("continue").onclick = () => menu.close();
el("showReplay").onclick = () => {
  menu.close();
  replay.open();
};
menu.onclose = () => {
  el("pause").blur();
  if (!replay.active()) audioFx.quiet(false);
  keys = {};
};
const music = radio(() => (walking ? foot.position : car.position), message);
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
  if (JSON.stringify(s.at ?? null) !== JSON.stringify(place())) {
    // The save belongs to another part of the world, so travel there first.
    sessionStorage.restore = JSON.stringify(s);
    if (s.at) teleport(...s.at);
    else location.href = new URL("live.html", location.href).href;
    return;
  }
  arrivalView = null;
  plan.state.waypoint = s.waypoint ?? null;
  shop.restore(s.setup);
  trip.restore(s.trip);
  rules.restore(s.rules);
  police.restore(s.police, s.rules?.total);
  signals.select(0);
  replay.clear();
  harm.restore(s.damage);
  slides.restore(s.drift);
  drive.handbrake = false;
  drive.slide = 0;
  shiftDuty.restore(s.duty);
  others.clear();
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
  thirdPerson = !!s.thirdPerson;
  indoors = false;
  shelter?.reset(s.pavilionLights ?? true);
  if (["0", "12", "28"].includes(s.population))
    el("population").value = s.population;
  trafficClock.value = s.trafficClock === "local" ? "local" : "game";
  yaw = s.yaw;
  Object.assign(climate, conditions(s.climate ?? s));
  Object.assign(view, s.view ?? { mode: 0, pitch: 0, range: 6.3 });
  atmosphere();
}
const state = (b) => ({
  clearance: b.position.y - stream.surface(b.position),
  position: b.position,
  velocity: b.velocity,
  angularVelocity: b.angularVelocity,
  quaternion: b.quaternion,
});
const snapshot = () =>
  JSON.stringify({
    at: place(),
    walking,
    thirdPerson,
    population: el("population").value,
    trafficClock: trafficClock.value,
    rules: rules.snapshot(),
    police: police.snapshot(),
    duty: shiftDuty.snapshot(),
    pavilionLights: shelter?.powered(),
    waypoint: plan.state.waypoint,
    view,
    yaw,
    dusk,
    fog,
    climate,
    setup,
    trip: trip.active,
    damage: harm.snapshot(),
    car: state(car),
    foot: state(foot),
    drive,
    drift: slides.snapshot(),
  });
let nextFix = 0,
  nextReport = 0,
  google = false;
let glance = 0,
  arrivalView = null;
let initial = snapshot();
const share = sharedSession(el("resume"), restore, message);
if (sessionStorage.restore) {
  const saved = JSON.parse(sessionStorage.restore);
  delete sessionStorage.restore;
  if (JSON.stringify(saved.at ?? null) === JSON.stringify(place())) {
    landing = null;
    restore(saved);
  }
}
onkeydown = (e) => {
  const k = e.key.toLowerCase();
  if (replay.active()) return replay.key(e);
  if (menu.open || el("garage").open) return;
  if (e.target.id === "place") return;
  if (e.target.id === "googleKey") return;
  audioFx.start();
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
  if (!walking && ["arrowleft", "arrowright", "arrowdown"].includes(k)) {
    e.preventDefault();
    signals.select(k === "arrowleft" ? -1 : k === "arrowright" ? 1 : 2);
  }
  if (k === "6" && !walking) {
    police.cancel(rules.snapshot().total);
    shiftDuty.toggle();
    if (!shiftDuty.state().active) message("Off duty");
  }
  if (k === "7") shiftDuty.beacon();
  if (k === "5" && !walking) {
    if (shiftDuty.state().active) shiftDuty.toggle();
    police.begin();
  }
  if (k === " " && walking) jump();
  if (walking && indoors && k === "1") {
    shelter.toggle();
    message(shelter.powered() ? "Lights on" : "Lights off");
  }
  if (walking && indoors && k === "2") {
    climate.minutes = 420;
    atmosphere();
    message("Rested until 07:00");
  }
  if (k === "c" && walking) {
    thirdPerson = !thirdPerson;
    message(thirdPerson ? "Third person" : "First person");
  }
  if ((k === "c" || k === "4") && !walking) {
    arrivalView = null;
    view.mode =
      k === "4" ? (view.mode === 3 ? 0 : 3) : (view.mode + 1) % modes.length;
    yaw = view.pitch = 0;
    message(modes[view.mode] + " camera");
  }
  if (k === "e") {
    arrivalView = null;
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
  if (k === "q") {
    keys = {};
    replay.open();
    return;
  }
  if (k === "i") {
    el("pause").click();
    shop.open();
    return;
  }
  if (k === "o") {
    if (walking) message("Get back in the car to deliver");
    else trip.delivery(car, Number(el("cargo").value));
  }
  if ((k === "," || k === ".") && !walking) {
    if (!shift(k === "," ? -1 : 1, car.vectorToLocalFrame(car.velocity).z))
      message(
        setup.gearbox === "Automatic"
          ? "Choose Sequential in the garage"
          : "Shift unavailable",
      );
  }
  if (k === "j") {
    if (walking) message("Get back in the car to start a trip");
    else trip.start(car.position);
  }
  if (k === "v") message("Sound " + (audioFx.toggle() ? "on" : "off"));
  if (k === "b") {
    message(others.cycle());
    nextReport = 0;
  }
  if (k === "u" && harm.state.total) {
    harm.repair();
    message("Repaired");
  }
  if (k === "n") plan.cycle();
  if (k === "x") plan.clear();
  if (k === "h") el("hud").hidden = !el("hud").hidden;
  if (k === "p") music.toggle();
  if (k === "[" || k === "]") music.skip(k === "[" ? -1 : 1);
  if (k === "g") el("gps").hidden = !el("gps").hidden;
  if (k === "f" || k === "t" || k === "y") {
    if (k === "f") climate.weather = fog ? "Clear" : "Fog";
    if (k === "t") climate.minutes = dusk ? 660 : 1110;
    if (k === "y") {
      const list = Object.keys(climates);
      climate.weather = list[(list.indexOf(climate.weather) + 1) % list.length];
    }
    atmosphere();
  }
  if (k === "r") {
    restore(JSON.parse(initial));
    message("Drive reset");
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
};
onkeyup = (e) => (keys[e.key.toLowerCase()] = false);
onblur = () => (keys = {});
renderer.domElement.addEventListener(
  "wheel",
  (event) => {
    if (!replay.active()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    replay.zoom(event.deltaY);
  },
  { capture: true, passive: false },
);
renderer.domElement.onpointermove = (e) => {
  if (replay.active()) return replay.look(e);
  if (e.buttons !== 1) return;
  arrivalView = null;
  yaw -= e.movementX * 0.005;
  const orbit = !walking && (view.mode === 0 || view.mode === 3);
  view.pitch = T.MathUtils.clamp(
    view.pitch + e.movementY * (orbit ? 0.004 : -0.004),
    orbit ? -0.38 : -1.35,
    1.12,
  );
  if (!walking && !orbit) yaw = T.MathUtils.clamp(yaw, -1.35, 1.35);
};
let last = performance.now(),
  acc = 0;

// What drivers have to steer around: the player's car, and the player on foot.
function obstacles() {
  const forward = car.quaternion.vmult({ x: 0, y: 0, z: -1 });
  const list = [
    {
      x: car.position.x,
      y: car.position.y - 0.7,
      z: car.position.z,
      vx: car.velocity.x,
      vz: car.velocity.z,
      yaw: Math.atan2(-forward.x, -forward.z),
      solid: true,
      arrival: walking ? null : rules.arrival(),
    },
  ];
  if (walking)
    list.push({
      x: foot.position.x,
      y: foot.position.y - 0.36,
      z: foot.position.z,
      walker: true,
    });
  if (police.state().unit) list.push({ ...police.state().unit, solid: true });
  return list;
}
// Put the car in the nearest driving lane, facing the place that was asked for.
function land() {
  yaw = glance = 0;
  // Arrive far enough from a large landmark to actually see it.
  const [sx, sz] = landmarkCentre();
  const keep = Math.hypot(landing.x - sx, landing.z - sz) < 60 ? 170 : 0;
  const mapped = stream.maps().flatMap((t) => t.roads);
  const roads = mapped.filter(
    (r) =>
      roadWidth(r[4]) >= 6 && (!keep || closest([sx, sz], [r])?.gap >= keep),
  );
  // Street level first: an address is not on the flyover above it.
  const level = roads.filter((r) => !r[4]?.deck);
  const tower = towerCentre();
  const paris = Math.hypot(landing.x - tower[0], landing.z - tower[1]) < 65;
  const axis = paris ? towerAxis(tower) : 0;
  // From the river crossing all four legs are visible and the car is on a road.
  const bridge = paris
    ? closest(
        [
          tower[0] + 186 * Math.cos(axis) - 6 * Math.sin(axis),
          tower[1] - 186 * Math.sin(axis) - 6 * Math.cos(axis),
        ],
        mapped.filter((r) => r[4]?.bridge),
      )
    : null;
  const low =
    (!paris &&
      !keep &&
      approachLane(
        [landing.x, landing.z],
        stream.maps().flatMap((t) => t.controls ?? []),
        level,
      )) ||
    closest([landing.x, landing.z], level);
  const hit =
    bridge?.gap < 36
      ? bridge
      : low && low.gap < 60
        ? low
        : closest([landing.x, landing.z], roads);
  let x = landing.x,
    z = landing.z,
    heading = 0,
    deck = null;
  const arrivalStrip = siteArrival(x, z);
  const strip = alongStrip(
    x,
    z,
    stream.maps().flatMap((t) => t.airways ?? []),
  );
  if (arrivalStrip) heading = arrivalStrip.heading;
  else if (strip)
    heading = Math.atan2(strip.a[0] - strip.b[0], strip.a[1] - strip.b[1]);
  else if (hit && hit.gap < 220) {
    const [a, b, , , profile] = hit.segment;
    let dx = b[0] - a[0],
      dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    dx /= length;
    dz /= length;
    const facing = dx * (x - hit.position[0]) + dz * (z - hit.position[1]);
    if (!profile?.oneway && facing < 0) [dx, dz] = [-dx, -dz];
    const { lat, lon } = navigation(x, z, 0);
    const lane = profile?.oneway
      ? 0
      : (roadWidth(profile) / 4) * (keepsLeft(lat, lon) ? -1 : 1);
    x = hit.position[0] - dz * lane;
    z = hit.position[1] + dx * lane;
    heading = Math.atan2(-dx, -dz);
    const h = profile?.h;
    if (h) deck = h[0] + (h[1] - h[0]) * hit.t;
  }
  car.position.set(x, deck === null ? car.position.y : deck + 0.9, z);
  car.quaternion.setFromAxisAngle({ x: 0, y: 1, z: 0 }, heading);
  // Open with the camera on the requested place; driving recentres it.
  const toward = [landing.x - x, landing.z - z];
  if (Math.hypot(...toward) > 25) {
    const turn = Math.atan2(-toward[0], -toward[1]) - heading;
    glance = yaw = Math.atan2(Math.sin(turn), Math.cos(turn));
  }
  if (paris && bridge && hit === bridge) {
    const angle = Math.atan2(x - tower[0], z - tower[1]);
    arrivalView = { angle };
  }
  car.velocity.setZero();
  car.angularVelocity.setZero();
  // Nothing may already be sitting where the car has just arrived.
  others.clear();
  pendingHeight = { arrived: true, car: { clearance: 0.9 }, foot: {} };
  landing = null;
  message(
    arrivalStrip?.label ??
      ((hit && hit.gap < 220) || strip
        ? "Arrived"
        : "Arrived · No mapped road here"),
  );
}
function frame(t) {
  const pad = gamepad(
    walking,
    !menu.open && !replay.active() && document.activeElement.id !== "place",
  );
  if (replay.active()) {
    crowd.hide();
    slides.hide();
    last = t;
    replay.frame(t, dusk || climate.weather !== "Clear");
    requestAnimationFrame(frame);
    return;
  }
  const ready =
    !menu.open &&
    stream(
      walking ? foot.position : car.position,
      walking ? car.position : null,
    );
  if (plan.full.active) {
    audioFx.update({ rpm: 850, speed: 0, throttle: 0, slip: 0, walking: true });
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
  // An arrival picks its road only once the surroundings have all loaded.
  if (!ready || (landing && el("stream").dataset.ready !== "true")) {
    last = t;
    requestAnimationFrame(frame);
    return;
  }
  if (landing) land();
  if (
    (glance || arrivalView) &&
    (keys.w || keys.s || pad.gas || pad.lookX || pad.lookY)
  ) {
    yaw = glance = 0;
    arrivalView = null;
  }
  if (pendingHeight) {
    for (const [b, s, clearance] of [
      [car, pendingHeight.car, 0.85],
      [foot, pendingHeight.foot, 0.36],
    ]) {
      if (b === foot && !walking) continue;
      // On arrival the road's own height picks the level to stand on.
      if (pendingHeight.arrived && b === car)
        b.position.y = Math.max(b.position.y, stream.height(b.position) ?? 0);
      const ground = stream.surface(b.position);
      if (Number.isFinite(ground))
        b.position.y =
          ground + (Number.isFinite(s.clearance) ? s.clearance : clearance);
      b.aabbNeedsUpdate = true;
    }
    if (pendingHeight.arrived) initial = snapshot();
    pendingHeight = null;
  }
  const elapsed = Math.min(0.12, (t - last) / 1000);
  const minute = Math.floor(climate.minutes);
  advanceClock(climate, elapsed);
  if (minute !== Math.floor(climate.minutes)) atmosphere();
  const weather = climates[climate.weather];
  lighting.wind(elapsed, weather.wind);
  keys.pad = pad;
  yaw -= elapsed * (pad.lookX ?? 0) * 2;
  view.pitch = T.MathUtils.clamp(
    view.pitch - elapsed * (pad.lookY ?? 0) * 1.75,
    walking ? -1.35 : -0.38,
    1.12,
  );
  if (!walking && view.mode !== 0 && view.mode !== 3)
    yaw = T.MathUtils.clamp(yaw, -1.35, 1.35);
  const crouch = !!(keys.z || pad.crouch);
  // A newly mounted neighbourhood can render before its first 90 Hz tick.
  // Publish the street controls before both the walkers and sign batches.
  rules.step(0);
  const pedestrians = crowd.update(
    elapsed,
    walking ? foot.position : car.position,
    climate.minutes / 60,
    others.cars(),
    {
      x: car.position.x,
      z: car.position.z,
      vx: car.velocity.x,
      vz: car.velocity.z,
    },
  );
  acc += elapsed;
  last = t;
  while (acc >= 1 / 90) {
    const focus = walking ? foot.position : car.position;
    indoors = shelter?.update(1 / 90, focus, walking, !google) ?? false;
    rules.step(1 / 90);
    others.step(1 / 90, focus, obstacles().concat(pedestrians));
    tick(keys, walking, yaw, weather.grip);
    acc -= 1 / 90;
  }
  const focus = walking ? foot.position : car.position;
  origin.set(
    Math.floor(focus.x / 100) * 100,
    0,
    Math.floor(focus.z / 100) * 100,
  );
  terrainRoot.position.copy(origin).negate();
  if (
    shelter &&
    Math.abs(focus.x - lodge.x) < 30 &&
    Math.abs(focus.z - lodge.z) < 30
  )
    shelter.board(timeLabel(climate.minutes));
  el("stream").dataset.signalHeads = signs(focus, origin);
  if (!walking) {
    const heading = car.quaternion.vmult({ x: 0, y: 0, z: -1 });
    const state = rules.observe(
      car.position,
      heading,
      Math.hypot(car.velocity.x, car.velocity.z) * 3.6,
      elapsed,
      others.cars().concat(pedestrians),
    );
    guidance(state);
    police.update(
      elapsed,
      car.position,
      Math.hypot(car.velocity.x, car.velocity.z),
      state,
      others.cars().concat(pedestrians),
      false,
      shiftDuty.state().active,
    );
  } else {
    guidance(null);
    police.update(
      elapsed,
      car.position,
      0,
      rules.snapshot(),
      others.cars().concat(pedestrians),
      true,
      shiftDuty.state().active,
    );
  }
  police.render(origin);
  shiftDuty.update(
    elapsed,
    car.position,
    car.quaternion.vmult({ x: 0, y: 0, z: -1 }),
    Math.hypot(car.velocity.x, car.velocity.z),
    walking,
    origin,
  );
  plan.state.unit = police.state().unit;
  plan.state.offender = shiftDuty.unit();
  others.render(origin);
  crowd.render(
    origin,
    walking && thirdPerson ? foot : null,
    yaw,
    elapsed,
    crouch,
  );
  trip.update(elapsed, car.position);
  music.update(t);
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
    camera.position.y += crouch ? 0.86 : 1.29;
    camera.rotation.set(view.pitch, yaw, 0, "YXZ");
    if (thirdPerson) {
      const target = camera.position.clone().add(origin);
      const arm = new T.Vector3(0.33, 0.52, 3.65).applyQuaternion(
        camera.quaternion,
      );
      const end = target.clone().add(arm);
      const hit = new RaycastResult();
      const distance = world.raycastClosest(
        new Vec3().copy(target),
        new Vec3().copy(end),
        { collisionFilterMask: 1 | GROUND | 2 },
        hit,
      )
        ? Math.max(0, hit.distance - 0.18)
        : arm.length();
      if (distance < 0.5) crowd.render(origin, null, yaw, 0, crouch);
      else {
        camera.position.add(arm.setLength(distance));
        camera.rotateX(-0.115);
      }
    }
  } else if (keys.arrowup || pad.rear) {
    camera.position
      .set(0, 1.32, 1.5)
      .applyQuaternion(body.quaternion)
      .add(body.position);
    camera.rotation.set(-0.125, Math.PI, 0, "YXZ");
    camera.quaternion.premultiply(body.quaternion);
  } else if (arrivalView) {
    const { angle } = arrivalView;
    camera.position
      .copy(body.position)
      .add(new T.Vector3(Math.sin(angle) * 12, 1.04, Math.cos(angle) * 12));
    camera.rotation.set(0.455, angle, 0, "YXZ");
  } else
    placeCamera(
      body,
      origin,
      yaw,
      Math.min(1, Math.hypot(car.velocity.x, car.velocity.z) / 50),
    );
  fall(elapsed, climate.weather, camera, origin, away || google ? null : lodge);
  const headingVector = car.quaternion.vmult({ x: 0, y: 0, z: -1 });
  const blink = signals.update(
    elapsed,
    Math.atan2(-headingVector.x, -headingVector.z),
    drive.angle,
  );
  const indicatorsHUD = el("indicators");
  indicatorsHUD.hidden = !signals.side();
  indicatorsHUD.textContent =
    signals.side() === 2 ? "◀  ▶" : signals.side() === 1 ? "▶" : "◀";
  indicatorsHUD.style.opacity = blink ? "1" : "0.3";
  indicatorsHUD.dataset.side = signals.side();
  lights(
    drive.braking,
    drive.gear < 0,
    dusk || climate.weather !== "Clear",
    harm.state.broken,
    blink,
  );
  harm.update(elapsed, origin);
  slides.update(elapsed, origin, walking, climate.weather === "Rain");
  lighting.follow(camera, walking ? camera.position : body.position);
  lamps(walking ? camera.position : body.position, dusk);
  const speed = Math.round(Math.hypot(car.velocity.x, car.velocity.z) * 3.6);
  const inside = !walking && !keys.arrowup && !pad.rear && view.mode === 2;
  const side = car.vectorToLocalFrame(car.velocity).x;
  audioFx.update({
    rpm: drive.rpm,
    siren:
      shiftDuty.state().active && shiftDuty.state().siren
        ? 10
        : police.state().unit?.distance,
    speed: Math.hypot(car.velocity.x, car.velocity.z),
    throttle:
      !walking && !drive.braking
        ? keys.w || keys.s
          ? 1
          : Math.abs(pad.gas ?? 0)
        : 0,
    rain: climate.weather === "Rain" && !indoors,
    slip: Math.max(0, Math.abs(side) - 1.2),
    walking,
  });
  windows.visible = !inside;
  dashboard.cabin.visible = inside;
  if (inside) dashboard.update(speed, drive, t, renderer, scene);
  el("instruments").hidden = walking || inside;
  el("speed").textContent = speed;
  el("gear").textContent =
    drive.gear < 0
      ? "R"
      : (setup.gearbox === "Automatic" ? "D" : "M") + drive.gear;
  el("fuelGauge").textContent =
    setup.fuel > 0 ? setup.fuel.toFixed(1) + " L" : "Empty · I to refill";
  el("rpm").textContent = Math.round(drive.rpm) + " rpm";
  el("braking").hidden = !drive.braking;
  el("braking").textContent = drive.handbrake ? "Handbrake" : "Brake";
  el("tach").style.setProperty("--rpm", Math.min(1, drive.rpm / 6500));
  // A wider lens and a touch of blur sell the speed.
  const rush = walking ? 0 : Math.min(1, Math.max(0, speed - 25) / 135);
  const lens = arrivalView
    ? 78
    : view.mode === 3 && !walking
      ? 59
      : 64 + rush * 28;
  if (Math.abs(lens - camera.fov) > 0.05) {
    camera.fov += (lens - camera.fov) * Math.min(1, elapsed * 3);
    camera.updateProjectionMatrix();
  }
  el("help").style.display =
    (walking && !indoors) || inside || (!walking && speed > 3) ? "none" : "";
  el("walkHelp").hidden = !indoors;
  el("driveHelp").hidden = indoors;
  if (!el("hud").hidden && t >= nextFix) {
    const heading = walking
      ? yaw
      : new T.Euler().setFromQuaternion(body.quaternion, "YXZ").y;
    const { lat, lon, bearing } = navigation(focus.x, focus.z, heading);
    plan.draw(focus, heading, walking ? car.position : null, bearing);
    if (indoors) el("street").textContent = "West College Pavilion";
    el("gps").textContent =
      lat.toFixed(5) +
      ", " +
      lon.toFixed(5) +
      " / " +
      String(Math.round(bearing) % 360).padStart(3, "0") +
      String.fromCharCode(176);
    nextFix = t + 75;
  }
  photoreal.update(t, origin, focus, dusk);
  if (photoreal.active && climate.weather === "Clear")
    Object.assign(scene.fog, { near: 400, far: 1100 });
  if (photoreal.active !== google) {
    google = photoreal.active;
    // Google draws its own distance, trees and posts.
    stream.far(!google);
    atmosphere();
  }
  stream.furniture(!google);
  if (t >= nextReport) {
    nextReport = t + 2000;
    el("status").textContent = skyLabel() + "   /   " + others.report();
  }
  el("stream").dataset.traffic = others.count();
  if (!walking)
    replay.record(elapsed, speed, drive.braking, drive.gear < 0, blink);
  post.render(rush);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
