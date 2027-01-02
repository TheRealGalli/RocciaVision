// Gradi, assi fissi X poi Y poi Z. I quarti di giro restano esatti.
function trig(degrees) {
  const d = degrees % 360;
  if (d % 90 === 0) return [[1, 0], [0, 1], [-1, 0], [0, -1]][(d / 90 + 4) % 4];
  const radians = d * Math.PI / 180;
  return [Math.cos(radians), Math.sin(radians)];
}

// Oggetti già validati. size indica gli ingombri locali completi.
export function objectBounds(objects) {
  if (!objects.length) throw new RangeError('Serve almeno un oggetto per calcolare gli ingombri');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const {shape, center, size, rotation = [0, 0, 0]} of objects) {
    const [[cx, sx], [cy, sy], [cz, sz]] = rotation.map(trig);
    const rows = [
      [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
      [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
      [-sy, cy * sx, cy * cx]
    ];
    for (let i = 0; i < 3; i++) {
      // Support in each world direction, including the caps and torus tube.
      const [x, y, z] = rows[i].map(Math.abs);
      const [w, h, d] = size;
      let half;
      switch (shape) {
        case 'box': half = (x*w + y*h + z*d)/2; break;
        case 'sphere': half = w/2; break;
        case 'capsule': half = (w + y*(h-w))/2; break;
        case 'cylinder': half = (w*Math.hypot(x,z) + h*y)/2; break;
        case 'torus': half = ((w-h)*Math.hypot(x,z) + h)/2; break;
      }
      min[i] = Math.min(min[i], center[i] - half);
      max[i] = Math.max(max[i], center[i] + half);
    }
  }
  return {min, max};
}
