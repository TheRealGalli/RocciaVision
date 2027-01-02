// A sampled, opaque Studio11 snapshot. Source scenes remain authoritative
// for animation and ray-traced optics. Descriptors are local to a single call.
import {types} from 'node:util'
import {normalizeScene} from '../solids/schema.js'
import {sceneAt} from '../solids/motion.js'
import {prepare} from '../solids/geometry.js'

const segments=48, maxProcedural=24
const uniform=s=>[s,s,s]
const mesh=()=>({type:'mesh',positions:[],indices:[],normals:[]})

// Source IDs may begin with digits or underscores. Reserve all valid IDs
// before generating replacements so no later name can be shadowed.
function labels(names,prefix,renamed){
  const taken=new Set(names), ids=new Map()
  let next=1
  for(const name of taken){
    if(/^[a-zA-Z]/.test(name)){ids.set(name,name);continue}
    let id
    do {id=prefix+'_'+next++} while(taken.has(id))
    ids.set(name,id)
    renamed.push({kind:prefix,source:name,id})
  }
  return ids
}

// Closed profile for tori, two hemispheres and a straight wall for capsules.
// A pole has a single vertex. Neither the azimuth nor the tube has a seam.
function revolve(torus,r){
  const m=mesh(), rows=[], h=.5-r
  function section(rho,y,nr,ny){
    if(rho===0){
      rows.push([m.positions.length/3])
      m.positions.push(0,y,0)
      m.normals.push(0,ny,0)
      return
    }
    const row=[]
    for(let i=0;i<segments;i++){
      const u=i*2*Math.PI/segments, x=Math.cos(u), z=Math.sin(u)
      row.push(m.positions.length/3)
      m.positions.push(rho*x,y,rho*z)
      m.normals.push(nr*x,ny,nr*z)
    }
    rows.push(row)
  }
  const bands=segments/2
  if(torus){
    for(let j=0;j<bands;j++){
      const angle=2*Math.PI*j/bands, c=Math.cos(angle), s=Math.sin(angle)
      section(h+r*c,r*s,c,s)
    }
    rows.push(rows[0])
  }else{
    section(0,-.5,0,-1)
    for(const sign of [-1,1]) for(let j=0;j<bands/2;j++){
      const angle=(sign<0?j+1-bands/2:j)*Math.PI/bands
      const c=Math.cos(angle), s=Math.sin(angle)
      section(r*c,sign*h+r*s,c,s)
    }
    section(0,.5,0,1)
  }
  for(let j=1;j<rows.length;j++){
    const a=rows[j-1], b=rows[j]
    for(let i=0;i<segments;i++){
      const k=(i+1)%segments
      if(a.length>1)m.indices.push(a[i],b[i%b.length],a[k])
      if(b.length>1)m.indices.push(a[k%a.length],b[i],b[k])
    }
  }
  return m
}

// At exactly half the short side at least one core axis disappears. The
// native bevel needs positive flat faces. Project a welded cube grid onto
// the offset of this lower-dimensional core without injecting an epsilon.
function fullRound(size,r){
  const m=mesh(), half=size.map(v=>v/2), core=half.map(v=>v-r)
  const axes=half.map((h,k)=>{
    const positive=Array.from({length:6},(_,i)=>i===5?h:core[k]+r*(i+1)/6)
    return [...positive.map(v=>-v).reverse(),...(core[k]?[-core[k],core[k]]:[0]),...positive]
  })
  const seen=new Map()
  function vertex(p){
    const key=p.join(',')
    if(seen.has(key))return seen.get(key)
    const id=m.positions.length/3, base=p.map((v,k)=>Math.max(-core[k],Math.min(core[k],v)))
    const d=p.map((v,k)=>v-base[k]), length=Math.hypot(...d)
    d.forEach((v,k)=>{m.positions.push(base[k]+r*v/length);m.normals.push(v/length)})
    seen.set(key,id)
    return id
  }
  for(let k=0;k<3;k++)for(const sign of [-1,1]){
    const u=(k+1)%3,v=(k+2)%3,row=[]
    for(const y of axes[v]){
      const prev=row.slice()
      for(let i=0;i<axes[u].length;i++){
        const p=[0,0,0]
        p[k]=sign*half[k];p[u]=axes[u][i];p[v]=sign*y
        row[i]=vertex(p)
        if(prev.length&&i)m.indices.push(prev[i-1],prev[i],row[i],prev[i-1],row[i],row[i-1])
      }
    }
  }
  return m
}

function plan(obj){
  const {shape,size}=obj,[x,y]=size
  if(shape==='box'){
    const {r}=prepare(obj,0)
    if(!r)return {key:'box',scale:[...size],make:()=>({type:'box',size:uniform(1)})}
    const full=r===Math.min(...size)/2
    return {key:'box:'+size.join(',')+':'+r,scale:uniform(1),procedural:full,
      make:()=>full?fullRound(size,r):{type:'box',size:[...size],round:r}}
  }
  if(shape==='sphere'||(shape==='capsule'&&x===y))
    return {key:'sphere',scale:[...size],make:()=>({type:'sphere',radius:.5,segments})}
  if(shape==='cylinder')
    return {key:shape,scale:[...size],make:()=>({type:shape,radius:.5,height:1,segments})}
  const torus=shape==='torus', axis=torus?x:y, r=(torus?y:x)/(2*axis)
  if(!(r>0&&r<(torus ? .25 : .5)))throw new RangeError('instances: aspect ratio lost precision')
  return {key:shape+':'+r,scale:uniform(axis),procedural:true,make:()=>revolve(torus,r)}
}

function convert(raw,time,renamed){
  if(types.isProxy(raw))throw new TypeError('instances: expected a solids scene')
  const base=normalizeScene(raw)
  if(!Number.isFinite(time)||time<0||time>base.duration)
    throw new RangeError('instances: time must be in [0,duration]')
  const frame=sceneAt(base,time), {duration,fps,background,exposure,objects}=frame
  const {eye,target,up,fov}=frame.camera
  const camera={eye:[...eye],target:[...target],up:[...up],fov}
  const lights=frame.lights.map(({position,color,power})=>({position:[...position],color,power}))
  const ids=labels(objects.map(o=>o.id),'object',renamed)
  const paints=labels(objects.map(o=>o.material),'material',renamed)
  const meshes={},materials={},pool=new Map()
  for(const [name,id] of paints){
    const {color,roughness,metalness,emission,transmission}=frame.materials[name]
    if(transmission>0)throw new RangeError('instances: transmission unsupported for '+name+'; use solids')
    materials[id]={color,roughness,metalness,emission}
  }
  let count=0
  const instances=objects.map(obj=>{
    const spec=plan(obj)
    if(!pool.has(spec.key)){
      if(spec.procedural && ++count>maxProcedural)
        throw new RangeError('instances: at most '+maxProcedural+' distinct procedural meshes')
      pool.set(spec.key,{name:'mesh_'+(pool.size+1),make:spec.make})
    }
    return {id:ids.get(obj.id),mesh:pool.get(spec.key).name,material:paints.get(obj.material),
      position:[...obj.center],rotation:[...obj.rotation],scale:spec.scale}
  })
  // Only allocate triangle arrays after checking the whole frame budget.
  for(const {name,make} of pool.values())meshes[name]=make()
  return {duration,fps,camera,background,exposure,lights,meshes,materials,instances}
}

export function fromSolids(scene,time=0){
  return convert(scene,time,[])
}

export const example={
  time:1,scene:{schema:'roccia.solids/1',duration:2,fps:24,
    materials:{copper:{color:'#d17a42',roughness:.22,metalness:.9}},
    objects:[
      {id:'band',shape:'torus',size:[2,.24,2],material:'copper'},
      {id:'pin',shape:'capsule',size:[.2,1.3,.2]},
      {id:'pin2',shape:'capsule',size:[.2,1.3,.2],center:[.4,0,0],material:'copper'}
    ],
    tracks:[{path:'objects.band.rotation',keys:[[0,[0,0,0]],[2,[90,0,0]]]}]
  }
}

export function run(input){
  if(!input||typeof input!=='object'||types.isProxy(input)||
    ![Object.prototype,null].includes(Object.getPrototypeOf(input))||!Object.hasOwn(input,'scene'))
    throw new TypeError('instances: expected {scene,time?}')
  for(const k of Reflect.ownKeys(input)){
    const d=Object.getOwnPropertyDescriptor(input,k)
    if(!['scene','time'].includes(k)||!d.enumerable||d.value===undefined)
      throw new TypeError('instances: expected JSON fields scene and optional time')
  }
  const time=Object.hasOwn(input,'time')?input.time:0,renamed=[]
  const scene=convert(input.scene,time,renamed)
  return {time,instances:scene.instances.length,meshes:Object.keys(scene.meshes).length,
    materials:Object.keys(scene.materials).length,renamed,preview:scene.instances.slice(0,6),
    limits:['Single pose only','Opaque materials only','Pinhole camera, point lights and Studio11 environment']}
}
