import * as T from "three";
import { roadWidth } from "./terrain.js";

// Google's streets are melted photogrammetry of traffic and people. Inside
// the road corridor its low geometry is cut away and our paving shows instead.
const SPAN = 400,
  CELLS = 41;
export const clip = {
  uRoad: { value: null },
  uHeight: { value: null },
  uCorner: { value: new T.Vector2() },
  uBase: { value: 0 },
  uHybrid: { value: 0 },
};
const heights = new Uint16Array(CELLS * CELLS);
let canvas;

export function paintStreets(roads, heightAt, x, z, base) {
  if (!canvas) {
    canvas = new OffscreenCanvas(512, 512);
    clip.uRoad.value = new T.CanvasTexture(canvas);
    clip.uRoad.value.flipY = false;
    const data = new T.DataTexture(
      heights,
      CELLS,
      CELLS,
      T.RedFormat,
      T.HalfFloatType,
    );
    data.magFilter = data.minFilter = T.LinearFilter;
    clip.uHeight.value = data;
  }
  const ctx = canvas.getContext("2d");
  const left = x - SPAN / 2,
    top = z - SPAN / 2,
    scale = canvas.width / SPAN;
  ctx.resetTransform();
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  // Red is what gets cut from Google. Green is where our paving is drawn, a
  // little wider so no gap shows where the two surfaces meet.
  ctx.globalCompositeOperation = "lighter";
  for (const [color, margin] of [
    ["#0f0", 4.8],
    ["#f00", 1.6],
  ]) {
    ctx.strokeStyle = color;
    for (const [a, b, , , profile] of roads) {
      ctx.lineWidth = roadWidth(profile) + margin;
      ctx.beginPath();
      ctx.moveTo(a[0] - left, a[1] - top);
      ctx.lineTo(b[0] - left, b[1] - top);
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
  clip.uRoad.value.needsUpdate = true;
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      const h = heightAt({ x: left + i * 10, z: top + j * 10 });
      heights[j * CELLS + i] = T.DataUtils.toHalfFloat(
        Number.isFinite(h) ? h - base : 0,
      );
    }
  clip.uHeight.value.needsUpdate = true;
  clip.uBase.value = base;
  return [left, top];
}

function patch(shader, test) {
  Object.assign(shader.uniforms, clip);
  shader.vertexShader =
    "varying vec3 vStreet;\n" +
    shader.vertexShader.replace(
      "#include <project_vertex>",
      "#include <project_vertex>\nvStreet=(modelMatrix*vec4(transformed,1.)).xyz;",
    );
  shader.fragmentShader =
    `varying vec3 vStreet;
uniform sampler2D uRoad,uHeight;
uniform vec2 uCorner;
uniform float uBase,uHybrid;
` +
    shader.fragmentShader.replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
if(uHybrid>.5){
  vec2 st=(vStreet.xz-uCorner)/${SPAN}.;
  bool inside=all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.)));
  vec2 mask=inside?texture2D(uRoad,st).rg:vec2(0.);
  ${test}
}`,
    );
}
// Applied to Google tiles.
export function cutStreet(shader) {
  patch(
    shader,
    `if(mask.r>.5&&vStreet.y<uBase+texture2D(uHeight,st*${CELLS - 1}./${CELLS}.+.5/${CELLS}.).r+3.5) discard;`,
  );
}
// Applied to our ground, which then only fills the corridor.
export function keepStreet(shader) {
  patch(shader, "if(mask.g<.5) discard;");
}
