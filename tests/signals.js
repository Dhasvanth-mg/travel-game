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
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e);
  });
  await p.addInitScript(() => {
    localStorage.traffic = "off";
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await p.goto(pathToFileURL("dist/index.html").href);
  const ready = () =>
    p.waitForSelector("#stream[data-ready=true]", { timeout: 30000 });
  await ready();
  async function run(n) {
    await p.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 110));
    }, n);
    await ready();
  }
  const read = () =>
    p
      .locator("#regulation")
      .evaluate((e) => ({ ...e.dataset, text: e.innerText }));
  const key = (k) => p.keyboard.press(k);
  await run(3);
  await key("ArrowLeft");
  await run(2);
  assert.equal(await p.getAttribute("#indicators", "data-side"), "-1");
  await key("ArrowDown");
  await run(1);
  assert.equal(await p.getAttribute("#indicators", "data-side"), "2");
  await key("ArrowDown");
  await run(1);
  assert(await p.locator("#indicators").isHidden());
  const start = await read();
  console.log("At spawn", start);
  assert.equal(start.state, "green");
  assert.equal(start.limit, "40.2");
  await p.screenshot({ path: "dist/signals-start.png" });
  await key("k");
  const save = await p.evaluate(() => JSON.parse(localStorage.district1));
  save.population = "0";
  async function position(seconds, z) {
    await p.evaluate(
      ({ save, seconds, z }) => {
        save.car.position.z = z;
        save.rules = { seconds, total: 0 };
        localStorage.district1 = JSON.stringify(save);
      },
      { save, seconds, z },
    );
    await key("l");
    await run(3);
    await run(6);
  }
  await position(12, -53);
  const approach = await read();
  console.log("At approach", approach);
  assert.equal(approach.state, "red");
  assert(approach.distance > 18 && approach.distance < 23);
  await p.screenshot({ path: "dist/signals-red.png" });
  await p.keyboard.down("w");
  await run(38);
  await p.keyboard.up("w");
  console.log("Drove through", await read());
  await p.screenshot({ path: "dist/signals-violation.png" });
  await key("k");
  const after = await p.evaluate(() => JSON.parse(localStorage.district1));
  console.log(after.rules, after.car.position);
  assert.equal(after.rules.counts["Red light"], 1);
  assert.equal(after.rules.counts.Speeding, 1);
  await key("Escape");
  assert.match(await p.locator("#ruleRecord").innerText(), /Red light/);
  await p.click("#continue");
  await key("l");
  await run(2);
  assert.equal(after.rules.total, 2);
  assert.equal((await read()).violations, String(after.rules.total));
  await position(30, -53);
  console.log("Next green", await read());
  assert.equal((await read()).state, "green");
  await p.screenshot({ path: "dist/signals-green.png" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
