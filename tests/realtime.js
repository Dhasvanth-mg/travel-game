import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { installedBrowser } from "./browser.js";
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 960, height: 540 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => (localStorage.traffic = "off"));
  await page.goto(pathToFileURL("dist/index.html").href);
  await page.waitForSelector('#stream[data-ready="true"]');
  const start = Date.now();
  await page.keyboard.down("w");
  let z = 0;
  while (z > -125 && Date.now() - start < 45000) {
    await page.waitForTimeout(500);
    await page.keyboard.press("k");
    z = await page.evaluate(
      () => JSON.parse(localStorage.district1).car.position.z,
    );
  }
  await page.keyboard.up("w");
  await page.waitForSelector('#stream[data-ready="true"]');
  const stats = await page
    .locator("#stream")
    .evaluate((e) => ({ ...e.dataset }));
  console.log({
    z,
    seconds: (Date.now() - start) / 1000,
    created: stats.generated,
    removed: stats.evicted,
  });
  assert(z < -100 && +stats.generated >= 35 && +stats.evicted >= 10);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
