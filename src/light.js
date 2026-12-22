import * as T from "three";
export function daylight(scene, renderer) {
  const sun = new T.DirectionalLight(0xffeed4, 2);
  const fill = new T.HemisphereLight(0xe6f3ff, 0xe6c7a3, 2);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -24,
    right: 24,
    top: 24,
    bottom: -24,
    near: 1,
    far: 155,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.029;
  sun.shadow.bias = -0.00032;
  const direction = new T.Vector3();
  const colors = {
    horizon: { value: new T.Color() },
    zenith: { value: new T.Color() },
    light: { value: direction },
  };
  const dome = new T.Mesh(
    new T.SphereGeometry(820, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: colors,
      vertexShader:
        "varying vec3 ray; void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: `
   varying vec3 ray;
   uniform vec3 horizon,zenith,light;
   void main(){
    vec3 d=normalize(ray);
    float glow=max(dot(d,normalize(light)),0.);
    vec3 sky=mix(horizon,zenith,pow(clamp(d.y,0.,1.),.55));
    sky+=vec3(1.,.72,.39)*(.38*pow(glow,18.)+.85*pow(glow,550.)+3.*smoothstep(.99975,.99989,glow));
    gl_FragColor=vec4(sky,1.);
    #include <colorspace_fragment>
   }`,
    }),
  );
  dome.renderOrder = -1;
  scene.add(dome, sun, sun.target, fill);
  function set(dusk, fog) {
    colors.horizon.value.set(fog ? 0xc1c7c6 : dusk ? 0xffc099 : 0xe5f0f0);
    colors.zenith.value.set(fog ? 0x96a7b3 : dusk ? 0x516699 : 0x428bca);
    scene.fog = new T.Fog(colors.horizon.value, fog ? 5 : 72, fog ? 60 : 180);
    fill.intensity = dusk ? 1.15 : 1.8;
    fill.color.set(dusk ? 0xb9c2ea : 0xdcecff);
    sun.intensity = fog ? 0.62 : dusk ? 2.35 : 2.5;
    sun.color.set(dusk ? 0xff995d : 0xffeed4);
    direction
      .set(dusk ? -0.36 : -0.68, dusk ? 0.16 : 1, dusk ? -1 : 0.48)
      .normalize();
  }
  function follow(camera, focus) {
    dome.position.copy(camera.position);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(direction, 75);
  }
  return { set, follow };
}
