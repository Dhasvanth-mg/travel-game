import * as T from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

// Final look: split-tone grade, vignette and a radial rush at high speed.
const grade = {
  uniforms: { tDiffuse: { value: null }, rush: { value: 0 } },
  vertexShader:
    "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `
   uniform sampler2D tDiffuse;
   uniform float rush;
   varying vec2 vUv;
   void main(){
    vec2 away=vUv-.5;
    float smear=rush*smoothstep(.18,.72,length(away))*.085;
    vec3 c=vec3(0.);
    for(int i=0;i<6;i++) c+=texture2D(tDiffuse,vUv-away*smear*float(i)/5.).rgb;
    c/=6.;
    float grey=dot(c,vec3(.299,.587,.114));
    c=mix(vec3(grey),c,1.07);
    c=mix(c,c*c*(3.-2.*c),.14);
    c+=mix(vec3(-.004,.002,.01),vec3(.018,.006,-.014),smoothstep(.15,.85,grey));
    c*=1.-.32*smoothstep(.38,.85,length(away*vec2(1.,.85)));
    gl_FragColor=vec4(c,1.);
   }`,
};

export function effects(renderer, scene, camera) {
  const composer = new EffectComposer(
    renderer,
    new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 }),
  );
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.25, 0.5, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(grade);
  composer.addPass(finish);

  // Resolution follows the frame rate so weaker graphics stay smooth.
  const sharpest = () => Math.min(devicePixelRatio, 1.5);
  let ratio = sharpest(),
    frames = 0,
    since = 0,
    previous = 0;
  function resize() {
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    composer.setPixelRatio(ratio);
    composer.setSize(innerWidth, innerHeight);
  }
  function adapt() {
    const now = performance.now();
    if (now - previous > 500) [since, frames] = [now, 0];
    previous = now;
    frames++;
    if (now - since < 2000) return;
    const rate = (frames * 1000) / (now - since);
    [since, frames] = [now, 0];
    const next =
      rate < 36
        ? Math.max(0.7, ratio - 0.15)
        : rate > 44
          ? Math.min(sharpest(), ratio + 0.1)
          : ratio;
    if (next !== ratio) {
      ratio = next;
      resize();
    }
  }
  return {
    resize,
    look(dusk) {
      bloom.strength = dusk ? 0.6 : 0.2;
      bloom.threshold = dusk ? 0.95 : 1.15;
    },
    render(rush = 0) {
      finish.uniforms.rush.value = rush;
      composer.render();
      adapt();
    },
  };
}
