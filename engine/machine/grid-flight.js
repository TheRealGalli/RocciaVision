import {advanceSwarm} from './swarm.js'

// Prescribed static E (V/m), B (T) at cubic cell centres in right-handed
// XYZ, +Y up, index x + nx*(y+ny*z). Positions in m relative to cell 0.
// Interpolate only inside the closed box of centres, including the two
// drift endpoints and Boris midpoint. A singleton axis stays at zero.
// No field feedback, material collisions or interface jump reconstruction.
const options = ['shape','dx','E','B','particles','hz','steps','every','gravity']
const fields = ['id','position','velocity','mass','charge']
const finite = Number.isFinite
const within = (n,lo,hi) => Number.isInteger(n) && n>=lo && n<=hi

function check(ok,msg) {
  if (!ok) throw new RangeError('gridFlight: '+msg)
}
function data(object,key) {
  const d=Object.getOwnPropertyDescriptor(object,key)
  check(d?.enumerable && Object.hasOwn(d,'value'),'expected JSON data at '+String(key))
  return d.value
}
function record(object,allowed) {
  check(object && typeof object==='object' &&
    [Object.prototype,null].includes(Object.getPrototypeOf(object)),'expected a plain object')
  const result=Object.create(null)
  for (const key of Reflect.ownKeys(object)) {
    check(allowed.includes(key),'unknown key '+String(key))
    result[key]=data(object,key)
  }
  return result
}
function list(array,n,label) {
  check(Array.isArray(array) && array.length===n && Reflect.ownKeys(array).length===n+1,
    label+' requires '+n+' entries')
  for (let i=0;i<n;i++) data(array,i)
  return array
}
function vector(value,label) {
  check(list(value,3,label).every(finite),label+' requires finite XYZ')
  return value
}

// Convex lerp without forming an overflowing difference for opposite signs.
function mix(a,b,t) {
  if (t===0 || a===b) return a
  if (t===1) return b
  return (a<0)!==(b<0) ? (1-t)*a+t*b : a+(b-a)*t
}

export function gridFlight(config) {
  const {shape,dx,E,B,particles,hz,steps,every=1,gravity=[0,0,0]}=record(config,options)
  const [nx,ny,nz]=vector(shape,'shape'), plane=nx*ny, cells=plane*nz
  check(shape.every(n=>within(n,1,64)) && cells<=32768,'shape must be 1..64 per axis, up to 32768 cells')
  const end=shape.map(n=>(n-1)*dx)
  check(finite(dx) && dx>0 && end.every(finite),'dx must be a positive finite spacing in metres')
  check(within(hz,1,1e6) && within(steps,0,100000) && Number.isSafeInteger(every) && every>=1,
    'expected integer hz (1..1000000), steps (0..100000) and every (>=1)')
  check(Array.isArray(particles) && within(particles.length,1,4096),'expected 1..4096 particles')
  const count=1+Math.ceil(steps/every)
  check(count<=4096 && count*particles.length<=32768,'too many samples, increase every')
  check(steps*particles.length<=500000,'work budget exceeded, reduce steps or particles')
  vector(gravity,'gravity')
  for (const [label,grid] of [['E',E],['B',B]]) {
    for (const v of list(grid,cells,label)) vector(v,label)
  }

  function bounds(p,step,id,stage) {
    for (let k=0;k<3;k++) {
      if (p[k]<0 || p[k]>end[k]) throw new RangeError(
        'gridFlight: '+id+' outside grid on '+'XYZ'[k]+' at step '+step+' ('+stage+')')
    }
  }
  const ids=new Set()
  let swarm=list(particles,particles.length,'particles').map(p=>{
    const {id,mass,charge,position,velocity}=record(p,fields)
    check(typeof id==='string' && id.trim() && !ids.has(id),'invalid or duplicate particle id')
    ids.add(id)
    check(finite(mass) && mass>0 && finite(charge),'expected positive mass and finite charge')
    bounds(vector(position,'position'),0,id,'start')
    return {id,mass,charge,position:position.slice(),velocity:vector(velocity,'velocity').slice()}
  })

  let tick=0,index=0,coarsePhase=false,coarseDrift=false
  const sx=nx>1?1:0, sy=ny>1?nx:0, sz=nz>1?plane:0
  function sample(p) {
    const body=swarm[index++]
    bounds(p,tick,body.id,'midpoint')
    const [x,y,z]=p.map((v,k)=>v===end[k]?shape[k]-1:v/dx)
    const i=Math.min(Math.floor(x),nx-1-sx)
    const j=Math.min(Math.floor(y),ny>1?ny-2:0)
    const k=Math.min(Math.floor(z),nz>1?nz-2:0)
    const a=i+nx*j+plane*k, tx=x-i, ty=y-j, tz=z-k
    function interpolate(grid) {
      function component(c) {
        const row=n=>mix(grid[n][c],grid[n+sx][c],tx)
        const layer=n=>mix(row(n),row(n+sy),ty)
        return mix(layer(a),layer(a+sz),tz)
      }
      return [component(0),component(1),component(2)]
    }
    const electric=interpolate(E), magnetic=interpolate(B)
    const peak=Math.max(...magnetic.map(Math.abs))
    if (peak && body.charge && Math.abs(body.charge/body.mass)*Math.hypot(...magnetic)/hz>.1)
      coarsePhase=true
    return {E:electric,B:magnetic}
  }

  const frames=[]
  function save() { frames.push({tick,time:tick/hz,particles:swarm}) }
  save()
  for (tick=1;tick<=steps;tick++) {
    index=0
    const next=advanceSwarm(swarm,1/hz,sample,gravity)
    for (let i=0;i<next.length;i++) {
      const p=next[i]
      bounds(p.position,tick,p.id,'end')
      if (!coarseDrift && Math.max(Math.hypot(...swarm[i].velocity),Math.hypot(...p.velocity))/hz>dx)
        coarseDrift=true
    }
    swarm=next
    if (tick%every===0 || tick===steps) save()
  }
  const warnings=[]
  if (coarsePhase) warnings.push('Under-resolved magnetic rotation: increase hz and compare trajectories.')
  if (coarseDrift) warnings.push('Travel exceeds a cell per step: increase hz to resolve field gradients.')
  return {hz,frames,final:frames.at(-1),warnings}
}
