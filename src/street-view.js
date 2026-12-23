import * as T from "three";

const views = [
  { id: "585", z: 17.8, title: "College Avenue at Allen Street" },
  { id: "586", z: 5.4, title: "West College Avenue" },
  { id: "588", z: -21.7, title: "State Theatre" },
];
const el = (id) => document.getElementById(id);

export function streetView(
  scene,
  renderer,
  lighting,
  stream,
  terrainRoot,
  vehicle,
) {
  const panel = el("comparison"),
    output = el("replica"),
    photo = el("reference");
  const camera = new T.PerspectiveCamera(64, 4 / 3, 0.08, 450);
  let index = 0,
    revision = "";
  function select(n) {
    index = (n + views.length) % views.length;
    const shot = views[index];
    photo.src = STREET_IMAGES[shot.id];
    photo.alt = "Street photograph of " + shot.title;
    el("streetTitle").textContent = shot.title;
    revision = "";
  }
  function close() {
    panel.hidden = true;
  }
  el("returnMap").onclick = close;
  el("photos").onclick = () => {
    select(0);
    panel.hidden = false;
  };
  el("previousPhoto").onclick = () => select(index - 1);
  el("nextPhoto").onclick = () => select(index + 1);
  el("atlas").addEventListener("close", close);
  function render() {
    if (panel.hidden) return;
    const shot = views[index],
      x = 1.45,
      z = shot.z;
    const y = stream.height({ x, z });
    const loaded =
      Number.isFinite(y) && Number.isFinite(stream.height({ x, z: z - 100 }));
    el("outOfRange").hidden = loaded;
    output.hidden = !loaded;
    if (!loaded) return;
    const stamp = [
      index,
      stream.revision(),
      innerWidth,
      innerHeight,
      document.getElementById("stream").dataset.imagery,
    ].join(":");
    if (stamp === revision) return;
    revision = stamp;
    const canvas = renderer.domElement;
    // WebGLRenderer takes CSS pixels. drawImage reads drawing-buffer pixels.
    const h = Math.floor(Math.min(canvas.height, canvas.width * 0.75) / 3) * 3,
      w = (h / 3) * 4;
    const ratio = renderer.getPixelRatio();
    const previous = renderer.getViewport(new T.Vector4());
    camera.position.set(x, y + 1.55, z).add(terrainRoot.position);
    camera.rotation.set(0.027, 0, 0);
    lighting.follow(camera, camera.position);
    const wasVisible = vehicle.map((obj) => obj.visible);
    try {
      for (const obj of vehicle) obj.visible = false;
      renderer.setViewport(0, 0, w / ratio, h / ratio);
      renderer.render(scene, camera);
      output
        .getContext("2d")
        .drawImage(
          canvas,
          0,
          canvas.height - h,
          w,
          h,
          0,
          0,
          output.width,
          output.height,
        );
      output.dataset.frame = shot.id;
    } finally {
      renderer.setViewport(previous);
      vehicle.forEach((obj, i) => (obj.visible = wasVisible[i]));
    }
  }
  return {
    render,
    close,
    get active() {
      return !panel.hidden;
    },
  };
}
