// Profilo pieno [quota Y, raggio]. Un cilindro esatto per tratto costante.
// Nei tratti conici il raggio è quello del punto medio di ciascuna fascia.
export function lathe(profile, slices = 4) {
  if (!Array.isArray(profile) || profile.length < 2 || profile.length > 65)
    throw new TypeError('lathe.profile richiede da 2 a 65 coppie [y, raggio]');
  if (!Number.isInteger(slices) || slices < 1 || slices > 16)
    throw new RangeError('lathe.slices deve essere un intero da 1 a 16');

  const parts = [];
  for (let i = 0; i < profile.length; i++) {
    const point = profile[i];
    if (!Array.isArray(point) || point.length !== 2 ||
        !Number.isFinite(point[0]) || !Number.isFinite(point[1]))
      throw new TypeError(`lathe.profile[${i}] richiede due numeri finiti [y, raggio]`);
    const [y, r] = point;
    if (Math.abs(y) > 1e6 || (r !== 0 && (r < 1e-9 || r > 5e5)))
      throw new RangeError(`lathe.profile[${i}] richiede |y| ≤ 1e6 e raggio zero o tra 1e-9 e 5e5`);
    if (i === 0) continue;

    const [y0, r0] = profile[i - 1];
    if (y <= y0 || y - profile[0][0] > 1e6)
      throw new RangeError(`lathe.profile[${i}] richiede quote Y crescenti e altezza totale ≤ 1e6`);
    if (r0 === 0 && r === 0)
      throw new RangeError(`lathe.profile[${i}] non ammette due raggi nulli consecutivi`);
    const count = r0 === r ? 1 : slices;
    const h = (y - y0) / count;
    if (h < 1e-9) throw new RangeError(`lathe.profile[${i}] produce fasce più basse di 1e-9`);
    for (let j = 0; j < count; j++) {
      const t = (j + 0.5) / count;
      const d = 2 * ((1 - t) * r0 + t * r);
      if (d < 1e-9) throw new RangeError(`lathe.profile[${i}] produce diametri inferiori a 1e-9`);
      parts.push({ shape: 'cylinder', center: [0, y0 + (j + 0.5) * h, 0], size: [d, h, d] });
    }
  }
  return parts;
}
