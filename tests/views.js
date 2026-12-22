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
    viewport: { width: 1366, height: 768 },
  });
  const errors = [];
  p.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    console.log(m.text().slice(0, 240));
  });
  await p.goto(pathToFileURL("dist/index.html").href);
  await p.waitForSelector("#stream[data-ready=true]", { timeout: 12000 });
  const shot = async (name) => {
    await p.waitForTimeout(530);
    await p.screenshot({ path: "dist/" + name + ".png" });
  };
  const press = (k) => p.keyboard.press(k);
  await shot("chase");
  await p.mouse.move(530, 375);
  await p.mouse.down();
  await p.mouse.move(695, 364, { steps: 3 });
  await p.mouse.up();
  await p.mouse.wheel(0, -400);
  await shot("quarter");
  await press("c");
  await shot("hood");
  await press("k");
  const saved = () => p.evaluate(() => JSON.parse(localStorage.district1));
  assert.equal((await saved()).view.mode, 1);
  await press("r");
  await press("l");
  await press("k");
  assert.equal((await saved()).view.mode, 1);
  await press("r");
  await press("t");
  await shot("evening");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
