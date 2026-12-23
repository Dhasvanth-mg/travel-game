import { elevation } from "../src/terrain.js";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { installedBrowser } from "./browser.js";
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    offline: true,
    viewport: { width: 480, height: 270 },
  });
  p.on("pageerror", (e) => console.error(e));
  await p.addInitScript(() => {
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await p.addInitScript(() => (localStorage.traffic = "off"));
  await p.goto(pathToFileURL("dist/index.html").href);
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 10000 });
  await ready();
  const run = async (n) => {
    await p.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 115));
    }, n);
    await ready();
  };
  // Place the car on the outbound test line past downtown buildings.
  await p.keyboard.press("k");
  await p.evaluate(
    (y) => {
      const s = JSON.parse(localStorage.district1);
      s.car.position = { x: 0, y, z: -500 };
      localStorage.district1 = JSON.stringify(s);
    },
    elevation(0, -500) + 1,
  );
  await p.keyboard.press("l");
  await run(1);
  await p.keyboard.down("w");
  let state;
  for (let i = 0; i < 36; i++) {
    await run(16);
    await p.keyboard.press("k");
    state = await p.evaluate(() => JSON.parse(localStorage.district1));
    if (i % 5 === 0) console.log(state.car.position);
    if (state.car.position.z < -1250) break;
  }
  assert(state.car.position.z < -1200);
  await p.keyboard.up("w");
  await p.reload();
  await ready();
  await p.keyboard.press("l");
  await run(1);
  await run(2);
  await p.keyboard.press("k");
  const restored = await p.evaluate(() => JSON.parse(localStorage.district1));
  console.log(restored.car.position);
  // It keeps rolling for the three frames after loading.
  const rolled = Math.abs(restored.car.position.z - state.car.position.z);
  assert(rolled < Math.abs(state.car.velocity.z) * 0.4 + 3, "moved " + rolled);
  assert.equal(
    await p
      .locator("#stream")
      .evaluate((e) => e.dataset.keys.split(";").length),
    25,
  );
  // Exercise rendering and the suspension solver far beyond float32 centimetre precision.
  await p.keyboard.press("r");
  await run(1);
  await p.keyboard.press("k");
  await p.evaluate(() => {
    const s = JSON.parse(localStorage.district1);
    s.car.position = { x: 9000000.125, y: 1, z: -4000095.25 };
    s.car.clearance = 0.85;
    localStorage.district1 = JSON.stringify(s);
  });
  await p.keyboard.press("l");
  await run(1);
  await p.keyboard.down("w");
  await run(24);
  await p.keyboard.up("w");
  await run(2);
  await p.keyboard.press("k");
  const far = await p.evaluate(() => JSON.parse(localStorage.district1).car);
  console.log("Distant tile crossing", far.position, far.clearance);
  assert(
    far.position.z < -4000105 && far.clearance > 0.45 && far.clearance < 1,
  );
  await p.screenshot({ path: "dist/far.png" });
  await p.goto(pathToFileURL("dist/live.html").href);
  await ready();
  await p.keyboard.press("k");
  await p.evaluate(
    (y) => {
      const s = JSON.parse(localStorage.district1);
      s.car.position = { x: 0, y, z: -1250 };
      localStorage.district1 = JSON.stringify(s);
    },
    elevation(0, -1250) + 1,
  );
  await p.keyboard.press("l");
  await run(1);
  await run(2);
  assert.equal(
    await p.locator("#stream").getAttribute("data-source"),
    "fallback",
  );
} finally {
  await browser.close();
}
