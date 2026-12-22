import * as T from "three";
export function daylight(scene, renderer, reflect = () => {}) {
  const sun = new T.DirectionalLight(0xffeed4, 2);
  const fill = new T.HemisphereLight(0xe6f3ff, 0xe6c7a3, 2);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -42,
    right: 42,
    top: 42,
    bottom: -42,
    near: 1,
    far: 155,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.029;
  sun.shadow.bias = -0.00032;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const direction = new T.Vector3();
  const colors = {
    horizon: { value: new T.Color() },
    zenith: { value: new T.Color() },
    light: { value: direction },
    cover: { value: 0.5 },
  };
  const dome = new T.Mesh(
    new T.SphereGeometry(206, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: colors,
      vertexShader:
        "varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: `
   varying vec3 ray;
   uniform vec3 horizon,zenith,light;
   uniform float cover;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
   }
   float fbm(vec2 p){
    float v=0.,a=.5;
    for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+17.;a*=.5;}
    return v;
   }
   void main(){
    vec3 d=normalize(ray);
    float glow=max(dot(d,normalize(light)),0.);
    vec3 sky=mix(horizon,zenith,pow(clamp(d.y,0.,1.),.55));
    sky+=vec3(1.,.72,.39)*(.38*pow(glow,18.)+.85*pow(glow,550.)+3.*smoothstep(.99975,.99989,glow));
    float puff=fbm(d.xz/(max(d.y,0.)+.13)*1.35);
    float cloud=smoothstep(1.-cover,1.22-cover,puff)*smoothstep(.015,.2,d.y);
    vec3 lit=mix(horizon,vec3(1.),.55)+vec3(.35,.18,.08)*pow(glow,6.);
    sky=mix(sky,lit*mix(1.,.78,smoothstep(.55,.85,puff)),cloud*.92);
    gl_FragColor=vec4(sky,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
    }),
  );
  dome.renderOrder = -1;
  scene.add(dome, sun, sun.target, fill);
  // The sky alone is baked into a reflection map for paint and glass.
  const pmrem = new T.PMREMGenerator(renderer),
    mirror = new T.Scene();
  mirror.add(new T.Mesh(dome.geometry, dome.material));
  let reflection;
  function set(dusk, fog) {
    colors.horizon.value.set(fog ? 0xc1c7c6 : dusk ? 0xffc099 : 0xe5f0f0);
    colors.zenith.value.set(fog ? 0x96a7b3 : dusk ? 0x516699 : 0x428bca);
    scene.fog = new T.Fog(colors.horizon.value, fog ? 5 : 110, fog ? 60 : 330);
    fill.intensity = dusk ? 0.8 : 1.8;
    fill.color.set(dusk ? 0xb9c2ea : 0xdcecff);
    sun.intensity = fog ? 0.62 : dusk ? 1.9 : 2.8;
    sun.color.set(dusk ? 0xff995d : 0xffeed4);
    direction
      .set(dusk ? -0.36 : -0.68, dusk ? 0.16 : 1, dusk ? -1 : 0.48)
      .normalize();
    renderer.toneMappingExposure = dusk ? 0.95 : 1.08;
    colors.cover.value = fog ? 0.75 : 0.5;
    reflection?.dispose();
    reflection = pmrem.fromScene(mirror, 0, 0.1, 500);
    reflect(reflection.texture);
  }
  function follow(camera, focus) {
    dome.position.copy(camera.position);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(direction, 75);
  }
  return { set, follow };
}
