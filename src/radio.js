import { coords, project } from "./projection.js";

const el = (id) => document.getElementById(id);
const isList = (name) => /\.m3u8?$/i.test(name);
export async function playlist(files) {
  const list = files.find((f) => isList(f.name));
  const music = files.filter((f) => !isList(f.name));
  if (!list) return { music, missing: 0 };
  const names = new Map(music.map((f) => [f.name.toLowerCase(), f]));
  const lines = (await list.text())
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"));
  // Resolve against the explicit selection only. Never fetch URLs from playlists.
  const tracks = lines
    .map((line) => names.get(line.split(/[\\/]/).pop().toLowerCase()))
    .filter(Boolean);
  return { music: tracks, missing: lines.length - tracks.length };
}

export function signal(center, radius, x, z) {
  if (!radius) return 1;
  const [cx, cz] = project(...center);
  const distance = Math.hypot(cx - x, cz - z);
  return Math.min(1, Math.max(0, (1 - distance / (radius * 1000)) * 4));
}

function library() {
  const ready = new Promise((resolve, reject) => {
    const req = indexedDB.open("travel-game-radio", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("stations", {
        keyPath: "id",
        autoIncrement: true,
      });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return async (method, value) => {
    const db = await ready;
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        "stations",
        method === "getAll" ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("stations");
      const request =
        method === "getAll" ? store.getAll() : store[method](value);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  };
}

export function radio(getPosition, message) {
  const audio = new Audio();
  const select = el("stationPresets"),
    next = el("nextSong"),
    previous = el("prevSong"),
    play = el("play"),
    name = el("stationName"),
    range = el("stationRange"),
    shuffle = el("shuffle"),
    volume = el("musicVolume"),
    save = el("storeStation"),
    remove = el("removeStation"),
    trackName = el("radio"),
    note = el("radioNote"),
    indicator = el("onAir");
  const db = library();
  let available = false,
    stations = [],
    current,
    index = 0,
    url,
    order = [],
    strength = 1,
    last = 0,
    batch = 0;

  function options(id = "") {
    select.replaceChildren(new Option("Choose a saved station", ""));
    for (const item of stations)
      select.add(
        new Option(
          item.name + " · " + (item.radius ? item.radius + " km" : "Worldwide"),
          item.id,
        ),
      );
    select.value = String(id);
    remove.disabled = !select.value;
  }
  db("getAll")
    .then((rows) => {
      available = true;
      stations = rows;
      options();
      select.dataset.ready = "true";
      save.disabled = !current;
    })
    .catch(() => {
      note.textContent =
        "Storage unavailable. Play local files for this session.";
    });

  function display() {
    if (!current) return;
    const song = current.files[order[index]];
    const label =
      strength === 0 ? "Out of range" : Math.round(100 * strength) + "%";
    play.hidden = false;
    play.textContent = audio.paused ? "Play music" : "Pause music";
    trackName.textContent = song.name;
    el("songIndex").textContent =
      index + 1 + " / " + order.length + " · " + label;
    indicator.hidden = audio.paused;
    indicator.textContent =
      (current.name || "Local audio") +
      " · " +
      (strength === 0 ? label : song.name);
    next.disabled = previous.disabled = order.length < 2;
  }
  function update(t, force = false) {
    if (!current || (!force && t - last < 300)) return;
    last = t;
    const { x, z } = getPosition();
    const before = strength;
    strength = signal(current.center, current.radius, x, z);
    audio.volume = Number(volume.value) * strength;
    if (force || Math.round(before * 100) !== Math.round(strength * 100))
      display();
  }
  function toggle() {
    if (!current) {
      message("Choose music in the pause menu");
      return;
    }
    if (audio.paused) {
      const src = url;
      audio.play().catch(() => {
        if (src === url)
          note.textContent =
            "Playback unavailable. Choose a browser-supported audio file.";
      });
    } else audio.pause();
  }
  function cue(start = true) {
    audio.pause();
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(current.files[order[index]]);
    audio.src = url;
    update(performance.now(), true);
    if (start) toggle();
  }
  function arrange(first) {
    order = current.files.map((_, i) => i);
    if (shuffle.checked) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    index = first === undefined ? 0 : order.indexOf(first);
  }
  function skip(direction) {
    if (!current) return;
    index = (order.length + index + direction) % order.length;
    cue();
  }
  function load(station) {
    current = station;
    name.value = station.name;
    range.value = String(station.radius);
    shuffle.checked = station.shuffle;
    options(station.id);
    save.disabled = !available;
    arrange();
    cue();
  }

  const at = () => {
    const p = getPosition();
    return coords(p.x, p.z);
  };
  // A repeat selection of the same file should restart it.
  el("tracks").onclick = (e) => (e.target.value = "");
  el("tracks").onchange = async (e) => {
    const token = ++batch;
    const files = Array.from(e.target.files);
    e.target.blur();
    try {
      const { music, missing } = await playlist(files);
      if (token !== batch) return;
      if (!music.length) {
        note.textContent =
          "Select the audio files together with your playlist.";
        return;
      }
      note.textContent = missing
        ? missing + " entries missing from the selection."
        : "Playing from this device. Save a station to keep a copy here.";
      load({
        name: "",
        center: at(),
        radius: 0,
        files: music,
        shuffle: shuffle.checked,
      });
    } catch {
      note.textContent = "Could not open this playlist.";
    }
  };
  select.onchange = () => {
    const selected = stations.find((s) => s.id === Number(select.value));
    remove.disabled = !selected;
    if (!selected) return;
    batch++;
    el("tracks").value = "";
    note.textContent = "Playing saved station";
    load(selected);
  };
  shuffle.onchange = () => {
    if (!current) return;
    arrange(order[index]);
    display();
  };
  save.onclick = async () => {
    if (!current) return;
    const label = name.value.trim();
    if (!label) {
      note.textContent = "Name the station before saving.";
      name.focus();
      return;
    }
    const station = {
      name: label,
      files: current.files,
      center: at(),
      radius: Number(range.value),
      shuffle: shuffle.checked,
    };
    save.disabled = true;
    try {
      const id = await db("add", station);
      const item = { ...station, id };
      stations.push(item);
      if (current.files === station.files) {
        current = item;
        options(id);
        update(performance.now(), true);
        note.textContent = "Saved on this device";
      } else options(select.value);
    } catch (error) {
      console.warn("Radio storage", error);
      note.textContent = "Could not save audio. Check free browser storage.";
    } finally {
      save.disabled = false;
    }
  };
  remove.onclick = async () => {
    const id = Number(select.value);
    if (!id) return;
    remove.disabled = true;
    try {
      await db("delete", id);
      stations = stations.filter((s) => s.id !== id);
      options();
      note.textContent =
        "Station removed. Playback remains available until you close the game.";
    } catch {
      remove.disabled = false;
      note.textContent = "Could not remove this station.";
    }
  };
  previous.onclick = () => skip(-1);
  next.onclick = () => skip(1);
  play.onclick = toggle;
  volume.oninput = () => update(performance.now(), true);
  audio.onplay = audio.onpause = display;
  audio.onended = () => skip(1);
  return { toggle, skip, update };
}
