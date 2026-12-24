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

// Six different shop bays. Keep the glass and signage aligned with the
// night mask, and avoid assigning invented business names to mapped places.
function frontage(ctx, lit) {
  const signs = [
    "#843928",
    "#21473f",
    "#2c4256",
    "#4a3831",
    "#ad7540",
    "#313738",
  ];
  const draw = (...args) => fill(ctx, ...args);
  draw(lit ? "#000" : "#413932", 0, 0, 256 * signs.length, 256);
  for (let i = 0; i < signs.length; i++) {
    ctx.save();
    ctx.translate(i * 256, 0);
    const frame = lit ? "#000" : i % 2 ? "#343432" : "#aea799";
    const sign = lit ? "#14100c" : signs[i];
    if (!lit) {
      draw("#8b8276", 0, 0, 9, 256);
      draw("#3e342b", 0, 0, 256, 6);
      draw("#c2b7a3", 5, 6, 246, 4);
      draw("#24282a", 10, 50, 236, 206);
    }
    // Shelf contents and warm pendant lights behind reflected sky.
    const pane = ctx.createLinearGradient(0, 57, 0, 235);
    pane.addColorStop(0, lit ? "#c9985a" : "#8095a2");
    pane.addColorStop(0.35, lit ? "#e6b36f" : "#51666f");
    pane.addColorStop(1, lit ? "#6d5138" : "#2f3b3f");
    draw(pane, 14, 56, 228, 167);
    draw(pane, 188, 219, 54, 30);
    const dark = lit ? "#4b3320" : "#182128";
    for (const u of [44, 98, 152]) {
      const y = 91 + ((i * 3 + u) % 16);
      draw(dark, u, 56, 2, y - 56);
      draw(lit ? "#fff0cd" : "#e4c69e", u - 6, y, 14, 5);
      draw(dark, u - 8, y - 6, 18, 7);
    }
    for (let row = 0; row < (i % 3) + 1; row++) {
      const y = 207 - row * 28;
      draw(dark, 21, y, 152, 7);
      for (let k = 0; k < 10; k++) {
        const h = 6 + ((k * 7 + row * 5 + i * 3) % 14);
        draw(
          lit
            ? "#6f5131"
            : ["#b4906a", "#c3b894", "#8f6e59", "#6f8c92"][(k + row + i) % 4],
          24 + k * 15,
          y - h,
          10,
          h,
        );
      }
    }
    if (!lit) {
      const glare = ctx.createLinearGradient(20, 79, 197, 211);
      glare.addColorStop(0, "#d5e2ef55");
      glare.addColorStop(0.5, "#a3c1d828");
      glare.addColorStop(1, "#bfd3df55");
      draw(glare, 14, 74, 228, 147);
      draw("#19212655", 14, 54, 228, 33);
      // Two slanting bands of reflected sky.
      ctx.fillStyle = "#e4f0fa30";
      for (const [u, w] of [[40, 34], [126, 14]]) {
        ctx.beginPath();
        ctx.moveTo(u + 62, 56);
        ctx.lineTo(u + 62 + w, 56);
        ctx.lineTo(u + w, 219);
        ctx.lineTo(u, 219);
        ctx.fill();
      }
    }
    for (const u of [14, 95, 176, 185, 240]) draw(frame, u, 56, 4, 166);
    draw(frame, 14, 85, 228, 5);
    draw(frame, 14, 218, 166, 5);
    draw(frame, 186, 244, 56, 6);
    draw(lit ? "#2d2216" : "#b8ab88", 225, 151, 4, 30);
    draw(sign, 11, 12, 234, 42);
    const brass = lit ? "#f6d6a8" : "#f5e8c4";
    ctx.strokeStyle = brass;
    ctx.lineWidth = 3;
    if (i % 2 === 0) {
      // Inlaid brass trim and a simple emblem.
      draw(brass, 34, 31, 65, 2);
      draw(brass, 157, 31, 65, 2);
      ctx.beginPath();
      ctx.arc(128, 32, 11, 0, Math.PI * 2);
      ctx.stroke();
      if (i === 2) draw(brass, 123, 27, 10, 10);
      if (i === 4) draw(brass, 126, 23, 4, 18);
    } else if (i === 1) {
      ctx.strokeRect(19, 18, 218, 28);
      draw(brass, 115, 29, 26, 4);
    } else if (i === 3) {
      for (let n = 0; n < 3; n++)
        draw(brass, 105 + n * 18, 19 + (n % 2) * 6, 11, 20);
    } else {
      draw(brass, 11, 12, 234, 3);
      draw(brass, 11, 50, 234, 3);
    }
    if (i % 3 !== 2) {
      draw(lit ? "#000" : "#272627", 9, 53, 238, 20);
      for (let x = 10; x < 245; x += 15)
        draw(
          lit ? "#000" : x % 2 ? sign : i % 2 ? "#cec6b5" : sign,
          x,
          51,
          14,
          18,
        );
    }
    ctx.restore();
  }
}

// One bay of a shop window: the room behind it by day, lamplight by night.
function glazing(ctx, variant, lit) {
  const draw = (...args) => fill(ctx, ...args);
  const open = variant < 2;
  const room = ctx.createLinearGradient(0, 0, 0, 384);
  const tones = lit
    ? open
      ? ["#f2c07a", "#c98e54", "#5d412c"]
      : ["#2a2420", "#1d1a19", "#121111"]
    : ["#9fb6c6", "#50626a", "#283034"];
  tones.forEach((tone, i) => room.addColorStop(i / 2, tone));
  draw(room, 0, 0, 256, 384);
  const dark = lit ? "#3a2817" : "#1c2327";
  // Pendant lamps.
  for (const u of variant === 1 ? [70, 186] : [128]) {
    draw(dark, u - 2, 0, 4, 92);
    draw(dark, u - 20, 90, 40, 12);
    draw(lit && open ? "#fff3d4" : "#d9c6a2", u - 13, 102, 26, 9);
  }
  const goods = lit
    ? ["#8a5a34", "#b0814e", "#6d4a33", "#7d6a4a"]
    : ["#a9855f", "#b5ab8a", "#86685a", "#678389"];
  for (let row = 0; row < 3 - (variant === 1 ? 1 : 0); row++) {
    const y = 318 - row * 62;
    draw(dark, 24, y, 208, 9);
    for (let k = 0; k < 9; k++) {
      const h = 14 + ((k * 7 + row * 5 + variant * 3) % 26);
      draw(open || !lit ? goods[(k + row + variant) % 4] : "#201c1a", 30 + k * 22, y - h, 15, h);
    }
  }
  draw(dark, 0, 330, 256, 54);
  if (!lit) {
    ctx.fillStyle = "#e4f0fa2e";
    for (const [u, w] of [[30, 46], [124, 18]]) {
      ctx.beginPath();
      ctx.moveTo(u + 100, 0);
      ctx.lineTo(u + 100 + w, 0);
      ctx.lineTo(u + w, 384);
      ctx.lineTo(u, 384);
      ctx.fill();
    }
  }
}

export const surfaces = {
  ...Object.fromEntries(
    [0, 1, 2].flatMap((v) => [
      ["glazing" + v, () => texture(256, 384, (ctx) => glazing(ctx, v, false))],
      ["glazinglit" + v, () => texture(256, 384, (ctx) => glazing(ctx, v, true))],
    ]),
  ),
  roofDeck: () =>
    texture(512, 512, (ctx) => {
      // Bitumen courses, welded seams and patch repairs.
      fill(ctx, "#84827a", 0, 0, 512, 512);
      for (let y = 0; y < 512; y += 8)
        for (let x = (y % 16) * -4; x < 512; x += 64) {
          const tone = Math.floor(126 + Math.sin(x * 32 + y * 19) * 6);
          fill(
            ctx,
            "rgb(" + tone + "," + (tone - 2) + "," + (tone - 9) + ")",
            x,
            y,
            64,
            8,
          );
          fill(ctx, "#322e2327", x, y, 64, 1);
          fill(ctx, "#bfbcb029", x, y + 1, 64, 1);
          fill(ctx, "#24201730", x, y, 1, 8);
        }
      for (let j = 0; j < 160; j++) {
        const x = (j * 57) % 512,
          y = (j * j * 19) % 505;
        fill(ctx, "#24242419", x, y, 4 + (j % 19), 5);
        fill(ctx, "#ffffff11", x, y, 4 + (j % 19), 1);
      }
    }),
  slate: () =>
    texture(256, 256, (ctx) => {
      fill(ctx, "#695c55", 0, 0, 256, 256);
      for (let y = 0; y < 256; y += 16)
        for (let x = (y % 32) * -0.75; x < 256; x += 32) {
          const tone = Math.floor(226 + Math.sin(x * 41 + y * 47) * 18);
          fill(
            ctx,
            "rgb(" + tone + "," + tone + "," + tone + ")",
            x,
            y,
            31,
            14,
          );
          fill(ctx, "#fef7e9", x, y, 31, 1);
          fill(ctx, "#372a213f", x, y + 11, 31, 3);
        }
    }),
  plantUnit: () =>
    texture(256, 384, (ctx) => {
      fill(ctx, "#565b58", 0, 0, 256, 384);
      fill(ctx, "#aaa9a1", 5, 5, 246, 182);
      for (const x of [69, 187]) {
        ctx.fillStyle = "#393d3b";
        ctx.beginPath();
        ctx.arc(x, 96, 50, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#818786";
        ctx.lineWidth = 3;
        for (let r = 12; r < 50; r += 7) {
          ctx.beginPath();
          ctx.arc(x, 96, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        fill(ctx, "#999a92", x - 3, 45, 6, 102);
        fill(ctx, "#999a92", x - 52, 93, 104, 6);
      }
      fill(ctx, "#bcbdb0", 5, 195, 246, 173);
      for (let y = 212; y < 352; y += 10) fill(ctx, "#424943", 16, y, 192, 7);
      fill(ctx, "#8d867c", 221, 212, 22, 138);
    }),
  shopfront: () => texture(1536, 256, (ctx) => frontage(ctx, false)),
  shopglow: () => texture(1536, 256, (ctx) => frontage(ctx, true)),
  roof: () => texture(64, 64, (ctx) => fill(ctx, "#ffffff", 0, 0, 64, 64)),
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
