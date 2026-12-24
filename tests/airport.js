import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { local, at, length, fieldHeight } from "../src/airfield.js";
import { installedBrowser } from "./browser.js";
const profile = fieldHeight(() => -10);
for (let i = 0; i < length; i += 10) {
  assert(Math.abs(profile(...at(i, 0)) - profile(...at(i + 10, 0))) < 0.061);
  assert.equal(
    profile(...at(i, 0)).toFixed(2),
    profile(...at(i, 20)).toFixed(2),
  );
}
const online = process.argv.includes("--online");
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    offline: !online,
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "warning" && !m.text().includes("WebGL"))
      console.log(m.text().slice(0, 110));
  });
  await p.addInitScript(() => {
    localStorage.traffic = "off";
    window.requestAnimationFrame = (f) => (window.step = f);
  });
  async function run(n) {
    await p.evaluate((n) => {
      window.t ??= performance.now();
      while (n--) window.step((window.t += 110));
    }, n);
  }
  const ready = async () => {
    await p.waitForSelector('#stream[data-ready="true"]', { timeout: 60000 });
    await run(5);
    await p.waitForTimeout(1150);
    await run(2);
    console.log(
      await p.innerText("#street"),
      await p.getAttribute("#plan", "data-strips"),
    );
  };
  const shot = (name) => p.screenshot({ path: "dist/" + name + ".png" });
  const key = (k) => p.keyboard.press(k);
  if (online) {
    await p.goto(
      pathToFileURL("dist/live.html").href + "?at=40.850796,-77.849847",
    );
    await ready();
    await shot("terminal-live");
    assert.equal(await p.innerText("#street"), "Apron Terminal");
    await p.goto(
      pathToFileURL("dist/live.html").href + "?at=33.9477,-118.4254",
    );
    await ready();
    await shot("airport-global");
    assert(Number(await p.getAttribute("#plan", "data-strips")) > 0);
    assert.match(await p.innerText("#street"), /Runway 06R/);
  } else {
    await p.goto(pathToFileURL("dist/index.html").href);
    await ready();
    const jump = async (label) => {
      await key("m");
      await run(1);
      await p.getByRole("button", { name: label, exact: true }).click();
      await p.waitForURL("**/*at=*");
      await ready();
    };
    await jump("SCE Airport");
    assert.equal(await p.innerText("#street"), "Apron Terminal");
    await shot("terminal");
    await key("m");
    await run(2);
    await p.click('[data-layer="streets"]');
    await run(2);
    await shot("airport-map");
    await key("Escape");
    await run(1);
    await key("4");
    await run(3);
    await shot("airside");
    await jump("Runway 06");
    assert.equal(await p.innerText("#street"), "Runway 06/24");
    await shot("runway");
    await key("t");
    await run(3);
    await shot("runway-lights");
    await p.keyboard.down("w");
    for (let i = 0; i < 10; i++) {
      await run(10);
      await p.waitForSelector("#stream[data-ready=true]");
    }
    await p.keyboard.up("w");
    await key("k");
    const { car } = await p.evaluate(() => JSON.parse(localStorage.district1));
    const [d, v] = local(car.position.x, car.position.z);
    console.log("Runway drive", d, v, car.position.y);
    assert(d > 180 && Math.abs(v) < 3);
    assert(
      Math.abs(car.position.y - profile(car.position.x, car.position.z) - 0.7) <
        0.35,
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
