import * as T from "three";
import { surfaces } from "./stadium-textures.js";

// One reusable wall texture per finish. Each repeat covers three bays and two floors.
const finishes = [
  ["#a45d43", "#643f31", "#eddbc2", "#365063"],
  ["#d8c6a6", "#a99a80", "#5b5041", "#324858"],
  ["#7e4537", "#503932", "#dcc6a9", "#294758"],
  ["#d2d0c4", "#bcb9aa", "#344352", "#477182"],
  ["#5d7f93", "#42606f", "#cfd8dc", "#5f8ca6"],
  ["#e4e1d8", "#c9c5ba", "#ffffff", "#33495a"],
  ["#b9a58a", "#a38f74", "#6a5a48", "#2f4452"],
];
const paneWidths = [124, 142, 106, 210, 236, 86, 188];
const textures = new Map();
const glows = new Map();
// A matching mask of lamp-lit windows for the generated facades.
export function windowGlow(key) {
  if (key === "shopfront") return facadeTexture("shopglow");
  if (!key.startsWith("facade")) return null;
  if (glows.has(key)) return glows.get(key);
  const variant = Number(key.at(-1));
  const width = paneWidths[variant];
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, 768, 512);
  for (let row = 0; row < 2; row++)
    for (let j = 0; j < 3; j++) {
      if ((row * 3 + j * 2 + variant) % 5 > 1) continue;
      ctx.fillStyle = (row + j) % 2 ? "#ffcf82" : "#e8a95c";
      ctx.fillRect(j * 256 + (256 - width) / 2 + 5, row * 256 + 54, width - 10, 132);
    }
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
  if (key.startsWith("photo:")) {
    const map = new T.TextureLoader().load(STREET_IMAGES[key.split(":")[1]]);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    textures.set(key, map);
    return map;
  }
  const variant =
    key === "campus"
      ? 3
      : key === "stone" || key.startsWith("sign:")
        ? 1
        : Number(key.at(-1));
  const [wall, joint, frame, pane] = finishes[variant];
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  function rect(color, x, y, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  rect(joint, 0, 0, 768, 512);
  const brick = variant === 0 || variant === 2;
  const course = brick ? 8 : 32;
  for (let y = 0; y < 512; y += course) {
    const w = brick ? 22 : 96;
    for (let x = (((y / course) % 2) * -w) / 2; x < 768; x += w) {
      rect(wall, x, y, w - 1, course - 1);
      rect(
        "rgba(33,14,5," +
          0.09 * (0.5 + 0.5 * Math.sin(x * 21.9 + y * 31)) +
          ")",
        x,
        y,
        w - 1,
        course - 1,
      );
    }
  }
  for (let row = 0; row < 2; row++) {
    const y = row * 256;
    for (let j = 0; j < 3; j++) {
      const width = paneWidths[variant];
      const x = j * 256 + (256 - width) / 2;
      rect("#181c2144", x + 3, y + 51, width, 151);
      rect(frame, x - 5, y + 43, width + 10, 153);
      rect("#202729", x, y + 48, width, 144);
      rect(pane, x + 5, y + 54, width - 10, 132);
      rect("#152e4355", x + 5, y + 148, width - 10, 38);
      ctx.fillStyle = "#d6e8f124";
      ctx.beginPath();
      ctx.moveTo(x + 5, y + 55);
      ctx.lineTo(x + width - 5, y + 55);
      ctx.lineTo(x + 5, y + 128);
      ctx.fill();
      if ((row + j + variant) % 3 === 0)
        rect("#c9c7baba", x + 5, y + 54, width - 10, 36 + row * 14);
      rect(frame, x + width / 2 - 2, y + 49, 4, 139);
      rect(frame, x, y + 92, width, 5);
      rect("#2c211950", x - 10, y + 192, width + 20, 12);
      rect("#dfd2bd", x - 10, y + 189, width + 20, 7);
      rect("#2c211940", x - 7, y + 39, width + 14, 10);
      rect(frame, x - 9, y + 34, width + 18, 7);
    }
  }
  if (key === "campus") {
    rect("#585852", 0, 0, 768, 512);
    for (let j = 0; j < 8; j++)
      for (let row = 0; row < 2; row++) {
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
    const width =
      length < 1.4 ? 0.02 : Math.max(1, Math.round(length / 3.35)) / 3;
    const top = 1,
      bottom = top - h / 6.4;
    return [
      new T.Vector2(0, bottom),
      new T.Vector2(width, bottom),
      new T.Vector2(width, top),
      new T.Vector2(0, top),
    ];
  },
};
