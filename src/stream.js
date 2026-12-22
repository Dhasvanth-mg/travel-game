import { leaves, pavementDetail } from "./surfaces.js";
import { paintGround } from "./imagery.js";
import { facadeTexture, windowGlow } from "./facade.js";
import { inventory, clearCache } from "./cache.js";
import { frame } from "./teleport.js";
import * as T from "three";
import { installGround, size } from "./terrain";
import { box, world } from "./physics";
const night = { value: 0 };
export function nightLights(scene, on) {
  night.value = +on;
  scene.traverse((mesh) => {
    // Evening asphalt picks up a little sheen from the sky.
    if (mesh.userData.ground) mesh.material.roughness = on ? 0.58 : 1;
    else if (mesh.userData.lamp) mesh.material.emissiveIntensity = on ? 4 : 0;
    else if (mesh.material?.emissiveMap) mesh.material.emissiveIntensity = +on;
  });
}
function mount(scene, tile) {
  const group = new T.Group();
  const [x, z] = tile.key.split(",").map((v) => Number(v) * size);
  const map = new T.CanvasTexture(
    new OffscreenCanvas(tile.bitmap.width, tile.bitmap.height),
  );
  const release = paintGround(map, tile.bitmap, x, z, size, (result) => {
    tile.photos = result;
  });
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 16;
  map.needsUpdate = true;
  for (const m of tile.meshes) {
    const g = new T.BufferGeometry();
    for (const name of ["position", "normal", "uv"])
      g.setAttribute(
        name,
        new T.BufferAttribute(m[name], name === "uv" ? 2 : 3),
      );
    if (m.index) g.setIndex(new T.BufferAttribute(m.index, 1));
    // The northern canvas edge corresponds to local Z = 0 before map rotation.
    if (m.color === null) {
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    }
    const mesh = new T.Mesh(
      g,
      new T.MeshStandardMaterial(
        m.color === null
          ? { map, roughness: night.value ? 0.58 : 1 }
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
                }
              : { color: m.color },
      ),
    );
    if (m.color === null) pavementDetail(mesh.material);
    if (m.color === 0xfff1c9) {
      mesh.material.emissive.set(m.color);
      mesh.material.emissiveIntensity = night.value * 4;
      mesh.userData.lamp = true;
    }
    mesh.userData.ground = m.color === null;
    mesh.castShadow = m.color !== null;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const bodies = tile.boxes.map((args) => box(...args));

  group.position.set(x, 0, z);
  const surface = installGround(world, x, z, tile.meshes[0].position);
  bodies.push(surface);
  tile.height = (u, v) =>
    surface.shapes[0].getHeightAt(u - x, z + size - v, true);
  scene.add(group);
  return () => {
    scene.remove(group);
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    map.dispose();
    release();
    for (const body of bodies) world.removeBody(body);
  };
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
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  const live = new Map(),
    display = document.getElementById("stream");
  let desired = new Map(),
    busy = false,
    created = 0,
    removed = 0,
    signature = "";
  function pump() {
    const missing = [...desired.keys()].filter((k) => !live.has(k));
    const next = missing[0];
    if (!busy && next) {
      busy = true;
      const anchors = [];
      {
        const [i, j] = next.split(",").map(Number);
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++) {
            const neighbor = sources.get(i + a + "," + (j + b));
            if (!neighbor) continue;

            // The shared strip is an edge for cardinal neighbors and a single corner otherwise.

            for (let n = 0; n <= (a && b ? 0 : 10); n++) {
              const x = i * size + (a ? Math.max(0, a) * size : n * 10);
              const z = j * size + (b ? Math.max(0, b) * size : n * 10);
              anchors.push([x, z, neighbor.height(x, z)]);
            }
          }
      }
      worker.postMessage({ key: next, online, anchors, frame: frame() });
    }
    display.textContent =
      (online ? "Live / " : "Offline / ") +
      live.size +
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
    display.dataset.keys = [...live.keys()].join(";");
  }
  worker.onerror = (e) => {
    display.textContent = "Tile generation failed";
    console.error(e.message);
  };
  worker.onmessage = ({ data }) => {
    busy = false;
    if (desired.has(data.key)) {
      live.set(data.key, mount(scene, data));
      sources.set(data.key, {
        source: data.source,
        features: data.features,
        relief: data.relief,
        map: data.map,
        get photos() {
          return data.photos;
        },
        height: data.height,
      });
      created++;
    } else data.bitmap.close();
    pump();
  };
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
    display.dataset.imagery = current?.photos?.loaded
      ? "aerial"
      : current?.photos?.pending
        ? "loading"
        : "generated";
    display.dataset.relief = current?.relief ?? "loading";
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
    const id = JSON.stringify(centers);
    if (id !== signature) {
      signature = id;
      desired = new Map();
      for (let r = 0; r <= 2; r++)
        for (const [index, [i, j]] of centers.entries()) {
          if (index === 1 && r === 2) continue;
          for (let x = i - r; x <= i + r; x++)
            for (let z = j - r; z <= j + r; z++) {
              const key = x + "," + z;
              if (!desired.has(key)) desired.set(key, r);
            }
        }
      for (const [key, dispose] of live)
        if (!desired.has(key)) {
          sources.delete(key);
          dispose();
          live.delete(key);
          removed++;
        }
      pump();
    }
    return [...desired].every(([key, r]) => r > 1 || live.has(key));
  };
  update.height = ({ x, z }) =>
    sources
      .get(Math.floor(x / size) + "," + Math.floor(z / size))
      ?.height(x, z);
  update.maps = () => Array.from(sources.values(), (s) => s.map);
  update.revision = () => created + removed;
  return update;
}
