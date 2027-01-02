import assert from 'node:assert/strict'
import {createShader,example,run} from '../../engine/studio11/shade.js'

const {camera,material:copper}=example
const steel={color:'#b8c5ce',metalness:.94,roughness:.24,emission:0,anisotropy:.52,brushed:.25}
const check=v=>assert.ok(v.length===3&&v.every(x=>Number.isFinite(x)&&x>=0))
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10*Math.max(1,Math.abs(y)),x+' versus '+y)
const frozen=JSON.stringify(example)
const probe=run()
assert.deepEqual(probe,run(JSON.parse(frozen)))
assert.deepEqual(probe,run({...example,time:10}))
assert.ok(probe.luminance>1)
assert.ok(probe.linearRGB[0]>2*probe.linearRGB[1])
const origin=[0,0,0],front=[0,0,1]
const shade=createShader({camera})
const base=shade(origin,front,copper)
assert.deepEqual(base,shade(new Float32Array(origin),new Float64Array([0,0,-2]),copper))
const high=shade(origin,front,{...copper,emission:3})
near(high[0]-base[0],3*((227/255+.055)/1.055)**2.4)
const delta=(position,m)=>createShader({camera,lights:[{position,power:4,color:'#ffffff'}]})
  (origin,front,m)[0]-shade(origin,front,m)[0]
for(const a of [-1,-.5,0,.5,1]) {
  const m={...copper,anisotropy:a,brushed:0}
  const x=delta([1,0,2],m),y=delta([0,1,2],m)
  if (a===0) near(x,y)
  else assert.ok(a*(y-x)>0)
  near(delta([1,0,2],{...m,brushAxis:[1,0,0]}),y)
  near(delta([1,0,2],{...m,brushAxis:front}),delta([0,1,2],{...m,brushAxis:front}))
  near(delta([0,0,-1],m),0)
  near(delta(origin,m),0)
}
// Direct-light strength, normal incidence. GGX NDF = 1/(pi*alpha^2),
// correlated Smith visibility = 1/4, white metal Fresnel = 1.
near(delta([0,0,2],{color:'#ffffff',metalness:1,roughness:.5}),4/4.01/(4*Math.PI*.5**4))
const brush=run({...example,material:{...copper,brushed:0}})
assert.notDeepEqual(brush,probe)
const stats=[]
for (const m of [copper,steel]) {
  const sum=[0,0,0]
  let high=0,count=0
  for (let x=-32;x<=32;x++) for (let y=-32;y<=32;y++) {
    const z=Math.sqrt(32**2-x*x-y*y)
    if (!(z>0)) continue
    const p=[x/64,y/64,z/64]
    const rgb=shade(p,p,m)
    check(rgb)
    count++
    if (Math.max(...rgb)>1) high++
    for(let i=0;i<3;i++) sum[i]+=rgb[i]
  }
  assert.ok(high>count*.04&&high<count*.5)
  if (m===copper) assert.ok(sum[0]>2*sum[1]&&sum[1]>2*sum[2])
  else assert.ok(sum[2]>sum[0]&&sum[2]<1.4*sum[0])
  stats.push({count,high,mean:sum.map(x=>+(x/count).toFixed(4))})
}
for (const m of [{color:'#ef0'},{roughness:1.01},{metalness:-1},{anisotropy:2},
  {brushed:Infinity},{emission:NaN},{brushAxis:origin},{brushAxis:[0,null,0]}])
  assert.throws(()=>shade(origin,front,m))
for (const q of [{lights:Array(17)},{lights:[{}]},{time:-1},{normal:origin},
  {position:camera.eye},{camera:{...camera,up:front}},{camera:{...camera,eye:[0,'2',1]}}])
  assert.throws(()=>run({...example,...q}))
const intense=createShader({camera,lights:[{position:[0,0,.01],power:1e8,color:'#ffffff'}]})
for(const n of [front,[0,1,0],[1,1e-10,1e-12],[1e-8,0,-1]]) for(const a of [-1,0,1])
  check(intense(origin,n,{...steel,roughness:0,anisotropy:a,brushed:1,emission:1e5}))
assert.equal(JSON.stringify(example),frozen)
console.log('Studio 1.1 • HDR metals, anisotropic GGX, emission, validation OK',JSON.stringify(stats))
