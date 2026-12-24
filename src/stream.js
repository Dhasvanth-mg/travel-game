import { sources as imageSources } from "./imagery-sources.js";
import {
  leaves,
  pavementDetail,
  roadSurface,
  surfaceWeather,
} from "./surfaces.js";
import { paintGround, paintRoofs } from "./imagery.js";
import { facadeTexture, windowGlow } from "./facade.js";
import { inventory, clearCache } from "./cache.js";
import { frame } from "./teleport.js";
import * as T from "three";
import { installGround, size, divisions } from "./terrain";
import { box, slab, world, GROUND } from "./physics";
const night = { value: 0 };
// Concrete and rails under raised road stay visible under Google's buildings.
const STRUCTURE = [0x9b978d, 0xb9b5aa];
const SOFFIT = 0x8d8a83;
const NEAR = 2,
  FAR = 4;
let roughness = 1;
export function nightLights(scene, on, weather) {
  roughness = weather === "Rain" ? 0.3 : on ? 0.58 : 1;
  surfaceWeather.value = weather === "Snow" ? 1 : weather === "Rain" ? -1 : 0;
  night.value = +on;
  scene.traverse((mesh) => {
    // Evening asphalt picks up a little sheen from the sky.
    if (mesh.userData.ground) mesh.material.roughness = roughness;
    else if (mesh.userData.lamp) mesh.material.emissiveIntensity = on ? 4 : 0;
    else if (mesh.material?.emissiveMap) mesh.material.emissiveIntensity = +on;
  });
}
function mount(scene, tile) {
  const group = new T.Group();
  group.userData.streetlights = tile.streetlights;
  const [x, z] = tile.key.split(",").map((v) => Number(v) * size);
  const map = new T.CanvasTexture(
    new OffscreenCanvas(tile.bitmap.width, tile.bitmap.height),
  );
  const release = paintGround(map, tile, x, z, size, (result) => {
    tile.photos = result;
  });
  let roof, releaseRoof, roofRect;
  const decks = tile.meshes.filter((m) => m.color === "roofDeck");
  if (decks.length) {
    const bounds = new T.Box2(),
      p = new T.Vector2();
    for (const { uv } of decks)
      for (let i = 0; i < uv.length; i += 2)
        bounds.expandByPoint(p.set(uv[i], uv[i + 1]));
    const centre = bounds.getCenter(new T.Vector2());
    const extent = bounds.getSize(new T.Vector2());
    const span = Math.min(3, Math.max(extent.x, extent.y, 0.5) + 0.08);
    const resolution = Math.min(512, Math.ceil(span * 172));
    roofRect = new T.Vector3(centre.x - span / 2, centre.y - span / 2, span);
    roof = new T.CanvasTexture(new OffscreenCanvas(resolution, resolution));
    roof.flipY = false;
    roof.colorSpace = T.SRGBColorSpace;
    roof.anisotropy = 4;
    releaseRoof = paintRoofs(
      roof,
      x + size * roofRect.x,
      z + size * roofRect.y,
      size * span,
    );
  }
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 16;
  map.needsUpdate = true;
  let shine = null;
  if (tile.shine) {
    shine = new T.Texture(tile.shine);
    shine.flipY = false;
    shine.needsUpdate = true;
  }
  for (const m of tile.meshes) {
    const g = new T.BufferGeometry();
    for (const name of ["position", "normal", "uv"])
      g.setAttribute(
        name,
        new T.BufferAttribute(m[name], name === "uv" ? 2 : 3),
      );
    if (m.tint) g.setAttribute("color", new T.BufferAttribute(m.tint, 3));
    if (m.index) g.setIndex(new T.BufferAttribute(m.index, 1));
    // The northern canvas edge corresponds to local Z = 0 before map rotation.
    if (m.color === null) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    }
    const paving = typeof m.color === "string" && m.color.startsWith("road|");
    const mesh = new T.Mesh(
      g,
      new T.MeshStandardMaterial(
        m.color === null
          ? {
              map,
              roughness,
              ...(shine && { roughnessMap: shine }),
            }
          : paving
            ? { map: roadSurface(m.color), roughness }
            : m.color === "far"
              ? { map: facadeTexture("facade5"), vertexColors: true }
              : m.color === "leaves"
                ? { map: leaves(), alphaTest: 0.42, side: T.DoubleSide }
                : typeof m.color === "string"
                  ? {
                      map: facadeTexture(m.color.split("|")[0]),
                      // Curtain walls mirror the sky.
                      ...(m.color.startsWith("facade4") && {
                        roughness: 0.14,
                        metalness: 0.72,
                      }),
                      color: m.color.startsWith("photo:")
                        ? new T.Color(1.65, 1.65, 1.65)
                        : new T.Color(m.color.split("|")[1] ?? 0xffffff),
                      // Stadium stands are thin shells seen from both sides.
                      side: /^(seats|turf|banner|roof)/.test(m.color)
                        ? T.DoubleSide
                        : T.FrontSide,
                      ...(windowGlow(m.color.split("|")[0]) && {
                        emissiveMap: windowGlow(m.color.split("|")[0]),
                        emissive: 0xffffff,
                        emissiveIntensity: night.value,
                      }),
                      ...(m.color.startsWith("photo:") && {
                        emissiveMap: facadeTexture(m.color.split("|")[0]),
                        emissive: 0x6b5338,
                        emissiveIntensity: night.value,
                      }),
                    }
                  : {
                      color: m.color,
                      // Undersides catch only the ground's light, which reads brown.
                      ...(m.color === SOFFIT && { emissive: 0x3d3d3a }),
                    },
      ),
    );
    if (m.color === "roofDeck") {
      mesh.material.onBeforeCompile = (shader) => {
        shader.uniforms.roofPhoto = { value: roof };
        shader.uniforms.roofRect = { value: roofRect };
        shader.fragmentShader =
          "uniform sampler2D roofPhoto; uniform vec3 roofRect;\n" +
          shader.fragmentShader.replace(
            "#include <map_fragment>",
            `
            #include <map_fragment>
            vec2 uvPhoto=(vMapUv-roofRect.xy)/roofRect.z;
            vec2 margin = min(uvPhoto,1.-uvPhoto);
            float feather = smoothstep(0.,.032,min(margin.x,margin.y));
            vec4 observed=texture2D(roofPhoto,clamp(uvPhoto,0.,1.));
            diffuseColor.rgb=mix(diffuseColor.rgb,observed.rgb,.8*observed.a*feather);
          `,
          );
      };
    }
    if (m.color === null) pavementDetail(mesh.material, !tile.far);
    if ([0xfff1c9,0x25ec9b,0xff4324,0x3f98ff].includes(m.color)) {
      mesh.material.emissive.set(m.color);
      mesh.material.emissiveIntensity = night.value * 4;
      mesh.userData.lamp = true;
    }
    mesh.userData.ground = m.color === null || paving;
    mesh.userData.span = m.span || paving || STRUCTURE.includes(m.color);
    mesh.castShadow = m.color !== null && !tile.far && !paving;
    mesh.receiveShadow = !tile.far;
    group.add(mesh);
  }
  const bodies = tile.boxes.map((args) => box(...args));
  const furniture = tile.furniture.map((args) => box(...args));
  bodies.push(...furniture, ...tile.spans.map((args) => slab(...args)));

  group.position.set(x, 0, z);
  if (!tile.far) {
    const surface = installGround(world, x, z, tile.meshes[0].position);
    surface.collisionFilterGroup = GROUND;
    bodies.push(surface);
    tile.height = (u, v) =>
      surface.shapes[0].getHeightAt(u - x, z + size - v, true);
  }
  scene.add(group);
  const dispose = () => {
    scene.remove(group);
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    map.dispose();
    releaseRoof?.();
    roof?.dispose();
    shine?.dispose();
    release();
    for (const body of bodies) world.removeBody(body);
  };
  dispose.far = tile.far;
  dispose.furniture = furniture;
  return dispose;
}
export function district(scene) {
  const online = location.pathname.endsWith("/live.html");
  const usage = document.getElementById("usage");
  const clear = document.getElementById("clear");
  async function refresh() {
    try {
      const { count, bytes } = await inventory();
      usage.textContent = count
        ? count + " files / " + (bytes / 1048576).toFixed(2) + " MiB"
        : "No stored maps";
      usage.dataset.count = count;
      clear.disabled = !count;
    } catch {
      usage.textContent = "Storage unavailable";
      clear.disabled = true;
    }
  }
  clear.onclick = async () => {
    clear.blur();
    if (
      !confirm(
        "Clear downloaded maps, photos and elevations? Your save and the current scene will stay. Live mode can download new files as you travel.",
      )
    )
      return;
    try {
      await clearCache();
      await refresh();
    } catch {
      usage.textContent = "Could not clear storage";
    }
  };
  const sources = new Map();
  const url = URL.createObjectURL(
    new Blob([TILE_SOURCE], { type: "text/javascript" }),
  );
  // One builds the streets around the player, the other the distant skyline,
  // so that the second never holds up the first.
  const workers = [new Worker(url), new Worker(url)];
  URL.revokeObjectURL(url);
  const live = new Map(),
    display = document.getElementById("stream");
  let desired = new Map(),
    busy = [null, null],
    created = 0,
    removed = 0,
    signature = "",
    horizon = FAR;
  const wanted = (k) =>
    !live.has(k) || (live.get(k).far && desired.get(k) <= NEAR);
  const nearby = () => [...live].filter(([, d]) => !d.far).map(([k]) => k);
  function request(lane, next) {
    const anchors = [];
    const [i, j] = next.split(",").map(Number);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const neighbor = sources.get(i + a + "," + (j + b));
        if (!neighbor) continue;
        // The shared strip is an edge for cardinal neighbors and a single
        // corner otherwise.
        for (let n = 0; n <= (a && b ? 0 : divisions); n++) {
          const x = i * size + (a ? Math.max(0, a) * size : (n * size) / divisions);
          const z = j * size + (b ? Math.max(0, b) * size : (n * size) / divisions);
          anchors.push([x, z, neighbor.height(x, z)]);
        }
      }
    busy[lane] = next;
    workers[lane].postMessage({
      key: next,
      online,
      anchors,
      frame: frame(),
      far: lane === 1,
    });
  }
  function pump() {
    const queue = [...desired.keys()].filter(wanted);
    const missing = queue.filter((k) => desired.get(k) <= NEAR);
    for (const [lane, next] of [
      missing[0],
      queue.find((k) => desired.get(k) > NEAR),
    ].entries())
      if (next && !busy[lane]) request(lane, next);
    display.dataset.waiting = missing.some((k) => desired.get(k) <= 1);
    display.textContent =
      (online ? "Live / " : "Offline / ") +
      nearby().length +
      " tiles · " +
      (missing.length ? "Generating " + missing.length : "Ready");
    display.dataset.features = [...sources.values()].reduce(
      (a, b) => a + b.features,
      0,
    );
    display.dataset.generated = created;
    display.dataset.evicted = removed;
    display.dataset.ready = !missing.length;
    if (!missing.length) void refresh();
    display.dataset.keys = nearby().join(";");
    display.dataset.far = live.size - nearby().length;
  }
  const failed = (e) => {
    display.textContent = "Tile generation failed";
    console.error(e.message);
  };
  const receive = (lane, data) => {
    busy[lane] = null;
    const r = desired.get(data.key);
    // A far tile that has since come close is rebuilt in full.
    if (r !== undefined && !(data.far && r <= NEAR)) {
      live.get(data.key)?.();
      live.set(data.key, mount(scene, data));
      if (!data.far) {
        sources.set(data.key, {
          source: data.source,
          features: data.features,
          relief: data.relief,
          map: data.map,
          spans: data.spans,
          get photos() {
            return data.photos;
          },
          height: data.height,
        });
        created++;
      }
    } else {
      data.bitmap.close();
      data.cover?.close();
      data.shine?.close();
    }
    pump();
  };
  workers.forEach((worker, lane) => {
    worker.onerror = failed;
    worker.onmessage = ({ data }) => receive(lane, data);
  });
  let previous = [];
  // Avoid rebuilding entire rows when suspension jitter crosses a grid line.
  function cell(value, old) {
    return old !== undefined &&
      value >= old * size - 5 &&
      value < (old + 1) * size + 5
      ? old
      : Math.floor(value / size);
  }
  const update = (player, parked) => {
    const current = sources.get(
      Math.floor(player.x / size) + "," + Math.floor(player.z / size),
    );
    const source = current?.source;
    const photos = current?.photos;
    display.dataset.providers = photos?.kinds.join(",") ?? "";
    display.dataset.imagery = photos?.loaded
      ? photos.detail
        ? "aerial"
        : "satellite"
      : current?.photos?.pending
        ? "loading"
        : "generated";
    display.dataset.relief = current?.relief ?? "loading";
    display.dataset.coverage = photos?.total
      ? Math.round((100 * photos.loaded) / photos.total)
      : 0;
    const label =
      {
        map: online ? "OSM" : "OSM CACHED",
        local: "STATE COLLEGE",
        fallback: "OFFLINE FALLBACK",
        procedural: "PROCEDURAL",
      }[source] ?? "LOADING";
    display.dataset.source = source ?? "loading";
    document.querySelector("header small").textContent =
      label +
      " / " +
      (Math.hypot(player.x, player.z) / 1000).toFixed(2) +
      " KM / " +
      display.dataset.relief;
    const centers = [player, parked]
      .filter(Boolean)
      .map(({ x, z }, i) => [
        cell(x, previous[i]?.[0]),
        cell(z, previous[i]?.[1]),
      ]);
    previous = centers;
    const id = JSON.stringify([centers, horizon]);
    if (id !== signature) {
      signature = id;
      desired = new Map();
      for (let r = 0; r <= horizon; r++)
        for (const [index, [i, j]] of centers.entries()) {
          if (index === 1 && r >= NEAR) continue;
          for (let x = i - r; x <= i + r; x++)
            for (let z = j - r; z <= j + r; z++) {
              const key = x + "," + z;
              if (!desired.has(key)) desired.set(key, r);
            }
        }
      for (const [key, dispose] of live) {
        const r = desired.get(key);
        // Full tiles that drift outward stay until they leave altogether.
        if (r !== undefined && (dispose.far || r <= NEAR)) continue;
        if (!dispose.far) {
          sources.delete(key);
          removed++;
        }
        dispose();
        live.delete(key);
      }
      pump();
    }
    return [...desired].every(
      ([key, r]) => r > 1 || (live.has(key) && !live.get(key).far),
    );
  };
  const tileAt = (x, z) =>
    sources.get(Math.floor(x / size) + "," + Math.floor(z / size));
  // Terrain under a point.
  update.height = ({ x, z }) => tileAt(x, z)?.height(x, z);
  // The road or ground a car at this height is standing on, bridges included.
  update.surface = ({ x, y, z }) => {
    let best = update.height({ x, z });
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const spans = tileAt(x + a * 20, z + b * 20)?.spans ?? [];
        for (const [u, h, v, w, t, d, yaw, pitch] of spans) {
          if (t > 0.9 || w < 2) continue;
          const dx = x - u,
            dz = z - v;
          const along = dx * Math.sin(yaw) + dz * Math.cos(yaw),
            across = dx * Math.cos(yaw) - dz * Math.sin(yaw);
          const cos = Math.cos(pitch);
          if (Math.abs(across) > w / 2 || Math.abs(along) > (d * cos) / 2)
            continue;
          const top = h + t / 2 / cos - along * Math.tan(pitch);
          if (top <= y + 1.6 && !(top < best)) best = top;
        }
      }
    return best;
  };
  update.far = (on) => (horizon = on ? FAR : NEAR);
  // Google brings its own trees and posts, so ours should not be bumped into.
  update.furniture = (on) => {
    for (const dispose of live.values())
      for (const body of dispose.furniture) body.collisionResponse = on;
  };
  update.maps = () => Array.from(sources.values(), (s) => s.map);
  update.revision = () => created + removed;
  update.scenery = () => {
    const { providers, imagery, coverage } = display.dataset;
    const sourceNames = providers
      ?.split(",")
      .filter(Boolean)
      .map((k) => imageSources[k].name)
      .join(" + ");
    if (!sourceNames)
      return imagery === "loading" ? "Loading imagery" : "Generated terrain";
    return (
      (imagery === "aerial" ? "Aerial" : "Satellite") +
      " · " +
      sourceNames +
      (coverage !== "100" ? " · Partial coverage" : "")
    );
  };
  return update;
}
