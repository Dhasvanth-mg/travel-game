import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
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

  const status = () =>
    p.locator("#call").evaluate((e) => ({ ...e.dataset, text: e.innerText }));
  await run(4);
  await p.keyboard.press("6");
  await run(2);
  console.log(await status());
  assert.equal((await status()).mode, "follow");
  await p.screenshot({ path: "dist/cop.png" });
  await p.keyboard.press("7");
  await run(1);
  assert((await status()).text.includes("Press 7"));
  await p.keyboard.press("7");
  await p.keyboard.press("k");
  await p.keyboard.press("r");
  await run(2);
  assert(await p.locator("#call").isHidden());
  await p.keyboard.press("l");
  await run(4);
  const log = async () => {
    await p.keyboard.press("k");
    return p.evaluate(() => JSON.parse(localStorage.district1));
  };
  for (let i = 0; i < 52; i++) {
    const state = await log(),
      target = state.duty.resume;
    const { mode, distance } = await status();
    if (mode === "result") break;
    assert(target);
    const speed = -state.car.velocity.z;
    const goal = target.speed + Math.min(11, (Number(distance) - 10) * 0.62);
    if (i % 4 === 0)
      console.log(mode, distance, speed.toFixed(2), target.speed.toFixed(2));
    await p.keyboard.up("Space");
    await p.keyboard.up("w");
    if (speed > goal + 0.5 || (mode === "stop" && Number(distance) < 15))
      await p.keyboard.down("Space");
    else if (speed < goal) await p.keyboard.down("w");
    await run(3);
  }
  await p.keyboard.up("Space");
  await p.keyboard.up("w");
  await run(2);
  console.log(await status());
  await p.screenshot({ path: "dist/detained.png" });
  assert.equal((await status()).stopped, "1");
  for (let i = 0; i < 6; i++) await run(9);
  assert.equal((await status()).mode, "follow");
  await p.keyboard.press("6");
  await run(3);
  assert(await p.locator("#call").isHidden());
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
