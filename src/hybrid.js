import * as T from "three";
import { roadWidth } from "./terrain.js";

// Google's streets are melted photogrammetry of traffic and people. Inside the
// road corridor its low geometry is cut away and the game's paving shows. Its
// ground is also bent, place by place, to meet the ground being driven on.
const SPAN = 400,
  SIZE = 512,
  CUT_EXTRA = 1.8,
  // Pad both sides by two texels. The bilinear kernel must not sample
  // black (a height of -64 m) while a fragment is still inside the road.
  HEIGHT_EXTRA = CUT_EXTRA + (4 * SPAN) / SIZE,
  // Road heights are stored as brightness across this range about the player.
  RANGE = 128;
export const SHIFT_CELLS = 33,
  SHIFT_STEP = 20;
export const clip = {
  uRoad: { value: null },
  uHeight: { value: null },
  uCorner: { value: new T.Vector2() },
  uBase: { value: 0 },
  uHybrid: { value: 0 },
  uShift: { value: null },
  uShiftCorner: { value: new T.Vector2() },
};
let mask, heights, shifts;

export function setShift(values) {
  if (!shifts) {
    shifts = new Uint16Array(SHIFT_CELLS * SHIFT_CELLS);
    const data = new T.DataTexture(
      shifts,
      SHIFT_CELLS,
      SHIFT_CELLS,
      T.RedFormat,
      T.HalfFloatType,
    );
    data.magFilter = data.minFilter = T.LinearFilter;
    clip.uShift.value = data;
  }
  values.forEach((v, i) => (shifts[i] = T.DataUtils.toHalfFloat(v)));
  clip.uShift.value.needsUpdate = true;
}

export function paintStreets(roads, x, z, base, under = []) {
  if (!mask) {
    const make = () => {
      const canvas = new OffscreenCanvas(SIZE, SIZE);
      const texture = new T.CanvasTexture(canvas);
      texture.flipY = false;
      texture.generateMipmaps = false;
      texture.minFilter = T.LinearFilter;
      return { ctx: canvas.getContext("2d"), texture };
    };
    mask = make();
    heights = make();
    clip.uRoad.value = mask.texture;
    clip.uHeight.value = heights.texture;
  }
  const left = x - SPAN / 2,
    top = z - SPAN / 2,
    scale = SIZE / SPAN;
  for (const { ctx } of [mask, heights]) {
    ctx.resetTransform();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.scale(scale, scale);
    ctx.lineCap = "round";
  }
  const stroke = (ctx, a, b, width, style) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.beginPath();
    ctx.moveTo(a[0] - left, a[1] - top);
    ctx.lineTo(b[0] - left, b[1] - top);
    ctx.stroke();
  };
  // Red is what gets cut from Google near the ground, blue what gets cut at any
  // height: the footprints of buildings the game draws itself. Green is where
  // the game's ground stays level; elsewhere it sits just under Google's.
  mask.ctx.globalCompositeOperation = "lighter";
  const near = roads.filter(
    ([a, b]) =>
      Math.min(a[0], b[0]) < left + SPAN + 30 &&
      Math.max(a[0], b[0]) > left - 30 &&
      Math.min(a[1], b[1]) < top + SPAN + 30 &&
      Math.max(a[1], b[1]) > top - 30,
  );
  for (const [a, b, , , profile] of near) {
    stroke(mask.ctx, a, b, roadWidth(profile) + CUT_EXTRA, "#f00");
    stroke(mask.ctx, a, b, roadWidth(profile) + 15, "#0f0");
  }
  // Widened a little, as Google's walls seldom stand exactly on the map's.
  mask.ctx.fillStyle = mask.ctx.strokeStyle = "#0ff";
  mask.ctx.lineWidth = 8;
  mask.ctx.lineJoin = "round";
  for (const ring of under) {
    mask.ctx.beginPath();
    for (const [u, v] of ring) mask.ctx.lineTo(u - left, v - top);
    mask.ctx.closePath();
    mask.ctx.fill();
    mask.ctx.stroke();
  }
  const shade = (h) => {
    const v = Math.round(
      Math.max(0, Math.min(1, (h - base) / RANGE + 0.5)) * 255,
    );
    return "rgb(" + v + "," + v + "," + v + ")";
  };
  // Highest last, so that a bridge wins where it crosses a street.
  const level = (r) => r[4]?.h ?? [base, base];
  const ordered = [...near].sort(
    (p, q) => level(p)[0] + level(p)[1] - level(q)[0] - level(q)[1],
  );
  for (const road of ordered) {
    const [a, b, , , profile] = road,
      [ha, hb] = level(road);
    const gradient = heights.ctx.createLinearGradient(
      a[0] - left,
      a[1] - top,
      b[0] - left,
      b[1] - top,
    );
    gradient.addColorStop(0, shade(ha));
    gradient.addColorStop(1, shade(hb));
    stroke(heights.ctx, a, b, roadWidth(profile) + HEIGHT_EXTRA, gradient);
  }
  mask.texture.needsUpdate = heights.texture.needsUpdate = true;
  clip.uBase.value = base;
  return [left, top];
}

const common = `uniform sampler2D uRoad,uHeight,uShift;
uniform vec2 uCorner,uShiftCorner;
uniform float uBase,uHybrid;
vec3 roadAt(vec2 xz){
  vec2 st=(xz-uCorner)/${SPAN}.;
  bool inside=all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.)));
  return inside?texture2D(uRoad,st).rgb:vec3(0.);
}
`;

// Applied to Google tiles.
export function cutStreet(shader) {
  Object.assign(shader.uniforms, clip);
  shader.vertexShader =
    "varying vec3 vStreet;\n" +
    common +
    shader.vertexShader.replace(
      "#include <project_vertex>",
      `vec4 street=modelMatrix*vec4(transformed,1.);
if(uHybrid>.5){
  vec2 st=((street.xz-uShiftCorner)/${SHIFT_STEP}.+.5)/${SHIFT_CELLS}.;
  street.y+=texture2D(uShift,st).r;
}
vStreet=street.xyz;
vec4 mvPosition=viewMatrix*street;
gl_Position=projectionMatrix*mvPosition;`,
    );
  shader.fragmentShader =
    "varying vec3 vStreet;\n" +
    common +
    shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
if(uHybrid>.5){
  vec3 street=roadAt(vStreet.xz);
  if(street.b>.5) discard;
  if(street.r>.5){
    float road=texture2D(uHeight,(vStreet.xz-uCorner)/${SPAN}.).r*${RANGE}.-${RANGE / 2}.;
    if(vStreet.y<uBase+road+3.5) discard;
  }
}`,
    );
}
// Applied to the game's ground. Sunk rather than removed away from roads, so a
// hole or a misfit in Google's surface shows ground instead of sky.
export function keepStreet(shader) {
  Object.assign(shader.uniforms, clip);
  shader.vertexShader =
    common +
    shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
if(uHybrid>.5&&roadAt((modelMatrix*vec4(transformed,1.)).xz).g<.5)
  transformed.y-=.8;`,
    );
}
