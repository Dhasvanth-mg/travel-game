import assert from "node:assert/strict";
import * as T from "three";
import { details } from "../src/streetscape.js";
import { streetlights } from "../src/streetlights.js";

const root = new T.Group(),
  scene = new T.Scene(),
  tile = new T.Group();
root.add(tile);
tile.position.x = 100;
const marker = new T.Mesh();
marker.userData.lamp = true;
tile.add(marker);
tile.userData.streetlights = details(
  100,
  0,
  [102, 180].map((u) => ({ u, v: 4, kind: "lamp" })),
  () => 3,
  () => {},
  () => {},
);
const update = streetlights(scene, root, 3);
const [a, b, extra] = scene.children;
const focus = { x: 100, z: 4 };
update(focus, true);
assert.deepEqual(a.position.toArray(), [102, 8.02, 4]);
assert.equal(b.position.x, 180);
assert.equal(extra.intensity, 0);
assert.ok(a.intensity > 0);
root.position.x = -100;
focus.x = 0;
update(focus, true);
assert.equal(a.position.x, 2);
focus.x = 79;
update(focus, true);
assert.equal(a.position.x, 80);
update(focus, false);
assert.equal(a.visible, false);
root.remove(tile);
update(focus, true);
assert.equal(a.intensity, 0);
console.log("Street lamps exclude markers and follow rebases and replay seeks");
