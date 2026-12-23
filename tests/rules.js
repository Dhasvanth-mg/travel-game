import assert from "node:assert/strict";
import * as T from "three";
import {
  controlPlan,
  roadLimit,
  indication,
  mustWait,
  conflict,
  toLine,
} from "../src/controls.js";
import { indicators } from "../src/indicators.js";
import { poleSite, approachLane } from "../src/controls.js";
import { roadRules } from "../src/road-rules.js";
import data from "../data/downtown.json" with { type: "json" };
import { elevate } from "../src/profile.js";
import { elevation } from "../src/terrain.js";
const local = ([x, z]) => [
  -(x + 214) * 0.695 - (z + 123) * 0.719,
  (x + 214) * 0.719 - (z + 123) * 0.695,
];
const city = elevate(
  data.roads.map(([a, b, ...r]) => [local(a), local(b), ...r]),
  elevation,
);
const plans = controlPlan(
  city.roads,
  data.controls.map(([p, t]) => [...local(p), t]),
  data.crossings.map(local),
  40.8,
  -77.85,
);
const college = plans.find(
  (a) => a.name === "West College Avenue" && Math.abs(a.z + 85) < 2,
);
assert(college.mapped && college.type === "signal" && college.back > 9);
assert(college.limit.value === 25 && college.limit.mapped);
assert(plans.some((a) => a.type === "stop" && a.mapped));
assert.equal(roadLimit({ kind: "minor" }, 48, 2).unit, "km/h");
const road = (a, b, extra = {}) => [
  a,
  b,
  "High Street",
  0,
  { kind: "primary", h: [0, 0], lanes: 2, ...extra },
];
const junction = [
  road([-100, 0], [0, 0]),
  road([0, 0], [110, 0]),
  road([0, -70], [0, 0]),
  road([0, 0], [0, 90]),
];
const plan = (roads, markers = []) =>
  controlPlan(roads, markers, [], 35.65, 139.7);
const signals = plan(junction);
assert.equal(signals.length, 4);
assert(signals.every((a) => a.type === "signal" && a.side === -1 && !a.mapped));
for (let i = 0; i < 72; i += 0.25) {
  const moving = signals.filter((a) => indication(a, i) !== "red");
  for (const a of moving)
    for (const b of moving)
      assert(
        Math.abs(a.dx * b.dx + a.dz * b.dz) > 0.99,
        "no simultaneous conflicting green",
      );
}
const east = signals.find((a) => a.dx === 1);
assert.deepEqual(
  [0, 13, 16, 17, 35, 36].map((t) => indication(east, t)),
  ["green", "amber", "red", "red", "red", "green"],
);
assert(
  !mustWait({ speed: 14 }, east, 4, 14, 0.1, []),
  "too close to brake on amber",
);
assert(mustWait({ speed: 14 }, east, 40, 14, 0.1, []));
assert(
  !mustWait({ speed: 4 }, east, -1, 18, 0.1, []),
  "clear the intersection",
);
const tee = [
  ...junction.slice(0, 2),
  road([0, -70], [0, 0], { kind: "residential" }),
];
assert(plan(tee).some((a) => a.type === "stop"));
assert(
  plan([
    ...tee.slice(0, 2),
    road([0, -70], [0, 0], { kind: "minor", ramp: true }),
  ]).some((a) => a.type === "yield"),
);
assert.equal(
  plan([...junction.slice(0, 2), road([0, -70], [0, 0], { deck: true })])
    .length,
  0,
);
const stop = { ...east, type: "stop" };
const driver = { speed: 0 };
for (let i = 0; i < 8; i++) assert(mustWait(driver, stop, 1, 0, 0.1, []));
for (let i = 0; i < 5; i++) mustWait(driver, stop, 1, 0, 0.1, []);
assert(!mustWait(driver, stop, 1, 0, 0.1, []));
const cross = [{ x: 0, z: 14, y: 0, vx: 0, vz: -8 }];
assert(mustWait(driver, stop, 1, 0, 0.1, cross));
assert(conflict(stop, cross));
assert(!conflict(stop, [{ ...cross[0], y: 7 }]));

const through = [
  road([-100, 0], [0, 0], { oneway: true, lanes: 1, mph: 25 }),
  road([0, 0], [110, 0], { oneway: true, lanes: 1, mph: 25 }),
];
const stream = (a) => ({
  revision: () => 1,
  maps: () => [{ roads: through, controls: [a] }],
  height: () => 0,
});
function player(a) {
  const rules = roadRules(stream(a));
  rules.restore({ seconds: 19 });
  rules.step(0.1);
  const forward = { x: 1, z: 0 };
  const drive = (gap, speed = 8, others = [], direction = forward) => {
    rules.step(0.1);
    return rules.observe(
      { x: -gap - a.back - 2.15, y: 0.7, z: 0 },
      direction,
      speed,
      0.1,
      others,
    );
  };
  return { drive, rules };
}
const red = player(east);
assert.equal(red.drive(2).state, "red");
assert.equal(red.drive(-1).warning, "Red light");
assert.equal(red.drive(-2).total, 1);
assert.equal(red.rules.snapshot().counts["Red light"], 1);
const rolling = player(stop);
rolling.drive(1);
assert.equal(rolling.drive(-1).warning, "Rolling stop");
const safe = player(stop);
for (let i = 0; i < 13; i++) safe.drive(1, 0);
assert.equal(safe.drive(-1).total, 0);
const yieldTest = player({ ...east, type: "yield" });
yieldTest.drive(2);
assert.equal(yieldTest.drive(-1, 5, cross).warning, "Failed to yield");
const fast = player(stop);
for (let i = 0; i < 35; i++) fast.drive(20, 68);
assert.equal(fast.rules.snapshot().counts.Speeding, 1);
const backwards = player(stop);
for (let i = 0; i < 20; i++) backwards.drive(20, 18, [], { x: -1, z: 0 });
assert.equal(backwards.rules.snapshot().counts["Wrong way"], 1);
const onFoot = player(east);
const walker = { x: -20 - east.back, y: 0, walker: true, z: 0 };
assert.equal(onFoot.drive(21, 18, [walker]).warning, "Yield to pedestrian");
assert.equal(onFoot.drive(19, 18, [walker]).warning, "Pedestrian priority");

// Run actual AI decisions on an unobstructed one-way approach.
globalThis.localStorage = {};
globalThis.document = { getElementById: () => ({}) };
const { traffic } = await import("../src/traffic.js");
for (const control of [east, stop]) {
  const st = stream(control),
    rules = roadRules(st);
  rules.restore({ seconds: 18 });
  const random = Math.random;
  const ai = traffic(new T.Scene(), st, { rules, clock: () => 11 });
  let first,
    stationary = 0,
    proceeded = false;
  try {
    Math.random = () => 0.25;
    for (let i = 0; i < 90 * 24; i++) {
      rules.step(1 / 90);
      ai.step(1 / 90, { x: 0, z: 0 }, []);
      first ??= ai.cars()[0];
      assert(first);
      assert(first.speed <= first.edge.limit + 1e-6);
      const gap = toLine(control, first);
      if (gap > 0 && gap < 2 && first.speed < 0.1) stationary += 1 / 90;
      if (control.type === "signal" && i < 17.9 * 90)
        assert(gap >= 0, "AI ran red");
      if (first.x > 3) {
        proceeded = true;
        break;
      }
    }
    console.log(control.type, { stationary, proceeded });
    assert(stationary > (control.type === "stop" ? 0.6 : 4) && proceeded);
  } finally {
    Math.random = random;
    ai.clear();
  }
}
console.log(
  "Signals, stop, yield, directions, crossing priority and speeds passed",
);

const pole = poleSite(east, junction);
assert(
  pole && Math.abs(pole.x) > 4.5 && Math.abs(pole.z) > 4.5,
  "no signal pole in a crossing lane",
);
const spawn = approachLane([0, 0], signals, junction);
assert(spawn && Math.hypot(...spawn.position) > 20);
const indicatorsTest = indicators();
indicatorsTest.select(-1);
assert.equal(indicatorsTest.update(0.1, 0, 0), -1);
assert.equal(indicatorsTest.update(0.1, 0.6, 0.21), -1);
assert.equal(indicatorsTest.update(0.1, 0.7, 0), 0);
indicatorsTest.select(2);
assert.equal(indicatorsTest.update(0.1, 0, 0), 2);
assert.equal(indicatorsTest.update(0.3, 0, 0), 0);
assert.equal(indicatorsTest.side(), 2);

const firstArrival = {
  arrival: { key: stop.key, time: 4, id: 1 },
  x: -8,
  z: 0,
};
const laterArrival = { arrival: { key: stop.key, time: 5, id: 2 }, x: 0, z: 8 };
assert(
  conflict(stop, [firstArrival], laterArrival),
  "earlier car has priority",
);
assert(
  !conflict(stop, [laterArrival], firstArrival),
  "first driver may proceed",
);
laterArrival.arrival.time = 4;
assert(
  conflict(stop, [firstArrival], laterArrival),
  "simultaneous arrivals have stable priority",
);

const atStop = player(stop);
for (let i = 0; i < 12; i++) atStop.drive(1, 0, [laterArrival]);
const waiting = atStop.drive(1, 0, [laterArrival]);
assert(waiting.held && !waiting.clear, "wait for a driver already stopped");
assert.equal(atStop.rules.arrival().key, stop.key);
assert.equal(atStop.drive(-1, 4, [laterArrival]).warning, "Failed to yield");
assert.equal(atStop.rules.arrival(), null, "clear arrival on leaving");
const firstAtStop = player(stop);
for (let i = 0; i < 12; i++) firstAtStop.drive(1, 0);
const justArrived = {
  ...laterArrival,
  arrival: { ...laterArrival.arrival, time: firstAtStop.rules.time() },
};
assert(firstAtStop.drive(1, 0, [justArrived]).clear, "earlier player may go");
assert.equal(firstAtStop.drive(-1, 4, [justArrived]).total, 0);
