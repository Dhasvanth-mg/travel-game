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
  await p.keyboard.press("6");
  await p.waitForSelector('#call[data-mode="follow"]');
  await p.keyboard.press("6");
  await p.keyboard.press("5");
  await p.waitForSelector('#pursuit[data-mode="dispatch"]');
  await p.keyboard.press("r");
  await p.keyboard.press("Escape");
  await p.waitForSelector("#wheelSource");
  await p.click("#continue");
  await p.keyboard.press("m");
  await p.waitForSelector("#sheet[data-scale]");
  assert.equal(await p.locator("#presets button").count(), 7);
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
  await p.keyboard.down("Shift");
  await p.waitForSelector("#braking:not([hidden])");
  assert.equal(await p.innerText("#braking"), "Handbrake");
  await p.keyboard.up("Shift");
  await p.screenshot({ path: "dist/portable.png" });
  await p.keyboard.press("m");
  await p.locator("[data-field]").first().click();
  await p.waitForURL("**/index.html?at=*");
  await ready();
  await p.waitForFunction(() =>
    document.getElementById("street").textContent.includes("Terminal"),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Extracted offline build drove, checked both police roles, wheel setup, handbrake and SCE",
  );
} finally {
  await browser.close();
}
