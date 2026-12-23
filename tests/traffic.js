import assert from "node:assert/strict";
import * as T from "three";
import { demand, carsFor, speedFor, accelerate } from "../src/flow.js";

globalThis.localStorage = {};
globalThis.document = { getElementById: () => ({}) };
const { traffic, overlap } = await import("../src/traffic.js");
const { trips } = await import("../src/trips.js");
const { world } = await import("../src/physics.js");

// Average traffic peaks with the commute and thins at night.
assert(demand(8, 2) > 4 * demand(3, 2));
assert(demand(8, 2) > demand(8, 0), "weekend mornings are quieter");
assert(carsFor(1, 4000) > carsFor(0.1, 4000) + 15);
assert(speedFor("primary", 1) < speedFor("primary", 0.1) * 0.7);
assert(accelerate(10, 14, 6, 10) < -5, "brakes hard when closing fast");
assert(accelerate(0, 14) > 2);

const dt = 1 / 60;
const world_ = (roads) => ({
  revision: () => 1,
  maps: () => [{ roads }],
  height: () => 0,
});
const focus = { x: 0, z: 0 };
function start(roads) {
  const cars = traffic(new T.Scene(), world_(roads));
  cars.cycle();
  cars.cycle();
  return cars;
}
// Nothing drives into anything else.
const clean = (cars, others = []) => {
  const all = cars.cars().filter((c) => c.state === "drive");
  for (let i = 0; i < all.length; i++) {
    for (const o of others)
      assert(!overlap(all[i], o, -0.25), "car inside an obstacle");
    for (let j = 0; j < i; j++)
      assert(!overlap(all[i], all[j], -0.35), "two cars overlap");
  }
};
function run(cars, seconds, obstacles = [], watch) {
  for (let i = 0; i < seconds / dt; i++) {
    cars.step(dt, focus, obstacles);
    world.step(dt);
    watch?.();
  }
}

// A wide one-way street heading toward negative Z.
const oneway = { kind: "primary", oneway: true };
const street = [[[0, 200], [0, -200], "Test Street", 0, oneway]];
let cars = start(street);
run(cars, 2);
assert(cars.count() > 3);
const lead = cars.cars().reduce((a, c) => (c.z > a.z ? c : a));
const from = lead.z;
run(cars, 1);
assert(lead.z < from, "traffic follows the one-way direction");

// A car stopped in the lane is driven round, never through.
const parked = {
  x: lead.x,
  y: 0,
  z: lead.z - 25,
  vx: 0,
  vz: 0,
  yaw: 0,
  solid: true,
};
// A car already on that spot was not driven there.
const sitting = new Set(cars.cars().filter((c) => overlap(c, parked, 0.3)));
let passed = false;
run(cars, 14, [parked], () => {
  for (const c of cars.cars())
    if (!sitting.has(c))
      assert(!overlap(c, parked, -0.25), "car driven into an obstacle");
  clean(cars);
  passed ||= lead.z < parked.z - 6;
});
assert(passed, "goes round a stopped car: " + (lead.z - parked.z));
cars.clear();

// A car that is shoved slides, settles and drives on.
cars = start(street);
run(cars, 3);
const victim = cars.cars().find((c) => Math.abs(c.z) < 140);
const ram = { x: victim.x, y: 0, z: victim.z, vx: 0, vz: -20, yaw: 0, solid: true };
cars.step(dt, focus, [ram]);
assert.equal(victim.state, "knocked");
victim.body.velocity.set(6, 0, -3);
victim.body.angularVelocity.set(0, 2, 0);
run(cars, 0.3);
assert(Math.abs(victim.x - ram.x) > 0.8, "the shove moves it");
run(cars, 5);
assert.equal(victim.state, "drive", "driver carries on");
const resumed = victim.z;
run(cars, 3);
assert(!cars.cars().includes(victim) || resumed - victim.z > 3, "and moves");
cars.clear();

// A busy crossroads keeps flowing without cars passing through each other.
const cross = [];
for (let s = -200; s < 200; s += 20) {
  cross.push([[0, s], [0, s + 20], "North", 0, { kind: "secondary" }]);
  cross.push([[s, 0], [s + 20, 0], "East", 0, { kind: "secondary" }]);
}
cars = start(cross);
let travelled = 0,
  samples = 0;
run(cars, 45, [], () => {
  clean(cars);
  for (const c of cars.cars()) travelled += Math.max(0, c.speed);
  samples += cars.count();
});
assert(travelled / samples > 2, "keeps moving: " + travelled / samples);

cars.cycle();
assert.equal(cars.cycle(), "Traffic off");
assert.equal(cars.count(), 0);

let simulated = 3;
const clockTraffic = traffic(new T.Scene(), world_(cross), {clock: () => simulated});
clockTraffic.cycle(); // off to rush
clockTraffic.cycle(); // rush to average
run(clockTraffic, 1);
assert.equal(clockTraffic.report(),"Light traffic");
simulated = 17;
run(clockTraffic, 5);
assert.equal(clockTraffic.report(),"Heavy traffic");
simulated = null;
run(clockTraffic, 5);
assert.match(clockTraffic.report(),/Local [0-2][0-9]:00/);
clockTraffic.clear();

// Trips end on arrival and record the result.
let waypoint = null,
  said = "",
  chimes = 0;
const plan = {
  state: {
    get waypoint() {
      return waypoint;
    },
    set waypoint(value) {
      waypoint = value;
    },
  },
  clear: () => (waypoint = null),
};
const blocks = [];
for (let z = 200; z > -200; z -= 40)
  blocks.push([[0, z], [0, z - 40], "Test Street", 0, { oneway: true }]);
const trip = trips(
  { maps: () => [{ roads: blocks }] },
  plan,
  (text) => (said = text),
  () => chimes++,
);
assert(trip.start({ x: 0, z: 150 }));
assert(waypoint[1] < 60);
trip.update(10, { x: waypoint[0], z: waypoint[1] });
assert.match(said, /Arrived in 0:10/);
assert.equal(chimes, 1);
assert.equal(waypoint, null);
assert.equal(JSON.parse(localStorage.trips).done, 1);
console.log("traffic and trips ok:", said);
