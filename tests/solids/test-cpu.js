import assert from 'node:assert/strict'
import {renderCPU} from '../../engine/solids/cpu.js'
import {cameraBasis,samplePattern} from '../../engine/solids/cpu-camera.js'
import {linearByte,renderPixels} from '../../engine/solids/cpu-raster.js'

const close=(a,b,tolerance=1e-10)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`)
const camera={eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:90,aperture:0,focus:3}
const scene={
  schema:'roccia.solids/1',size:[33,17],fps:30,duration:1,samples:1,seed:42,
  camera,background:'#000000',ambient:0,exposure:0,lights:[],tracks:[],
  materials:{red:{color:'#ff0000',roughness:0,metalness:0,emission:.5}},
  objects:[{id:'ball',center:[0,0,0],rotation:[0,0,0],shape:'sphere',material:'red',size:[2,2,2],round:0}]
}

assert.deepEqual([-.1,0,.001,.01,.18,.5,1,2,4,8].map(linearByte),[0,0,1,12,141,206,232,245,252,255])
assert.throws(()=>linearByte(NaN),RangeError)
assert.throws(()=>samplePattern(257),RangeError)
assert.throws(()=>cameraBasis({...camera,up:[0,0,1]},33,17),RangeError)
for (const n of [1,2,3,4,5,6,7,8,13,16,24,32,63,64,127,128,255,256]) {
  const pattern=samplePattern(n)
  assert.equal(pattern.length,4*n)
  const xs=new Set(),ys=new Set()
  let x=0,y=0
  for (let i=0;i<pattern.length;i+=4) {
    xs.add(Math.floor((pattern[i]+.5)*n))
    ys.add(Math.floor((pattern[i+1]+.5)*n))
    x+=pattern[i]
    y+=pattern[i+1]
    close(Math.hypot(pattern[i+2],pattern[i+3]),1,1e-7)
  }
  assert.equal(xs.size,n)
  assert.equal(ys.size,n)
  close(x,0,1e-6)
  close(y,0,1e-6)
}

// Independent projection check with non-square aspect and non-perpendicular up.
const view={...scene,camera:{...camera,up:[0,1,.2]}}
let count=0
const pixel=(out,x,y)=>Array.from(out.data.slice((y*out.width+x)*4,(y*out.width+x)*4+4))
const black=[0,0,0]
await renderPixels(view,(origin,d)=>{
  const x=count%33,y=Math.floor(count/33)
  close(Math.hypot(...d),1)
  close(d[0]/-d[2],(2*x-32)/17)
  close(d[1]/-d[2],(16-2*y)/17)
  assert.deepEqual(origin,camera.eye)
  count++
  return black
})
assert.equal(count,33*17)

// A finite lens sees the very same focal-plane position as a pinhole for each
// subpixel, but rays intersecting an out-of-focus plane must spread out.
const sample={...scene,size:[17,17],samples:7}
const points=[]
function at(o,d,z) {
  const k=(z-o[2])/d[2]
  return [o[0]+k*d[0],o[1]+k*d[1]]
}
await renderPixels(sample,(o,d)=>{
  points.push([at(o,d,0),at(o,d,1)])
  return black
})
const focused={...sample,camera:{...camera,aperture:.6}}
let lens=0,spread=0,i=0
await renderPixels(focused,(o,d)=>{
  const [near,off]=points[i++]
  const [x,y]=at(o,d,0)
  close(x,near[0]);close(y,near[1])
  const r=Math.hypot(o[0],o[1])
  assert.ok(r<=.6000001)
  close(o[2],3)
  lens+=r*r
  spread+=Math.abs(off[0]-at(o,d,1)[0])
  return black
})
close(lens/i,.6**2/2,.006)
assert.ok(spread/i>.05)

// Half-coverage AA averages linear samples, including highlights above 1.
const edge=await renderPixels({...sample,samples:4},(_,d)=>d[0]>0?[2,1,.36]:black)
assert.deepEqual(pixel(edge,8,8),[232,206,141,255])
const rngImage=(config,extra)=>renderPixels(config,(_,d,rng)=>{
  const value=rng()
  if (extra&&d[1]>.3) for (let j=0;j<20;j++) rng()
  return [value,0,0]
})
const normal=await rngImage(focused,false)
assert.deepEqual(normal.data,(await rngImage(focused,true)).data)
assert.notDeepEqual(normal.data,(await rngImage({...focused,seed:123},false)).data)

const before=structuredClone(scene)
const out=await renderCPU(scene)
assert.equal(out.width,33)
assert.equal(out.height,17)
assert.ok(out.data instanceof Uint8ClampedArray)
assert.equal(out.data.length,33*17*4)
assert.deepEqual(pixel(out,16,8),[206,0,0,255])
assert.deepEqual(pixel(out,0,0),[0,0,0,255])
assert.deepEqual(pixel(await renderCPU({...scene,exposure:1}),16,8),[232,0,0,255])
const a=await renderCPU(focused),b=await renderCPU(focused)
assert.deepEqual(a.data,b.data)
assert.notEqual(a.data.buffer,b.data.buffer)
assert.deepEqual(scene,before)

const stop=new AbortController()
stop.abort()
await assert.rejects(renderCPU(scene,{signal:stop.signal}),{name:'AbortError'})
const immediate=new AbortController()
const running=renderCPU(scene,{signal:immediate.signal})
immediate.abort()
await assert.rejects(running,{name:'AbortError'})
const active=new AbortController(),reason=new Error('cancelled')
let rays=0
await assert.rejects(renderPixels(focused,()=>{
  if (++rays===100) active.abort(reason)
  return black
},active.signal),err=>err===reason)
assert.ok(rays>=100&&rays<=164)
console.log('Solid CPU camera, AA, focal plane, linear exposure, sampling, scene and abort OK')
