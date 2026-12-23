import assert from "node:assert/strict";
import * as T from "three";
import { damage, dent, undent, severity } from "../src/damage.js";

assert.equal(severity(2), 0, "a touch leaves no mark");
assert(severity(30) === 1 && severity(10) > 0.2);

const body = new T.Group();
body.add(new T.Mesh(new T.BoxGeometry(1.8, 0.6, 4.2, 12, 4, 20)));
const nose = () => {
  const box = new T.Box3().setFromBufferAttribute(
    body.children[0].geometry.attributes.position,
  );
  return box;
};
const p = () => body.children[0].geometry.attributes.position;
const front = () => {
  // Depth of the middle of the front face.
  let z = 0;
  for (let i = 0; i < p().count; i++)
    if (Math.abs(p().getX(i)) < 0.25 && p().getZ(i) < z) z = p().getZ(i);
  return z;
};
const before = front();
dent(body, new T.Vector3(0, 0, -2.1), new T.Vector3(0, 0, 1), 0.8);
assert(front() - before > 0.1, "the nose is pushed in " + (front() - before));
assert(nose().max.z > 2.09, "the tail is untouched");
for (let n = 0; n < 5; n++)
  dent(body, new T.Vector3(0, 0, -2.1), new T.Vector3(0, 0, 1), 1);
assert(front() - before <= 0.56, "metal folds only so far");
for (const v of p().array) assert(Number.isFinite(v));
undent(body);
assert.equal(front(), before);
assert.equal(body.children[0].dents, null);
console.log("damage ok");

globalThis.document = { getElementById: () => ({}) };
const wear = { engine: 1, pull: 0 };
const harm = damage(new T.Scene(), body, wear);
harm.hit(new T.Vector3(0.45, 0, -2), new T.Vector3(0, 0, 1), 18);
const state = structuredClone(harm.snapshot()),
  after = front();
harm.repair();
assert.equal(front(), before);
harm.restore(state);
assert.equal(front(), after);
assert(harm.state.broken[1] && wear.engine < 1 && wear.pull < 0);
