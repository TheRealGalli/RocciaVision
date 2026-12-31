import {c2Profile} from './curve-c2.js'
// One shot, two contacts. Seconds are local to the shot, independent of cue
// retiming. Keep this producer stateless so scrubbing or replay is lossless.
const fail = message => { throw Error('motionPhrase: ' + message) }
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const xyz = [-1e6, 1e6], angle = [-36000, 36000], unit = [0, 1]
const bounds = {
  'camera.turn':angle, 'camera.roll':angle, 'camera.tilt':[-90,90],
  'camera.distance':[16,1e6], 'camera.lens':[1,1e6], 'camera.focus':[1,1e6],
  'camera.x':xyz, 'camera.y':xyz, 'camera.z':xyz,
  'set.turn':angle, 'set.tilt':angle, 'set.roll':angle,
  'set.x':xyz, 'set.y':xyz, 'set.z':xyz, 'set.scale':[0,1e6],
  'set.morph':unit, 'set.ring':unit, 'set.scatter':unit, 'set.coil':unit, 'set.wave':unit
}

// Same weighted harmonic mean as directAct in particle-score.js. A direction
// change or a plateau forces a shared zero tangent at that junction.
function tangent(h,k,a,b) {
  if (!a || !b || Math.sign(a) !== Math.sign(b)) return 0
  return 3*(h+k)/((2*k+h)/a+(k+2*h)/b)
}

// Speed is quadratic in the local fraction u. Check the endpoints and its
// interior extremum instead of sampling frames, which can miss a short peak.
function peak(d,left,right) {
  const a = 3*(left+right-2*d), b = 6*d-4*left-2*right
  const u = a ? -b/(2*a) : 0
  return Math.max(Math.abs(left), Math.abs(right),
    u > 0 && u < 1 ? Math.abs((a*u+b)*u+left) : 0)
}

function measure(values, spans) {
  const mean = spans.map((h,i) => (values[i+1]-values[i])/h)
  const velocity = [0, tangent(spans[0],spans[1],mean[0],mean[1]),
    tangent(spans[1],spans[2],mean[1],mean[2]), 0]
  const peakSpeed = mean.map((d,i) => peak(d,velocity[i],velocity[i+1]))
  return {hold:mean[1]===0,velocity,peakSpeed}
}

export function motionPhrase(input) {
  if (!object(input)) fail('expected an object')
  for (const key of Object.keys(input))
    if (!['duration','first','second','fps','axes','easing'].includes(key)) fail('unknown field '+key)
  const {duration,first,second,fps=30,axes,easing='pchip'} = input
  if (!['pchip','c2'].includes(easing)) fail('easing must be pchip or c2')
  if (![first,second,duration].every(Number.isFinite) ||
      !(0 < first && first < second && second < duration && duration <= 900))
    fail('use local seconds with 0 < first < second < duration <= 900')
  if (!Number.isFinite(fps) || fps < 12 || fps > 60) fail('fps must be in [12,60]')
  if (!object(axes) || !Object.keys(axes).length) fail('axes needs at least one numeric control')

  const times = [0, first, second, duration]
  const spans = [first, second-first, duration-second]
  const frames = Math.round(duration*fps)
  if (frames < 1 || spans.some(length => length < 1e-6)) fail('time intervals too small')
  const curves = [], metrics = {}, warnings = []
  const nearest = t => Math.min(frames-1,Math.round(t*fps))
  const clock = {duration,first,second,fps,frames,firstFrame:nearest(first),secondFrame:nearest(second)}
  if (clock.firstFrame === clock.secondFrame) warnings.push('Both accents share one frame')
  if (spans.some(h => h*fps < 2-1e-9)) warnings.push('A phase spans fewer than two frame intervals')
  if (second*fps >= frames-1) warnings.push('No frame after the second accent')
  for (const [target,raw] of Object.entries(axes)) {
    if (!Object.hasOwn(bounds,target)) fail('unsupported axis '+target)
    const [min,max] = bounds[target]
    if (!Array.isArray(raw) || ![3,4].includes(raw.length) ||
        !Array.from(raw).every(x => Number.isFinite(x) && x >= min && x <= max))
      fail(target+' needs 3 or 4 values in ['+min+', '+max+']')
    const values = raw.length === 3 ? [raw[0],raw[1],raw[1],raw[2]] : raw
    const keys = times.map((t,i) => [t,values[i]])
    curves.push({target,time:'t',easing,keys})
    if (easing==='c2') {
      const {velocity,peakSpeed} = c2Profile(keys)
      metrics[target] = {hold:values[1]===values[2],velocity,peakSpeed}
    } else metrics[target] = measure(values,spans)
    const m = metrics[target]
    if (!m.peakSpeed.some(Boolean)) warnings.push(target+' stays still throughout')
    else if (!m.hold && m.peakSpeed[1] >= Math.min(m.peakSpeed[0],m.peakSpeed[2]))
      warnings.push(target+' has no lower peak speed between accents than on both sides')
  }
  return {curves,clock,metrics,warnings}
}
