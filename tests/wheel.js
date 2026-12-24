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

  await run(2);
  await p.evaluate(() => {
    window.mock = {
      id: "Logitech G29 Driving Force Racing Wheel",
      mapping: "",
      index: 1,
      axes: [0, 1, 1, 1],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, "getGamepads", {
      value: () => [null, window.mock],
    });
  });
  const axes = async (a, b, c) => {
    await p.evaluate((x) => (window.mock.axes = x), [a, b, c, 1]);
    await run(1);
  };
  const press = (k) => p.keyboard.press(k);
  const capture = () => p.locator("#wheelNext").click();
  await press("Escape");
  await run(2);
  assert.equal(await p.inputValue("#wheelSource"), "1");
  await capture();
  await capture();
  await axes(-1, 1, 1);
  await capture();
  await axes(1, 1, 1);
  await capture();
  await axes(0, -1, 1);
  await capture();
  await axes(0, 1, -1);
  await capture();
  await p.click("[data-bind=handbrake]");
  const button = async (pressed) => {
    await p.evaluate(
      (pressed) => (window.mock.buttons[3] = { pressed, value: +pressed }),
      pressed,
    );
    await run(1);
  };
  await button(true);
  await button(false);
  assert((await p.innerText("[data-bind=handbrake]")).includes("4"));
  await axes(-0.5, 0, 1);
  const readings = await p.evaluate(() =>
    ["wheelTurn", "wheelGas", "wheelBrake"].map(
      (id) => document.getElementById(id).value,
    ),
  );
  console.log("Half turn, half throttle and brake", readings);
  assert(readings[0] > 0.45 && readings[1] > 0.45 && readings[2] === 0);
  await p.screenshot({ path: "dist/wheel.png" });
  await axes(0, 1, 1);
  await p.click("#continue");
  await run(2);
  const save = async () => {
    await press("k");
    return p.evaluate(() => JSON.parse(localStorage.district1));
  };
  await axes(0, -1, 1);
  for (let i = 0; i < 3; i++) await run(9);
  let state = await save();
  assert(state.car.velocity.z < -14);
  await axes(-1, -1, 1);
  await button(true);
  await run(4);
  state = await save();
  assert(state.drive.handbrake && state.drive.angle > 0);
  await button(false);
  await axes(1, -1, 1);
  console.log("Drift", await p.innerText("#drift"));
  await p.screenshot({ path: "dist/drift.png" });
  assert(Number(await p.getAttribute("#drift", "data-points")) > 0);
  await axes(0, 1, -1);
  await run(12);
  assert((await save()).drive.braking);
  await p.evaluate(() => (window.mock = null));
  await run(3);
  assert(!(await save()).drive.braking);
  await press("Escape");
  await run(1);
  assert.equal(await p.inputValue("#wheelSource"), "");
  await p.click("#continue");
  await press("r");
  await run(3);
  await p.keyboard.down("w");
  await run(6);
  await p.keyboard.up("w");
  assert((await save()).car.velocity.z < -1);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
