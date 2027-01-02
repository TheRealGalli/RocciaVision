// Static scenes and keyframes share the same units, bounds and shape rules.
const place = [-1e6, 1e6]
const extent = [1e-4, 1e6]
const vectors = {absorption:[0,1e5], eye:place, target:place, up:place, center:place, rotation:place, position:place, size:extent}
const ranges = {
  fov:[1,175], aperture:[0,1e4], focus:extent, roughness:[0,1], metalness:[0,1],
  emission:[0,1e5], power:[0,1e8], radius:[0,1e6], ambient:[0,100], exposure:[-20,20],
  round:[0,5e5], transmission:[0,1], ior:[1,3]
}

export function number(v, min, max, where, integer=false) {
  if (!Number.isFinite(v) || integer && !Number.isInteger(v) || v < min || v > max)
    throw new RangeError(where + ': expected ' + (integer ? 'integer' : 'number') + ' in [' + min + ', ' + max + ']')
  return v
}

// Accept JSON data only. Do not execute accessors or accept missing elements.
export function list(v, min, max, where) {
  if (!Array.isArray(v) || Object.getPrototypeOf(v) !== Array.prototype || v.length < min ||
      v.length > max || Reflect.ownKeys(v).length !== v.length + 1)
    throw new TypeError(where + ': expected array of length ' + min + '..' + max)
  for (let i=0; i<v.length; i++) {
    const d = Object.getOwnPropertyDescriptor(v, i)
    if (!d?.enumerable || !Object.hasOwn(d, 'value')) throw new TypeError(where + ': expected dense JSON array')
  }
  return v
}

export function value(name, v, where=name) {
  if (Object.hasOwn(ranges, name)) return number(v, ...ranges[name], where)
  if (Object.hasOwn(vectors, name)) {
    return list(v, 3, 3, where).map((n, i) => number(n, ...vectors[name], where + '[' + i + ']'))
  }
  if (name === 'color') {
    if (typeof v !== 'string' || !/^#[\da-fA-F]{6}$/.test(v)) throw new TypeError(where + ': expected #rrggbb')
    return v.toLowerCase()
  }
  if (name === 'id') {
    if (typeof v !== 'string' || !/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/.test(v) ||
        v === 'prototype' || Object.hasOwn(Object.prototype, v))
      throw new TypeError(where + ': invalid id')
    return v
  }
  throw new TypeError(where + ': unknown field')
}

export function checkCamera({eye,target,up}, where='camera') {
  const x = target[0]-eye[0], y = target[1]-eye[1], z = target[2]-eye[2]
  const [a,b,c] = up
  const length = Math.hypot(x,y,z), vertical = Math.hypot(a,b,c)
  if (length < 1e-5) throw new RangeError(where + '.eye: too close to target')
  if (vertical < 1e-6 || Math.hypot(y*c-z*b, z*a-x*c, x*b-y*a) <= 1e-6*length*vertical)
    throw new RangeError(where + '.up: must be nonzero and not parallel to the viewing direction')
}

export function checkObject({shape,size,round=0}, where='object') {
  const [x,y,z] = size
  if (shape === 'torus' && (x !== z || x <= 2*y))
    throw new RangeError(where + '.size: torus requires x = z > twice the tube diameter y')
  if (shape === 'capsule' && (x !== z || x > y))
    throw new RangeError(where + '.size: capsule requires x = z <= total height y')
  if (round !== 0 && (shape !== 'box' || round > Math.min(x,y,z)/2))
    throw new RangeError(where + '.round: bevel only on a box, at most half the shortest side')
}
