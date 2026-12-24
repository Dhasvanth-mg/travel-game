import * as T from "three";
import { keepStreet } from "./hybrid.js";

// Road surface for bridges and ramps, matching the paint on the ground. One
// repeat covers a 3.05 m dash and a 6.1 m gap.
const roads = new Map();
export function roadSurface(key) {
  if (roads.has(key)) return roads.get(key);
  const [, lanes, oneway, width, yellow=1] = key.split("|").map(Number);
  const full = width + 1.4;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const scale = canvas.width / full;
  ctx.fillStyle = "#a8a397";
  ctx.fillRect(0, 0, 256, 512);
  ctx.fillStyle = "#595a5b";
  ctx.fillRect(0.7 * scale, 0, width * scale, 512);
  const line = (offset, color, thick, dashed) => {
    ctx.fillStyle = color;
    const u = (full / 2 + offset - thick / 2) * scale;
    ctx.fillRect(u,0,thick*scale,dashed?512/3:512);
  };
  for(let i=0;i<lanes;i++)
    for(const side of [-1,1]){
      const track=(width-1)/lanes*(i+0.5-lanes/2)+side*0.81;
      line(track,"#1f1c2116",0.65,false);
      line(track,"#24232b10",0.34,false);
    }
  for (const side of [-1, 1])
    line(side * (width / 2 - 0.32), "#d3d0c2", 0.13, false);
  const middle = !oneway && width >= 7 && lanes%2===0;
  if (middle && yellow)
    for (const side of [-1, 1]) line(side * 0.14, "#dba744", 0.13, false);
  else if(middle)line(0,"#ebe8d9",0.145,lanes===2);
  for (let i = 1; i < lanes; i++)
    if (!middle || i !== lanes / 2)
      line(((width - 1) / lanes) * (i - lanes / 2), "#ebe8d9", 0.145, true);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.flipY=false;
  map.wrapT = T.RepeatWrapping;
  map.anisotropy = 16;
  roads.set(key, map);
  return map;
}

function randomSequence() {
  let state = 573;
  return () =>
    ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}
// Use independent frequencies for aggregate, wear, and larger resurfaced patches.
export const surfaceWeather={value:0};
let grain;
export function pavementDetail(material, hybrid = true) {
  if (!grain) {
    const random = randomSequence();
    grain = new T.DataTexture(
      Uint8Array.from({ length: 256 * 256 }, () => random() * 256),
      256,
      256,
      T.RedFormat,
    );
    grain.wrapS = grain.wrapT = T.RepeatWrapping;
    grain.magFilter = T.LinearFilter;
    grain.minFilter = T.LinearMipmapLinearFilter;
    grain.generateMipmaps = true;
    grain.needsUpdate = true;
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.roadWeather=surfaceWeather;
    shader.uniforms.surfaceNoise = { value: grain };
    shader.fragmentShader =
      "uniform float roadWeather; uniform sampler2D surfaceNoise;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      #include <map_fragment>
      float grit=texture2D(surfaceNoise,vMapUv*22.).r-.5;
      float wear=texture2D(surfaceNoise,vMapUv*3.).r-.5;
      float stain=texture2D(surfaceNoise,vMapUv).r-.5;
      diffuseColor.rgb *= 1.+grit*.45+wear*.24+stain*.17;
      if(roadWeather<0.) diffuseColor.rgb*=.62+stain*.25;
      if(roadWeather>0.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.77,.83,.9),clamp(.45+stain*.45+wear*.19,.16,.88));
   `,
      );
    if (hybrid) keepStreet(shader);
  };
  material.customProgramCacheKey = () => "ground" + hybrid;
}

let canopy;
export function leaves() {
  if (canopy) return canopy;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const ctx = c.getContext("2d"),
    random = randomSequence();
  // Several twig clusters with irregular openings for dappled shadows.
  for (let group = 0; group < 80; group++) {
    const r = Math.sqrt(random()) * 183;
    const phi = random() * 6.283;
    const x = 256 + r * Math.cos(phi),
      y = 256 + r * Math.sin(phi);
    const light = (1 - y / 512) * 0.6 + random() * 0.4;
    ctx.strokeStyle = "#565034";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(256, 300);
    ctx.lineTo(x, y);
    ctx.stroke();
    for (let j = 0; j < 61; j++) {
      const angle = random() * 6.283,
        distance = Math.sqrt(random()) * 59;
      const l = 12 + light * 23 + random() * 12;
      ctx.fillStyle = "hsl(" + (80 + random() * 30) + " 36% " + l + "%)";
      ctx.beginPath();
      ctx.ellipse(
        x + distance * Math.cos(angle),
        y + distance * Math.sin(angle),
        5 + random() * 6,
        3 + random() * 4,
        angle,
        0,
        6.284,
      );
      ctx.fill();
    }
  }
  canopy = new T.CanvasTexture(c);
  canopy.colorSpace = T.SRGBColorSpace;
  return canopy;
}
