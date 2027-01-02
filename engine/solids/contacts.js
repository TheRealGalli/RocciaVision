// Geometric checks on normalized scenes only. No image buffers or asset I/O.
import {filmFrames} from './frame-count.js'
import {sweepContacts} from './sweep.js'
import {sceneAt} from './motion.js'
import {prepare, buildWorld} from './geometry.js'
import {cameraBasis} from './cpu-camera.js'
import {checkCamera, number} from './schema-values.js'

const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const delta = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const local = ({m},[x,y,z]) => [
  m[0]*x+m[1]*y+m[2]*z, m[3]*x+m[4]*y+m[5]*z, m[6]*x+m[7]*y+m[8]*z
]

// Eye on a boundary is also unsafe. Use the actual primitive, including the
// empty centre of a torus, the ends of a capsule and the bevel of a box.
function contains(s,eye) {
  const {a,b,c,r,shape}=s
  const [x,y,z]=local(s,delta(eye,s.center)).map(Math.abs)
  if (shape==='sphere') return (x/a)**2+(y/b)**2+(z/c)**2<=1
  if (shape==='cylinder') return y<=b && (x/a)**2+(z/c)**2<=1
  if (shape==='torus') return (Math.hypot(x,z)-(a-b))**2+y*y<=b*b
  return Math.max(0,x-(a-r))**2+Math.max(0,y-(b-r))**2+Math.max(0,z-(c-r))**2<=r*r
}

// Support radius on a local axis, whose length need not be one.
function extent({shape,a,b,c,r},x,y,z) {
  if (shape==='sphere') return Math.sqrt((a*x)**2+(b*y)**2+(c*z)**2)
  if (shape==='cylinder') return Math.sqrt((a*x)**2+(c*z)**2)+b*Math.abs(y)
  const length=Math.sqrt(x*x+y*y+z*z)
  if (shape==='torus') return (a-b)*Math.sqrt(x*x+z*z)+b*length
  return (a-r)*Math.abs(x)+(b-r)*Math.abs(y)+(c-r)*Math.abs(z)+r*length
}

// A projected edge is a minimum of X/Z. For Z>0, min(X-qZ) decreases
// through zero at that edge. Bound it by the support interval and the centre
// projection. The centre lies in the convex hull even for a torus.
function edge(s,axis,forward,x,z,near,far,step,tolerance=.005) {
  const start=x-extent(s,...axis)
  let lo=start/(start<0?near:far),hi=x/z
  for (let k=0;k<32 && hi-lo>step*tolerance;k++) {
    const q=(lo+hi)/2
    const radius=extent(s,axis[0]-q*forward[0],axis[1]-q*forward[1],axis[2]-q*forward[2])
    if (x-q*z>=radius) lo=q
    else hi=q
  }
  return lo/step
}

// Aim at the centre of the projected bounds clipped to the sensor. An
// off-screen centre need not imply that the entire part is out of frame.
// Match detail's two-pass ray budget without importing the renderer.
function detailProbe(scene,projection,frame,required) {
  const {size:[w,h],samples,fps}=scene
  const testSamples=Math.min(256,required)
  if (testSamples<=samples) return
  const side=Math.min(128,Math.floor(Math.sqrt(294912/(samples+testSamples))))
  const width=Math.min(w,side), height=Math.min(h,side)
  function start(i,size,length) {
    const min=Math.max(0,size/2+projection[i].edge)
    const max=Math.min(size,size/2-projection[i+1].edge)
    return Math.max(0,Math.min(size-length,Math.round((min+max-length)/2)))
  }
  const region={x:start(0,w,width),y:start(2,h,height),width,height}
  return {op:'detail',seconds:frame/fps,region,testSamples}
}

// The lattice has one sample per axis stratum. A projected bounding box
// thinner than one stratum, or smaller than a sample in area, can be missed.
// This is an optimistic lower bound: holes and diagonal slivers need more.
function checkSampling(s,projection,f,z,near,far,step,scene,id,frame,risks) {
  function span(i) {
    const estimate=-projection[i].edge-projection[i+1].edge
    if (estimate>1.01) return estimate
    const precise=({axis,x})=>edge(s,axis,f,x,z,near,far,step,1e-8)
    return -precise(projection[i])-precise(projection[i+1])
  }
  const w=span(0), h=span(2)
  if (w<=0 || h<=0) return
  const required=Math.ceil(Math.max(1/w,1/h,1/(w*h))-1e-9)
  if (required<=scene.samples || risks.get(id)?.required>=required) return
  const detail=detailProbe(scene,projection,frame,required)
  risks.set(id,{id,frame,widthPx:+w.toPrecision(5),heightPx:+h.toPrecision(5),required,
    ...(detail?{detail}:{})})
}

function framing(scene,items,targets,frame,risks) {
  const {camera,size:[width,height]}=scene
  const {forward,right,up,step}=cameraBasis(camera,width,height)
  const axes=[right,right.map(x=>-x),up.map(x=>-x),up]
  const half=[width/2,width/2,height/2,height/2]
  const bounds=[Infinity,Infinity,Infinity,Infinity]
  const frustum={full:0,partial:0,outside:0,behind:0,eyePlane:0}
  const cameraInfo={inside:0,ids:[]}
  const examples=[]
  for (const s of items) {
    const id=scene.objects[s.index].id
    if (contains(s,camera.eye)) {
      cameraInfo.inside++
      if (cameraInfo.ids.length<2) cameraInfo.ids.push(id)
    }
    const p=delta(s.center,camera.eye)
    const z=dot(p,forward), f=local(s,forward)
    const dz=extent(s,...f), near=z-dz, far=z+dz
    const eps=1e-12*(1+Math.abs(z)+dz)
    let status='full', side
    if (far<=0) status='behind'
    else {
      const projection=[]
      for (let i=0;i<4;i++) {
        const axis=local(s,axes[i]), x=dot(p,axes[i]), slope=half[i]*step
        const radius=extent(s,axis[0]+slope*f[0],axis[1]+slope*f[1],axis[2]+slope*f[2])
        const d=x+slope*z
        const tol=1e-12*(1+Math.abs(x)+Math.abs(slope*z)+radius)
        if (d+radius < -tol) {
          status='outside'
          side=i
          break
        }
        if (d-radius < -tol) {
          status='partial'
          side=i
        }
        projection.push({axis,x})
      }
      if (status!=='outside') {
        if (near<=eps) status='eyePlane'
        else {
          for (const [i,p] of projection.entries()) {
            p.edge=edge(s,p.axis,f,p.x,z,near,far,step)
            bounds[i]=Math.min(bounds[i],half[i]+p.edge)
          }
          checkSampling(s,projection,f,z,near,far,step,scene,id,frame,risks)
        }
      }
    }
    frustum[status]++
    if (targets && status!=='outside' && status!=='behind') targets.push(s)
    if (status!=='full' && examples.length<2) {
      const row={id,status}
      if (status==='partial'||status==='outside') row.side=['left','right','top','bottom'][side]
      examples.push(row)
    }
  }
  const [left,rightPx,top,bottom]=bounds.map(x=>Math.round(x*10)/10 || 0)
  const marginPx=frustum.eyePlane || !Number.isFinite(left) ? null : {left,right:rightPx,top,bottom}
  return {camera:cameraInfo,frustum,marginPx,examples}
}

// A screen grid measures area. A separate set of object-directed probes
// distinguishes evidence of blocking from simply missing a small object.
// Probe locations never contribute to the screen-area estimate.
function visibility(scene,targets) {
  const {objects,camera,size:[width,height]}=scene
  const {forward,right,up,step}=cameraBasis(camera,width,height)
  const {eye}=camera
  const world=buildWorld(objects)
  const nx=width>=height?11:9, ny=width>=height?9:11, gridRays=nx*ny
  const counts=new Uint8Array(objects.length)
  const fraction=n=>Math.round(n/gridRays*10000)/10000
  const unit=v=>{
    const d=Math.hypot(...v)
    return v.map(t=>t/d)
  }
  let covered=0, rays=gridRays
  for (let j=0;j<ny;j++) for (let i=0;i<nx;i++) {
    const x=((i+.5)/nx-.5)*width*step, y=(.5-(j+.5)/ny)*height*step
    const direction=unit(forward.map((t,k)=>t+x*right[k]+y*up[k]))
    const hit=world.hit(eye,direction)
    if (hit) { covered++; counts[hit.index]++ }
  }
  const rows=[]
  for (const s of targets.slice(0,9)) {
    const object=objects[s.index], only=buildWorld([object])
    const offset=delta(s.center,eye)
    const blockers=new Map()
    let probes=0, blocked=0, seen=counts[s.index]>0, top=0, by
    // Centre and local semi-axes. On a torus, aim around the major circle
    // instead of through the empty hole. At most seven paired tests.
    for (let i=0;i<7;i++) {
      let v
      if (s.shape==='torus') {
        const angle=i*2*Math.PI/7, radius=s.a-s.b
        v=offset.map((t,k)=>t+radius*(s.m[k]*Math.cos(angle)+s.m[k+6]*Math.sin(angle)))
      } else if (i===0) v=offset
      else {
        const axis=(i-1)>>1, length=[s.a,s.b,s.c][axis]*(i%2 ? .65 : -.65)
        v=offset.map((t,k)=>t+length*s.m[axis*3+k])
      }
      const z=dot(v,forward)
      if (z<=0 || Math.abs(dot(v,right))>width*.5*step*z || Math.abs(dot(v,up))>height*.5*step*z) continue
      const direction=unit(v)
      rays++
      const target=only.hit(eye,direction)
      if (!target) continue
      rays++
      const first=world.hit(eye,direction)
      if (!first) continue
      if (first.index===s.index) seen=true
      else {
        // Coincident surfaces have no reliable occlusion ordering.
        if (target.t-first.t<=1e-8*Math.max(1,target.t)) continue
        blocked++
        const n=(blockers.get(first.index)||0)+1
        blockers.set(first.index,n)
        if (n>top) { top=n; by=objects[first.index].id }
      }
      probes++
    }
    const status=seen?'visible':blocked?'blocked-samples':'unresolved'
    const row={id:object.id,coverage:fraction(counts[s.index]),status,probes,blocked}
    if (by) row.by=by
    rows.push(row)
  }
  return {rays,gridRays,coverage:fraction(covered),objects:rows,omitted:targets.length-rows.length}
}

// Sweep along X. Reject disjoint Y/Z intervals, then disjoint enclosing
// spheres. Even a coincident 512-object scene stores only two examples.
function candidates(items,objects) {
  for (const s of items) {
    const {shape,a,b,c}=s
    s.radius=shape==='sphere'?Math.max(a,b,c):shape==='torus'?a:shape==='capsule'?b:
      shape==='cylinder'?Math.hypot(Math.max(a,c),b):Math.hypot(a,b,c)
  }
  items.sort((a,b)=>a.lo[0]-b.lo[0])
  let count=0
  const pairs=[]
  for (let i=0;i<items.length;i++) {
    const a=items[i]
    for (let j=i+1;j<items.length;j++) {
      const b=items[j]
      if (b.lo[0]>a.hi[0]) break
      if (b.lo[1]>a.hi[1] || a.lo[1]>b.hi[1] || b.lo[2]>a.hi[2] || a.lo[2]>b.hi[2]) continue
      const x=a.center[0]-b.center[0], y=a.center[1]-b.center[1], z=a.center[2]-b.center[2]
      if (x*x+y*y+z*z>(a.radius+b.radius)**2*(1+1e-12)) continue
      count++
      if (pairs.length<2) pairs.push([objects[a.index].id,objects[b.index].id])
    }
  }
  return {count,pairs}
}

/** Inspect up to 32 actual film frames. Call normalizeScene at the input boundary. */
export function inspectScene(scene,{steps=8,occlusion=false,sweep=false}={}) {
  if (typeof sweep!=='boolean') throw new TypeError('sweep: expected boolean')
  if (typeof occlusion!=='boolean') throw new TypeError('occlusion: expected boolean')
  number(steps,1,32,'steps',true)
  const objects=number(scene.objects.length,1,512,'objects',true)
  const totalFrames=filmFrames(scene)
  const n=Math.min(steps,totalFrames), frames=[], risks=new Map()
  for (let i=0;i<n;i++) {
    const frame=n===1?0:Math.round(i*(totalFrames-1)/(n-1))
    const seconds=frame/scene.fps
    let at
    try {
      at=sceneAt(scene,seconds)
      checkCamera(at.camera)
    } catch (e) {
      // The eye and target can cross between two valid camera keys.
      if (!(e instanceof RangeError && /^camera[ .]/.test(e.message))) throw e
      frames.push({frame,seconds,camera:{degenerate:true,reason:e.message.slice(0,120)},
        frustum:null,marginPx:null,possibleContacts:null,examples:[],...(occlusion?{occlusion:null}:{})})
      continue
    }
    const items=at.objects.map(prepare), targets=occlusion?[]:null
    const row={frame,seconds,...framing(at,items,targets,frame,risks),possibleContacts:candidates(items,at.objects)}
    if (occlusion) row.occlusion=row.camera.inside?null:visibility(at,targets)
    frames.push(row)
  }
  const examples=[...risks.values()].sort((a,b)=>b.required-a.required).slice(0,8)
    .map(({required,...row})=>({...row,trySamples:required<=256?required:null,overLimit:required>256}))
  return {schema:'roccia.solids.inspect/1',objects,totalFrames,steps:n,
    ...(risks.size?{sampling:{samples:scene.samples,atRisk:risks.size,examples}}:{}),
    ...(sweep?{sweep:sweepContacts(scene)}:{}),
    contacts:'conservative AABB + enclosing sphere, sampled frames only',
    projection:occlusion?'pinhole frustum, sampled occlusion':'pinhole frustum, no occlusion test',frames}
}
