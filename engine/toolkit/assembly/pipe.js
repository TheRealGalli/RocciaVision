// Tubo pieno per segmenti. Le sfere ai vertici si sovrappongono ai cilindri.
// Prima i tratti in ordine di percorso, poi i raccordi nello stesso ordine.
export function pipe(path, radius, ends = 'flat') {
  if (!Array.isArray(path) || path.length < 2 || path.length > 129)
    throw new RangeError('pipe.path richiede da 2 a 129 punti XYZ');
  if (!Number.isFinite(radius) || radius < 1e-9 || radius > 5e5)
    throw new RangeError('pipe.radius deve essere tra 1e-9 e 500000 (diametro massimo 1e6)');
  if (ends !== 'flat' && ends !== 'round')
    throw new TypeError('pipe.ends deve essere flat o round');

  const d = 2 * radius;
  const pieces = [];
  for (const [i, point] of path.entries()) {
    if (!Array.isArray(point) || point.length !== 3 || ![...point].every(Number.isFinite))
      throw new TypeError(`pipe.path[${i}] richiede tre coordinate finite`);
    if (i === 0) continue;
    const start = path[i - 1];
    const delta = point.map((n, k) => n - start[k]);
    const h = Math.hypot(...delta);
    if (h < 1e-9 || h > 1e6)
      throw new RangeError(`pipe.path tratto ${i - 1}–${i} fuori lunghezza 1e-9..1e6`);
    pieces.push({
      shape: 'cylinder',
      center: start.map((n, k) => n + delta[k] / 2),
      size: [d, h, d],
      axis: delta.map(n => n / h)
    });
  }
  const inset = ends === 'flat' ? 1 : 0;
  for (let i = inset; i < path.length - inset; i++)
    pieces.push({shape: 'sphere', center: [...path[i]], size: [d, d, d]});
  return pieces;
}
