import assert from 'node:assert/strict'
import model from '../../engine/core/worlds/model.js'
import {modelWindow} from '../../engine/core/model-window.js'
import {waveSegments,writeArcLengths} from '../../engine/core/wave-path.js'

const points=[[0,0,0],[100,0,0],[100,0,50],[0,0,50]]
const rows=new Float32Array(12*5)
for(const [i,p] of [...points,[25,2,50]].entries())rows.set(p,i*12)
const build={cloud:async()=>rows}
const plain={scene:'a.rvp'}
const open={...plain,wavePath:{points}}
const ring={...plain,wavePath:{points,loop:true}}
const paired={...open,target:'a.rvp',paired:true,midPose:'a.rvp',wavePath:{points,origin:.5}}
const inputs=[plain,open,ring,paired]
const [base,a,b,c]=await Promise.all(inputs.map(set=>model.data({set,build})))
assert.equal(base.length,64)
assert.deepEqual([...a.slice(-8)],[0,100,150,250,225,0,0,0])
assert.deepEqual(b.slice(-8),a.slice(-8))
assert.deepEqual(c.slice(-8),a.slice(-8))
const flipped={...plain,wavePath:{points,origin:1,reflection:-.7,attenuation:.5}}
const sheet=[]
model.sheet(sheet,{}, {P:0,given:flipped})
assert.deepEqual(sheet[8],[0,250,250,0])
assert.deepEqual(sheet[9],[.5,-.7,0,0])
model.sheet(sheet,{}, {P:0,given:ring})
assert.deepEqual(sheet[8],[0,300,0,1])
const acts=[open,flipped].map(given=>({layers:[{B:{name:"model"},given:{...given,count:1000000}}],tr:{seconds:1}}))
assert.equal(modelWindow(acts).bytes,52000016)
assert.equal(c[2],-1)
assert.equal(c[3],15)
const layers=inputs.map(given=>({B:model,given}))
assert.equal(modelWindow([{layers}],()=>5).bytes,base.byteLength+a.byteLength+b.byteLength+c.byteLength)
for(const bad of [{points,loop:true,reflection:-1},{points,reflection:1.1},{points,attenuation:-1},{points:points.slice(0,1)},{points,origin:1.5},{points,closed:true},{points:[points[0],points[0]]},{points,loop:1}])
 assert.throws(()=>waveSegments(bad),/wavePath/)
// Force the block search to visit an exact crossing. The first span wins
// ties even if later spans have closer bounding boxes on nearby samples.
const longPath=Array.from({length:48},(_,i)=>[i*10,0,0])
longPath.push([250,30,0],[250,-30,0])
const guide=waveSegments({points:longPath})
const cloud=new Float32Array(12*4),u=new Float32Array(4)
for(const [i,p] of [[250,0,0],[250,-5,0],[17,0,0],[401,1,0]].entries())cloud.set(p,i*12)
writeArcLengths(guide,cloud,u)
assert.deepEqual([...u],[250,Math.fround(guide.length-25),17,401])
console.log('Wave path OK · same XY distinct depths, partial edge, loop, offset, midPose and packed GPU size')
