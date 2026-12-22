import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { elevation } from "../src/terrain.js";
import { installedBrowser } from "./browser.js";
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  let p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  p.on("console", (m) => console.log(m.text().slice(0, 200)));
  p.on("pageerror", (e) => console.error(e));
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 30000 });
  await p.addInitScript(() => (localStorage.traffic = "off"));
  await p.goto(pathToFileURL("dist/live.html").href);
  await ready();
  for (const [x, z] of [
    [2000, 1200],
    [-81, -1220],
  ]) {
    await p.keyboard.press("r");
    await p.keyboard.press("k");
    await p.evaluate(
      (position) => {
        const s = JSON.parse(localStorage.district1);
        s.car.position = position;
        s.car.quaternion = {
          x: 0,
          y: Math.sin(0.029),
          z: 0,
          w: Math.cos(-0.029),
        };
        localStorage.district1 = JSON.stringify(s);
      },
      { x, z, y: elevation(x, z) + 1 },
    );
    await p.keyboard.press("l");
    await p.waitForFunction(
      (z) =>
        document.querySelector("#stream").dataset.keys.split(";").includes(z) &&
        ["map", "fallback"].includes(
          document.querySelector("#stream").dataset.source,
        ),
      Math.floor(x / 100) + "," + Math.floor(z / 100),
    );
    await ready();
    const stats = await p
      .locator("#stream")
      .evaluate((e) => ({ ...e.dataset }));
    console.log(stats);
    assert(
      stats.relief === "Mapzen" &&
        stats.source === "map" &&
        Number(stats.features) > 0,
    );
    await p.screenshot({ path: "dist/map" + z + ".png" });
  }
  await p.keyboard.down("w");
  await p.waitForFunction(
    () =>
      document
        .querySelector("#stream")
        .dataset.keys.split(";")
        .includes("-1,-16"),
    null,
    { timeout: 25000 },
  );
  await p.keyboard.up("w");
  await ready();
  await p.keyboard.press("k");
  const state = await p.evaluate(() => JSON.parse(localStorage.district1));
  console.log("Live drive", state.car.position);
  assert(state.car.position.z < -1300);
  assert(state.car.clearance > 0.4 && state.car.clearance < 1);
  await p.close();
  p = await browser.newPage({ offline: true });
  await p.goto(pathToFileURL("dist/live.html").href);
  await p.evaluate((s) => (localStorage.district1 = JSON.stringify(s)), state);
  await ready();
  await p.keyboard.press("l");
  await p.waitForFunction(
    () => document.querySelector("#stream").dataset.relief === "Generated",
  );
  await ready();
  await p.keyboard.press("k");
  const restored = await p.evaluate(() => JSON.parse(localStorage.district1));
  console.log("Offline clearance", restored.car.clearance);
  assert(Math.abs(restored.car.clearance - state.car.clearance) < 0.25);
  assert(Math.abs(restored.car.position.y - state.car.position.y) > 5);
} finally {
  await browser.close();
}
