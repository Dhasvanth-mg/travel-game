import * as T from "three";
import { assembly } from "./vehicle.js";

// An emissive display fixed to the dashboard, in chassis coordinates.
function cluster() {
  const face = document.createElement("canvas");
  face.width = 768;
  face.height = 288;
  const ctx = face.getContext("2d");
  const texture = new T.CanvasTexture(face);
  texture.colorSpace = T.SRGBColorSpace;
  texture.minFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  const trim = new T.MeshBasicMaterial({ map: texture });
  const mesh = new T.Mesh(new T.PlaneGeometry(0.406, 0.152), trim);
  mesh.position.set(-0.35, 0.351, -0.393);
  mesh.rotation.x = -0.26;
  let last = "";
  function paint(speed, drive) {
    const rpm = Math.round(drive.rpm / 50) * 50;
    const key = [speed, rpm, drive.gear, drive.braking].join();
    if (key === last) return;
    last = key;
    ctx.fillStyle = "#0d131a";
    ctx.fillRect(0, 0, 768, 288);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#d6dfe3";
    ctx.font = "bold 29px sans-serif";
    ctx.fillText("km/h", 204, 214);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 142px sans-serif";
    ctx.fillText(speed, 203, 128);
    ctx.font = "bold 78px sans-serif";
    ctx.fillStyle = "#ffb057";
    ctx.fillText(drive.gear < 0 ? "R" : "D" + drive.gear, 408, 128);
    if (drive.braking) {
      ctx.font = "bold 30px sans-serif";
      ctx.fillStyle = "#ff5144";
      ctx.fillText("BRAKE", 409, 214);
    }
    ctx.translate(596, 151);
    for (let i = 0; i <= 35; i++) {
      const a = (0.78 + (1.44 * i) / 35) * Math.PI;
      ctx.strokeStyle =
        i >= 30 ? "#fe6651" : i * 200 <= rpm ? "#ffb057" : "#54616e";
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(94 * Math.cos(a), 94 * Math.sin(a));
      ctx.lineTo(116 * Math.cos(a), 116 * Math.sin(a));
      ctx.stroke();
    }
    ctx.font = "bold 55px sans-serif";
    ctx.fillStyle = "white";
    ctx.fillText(rpm, 0, 0);
    ctx.font = "26px sans-serif";
    ctx.fillText("rpm", 0, 59);
    ctx.resetTransform();
    texture.needsUpdate = true;
  }
  return { mesh, paint };
}

export function cockpit(body) {
  const { box, finish } = assembly();
  const vinyl = new T.MeshStandardMaterial({
    color: 0x23272a,
    roughness: 0.83,
  });
  const rubber = new T.MeshStandardMaterial({ color: 0x101319 });
  const satin = new T.MeshStandardMaterial({ color: 0x828993, roughness: 0.4 });
  const accent = new T.MeshStandardMaterial({ color: 0xe6712d });
  box(vinyl, 0, 0.186, -0.732, 1.727, 0.328, 0.542, 0.057);
  box(rubber, -0.35, 0.345, -0.465, 0.492, 0.226, 0.112, 0.021, -0.26);
  box(satin, 0.381, 0.27, -0.455, 0.81, 0.025, 0.024);
  box(accent, 0.375, 0.294, -0.455, 0.808, 0.014, 0.022);
  box(vinyl, 0.046, 0.18, -0.437, 0.246, 0.28, 0.091, 0.021);
  for (const x of [0.047, 0.59, -0.683]) {
    box(rubber, x, 0.288, -0.389, 0.162, 0.074, 0.048, 0.016);
    for (const y of [0.27, 0.289, 0.308])
      box(satin, x, y, -0.362, 0.14, 0.005, 0.01);
  }
  for (const x of [0.003, 0.093]) {
    box(satin, x, 0.177, -0.387, 0.064, 0.064, 0.024, 0.01);
    box(rubber, x, 0.177, -0.37, 0.057, 0.057, 0.026, 0.01);
  }
  for (const side of [-1, 1]) {
    box(vinyl, side * 0.796, 0.163, 0.108, 0.132, 0.315, 1.23, 0.03);
    box(accent, side * 0.733, 0.238, 0.036, 0.018, 0.012, 0.795);
    box(satin, side * 0.72, 0.205, -0.256, 0.017, 0.031, 0.122, 0.006);
    box(rubber, side * 0.74, 0.28, -0.223, 0.057, 0.081, 0.258, 0.016);
  }
  // Inboard windshield pillars and mirror housing.
  box(vinyl, 0, 0.857, -0.22, 1.48, 0.062, 0.226, 0.018);
  box(rubber, 0, 0.732, -0.387, 0.259, 0.085, 0.038, 0.012);
  box(rubber, 0, 0.8, -0.409, 0.034, 0.093, 0.067);
  const cabin = finish();
  cabin.traverse((child) => {
    child.castShadow = false;
  });
  const steering = assembly();
  steering.add(new T.TorusGeometry(0.173, 0.018, 10, 44), rubber);
  steering.box(satin, 0, 0, 0, 0.34, 0.034, 0.024, 0.008);
  steering.box(vinyl, 0, -0.083, 0, 0.04, 0.16, 0.025, 0.007);
  steering.box(vinyl, 0, 0, 0.013, 0.143, 0.107, 0.061, 0.024);
  steering.box(accent, 0, 0.174, 0.001, 0.015, 0.041, 0.042, 0.006);
  steering.box(satin, 0, 0, 0.046, 0.055, 0.014, 0.008, 0.003);
  const wheel = steering.finish();
  wheel.position.set(-0.35, 0.162, -0.234);
  wheel.rotation.order = "XZY";
  wheel.rotation.x = -0.254;
  wheel.traverse((child) => {
    child.castShadow = false;
  });
  const dash = cluster();
  const mirror = new T.WebGLRenderTarget(384, 104);
  const display = new T.Mesh(
    new T.PlaneGeometry(0.236, 0.066),
    new T.MeshBasicMaterial({ map: mirror.texture }),
  );
  display.position.set(0, 0.732, -0.366);
  display.geometry.scale(-1, 1, 1);
  display.material.side = T.DoubleSide;
  const rear = new T.PerspectiveCamera(27, 384 / 104, 0.08, 230);
  cabin.add(wheel, dash.mesh, display);
  body.add(cabin);
  let refreshAt = 0;
  function update(speed, drive, t, renderer, scene) {
    wheel.rotation.z = drive.angle * 4.5;
    dash.paint(speed, drive);
    if (t < refreshAt) return;
    refreshAt = t + 67;
    rear.position
      .set(0, 0.59, 2.21)
      .applyQuaternion(body.quaternion)
      .add(body.position);
    rear.rotation.set(-0.104, Math.PI, 0, "YXZ");
    rear.quaternion.premultiply(body.quaternion);
    cabin.visible = false;
    renderer.setRenderTarget(mirror);
    renderer.render(scene, rear);
    renderer.setRenderTarget(null);
    cabin.visible = true;
  }
  return { cabin, update };
}
