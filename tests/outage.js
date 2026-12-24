// Isolated browser drive. A recorded 256 px image stands in for successful
// imagery requests, then both national services fail as the car leaves town.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { elevation } from "../src/terrain.js";
import { installedBrowser } from "./browser.js";

const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 420, height: 270 } });
  const frame = readFileSync("data/imagery/weld-1161-1537.jpg");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let disrupted = false,
    failed = 0,
    secondary = 0;
  await page.route("https://**/*", async (route) => {
    const { host } = new URL(route.request().url());
    const headers = { "access-control-allow-origin": "*" };
    const jpeg = () =>
      route.fulfill({
        status: 200,
        headers,
        body: frame,
        contentType: "image/jpeg",
      });
    if (host.endsWith(".nationalmap.gov")) {
      if (!disrupted && host.startsWith("basemap.")) return jpeg();
      if (disrupted) failed++;
    } else if (host === "tiles.maps.eox.at") {
      secondary++;
      return jpeg();
    }
    // No external requests. Let the bundled driving line continue past the
    // original district without live vector or elevation data.
    await route.fulfill({ status: 503, headers, body: "unavailable" });
  });
  await page.addInitScript(() => {
    localStorage.traffic = "off";
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await page.goto(pathToFileURL("dist/live.html").href);
  const ready = () =>
    page.waitForSelector("#stream[data-ready=true]", { timeout: 35000 });
  const advance = async (n) => {
    await page.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 115));
    }, n);
    await ready();
  };
  const report = () =>
    page
      .locator("#stream")
      .evaluate((e) => ({ ...e.dataset, keys: undefined }));
  await ready();
  await page.keyboard.press("k");
  await page.evaluate(
    (y) => {
      const save = JSON.parse(localStorage.district1);
      save.car.position = { x: 0, y, z: -500 };
      save.car.clearance = 0.85;
      localStorage.district1 = JSON.stringify(save);
    },
    elevation(0, -500) + 0.85,
  );
  await page.keyboard.press("l");
  await advance(1);
  for (let i = 0; i < 50; i++) {
    await advance(1);
    if ((await report()).providers.includes("usgs")) break;
    await page.waitForTimeout(80);
  }
  const initial = await report();
  console.log("Initial imagery", initial.providers);
  assert(initial.providers.includes("usgs"));
  await page.keyboard.down("w");
  await advance(15);
  disrupted = true;
  let car, stats;
  for (let i = 0; i < 55; i++) {
    await advance(12);
    await page.keyboard.press("k");
    car = await page.evaluate(() => JSON.parse(localStorage.district1).car);
    stats = await report();
    if (car.position.z < -1350 && stats.providers.includes("sentinel")) break;
  }
  await page.keyboard.up("w");
  console.log({
    failed,
    secondary,
    position: car.position,
    providers: stats.providers,
    coverage: stats.coverage,
    evicted: stats.evicted,
  });
  assert(failed > 0 && secondary > 0);
  assert(car.position.z < -1350 && car.clearance > 0.3 && car.clearance < 1.1);
  assert(
    stats.providers.includes("sentinel") &&
      stats.coverage === "100" &&
      +stats.evicted > +initial.evicted,
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
