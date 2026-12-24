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

  const status = () =>
    p
      .locator("#pursuit")
      .evaluate((e) => ({ ...e.dataset, text: e.innerText }));
  await run(4);
  await p.keyboard.press("5");
  await run(2);
  assert.equal((await status()).mode, "dispatch");
  await p.keyboard.down("w");
  for (let i = 0; i < 5; i++) await run(9);
  await p.keyboard.up("w");
  assert.equal((await status()).mode, "chase");
  await p.keyboard.down("ArrowUp");
  await run(3);
  await p.screenshot({ path: "dist/patrol.png" });
  await p.keyboard.up("ArrowUp");
  console.log(await status());
  await p.keyboard.press("k");
  await p.keyboard.press("r");
  await run(2);
  assert(await p.locator("#pursuit").isHidden());
  await p.keyboard.press("l");
  await run(4);
  assert.equal((await status()).mode, "chase");
  await p.keyboard.down("Space");
  await p.keyboard.down("ArrowUp");
  for (let i = 0; i < 18 && (await status()).mode !== "ended"; i++) {
    await run(5);
    if ((await status()).mode === "stopping")
      await p.screenshot({ path: "dist/pullover.png" });
  }
  console.log(await status());
  assert.equal((await status()).stops, "1");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
