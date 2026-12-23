import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { advanceClock, conditions } from "../src/weather.js";
import { installedBrowser } from "./browser.js";
const midnight = conditions({ minutes: 1439, rate: 120 });
advanceClock(midnight, 1);
assert.equal(midnight.minutes, 1);
const browser = await chromium.launch({
  ...installedBrowser(),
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
  await key("i");
  await shot("garage");
  await p.selectOption("#engine", "Sport");
  await p.selectOption("#tires", "Winter");
  await p.selectOption("#suspension", "Firm");
  await p.selectOption("#gearbox", "Sequential");
  await p.fill("#paint", "#158683");
  await p.selectOption("#cargo", "240");
  await shot("tuned");
  await click("#garageBack");
  await key(".");
  await key("o");
  await run(2);
  const parcel = await save();
  console.log(parcel.setup, parcel.trip);
  assert.equal(parcel.setup.payload, 240);
  assert.equal(parcel.setup.paint, "#158683");
  assert.equal(parcel.drive.gear, 2);
  await key("r");
  await key("l");
  await run(2);
  assert.equal((await save()).trip.kg, 240);
  await shot("loaded");
  await p.keyboard.down("w");
  await run(12);
  await p.keyboard.up("w");
  const moving = await save();
  assert(moving.setup.metres > 1 && moving.setup.fuel < parcel.setup.fuel);
  await key("o");
  await run(1);
  assert.equal((await save()).setup.payload, 240);
  await key("x");
  await run(1);
  assert.equal((await save()).setup.payload, 0);
  await p.evaluate((s) => {
    s.car.position.x = s.waypoint[0];
    s.car.position.z = s.waypoint[1];
    s.car.velocity = { x: 0, y: 0, z: 0 };
    s.setup.fuel = 0;
    localStorage.district1 = JSON.stringify(s);
  }, parcel);
  await key("l");
  await run(2);
  await key("o");
  await run(1);
  const unloaded = await save();
  assert.equal(unloaded.setup.payload, 0);
  assert.equal(unloaded.trip, null);
  assert.equal(await p.evaluate(() => localStorage.deliveredKg), "240");
  await key("i");
  await click("#refill");
  await click("#garageBack");
  await run(1);
  assert((await save()).setup.fuel > 45.9);
  // Finish a second load by driving the full spawn route, without repositioning.
  await key("r");
  await run(3);
  await key("o");
  await run(1);
  const job = await save();
  assert(job.trip.target[1] < -80 && Math.abs(job.trip.target[0]) < 2);
  await p.keyboard.down("w");
  for (let i = 0; i < 42; i++) {
    await run(2);
    const state = await save();
    const gap = state.car.position.z - job.trip.target[1];
    const brakingDistance = state.car.velocity.z ** 2 / 22;
    if (gap < brakingDistance + 2) break;
  }
  await p.keyboard.up("w");
  await p.keyboard.down("Space");
  await run(25);
  await p.keyboard.up("Space");
  const atStop = await save();
  console.log("Delivery stop", atStop.car.position, atStop.car.velocity);
  assert(
    Math.hypot(
      atStop.car.position.x - job.trip.target[0],
      atStop.car.position.z - job.trip.target[1],
    ) < 9,
  );
  await key("o");
  await run(2);
  assert.equal((await save()).setup.payload, 0);
  assert.equal(await p.evaluate(() => localStorage.deliveredKg), "480");
  await shot("delivered");
  const parked = await save();
  await key("q");
  await run(3);
  assert(await p.locator("#replay").isVisible());
  await key("Space");
  await run(2);
  const time = async () => Number(await p.locator("#timeline").inputValue());
  const frozen = await time();
  await run(2);
  assert.equal(await time(), frozen);
  await key("ArrowRight");
  await run(1);
  assert((await time()) > frozen);
  await p.selectOption("#replayRate", ".25");
  await p.selectOption("#replayCamera", "Drone");
  await p.locator("#timeline").evaluate((el) => {
    el.value = Number(el.max) * 0.55;
    el.dispatchEvent(new Event("input"));
  });
  await run(2);
  await shot("replay");
  await key("Space");
  await run(4);
  assert((await time()) > frozen);
  await click("#saveReplay");
  await p.waitForFunction(
    () => document.getElementById("saveReplay").innerText === "Saved",
    null,
    { polling: 100 },
  );
  const download = p.waitForEvent("download");
  await click("#photoMode");
  await run(1);
  await (await download).saveAs("dist/replay-frame.png");
  await key("q");
  const resumed = await save();
  assert.deepEqual(resumed.car, parked.car);
  assert.deepEqual(resumed.setup, parked.setup);
  await run(2);
  await key("r");
  await run(2);
  await key("Escape");
  await click("#loadReplay");
  await p.waitForSelector("#replay");
  await run(2);
  assert(Number(await p.getAttribute("#timeline", "max")) > 5);
  await key("Escape");
  await run(1);
  assert(Math.abs((await save()).car.position.z) < 1);
  assert(Number(await p.getAttribute("#population", "data-count")) > 3);
  await key("Escape");
  await p.selectOption("#population", "28");
  await click("#continue");
  await run(3);
  const busy = Number(await p.getAttribute("#population", "data-count"));
  console.log("Visible walkers", busy);
  await key("e");
  await key("c");
  await run(8);
  await shot("walk");
  const standing = await save();
  assert(standing.walking && standing.thirdPerson);
  await key("Space");
  await run(3);
  assert((await save()).foot.position.y > standing.foot.position.y + 0.5);
  await run(10);
  await p.keyboard.down("Shift");
  await p.keyboard.down("w");
  await run(6);
  await p.keyboard.up("Shift");
  const sprint = await save();
  assert(standing.foot.position.z - sprint.foot.position.z > 3);
  await p.keyboard.down("z");
  await run(6);
  assert(sprint.foot.position.z - (await save()).foot.position.z < 1.3);
  await p.keyboard.up("z");
  await p.keyboard.up("w");
  await key("r");
  await run(2);
  await key("Escape");
  await p.selectOption("#population", "0");
  await click("#continue");
  await run(1);
  assert.equal(await p.getAttribute("#population", "data-count"), "0");
  await p.evaluate(() => {
    const pad = {
      mapping: "standard",
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
      axes: [-0.48, 0, 0, 0],
    };
    pad.buttons[7].value = 0.7;
    Object.defineProperty(navigator, "getGamepads", { value: () => [pad] });
  });
  await run(10);
  const controller = await save();
  assert(controller.car.position.z < -0.5 && controller.drive.angle > 0);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
