const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = ([x,y,z], [u,v,w]) => [y*w-z*v, z*u-x*w, x*v-y*u];
function unit(a) {
  const length = Math.hypot(...a);
  return a.map(v => v / length);
}

function basis(back, vertical) {
  const right = unit(cross(vertical, back));
  return { back, right, up: unit(cross(back, right)) };
}

// Validated XYZ bounds and perspective camera. Aspect is width / height.
export function testShots({min, max}, camera, aspect) {
  const center = min.map((v, i) => (v + max[i]) / 2);
  const corners = Array.from({length: 8}, (_, k) =>
    min.map((v, i) => k & (1 << i) ? max[i] : v));
  const {fov} = camera;
  const tanY = Math.tan(fov * Math.PI / 360);
  const base = basis(unit(sub(camera.eye, camera.target)), camera.up);

  // Minimum depth for a corner to clear both pairs of frustum planes.
  function depth(p, axes) {
    return Math.max(Math.abs(dot(p, axes.right)) / aspect, Math.abs(dot(p, axes.up))) / tanY;
  }
  function shot(name, view) {
    const axes = basis(unit(sub(view.eye, view.target)), view.up);
    const fits = corners.every(c => {
      const p = sub(c, view.eye);
      const z = -dot(p, axes.back);
      return z > 0 && depth(p, axes) <= z * (1 + 8 * Number.EPSILON);
    });
    return { name, camera: view, fits };
  }
  function orbit(name, axis, degrees) {
    const angle = degrees * Math.PI / 180;
    const back = unit(base.back.map((v, i) => v * Math.cos(angle) + axis[i] * Math.sin(angle)));
    const axes = basis(back, base.up);
    // Keep 8% free at each edge, accounting for each corner's own depth.
    let distance = 0;
    for (const c of corners) {
      const p = sub(c, center);
      distance = Math.max(distance, dot(p, back) + depth(p, axes) / 0.84);
    }
    distance += 64 * Number.EPSILON * Math.max(distance, Math.hypot(...center), 1);
    const eye = center.map((v, i) => v + distance * back[i]);
    return shot(name, {eye, target: [...center], up: axes.up, fov});
  }
  return [shot('reference', camera), orbit('left', base.right, -35),
    orbit('right', base.right, 35), orbit('high', base.up, 35)];
}

export {sub, cross, unit, basis}
export {dot}
