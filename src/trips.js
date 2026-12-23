import { network } from "./routes.js";

const clock = (s) =>
  Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");

// Timed drives to a named street, scored by average speed along the road route.
export function trips(stream, plan, message, chime, payload) {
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
    if (trip?.kg) payload(0);
    trip = null;
    card.hidden = true;
  }

  function start(from, kg = 0) {
    if (trip?.kg) {
      message("Finish this delivery or cancel with X");
      return false;
    }
    const roads = stream.maps().flatMap((t) => t.roads);
    const path = network(roads);
    const options = [];
    for (const [a, b, name] of roads) {
      if (!name) continue;
      const target = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const away = Math.hypot(target[0] - from.x, target[1] - from.z);
      if (away > 90 && away < 260) options.push({ target, name });
    }
    if (kg) {
      // Prefer a short drivable route over raw distance. Allow a pin to specify a delivery.
      options.sort(
        (a, b) =>
          Math.hypot(a.target[0] - from.x, a.target[1] - from.z) -
          Math.hypot(b.target[0] - from.x, b.target[1] - from.z),
      );
      if (!plan.state.waypoint) {
        let best = Infinity,
          index = -1;
        for (let i = 0; i < Math.min(options.length, 15); i++) {
          const route = path([from.x, from.z], options[i].target);
          if (route && route.length < best) {
            best = route.length;
            index = i;
          }
        }
        if (index > 0) options.unshift(...options.splice(index, 1));
      }
      if (plan.state.waypoint)
        options.unshift({
          name: "Pinned stop",
          target: plan.state.waypoint,
          pinned: true,
        });
    }
    while (options.length) {
      const [pick] = options.splice(
        kg ? 0 : (Math.random() * options.length) | 0,
        1,
      );
      const route = path([from.x, from.z], pick.target);
      if (!route || route.length < (kg ? 35 : 120)) {
        if (pick.pinned) {
          message("Choose a reachable road at least 35 m away");
          return false;
        }
        continue;
      }
      plan.state.waypoint = pick.target;
      if (kg) payload(kg);
      trip = { ...pick, kg, length: route.length, time: 0 };
      card.hidden = false;
      update(0, from);
      message(
        kg
          ? "Loaded " + kg + " kg · Stop at the pin and press O"
          : "Trip started · Follow the orange route",
      );
      return true;
    }
    message("No trip from here · Get onto a street");
    return false;
  }

  function delivery(car, kg) {
    if (car.velocity.length() > 0.5) return message("Stop the car first");
    if (!trip?.kg) return start(car.position, kg);
    if (
      Math.hypot(
        trip.target[0] - car.position.x,
        trip.target[1] - car.position.z,
      ) > 9
    )
      return message("Stop within 9 m of the delivery pin");
    const total = (Number(localStorage.deliveredKg) || 0) + trip.kg;
    localStorage.deliveredKg = total;
    message("Unloaded " + trip.kg + " kg · " + total + " kg delivered", 4000);
    plan.clear();
    end();
    chime();
  }
  function restore(saved) {
    end();
    if (!saved || !plan.state.waypoint) return;
    trip = { ...saved, target: plan.state.waypoint };
    if (trip.kg) payload(trip.kg);
    card.hidden = false;
  }
  function update(dt, position) {
    if (!trip) return;
    if (plan.state.waypoint !== trip.target) return end();
    trip.time += dt;
    const left = Math.hypot(
      trip.target[0] - position.x,
      trip.target[1] - position.z,
    );
    if (trip.kg) {
      card.textContent =
        trip.kg +
        " kg · " +
        trip.name +
        " · " +
        (left <= 9
          ? "Stop and press O to unload"
          : Math.round(left) + " m direct");
      return;
    }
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

  return {
    start,
    update,
    end,
    delivery,
    restore,
    get active() {
      return plan.state.waypoint === trip?.target ? trip : null;
    },
  };
}
