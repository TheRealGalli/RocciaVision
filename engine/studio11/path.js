// Polyline, right-handed XYZ. Distances and both section radii use the
// input length unit. Transport follows every edge, independently of sampling.
import { isProxy } from 'node:util/types'

export const example = {
  points: [[0,0,0],[3,0,0],[3,2,1],[0,2,0]],
  closed: true, count: 32, repeat: 8, up: [0,1,0],
  sections: [[.1,.2],[.2,.25],[.15,.2],[.1,.15]]
}

const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u]
const norm = v => Math.hypot(...v)
const scaled = (v,k) => v.map(x => x*k)
const add = (a,b,k=1) => a.map((x,i) => x+k*b[i])
const unit = v => scaled(v,1/norm(v))
const lerp = (a,b,t) => a.map((x,i) => x+(b[i]-x)*t)
const orthogonal = (v,t) => unit(cross(cross(t,v),t))
const angle = (a,b,axis) => Math.atan2(dot(axis,cross(a,b)),dot(a,b))
const basis = [[1,0,0],[0,1,0],[0,0,1]]

function check(ok, message) {
  if (!ok) throw new RangeError('path: ' + message)
}

function data(obj,key,label) {
  const d = Object.getOwnPropertyDescriptor(obj,key)
  check(d?.enumerable && Object.hasOwn(d,'value'),label + ' richiede valori JSON')
  return d.value
}

function list(a,min,max,label) {
  check(!isProxy(a) && Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype &&
    a.length >= min && a.length <= max && Reflect.ownKeys(a).length === a.length+1,
    label + ' richiede un array denso di lunghezza ' + min + '..' + max)
  return Array.from({length:a.length},(_,i) => data(a,i,label))
}

function xyz(a,label) {
  const v = list(a,3,3,label)
  check(v.every(n => Number.isFinite(n) && Math.abs(n) <= 1e6),label + ' richiede coordinate XYZ entro ±1000000')
  return v
}

function section(v,label) {
  const pair = typeof v === 'number' ? [v,v] : list(v,2,2,label)
  check(pair.every(r => Number.isFinite(r) && r >= 1e-9 && r <= 1e6),
    label + ' richiede raggi tra 1e-9 e 1000000')
  return pair
}

function parse(input) {
  check(input && typeof input === 'object' && !isProxy(input) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(input)), 'atteso un oggetto JSON')
  const opts = Object.create(null)
  for (const key of Reflect.ownKeys(input)) {
    check(['points','closed','count','repeat','up','sections','radius'].includes(key),'campo sconosciuto ' + String(key))
    opts[key] = data(input,key,key)
    check(opts[key] !== undefined,key + ' non definito')
  }
  const {closed=false, count=64, repeat, up=[0,1,0]} = opts
  check(typeof closed === 'boolean','closed deve essere booleano')
  const minimum = closed ? 3 : 2
  check(Number.isInteger(count) && count >= minimum && count <= 4096,'count fuori intervallo ' + minimum + '..4096')
  check(repeat === undefined || (Number.isInteger(repeat) && repeat >= 1 && repeat <= 1024),
    'repeat deve essere un intero 1..1024')
  const points = list(opts.points,minimum,1024,'points').map((p,i) => xyz(p,'points['+i+']'))
  const n = points.length
  check(opts.radius === undefined || opts.sections === undefined,'scegliere radius oppure sections')
  const radii = opts.sections !== undefined
    ? list(opts.sections,n,n,'sections').map((s,i) => section(s,'sections['+i+']'))
    : points.map(() => section(opts.radius === undefined ? 1 : opts.radius,'radius'))
  if (closed && points[0].every((x,i) => x === points[n-1][i])) {
    check(n > 3,'servono almeno tre punti per chiudere il percorso')
    check(radii[0].every((r,i) => r === radii[n-1][i]),'sections diverse alla chiusura')
    points.pop()
    radii.pop()
  }
  const hint = xyz(up,'up')
  check(norm(hint) >= 1e-12,'up nullo o troppo piccolo')
  return {points,radii,closed,count,repeat,up:unit(hint)}
}

// Shortest rotation between adjacent directions, followed by a projection
// that removes accumulated roundoff. Antiparallel corners are rejected below.
function transport(v,a,b) {
  const axis = cross(a,b), s = norm(axis), c = dot(a,b)
  if (s < 1e-15) return orthogonal(v,b)
  const k = scaled(axis,1/s)
  return orthogonal(add(add(scaled(v,c),cross(k,v),s),k,(1-c)*dot(k,v)),b)
}

function spin(v,t,theta) {
  return orthogonal(add(scaled(v,Math.cos(theta)),cross(t,v),Math.sin(theta)),t)
}

export function run(input) {
  const {points,radii,closed,count,repeat,up} = parse(input)
  const n = points.length, m = closed ? n : n-1
  const edges = [], lengths = [], stations = [0], warnings = []
  for (let i=0;i<m;i++) {
    const delta = add(points[(i+1)%n],points[i],-1)
    const length = norm(delta)
    check(length >= 1e-9,'segmento ' + i + ' nullo o più corto di 1e-9')
    lengths.push(length)
    edges.push(scaled(delta,1/length))
    stations.push(stations[i]+length)
  }
  const length = stations[m], eps = 8*Number.EPSILON*length
  check(lengths.every(l => l > 8*eps),'segmenti troppo piccoli rispetto alla lunghezza totale')
  const turns = []
  const tangents = points.map((_,i) => {
    if (!closed && (i === 0 || i === n-1)) return edges[i === 0 ? 0 : m-1]
    const before = edges[(i+m-1)%m], after = edges[i]
    const bisector = add(before,after)
    check(norm(bisector) > 1e-8,'inversione di 180 gradi o quasi al punto ' + i)
    const angleDeg = Math.atan2(norm(cross(before,after)),dot(before,after))*180/Math.PI
    turns.push({index:i,angleDeg})
    return unit(bisector)
  })
  if (turns.some(t => t.angleDeg > 150)) warnings.push('Svolta oltre 150 gradi, verificare la sezione alla giunzione')
  let seed = up
  if (norm(cross(seed,tangents[0])) < 1e-8) {
    seed = basis.reduce((a,b) => Math.abs(dot(b,tangents[0])) < Math.abs(dot(a,tangents[0])) ? b : a)
    warnings.push('up parallelo alla tangente iniziale, usato asse cartesiano alternativo')
  }
  const initial = orthogonal(seed,tangents[0])
  const vertexNormals = [initial], edgeNormals = []
  let current = initial
  for (let i=0;i<m;i++) {
    const next = (i+1)%n
    const onEdge = transport(current,tangents[i],edges[i])
    edgeNormals.push(onEdge)
    current = transport(onEdge,edges[i],tangents[next])
    if (next !== 0) vertexNormals.push(current)
  }
  // The missing roll belongs to the entire circuit, including the last
  // interval back to station zero. Positive angles follow the tangent.
  const closureTwistRad = closed ? angle(current,initial,tangents[0]) : 0
  const residualRad = closed ? angle(spin(current,tangents[0],closureTwistRad),initial,tangents[0]) : 0
  function frame(position,tangent,raw,d) {
    const normal = spin(raw,tangent,closureTwistRad*(d/length))
    return {position:[...position],tangent:[...tangent],normal,binormal:unit(cross(tangent,normal))}
  }
  const corner = i => frame(points[i],tangents[i],vertexNormals[i],stations[i])
  function sample(total) {
    const spacing = total === 1 ? 0 : length/(closed ? total : total-1)
    const frames = [], distances = [], sections = []
    let i = 0
    for (let j=0;j<total;j++) {
      const d = !closed && total > 1 && j === total-1 ? length : j*spacing
      while (i+1<m && d > stations[i+1]+eps) i++
      const k = (i+1)%n
      const vertex = Math.abs(d-stations[i]) <= eps ? i : Math.abs(d-stations[i+1]) <= eps ? k : -1
      distances.push(d)
      if (vertex !== -1) {
        frames.push(corner(vertex))
        sections.push([...radii[vertex]])
      } else {
        const t = (d-stations[i])/lengths[i]
        frames.push(frame(lerp(points[i],points[k],t),edges[i],edgeNormals[i],d))
        sections.push(lerp(radii[i],radii[k],t))
      }
    }
    return {count:total,spacing,frames,distances,sections}
  }
  const samples = sample(count)
  const joins = turns.map(({index,angleDeg}) => ({
    index, distance:stations[index], angleDeg,
    incoming:[...edges[(index+m-1)%m]], outgoing:[...edges[index]],
    section:[...radii[index]], frame:corner(index)
  }))
  const unsampled = joins.filter(j => Math.abs(j.distance - Math.round(j.distance/samples.spacing)*samples.spacing) > eps)
  if (unsampled.length) warnings.push('Vertici fuori campione, integrare joins per seguire tutti gli spigoli')
  return {closed,length,lengths,...samples,joins,
    ...(repeat === undefined ? {} : {repetitions:sample(repeat)}),
    diagnostics:{closureTwistRad,residualRad,unsampledJoins:unsampled.length,warnings}}
}
