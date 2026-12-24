import { project, setOrigin, origin, away } from "./projection.js";

// Places far from State College get their own flat local frame.
const REACH = 30000;
export function arrival() {
  const at = new URLSearchParams(location.search).get("at");
  const place = at && parse(at);
  if (!place) return null;
  const [lat, lon] = place;
  const [x, z] = project(lon, lat);
  if (Math.hypot(x, z) < REACH) return { x, z, lat, lon };
  setOrigin(lat, lon);
  return { x: 0, z: 0, lat, lon };
}

export function parse(text) {
  const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = Number(m[1]),
    lon = Number(m[2]);
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}

// Reloading in live mode is the simplest way to stream a whole new place.
export function teleport(lat, lon) {
  location.href = new URL(
    "live.html?at=" + lat.toFixed(6) + "," + lon.toFixed(6),
    location.href,
  ).href;
}

export const frame = () => (away ? origin() : null);

export function teleporter(plan, navigation) {
  const el = (id) => document.getElementById(id);
  const form = el("finder"),
    input = el("place"),
    results = el("places");
  const list = (items) => results.replaceChildren(...items);
  const note = (text) => {
    const p = document.createElement("p");
    p.textContent = text;
    list([p]);
  };
  function choice(label, lat, lon) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = () => teleport(lat, lon);
    return button;
  }
  for (const button of el("presets").children)
    button.onclick = () => {
      if (
        button.hasAttribute("data-field") &&
        !location.pathname.endsWith("live.html")
      ) {
        location.href = new URL(
          "index.html?at=" + button.dataset.at,
          location.href,
        ).href;
      } else teleport(...parse(button.dataset.at));
    };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const exact = parse(input.value);
    if (exact) return teleport(...exact);
    const query = input.value.trim();
    if (!query) return;
    note("Searching...");
    try {
      // One request per submitted search, per the Nominatim usage policy.
      const r = await fetch(
        "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=" +
          encodeURIComponent(query),
        { credentials: "omit", signal: AbortSignal.timeout(8000) },
      );
      if (!r.ok) throw Error("Search HTTP " + r.status);
      const found = await r.json();
      if (!found.length) return note("No place found");
      list(
        found.map((f) => choice(f.display_name, Number(f.lat), Number(f.lon))),
      );
    } catch {
      note("Search unavailable. Enter latitude, longitude instead.");
    }
  };
  el("jump").onclick = () => {
    const { lat, lon } = navigation(...plan.state.waypoint, 0);
    teleport(lat, lon);
  };
  el("openPlaces").onclick = () => {
    plan.full.open();
    input.focus();
  };
}
