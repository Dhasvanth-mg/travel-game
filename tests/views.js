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
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    console.log(m.text().slice(0, 240));
  });
  await p.addInitScript(() => (localStorage.traffic = "off"));
  await p.goto(pathToFileURL("dist/index.html").href);
  await p.waitForSelector("#stream[data-ready=true]", { timeout: 12000 });
  const shot = async (name) => {
    await p.waitForTimeout(530);
    await p.screenshot({ path: "dist/" + name + ".png" });
  };
  const press = (k) => p.keyboard.press(k);
  await shot("chase");
  assert.equal(await p.locator("#street").innerText(), "West College Avenue");
  await p.locator("#plan").click();
  const sheet = p.locator("#sheet[data-scale]");
  await sheet.waitFor();
  await p.waitForSelector('#mapSource[data-state="ready"]');
  await shot("aerial");
  await p.click("#photos");
  for (const id of [585, 586, 588]) {
    if (id !== 585) await p.click("#nextPhoto");
    await p.waitForSelector('#replica[data-frame="' + id + '"]');
    await p.locator("#reference").evaluate((img) => img.decode());
    await shot("street" + id);
  }
  await press("Escape");
  assert(await p.locator("#comparison").isHidden());
  assert(await p.locator("#atlas").isVisible());
  await p.click('[data-layer="weld"]');
  // the label changes on the next frame; until then the aerial layer still reads "ready"
  await p.waitForSelector('#mapSource[data-state="ready"]:has-text("2000")');
  assert((await p.innerText("#mapSource")).includes("2000"));
  await shot("satellite");
  await p.click('[data-layer="streets"]');
  await p.waitForSelector('#mapSource[data-state="streets"]');
  const start = Number(await sheet.getAttribute("data-scale"));
  const coords = await p.locator("#mapCoords").innerText();
  await p.mouse.move(640, 350);
  await p.mouse.down();
  await p.mouse.move(740, 395, { steps: 4 });
  await p.mouse.up();
  await p.waitForFunction(
    (c) => document.querySelector("#mapCoords").textContent !== c,
    coords,
  );
  assert(await p.locator("#destination").isHidden());
  await p.mouse.wheel(0, -240);
  await p.waitForFunction(
    (s) => Number(document.querySelector("#sheet").dataset.scale) > s,
    start,
  );
  await p.locator("#locate").click();
  await p.waitForFunction(
    (c) => document.querySelector("#mapCoords").textContent === c,
    coords,
  );
  await p.mouse.click(683 - 9 * start, 384 + 115 * start);
  await p.waitForSelector("#destination:not([hidden])");
  await shot("map");
  await press("Escape");
  assert(await p.locator("#atlas").isHidden());
  await press("m");
  await p.locator("#back").click();
  await p.locator("#openMap").click();
  await press("m");
  await shot("route");
  assert.equal(await p.locator("#remaining").getAttribute("data-type"), "road");
  await press("k");
  const waypoint = await p.evaluate(
    () => JSON.parse(localStorage.district1).waypoint,
  );
  assert(waypoint[0] < -60 && waypoint[1] < -70);
  await press("x");
  assert(await p.locator("#remaining").isHidden());
  await press("l");
  await p.waitForSelector("#remaining");
  await press("e");
  await p.waitForSelector('#plan[data-parking="true"]');
  await press("e");
  await press("x");
  await press("n");
  assert(await p.locator("#plan").isHidden());
  await press("n");
  await p.mouse.move(675, 395);
  await press("Escape");
  const pausedSpeed = await p.locator("#speed").innerText();
  await p.keyboard.down("w");
  await shot("pause");
  await p.keyboard.up("w");
  assert.equal(await p.locator("#speed").innerText(), pausedSpeed);
  assert(await p.locator("#menu").isVisible());
  await press("Escape");
  assert(await p.locator("#menu").isHidden());
  await press("h");
  assert(await p.locator("#hud").isHidden());
  await press("h");
  await p.mouse.move(530, 375);
  await p.mouse.down();
  await p.mouse.move(695, 364, { steps: 3 });
  await p.mouse.up();
  await p.mouse.wheel(0, -400);
  await shot("quarter");
  await press("c");
  await shot("hood");
  await press("k");
  const saved = () => p.evaluate(() => JSON.parse(localStorage.district1));
  assert.equal((await saved()).view.mode, 1);
  await press("r");
  await press("l");
  await press("k");
  assert.equal((await saved()).view.mode, 1);
  await press("c");
  await shot("driver");
  await p.keyboard.down("a");
  await p.keyboard.down("w");
  await shot("steer");
  await p.keyboard.up("a");
  await p.keyboard.up("w");
  await press("k");
  const turning = await saved();
  assert.equal(turning.view.mode, 2);
  assert(turning.drive.angle > 0 && turning.car.velocity.z < 0);
  await press("r");
  await press("t");
  await shot("evening");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
