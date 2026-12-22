import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { installedBrowser } from "./browser.js";
// Needs the network: teleporting streams map data from public providers.
const browser = await chromium.launch({
  ...installedBrowser(),
  args: [
    ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
    "--enable-gpu",
    "--ignore-gpu-blocklist",
  ],
});
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() !== "log") console.log(m.type(), m.text().slice(0, 200));
  });
  const stream = p.locator("#stream");
  const ready = () =>
    p.waitForSelector('#stream[data-ready="true"]', { timeout: 90000 });
  const shot = async (name) => {
    await p.waitForTimeout(3000);
    await p.screenshot({ path: "dist/" + name + ".png" });
  };
  await p.goto(pathToFileURL("dist/index.html").href);
  await ready();
  await p.click("#openPlaces");
  await p.click('[data-at="40.81222,-77.85611"]');
  await p.waitForURL(/live\.html\?at=40\.81222/);
  await ready();
  await shot("stadium");
  await p.mouse.move(700, 450);
  await p.mouse.down();
  await p.mouse.move(700, 370, { steps: 5 });
  await p.mouse.up();
  await p.mouse.wheel(0, 900);
  await shot("stadium-wide");
  for (const [name, query] of [
    ["paris", "Eiffel Tower"],
    ["tokyo", "35.65950, 139.70050"],
  ]) {
    await p.keyboard.press("m");
    await p.fill("#place", query);
    await p.press("#place", "Enter");
    if (name === "paris") {
      const first = p.locator("#places button").first();
      await first.waitFor({ timeout: 15000 });
      console.log(await first.innerText());
      await shot("search");
      await first.click();
    }
    await p.waitForURL(name === "paris" ? /at=48\./ : /at=35\./);
    await ready();
    console.log(name, await stream.evaluate((e) => ({ ...e.dataset, keys: 0 })));
    assert.equal(await stream.getAttribute("data-source"), "map");
    await shot(name);
  }
  await p.keyboard.down("w");
  await p.waitForTimeout(3000);
  await p.keyboard.up("w");
  console.log("speed after driving", await p.locator("#speed").innerText());
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
