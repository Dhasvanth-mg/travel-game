import assert from "node:assert/strict";
import * as T from "three";

globalThis.localStorage = {};
globalThis.document = { getElementById: () => ({}) };
const { traffic } = await import("../src/traffic.js");
const { trips } = await import("../src/trips.js");

// A straight one-way street heading toward negative Z.
const road = [[0, 200], [0, -200], "Test Street", 0, { oneway: true }];
const stream = {
  revision: () => 1,
  maps: () => [{ roads: [road] }],
  height: () => 0,
};
const focus = { x: 0, z: 0 };
const scene = new T.Scene();
const cars = traffic(scene, stream);
const run = (seconds, obstacles = []) => {
  for (let i = 0; i < seconds * 90; i++)
    cars.step(1 / 90, focus, obstacles);
  cars.render(focus);
  return scene.children.map((m) => ({ x: m.position.x, z: m.position.z }));
};
const before = run(1);
assert(before.length > 0);
const first = scene.children[0],
  start = first.position.z;
run(1);
assert(first.position.z < start, "traffic follows the one-way direction");

// A stationary player in the lane is never driven through.
const player = { x: first.position.x, z: first.position.z - 20 };
run(8, [player]);
assert(
  first.position.z > player.z + 3,
  "traffic stops short of the player: " + (first.position.z - player.z),
);
const stopped = first.position.z;
run(1, [player]);
assert(Math.abs(first.position.z - stopped) < 0.05);
cars.toggle();
assert.equal(cars.count(), 0);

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
