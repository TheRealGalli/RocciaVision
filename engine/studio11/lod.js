// Perspective LOD from world-space bounding spheres. No scene or frame state.
import {cameraBasis} from '../solids/cpu-camera.js'
import {checkCamera} from '../solids/schema-values.js'

export const example = {
  camera:{eye:[0,1,6],target:[0,1,0],up:[0,1,0],fov:50},
  size:[1280,720],near:0.1,far:100,triangleBudget:4500,hysteresis:0.1,
  levels:[{minPixels:0,triangles:120},{minPixels:60,triangles:900},{minPixels:180,triangles:3600}],
  objects:[
    {id:'body',center:[0,1,0],radius:1},
    {id:'ring',center:[2,1,-2],radius:0.5},
    {id:'back',center:[0,1,10],radius:1}
  ]
}

const MAX_OBJECTS = 4096, MAX_LEVELS = 16
const idPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/
function check(ok, message) {
  if (!ok) throw new RangeError('lod: ' + message)
}
function data(obj,key) {
  const d = Object.getOwnPropertyDescriptor(obj,key)
  return d?.enumerable && Object.hasOwn(d,'value') && d.value!==undefined
}
function record(obj,keys,name) {
  check(obj && typeof obj==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(obj)),
    name+' must be a JSON object')
  const own = Reflect.ownKeys(obj)
  check(own.length <= (keys?.length ?? MAX_OBJECTS),name+' has too many fields')
  for (const k of own) check(typeof k==='string' && data(obj,k) && (keys ? keys.includes(k) : idPattern.test(k)),
    name+' invalid field '+String(k))
}
function list(a,min,max,name) {
  check(Array.isArray(a) && Object.getPrototypeOf(a)===Array.prototype && a.length>=min &&
    a.length<=max && Reflect.ownKeys(a).length===a.length+1, name+' needs '+min+'..'+max+' entries')
  for (let i=0;i<a.length;i++) check(data(a,i),name+' must be a dense JSON array')
}
function range(n,min,max,name,integer=false) {
  check((integer ? Number.isSafeInteger(n) : Number.isFinite(n)) && n>=min && n<=max,
    name+' must be '+(integer?'an integer ':'')+'in '+min+'..'+max)
  return n
}
function vector(v,name) {
  list(v,3,3,name)
  for (const n of v) range(n,-1e6,1e6,name)
}
function validateLevels(levels,name) {
  list(levels,1,MAX_LEVELS,name)
  for (let i=0;i<levels.length;i++) {
    const row = levels[i]
    record(row,['minPixels','triangles'],name)
    range(row.minPixels,0,1e6,name+'.minPixels')
    range(row.triangles,1,1e9,name+'.triangles',true)
    check(i===0 ? row.minPixels===0 :
      row.minPixels>levels[i-1].minPixels && row.triangles>levels[i-1].triangles,
      name+' must start at 0 pixels and increase in both pixels and triangles')
  }
}

function projection(camera,width,height,near,far) {
  record(camera,['eye','target','up','fov'],'camera')
  for (const key of ['eye','target','up']) vector(camera[key],'camera.'+key)
  range(camera.fov,1,175,'camera.fov')
  checkCamera(camera,'lod: camera')
  const {forward,right,up,step} = cameraBasis(camera,width,height)
  const tx = width*step/2, ty = height*step/2
  const sideX = Math.hypot(1,tx), sideY = Math.hypot(1,ty)
  const diagonal = Math.hypot(width,height)
  return (center,r) => {
    const dx=center[0]-camera.eye[0], dy=center[1]-camera.eye[1], dz=center[2]-camera.eye[2]
    const dot = axis => dx*axis[0]+dy*axis[1]+dz*axis[2]
    const x=dot(right), y=dot(up), depth=dot(forward)
    const eps = 32*Number.EPSILON*Math.max(1,Math.abs(dx),Math.abs(dy),Math.abs(dz),r)
    // Plane distances include the normal length. Equality retains tangencies.
    const visible = depth+r+eps>=near && depth-r-eps<=far &&
      Math.abs(x)<=depth*tx+(r+eps)*sideX && Math.abs(y)<=depth*ty+(r+eps)*sideY
    const nearIntersection = visible && depth-r<=near+eps
    let diameterPx = 0
    if (nearIntersection) diameterPx = diagonal
    else if (visible) {
      // Major diameter of the projected ellipse, including off-axis magnification.
      const d = (depth-r)*(depth+r)
      diameterPx = Math.min(diagonal,2*r*Math.hypot(x,y,Math.sqrt(d))/(step*d))
    }
    return {visible,nearIntersection,depth,diameterPx}
  }
}

const byId = (a,b) => a.id<b.id ? -1 : a.id>b.id ? 1 : 0
const priority = (a,b) => Number(b.nearIntersection)-Number(a.nearIntersection) ||
  b.score-a.score || byId(a,b)

export function run(input) {
  record(input,['camera','size','width','height','objects','levels','triangleBudget',
    'near','far','hysteresis','previous'],'input')
  const {camera,objects,levels,triangleBudget,near=.01,hysteresis=.1,previous={}} = input
  check(!input.size || (input.width===undefined && input.height===undefined),'choose size or width and height')
  const size = input.size===undefined ? [input.width,input.height] : input.size
  list(size,2,2,'size')
  for (const n of size) range(n,1,16384,'resolution',true)
  range(near,1e-6,1e6,'near')
  const far = input.far===undefined ? Infinity : range(input.far,1e-6,1e9,'far')
  check(far>near,'far must exceed near')
  range(hysteresis,0,.5,'hysteresis')
  range(triangleBudget,0,1e12,'triangleBudget',true)
  const project = projection(camera,size[0],size[1],near,far)
  if (levels!==undefined) validateLevels(levels,'levels')
  list(objects,0,MAX_OBJECTS,'objects')
  record(previous,null,'previous')
  for (const level of Object.values(previous))
    if (level!==null) range(level,0,MAX_LEVELS-1,'previous level',true)

  const ids = new Set(), rows = [], visible = [], upgrades = []
  let minimumTriangles=0, requestedTriangles=0, triangles=0, drawn=0, reduced=0
  for (const object of objects) {
    record(object,['id','center','radius','levels'],'object')
    const {id,center,radius,levels:table=levels} = object
    check(typeof id==='string' && idPattern.test(id) && !ids.has(id),'invalid or duplicate object id')
    ids.add(id)
    vector(center,id+'.center')
    range(radius,1e-9,1e6,id+'.radius')
    if (object.levels!==undefined) validateLevels(table,id+'.levels')
    check(table!==undefined,'missing levels for '+id)
    const old = Object.hasOwn(previous,id) ? previous[id] : null
    check(old===null || old<table.length,'previous level out of range for '+id)
    const row = {id,...project(center,radius),desiredLevel:null,level:null,triangles:0,status:'culled'}
    rows.push(row)
    if (!row.visible) continue

    // A held level drops below its lower threshold; a new one must cross the upper.
    const score = row.diameterPx*(old===null ? 1 : 1+hysteresis)
    const entry = {id,nearIntersection:row.nearIntersection,score,row,table}
    visible.push(entry)
    row.desiredLevel = 0
    for (let i=1;i<table.length;i++) {
      const threshold = table[i].minPixels*(old===null ? 1 : old>=i ? 1-hysteresis : 1+hysteresis)
      if (!row.nearIntersection && row.diameterPx<threshold) break
      row.desiredLevel = i
      // Ratios decrease within a table, so prerequisite upgrades sort first.
      upgrades.push({id,row,table,i,nearIntersection:row.nearIntersection,
        score:row.diameterPx/Math.max(threshold,Number.EPSILON)})
    }
    minimumTriangles += table[0].triangles
    requestedTriangles += table[row.desiredLevel].triangles
  }

  // Give visible objects a base representation before spending on detail.
  for (const {row,table} of visible.sort(priority)) {
    const cost = table[0].triangles
    if (cost>triangleBudget-triangles) { row.status='skipped'; continue }
    row.level=0
    row.triangles=cost
    triangles+=cost
    drawn++
  }
  for (const {row,table,i} of upgrades.sort(priority)) {
    if (row.level!==i-1) continue
    const cost=table[i].triangles-row.triangles
    if (cost>triangleBudget-triangles) continue
    row.level=i
    row.triangles=table[i].triangles
    triangles+=cost
  }
  for (const row of rows) if (row.level!==null) {
    row.status = row.level<row.desiredLevel ? 'reduced' : 'selected'
    if (row.status==='reduced') reduced++
  }
  return {
    levels:Object.fromEntries(rows.map(row=>[row.id,row.level])),
    objects:rows,
    estimates:{visible:visible.length,culled:rows.length-visible.length,drawn,
      skipped:visible.length-drawn,reduced,minimumTriangles,requestedTriangles,
      triangles,triangleBudget,remainingTriangles:triangleBudget-triangles}
  }
}
