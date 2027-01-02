import assert from 'node:assert/strict'
import {raster,example,run} from '../../engine/studio11/raster.js'

const camera={eye:[0,0,0],target:[0,0,-1],up:[0,1,0],fov:90}
const m=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
const draw=(mesh,id='a',matrix=m,signal=1)=>({id,matrix,mesh,material:{signal}})
const frame=(draws,shade=(_p,_n,material)=>[material.signal,0,.5],opts={})=>
  raster({width:33,height:33,camera,background:'#808080',draws,shade,...opts})
const close=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,'got '+a+', expected '+b)
const center=16*33+16
const tri={positions:[-1,-1,-2,1,-1,-2,0,1,-2],indices:[0,1,2]}
const base=frame([draw(tri)])
assert(base.rgb instanceof Float32Array&&base.depth instanceof Float32Array)
assert.equal(base.depth[center],2)
assert.equal(base.depth[0],Infinity)
close(base.rgb[0],.2158605)
assert.equal(base.stats.covered,base.stats.fragments)
const json=run(JSON.parse(JSON.stringify(example)))
assert.deepEqual(json.center,{depth:2,rgb:[1,Math.fround(.2462013214826584),0]})
assert.equal(JSON.stringify(json).includes('Infinity'),false)
const copy=structuredClone(example)
assert.deepEqual(run(copy),json)
assert.deepEqual(copy,example)
assert.equal(run({...example,draws:[]}).center.depth,null)

// Indexed geometry is shared. Moving it forwards changes size and depth.
// A third instance is discarded before transformation.
const near=m.slice(),off=m.slice()
near[14]=1
off[12]=20
const front=draw(tri,'front',near,3),back=draw(tri,'back'),absent=draw(tri,'off',off)
const a=frame([front,back,absent]),b=frame([absent,back,front])
assert.deepEqual(a.rgb,b.rgb)
assert.deepEqual(a.depth,b.depth)
assert.equal(a.stats.meshes,1)
assert.equal(a.stats.culled,1)
assert.equal(a.stats.vertices,9)
assert.equal(a.depth[center],1)
assert.equal(a.rgb[3*center],3)
assert.equal(a.stats.fragments,a.stats.covered)
assert(b.stats.fragments>a.stats.fragments)

// Top-left rule. Reversing draw order does not change diagonal ownership.
const quad=[-2,-2,-2,2,-2,-2,2,2,-2,-2,2,-2]
const lo=draw({positions:quad,indices:[0,1,2]},'lo')
const hi=draw({positions:quad,indices:[0,3,2]},'hi',m,4)
const square=frame([lo,hi])
assert.deepEqual(square.rgb,frame([hi,lo]).rgb)
assert.equal(square.stats.covered,33*33)
assert(square.depth.every(z=>z===2))

// Non-uniform scale, mirror and reverse winding. Normals are transformed by
// inverse transpose and face the viewer, with or without supplied normals.
const scaled=m.slice()
scaled[0]=-2
const scaledMesh={positions:new Float32Array(tri.positions),indices:new Uint16Array([2,1,0]),
  normals:new Float32Array([1,0,1,1,0,1,1,0,1])}
const norm=(_p,n)=>[n[0]+1,n[1]+1,n[2]+1]
const test=frame([draw(scaledMesh,'s',scaled)],norm)
close(test.rgb[center*3],1-1/Math.sqrt(5))
close(test.rgb[center*3+2],1+2/Math.sqrt(5))
const flat=frame([draw({...tri,indices:[2,1,0]})],norm)
close(flat.rgb[center*3+2],2)
const rotCamera={...camera,target:[1,0,0]}
const other=frame([draw({positions:[2,-1,-1,2,-1,1,2,1,0],indices:[0,1,2]})],norm,{camera:rotCamera})
close(other.depth[center],2)
close(other.rgb[center*3],0)

// Independent ray/triangle reference in world space, including triangles
// partly behind the camera and both near clipping configurations.
const sub=(a,b)=>a.map((v,k)=>v-b[k])
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0)
let checked=0
for(const positions of [
  [-.91,-.76,-1, 1.37,-1.23,-3, .11,.88,-1.9],
  [-.021,-.013,-.009, .021,-.015,-.05, .005,.019,-.02],
  [-.011,-.014,-.006, .012,-.016,-.007, .005,.017,-.031],
  [-.023,-.01,.003, .026,-.013,-.038, .001,.027,-.03]
]){
  const normals=[.6,0,.8,0,.6,.8,0,0,1]
  const mesh={positions,indices:[0,1,2],normals}
  const out=frame([draw(mesh)],p=>[p[0]+2,p[1]+2,-p[2]])
  const smooth=frame([draw(mesh)],norm)
  if(positions[2]>-.01)assert.equal(out.stats.clipped,1)
  const v=positions.slice(0,3)
  const e=sub(positions.slice(3,6),v),f=sub(positions.slice(6),v),t=v.map(q=>-q)
  for(let y=0;y<33;y++)for(let x=0;x<33;x++){
    const ray=[(x-16)/16.5,(16-y)/16.5,-1],q=cross(ray,f),d=dot(e,q),p=cross(t,e)
    if(Math.abs(d)<1e-14)continue
    const u=dot(t,q)/d,w=dot(ray,p)/d,z=dot(f,p)/d
    if([u,w,1-u-w,z-.01].some(v=>Math.abs(v)<1e-9))continue
    const i=y*33+x
    if(u<0||w<0||u+w>1||z<.01){assert.equal(out.depth[i],Infinity);continue}
    checked++
    close(out.depth[i],z)
    close(out.rgb[i*3],ray[0]*z+2)
    close(out.rgb[i*3+1],ray[1]*z+2)
    close(out.rgb[i*3+2],z)
    const n=[.6*(1-u-w),.6*u,.8+.2*w]
    const facing=dot(ray,n)>0?-1:1
    for(let k=0;k<3;k++)close(smooth.rgb[i*3+k],1+facing*n[k]/Math.hypot(...n))
  }
}
assert(checked>200)
const bad=mesh=>assert.throws(()=>frame([draw(mesh)]),/raster/)
bad({...tri,indices:[0,1,3]})
bad({...tri,normals:Array(9).fill(0)})
bad({...tri,positions:[NaN,0,1,1,1,1,2,2,2]})
bad({...tri,positions:new Array(262145*3)})
assert.throws(()=>frame([draw(tri),draw(tri)]),/duplicate/)
assert.throws(()=>frame([draw(tri,'prototype')]),/invalid/)
assert.throws(()=>frame([draw(tri,'a',Array(16).fill(0))]),/matrix/)
assert.throws(()=>frame([draw(tri)],()=>[Infinity,0,0]),/radiance/)
assert.throws(()=>frame([draw(tri)],()=>[-1,0,0]),/radiance/)
assert.throws(()=>frame([],null,{width:4096,height:4096}),/size/)
assert.throws(()=>frame(new Array(16385)),/draws/)
const repeated={...tri,indices:new Uint32Array(150*3)}
assert.throws(()=>frame(Array.from({length:14000},(_,i)=>draw(repeated,'d'+i))),/geometry budget/)
assert.throws(()=>frame([],undefined,{camera:{...camera,up:[0,0,-1]}}),/camera/)
console.log('raster OK · '+checked+' perspective samples checked against independent rays')

// The optional visibility prepass preserves equal-depth priority and cuts shader calls.
for(const ordered of [[back,front,absent],[absent,front,back],[back,draw(tri,'tie',m,3)]]){
 const reference=frame(ordered)
 const optimized=frame(ordered,undefined,{depthPrepass:true})
 assert.deepEqual(optimized.rgb,reference.rgb)
 assert.deepEqual(optimized.depth,reference.depth)
 assert.equal(optimized.stats.shaded,reference.stats.covered)
 assert.equal(optimized.stats.fragments,reference.stats.fragments)
}
