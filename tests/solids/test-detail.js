import assert from 'node:assert/strict'
import {solid} from '../../engine/solids/index.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {normalizeScene} from '../../engine/solids/schema.js'
const scene={size:[48,32],samples:4,objects:[{size:[2,2,2]}],
  camera:{eye:[0,0,4],focus:5,aperture:.4},lights:[{radius:2}]}
const region={x:11,y:7,width:19,height:17}
const run=(o={},opts)=>solid({op:'detail',scene,backend:'cpu',region,...o},opts)
const pair=await run()
assert.equal(pair.mode,'samples')
assert.equal(pair.a.samples,4)
assert.equal(pair.b.samples,8)
assert.equal(pair.rays,19*17*12)
assert.equal(pair.fullBounds.x,pair.difference.bounds.x+11)
assert.equal(pair.fullBounds.y,pair.difference.bounds.y+7)
const ctx=pair.canvas.getContext('2d')
const rgba=ctx.getImageData(0,0,pair.canvas.width,pair.canvas.height).data
const pixel=([x,y],i,j,k)=>rgba[4*(pair.canvas.width*(y+j*pair.zoom)+x+i*pair.zoom)+k]
const [a,b]=await Promise.all([4,8].map(async samples=>(await renderCPU(normalizeScene({...scene,samples}))).data))
for(let y=0;y<17;y++) for(let x=0;x<19;x++) for(let k=0;k<3;k++){
  const g=4*((region.y+y)*48+x+region.x)+k
  assert.equal(pixel(pair.a.origin,x,y,k),a[g])
  assert.equal(pixel(pair.b.origin,x,y,k),b[g])
  assert.equal(pixel(pair.deltaOrigin,x,y,k),Math.min(255,4*Math.abs(a[g]-b[g])))
}
const noisy=await run({testSeed:2})
assert.equal(noisy.mode,'seed')
assert.equal(noisy.a.samples,noisy.b.samples)
assert.equal(noisy.b.seed,2)
assert(noisy.difference.rmse>0)
assert.deepEqual(noisy.difference,(await run({testSeed:2})).difference)
const fine={size:[33,32],samples:4,camera:{eye:[0,0,1000],fov:2*Math.atan(32/2000)*180/Math.PI},
  objects:[{shape:'box',size:[.125,36,.001]}],materials:{default:{color:'#ffffff',emission:1}},
  lights:[],background:'#000000',ambient:0}
const wire={scene:fine,region:undefined}
assert.equal((await run({...wire,testSeed:2})).difference.changedPixels,0)
assert.deepEqual((await run(wire)).fullBounds,{x:16,y:0,width:1,height:32})
const tiny={x:4095,y:4095,width:1,height:1}
const big={...scene,size:[4096,4096],samples:256}
assert.equal((await run({scene:big,region:tiny})).b.samples,128)
for(const arg of [{testSamples:4},{testSamples:1.5},{testSeed:1},{testSeed:null},{testSamples:null},
  {testSeed:0,testSamples:5},{testSamples:257},{grade:{}},{region:tiny},{region:null},
  {scene:big,region:{x:0,y:0,width:32,height:32}},{scene:big,region:{x:0,y:0,width:193,height:1}}])
  await assert.rejects(run(arg))
await assert.rejects(run({},{signal:AbortSignal.abort()}),{name:'AbortError'})
console.log('Native 1:1 crop, two sample counts, repeat seed, 4x delta and 4096² budget OK')
