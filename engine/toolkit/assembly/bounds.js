// Each row of M projects a local point onto one world axis. All five shapes
// have central symmetry, so the two support distances are equal on that axis.
export function bounds(shape, center, size, M) {
  const [w, h, d] = size;
  const half = M.map(([x, y, z]) => {
    switch (shape) {
      case 'box': return (Math.abs(x) * w + Math.abs(y) * h + Math.abs(z) * d) / 2;
      case 'sphere': return w / 2 * Math.hypot(x, y, z);
      case 'cylinder': return w / 2 * Math.hypot(x, z) + h / 2 * Math.abs(y);
      // A sphere swept along a Y segment or around a circle in XZ.
      case 'capsule': return w / 2 * Math.hypot(x, y, z) + (h - w) / 2 * Math.abs(y);
      case 'torus': return h / 2 * Math.hypot(x, y, z) + (w - h) / 2 * Math.hypot(x, z);
      default: throw new RangeError('Forma non supportata per gli ingombri');
    }
  });
  return {
    min: center.map((v, i) => v - half[i]),
    max: center.map((v, i) => v + half[i])
  };
}
