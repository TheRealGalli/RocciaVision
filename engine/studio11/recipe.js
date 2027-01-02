// Named, absolute overrides of a JSON scene. No path interpreter, scripts,
// save operations or expansion of generated instances in the returned scene.
import {types} from 'node:util'
import {expand} from './pattern.js'
import {poses} from './transforms.js'
import {cameraAt} from './cinema.js'

const common=['position','rotation','scale','mesh','material','motion']
const fields={
  id:[...common,'joint'],
  pattern:[...common,'count','step','radius','axis','startAngle','sweep','orient'],
  material:['color','metalness','roughness','emission','anisotropy','brushed','brushAxis'],
  camera:['eye','target','up','fov']
}
function check(ok,message) {
  if(!ok) throw TypeError('recipe: '+message)
}
function safe(key) {
  return typeof key==='string' && key!=='prototype' && !Object.hasOwn(Object.prototype,key)
}
function name(id) {
  check(safe(id) && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id),'invalid ID')
  return id
}
function object(v) {
  check(v!==null && typeof v==='object' && !types.isProxy(v) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(v)),'expected a plain object')
}
function data(v,key) {
  const d=Object.getOwnPropertyDescriptor(v,key)
  check(d?.enumerable && Object.hasOwn(d,'value'),'expected plain JSON fields')
  return d.value
}

// Copy by value (including shared subtrees). Check descriptors before reading
// to avoid invoking getters, proxy traps, toJSON or iterator overrides.
function copyJSON(root,nodes,chars) {
  const active=new Set()
  function copy(v,depth) {
    check(--nodes>=0 && depth<=48,'JSON node or depth limit')
    if(v===null || typeof v==='boolean' || Number.isFinite(v)) return v
    if(typeof v==='string') {
      check((chars-=v.length)>=0,'string budget exceeded')
      return v
    }
    check(typeof v==='object' && !types.isProxy(v) && !active.has(v),'expected acyclic JSON data')
    const array=Array.isArray(v)
    if(array) check(Object.getPrototypeOf(v)===Array.prototype && v.length<=nodes,'array limit')
    else object(v)
    const keys=Reflect.ownKeys(v),n=array?v.length:keys.length
    check(n<=nodes && (array?keys.length===n+1:n<=16384),'collection limit or sparse array')
    const out=array?[]:{}
    active.add(v)
    for(let i=0;i<n;i++) {
      const k=keys[i]
      if(array) check(k===String(i),'expected dense array')
      else check(safe(k) && (chars-=k.length)>=0,'unsafe key or key budget exceeded')
      out[k]=copy(data(v,k),depth+1)
    }
    active.delete(v)
    return out
  }
  return copy(root,0)
}

function byId(items) {
  check(Array.isArray(items) && items.length<=16384,'expected at most 16384 entries')
  const result=new Map()
  for(const item of items) {
    object(item)
    const key=name(item.id)
    check(!result.has(key),'duplicate ID '+key)
    result.set(key,item)
  }
  return result
}
function material(m) {
  object(m)
  if(m.color!==undefined)
    check(typeof m.color==='string' && /^#[0-9a-f]{6}$/i.test(m.color),'expected #rrggbb')
  for(const k of ['metalness','roughness','emission','anisotropy','brushed']) {
    const x=m[k]
    if(x!==undefined) check(Number.isFinite(x) && x>=(k==='anisotropy'?-1:0) &&
      x<=(k==='emission'?100000:1),'invalid '+k)
  }
  const a=m.brushAxis
  if(a!==undefined) check(Array.isArray(a) && a.length===3 &&
    a.every(x=>Number.isFinite(x) && Math.abs(x)<=1e9) && Math.hypot(...a)>=1e-12,'invalid brushAxis')
}

export function edit(scene,changes) {
  check(!types.isProxy(changes) && Array.isArray(changes) && changes.length>=1 && changes.length<=256,
    'expected 1..256 changes')
  const operations=copyJSON(changes,16384,65536)
  const out=copyJSON(scene,1000000,8388608)
  object(out)
  const {instances,patterns=[],materials,meshes,camera}=out
  const ids=byId(instances),groups=byId(patterns)
  object(materials)
  object(meshes)
  for(const k of Object.keys(materials)) name(k)
  for(const k of Object.keys(meshes)) object(meshes[name(k)])
  const writes=new Map()
  for(const op of operations) {
    object(op)
    const keys=Object.keys(op).filter(k=>k!=='set')
    check(keys.length===1 && Object.hasOwn(fields,keys[0]),'expected one selector')
    const key=keys[0],value=op[key]
    if(key==='camera') check(value===true,'camera selector must be true')
    else name(value)
    const target=key==='id'?ids.get(value):key==='pattern'?groups.get(value):
      key==='camera'?camera:materials[value]
    check(target!==undefined,'unknown '+key+' target')
    object(target)
    object(op.set)
    const updates=Object.keys(op.set)
    check(updates.length>0,'empty set')
    if(!writes.has(target)) writes.set(target,new Set())
    const used=writes.get(target)
    for(const k of updates) {
      check(fields[key].includes(k),'unknown '+key+' field '+k.slice(0,64))
      check(!used.has(k),'duplicate write to '+k)
      used.add(k)
      target[k]=op.set[k]
    }
  }

  // Check the final state once so a coordinated camera move or a resize
  // with an updated step can be expressed in separate operations.
  for(const m of Object.values(materials)) material(m)
  if(camera!==undefined) {
    object(camera)
    const {eye,target,up,fov}=camera
    cameraAt([{time:0,eye,target,up,fov}],0)
  }
  const all=instances.concat(expand(patterns,16384-instances.length))
  for(const item of all) {
    check(Object.hasOwn(meshes,name(item.mesh)),'unknown mesh')
    check(Object.hasOwn(materials,name(item.material)),'unknown material')
  }
  poses(all,0)
  return out
}

export const example={
  scene:{
    duration:2,fps:24,background:'#100f0e',
    camera:{eye:[0,.9,3],target:[0,0,0],up:[0,1,0],fov:42},
    meshes:{plate:{type:'cylinder',radius:.7,height:.16},pin:{type:'sphere',radius:.06}},
    materials:{paint:{color:'#bb4a20',metalness:.6,roughness:.36,emission:0}},
    instances:[{id:'hub',mesh:'plate',material:'paint'}],
    patterns:[{id:'pins',type:'ring',count:6,parent:'hub',mesh:'pin',material:'paint',
      radius:.54,position:[0,.1,0]}]
  },
  changes:[
    {id:'hub',set:{rotation:[25,0,0]}},
    {pattern:'pins',set:{count:10}},
    {material:'paint',set:{color:'#ffd580',roughness:.24}},
    {camera:true,set:{eye:[.6,1.4,2.4]}}
  ]
}

export function run(input) {
  object(input)
  check(Reflect.ownKeys(input).length===2,'expected scene and changes only')
  const changes=data(input,'changes')
  return {scene:edit(data(input,'scene'),changes),applied:changes.length}
}
