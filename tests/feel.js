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
    viewport: { width: 1366, height: 768 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.addInitScript(() => {
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await p.goto(pathToFileURL("dist/index.html").href);
  await p.waitForSelector('#stream[data-ready="true"]', { timeout: 30000 });
  const run = (n) =>
    p.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 115));
    }, n);
  const press = (k) => p.keyboard.press(k);
  await run(60);
  const count = Number(await p.locator("#stream").getAttribute("data-traffic"));
  console.log("traffic cars", count);
  assert(count >= 4);
  await p.screenshot({ path: "dist/traffic.png" });
  await press("j");
  await run(3);
  const card = await p.locator("#trip").innerText();
  console.log(card);
  assert.match(card, /Trip 1 · .+ · \d+ m · 0:0\d/);
  await p.screenshot({ path: "dist/trip.png" });
  await press("x");
  await run(2);
  assert(await p.locator("#trip").isHidden());
  await press("b");
  await run(2);
  assert.equal(await p.locator("#stream").getAttribute("data-traffic"), "0");
  await press("b");
  await press("t");
  await run(60);
  await p.screenshot({ path: "dist/night.png" });
  await press("v");
  assert.equal(await p.evaluate(() => localStorage.sound), "off");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
