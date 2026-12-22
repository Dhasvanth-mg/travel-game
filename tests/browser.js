// Which browser the tests drive: the installed Google Chrome, or on a Mac without
// it another installed Chromium browser. BROWSER_PATH overrides both.
import fs from "node:fs";

const mac = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];

export function installedBrowser() {
  const found =
    process.env.BROWSER_PATH ??
    (process.platform === "darwin" ? mac.find((p) => fs.existsSync(p)) : undefined);
  return found ? { executablePath: found } : { channel: "chrome" };
}
