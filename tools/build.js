import { build } from "esbuild";
import fs from "node:fs";
fs.mkdirSync("dist", { recursive: true });
await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  outfile: "dist/game.js",
});
for (const file of ["index.html", "THIRD_PARTY_LICENSES.md"])
  fs.copyFileSync(file, "dist/" + file);
fs.copyFileSync("data/downtown.json", "dist/downtown.json");
