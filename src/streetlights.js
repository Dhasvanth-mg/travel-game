import * as T from "three";

// Lamp heads all glow, but only the nearest few cast real light. The pool is a
// fixed size, so moving along a street never rebuilds any shader.
export function streetlights(scene, root, count = 8) {
  const lights = Array.from({ length: count }, () => {
    const light = new T.PointLight(0xffc27a, 0, 26, 1.35);
    light.visible = false;
    scene.add(light);
    return light;
  });
  const vertex = new T.Vector3();
  let near = [],
    next = 0;
  // A tile merges its lamp heads into one mesh; recover one point for each.
  function heads(mesh) {
    if (mesh.userData.heads) return mesh.userData.heads;
    const found = [];
    const position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i);
      if (
        !found.some(
          (p) => Math.abs(p.x - vertex.x) < 1 && Math.abs(p.z - vertex.z) < 1,
        )
      )
        found.push(vertex.clone());
    }
    return (mesh.userData.heads = found);
  }
  function pick(focus) {
    const all = [];
    for (const group of root.children)
      for (const mesh of group.children) {
        if (!mesh.userData.lamp) continue;
        for (const head of heads(mesh)) {
          const x = head.x + group.position.x,
            z = head.z + group.position.z;
          all.push({
            x,
            y: head.y - 0.35,
            z,
            gap: Math.hypot(
              x + root.position.x - focus.x,
              z + root.position.z - focus.z,
            ),
          });
        }
      }
    return all.sort((a, b) => a.gap - b.gap).slice(0, count);
  }
  return function update(focus, dark) {
    if (dark && performance.now() >= next) {
      next = performance.now() + 400;
      near = pick(focus);
    }
    lights.forEach((light, i) => {
      const lamp = near[i];
      light.visible = dark;
      light.intensity = dark && lamp ? 46 : 0;
      if (lamp) light.position.set(lamp.x, lamp.y, lamp.z).add(root.position);
    });
  };
}
