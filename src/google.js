import * as T from "three";
import { TilesRenderer, WGS84_ELLIPSOID } from "3d-tiles-renderer";
import { GoogleCloudAuthPlugin } from "3d-tiles-renderer/core/plugins";
import { GLTFExtensionsPlugin } from "3d-tiles-renderer/plugins";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { coords } from "./projection.js";
import { closest } from "./routes.js";
import { inside } from "./passage.js";
import terrain from "../data/terrain.json" with { type: "json" };
import {
  clip,
  cutStreet,
  paintStreets,
  setShift,
  SHIFT_CELLS,
  SHIFT_STEP,
} from "./hybrid.js";

// The driving world is flat. A single Earth tangent drops nearly 200 m after
// a 50 km drive, enough to break height alignment. Orient a local tangent from
// the game's own projection, including the change of heading along the route.
export function localFrame(anchorX, anchorZ) {
  const radians = (x, z) => coords(x, z).reverse().map(T.MathUtils.degToRad);
  const at = radians(anchorX, anchorZ);
  const ellipsoid = WGS84_ELLIPSOID;
  const point = ellipsoid.getCartographicToPosition(...at, 0, new T.Vector3());
  const up = ellipsoid.getCartographicToNormal(...at, new T.Vector3());
  const right = ellipsoid
    .getCartographicToPosition(
      ...radians(anchorX + 1, anchorZ),
      0,
      new T.Vector3(),
    )
    .sub(point);
  const z = right.cross(up).normalize();
  const x = new T.Vector3().crossVectors(up, z);
  const matrix = new T.Matrix4().makeBasis(x, up, z).transpose();
  return matrix.setPosition(
    anchorX - x.dot(point),
    -up.dot(point),
    anchorZ - z.dot(point),
  );
}

// Look for abrupt steps relative to the local slope. A constant steep grade
// or one isolated spike should not hide all of the game's buildings.
export function isSolid(heights, width) {
  const slopes = [[], []];
  heights.forEach((y, i) => {
    if (!Number.isFinite(y)) return;
    if (i % width < width - 1 && Number.isFinite(heights[i + 1]))
      slopes[0].push(heights[i + 1] - y);
    if (Number.isFinite(heights[i + width]))
      slopes[1].push(heights[i + width] - y);
  });
  let walls = 0;
  for (const steps of slopes) {
    if (!steps.length) continue;
    const slope = rank(steps, 0.5);
    for (const step of steps)
      if (Math.abs(step) > 6 && Math.abs(step - slope) > 6) walls++;
  }
  return walls >= 5;
}

// Hold through a brief gap while turning the camera. Continue checking even
// after the first successful fit, so model coverage works in both directions.
export function coverage() {
  let started, last;
  return (now, solid, visible = true) => {
    started ??= now;
    if (solid) last = now;
    if (last !== undefined && now - last < 5500)
      return visible ? "active" : "loading";
    return last !== undefined || now - started >= 15000
      ? "unavailable"
      : "loading";
  };
}

// Draws Google's tiles from straight above or below into a grid of heights.
const AREA = 320,
  PIXELS = 160;
export function heightProbe(renderer) {
  const target = new T.WebGLRenderTarget(PIXELS, PIXELS, {
    // RGBA8 works even without renderable floating point textures. Encode
    // the signed height in centimetres and use alpha to mark empty pixels.
    type: T.UnsignedByteType,
    magFilter: T.NearestFilter,
    minFilter: T.NearestFilter,
  });
  const scene = new T.Scene();
  scene.overrideMaterial = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexShader:
      "varying float level;void main(){vec4 w=modelMatrix*vec4(position,1.);level=w.y;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: `varying float level;
      void main(){
        float n=floor((level+12000.)*100.+.5);
        vec3 bytes=mod(floor(n/vec3(65536.,256.,1.)),256.);
        gl_FragColor=vec4(bytes/255.,1.);
      }`,
  });
  const camera = new T.OrthographicCamera(
    -AREA / 2,
    AREA / 2,
    AREA / 2,
    -AREA / 2,
    1,
    30000,
  );
  const clear = new T.Color();
  // `below` sees the lowest surface, which is the ground; above sees roofs.
  return async function read(group, x, z, below) {
    camera.position.set(x, below ? -12000 : 12000, z);
    camera.rotation.set(below ? Math.PI / 2 : -Math.PI / 2, 0, 0);
    camera.updateMatrixWorld();
    const parent = group.parent,
      visible = group.visible,
      alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    const previous = renderer.getRenderTarget();
    try {
      group.visible = true;
      scene.add(group);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.clear();
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clear, alpha);
      parent.add(group);
      group.visible = visible;
    }
    const data = new Uint8Array(PIXELS * PIXELS * 4);
    await renderer.readRenderTargetPixelsAsync(
      target,
      0,
      0,
      PIXELS,
      PIXELS,
      data,
    );
    return (u, v) => {
      const col = Math.floor(((u - x) / AREA + 0.5) * PIXELS),
        row = Math.floor(((below ? v - z : z - v) / AREA + 0.5) * PIXELS);
      if (col < 0 || row < 0 || col >= PIXELS || row >= PIXELS) return;
      const i = (row * PIXELS + col) * 4;
      if (data[i + 3])
        return (
          (data[i] * 65536 + data[i + 1] * 256 + data[i + 2]) / 100 - 12000
        );
    };
  };
}

const rank = (values, share) =>
  values.sort((a, b) => a - b)[
    Math.min(values.length - 1, Math.floor(values.length * share))
  ];

// Compare the photographed ground with nearby mapped roads. Each sample is the
// total lift that would put Google's surface on the road at that point.
export function groundSamples(maps, at, offset, focus, shown, reach = 150) {
  // Google's mesh is solid under a bridged-over road, so it says nothing
  // about the ground there.
  const hidden = [];
  for (const map of maps)
    for (const ring of map.under ?? []) {
      const xs = ring.map((p) => p[0]),
        zs = ring.map((p) => p[1]);
      const box = [
        Math.min(...xs) - 20,
        Math.max(...xs) + 20,
        Math.min(...zs) - 20,
        Math.max(...zs) + 20,
      ];
      if (
        box[0] <= focus.x + reach &&
        box[1] >= focus.x - reach &&
        box[2] <= focus.z + reach &&
        box[3] >= focus.z - reach
      )
        hidden.push({ ring, box });
    }
  const covered = (x, z) =>
    hidden.some(
      ({ ring, box }) =>
        x >= box[0] &&
        x <= box[1] &&
        z >= box[2] &&
        z <= box[3] &&
        (inside(x, z, ring) ||
          ring.some(
            (p, i) => i && closest([x, z], [[ring[i - 1], p]])?.gap < 20,
          )),
    );
  const samples = [];
  for (const map of maps)
    for (const [a, b, , , profile] of map.roads) {
      if (profile?.deck || profile?.tunnel || !profile?.h) continue;
      if (
        Math.min(a[0], b[0]) > focus.x + reach ||
        Math.max(a[0], b[0]) < focus.x - reach ||
        Math.min(a[1], b[1]) > focus.z + reach ||
        Math.max(a[1], b[1]) < focus.z - reach
      )
        continue;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 1) continue;
      for (let s = Math.min(length / 2, 4); s < length; s += 8) {
        const t = s / length;
        const x = a[0] + (b[0] - a[0]) * t,
          z = a[1] + (b[1] - a[1]) * t;
        if (Math.hypot(x - focus.x, z - focus.z) > reach || covered(x, z))
          continue;
        const y = at(x - offset.x, z - offset.z);
        if (y === undefined) continue;
        const need =
          shown + profile.h[0] + (profile.h[1] - profile.h[0]) * t - y;
        samples.push({ x, z, need });
      }
    }
  return samples;
}

// One lift for the area and one for each square with enough agreeing readings.
// A lone tree or parked car must not bend the ground; squares left out are
// filled from their neighbours.
export function fitGround(samples) {
  if (samples.length < 8) return null;
  // Favour the lower readings: parked cars and trees sit above the ground.
  const level = rank(
    samples.map((s) => s.need),
    0.65,
  );
  const found = new Map();
  for (const { x, z, need } of samples) {
    if (Math.abs(need - level) > 12) continue;
    const key = Math.floor(x / SHIFT_STEP) + "," + Math.floor(z / SHIFT_STEP);
    if (!found.has(key)) found.set(key, []);
    found.get(key).push(need);
  }
  const cells = new Map();
  for (const [key, values] of found)
    if (values.length >= 3) cells.set(key, rank(values, 0.65));
  return { level, cells };
}

// A survey costs two renders and two readbacks. Once the fit has settled,
// standing still over the same tiles and roads can reuse the last answer.
export function surveyGate(refresh = 4000) {
  let last = null;
  return {
    reuse(now, focus, content) {
      if (
        !last ||
        !last.settled ||
        last.content !== content ||
        now - last.time >= refresh ||
        Math.hypot(focus.x - last.x, focus.z - last.z) >= 4
      )
        return null;
      return last.solid;
    },
    record(now, focus, content, solid, correction) {
      last = {
        time: now,
        x: focus.x,
        z: focus.z,
        content,
        solid,
        settled: Math.abs(correction) < 0.25,
      };
    },
    reset() {
      last = null;
    },
  };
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
    return { active: false, status: key ? "offline" : "off", update() {} };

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
  const state = { active: false, status: "loading", update };
  let check = coverage(),
    frame,
    previous;
  const placement = new T.Matrix4();
  const tint = new T.Color();
  // Google heights are above the ellipsoid and ours above the downtown
  // elevation, so the shift is close to minus that, give or take the geoid.
  const guess = -terrain.base;
  let lift = guess,
    fitted = false,
    told = false,
    failed = false,
    evening,
    busy = false,
    measured = 0,
    refreshed = 0,
    painted = "",
    corner = [0, 0],
    bend = [0, 0],
    stale = true,
    square = "",
    // Counts changes to the loaded models, which make a survey out of date.
    models = 0,
    surveys = 0,
    hiding = false;
  const gate = surveyGate();
  const probe = heightProbe(renderer),
    // How far Google must move in each square of ground to meet ours.
    cells = new Map(),
    field = new Float32Array(SHIFT_CELLS * SHIFT_CELLS);
  // Apply identical road and passage cutouts to the sun's depth pass.
  // Otherwise the removed traffic blobs still cast silhouettes on the player.
  const shadow = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  shadow.onBeforeCompile = cutStreet;
  function applyTint(mesh) {
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material];
    for (const material of materials) material.color?.copy(tint);
  }
  tiles.addEventListener("dispose-model", () => models++);
  tiles.addEventListener("load-model", ({ scene: model }) => {
    models++;
    model.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.customDepthMaterial = shadow;
      applyTint(mesh);
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const material of materials) material.onBeforeCompile = cutStreet;
    });
  });
  // Cached models can return to view after a day/night transition.
  tiles.addEventListener("tile-visibility-change", ({ scene, visible }) => {
    models++;
    if (visible) scene?.traverse(applyTint);
  });
  tiles.addEventListener("load-error", ({ tile }) => {
    // A missing child tile is recoverable. Only a rejected root request
    // prevents the entire tileset from being displayed.
    if (failed || tile) return;
    failed = true;
    message("Google 3D unavailable · Check the connection and key", 6000);
  });
  const list = [];

  function place(offset, focus) {
    // Re-use the renderer's local origin. Loading a far-away save can change
    // this by many kilometres in one frame, invalidating any pending survey.
    if (!frame || frame.x !== offset.x || frame.z !== offset.z)
      frame = {
        x: offset.x,
        z: offset.z,
        matrix: localFrame(offset.x, offset.z),
      };
    if (
      previous &&
      Math.hypot(previous.x - focus.x, previous.z - focus.z) > 150
    ) {
      check = coverage();
      gate.reset();
      cells.clear();
      fitted = false;
      lift = guess;
      painted = "";
      measured = refreshed = 0;
      stale = true;
    }
    previous = { x: focus.x, z: focus.z };
    const m = placement.copy(frame.matrix);
    m.elements[12] -= offset.x;
    m.elements[13] += lift;
    m.elements[14] -= offset.z;
    m.decompose(
      tiles.group.position,
      tiles.group.quaternion,
      tiles.group.scale,
    );
    tiles.group.updateMatrixWorld(true);
  }

  // Move toward the fit. Returns how far it was out, or null without one.
  function align(at, offset, focus, shown) {
    const fit = fitGround(
      groundSamples(stream.maps(), at, offset, focus, shown),
    );
    if (!fit) return null;
    const d = fit.level - lift;
    const next = lift + (!fitted || Math.abs(d) > 4 ? d : d * 0.3);
    // Coarse whole-globe tiles can be kilometres out. Following one would move
    // the city out of view, and nothing finer would ever load.
    if (Math.abs(next - guess) > 200) return null;
    lift = next;
    fitted = true;
    stale = true;
    for (const [key, value] of fit.cells) {
      const old = cells.get(key);
      cells.set(key, old === undefined ? value : (old + value) / 2);
    }
    // Keep visual offsets local to the current camera, including the margin
    // required for interpolation while crossing a shift cell.
    const reach = Math.ceil(SHIFT_CELLS / 2);
    for (const key of cells.keys()) {
      const [u, v] = key.split(",").map(Number);
      if (
        Math.abs(u - focus.x / SHIFT_STEP) > reach ||
        Math.abs(v - focus.z / SHIFT_STEP) > reach
      )
        cells.delete(key);
    }
    return d;
  }

  // Lay the known squares out around the player and fill the gaps between.
  function spreadShift(focus) {
    const half = (SHIFT_CELLS - 1) / 2,
      cx = Math.floor(focus.x / SHIFT_STEP) - half,
      cz = Math.floor(focus.z / SHIFT_STEP) - half;
    let known = [];
    for (let j = 0; j < SHIFT_CELLS; j++)
      for (let i = 0; i < SHIFT_CELLS; i++) {
        const value = cells.get(cx + i + "," + (cz + j));
        const n = j * SHIFT_CELLS + i;
        const near = value !== undefined && Math.abs(value - lift) < 25;
        field[n] = near ? value - lift : 0;
        known[n] = near;
      }
    for (let pass = 0; pass < 8; pass++) {
      const next = known.slice();
      known.forEach((is, n) => {
        if (is) return;
        const i = n % SHIFT_CELLS,
          around = [
            i > 0 ? n - 1 : -1,
            i < SHIFT_CELLS - 1 ? n + 1 : -1,
            n - SHIFT_CELLS,
            n + SHIFT_CELLS,
          ].filter((m) => known[m]);
        if (!around.length) return;
        field[n] = around.reduce((a, m) => a + field[m], 0) / around.length;
        next[n] = true;
      });
      known = next;
    }
    setShift(field);
    // Texel centres sit at the middle of each square.
    bend = [(cx + 0.5) * SHIFT_STEP, (cz + 0.5) * SHIFT_STEP];
  }

  async function survey(t, offset, focus, content) {
    busy = true;
    const from = offset.clone(),
      at = { x: focus.x, z: focus.z },
      snapshot = check,
      shown = lift;
    try {
      // Both renders must use the same origin: the player can cross a
      // 100 m tile boundary while waiting on the GPU's first readback.
      const x = at.x - from.x,
        z = at.z - from.z;
      const [bottom, top] = await Promise.all([
        probe(tiles.group, x, z, true),
        probe(tiles.group, x, z, false),
      ]);
      if (snapshot !== check) return;
      const correction = align(bottom, from, at, shown);
      // With too few road points (a car park, an airfield) keep checking for
      // buildings, provided the height was fitted earlier.
      if (correction === null && !fitted) return;
      const grid = Array.from({ length: 17 * 17 }, (_, i) =>
        top(x + 10 * ((i % 17) - 8), z + 10 * (Math.floor(i / 17) - 8)),
      );
      const solid = isSolid(grid, 17);
      if (solid) check(t, true);
      gate.record(t, at, content, solid, correction ?? 0);
    } catch (e) {
      console.warn("Height survey failed", e.message);
    } finally {
      busy = false;
    }
  }

  function update(t, offset, focus, dusk) {
    place(offset, focus);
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
      tiles.group.traverse(applyTint);
    }
    state.status = failed
      ? "error"
      : check(t, false, tiles.visibleTiles.size > 0);
    state.active = state.status === "active";
    if (state.status === "unavailable" && !told) {
      told = true;
      message("No Google 3D buildings here · Using mapped buildings", 6000);
    }
    if (!failed && !busy && tiles.visibleTiles.size && t > measured) {
      measured =
        t + (state.active ? 900 : state.status === "loading" ? 400 : 1400);
      const content = models + ":" + stream.revision();
      const solid = gate.reuse(t, focus, content);
      if (solid === null) {
        credit.dataset.surveys = ++surveys;
        void survey(t, offset, focus, content);
      } else if (solid) check(t, true);
    }
    tiles.group.visible = state.active;
    clip.uHybrid.value = +state.active;
    // Restore once after leaving Google view, then leave the scene alone.
    if (state.active || hiding)
      generated.traverse((m) => {
        if (m.isMesh)
          m.visible =
            !state.active || !!m.userData.ground || !!m.userData.span;
      });
    hiding = state.active;
    if (state.active) {
      const x = Math.round(focus.x / 20) * 20,
        z = Math.round(focus.z / 20) * 20;
      const stamp = x + "," + z + "," + stream.revision();
      if (stamp !== painted) {
        painted = stamp;
        corner = paintStreets(
          stream.maps().flatMap((m) => m.roads),
          x,
          z,
          stream.height(focus) || 0,
          stream.maps().flatMap((m) => m.under ?? []),
        );
      }
      clip.uCorner.value.set(corner[0] - offset.x, corner[1] - offset.z);
      const here =
        Math.floor(focus.x / SHIFT_STEP) +
        "," +
        Math.floor(focus.z / SHIFT_STEP);
      if (stale || here !== square) {
        stale = false;
        square = here;
        spreadShift(focus);
      }
      clip.uShiftCorner.value.set(bend[0] - offset.x, bend[1] - offset.z);
    }
    credit.hidden = !state.active;
    if (state.active) {
      list.length = 0;
      tiles.getAttributions(list);
      const text = [
        "3D scenery · Google Maps",
        ...list
          .filter((a) => a.type === "string" && a.value)
          .map((a) => a.value),
      ].join(" · ");
      if (credit.textContent !== text) credit.textContent = text;
    }
  }
  return state;
}
