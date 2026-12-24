import * as T from "three";
import { surfaces } from "./stadium-textures.js";

// One shared atlas per finish. Neighboring walls can begin on different bays and floors.
const finishes = [
  ["#a45d43", "#643f31", "#eddbc2", "#365063"],
  ["#d8c6a6", "#a99a80", "#5b5041", "#324858"],
  ["#7e4537", "#503932", "#dcc6a9", "#294758"],
  ["#d2d0c4", "#bcb9aa", "#344352", "#477182"],
  ["#5d7f93", "#42606f", "#cfd8dc", "#5f8ca6"],
  ["#eae8df", "#d9d6ca", "#484e53", "#486170"],
  ["#b9a58a", "#a38f74", "#6a5a48", "#2f4452"],
];
const paneWidths = [121, 141, 106, 221, 245, 108, 184];
const columns = 6,
  rows = 5,
  bay = 128;
const textures = new Map();
const glows = new Map();

function atlas() {
  const canvas = document.createElement("canvas");
  canvas.width = columns * bay;
  canvas.height = rows * bay;
  return canvas;
}
function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
function wall(ctx, variant) {
  const [tone, joint] = finishes[variant];
  const brick = variant === 0 || variant === 2;
  const course = brick ? 8 : 32,
    width = brick ? 24 : 96;
  rect(ctx, joint, 0, 0, columns * 256, rows * 256);
  for (let y = 0; y < rows * 256; y += course)
    for (
      let x = (((y / course) % 2) * -width) / 2;
      x < columns * 256;
      x += width
    ) {
      rect(ctx, tone, x, y, width - 1, course - 1);
      rect(
        ctx,
        "rgba(42,25,16," + (0.05 + 0.05 * Math.sin(x * 21.9 + y * 31)) + ")",
        x,
        y,
        width - 1,
        course - 1,
      );
    }
}

// Draw the emissive mask from exactly the same dimensions as the day texture.
// Frames, blinds and balcony rails should never turn into glowing rectangles.
function windows(canvas, variant, night) {
  const ctx = canvas.getContext("2d");
  ctx.scale(bay / 256, bay / 256);
  if (night) rect(ctx, "#000", 0, 0, columns * 256, rows * 256);
  else wall(ctx, variant);
  const draw = (...args) => rect(ctx, ...args);
  const [, , frame, pane] = finishes[variant];
  const curtain = variant === 4,
    ribbon = variant === 3 || variant === 6;
  for (let j = 0; j < columns * rows; j++) {
    const row = Math.floor(j / columns),
      col = j % columns;
    const seed = Math.floor(
      Math.abs(Math.sin((j + 7) * (variant + 4) * 183.27) * 65535),
    );
    const lit = seed % 7 < (curtain ? 2 : 3);
    if (night && !lit) continue;
    ctx.save();
    ctx.translate(col * 256, row * 256);
    const w = paneWidths[variant],
      x = (256 - w) / 2;
    const y = curtain ? 5 : ribbon ? 18 : 43;
    const h = curtain ? 235 : ribbon ? 159 : 151;
    const bottom = y + h;
    if (!night) {
      if (curtain || ribbon) {
        draw(curtain ? "#47667a" : "#252a30", 0, y - 6, 256, h + 10);
        draw(curtain ? "#90a3ad" : "#d0d1ce", 0, bottom + 7, 256, 6);
        draw("#181b2140", 0, bottom + 13, 256, 8);
      } else {
        // Projecting lintel and sill with contact shadows in the masonry.
        draw("#151c245b", x + 3, y + 7, w + 8, h + 11);
        draw("#373127", x - 6, y - 5, w + 12, h + 10);
        draw(variant === 2 ? "#b18062" : "#d9c9b2", x - 10, y - 13, w + 20, 8);
        draw("#25232052", x - 11, bottom + 3, w + 22, 13);
        draw("#cfc1ad", x - 10, bottom, w + 20, 7);
        draw("#ece3d5", x - 10, bottom, w + 20, 2);
      }
      draw(frame, x, y, w, h);
    }
    const left = x + 5,
      top = y + 5,
      width = w - 10,
      height = h - 10;
    const glass = ctx.createLinearGradient(0, top, 0, top + height);
    if (night) {
      glass.addColorStop(0, seed % 3 ? "#ffe4a5" : "#f0e8d4");
      glass.addColorStop(0.7, seed % 3 ? "#c98442" : "#a09483");
      glass.addColorStop(1, "#714b33");
    } else {
      glass.addColorStop(0, curtain ? "#a2c1d0" : "#7b96a6");
      glass.addColorStop(0.47, pane);
      glass.addColorStop(1, curtain ? "#375568" : "#192833");
    }
    draw(glass, left, top, width, height);
    // A reflected roof line in the lower part of the glass.
    for (let section = 0; section < 4; section++) {
      const rise = Math.round(
        height * (0.16 + ((seed >> (section * 3)) % 7) * 0.036),
      );
      draw(
        night ? "#4527184c" : "#0c202943",
        left + (section * width) / 4,
        top + height - rise,
        width / 4,
        rise,
      );
    }
    if (!night) {
      draw(
        "rgba(19,24,31," + (seed % 5) * 0.062 + ")",
        left,
        top,
        width,
        height,
      );
      draw("#09182466", left, top, width, 8);
      draw("#09182445", left, top + 8, 5, height - 8);
    }
    if (seed % 4 === 0) {
      const shade = Math.floor(height * (0.15 + ((seed >> 5) % 10) * 0.055));
      draw(
        night ? "#613e26" : seed % 8 ? "#bac3bcdc" : "#bbab94e0",
        left,
        top,
        width,
        shade,
      );
      for (let i = 5; i < shade; i += 7)
        draw("#17141245", left, top + i, width, 2);
    } else if (!curtain && !ribbon && seed % 5 === 1) {
      for (const a of [left, left + width * 0.78]) {
        draw(night ? "#774824" : "#dbd6bbab", a, top, width * 0.22, height);
        for (let i = 5; i < width * 0.22; i += 8)
          draw("#32292036", a + i, top, 3, height);
      }
    }
    const metal = night ? "#000" : frame;
    const panes = variant === 2 || variant === 6 ? 3 : 2;
    for (let i = 1; i < panes; i++)
      draw(metal, left + (width * i) / panes - 2, y, 4, h);
    if (!curtain || row % 2 === 0)
      draw(metal, x, top + height * (variant === 0 ? 0.48 : 0.29), w, 5);
    if (variant === 2) draw(metal, x, top + height * 0.65, w, 4);
    if (variant === 5 && (col === 2 || col === 3)) {
      const iron = night ? "#000" : "#333938";
      for (let i = x - 9; i < x + w + 12; i += 12)
        draw(iron, i, bottom - 51, 3, 51);
      draw(iron, x - 10, bottom - 54, w + 20, 5);
      draw(iron, x - 10, bottom - 8, w + 20, 3);
    }
    ctx.restore();
  }
}

export function windowGlow(key) {
  if (key.startsWith("airport:")) return facadeTexture(key);
  if (key === "shopfront") return facadeTexture("shopglow");
  if (key.startsWith("glazing")) return facadeTexture("glazinglit" + key.at(-1));
  if (!key.startsWith("facade")) return null;
  if (glows.has(key)) return glows.get(key);
  const canvas = atlas();
  windows(canvas, Number(key.at(-1)), true);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  glows.set(key, map);
  return map;
}
export function facadeTexture(key) {
  if (textures.has(key)) return textures.get(key);
  if (key in surfaces) {
    const map = surfaces[key]();
    textures.set(key, map);
    return map;
  }
  if (key.startsWith("airport:")) {
    const c = document.createElement("canvas"),
      terminal = key === "airport:SCE";
    c.width = terminal ? 2048 : 192;
    c.height = 192;
    const ctx = c.getContext("2d");
    ctx.fillStyle = terminal ? "#1b3851" : "#ffbe37";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = terminal ? "#f6f9fd" : "#172738";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = terminal ? "700 108px Arial" : "bold 154px Arial";
    ctx.fillText(
      terminal ? "STATE COLLEGE REGIONAL AIRPORT" : key.split(":")[1],
      c.width / 2,
      103,
      c.width - 20,
    );
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    textures.set(key, map);
    return map;
  }
  if (key.startsWith("photo:")) {
    const map = new T.TextureLoader().load(STREET_IMAGES[key.split(":")[1]]);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    textures.set(key, map);
    return map;
  }
  const canvas = atlas();
  const ctx = canvas.getContext("2d");
  function rect(color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  if (key.startsWith("facade")) windows(canvas, Number(key.at(-1)), false);
  if (key === "campus") {
    ctx.scale(0.5, 0.5);
    rect("#585852", 0, 0, columns * 256, rows * 256);
    for (let j = 0; j < 16; j++)
      for (let row = 0; row < rows; row++) {
        const x = j * 96,
          y = row * 256;
        rect("#b9b6a8", x + 2, y + 2, 92, 248);
        const glass = ctx.createLinearGradient(0, y, 0, y + 137);
        glass.addColorStop(0, "#7b919e");
        glass.addColorStop(1, j % 3 ? "#33444b" : "#45555b");
        rect(glass, x + 4, y + 6, 88, 131);
        rect("#d6d6c5", x + 3, y + 66, 90, 4);
        rect("#97968b", x + 4, y + 142, 88, 103);
      }
  }
  if (key === "stone") {
    canvas.height = 512;
    rect("#5b544e", 0, 0, 768, 512);
    for (let y = 0; y < 512; y += 32)
      for (let x = 0; x < 768; x += 64) {
        rect(
          ["#bdb2a2", "#988d7d", "#9b948b", "#ada296"][
            Math.floor(2 + 1.99 * Math.sin(x * 2 + y * 3))
          ],
          x,
          y,
          62,
          30,
        );
      }
  }
  if (key.startsWith("sign:")) {
    canvas.height = 88;
    rect("#272725", 0, 0, 768, 88);
    ctx.fillStyle = "#f8ecd6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 54px Georgia";
    ctx.fillText(key.slice(5), 384, 45);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  textures.set(key, map);
  return map;
}

// Keep windows upright on angled streets and assign complete bays to each wall.
export const wallUV = {
  generateTopUV() {
    return Array.from({ length: 3 }, () => new T.Vector2(0.01, 0.01));
  },
  generateSideWallUV(_, points, a, b, c) {
    const length = Math.hypot(
      points[a * 3] - points[b * 3],
      points[a * 3 + 1] - points[b * 3 + 1],
    );
    const h = points[c * 3 + 2] - points[a * 3 + 2];
    const phase = Math.abs(
      Math.round(points[a * 3] * 29 + points[a * 3 + 1] * 57),
    );
    const left = (phase % columns) / columns;
    const right =
      left +
      (length < 1.4 ? 0.002 : Math.max(1, Math.round(length / 3.35)) / columns);
    const top = 1 - (Math.floor(phase / columns) % rows) / rows;
    const bottom = top - h / (rows * 3.2);
    return [
      new T.Vector2(left, bottom),
      new T.Vector2(right, bottom),
      new T.Vector2(right, top),
      new T.Vector2(left, top),
    ];
  },
};
