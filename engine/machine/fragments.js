// Free flight after fracture. Each node represents one point mass and one
// particle part. Coordinates are SI in a right-handed world, +Y up.
// Projection removes internal deformation energy. No impacts or extra impulses.
import {MAX_JOINTS} from '../core/particle-motion.js'

function check(ok, message) {
  if (!ok) throw new RangeError('fragments: ' + message)
}

const zero = () => [0,0,0]
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const norm = a => Math.hypot(...a)
const mul = (a,k) => a.map(x => x*k)
const add = (a,b,k=1) => a.map((x,i) => x+k*b[i])
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u]
const eye = [[1,0,0],[0,1,0],[0,0,1]]

function list(a,min,max,label) {
  check(Array.isArray(a) && a.length>=min && a.length<=max &&
    Reflect.ownKeys(a).length===a.length+1, 'invalid length or sparse '+label)
  return Array.from({length:a.length},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(a,i)
    check(d?.enumerable && Object.hasOwn(d,'value'),'missing data in '+label)
    return d.value
  })
}
function vector(a) {
  const values=list(a,3,3,'XYZ')
  check(values.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e12),'XYZ outside ±1e12')
  return values
}

// Jacobi rotations on the symmetric inertia tensor. A line has two nonzero
// moments; the unconstrained axial spin is assigned its minimum-norm value 0.
function inverseInertia(tensor) {
  const A=tensor.map(row=>row.slice()), axes=eye.map(row=>row.slice())
  const peak=Math.max(A[0][0],A[1][1],A[2][2])
  for(let sweep=0;sweep<12;sweep++){
    let done=true
    for(const [i,j] of [[0,1],[1,2],[0,2]]){
      const xy=A[i][j]
      if(Math.abs(xy)<=peak*1e-16)continue
      done=false
      const angle=Math.atan2(2*xy,A[i][i]-A[j][j])/2
      const c=Math.cos(angle),s=Math.sin(angle)
      const rotate=rows=>{
        const a=rows[i],b=rows[j]
        rows[i]=add(mul(a,c),b,s)
        rows[j]=add(mul(b,c),a,-s)
      }
      rotate(axes)
      rotate(A)
      for(const row of A){
        const x=row[i],y=row[j]
        row[i]=c*x+s*y
        row[j]=c*y-s*x
      }
      A[i][j]=A[j][i]=0
    }
    if(done)break
  }
  const moments=A.map((row,i)=>row[i]>peak*1e-13?row[i]:0)
  const inverse=L=>axes.reduce((w,axis,i)=>moments[i]?add(w,axis,dot(L,axis)/moments[i]):w,zero())
  return {inverse,moments}
}

function project(indices,pos,vel,masses) {
  const mass=indices.reduce((s,i)=>s+masses[i],0)
  // Work about a nearby reference even for a small piece far from the origin.
  const relative=values=>{
    const ref=values[indices[0]]
    const diff=indices.map(i=>add(values[i],ref,-1))
    const offset=mul(diff.reduce((v,r,j)=>add(v,r,masses[indices[j]]),zero()),1/mass)
    return [add(ref,offset),diff.map(r=>add(r,offset,-1))]
  }
  const [center,arms]=relative(pos),[velocity,speeds]=relative(vel)
  let angularMomentum=zero(),internal=0
  const inertia=eye.map(zero)
  for(const [j,i] of indices.entries()){
    const m=masses[i],r=arms[j],v=speeds[j]
    internal+=.5*m*dot(v,v)
    angularMomentum=add(angularMomentum,cross(r,v),m)
    for(let k=0;k<3;k++){
      const a=r[(k+1)%3],b=r[(k+2)%3]
      inertia[k][k]+=m*(a*a+b*b)
      for(let l=0;l<k;l++){
        inertia[k][l]-=m*r[k]*r[l]
        inertia[l][k]=inertia[k][l]
      }
    }
  }
  const {inverse,moments}=inverseInertia(inertia)
  const omega=inverse(angularMomentum)
  const recovered=inertia.map(row=>dot(row,omega))
  const rotation=.5*dot(omega,angularMomentum)
  const linear=.5*mass*dot(velocity,velocity)
  const scale=Math.sqrt(2*internal*Math.max(...moments))
  check(norm(add(recovered,angularMomentum,-1))<=scale*1e-8 &&
    rotation>=0 && rotation<=internal*(1+1e-9),'ill-conditioned inertia or unresolved spin')
  const body={mass,center,velocity,momentum:mul(velocity,mass),angularMomentum,omega,inertia,
    inputEnergy:linear+internal,rigidEnergy:linear+rotation,discardedEnergy:Math.max(0,internal-rotation)}
  return {body,inverse,moments}
}

// Torque-free Euler top. Body angular momentum p satisfies p' = p × I⁺p.
// Implicit midpoint conserves both quadratic invariants. Its paired Cayley
// quaternion carries p back to the same constant angular momentum in world axes.
function orientation({body:{angularMomentum:L,omega},inverse,moments},budget) {
  const speed=norm(omega)
  const principal=norm(cross(L,omega))<=1e-12*norm(L)*speed
  const rate=norm(L)/Math.min(...moments.filter(Boolean))
  let p=L, q=[0,0,0,1]
  return (time,dt)=>{
    if(!time||!speed)return [0,0,0,1]
    if(principal){
      check(dt*speed<Math.PI,'increase fps to resolve spin')
      return [...mul(omega,Math.sin(time*speed/2)/speed),Math.cos(time*speed/2)]
    }
    const n=Math.max(1,Math.ceil(dt*rate/.01))
    check((budget.steps+=n)<=200000,'too many spin substeps, shorten flight or split groups')
    const h=.5*dt/n
    let travel=0
    for(let i=0;i<n;i++){
      let mid=p
      for(let j=0;j<12;j++){
        const next=add(p,cross(mid,inverse(mid)),h)
        const err=norm(add(next,mid,-1))
        mid=next
        if(err<=1e-15*norm(p))break
        check(j<11,'spin solve failed')
      }
      const u=mul(inverse(mid),h)
      travel+=2*Math.atan(norm(u))
      check(travel<Math.PI,'increase fps to resolve spin')
      p=add(p,cross(mid,u),2)
      const v=q.slice(0,3)
      const product=[...add(add(v,u,q[3]),cross(v,u)),q[3]-dot(v,u)]
      q=mul(product,1/norm(product))
    }
    return q
  }
}

/**
 * groups partitions all zero-based node indices. Every partId is unique.
 * At t=0 particle coordinates must be in the same frame as positions * scale
 * (cloud units per metre). Energies in J at release, angular momentum about
 * each moving centre in kg m²/s. The renderer interpolates between samples.
 */
export function fragments(config) {
  const allowed=['groups','positions','velocities','masses','partIds','gravity','seconds','fps','scale']
  check(config && typeof config==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(config)),
    'expected a JSON object')
  const input=Object.create(null)
  for(const key of Reflect.ownKeys(config)){
    const d=Object.getOwnPropertyDescriptor(config,key)
    check(allowed.includes(key)&&d.enumerable&&Object.hasOwn(d,'value')&&d.value!==undefined,'unknown or invalid field')
    input[key]=d.value
  }
  const {seconds=1,fps=60,scale=1}=input
  check(Number.isFinite(seconds)&&seconds>0&&seconds<=900,'seconds must be in (0,900]')
  check(Number.isFinite(fps)&&fps>=1&&fps<=480,'fps must be in [1,480]')
  check(Number.isFinite(scale)&&scale>0&&scale<=1e12,'invalid scale')
  const gravity=vector(input.gravity===undefined?[0,-9.81,0]:input.gravity)
  const positions=list(input.positions,1,4096,'positions').map(vector),n=positions.length
  const velocities=list(input.velocities,n,n,'velocities').map(vector)
  const masses=list(input.masses,n,n,'masses')
  check(masses.every(m=>Number.isFinite(m)&&m>=1e-15&&m<=1e15),'masses must be in [1e-15,1e15] kg')
  const ids=list(input.partIds,n,n,'partIds')
  check(ids.every(i=>Number.isInteger(i)&&i>=0&&i<=0xffffff)&&new Set(ids).size===n,'invalid or duplicate partIds')
  const seen=new Set(),motion=[],bodies=[],budget={steps:0}
  const groups=list(input.groups,1,MAX_JOINTS,'groups').map(raw=>{
    const nodes=list(raw,1,n,'group')
    for(const i of nodes){
      check(Number.isInteger(i)&&i>=0&&i<n&&!seen.has(i),'invalid or duplicate node')
      seen.add(i)
    }
    const ranges=[]
    for(const id of nodes.map(i=>ids[i]).sort((a,b)=>a-b)){
      if(ranges.at(-1)?.lastPart===id-1)ranges.at(-1).lastPart=id
      else ranges.push({firstPart:id,lastPart:id})
    }
    return {nodes,ranges}
  })
  check(seen.size===n,'groups must cover all nodes')
  const tracks=groups.reduce((s,g)=>s+g.ranges.length,0)
  let intervals=Math.max(1,Math.ceil(seconds*fps))
  if((intervals-1)/fps>=seconds)intervals--
  check(tracks<=MAX_JOINTS&&tracks*(intervals+1)<=32768,'too many part ranges or poses')
  const times=Array.from({length:intervals+1},(_,i)=>i===intervals?seconds:i/fps)
  for(const {nodes,ranges} of groups){
    const state=project(nodes,positions,velocities,masses)
    const rotate=orientation(state,budget)
    const {center,velocity}=state.body
    const poses=times.map((t,i)=>{
      const xyz=mul(add(add(center,velocity,t),gravity,.5*t*t),scale)
      check(xyz.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e8),'centre outside native range')
      return [...xyz,...rotate(t,i?t-times[i-1]:0)]
    })
    bodies.push({...state.body,nodes})
    for(const range of ranges)motion.push({...range,rigid:{fps,times,poses}})
  }
  return {seconds,fps,scale,bodies,set:{motion}}
}
