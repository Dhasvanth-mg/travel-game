import * as T from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import {
  GoogleCloudAuthPlugin,
  GLTFExtensionsPlugin,
} from "3d-tiles-renderer/plugins";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { origin } from "./projection.js";

// Matches the axes used by projection.js.
const length = Math.hypot(0.695, 0.719);
const EAST = 0.695 / length,
  SOUTH = 0.719 / length;

// Rotation and translation taking Earth-centred metres to the local world.
function localFrame() {
  const [lat, lon] = origin().map((v) => (v * Math.PI) / 180);
  const sin = Math.sin(lat),
    cos = Math.cos(lat),
    sl = Math.sin(lon),
    cl = Math.cos(lon);
  const e = new T.Vector3(-sl, cl, 0),
    n = new T.Vector3(-sin * cl, -sin * sl, cos),
    up = new T.Vector3(cos * cl, cos * sl, sin);
  const e2 = 0.00669437999014,
    radius = 6378137 / Math.sqrt(1 - e2 * sin * sin);
  const at = new T.Vector3(
    radius * cos * cl,
    radius * cos * sl,
    radius * (1 - e2) * sin,
  );
  const x = e.clone().multiplyScalar(-EAST).addScaledVector(n, SOUTH),
    z = e.clone().multiplyScalar(SOUTH).addScaledVector(n, EAST);
  return new T.Matrix4().set(
    ...[x.x, x.y, x.z, -x.dot(at)],
    ...[up.x, up.y, up.z, -up.dot(at)],
    ...[z.x, z.y, z.z, -z.dot(at)],
    ...[0, 0, 0, 1],
  );
}

const probe = new T.Raycaster(),
  downward = new T.Vector3(0, -1, 0);
const surfaces = (group, x, z) => {
  probe.set(new T.Vector3(x, 9000, z), downward);
  return probe.intersectObject(group, true);
};

// Outside its 3D cities Google serves flat satellite imagery. Only geometry
// standing above the street where the map has buildings counts as coverage.
export function hasBuildings(group, street, footprints) {
  let sampled = 0,
    raised = 0;
  // Each footprint may carry its own ground height, so hills are not roofs.
  for (const [x, z, ground = street] of footprints) {
    const hit = surfaces(group, x, z)[0];
    if (!hit) continue;
    sampled++;
    if (hit.point.y - ground > 4) raised++;
  }
  return raised >= 3 && raised >= sampled * 0.3;
}

// Google Photorealistic 3D Tiles replace the generated scenery visually.
// Driving and collisions still use the terrain and footprints underneath.
export function googleBuildings(
  scene,
  camera,
  renderer,
  generated,
  stream,
  message,
) {
  const form = document.getElementById("googleForm"),
    input = document.getElementById("googleKey"),
    remove = document.getElementById("googleRemove"),
    credit = document.getElementById("googleCredit");
  const key = localStorage.googleKey;
  remove.hidden = !key;
  form.onsubmit = (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) return;
    localStorage.googleKey = value;
    if (location.pathname.endsWith("/live.html")) location.reload();
    else location.href = new URL("live.html", location.href).href;
  };
  remove.onclick = () => {
    delete localStorage.googleKey;
    location.reload();
  };
  if (!key || !location.pathname.endsWith("/live.html"))
    return { active: false, update() {} };

  const tiles = new TilesRenderer();
  tiles.registerPlugin(
    new GoogleCloudAuthPlugin({ apiToken: key, autoRefreshToken: true }),
  );
  tiles.registerPlugin(
    new GLTFExtensionsPlugin({
      dracoLoader: new DRACOLoader().setDecoderPath(
        "https://www.gstatic.com/draco/versioned/decoders/1.5.7/",
      ),
    }),
  );
  tiles.errorTarget = 12;
  tiles.setCamera(camera);
  scene.add(tiles.group);
  const frame = localFrame();
  const state = { active: false, update };
  let lift = null,
    probed = 0,
    loaded = 0,
    told = false,
    failed = false;
  // The photographs already contain their lighting.
  tiles.addEventListener("load-model", ({ scene: model }) =>
    model.traverse((m) => {
      if (m.material) m.material.toneMapped = false;
    }),
  );
  tiles.addEventListener("load-error", () => {
    if (failed || state.active) return;
    failed = true;
    message("Google 3D tiles did not load · Check the API key", 6000);
  });
  const list = [];

  // Centres of the mapped buildings close to the player, in rendered space.
  function nearby(focus, offset) {
    return stream
      .maps()
      .flatMap((m) => m.outlines)
      .map((pts) =>
        [0, 1].map((k) => pts.reduce((sum, v) => sum + v[k], 0) / pts.length),
      )
      .filter(([x, z]) => Math.hypot(x - focus.x, z - focus.z) < 120)
      .slice(0, 40)
      .map(([x, z]) => [x - offset.x, z - offset.z, stream.height({ x, z })]);
  }

  function place(offset) {
    const m = frame.clone();
    m.elements[12] -= offset.x;
    m.elements[13] += lift ?? 0;
    m.elements[14] -= offset.z;
    m.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
    tiles.group.updateMatrixWorld(true);
  }

  // Line the photographed ground up with the ground being driven on.
  function update(t, offset, focus, ground) {
    place(offset);
    camera.updateMatrixWorld();
    tiles.setResolutionFromRenderer(camera, renderer);
    tiles.update();
    if (t > probed && Number.isFinite(ground)) {
      probed = t + 1000;
      const hits = surfaces(
        tiles.group,
        focus.x - offset.x,
        focus.z - offset.z,
      );
      if (hits.length) {
        loaded ||= t;
        // The lowest surface is the street, not a tree or roof above it.
        const surface = hits[hits.length - 1].point.y;
        const next = (lift ?? 0) + ground - surface;
        lift =
          lift === null || Math.abs(next - lift) > 4
            ? next
            : lift + (next - lift) * 0.25;
        place(offset);
        state.active ||= hasBuildings(
          tiles.group,
          ground,
          nearby(focus, offset),
        );
        if (!state.active && !told && t - loaded > 15000) {
          told = true;
          message("No Google 3D buildings here · Showing the map's", 6000);
        }
      }
    }
    generated.visible = !state.active;
    tiles.group.visible = state.active;
    list.length = 0;
    tiles.getAttributions(list);
    credit.hidden = !state.active;
    credit.textContent =
      "Google · " +
      list
        .filter((a) => a.type === "string")
        .map((a) => a.value)
        .join("; ");
  }
  return state;
}
