// Ingombro esterno locale [x,y,z], asse Y. Volume in unità di lunghezza al cubo.
export function primitive(shape, size) {
  if (!Array.isArray(size) || size.length !== 3)
    throw new TypeError('size richiede tre dimensioni [x,y,z]');
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(size[i]) || size[i] < 1e-9 || size[i] > 1e6)
      throw new RangeError(`size[${i}] richiede un numero finito fra 1e-9 e 1e6`);
  }
  const [x, y, z] = size;
  if (shape === 'box') return x * y * z;
  if (shape === 'sphere') {
    if (x !== y || x !== z) throw new RangeError('sphere richiede size [d,d,d]');
    return Math.PI * x ** 3 / 6;
  }
  if (shape !== 'cylinder' && shape !== 'capsule' && shape !== 'torus')
    throw new TypeError('shape deve essere box, sphere, cylinder, capsule o torus');
  if (x !== z) throw new RangeError(`${shape} richiede size [d,h,d]`);
  if (shape === 'cylinder') return Math.PI * (x / 2) ** 2 * y;
  if (shape === 'capsule') {
    if (y < x) throw new RangeError('capsule richiede altezza totale h >= d');
    return Math.PI * (x / 2) ** 2 * (y - x) + Math.PI * x ** 3 / 6;
  }
  // Toro ad anello. Diametro della linea centrale x - y, diametro del tubo y.
  if (x <= 2 * y) throw new RangeError('torus richiede diametro esterno d > 2*h');
  return Math.PI * (x - y) * Math.PI * (y / 2) ** 2;
}
