import * as T from "three";
import { keepStreet } from "./hybrid.js";

function randomSequence() {
  let state = 573;
  return () =>
    ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}
// Use independent frequencies for aggregate, wear, and larger resurfaced patches.
let grain;
export function pavementDetail(material) {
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
    shader.uniforms.surfaceNoise = { value: grain };
    shader.fragmentShader =
      "uniform sampler2D surfaceNoise;\n" +
      shader.fragmentShader.replace(
        "#include <map_fragment>",
        `
      #include <map_fragment>
      float grit=texture2D(surfaceNoise,vMapUv*22.).r-.5;
      float wear=texture2D(surfaceNoise,vMapUv*3.).r-.5;
      float stain=texture2D(surfaceNoise,vMapUv).r-.5;
      diffuseColor.rgb *= 1.+grit*.45+wear*.24+stain*.17;
   `,
      );
    keepStreet(shader);
  };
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
