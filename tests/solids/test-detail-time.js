import assert from 'node:assert/strict'
import {solid} from '../../engine/solids/index.js'
import {render} from '../../engine/solids/render.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {exposureTime} from '../../engine/solids/camera-check.js'

// Half-open exposure change begins exactly on sample 0 of the last frame.
// Computing 6/25 - .25/25 directly used to land one double before .23.
const scene={size:[28,22],fps:25,duration:.26,samples:2,objects:[{}],
  tracks:[{path:'exposure',ease:'hold',keys:[[0,-5],[.23,5],[.24,-5]]}]}
const region={x:7,y:3,width:16,height:14}
const run=(opts={},settings)=>solid({op:'detail',scene,backend:'cpu',region,seconds:.24,shutter:1,...opts},settings)
const pair=await run({testTemporal:2})
assert.equal(pair.mode,'temporal')
assert.deepEqual(pair.a.times,[.24])
assert.deepEqual(pair.b.times,[.23,.25])
assert.equal(pair.difference.changedPixels,16*14)
assert.equal(pair.rays,16*14*2*3)
const changed=await run({temporal:2,testSeconds:.2})
assert.equal(changed.mode,'seconds')
assert.deepEqual(changed.a.times,[.23,.25])
assert.deepEqual(changed.b.times,[.19,.21])
assert.deepEqual(changed.difference,pair.difference)
assert.equal((await run({temporal:2,testSeconds:.2,shutter:0})).difference.changedPixels,0)
const first=await run({temporal:3,seconds:0,testSeconds:.01})
assert.equal(first.a.times[0],0)
assert.equal(first.a.times[1],0)
const last=await run({temporal:8,testSeconds:.26})
assert.equal(last.b.times.at(-1),.26)

const moving={...scene,tracks:[{path:'objects.o.center',keys:[[0,[-1,0,0]],[.26,[.75,0,0]]]}],
  objects:[{id:'o'}]}
async function parity(r,p,backend){
  // Read the same pixels from an independently rendered full frame.
  const ref=await render(normalizeScene(moving),{op:'preview',backend,seconds:p.seconds,temporal:p.temporal,shutter:p.shutter})
  const raw=ref.canvas.getContext('2d').getImageData(region.x,region.y,region.width,region.height).data
  const {zoom,canvas}=r
  const data=canvas.getContext('2d').getImageData(...p.origin,region.width*zoom,region.height*zoom).data
  for(let y=0;y<region.height;y++)for(let x=0;x<region.width;x++)for(let c=0;c<4;c++)
    assert.equal(data[4*(y*region.width*zoom+x)*zoom+c],raw[4*(y*region.width+x)+c])
}
for(const backend of ['cpu','auto']){
  const r=await run({scene:moving,seconds:.13,temporal:3,testTemporal:7,backend})
  assert(r.difference.changedPixels>0)
  for(const p of [r.a,r.b])await parity(r,p,r.backend)
  console.log('Exact shutter crop matched both full frames',r.backend)
}

for(const o of [{testTemporal:0},{testTemporal:1},{testTemporal:9},{testTemporal:null},
  {testTemporal:2,shutter:0},{testTemporal:2,testSeconds:.2},{testSeconds:null},{testSeconds:.24},
  {testSeconds:1},{testSeconds:-1},{testSeconds:.2,testSamples:2},{testTemporal:4,testSeed:42},
  {scene:{...scene,samples:256},testTemporal:8}])await assert.rejects(run(o))
await assert.rejects(run({testTemporal:2},{signal:AbortSignal.abort()}),{name:'AbortError'})

// Compare on-grid sample timestamps with simple rational arithmetic, while
// leaving off-grid stills untouched, including a one-ULP edit.
const t=new Float64Array([.24])
new BigUint64Array(t.buffer)[0]--
assert.equal(exposureTime(t[0],0,1,1,25,1),t[0])
assert(exposureTime(t[0],0,2,1,25,1)<.23)
let checks=0
for(const [rate,den] of [[24,1],[25,1],[30,1],[50,1],[60,1],[24000,1001],[30000,1001],[60000,1001]]){
  const fps=rate/den
  for(const frame of [1,6,17,100,Math.floor(299*fps)])for(let n=1;n<=8;n++)
    for(let k=0;k<n;k++)for(const q of [1,3,5,10]){
      const j=2*k+1-n
      const expected=j?(frame*20*n+j*q)*den/(rate*20*n):frame/fps
      assert.equal(exposureTime(frame/fps,k,n,q/10,fps,300),expected)
      checks++
    }
}
console.log('Exposure grid, exact cut and adjacent photo verified',checks)
