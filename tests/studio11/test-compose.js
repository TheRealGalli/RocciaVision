import assert from 'node:assert/strict'
import {compose,example,run} from '../../engine/studio11/compose.js'

const diagnostic=run(example)
assert.deepEqual(diagnostic,run(JSON.parse(JSON.stringify(example))))
assert.equal(diagnostic.stats.visible,1)
assert.equal(diagnostic.stats.occluded,1)
assert.ok(diagnostic.brightest.x<example.width/2)
assert.ok(diagnostic.brightest.rgb[0]>diagnostic.brightest.rgb[2])
const plain={...example,points:[example.points[0]]}
assert.deepEqual(run(plain).brightest,diagnostic.brightest)
assert.throws(()=>run({...example,width:513}))
assert.throws(()=>run({...example,plane:Infinity}))
assert.throws(()=>run({...example,typo:3}))

const width=25,height=25,n=width*height
const camera={eye:[0,0,0],target:[0,0,-1],up:[0,1,0],fov:90}
const rgb=new Float32Array(3*n),depth=new Float32Array(n).fill(Infinity)
const base={width,height,camera,rgb,depth}
const point={position:[0,0,-12.5],color:'#ff0000',radius:1,intensity:2}
const render=(particle={},options={})=>compose({...base,points:[{...point,...particle}],...options})
const at=({rgba},x=12,y=12)=>Array.from(rgba.subarray(4*(width*y+x),4*(width*y+x+1)))
const red=(im,x,y)=>at(im,x,y)[0]
const blank=compose(base),frame=render()
assert.deepEqual(at(blank),[0,0,0,255])
assert.ok(frame.rgba instanceof Uint8Array)
assert.equal(frame.rgba.length,n*4)
assert.ok(red(frame)>red(frame,13) && red(frame,13)>0)
assert.equal(red(frame,13),red(frame,12,11))
assert.equal(red(frame,14),0)
assert.deepEqual(at(frame).slice(1),[0,0,255])
assert.deepEqual(frame,render())
assert.ok(rgb.every(v=>v===0) && depth.every(v=>v===Infinity))
assert.ok(red(render({position:[4,3,-12.5]}),16,9)>0)
assert.ok(red(render({position:[-12.5,3,-4]},{camera:{...camera,target:[-1,0,0]}}),16,9)>0)
assert.ok(red(render({position:[0,0,-6.25]}),14)>0)
for(const pos of [[0,0,1],[0,0,-.0099],[0,100,-12.5]]){
  const output=render({position:pos})
  assert.equal(output.stats.clipped,1)
  assert.deepEqual(output.rgba,blank.rgba)
}

// Subpixel emitters straddling a boundary exchange energy smoothly.
const tiny=x=>render({radius:.32,position:[x,0,-12.5]})
assert.equal(red(tiny(.5)),red(tiny(.5),13))
assert.ok(red(tiny(.49))>red(tiny(.51)))
assert.ok(Math.abs(red(tiny(.49))-red(tiny(.51)))<6)
assert.equal(red(tiny(.49)),red(tiny(.51),13))
assert.ok(red(render({radius:.01}))<red(tiny(0)))

// A partially occluded sprite uses per-pixel camera Z, not radial distance.
// Hidden energy never reaches bloom, even when the sprite is very bright.
const wall=new Float32Array(n).fill(12.5)
const hidden=render({intensity:1e8},{depth:wall,bloom:2})
assert.equal(hidden.stats.occluded,1)
assert.deepEqual(hidden.rgba,blank.rgba)
wall[12*width+13]=12.51
const sliver=render({},{depth:wall})
assert.equal(sliver.stats.partial,1)
assert.equal(sliver.stats.visible,1)
assert.equal(sliver.stats.contributions,1)
assert.equal(red(sliver),0)
assert.equal(red(sliver,13),red(frame,13))
assert.ok(red(render({},{bloom:.4}),14)>0)
assert.ok(red(render({},{bloom:2}),14)>red(render({},{bloom:.4}),14))
const pair=compose({...base,points:[point,{...point,color:'#0000ff'}]})
assert.equal(at(pair)[2],red(frame))
assert.equal(red(pair),red(frame))
assert.ok(red(render({},{exposure:-1}))<red(frame))
assert.ok(red(render({},{exposure:1}))>red(frame))

// Check against the reference display curve without the lookup table.
const input=Float32Array.from({length:3*n},(_,i)=>8*(i/(3*n-1))**3)
const curve=compose({...base,rgb:input})
for(const [i,x] of input.entries()){
  const y=Math.min(1,x*(2.51*x+.03)/(x*(2.43*x+.59)+.14))
  const expected=Math.round(255*(y<=.0031308?12.92*y:1.055*y**(1/2.4)-.055))
  assert.ok(Math.abs(curve.rgba[4*Math.floor(i/3)+i%3]-expected)<=1)
}
const hot=compose({width:1,height:1,camera,rgb:Float32Array.of(3e38,0,0),depth:Float32Array.of(1),bloom:2,exposure:20})
assert.deepEqual(Array.from(hot.rgba),[255,0,0,255])

let invoked=false
const trap={...point,get position(){invoked=true}}
for(const change of [{width:0},{height:4097},{width:4096,height:4096},{width:3.5},{exposure:NaN},
  {exposure:-21},{bloom:-1},{bloom:2.1},{points:null},{points:new Array(100001)},
  {points:new Array(1)},{points:[trap]},{camera:null},{camera:{...camera,target:[0,0,0]}},
  {camera:{...camera,up:[0,0,1]}},{camera:{...camera,fov:180}},{rgb:[0]},{depth:new Float32Array(n)},
  {rgb:new Float32Array(3*n).fill(Infinity)},{rgb:new Float32Array(3*n).fill(-1)},
  {depth:new Float32Array(n).fill(NaN)}]) assert.throws(()=>compose({...base,...change}))
assert.equal(invoked,false)
for(const bad of [{position:[0,0]},{position:[NaN,0,0]},{color:'red'},{intensity:-1},{radius:0}])
  assert.throws(()=>render(bad))
assert.throws(()=>compose({...base,width:128,height:128,rgb:new Float32Array(128*128*3),
  depth:new Float32Array(128*128).fill(Infinity),points:Array(2049).fill({...point,radius:1000})}),/area/)
console.log('Studio 1.1 • projection, coverage, Z clipping, HDR, bloom, source integrity and budgets OK')
