import * as T from "three";

const looks = {
  night: {
    horizon: 0x24304b,
    zenith: 0x050c20,
    sun: 0xc2daff,
    power: 0.66,
    sky: 0x98b7ef,
    ground: 0x554b48,
    fill: 1.08,
    environment: 0.4,
    cloud: 0x364765,
    shade: 0x181f35,
    floor: 0x0c101c,
    from: [0.55, 0.65, -0.7],
  },
  day: {
    horizon: 0xcbe2f5,
    zenith: 0x1f62c0,
    sun: 0xffdcaa,
    power: 3,
    sky: 0xdbe6f4,
    ground: 0xa08a68,
    fill: 1.4,
    environment: 0.7,
    cloud: 0xffffff,
    shade: 0xa6bbd8,
    floor: 0x45423b,
    from: [-0.62, 0.58, 0.52],
  },
  dusk: {
    horizon: 0xff9a66,
    zenith: 0x1d2663,
    sun: 0xff7632,
    power: 2.6,
    sky: 0xa3a8cf,
    ground: 0x56423c,
    fill: 1.28,
    environment: 0.66,
    cloud: 0xffae8c,
    shade: 0x57406f,
    floor: 0x1a1218,
    from: [-0.3, 0.14, -1],
  },
};

export function daylight(scene, renderer, reflect = () => {}) {
  const sun = new T.DirectionalLight();
  const fill = new T.HemisphereLight();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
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
  renderer.toneMapping = T.NeutralToneMapping;
  const direction = new T.Vector3();
  const colors = {
    horizon: { value: new T.Color() },
    zenith: { value: new T.Color() },
    cloudLight: { value: new T.Color() },
    cloudShade: { value: new T.Color() },
    light: { value: direction },
    cover: { value: 0.5 },
    clock: { value: 0 },
    dark: { value: 0 },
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
   uniform vec3 horizon,zenith,light,cloudLight,cloudShade;
   uniform float cover,clock,dark;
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
    vec3 sky=mix(horizon,zenith,pow(clamp(d.y,0.,1.),.45));
    sky+=mix(vec3(1.,.6,.28),vec3(.16,.22,.35),dark)*(.28*pow(glow,8.)+.6*pow(glow,160.));
    sky+=vec3(1.,.88,.66)*7.*smoothstep(.99968,.99986,glow);
    vec2 uv=d.xz/(max(d.y,0.)+.13)*1.35;
    if(dark>.01 && d.y>.06){
       vec2 grid=d.xz/(d.y+.65)*360.;
       float star=step(.996,hash(floor(grid)))*(1.-smoothstep(.03,.3,length(fract(grid)-.5)));
       sky+=vec3(.9,.96,1.)*star*dark;
    }
    uv.x+=clock;
    float puff=fbm(uv);
    float cloud=smoothstep(1.-cover,1.2-cover,puff)*smoothstep(.015,.2,d.y);
    // Edges facing the sun catch the light.
    float lit=clamp((puff-fbm(uv+light.xz*.2))*4.+.55,0.,1.);
    vec3 body=mix(cloudShade,cloudLight,lit)+vec3(1.,.5,.2)*pow(glow,10.)*.5;
    sky=mix(sky,body,cloud*.93);
    gl_FragColor=vec4(sky,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`,
    }),
  );
  dome.renderOrder = -1;
  scene.add(dome, sun, sun.target, fill);
  // Sky over a dark floor is baked into reflections, giving paint a horizon.
  const pmrem = new T.PMREMGenerator(renderer),
    mirror = new T.Scene();
  const floor = new T.Mesh(
    new T.CircleGeometry(205, 48).rotateX(-Math.PI / 2).translate(0, -5, 0),
    new T.MeshBasicMaterial(),
  );
  mirror.add(new T.Mesh(dome.geometry, dome.material), floor);
  let reflection;
  let previous;
  function set(minutes, weather) {
    const hour = minutes / 60;
    const fog = weather === "Fog",
      overcast = weather !== "Clear",
      night = hour < 5 || hour >= 20;
    const phase = night ? "night" : hour < 7 || hour >= 17.5 ? "dusk" : "day";
    const look = looks[phase];
    const grey = night ? 0x3c4654 : weather === "Snow" ? 0xcdd6de : 0x8b9aaa;
    colors.dark.value = Number(night);
    colors.horizon.value.set(overcast ? grey : look.horizon);
    colors.zenith.value.set(
      overcast ? (night ? 0x0b1220 : 0x536479) : look.zenith,
    );
    colors.cloudLight.value.set(look.cloud).multiplyScalar(overcast ? 0.68 : 1);
    colors.cloudShade.value.set(look.shade).multiplyScalar(overcast ? 0.45 : 1);
    colors.cover.value = overcast ? 0.92 : 0.5;
    scene.fog = new T.Fog(
      colors.horizon.value,
      fog ? 5 : overcast ? 25 : 130,
      fog ? 70 : weather === "Snow" ? 125 : overcast ? 210 : 520,
    );
    fill.color.set(look.sky);
    fill.groundColor.set(look.ground);
    fill.intensity = look.fill * (overcast ? 0.83 : 1);
    sun.color.set(look.sun);
    sun.intensity = look.power * (overcast ? 0.28 : 1);
    const arc = ((hour - 5) / 15) * Math.PI;
    direction
      .set(
        -Math.cos(arc) - 0.32,
        Math.max(0.13, Math.sin(arc) * 0.85),
        Math.cos(arc + 0.45),
      )
      .normalize();
    if (night) direction.set(...look.from).normalize();
    const key = phase + weather;
    if (previous === key) return;
    previous = key;
    floor.material.color.set(look.floor);
    reflection?.dispose();
    reflection = pmrem.fromScene(mirror, 0, 0.1, 500);
    scene.environment = reflection.texture;
    scene.environmentIntensity = look.environment;
    reflect(reflection.texture);
  }
  function follow(camera, focus) {
    dome.position.copy(camera.position);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(direction, 75);
  }
  return {
    set,
    follow,
    wind(dt, speed) {
      colors.clock.value += dt * speed * 0.002;
    },
  };
}
