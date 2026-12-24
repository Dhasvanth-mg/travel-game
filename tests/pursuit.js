import assert from "node:assert/strict";
import { pursuit } from "../src/pursuit.js";
const chase = pursuit(),
  s = chase.state();
let x = 0,
  z = 0;
function frame(speed, total = 0, turn = false) {
  if (turn) x += speed * 0.05;
  else z -= speed * 0.05;
  chase.update(0.05, { x, y: 0.7, z }, speed, { total, limit: { kph: 50 } });
}
for (let i = 0; i < 80; i++) frame(12);
frame(12, 1);
assert(!s.active);
frame(12, 2);
assert(s.active && s.unit);
for (let i = 0; i < 45; i++) frame(10, 2, true);
assert(s.unit.z > -49.21 && s.unit.x < 1, "no diagonal cut across a corner");
for (let i = 0; i < 130; i++) frame(0, 2);
assert.equal(s.stops, 1);
assert.equal(s.unit, null);
chase.begin();
for (let i = 0; i < 350; i++) frame(48, 2);
assert.equal(s.escapes, 1);
assert.equal(s.unit, null);
chase.restore();
for (let i = 0; i < 65; i++) frame(24);
assert(chase.state().active);
const copy = pursuit();
copy.restore(JSON.parse(JSON.stringify(chase.state())));
assert.equal(copy.state().unit.d, chase.state().unit.d);
copy.update(0.05, { x, y: 0.7, z }, 0, { total: 0 }, [], false);
assert.equal(copy.state().active, false);
console.log("Pursuit trigger, corner, stop, escape and resume passed");
