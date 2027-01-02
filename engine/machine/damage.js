import {cohesive} from './cohesive.js'

// Free point masses (kg, m, m/s) with the mode-I law of cohesive.js.
// Compression is elastic while bonded. Once detached a pair is force-free,
// even on closure. No gravity, contact, bending, shear or external forcing.
const material = ['nodes','bonds','area','young','strength','toughness']
const fields = [...material,'masses','velocities','hz','steps','every']
const workLimit = 2000000

function check(ok, message) {
  if (!ok) throw new RangeError('damage: '+message)
}
function data(object,k) {
  const d=Object.getOwnPropertyDescriptor(object,k)
  check(d?.enumerable && Object.hasOwn(d,'value'),'expected JSON value for '+k)
  return d.value
}
function array(input,n,read) {
  check(Array.isArray(input) && input.length===n && Reflect.ownKeys(input).length===n+1,'expected dense array of length '+n)
  return Array.from({length:n},(_,i)=>read(data(input,i)))
}
function number(x) {
  check(Number.isFinite(x),'nonfinite quantity, check SI units and scales')
  return x
}

export function damage(config) {
  check(config && typeof config==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(config)) &&
    Reflect.ownKeys(config).every(k=>fields.includes(k)),'unexpected configuration')
  const base=Object.fromEntries(material.map(k=>[k,data(config,k)]))
  const {nodes,bonds,young,area,strength,toughness}=base
  const hz=data(config,'hz'),steps=data(config,'steps'),every=data(config,'every')
  check(Number.isInteger(hz) && hz>=1 && hz<=1e6 && Number.isInteger(steps) && steps>=0 &&
    steps<=100000 && Number.isSafeInteger(every) && every>=1,'invalid hz, steps or every')
  check(Array.isArray(nodes) && nodes.length<=128 && Array.isArray(bonds) && bonds.length<=512,'max 128 nodes and 512 bonds')
  const n=nodes.length, size=n+bonds.length, count=1+Math.ceil(steps/every)
  check(count<=4096 && count*size<=32768 && steps*size<=workLimit,'output or work budget exceeded')
  // Reuse topology, constitutive and JSON checks. Groups only need to be
  // rebuilt when a bond detaches, not at every velocity Verlet substep.
  const groupsFor=pairs=>cohesive({...base,bonds:pairs,frames:[]}).groups
  let groups=groupsFor(bonds)
  const masses=array(data(config,'masses'),n,x=>{
    check(number(x)>0 && Number.isFinite(1/x),'positive mass required')
    return x
  })
  const v=array(data(config,'velocities'),n,vec=>array(vec,3,number))
  const u=nodes.map(()=>[0,0,0]), a=nodes.map(()=>[0,0,0])
  const peak=area*strength, stop=2*(toughness/strength), surface=area*toughness
  const stiffness=nodes.map(()=>0)
  const links=bonds.map(([i,j])=>{
    const rest=nodes[j].map((x,k)=>x-nodes[i][k])
    const length=Math.hypot(...rest), K=young*area/length, start=peak/K
    // Include both tangent slopes. Twice the maximum mass-normalised
    // row sum bounds squared frequencies of the axial spring network.
    const slope=number(Math.max(K,peak/(stop-start)))
    for(const id of [i,j]) stiffness[id]=number(stiffness[id]+slope/masses[id])
    return {i,j,rest,length,K,start,travel:.1*Math.min(length,start,stop-start),max:start,broken:false}
  })
  const dt=1/hz, maxStep=Math.min(dt,.06/Math.sqrt(2*Math.max(...stiffness)))
  check(!steps || Math.ceil(dt/maxStep)<=1024,'increase hz for stiff links')
  const broken=[], frames=[]
  let elastic=0,dissipated=0,substeps=0,remaining=bonds.length

  function forces() {
    for(const acc of a) acc.fill(0)
    elastic=0
    dissipated=0
    for(const [id,bond] of links.entries()){
      if(bond.broken){dissipated+=surface;continue}
      const {i,j,rest,length,K,start}=bond
      const x=rest[0]+(u[j][0]-u[i][0]), y=rest[1]+(u[j][1]-u[i][1]), z=rest[2]+(u[j][2]-u[i][2])
      const r=number(Math.hypot(x,y,z))
      check(r>1e-8*length,'collapsed bond, axial direction is singular')
      const d=r-length
      bond.max=Math.max(bond.max,d)
      if(bond.max>=stop*(1-4*Number.EPSILON)){
        bond.broken=true
        broken.push(id)
        dissipated+=surface
        continue
      }
      const m=bond.max
      const force=d<0 ? K*d : peak*((stop-m)/(stop-start))*(d/m)
      elastic+=.5*force*d
      dissipated+=surface*((m-start)/(stop-start))
      for(let k=0;k<3;k++){
        const component=force*((k===0?x:k===1?y:z)/r)
        a[i][k]=number(a[i][k]+component/masses[i])
        a[j][k]=number(a[j][k]-component/masses[j])
      }
    }
    number(elastic+dissipated)
  }

  function snapshot(tick,initial=0) {
    if(remaining!==links.length-broken.length){
      const live=bonds.filter((_,i)=>!links[i].broken)
      remaining=live.length
      groups=groupsFor(live)
    }
    const momentum=[0,0,0]
    let kinetic=0
    for(let i=0;i<n;i++) for(let k=0;k<3;k++){
      const p=number(masses[i]*v[i][k])
      momentum[k]=number(momentum[k]+p)
      kinetic+=.5*p*v[i][k]
    }
    const residual=tick?number(kinetic+elastic+dissipated-initial):0
    return {tick,time:tick/hz,nodes:nodes.map((p,i)=>p.map((x,k)=>number(x+u[i][k]))),
      velocities:v.map(vec=>vec.slice()),groups:groups.map(g=>g.slice()),broken:broken.slice(),
      momentum,kinetic:number(kinetic),elastic,dissipated,residual}
  }
  frames.push(snapshot(0))
  const initial=frames[0].kinetic
  for(let tick=1;tick<=steps;tick++){
    let left=dt, local=0
    while(left>0){
      check(++local<=1024 && ++substeps*size<=workLimit,'substep budget exceeded, increase hz or shorten run')
      let h=links.length===broken.length ? left : Math.min(left,maxStep)
      for(const {i,j,travel,broken:gone} of links){
        if(gone) continue
        // Bound relative motion over the half-kick and drift. Common
        // translation cannot force a smaller step or create axial work.
        let speed=0
        for(let k=0;k<3;k++) speed+=Math.abs(v[j][k]-v[i][k])+.5*h*Math.abs(a[j][k]-a[i][k])
        if(speed>0) h=Math.min(h,travel/speed)
      }
      check(left-h<left,'unresolved time increment')
      for(let i=0;i<n;i++) for(let k=0;k<3;k++){
        v[i][k]+=.5*h*a[i][k]
        u[i][k]=number(u[i][k]+h*v[i][k])
      }
      forces()
      for(let i=0;i<n;i++) for(let k=0;k<3;k++) v[i][k]=number(v[i][k]+.5*h*a[i][k])
      left-=h
    }
    if(tick===steps || tick%every===0) frames.push(snapshot(tick,initial))
  }
  const final=frames.at(-1)
  return {frames,final,groups:final.groups,broken,dissipated,substeps}
}
