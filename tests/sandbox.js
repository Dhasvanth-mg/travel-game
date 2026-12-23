import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { advanceClock, conditions } from "../src/weather.js";
const midnight = conditions({ minutes: 1439, rate: 120 });
advanceClock(midnight, 1);
assert.equal(midnight.minutes, 1);
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    offline: true,
    viewport: { width: 1152, height: 648 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") {
      console.log(m.text().slice(0, 800));
      errors.push(m.text());
    }
  });
  p.on("request", (r) => {
    if (r.url().startsWith("http")) errors.push(r.url());
  });
  await p.addInitScript(() => {
    localStorage.traffic = "off";
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await p.goto(pathToFileURL("dist/index.html").href);
  await p.waitForSelector('#stream[data-ready="true"]', {
    polling: 100,
    timeout: 30000,
  });
  const run = (n) =>
    p.evaluate((n) => {
      window.time ??= performance.now();
      while (n--) window.step((window.time += 110));
    }, n);
  const key = (k) => p.keyboard.press(k);
  const click = (selector) => p.locator(selector).click();
  const shot = (name) => p.screenshot({ path: "dist/" + name + ".png" });
  async function save() {
    await key("k");
    return p.evaluate(() => JSON.parse(localStorage.district1));
  }
  await run(4);
  await key("y");
  await run(5);
  await shot("rain");
  assert.equal((await save()).climate.weather, "Rain");
  await key("y");
  await run(4);
  await shot("snow");
  await key("Escape");
  await p.fill("#clockTime", "23:40");
  await p.selectOption("#clockRate", "600");
  await p.selectOption("#climate", "Rain");
  await click("#continue");
  await run(9);
  await shot("midnight");
  const atNight = await save();
  assert(atNight.climate.minutes > 1422 && atNight.dusk);
  await key("r");
  await run(2);
  await key("l");
  await run(1);
  assert.equal((await save()).climate.weather, "Rain");
  await key("r");
  await run(3);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
