import * as T from "three";
import { TilesRenderer } from "3d-tiles-renderer";
import {
  GoogleCloudAuthPlugin,
  GLTFExtensionsPlugin,
} from "3d-tiles-renderer/plugins";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { origin } from "./projection.js";
import terrain from "../data/terrain.json" with { type: "json" };
import { clip, cutStreet, paintStreets } from "./hybrid.js";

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

// Outside its 3D cities Google serves flat satellite imagery. Real 3D has
// walls, so neighbouring samples jump in height; draped hills do not.
export function isSolid(heights, width) {
  let walls = 0;
  heights.forEach((y, i) => {
    if (y === undefined) return;
    for (const j of [i % width < width - 1 ? i + 1 : -1, i + width])
      if (heights[j] !== undefined && Math.abs(heights[j] - y) > 6) walls++;
  });
  return walls >= 5;
}

// Google Photorealistic 3D Tiles supply the buildings. Driving, collisions and
// the street surface still come from the generated world underneath.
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
  tiles.errorTarget = 14;
  tiles.setCamera(camera);
  scene.add(tiles.group);
  const frame = localFrame();
  const state = { active: false, update };
  const tint = new T.Color();
  // Google heights are above the ellipsoid and ours above the downtown
  // elevation, so the shift is close to minus that, give or take the geoid.
  const guess = -terrain.base;
  let lift = guess,
    fitted = false,
    loaded = 0,
    told = false,
    failed = false,
    evening,
    scan = null,
    diffs = [],
    points = [],
    listed = 0,
    measured = 0,
    refreshed = 0,
    settled = false,
    painted = "",
    corner = [0, 0];
  tiles.addEventListener("load-model", ({ scene: model }) =>
    model.traverse((m) => {
      if (!m.material) return;
      m.material.color.copy(tint);
      m.material.onBeforeCompile = cutStreet;
    }),
  );
  tiles.addEventListener("load-error", () => {
    if (failed || state.active) return;
    failed = true;
    message("Google 3D tiles did not load · Check the API key", 6000);
  });
  const list = [];

  function place(offset) {
    const m = frame.clone();
    m.elements[12] -= offset.x;
    m.elements[13] += lift;
    m.elements[14] -= offset.z;
    m.decompose(tiles.group.position, tiles.group.quaternion, tiles.group.scale);
    tiles.group.updateMatrixWorld(true);
  }

  // Line the photographed ground up with the ground being driven on. A ray or
  // two per frame keeps this from stalling; bumps such as cars are outvoted.
  function align(t, offset, focus) {
    // A ray through a detailed city is costly; ease off once lined up.
    if (fitted && t < measured) return;
    measured = t + (settled ? 1000 : 150);
    if (t > listed) {
      listed = t + 2000;
      points = stream
        .maps()
        .flatMap((m) => m.roads)
        .map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
        .filter(([x, z]) => Math.hypot(x - focus.x, z - focus.z) < 60);
    }
    for (let n = fitted ? 1 : 12; n > 0; n--) {
      const [x, z] = points.length
        ? points[(Math.random() * points.length) | 0]
        : [focus.x + Math.random() * 20 - 10, focus.z + Math.random() * 20 - 10];
      const ground = stream.height({ x, z });
      if (!Number.isFinite(ground)) continue;
      const hits = surfaces(tiles.group, x - offset.x, z - offset.z);
      if (!hits.length) continue;
      loaded ||= t;
      diffs.push(ground - hits[hits.length - 1].point.y);
    }
    if (diffs.length < 12) return;
    const d = diffs.sort((a, b) => a - b)[8];
    diffs = [];
    settled = Math.abs(d) < 1;
    const next = lift + (!fitted || Math.abs(d) > 4 ? d : d * 0.3);
    // Coarse whole-globe tiles can be kilometres out. Following one would move
    // the city out of view, and nothing finer would ever load.
    if (Math.abs(next - guess) > 200) return;
    lift = next;
    fitted = true;
  }

  // Look for walls around the player, a few rays per frame.
  function look(offset, focus) {
    scan ??= { x: focus.x - 80, z: focus.z - 80, y: [], i: 0 };
    for (let n = 0; n < 2 && scan.i < 81; n++, scan.i++) {
      const hit = surfaces(
        tiles.group,
        scan.x + 20 * (scan.i % 9) - offset.x,
        scan.z + 20 * Math.floor(scan.i / 9) - offset.z,
      )[0];
      scan.y[scan.i] = hit?.point.y;
    }
    if (scan.i < 81) return false;
    const solid = isSolid(scan.y, 9);
    scan = null;
    return solid;
  }

  function update(t, offset, focus, dusk) {
    place(offset);
    camera.updateMatrixWorld();
    // Choosing tiles walks thousands of them, which ten times a second covers.
    if (t > refreshed) {
      refreshed = t + 100;
      tiles.setResolutionFromRenderer(camera, renderer);
      tiles.update();
    }
    if (dusk !== evening) {
      evening = dusk;
      // The photographs were taken in daylight; grade them toward sunset.
      tint.set(dusk ? 0xa8869c : 0xffffff);
      tiles.group.traverse((m) => m.material?.color.copy(tint));
    }
    align(t, offset, focus);
    if (!state.active && fitted) {
      state.active = look(offset, focus);
      if (!state.active && !told && loaded && t - loaded > 15000) {
        told = true;
        message("No Google 3D buildings here · Showing the map's", 6000);
      }
    }
    tiles.group.visible = state.active;
    clip.uHybrid.value = +state.active;
    generated.traverse((m) => {
      if (m.isMesh) m.visible = !state.active || !!m.userData.ground;
    });
    if (state.active) {
      const x = Math.round(focus.x / 20) * 20,
        z = Math.round(focus.z / 20) * 20;
      const stamp = x + "," + z + "," + stream.revision();
      if (stamp !== painted) {
        painted = stamp;
        corner = paintStreets(
          stream.maps().flatMap((m) => m.roads),
          stream.height,
          x,
          z,
          stream.height(focus) || 0,
        );
      }
      clip.uCorner.value.set(corner[0] - offset.x, corner[1] - offset.z);
    }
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
