import * as T from "three";
import { setup, configure, tank, presets } from "./setup.js";
import { car, rig } from "./physics.js";
import { vehicle, finishes } from "./vehicle.js";

export function payload(kg) {
  setup.payload = kg;
  car.mass = 1200 + kg;
  car.updateMassProperties();
  car.wakeUp();
}
export function garage(renderer, world) {
  const el = (id) => document.getElementById(id);
  const dialog = el("garage"),
    canvas = el("turntable");
  let model,
    studio,
    angle = -0.77;
  const fields = ["paint", "rims", ...Object.keys(presets)];
  for (const [key, options] of Object.entries(presets)) {
    for (const option of Object.keys(options))
      el(key).add(new Option(option, option));
  }
  function apply() {
    finishes.paint.color.set(setup.paint);
    finishes.rim.color.set(setup.rims);
    const [spring, bump, rebound] = presets.suspension[setup.suspension];
    for (const wheel of rig.wheelInfos) {
      wheel.suspensionStiffness = spring;
      wheel.dampingCompression = bump;
      wheel.dampingRelaxation = rebound;
    }
  }
  function restore(data) {
    configure(data);
    apply();
    payload(0);
  }
  function draw() {
    if (!studio) {
      studio = new T.Scene();
      model = vehicle({ bare: true });
      studio.add(model.body, ...model.wheels);
      model.wheels.forEach((wheel, i) =>
        wheel.position.set(i % 2 ? 0.86 : -0.86, -0.39, i < 2 ? -1.34 : 1.34),
      );
      const key = new T.DirectionalLight(0xffefd8, 3.5);
      key.position.set(4, 6, 2);
      studio.add(key, new T.HemisphereLight(0xd8edff, 0x918273, 2.2));
      const stage = new T.Mesh(
        new T.CylinderGeometry(3.2, 3.3, 0.17, 64),
        new T.MeshStandardMaterial({ color: 0x41515a }),
      );
      stage.position.y = -0.81;
      studio.add(stage);
      studio.background = new T.Color(0x14232a);
    }
    const camera = new T.PerspectiveCamera(
      32,
      canvas.width / canvas.height,
      0.05,
      25,
    );
    camera.position.set(6.1 * Math.sin(angle), 1.95, 6.1 * Math.cos(angle));
    camera.lookAt(0, 0, 0);
    studio.environment = world.environment;
    studio.environmentIntensity = 0.75;
    const source = renderer.domElement;
    const ratio = renderer.getPixelRatio(),
      previous = renderer.getViewport(new T.Vector4());
    const w = Math.min(source.width, Math.floor(source.height * camera.aspect)),
      h = Math.round(w / camera.aspect);
    renderer.setViewport(0, 0, w / ratio, h / ratio);
    renderer.render(studio, camera);
    canvas
      .getContext("2d")
      .drawImage(
        source,
        0,
        source.height - h,
        w,
        h,
        0,
        0,
        canvas.width,
        canvas.height,
      );
    renderer.setViewport(previous);
    el("tank").textContent = setup.fuel.toFixed(2) + " / " + tank + " L";
    el("mass").textContent =
      car.mass +
      " kg · " +
      Math.round(305 * presets.engine[setup.engine]) +
      " Nm peak · " +
      (setup.metres / 1000).toFixed(2) +
      " km driven";
    el("refill").disabled = setup.fuel >= tank-.005;
  }
  for (const key of fields) {
    el(key).oninput = () => {
      setup[key] = el(key).value;
      apply();
      draw();
    };
  }
  canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove = (e) => {
    if (e.buttons === 1) {
      angle -= e.movementX * 0.012;
      draw();
    }
  };
  el("refill").onclick = () => {
    setup.fuel = tank;
    draw();
  };
  el("stock").onclick = () => {
    const { payload: load, metres, fuel } = setup;
    restore({ fuel, metres });
    payload(load);
    sync();
  };
  function sync() {
    for (const key of fields) el(key).value = setup[key];
    draw();
  }
  function open() {
    dialog.showModal();
    sync();
  }
  el("garageButton").onclick = open;
  el("garageBack").onclick = () => dialog.close();
  return { restore, open };
}
