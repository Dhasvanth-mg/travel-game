import { chromium } from "playwright";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(tmpdir(), "travel-cache-"));
async function visit(online) {
  const context = await chromium.launchPersistentContext(dir, {
    channel: "chrome",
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
    await p.goto(
      pathToFileURL("dist/" + (online ? "live" : "index") + ".html").href,
    );
    const ready = () => p.waitForSelector('#stream[data-ready="true"]');
    await ready();
    await p.keyboard.press("k");
    await p.evaluate(() => {
      const s = JSON.parse(localStorage.district1);
      s.car.position = { x: 81, y: 1, z: -1220 };
      s.car.clearance = 0.85;
      localStorage.district1 = JSON.stringify(s);
    });
    await p.keyboard.press("l");
    await p.waitForFunction(() =>
      document
        .querySelector("#stream")
        .dataset.keys.split(";")
        .includes("0,-13"),
    );
    await ready();
    const stats = await p
      .locator("#stream")
      .evaluate((e) => ({ ...e.dataset }));
    console.log({
      online,
      requests: requests.length,
      source: stats.source,
      relief: stats.relief,
      features: stats.features,
    });
    assert.equal(stats.source, "map");
    assert.equal(stats.relief, "Mapzen");
    if (!online) assert.equal(requests.length, 0);
    return stats.features;
  } finally {
    await context.close();
  }
}
try {
  const live = await visit(true);
  assert.equal(await visit(false), live);
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 3 });
}
