import * as T from "three";

function texture(width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}
const fill = (ctx, color, x, y, w, h) => {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
};

// Four bays of street frontage, 18 m long, and the light inside them.
function frontage(ctx, lit) {
  const signs = ["#8c2f25", "#1f4f46", "#223a63", "#2e2b29"];
  fill(ctx, lit ? "#000" : "#38332e", 0, 0, 1024, 256);
  for (let i = 0; i < 4; i++) {
    const x = i * 256;
    if (!lit) fill(ctx, signs[i], x + 10, 14, 236, 46);
    fill(ctx, lit ? "#8a6a3c" : "#f4ead6", x + 62, 30, 132, 12);
    fill(ctx, lit ? "#ffc97c" : "#16242c", x + 14, 72, 164, 150);
    fill(ctx, lit ? "#c99355" : "#1b2b33", x + 188, 72, 54, 176);
    if (lit) continue;
    fill(ctx, "#8fb4c833", x + 14, 72, 164, 56);
    for (const bar of [14, 96, 176]) fill(ctx, "#c9c4b8", x + bar, 72, 4, 150);
    fill(ctx, "#c9c4b8", x + 14, 72, 164, 5);
    fill(ctx, "#6d665c", x + 14, 222, 164, 26);
    fill(ctx, "#d9b96a", x + 226, 158, 6, 24);
  }
}

export const surfaces = {
  shopfront: () => texture(1024, 256, (ctx) => frontage(ctx, false)),
  shopglow: () => texture(1024, 256, (ctx) => frontage(ctx, true)),
  roof: () =>
    texture(64, 64, (ctx) => fill(ctx, "#ffffff", 0, 0, 64, 64)),
  // Aluminium bench rows with blue sections and stair aisles.
  seats: () =>
    texture(256, 256, (ctx) => {
      fill(ctx, "#7e8790", 0, 0, 256, 256);
      for (let y = 0; y < 256; y += 16) {
        fill(ctx, "#d5d9dd", 0, y, 256, 5);
        for (let x = 0; x < 256; x += 7)
          fill(
            ctx,
            ["#1d3f7a", "#274d8c", "#e9edf2", "#173461"][(x * 7 + y) % 4],
            x,
            y + 6,
            5,
            8,
          );
      }
      fill(ctx, "#b9bec3", 0, 0, 10, 256);
    }),
  turf: () =>
    texture(1024, 512, (ctx) => {
      // 120 by 53.3 yards, including both end zones.
      for (let i = 0; i < 24; i++)
        fill(ctx, i % 2 ? "#3f7a34" : "#478a3a", (i * 1024) / 24, 0, 44, 512);
      const yard = 1024 / 120;
      fill(ctx, "#123a73", 0, 0, 10 * yard, 512);
      fill(ctx, "#123a73", 110 * yard, 0, 10 * yard, 512);
      for (let n = 10; n <= 110; n += 5)
        fill(ctx, "#eef2ec", n * yard - 2, 0, 4, 512);
      ctx.fillStyle = "#eef2ec";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 34px sans-serif";
      for (let n = 1; n < 10; n++)
        for (const y of [80, 432])
          ctx.fillText(
            String(10 * Math.min(n, 10 - n)),
            (10 + n * 10) * yard,
            y,
          );
      ctx.font = "bold 62px Georgia";
      for (const [text, x, turn] of [
        ["PENN STATE", 5, -1],
        ["NITTANY LIONS", 115, 1],
      ]) {
        ctx.save();
        ctx.translate(x * yard, 256);
        ctx.rotate((turn * Math.PI) / 2);
        ctx.fillText(text, 0, 0, 440);
        ctx.restore();
      }
    }),
  banner: () =>
    texture(1024, 128, (ctx) => {
      fill(ctx, "#0b2c5f", 0, 0, 1024, 128);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 82px Georgia";
      ctx.fillText("BEAVER STADIUM", 512, 68);
    }),
};
