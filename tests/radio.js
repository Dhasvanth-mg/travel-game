import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import os from "node:os";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { playlist, signal } from "../src/radio.js";
import { coords } from "../src/projection.js";
import { installedBrowser } from "./browser.js";

const origin = coords(32, 48);
assert.equal(signal(origin, 0, 0, 600000), 1);
assert.equal(signal(origin, 1, 32, 48), 1);
assert(Math.abs(signal(origin, 1, 32, 923) - 0.5) < 1e-6);
assert.equal(signal(origin, 1, 32, 1100), 0);
const song = { name: "Song.WAV" };
const imported = await playlist([
  song,
  {
    name: "a.m3u",
    text: async () =>
      "#EXTM3U\r\nMusic\\song.wav\r\nhttps://example.invalid/absent.wav",
  },
]);
assert.deepEqual(imported, { music: [song], missing: 1 });
execFileSync(process.platform === "win32" ? "python" : "python3", ["tests/tone.py"]);
const tone = readFileSync(os.tmpdir() + "/travel-tone.wav");
const browser = await chromium.launch({
  ...installedBrowser(),
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const p = await browser.newPage({
    offline: true,
    viewport: { width: 1240, height: 820 },
  });
  const errors = [];
  p.on("console", (m) => console.log(m.text().slice(0, 190)));
  p.on("pageerror", (e) => console.error(e));
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().startsWith("http")) errors.push(r.url());
  });
  await p.addInitScript(() => {
    const BrowserAudio = window.Audio;
    window.Audio = class extends BrowserAudio {
      constructor() {
        super();
        window.player = this;
      }
    };
  });
  const menu = async () => {
    await p.waitForSelector('#stream[data-ready="true"]', { timeout: 30000 });
    await p.keyboard.press("Escape");
    await p.waitForSelector("#menu[open]");
    await p.waitForSelector('#stationPresets[data-ready="true"]');
  };
  await p.goto(pathToFileURL("dist/index.html").href);
  await menu();
  assert((await p.locator("#presets button").count()) > 1);
  await p.setInputFiles("#tracks", [
    { name: "First.wav", mimeType: "audio/wav", buffer: tone },
    { name: "Second.wav", mimeType: "audio/wav", buffer: tone },
    {
      name: "mix.m3u",
      mimeType: "audio/x-mpegurl",
      buffer: Buffer.from("#EXTM3U\nSecond.wav\nFirst.wav"),
    },
  ]);
  await p.waitForFunction(() => window.player?.currentTime > 0);
  assert.equal(await p.innerText("#radio"), "Second.wav");
  await p.click("#nextSong");
  assert.equal(await p.innerText("#radio"), "First.wav");
  await p.check("#shuffle");
  await p.fill("#stationName", "Mountain FM");
  await p.selectOption("#stationRange", "1");
  await p.click("#storeStation");
  await p.waitForFunction(
    () => !document.getElementById("storeStation").disabled,
  );
  console.log(
    await p.locator("#radioNote").innerText(),
    await p.inputValue("#stationName"),
  );
  assert.match(await p.locator("#radioNote").innerText(), /Saved/);
  await p.screenshot({ path: "dist/radio.png" });
  await p.reload();
  await menu();
  await p.waitForFunction(
    () => document.querySelector("#stationPresets").length === 2,
  );
  await p.selectOption("#stationPresets", { index: 1 });
  await p.waitForFunction(() => window.player?.currentTime > 0);
  assert(await p.isChecked("#shuffle"));
  assert.equal(await p.inputValue("#stationRange"), "1");
  await p.fill("#musicVolume", "0.22");
  assert.equal(await p.evaluate(() => window.player.volume), 0.22);
  await p.click("#continue");
  await p.keyboard.press("p");
  assert(await p.evaluate(() => window.player.paused));
  await p.keyboard.press("]");
  await p.waitForFunction(
    () => window.player.currentTime > 0 && !window.player.paused,
  );
  await p.keyboard.press("Escape");
  await p.click("#removeStation");
  await p.waitForFunction(
    () => document.querySelector("#stationPresets").length === 1,
  );
  await p.reload();
  await menu();
  await p.waitForFunction(
    () => document.querySelector("#stationPresets").length === 1,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Local file order, playback, shuffle, save, reload, presets, distance fade, volume and removal passed",
  );
} finally {
  await browser.close();
}
