import { fromAssembly } from '../../solids/assembly.js'

const minimum = { mm:0.1, cm:0.01, m:0.0001 }

// A difference such as 0.3 - 0.2 may lie a few ulps below the inclusive
// lower bound. Keep the same sizes in both outputs, checks and volumes.
export function bridgeSize(part, unit, where, innerRadius) {
  const threshold = minimum[unit]
  let corrected = false
  part.size = part.size.map((n,k) => {
    if (n >= threshold || !Number.isFinite(n)) return n
    // At a sleeve wall the subtraction of similar radii can lose precision.
    // Test the threshold in the original radial frame too. Never relax the
    // bound for a direct dimension or for a distinct, thinner apothem.
    const sameApothem = k === 0 && innerRadius !== undefined &&
      innerRadius + n === innerRadius + threshold &&
      threshold - n <= 32 * Number.EPSILON * threshold
    if (!sameApothem && threshold - n > 8 * Number.EPSILON * threshold)
      throw new RangeError(where + '.size[' + k + '] = ' + n + ' ' + unit + ', solids richiede almeno 0.1 mm')
    corrected = true
    return threshold
  })
  return corrected
}

export function asSolids({unit,objects,count}) {
  try {
    return fromAssembly({unit,objects,count})
  } catch (error) {
    throw new RangeError('assembly.solids: ' + error.message, {cause:error})
  }
}
