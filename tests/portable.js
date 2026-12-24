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
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (request) => {
    if (request.url().startsWith("http")) errors.push(request.url());
  });
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 30000 });
  await p.goto(pathToFileURL(process.argv[2]).href);
  await ready();
  await p.waitForSelector('#regulation[data-limit="40.2"]');
  assert(Number(await p.getAttribute("#stream", "data-signal-heads")) > 0);
  await p.keyboard.press("ArrowRight");
  await p.waitForSelector('#indicators[data-side="1"]');
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("m");
  await p.waitForSelector("#sheet[data-scale]");
  assert.equal(await p.locator("#presets button").count(), 5);
  await p.keyboard.press("Escape");
  await p.keyboard.press("y");
  await p.keyboard.press("k");
  // Re-enter the cold start path used when a save changes geographic frame.
  await p.evaluate(() => (sessionStorage.restore = localStorage.district1));
  await p.reload();
  await ready();
  assert.equal(await p.inputValue("#climate"), "Rain");
  assert.equal(await p.evaluate(() => sessionStorage.restore), undefined);
  await p.keyboard.down("w");
  await p.waitForFunction(
    () => Number(document.getElementById("speed").textContent) > 12,
  );
  await p.keyboard.up("w");
  await p.screenshot({ path: "dist/portable.png" });
  assert.deepEqual(errors, []);
  console.log(
    "Extracted offline build opened the map, restored rain and drove",
  );
} finally {
  await browser.close();
}
