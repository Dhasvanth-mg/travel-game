import { build } from "esbuild";
import fs from "node:fs";
fs.mkdirSync("dist", { recursive: true });
const worker = await build({
  entryPoints: ["src/world.js"],
  bundle: true,
  minify: true,
  write: false,
});
const imagery = Object.fromEntries(
  fs
    .readdirSync("data/imagery")
    .filter((f) => f.endsWith(".jpg"))
    .map((file) => [
      file.slice(0, -4),
      fs.readFileSync("data/imagery/" + file).toString("base64"),
    ]),
);
await build({
  define: {
    STREET_IMAGES: JSON.stringify(
      Object.fromEntries(
        fs
          .readdirSync("data/street")
          .filter((f) => f.endsWith(".jpg"))
          .map((f) => [
            f.slice(0, -4),
            "data:image/jpeg;base64," +
              fs.readFileSync("data/street/" + f).toString("base64"),
          ]),
      ),
    ),
    SIREN_AUDIO: JSON.stringify(fs.readFileSync("data/patrol.wav").toString("base64")),
    PHOTO_TILES: JSON.stringify(imagery),
    // Loaders resolve asset URLs against this; their real paths are set in code.
    "import.meta.url": JSON.stringify("https://www.gstatic.com/"),
    TILE_SOURCE: JSON.stringify(worker.outputFiles[0].text),
  },
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  outfile: "dist/game.js",
});
for (const file of ["index.html", "THIRD_PARTY_LICENSES.md"])
  fs.copyFileSync(file, "dist/" + file);
fs.copyFileSync("data/downtown.json", "dist/downtown.json");

fs.copyFileSync("index.html", "dist/live.html");
