import { build } from "esbuild";
import fs from "node:fs";
fs.mkdirSync("dist", { recursive: true });
const worker = await build({
  entryPoints: ["src/world.js"],
  bundle: true,
  minify: true,
  write: false,
});
await build({
  define: { TILE_SOURCE: JSON.stringify(worker.outputFiles[0].text) },
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  outfile: "dist/game.js",
});
for (const file of ["index.html", "THIRD_PARTY_LICENSES.md"])
  fs.copyFileSync(file, "dist/" + file);
fs.copyFileSync("data/downtown.json", "dist/downtown.json");

fs.copyFileSync("index.html", "dist/live.html");
