import { execFileSync } from "node:child_process";
import os from "node:os";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { car, box, tick } from "../src/physics.js";
import { installedBrowser } from "./browser.js";
box(0, -1, 0, 100, 2, 100);
box(0, 2, -16, 10, 4, 0.4);
for (let i = 0; i < 340; i++) tick({ w: true }, false, 0, false);
assert(car.position.z < -10 && car.position.z > -14.2 && car.position.y > 0.55);
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({ offline: true });
  p.on("pageerror", (e) => console.error(e));
  p.on("console", (m) => console.log(m.text().slice(0, 150)));
  await p.addInitScript(() => {
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  await p.addInitScript(() => (localStorage.traffic = "off"));
  await p.goto(pathToFileURL("dist/index.html").href);
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 15000 });
  await ready();
  const press = (k) => p.keyboard.press(k);
  async function run(n) {
    await p.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 115));
    }, n);
    await press("k");
    return p.evaluate(() => JSON.parse(localStorage.district1));
  }
  await press("g");
  await run(4);
  assert.match(
    await p.locator("#gps").innerText(),
    /40\.79412, -77\.86205 \/ 226/,
  );
  await press("g");
  assert(await p.locator("#gps").isHidden());
  await p.screenshot({ path: "dist/start.png" });
  await press("e");
  await p.keyboard.down("d");
  let s = await run(24);
  console.log(s.foot.position);
  assert(s.walking && s.foot.position.x > 9);
  await p.keyboard.up("d");
  assert.equal(await p.locator("#walkHelp").getAttribute("hidden"), null);
  await press("1");
  assert.equal((await run(2)).pavilionLights, false);
  await press("t");
  await press("f");
  await press("k");
  await press("r");
  await press("l");
  const loaded = await run(1);
  assert(
    loaded.fog &&
      loaded.dusk &&
      loaded.walking &&
      Math.abs(s.foot.position.x - loaded.foot.position.x) < 0.2,
  );
  assert.equal(loaded.pavilionLights, false);
  await press("1");
  await press("2");
  const morning = await run(1);
  assert.equal(morning.pavilionLights, true);
  assert.equal(Math.floor(morning.climate.minutes), 420);
  await press("r");
  await p.keyboard.down("w");
  s = await run(26);
  console.log(s.car.position);
  assert(s.car.position.z < -10);
  const stats = () => p.locator("#stream").evaluate((e) => ({ ...e.dataset }));
  for (let i = 0; i < 10; i++) {
    s = await run(12);
    await ready();

    if (s.car.position.z < -220) break;
  }
  await p.keyboard.up("w");
  const away = await stats();
  assert(s.car.position.z < -200);
  assert(!away.keys.split(";").includes("0,0"));
  assert(+away.evicted > 0 && +away.generated - Number(away.evicted) === 25);
  await press("r");
  await run(1);
  await ready();
  await run(4);
  await ready();
  const back = await stats();
  assert(
    back.keys.split(";").includes("0,0") && +back.generated > +away.generated,
  );
  await press("e");
  await p.keyboard.down("d");
  const contact = await run(35);
  await p.keyboard.up("d");
  console.log("Regenerated pavilion counter", contact.foot.position.x);
  assert(contact.foot.position.x > 14 && contact.foot.position.x < 14.5);
  await p.mouse.move(320, 320);
  await p.mouse.down();
  await p.mouse.move(634, 339);
  await p.mouse.up();
  await press("t");
  await press("y");
  await p.keyboard.down("s");
  await run(5);
  await p.keyboard.up("s");
  await p.screenshot({ path: "dist/pavilion.png" });
  await p.keyboard.down("s");
  const outside = await run(28);
  await p.keyboard.up("s");
  assert(outside.foot.position.x < 7.6);
  execFileSync(process.platform === "win32" ? "python" : "python3", ["tests/tone.py"]);
  await p.setInputFiles("#tracks", os.tmpdir() + "/travel-tone.wav");
  await p.waitForFunction(
    () => document.querySelector("#radio").textContent === "travel-tone.wav",
    null,
    { polling: 100, timeout: 4000 },
  );
  await press("p");
} finally {
  await browser.close();
}
