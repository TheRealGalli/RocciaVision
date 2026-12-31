// Static cloud masks, no filesystem or GPU.
import assert from 'node:assert/strict'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {checkSnowSettle,buildSnowSettle} from '../../engine/core/snow-settle.js'
import {checkRelief,buildRelief} from '../../engine/core/rain-relief.js'
import {modelWindow,skinKey} from '../../engine/core/model-window.js'

function model(snowSettle={},set={},given={},com={}){
  const B=library.model
  const defaults=Object.fromEntries(Object.entries(B.set).map(([k,[v]])=>[k,v]))
  return {B,set:{...defaults,spin:0,dust:0,...set},given:{snowSettle,...given},com:{...layerDefaults,...com}}
}
const setup=(...args)=>checkSnowSettle(model(...args))
const cloud=rows=>Float32Array.from(rows.flatMap(([x,y,z,nx=0,ny=1,nz=0])=>
  [x,y,z,.5,nx,ny,nz,.5,1,.25,.125,7]))
const mask=(cfg,rows)=>[...buildSnowSettle(cfg,cloud(rows))].slice(0,rows.length)
const close=(a,b,tol=2e-6)=>assert(Math.abs(a-b)<tol,`${a} vs ${b}`)
const defaults=setup()
assert.equal(checkSnowSettle({given:{}}),null)
assert.equal(defaults.resolution,128)
assert.equal(defaults.tolerance,8)
assert.equal(defaults.rows,65536)
assert.equal(defaults.slope,60)
assert.deepEqual(defaults,JSON.parse(JSON.stringify(defaults)))
assert.deepEqual(defaults,setup({},{heat:.3,frost:'p',wet:1},{coating:'macro',wetSource:{},heatSource:{}},{x:51,z:300,y:-15}))

// Exposed, sheltered, upside-down, vertical, invalid and boundary normals.
const rows=[[0,80,0],[0,30,0],[120,30,0,0,-1,0],[0,80,120,1,0,0],
  [120,30,120,0,0,0],[900,900,900,0,2,0],[-900,-900,-900]]
assert.deepEqual(mask(defaults,rows),[1,0,0,0,0,1,1])
assert.deepEqual(mask(setup({strength:0}),rows),rows.map(()=>0))
assert.deepEqual(mask(setup({strength:.25}),rows),[.25,0,0,0,0,.25,.25])
assert.deepEqual(mask(defaults,[[0,0,0],[0,-4,0],[0,-6,0],[0,-8,0]]),[1,1,.5,0])
assert.deepEqual(mask(defaults,[[0,9,0,0,-1,0],[0,0,0]]),[0,0])
assert.deepEqual(mask(defaults,[[0,9,0,0,0,0],[0,0,0]]),[0,0])

// Sample normals at a common cell centre, independently of relief.
// Below the soft cutoff the projected area follows cos(inclination).
const angles=Array.from({length:1801},(_,i)=>{
  const theta=i*Math.PI/1800
  return [0,0,0,3*Math.sin(theta),3*Math.cos(theta),0]
})
for(const slope of [1,15,37,54,60]){
  const levels=mask(setup({resolution:33,slope}),angles)
  let prev=1
  for(let i=0;i<levels.length;i++){
    const level=levels[i]
    assert(Number.isFinite(level)&&level>=0&&level<=prev)
    if(i<=10*(slope-15))close(level,Math.cos(i*Math.PI/1800))
    if(i>=10*slope)close(level,0)
    prev=level
  }
  assert.equal(levels[0],1)
}

// Sloping panel and the parallel sheet under it. A raw nearest-height
// comparison would reject the top plane along a row of cell edges.
const sheets=[]
for(let i=0;i<37;i++)for(let j=0;j<37;j++){
  const x=i*16-280,z=j*18-315
  for(const d of [0,35])sheets.push([x,.25*x-.3*z-d,z,-.25,1,.3])
}
const points=cloud(sheets),copy=points.slice()
const panel=setup({resolution:64,tolerance:1})
const weights=buildSnowSettle(panel,points)
assert.deepEqual(points,copy)
assert.equal(weights.length,4*Math.ceil(sheets.length/4))
const gain=1/Math.hypot(.25,1,.3)
for(let i=0;i<sheets.length;i++)close(weights[i],i%2===0?gain:0)
assert(weights.slice(sheets.length).every(x=>x===0))
const reversed=mask(panel,[...sheets].reverse())
assert.deepEqual(reversed.reverse(),[...weights.slice(0,sheets.length)])
assert.deepEqual(weights,buildSnowSettle(setup({resolution:64,tolerance:2},{size:450},{},{scale:4}),points))

// Disk, rectangular roof, corners, equal heights and a point above the roof.
const cover=[[6,7,8],[6,7.1,8],[-6,7,8],[7,7,-8],[13,7,0],[0,7,-9]]
assert.deepEqual(mask(setup({roof:{radius:10,y:7}}),cover),[0,1,0,1,1,0])
assert.deepEqual(mask(setup({roof:{radius:10,depth:8,y:7}}),cover),[0,1,0,0,1,1])
// Rotation (x,y,z) → (z,x,y) plus scaling and translation.
const rotated=setup({roof:{x:10,y:20,z:30,radius:20}},{spin:90},{},
  {turn:90,tilt:90,roll:90,x:10,y:20,z:30,scale:2})
assert.deepEqual(mask(rotated,[[-1,0,0,1,0,0],[2,0,0,1,0,0],[-20,20,0,1,0,0],[-20,40,0,0,1,0]]),[0,1,1,0])

for(const bad of [false,null,[],1,'p',{extra:true},{radius:null},{radius:0},{strength:-1},
    {strength:1.0001},{slope:0},{slope:60.001},{slope:'60'},{resolution:1},{resolution:128.2},
    {resolution:257},{tolerance:0},{radius:1e6},{roof:[]},{roof:{}},{roof:{y:8,radius:0}},
    {roof:{y:8,radius:1,depth:-1}},{roof:{y:8,radius:1,extra:1}},{roof:{y:8,radius:1,z:NaN}}])
  assert.throws(()=>setup(bad),/model.snowSettle/)
for(const layer of [model({},{spin:'t'}),model({},{dust:.1}),model({},{wave:1}),
  model({},{texture:.4}),model({},{},{target:'b'}),model({},{},{scene:{portrait:true}}),
  model({},{},{assembly:{}}),model({},{},{elastic:{}}),model({},{},{},{scale:-1})])
  assert.throws(()=>checkSnowSettle(layer,'act.'),/act.model.snowSettle/)
assert.throws(()=>buildSnowSettle(defaults,cloud([[NaN,0,0]])),/non-finite/)

// Mock an exact RVP with a shorter prefix than requested and a count
// indivisible by four. Preserve every old row and the rain field suffix.
const n=101,samples=cloud(Array.from({length:n},(_,i)=>[(i%11)*40,0,Math.floor(i/11)*25,0,i%3?-1:1,0]))
const build={cloud:async()=>samples,countOf:()=>n,readPack(_,actual,out){assert.equal(actual,n);out.set(samples)}}
const B=library.rain
const rain={B,com:layerDefaults,given:{relief:{resolution:32}},
  set:{...Object.fromEntries(Object.entries(B.set).map(([k,[v]])=>[k,v])),wind:0,windZ:0}}
for(const wavePath of [undefined,{points:[[0,0,0],[400,0,0]]}])for(const withRain of [false,true]){
  const layer=model({strength:.75},{},{scene:'synthetic.rvp',count:107,wavePath})
  const {given:g}=layer,set={...layer.set,...g}
  const snowMap=layer.snowMap=checkSnowSettle(layer)
  const rainMap=layer.rainMap=withRain?checkRelief([layer,rain]):null
  const ordinary=await library.model.data({set:{...set,snowSettle:undefined},build})
  const data=await library.model.data({set,build,rainMap,snowMap})
  const end=ordinary.length+4*Math.ceil(n/4)
  assert.equal(data[3],-ordinary.length/4)
  assert.deepEqual(data.slice(0,3),ordinary.slice(0,3))
  assert.deepEqual(data.slice(4,ordinary.length),ordinary.slice(4))
  assert.deepEqual(data.slice(ordinary.length,end),buildSnowSettle(snowMap,samples))
  if(withRain)assert.deepEqual(data.slice(end),buildRelief(rainMap,samples))
  else assert.equal(data.length,end)
  assert.notEqual(skinKey(g,rainMap,snowMap),skinKey(g,rainMap))
  assert.notEqual(skinKey(g,rainMap,snowMap),skinKey(g,rainMap,setup({strength:.7})))
  assert.equal(modelWindow([{layers:[layer]}],build.countOf).totalBytes,data.byteLength)
  // k comes from rv_model_row. Any permutation or wrap of the draw
  // order must still read the scalar for the chosen source row.
  const f0=1337
  for(let i=0;i<2*n;i++){
    const source=(i*31)%n,k=f0+1+source*3
    const r=(k-f0-1)/3,at=f0-data[3]+Math.floor(r/4)
    assert.equal(data[4*(at-f0)+r%4],source%3?0:.75)
  }
}
const shader=library.model.shaderFor([{snowSettle:{},heatSource:{phaseChange:true}}])
const deposit=shader.indexOf('rvPhaseIce=rv_settle(f0,k,rv_frost(')
assert(deposit>=0&&deposit<shader.indexOf('let lost=clamp(1.-rvPhaseIce.w'))
assert(!library.model.shaderFor([{}]).includes('rv_settle('))
assert(library.model.shaderFor([{snowSettle:{}}]).includes('let ice=rv_settle(f0,k,rv_frost('))
console.log('snow settle OK, 9,005 angles, 2,738 sloped points both orders, static covers, offsets and melt')
