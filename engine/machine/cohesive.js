// Quasistatic axial mode-I cohesive law. Same nodes, bonds and prescribed XYZ
// increments as fracture.js. Opening in m, scalar tensile force in N, energy
// in J. Compression always uses the undamaged stiffness, including on closure
// after separation. No friction, inertia, bending or equilibrium solve.
const fields = ['nodes','bonds','frames','area','young','strength','toughness']

function check(ok, message) {
  if (!ok) throw new RangeError('cohesive: ' + message)
}

function finite(x, name) {
  check(Number.isFinite(x), name + ' must be finite')
  return x
}

function positive(x, name) {
  check(finite(x,name) > 0, name + ' must be positive')
  return x
}

function data(obj, key) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  check(d?.enumerable && Object.hasOwn(d, 'value'), 'expected JSON data for ' + String(key))
  return d.value
}

function list(a, name, min, max = min) {
  check(Array.isArray(a) && a.length >= min && a.length <= max &&
    Reflect.ownKeys(a).length === a.length + 1, name + ' requires ' + min + '..' + max + ' dense entries')
  return Array.from({length:a.length}, (_,i) => data(a,i))
}

function xyz(a) {
  return list(a,'XYZ',3).map(v => finite(v,'coordinate'))
}

function groups(n, bonds) {
  const parent = new Int32Array(n).fill(-1)
  function root(i) {
    while (parent[i] >= 0) i = parent[i]
    return i
  }
  for (const {a,b,broken} of bonds) {
    if (broken) continue
    let x = root(a), y = root(b)
    if (x === y) continue
    if (parent[x] > parent[y]) [x,y] = [y,x]
    parent[x] += parent[y]
    parent[y] = x
  }
  const islands = new Map()
  for (let i=0; i<n; i++) {
    const id = root(i)
    if (!islands.has(id)) islands.set(id,[])
    islands.get(id).push(i)
  }
  return [...islands.values()]
}

// Rationalise norm(r+v) - norm(r) to keep sub-ulp extensions measurable.
function opening({a,b,r,length}, u) {
  const x = u[b][0]-u[a][0], y = u[b][1]-u[a][1], z = u[b][2]-u[a][2]
  const now = Math.hypot(r[0]+x, r[1]+y, r[2]+z)
  if (Math.max(Math.abs(x),Math.abs(y),Math.abs(z)) > length*.1) return now-length
  return (x*(2*(r[0]/length)+x/length) + y*(2*(r[1]/length)+y/length) +
    z*(2*(r[2]/length)+z/length))/(1+now/length)
}

export function cohesive(config) {
  check(config && typeof config==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(config)) &&
    Reflect.ownKeys(config).every(k=>fields.includes(k)), 'expected only ' + fields.join(', '))
  const nodes = list(data(config,'nodes'),'nodes',1,4096).map(xyz)
  const pairs = list(data(config,'bonds'),'bonds',0,16384)
  const steps = list(data(config,'frames'),'frames',0,4096)
  const n = nodes.length
  check((n+pairs.length)*steps.length<=1e6, 'max 1000000 node and bond samples')
  const area = positive(data(config,'area'),'area (m²)')
  const young = positive(data(config,'young'),'young (Pa)')
  const strength = positive(data(config,'strength'),'strength (Pa)')
  const toughness = positive(data(config,'toughness'),'toughness (J/m²)')
  const peak = positive(strength*area,'peak force')
  const surface = positive(toughness*area,'rupture energy')
  // Area under the entire triangular force-opening curve is Gc*A.
  const end = positive(2*(toughness/strength),'rupture opening')
  const seen = new Set()
  const bonds = pairs.map((pair,i)=>{
    const [a,b] = list(pair,'bond',2)
    check(a!==b && [a,b].every(v=>Number.isInteger(v) && v>=0 && v<n), 'invalid bond '+i)
    const key = Math.min(a,b)*n+Math.max(a,b)
    check(!seen.has(key), 'duplicate bond '+i)
    seen.add(key)
    const r = nodes[b].map((v,k)=>v-nodes[a][k])
    const length = positive(Math.hypot(...r),'rest length')
    const stiffness = positive((young*area)/length,'stiffness')
    const start = positive(peak/stiffness,'damage onset')
    check(end-start > end*32*Number.EPSILON, 'toughness too low for bilinear softening at bond '+i)
    return {a,b,r,length,stiffness,start,max:0,broken:false}
  })

  const u = nodes.map(()=>[0,0,0]), correction = nodes.map(()=>[0,0,0])
  const broken = []
  let dissipated = 0
  const frames = steps.map((step,index)=>{
    const positions = list(step,'frame '+index,n).map((vector,i)=>xyz(vector).map((value,k)=>{
      const increment = value-correction[i][k]
      const next = finite(u[i][k]+increment,'displacement')
      correction[i][k] = (next-u[i][k])-increment
      u[i][k] = next
      return finite(nodes[i][k]+next,'position')
    }))
    const openings = [], forces = [], damage = [], newlyBroken = []
    let elastic = 0
    dissipated = 0
    for (const [i,bond] of bonds.entries()) {
      const {stiffness,start} = bond
      const d = finite(opening(bond,u),'opening')
      openings.push(d)
      bond.max = Math.max(bond.max,d)
      if (!bond.broken && bond.max >= end*(1-4*Number.EPSILON)) {
        bond.broken = true
        broken.push(i)
        newlyBroken.push(i)
      }
      // Unloading/reloading follows a secant to the largest prior opening.
      // Dissipation there is integrated envelope work minus recoverable
      // triangle 1/2 F(max)*max. This remains exact on skipped breakpoints.
      const m = bond.broken ? end : Math.max(start,bond.max)
      const progress = (m-start)/(end-start)
      const remaining = ((end-m)/(end-start))*(start/m)
      damage.push(Math.min(1,((m-start)/m)*(end/(end-start))))
      const force = finite((d<0 ? stiffness : stiffness*remaining)*d,'force')
      forces.push(force)
      elastic += 0.5*force*d
      dissipated += surface*progress
    }
    const work = finite(elastic+dissipated,'work')
    return {nodes:positions,openings,forces,damage,elastic,dissipated,work,
      newlyBroken,broken:broken.slice(),groups:groups(n,bonds)}
  })
  return {frames,groups:frames.at(-1)?.groups ?? groups(n,bonds),broken,dissipated}
}
