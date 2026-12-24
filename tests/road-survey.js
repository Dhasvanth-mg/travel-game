// Optional live check. Sample the triangles under mapped road centre lines.
import { chromium } from "playwright";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { installedBrowser } from "./browser.js";
const scenes = [
  ["Paris", 48.85837, 2.29448],
  ["Tokyo", 35.6595, 139.7005],
  ["Pittsburgh", 40.4387, -80.009],
  ["San Francisco", 37.8019, -122.4188],
];
const result = await build({
  stdin: {
    contents: `
    export {streets} from "./src/geography.js";
    export {relief,matchEdges} from "./src/relief.js";
    export {setOrigin} from "./src/projection.js";
    export {elevate} from "./src/profile.js";
    export * from "./src/terrain.js";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  globalName: "game",
});
const browser = await chromium.launch(installedBrowser());
try {
  for (const [city, lat, lon] of scenes) {
    const page = await browser.newPage();
    await page.addScriptTag({ content: result.outputFiles[0].text });
    const stats = await page.evaluate(
      async ([lat, lon]) => {
        const { streets, relief, elevate, setOrigin, ground, divisions } = game;
        setOrigin(lat, lon);
        const [geo, dem] = await Promise.all([
          streets(-50, -50, true, 420),
          relief(-50, -50, true),
        ]);
        if (!geo || !dem) throw new Error("No live terrain or roads");
        const start = performance.now();
        const { roads, terrain } = elevate(geo.around, dem);
        const tiles = new Map();
        function surface(x, z) {
          const u = Math.floor(x / 100) * 100,
            v = Math.floor(z / 100) * 100;
          const key = u + "," + v;
          if (!tiles.has(key))
            tiles.set(
              key,
              ground(u, v, terrain, divisions).attributes.position,
            );
          const grid = tiles.get(key),
            stride = Math.sqrt(grid.count);
          const a = ((x - u) * (stride - 1)) / 100,
            b = ((z - v) * (stride - 1)) / 100;
          const i = Math.min(stride - 2, Math.floor(a)),
            j = Math.min(stride - 2, Math.floor(b));
          const k = j * stride + i,
            r = a - i,
            s = b - j;
          return (
            grid.getY(k) * (1 - Math.max(r, s)) +
            Math.min(r, s) * grid.getY(k + stride + 1) +
            Math.abs(r - s) * grid.getY(k + (r > s ? 1 : stride))
          );
        }
        let metres = 0,
          steep = 0,
          extreme = 0,
          peak = 0,
          peakDesign = 0,
          miss = 0,
          deck = 0,
          worst;
        const joins = new Map();
        for (const [a, b, name, , p] of roads) {
          if (Math.max(...[...a, ...b].map(Math.abs)) > 250) continue;
          const dx = b[0] - a[0],
            dz = b[1] - a[1],
            d = Math.hypot(dx, dz),
            steps = Math.ceil(d / 2);
          const design = Math.abs(p.h[1] - p.h[0]) / d;
          peakDesign = Math.max(peakDesign, design);
          let last;
          for (let i = 0; i <= steps; i++) {
            const t = i / steps,
              x = a[0] + t * dx,
              z = a[1] + t * dz;
            const h = p.h[0] + t * (p.h[1] - p.h[0]);
            const y = p.deck ? Math.max(surface(x, z), h) : surface(x, z);
            if (i === 0 || i === steps) {
              const key = (i === 0 ? a : b).join(",");
              if (!joins.has(key)) joins.set(key, []);
              joins
                .get(key)
                .push([
                  Math.atan2(dz, dx) + (i === 0 ? 0 : Math.PI),
                  p.kind,
                  name,
                ]);
            }
            if (i > 0) {
              const g = (Math.abs(y - last) * steps) / d;
              if (g > peak) {
                peak = g;
                worst = [
                  name,
                  ...[x, z, h, y].map((n) => +n.toFixed(2)),
                  p.kind,
                  p.deck,
                ];
              }
              if (g > 0.15) steep += d / steps;
              if (g > 0.25) extreme += d / steps;
              if (Math.abs(y - h) > 0.5) miss += d / steps;
            }
            last = y;
          }
          metres += d;
          if (p.deck) deck += d;
        }
        const kinks = [...joins.values()].filter(
          (s) =>
            s.length === 2 &&
            s[0][1] === s[1][1] &&
            s[0][2] === s[1][2] &&
            Math.cos(s[0][0] - s[1][0]) > -Math.cos(Math.PI / 6),
        ).length;
        const ms = Math.round(performance.now() - start);
        // Independently solve adjacent 100 m tiles with the same rolling
        // neighbourhood and edge anchors used by the streaming worker.
        let raw = 0,
          seam = 0,
          span = 0,
          overlaps = 0;
        const heights = new Map(),
          ends = new Map();
        for (const x of [-100, 0])
          for (const z of [-100, 0]) {
            const [streetsHere, demHere] = await Promise.all([
              streets(x, z, true, 420),
              relief(x, z, true),
            ]);
            const local = elevate(streetsHere.around, demHere);
            const anchors = [];
            for (let i = 0; i <= divisions; i++)
              for (let j = 0; j <= divisions; j++) {
                if (i * j !== 0 && i !== divisions && j !== divisions) continue;
                const u = x + (i * 100) / divisions,
                  v = z + (j * 100) / divisions;
                const old = heights.get(u + "," + v);
                if (old !== undefined) {
                  raw = Math.max(raw, Math.abs(old - local.terrain(u, v)));
                  anchors.push([u, v, old]);
                }
              }
            const fixed = game.matchEdges(local.terrain, anchors);
            const grid = ground(x, z, fixed, divisions).attributes.position;
            for (let k = 0; k < grid.count; k++) {
              const u = x + grid.getX(k),
                v = z + grid.getZ(k);
              if (u !== 0 && v !== 0) continue;
              const key = u + "," + v;
              const old = heights.get(key);
              if (old !== undefined)
                seam = Math.max(seam, Math.abs(old - grid.getY(k)));
              heights.set(key, grid.getY(k));
            }
            for (const [a, b, , , p] of local.roads) {
              const u = (a[0] + b[0]) / 2,
                v = (a[1] + b[1]) / 2;
              if (u < x || u >= x + 100 || v < z || v >= z + 100) continue;
              for (const [i, position] of [a, b].entries()) {
                const key = position.map((k) => k.toFixed(4)).join(",");
                const old = ends.get(key);
                if (old && old.tile !== grid && (old.deck || p.deck)) {
                  overlaps++;
                  span = Math.max(span, Math.abs(old.h - p.h[i]));
                }
                ends.set(key, { tile: grid, h: p.h[i], deck: p.deck });
              }
            }
          }
        return {
          metres: Math.round(metres),
          deck: Math.round(deck),
          steep: Math.round(steep),
          extreme: Math.round(extreme),
          miss: Math.round(miss),
          peak: +peak.toFixed(3),
          peakDesign: +peakDesign.toFixed(3),
          kinks,
          worst,
          ms,
          raw: +raw.toFixed(3),
          seam,
          span: +span.toFixed(3),
          overlaps,
        };
      },
      [lat, lon],
    );
    console.log(city, JSON.stringify(stats));
    assert(stats.metres > 1000 && Number.isFinite(stats.peakDesign));
    assert(
      stats.peakDesign <= 0.14501 && stats.extreme < 0.01 * stats.metres,
      "road grade regression in " + city,
    );
    assert(
      stats.seam < 0.001 && stats.span < 0.2,
      "independent tiles disagree in " + city,
    );
    await page.close();
  }
} finally {
  await browser.close();
}
