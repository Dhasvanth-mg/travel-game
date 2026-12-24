import { transfer } from "./session.js";
import { origin as locationFrame } from "./projection.js";
import * as T from "three";

const el = (id) => document.getElementById(id);
const up = new T.Vector3(0, 1, 0);
const tmp = new T.Vector3();
export function playback({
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
  illuminate,
  post,
  audioFx,
  message,
  dashboard,
  windows,
  lights,
  rules,
  signs,
  police,
  shiftDuty,
}) {
  const controls = el("replay"),
    slider = el("timeline");
  let frames = [],
    markers = [];
  let clock = 0,
    at = 0,
    paused = false,
    before,
    previousHUD,
    orbit = 0.7,
    tilt = 0.33,
    radius = 8;
  let visible = new Set();
  const rig = [body, ...wheels];
  const active = () => !controls.hidden;
  let liveTape,
    capture = false;
  const graph = el("telemetry");
  const duration = el("recordTime");
  const archiveKey = "replay-v1";
  function telemetry() {
    const ctx = graph.getContext("2d"),
      w = graph.width,
      h = graph.height;
    const time = (t) =>
      (w * (t - frames[0].time)) / (frames.at(-1).time - frames[0].time);
    const peak = Math.max(40, ...frames.map((f) => f.speed));
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const f of frames)
      ctx.lineTo(time(f.time), h - (f.speed / peak) * (h - 3));
    ctx.lineTo(w, h);
    ctx.fillStyle = "#6392a9";
    ctx.fill();
    for (const m of markers) {
      ctx.fillStyle = m.damage ? "#ff5931" : "#ffb55c";
      ctx.fillRect(time(m.time), 0, 4, h);
    }
    ctx.fillStyle = "#fff";
    ctx.fillRect(time(at) - 1, 0, 3, h);
  }
  graph.onclick = (e) =>
    seek(
      frames[0].time +
        (e.offsetX / graph.clientWidth) * (frames.at(-1).time - frames[0].time),
    );
  el("photoMode").onclick = () => {
    pause(true);
    capture = true;
  };
  el("saveReplay").onclick = async () => {
    const ids = new Map(rig.map((mesh, index) => [mesh, index])),
      models = [];
    const packed = frames.map(({ poses, ...f }) => {
      const values = new Float64Array(poses.size * 8);
      let offset = 0;
      for (const [mesh, { p, q }] of poses) {
        if (!ids.has(mesh)) {
          ids.set(mesh, ids.size);
          models.push(mesh.userData.modelIndex ?? 0);
        }
        values[offset] = ids.get(mesh);
        p.toArray(values, offset + 1);
        q.toArray(values, offset + 4);
        offset += 8;
      }
      return { ...f, values };
    });
    const report = el("saveReplay");
    try {
      await transfer(
        { frames: packed, markers, models, location: locationFrame() },
        archiveKey,
      );
      report.textContent = "Saved";
      el("loadReplay").disabled = false;
    } catch {
      report.textContent = "Storage unavailable";
    }
  };
  el("loadReplay").onclick = async () => {
    try {
      const tape = await transfer(null, archiveKey);
      if (
        !tape ||
        JSON.stringify(tape.location) !== JSON.stringify(locationFrame())
      ) {
        el("loadReplay").textContent = tape
          ? "Different region"
          : "No saved replay";
        return;
      }
      if (!el("menu").open) return;
      const meshes = [...rig, ...tape.models.map(others.replica)];
      const saved = tape.frames.map(({ values, ...frame }) => {
        const poses = new Map();
        for (let i = 0; i < values.length; i += 8) {
          poses.set(meshes[values[i]], {
            p: new T.Vector3().fromArray(values, i + 1),
            q: new T.Quaternion().fromArray(values, i + 4),
          });
        }
        return { ...frame, poses };
      });
      liveTape = { frames, markers };
      frames = saved;
      markers = tape.markers;
      el("menu").close();
      open();
    } catch {
      el("loadReplay").textContent = "Cannot load";
    }
  };
  transfer(null, archiveKey)
    .then((tape) => (el("loadReplay").disabled = !tape))
    .catch(() => {});

  function clear() {
    clock = 0;
    frames.length = markers.length = 0;
  }
  function impact(speed, damage) {
    if (speed > 2) markers.push({ time: clock, speed, damage });
  }
  function record(dt, speed, brake, reverse, blink) {
    clock += dt;
    if (clock - (frames.at(-1)?.time ?? -1) < 1 / 30) return;
    const poses = new Map();
    function sample(mesh) {
      poses.set(mesh, {
        p: mesh.position.clone().add(origin),
        q: mesh.quaternion.clone(),
      });
    }
    rig.forEach(sample);
    const trafficLights = [];
    for (const car of others.cars()) {
      sample(car.mesh);
      trafficLights.push([car.braking, car.blink]);
    }
    frames.push({
      time: clock,
      speed,
      brake,
      reverse,
      poses,
      blink,
      trafficLights,
      patrol: police.state().unit ? { ...police.state().unit } : null,
      flash: police.state().timer,
      duty: shiftDuty.state().active
        ? {
            active: true,
            clock: shiftDuty.state().clock,
            siren: shiftDuty.state().siren,
          }
        : null,
      signals: rules.time(),
    });
    while (frames[0].time < clock - Number(duration.value)) frames.shift();
    while (markers[0]?.time < frames[0].time) markers.shift();
  }
  function pause(value) {
    paused = value;
    el("replayPlay").textContent = paused ? "Play" : "Pause";
  }
  function seek(time) {
    at = Math.min(frames.at(-1).time, Math.max(frames[0].time, time));
    pause(true);
  }
  function step(delta) {
    const next =
      delta === 1
        ? frames.find((f) => f.time > at + 0.0001)
        : frames.findLast((f) => f.time < at - 0.0001);
    if (next) seek(next.time);
  }
  function open() {
    if (frames.length < 2) {
      message("Drive a little first");
      return;
    }
    el("saveReplay").textContent = "Save replay";
    el("saveReplay").hidden = !!liveTape;
    el("photoMode").hidden = !el("googleCredit").hidden;
    at = frames[0].time;
    previousHUD = el("hud").hidden;
    el("hud").hidden = true;
    audioFx.quiet(true);
    controls.hidden = false;
    slider.min = at;
    slider.max = frames.at(-1).time;
    el("impacts").replaceChildren();
    for (const mark of markers) {
      const button = document.createElement("button");
      button.textContent =
        (mark.damage ? "Damage" : "Impact") +
        " · " +
        (mark.time - at).toFixed(1) +
        " s";
      button.onclick = () => seek(mark.time);
      el("impacts").appendChild(button);
    }
    before = undefined;
    pause(false);
    windows.visible = true;
    dashboard.cabin.visible = false;
    visible = new Set(others.cars().map((c) => c.mesh));
  }
  function close() {
    if (!active()) return;
    const live = new Set(others.cars().map((c) => c.mesh));
    for (const mesh of visible) if (!live.has(mesh)) scene.remove(mesh);
    for (const mesh of live) if (!mesh.parent) scene.add(mesh);
    visible.clear();
    capture = false;
    if (liveTape) {
      ({ frames, markers } = liveTape);
      liveTape = null;
    }
    shiftDuty.replay(shiftDuty.state());
    controls.hidden = true;
    el("hud").hidden = previousHUD;
    audioFx.quiet(false);
  }
  function play() {
    if (at >= frames.at(-1).time) at = frames[0].time;
    pause(!paused);
  }
  el("replayPlay").onclick = play;
  el("previousFrame").onclick = () => step(-1);
  el("nextFrame").onclick = () => step(1);
  el("replayExit").onclick = close;
  slider.oninput = () => seek(slider.valueAsNumber);
  function key(e) {
    if (e.target.tagName === "SELECT" && e.key.startsWith("Arrow")) return;
    if ([" ", "ArrowLeft", "ArrowRight", "Escape", "q", "Q"].includes(e.key))
      e.preventDefault();
    if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
    else if (!e.repeat && e.key === " ") play();
    else if (e.key === "Escape" || e.key.toLowerCase() === "q") close();
  }
  function look(e) {
    if (e.buttons !== 1) return;
    el("replayCamera").value = "Orbit";
    orbit -= e.movementX * 0.006;
    tilt = T.MathUtils.clamp(tilt + e.movementY * 0.006, 0.07, 1.48);
  }
  function zoom(dy) {
    radius = T.MathUtils.clamp(radius * Math.exp(dy * 0.001), 3.5, 42);
  }

  function frame(t, dark) {
    const dt = before === undefined ? 0 : Math.min(0.12, (t - before) / 1000);
    before = t;
    let i = frames.findIndex((f) => f.time >= at);
    if (i < 0) i = frames.length - 1;
    const b = frames[i],
      a = frames[Math.max(0, i - 1)],
      s = a === b ? 0 : (at - a.time) / (b.time - a.time);
    const focus = tmp.copy(a.poses.get(body).p).lerp(b.poses.get(body).p, s);
    if (!stream(focus, null)) return;
    origin.set(
      Math.floor(focus.x / 100) * 100,
      0,
      Math.floor(focus.z / 100) * 100,
    );
    terrainRoot.position.copy(origin).negate();
    rules.step(0);
    signs(focus, origin, a.signals);
    shiftDuty.replay(a.duty);
    police.render(origin, a.patrol ?? null, a.flash);
    // Only draw recorded poses. Live Cannon bodies stay at their original locations.
    const next = new Set();
    let index = 0;
    for (const [mesh, pose] of a.poses) {
      const dest = b.poses.get(mesh) ?? pose;
      mesh.position.copy(pose.p).lerp(dest.p, s).sub(origin);
      mesh.quaternion.slerpQuaternions(pose.q, dest.q, s);
      if (!rig.includes(mesh)) {
        const lamps = a.trafficLights?.[index++];
        if (lamps) others.lampState(mesh, ...lamps);
        if (!mesh.parent) scene.add(mesh);
        next.add(mesh);
      }
    }
    for (const mesh of visible) if (!next.has(mesh)) scene.remove(mesh);
    visible = next;
    lights(a.brake, a.reverse, dark, [], a.blink);
    const target = body.position.clone().addScaledVector(up, 0.55);
    const mode = el("replayCamera").value;
    if (mode === "Orbit") {
      camera.position
        .set(
          Math.sin(orbit) * Math.cos(tilt),
          Math.sin(tilt),
          Math.cos(orbit) * Math.cos(tilt),
        )
        .multiplyScalar(radius)
        .add(target);
    } else if (mode === "Drone") {
      camera.position.copy(target).add(new T.Vector3(0, 39, 10));
    } else {
      camera.position
        .set(0, 2.3, mode === "Front" ? -7.2 : 7.2)
        .applyQuaternion(body.quaternion)
        .add(body.position);
    }
    camera.lookAt(target);
    lighting.follow(camera, body.position);
    illuminate(body.position);
    post.render(0);
    if (capture) {
      capture = false;
      // The WebGL canvas excludes the page footer. Keep map and photo credits on exports.
      const canvas = document.createElement("canvas");
      const source = renderer.domElement;
      canvas.width = source.width;
      canvas.height = source.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(source, 0, 0);
      const size = Math.max(11, Math.round(canvas.width / 100));
      ctx.font = size + "px system-ui";
      const lines = [];
      for (const el of document.querySelectorAll("#credits > *")) {
        const label = el.textContent.trim();
        if (!label) continue;
        let row = "";
        for (const word of label.split(/\s+/)) {
          if (
            row &&
            ctx.measureText(row + " " + word).width > canvas.width - 2 * size
          ) {
            lines.push(row);
            row = "";
          }
          row += (row ? " " : "") + word;
        }
        lines.push(row);
      }
      ctx.fillStyle = "rgba(0,0,0,.72)";
      const h = size * (1.25 * lines.length + 0.75);
      ctx.fillRect(
        0,
        canvas.height - h,
        Math.max(...lines.map((t) => ctx.measureText(t).width)) + 2 * size,
        h,
      );
      ctx.fillStyle = "white";
      lines.forEach((t, i) =>
        ctx.fillText(t, size, canvas.height - h + size * 1.25 * (i + 1)),
      );
      canvas.toBlob((file) => {
        if (!file) return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = "travel-game-" + Date.now() + ".png";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      });
    }
    telemetry();
    slider.value = at;
    el("elapsed").textContent =
      (at - frames[0].time).toFixed(1) +
      " / " +
      (frames.at(-1).time - frames[0].time).toFixed(1) +
      " s · " +
      a.speed +
      " km/h";
    if (!paused) {
      if (at >= frames.at(-1).time) pause(true);
      else
        at = Math.min(
          frames.at(-1).time,
          at + dt * Number(el("replayRate").value),
        );
    }
  }
  return { active, open, close, record, frame, clear, impact, key, look, zoom };
}
