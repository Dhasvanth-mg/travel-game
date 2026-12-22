import { network } from "./routes.js";

const clock = (s) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

// Timed drives to a named street, scored by average speed along the road route.
export function trips(stream, plan, message, chime) {
  const card = document.getElementById("trip");
  let trip = null;

  function record() {
    try {
      return JSON.parse(localStorage.trips);
    } catch {
      return { done: 0, best: 0 };
    }
  }

  function end() {
    trip = null;
    card.hidden = true;
  }

  function start(from) {
    const roads = stream.maps().flatMap((t) => t.roads);
    const path = network(roads);
    const options = [];
    for (const [a, b, name] of roads) {
      if (!name) continue;
      const target = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const away = Math.hypot(target[0] - from.x, target[1] - from.z);
      if (away > 90 && away < 260) options.push({ target, name });
    }
    while (options.length) {
      const [pick] = options.splice((Math.random() * options.length) | 0, 1);
      const route = path([from.x, from.z], pick.target);
      if (!route || route.length < 120) continue;
      plan.state.waypoint = pick.target;
      trip = { ...pick, length: route.length, time: 0 };
      card.hidden = false;
      update(0, from);
      message("Trip started · Follow the orange route");
      return true;
    }
    message("No trip from here · Get onto a street");
    return false;
  }

  function update(dt, position) {
    if (!trip) return;
    if (plan.state.waypoint !== trip.target) return end();
    trip.time += dt;
    const left = Math.hypot(
      trip.target[0] - position.x,
      trip.target[1] - position.z,
    );
    if (left < 9) {
      const pace = Math.round((trip.length / Math.max(1, trip.time)) * 3.6);
      const { done, best } = record();
      localStorage.trips = JSON.stringify({
        done: done + 1,
        best: Math.max(best, pace),
      });
      message(
        "Arrived in " +
          clock(trip.time) +
          " · " +
          pace +
          " km/h average" +
          (pace > best && done ? " · New best" : "") +
          " · J for the next trip",
        4500,
      );
      chime();
      plan.clear();
      return end();
    }
    const { done } = record();
    card.textContent =
      "Trip " +
      (done + 1) +
      " · " +
      trip.name +
      " · " +
      Math.round(left) +
      " m · " +
      clock(trip.time);
  }

  return { start, update, end };
}
