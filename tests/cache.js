import { chromium } from "playwright";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { installedBrowser } from "./browser.js";
const dir = await mkdtemp(join(tmpdir(), "travel-cache-"));
async function visit(online, empty = false) {
  const context = await chromium.launchPersistentContext(dir, {
    ...installedBrowser(),
    offline: !online,
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = context.pages()[0];
    const requests = [];
    context.on("request", (r) => {
      if (r.url().startsWith("http")) requests.push(r.url());
    });
    p.on("console", (m) => console.log(m.text().slice(0, 120)));
    p.on("pageerror", (e) => console.error(e));
    await p.addInitScript(() => (localStorage.traffic = "off"));
    await p.goto(
      pathToFileURL("dist/" + (online ? "live" : "index") + ".html").href,
    );
    const ready = () => p.waitForSelector('#stream[data-ready="true"]');
    await ready();
    if (online) {
      await p.keyboard.press("k");
      await p.evaluate(() => {
        const s = JSON.parse(localStorage.district1);
        s.car.position = { x: -81, y: 1, z: -1220 };
        s.car.clearance = 0.85;
        localStorage.district1 = JSON.stringify(s);
      });
      await p.keyboard.press("l");
    } else {
      await p.click("#resume");
    }
    await p.waitForFunction(() =>
      document
        .querySelector("#stream")
        .dataset.keys.split(";")
        .includes("-1,-13"),
    );
    await ready();
    if (!empty)
      await p.waitForSelector('#stream[data-imagery="aerial"]', {
        timeout: 22000,
      });
    const stats = await p
      .locator("#stream")
      .evaluate((e) => ({ ...e.dataset }));
    console.log({
      online,
      requests: requests.length,
      source: stats.source,
      relief: stats.relief,
      imagery: stats.imagery,
      features: stats.features,
    });
    if (online) {
      await p.keyboard.press("k");
      await p.waitForFunction(async () => {
        const db = await new Promise((resolve) => {
          const r = indexedDB.open("travel-game-session");
          r.onsuccess = () => resolve(r.result);
        });
        const saved = await new Promise((resolve) => {
          const r = db.transaction("saves").objectStore("saves").get("last");
          r.onsuccess = () => resolve(r.result);
        });
        db.close();
        return saved && JSON.parse(saved).car.position.z < -1200;
      });
    }
    if (empty) {
      assert.equal(stats.relief, "Generated");
      assert.equal(stats.source, "procedural");
      assert.equal(requests.length, 0);
      return;
    }
    assert.equal(stats.source, "map");
    assert.equal(stats.relief, "Mapzen");
    if (!online) {
      assert.equal(requests.length, 0);
      await p.keyboard.press("Escape");
      await p.waitForSelector("#clear:enabled");
      const saved = await p.evaluate(() => localStorage.district1);
      p.once("dialog", (d) => d.dismiss());
      await p.click("#clear");
      assert(Number(await p.getAttribute("#usage", "data-count")) > 0);
      p.once("dialog", (d) => d.accept());
      await p.click("#clear");
      await p.waitForSelector('#usage[data-count="0"]');
      assert.equal(await p.evaluate(() => localStorage.district1), saved);
    }
    return stats.features;
  } finally {
    await context.close();
  }
}
try {
  const live = await visit(true);
  assert.equal(await visit(false), live);
  await visit(false, true);
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
}
