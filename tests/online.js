import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { elevation } from "../src/terrain.js";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  p.on("console", (m) => console.log(m.text().slice(0, 200)));
  p.on("pageerror", (e) => console.error(e));
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 30000 });
  await p.goto(pathToFileURL("dist/live.html").href);
  await ready();
  for (const [x, z] of [
    [2000, 1200],
    [81, -1220],
  ]) {
    await p.keyboard.press("r");
    await p.keyboard.press("k");
    await p.evaluate(
      (position) => {
        const s = JSON.parse(localStorage.district1);
        s.car.position = position;
        s.car.quaternion = {
          x: 0,
          y: Math.sin(-0.029),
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
    assert(stats.source === "map" && Number(stats.features) > 0);
    await p.screenshot({ path: "dist/map" + z + ".png" });
  }
  await p.keyboard.down("w");
  await p.waitForFunction(
    () =>
      document
        .querySelector("#stream")
        .dataset.keys.split(";")
        .includes("0,-16"),
    null,
    { timeout: 25000 },
  );
  await p.keyboard.up("w");
  await ready();
  await p.keyboard.press("k");
  const state = await p.evaluate(() => JSON.parse(localStorage.district1));
  console.log("Live drive", state.car.position);
  assert(state.car.position.z < -1300);
} finally {
  await browser.close();
}
