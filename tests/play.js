import { execFileSync } from "node:child_process";
import os from "node:os";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { car, box, tick } from "../src/physics.js";
box(0, -1, 0, 100, 2, 100);
box(0, 2, -16, 10, 4, 0.4);
for (let i = 0; i < 340; i++) tick({ w: true }, false, 0, false);
assert(car.position.z < -10 && car.position.z > -14.2 && car.position.y > 0.55);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ offline: true });
  p.on("pageerror", (e) => console.error(e));
  p.on("console", (m) => console.log(m.text().slice(0, 150)));
  await p.addInitScript(() => {
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await p.goto(pathToFileURL("dist/index.html").href);
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 15000 });
  await ready();
  const press = (k) => p.keyboard.press(k);
  async function run(n) {
    await p.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 115));
    }, n);
    await press("k");
    return p.evaluate(() => JSON.parse(localStorage.district1));
  }
  await run(4);
  await p.screenshot({ path: "dist/start.png" });
  await press("e");
  await p.keyboard.down("a");
  let s = await run(24);
  console.log(s.foot.position);
  assert(s.walking && s.foot.position.x < -9);
  await p.keyboard.up("a");
  await press("t");
  await press("f");
  await press("k");
  await press("r");
  await press("l");
  const loaded = await run(1);
  assert(
    loaded.fog &&
      loaded.dusk &&
      loaded.walking &&
      Math.abs(s.foot.position.x - loaded.foot.position.x) < 0.2,
  );
  await press("r");
  await p.keyboard.down("w");
  s = await run(26);
  console.log(s.car.position);
  assert(s.car.position.z < -10);
  execFileSync("python", ["tests/tone.py"]);
  await p.setInputFiles("#tracks", os.tmpdir() + "/travel-tone.wav");
  await p.waitForFunction(
    () => document.querySelector("#radio").textContent === "travel-tone.wav",
    null,
    { polling: 100, timeout: 4000 },
  );
  await press("m");
} finally {
  await browser.close();
}
