// Gradi, assi destrorsi, vettori colonna. A·B applica prima B, poi A.
const rad = Math.PI / 180;
// Evita che il residuo di cos(pi/2) allarghi un solido molto sottile.
function trig(angle) {
  const d = angle % 360;
  if (d % 90 === 0) return [[0, 1], [1, 0], [0, -1], [-1, 0]][(d / 90 + 4) % 4];
  return [Math.sin(d * rad), Math.cos(d * rad)];
}

export function apply(M, [x, y, z]) {
  return M.map(row => row[0] * x + row[1] * y + row[2] * z);
}

export function multiply(A, B) {
  return A.map(([x, y, z]) => B[0].map((_, i) => x * B[0][i] + y * B[1][i] + z * B[2][i]));
}

// Rotazioni intorno agli assi fissi X, Y, Z in quest'ordine.
export function euler([x, y, z]) {
  const [sx, cx] = trig(x), [sy, cy] = trig(y), [sz, cz] = trig(z);
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx]
  ];
}

export function degrees(M) {
  const [a, b, c] = M;
  const cy = Math.hypot(a[0], b[0]);
  const y = Math.atan2(-c[0], cy);
  // Ai poli Z è arbitrario. Rimuoverlo prima di ricavare X evita di
  // dividere per cos(Y) e conserva la rotazione anche vicino ai poli.
  const z = cy <= 16 * Number.EPSILON ? 0 : Math.atan2(b[0], a[0]);
  const sz = Math.sin(z), cz = Math.cos(z);
  const x = Math.atan2(sz * a[2] - cz * b[2], cz * b[1] - sz * a[1]);
  return [x, y, z].map(v => v / rad || 0);
}

function unit(axis) {
  const scale = Math.max(...axis.map(Math.abs));
  if (!scale || !Number.isFinite(scale)) throw new RangeError('axis deve essere finito e non nullo');
  const v = axis.map(n => n / scale);
  const norm = Math.hypot(...v);
  return v.map(n => n / norm);
}

export function axisAngle(axis, angleDeg) {
  const [x, y, z] = unit(axis);
  const [s, c] = trig(angleDeg), t = 1 - c;
  return [
    [c + t*x*x, t*x*y - s*z, t*x*z + s*y],
    [t*x*y + s*z, c + t*y*y, t*y*z - s*x],
    [t*x*z - s*y, t*y*z + s*x, c + t*z*z]
  ];
}

// Arco più breve da +Y. Per -Y la mezza rotazione è attorno a X.
export function alignY(axis) {
  const [x, y, z] = unit(axis);
  const sin = Math.hypot(x, z);
  if (!sin) return [[1, 0, 0], [0, y, 0], [0, 0, y]];
  const u = x / sin, v = z / sin, t = 1 - y;
  return [[y + t*v*v, x, -t*u*v], [-x, y, -z], [-t*u*v, z, y + t*u*u]];
}
