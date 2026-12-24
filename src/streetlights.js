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
  const last = new T.Vector2(Infinity, Infinity);
  let near = [],
    next = 0;
  // Emissive runway markers and stadium panels share the lamp material.
  // Only actual street lamps have a world position in the tile's list.
  function pick(x, z) {
    const all = [];
    for (const group of root.children) {
      if (!group.visible || !group.userData.streetlights) continue;
      for (const head of group.userData.streetlights) {
        const gap = (head.x - x) ** 2 + (head.z - z) ** 2;
        all.push({ head, gap });
      }
    }
    return all
      .sort((a, b) => a.gap - b.gap)
      .slice(0, count)
      .map((item) => item.head);
  }
  return function update(focus, dark) {
    const x = focus.x - root.position.x,
      z = focus.z - root.position.z;
    if (!dark) next = 0;
    else if (
      performance.now() >= next ||
      (x - last.x) ** 2 + (z - last.y) ** 2 > 100
    ) {
      next = performance.now() + 400;
      last.set(x, z);
      near = pick(x, z);
    }
    lights.forEach((light, i) => {
      const lamp = near[i];
      light.visible = dark;
      light.intensity = dark && lamp ? 46 : 0;
      if (lamp) light.position.set(lamp.x, lamp.y, lamp.z).add(root.position);
    });
  };
}
