import { apply, axisAngle, euler } from './rotation.js'

// Local joint J acts before the node's fixed mounting transform. A displaced
// hinge uses q' = Rq + pivot - R*pivot. Slider travel is signed along +axis.
export function joint(spec, where, value, vec) {
  const fail = why => { throw new RangeError(where + '.joint ' + why) }
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) fail('richiede un oggetto')
  const {kind, limits} = spec
  if (kind !== 'revolute' && kind !== 'prismatic') fail('richiede kind revolute o prismatic')
  for (const k of Object.keys(spec)) {
    if (!['kind','axis','value','limits'].includes(k) && !(kind === 'revolute' && k === 'pivot'))
      fail('campo non ammesso ' + k)
  }
  const input = vec(spec.axis, where + '.joint.axis')
  const scale = Math.max(...input.map(Math.abs))
  if (!scale) fail('asse nullo')
  const direction = input.map(n => n / scale)
  const length = Math.hypot(...direction)
  const axis = direction.map(n => n / length)
  const amount = value(spec.value, where + '.joint.value')
  if (Math.abs(amount) > 1e6) fail('value supera ±1000000')
  const range = limits === undefined ? null : vec(limits, where + '.joint.limits', 2)
  if (range && range[0] > range[1]) fail('limits richiede minimo ≤ massimo')
  if (range && (amount < range[0] || amount > range[1])) fail('value fuori corsa ' + range.join('..'))
  const pivot = spec.pivot === undefined ? [0,0,0] : vec(spec.pivot, where + '.joint.pivot')
  const spin = kind === 'revolute'
  const matrix = spin ? axisAngle(axis, amount) : euler([0,0,0])
  const shift = spin ? apply(matrix, pivot).map((v,i) => pivot[i]-v) : axis.map(n => n*amount)
  return { kind, axis, pivot, value:amount, limits:range, matrix, shift }
}
