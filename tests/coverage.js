import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { installedBrowser } from "./browser.js";
const cities = [
  ["Paris", 48.85837, 2.29448, "ign"],
  ["Tokyo", 35.6595, 139.7005, "gsi"],
  ["Sydney", -33.864, 151.208, "sentinel"],
  ["Nairobi", -1.286389, 36.821944, "sentinel"],
  ["Madrid", 40.4168, -3.7038, "pnoa"],
  ["Amsterdam", 52.369, 4.9, "pdok"],
  ["Vienna", 48.207, 16.37, "austria"],
  ["Zurich", 47.3769, 8.5417, "swiss"],
  ["Lima", -12.0464, -77.0428, "sentinel"],
];
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
const failures = [];
try {
  for (const [city, lat, lon, expected] of cities) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(city))
      continue;
    const page = await browser.newPage({
      viewport: { width: 1280, height: 720 },
    });
    const errors = [],
      requests = new Map();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.text().includes("Shader Error"))
        errors.push(msg.text().slice(0, 330));
    });
    page.on("request", (r) => {
      if (r.url().startsWith("https://")) {
        const host = new URL(r.url()).host;
        requests.set(host, (requests.get(host) ?? 0) + 1);
      }
    });
    try {
      await page.goto(
        pathToFileURL("dist/live.html").href + "?at=" + lat + "," + lon,
      );
      const stream = page.locator("#stream");
      await page.waitForSelector("#stream[data-ready=true]", {
        timeout: 65000,
      });
      await page.waitForFunction(
        () => document.getElementById("stream").dataset.coverage === "100",
        null,
        { timeout: 26000 },
      );
      await page.waitForTimeout(1100);
      const data = await stream.evaluate((e) => ({
        ...e.dataset,
        keys: undefined,
      }));
      console.log(
        city,
        data.providers,
        data.imagery,
        data.coverage,
        data.source,
        Object.fromEntries(requests),
      );
      await page.screenshot({ path: "dist/world-" + city + ".png" });
      await page.keyboard.press("m");
      await page.waitForFunction(
        () =>
          ["ready", "unavailable", "partial"].includes(
            document.getElementById("mapSource").dataset.state,
          ),
        null,
        { timeout: 40000 },
      );
      const map = await page
        .locator("#mapSource")
        .evaluate((e) => ({ ...e.dataset, text: e.innerText }));
      console.log(city, "map", JSON.stringify(map));
      await page.screenshot({ path: "dist/atlas-" + city + ".png" });
      assert(data.providers.split(",").includes(expected));
      assert.equal(map.state, "ready");
      assert(map.providers.split(",").includes(expected));
      assert.equal(data.source, "map");
      assert.deepEqual(errors, []);
    } catch (e) {
      failures.push(city);
      console.error(
        city,
        e.message,
        errors.slice(0, 3),
        await page
          .locator("#stream")
          .evaluate((e) => ({ ...e.dataset, keys: undefined })),
      );
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
