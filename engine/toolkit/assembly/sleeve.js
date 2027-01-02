import { axisAngle, apply } from './rotation.js'

// A sector with apothem r on the bore and apothem R*cos(pi/n) outside
// fits inside a tangential box. Adjacent boxes overlap, leaving a true
// through hole. The inner polygon circumscribes the requested clear bore,
// the outer polygon is inscribed in the requested envelope.
export function sleeve(innerRadius, outerRadius, height, segments = 24) {
  if (!Number.isInteger(segments) || segments < 6 || segments > 128)
    throw new RangeError('sleeve.segments richiede un intero da 6 a 128')
  if (!(innerRadius >= 1e-9 && innerRadius < outerRadius && outerRadius <= 5e5))
    throw new RangeError('sleeve richiede 1e-9 ≤ innerRadius < outerRadius ≤ 500000')
  const half = Math.PI / segments
  const apothem = outerRadius * Math.cos(half)
  const width = apothem - innerRadius
  if (width < 1e-9)
    throw new RangeError('sleeve troppo sottile per la suddivisione scelta, aumentare segments o spessore')
  const size = [width, height, 2 * outerRadius * Math.sin(half)]
  const parts = Array.from({ length: segments }, (_, i) => {
    const matrix = axisAngle([0,1,0], i * 360 / segments)
    return { shape: 'box', size, matrix, center: apply(matrix, [innerRadius + width / 2, 0, 0]) }
  })
  // The maximum radial departure is on the outside as innerRadius < apothem.
  return { parts, deviation: outerRadius - apothem }
}
