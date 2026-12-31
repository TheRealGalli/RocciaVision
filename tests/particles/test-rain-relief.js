import assert from 'node:assert/strict'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {buildRelief,checkRelief} from '../../engine/core/rain-relief.js'

// The same expanded numeric defaults as stage.readAct. No scene, GPU or files.
function layer(name,set={},given={},com={}){
  const B=library[name]
  const defaults=Object.fromEntries(Object.entries(B.set).map(([k,[v]])=>[k,v]))
  return {B,set:{...defaults,...set},given,com:{...layerDefaults,...B.common,...com}}
}
const model=(set={},given={},com={})=>layer('model',{spin:0,dust:0,...set},given,com)
const rain=(relief={},set={},com={})=>layer('rain',{wind:0,windZ:0,...set},{relief},com)
const cloud=rows=>Float32Array.from(rows.flatMap(([x,y,z,nx=0,ny=1,nz=0])=>
  [x,y,z,.25,nx,ny,nz,.5,1,.25,.125,7]))
const close=(a,b,tol=.00005)=>assert(Math.abs(a-b)<tol,`${a} vs ${b}`)
function cell(data,x,z){
  const start=4*(5+x+z*data[0])
  return [...data.subarray(start,start+4)]
}
const defaults=checkRelief([rain(),model()])
assert.equal(defaults.rain,0)
assert.equal(defaults.model,1)
assert.equal(defaults.rows,5+128*128)
assert.equal(defaults.coat,true)
assert.equal(defaults.tolerance,8)
assert.deepEqual(defaults,JSON.parse(JSON.stringify(defaults)))
assert.deepEqual(defaults.matrix,[1,0,0,0,0,1,0,0,0,0,1,0])
assert(defaults.radius>Math.hypot(defaults.width,defaults.depth)/256)
assert.equal(defaults.cellChecks,4*262144)
const box={width:320,depth:640,floorY:-100,height:400}
const grid=(spec={},subject=model())=>checkRelief([subject,rain({resolution:32,radius:8,...spec},box)])
const setup=grid()
const X=i=>-155+i*10,Z=j=>-310+j*20

// Two layers, a hole through both, one missing upper cell. The position
// of the top surface is independent of the order of the source samples.
const planes=[]
for(let j=0;j<32;j++)for(let i=0;i<32;i++){
  if(i===28&&j===3)continue
  planes.push([X(i),-50,Z(j)])
  if(i!==3||j!==28)planes.push([X(i),80,Z(j),0,-2,0])
}
planes.push([X(28),-100,Z(3)],[X(28),-105,Z(3)],[X(32),125,Z(3)])
const points=cloud(planes),copy=points.slice()
const data=buildRelief(setup,points)
assert.deepEqual(points,copy)
assert.deepEqual(data,buildRelief(JSON.parse(JSON.stringify(setup)),cloud(planes.reverse())))
assert.equal(data.byteLength,16*setup.rows)
assert.deepEqual([...data.slice(0,8)],[32,320,640,8,-100,300,1,1023/1024])
assert.deepEqual([...data.slice(8,20)],setup.matrix)
assert.deepEqual(cell(data,28,3),[-100,0,0,0])
assert.deepEqual(cell(data,3,28),[-50,0,1,0])
assert.deepEqual(cell(data,31,3),[80,0,1,0])
assert.deepEqual(cell(data,0,0),[80,0,1,0])
assert.deepEqual(cell(data,31,31),[80,0,1,0])

// Tangent-plane reconstruction from displaced samples on a sloped panel.
// The plane descends along Z and rises along X. Check all four channels.
const sloped=[],height=(x,z)=>55+.2*x-.15*z
for(let j=0;j<32;j++)for(let i=0;i<32;i++){
  const x=X(i)+(i%2?2:-2),z=Z(j)+(j%2?4:-4)
  sloped.push([x,height(x,z),z,-.2,1,.15])
}
const panel=buildRelief(grid({coat:false,tolerance:4}),cloud(sloped))
assert.deepEqual([...panel.slice(3,8)],[4,-100,300,0,1])
for(let j=0;j<32;j++)for(let i=0;i<32;i++){
  const [y,a,b,c]=cell(panel,i,j)
  close(y,height(X(i),Z(j)))
  close(Math.hypot(a,b,c),1)
  close(a/b,-.2);close(c/b,.15)
  assert(b>0)
}

// Exact disc edges, anisotropic cells, zero normals and vertical walls.
const disc=buildRelief(grid({radius:20}),cloud([[X(7),20,Z(8),0,0,0]]))
assert.equal(disc[7],7/1024)
assert.deepEqual(cell(disc,9,8),[20,0,1,0])
assert.deepEqual(cell(disc,7,9),[20,0,1,0])
assert.deepEqual(cell(disc,8,9),[-100,0,0,0])
const wall=buildRelief(setup,cloud([[X(15)+1,17,Z(15),1,0,0]]))
assert.deepEqual(cell(wall,15,15),[17,1,0,0])
assert.equal(buildRelief(setup,cloud([[0,-101,0]]))[7],0)
const edge=[[X(6),40,Z(2),0,1,0],[X(6),40,Z(2),1,0,0],[X(6),40,Z(2),0,-1,1]]
const tied=buildRelief(setup,cloud(edge))
assert.deepEqual(cell(tied,6,2),[40,0,1,0])
assert.deepEqual(buildRelief(setup,cloud(edge.reverse())),tied)

// Independent brute-force reference for 17,018 centres on rectangular
// grids, including odd resolutions and points outside the rain footprint.
let seed=17
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
for(let n=32;n<44;n++){
  const bounds={width:100+random()*700,depth:110+random()*1000,floorY:0,height:500}
  const spec={resolution:n,radius:2+random()*45}
  const cfg=checkRelief([model({},{count:100}),rain(spec,bounds)])
  const {width:w,depth:d,radius:r}=cfg
  const rows=cloud(Array.from({length:100},()=>[(random()-.5)*w*1.1,random()*440,(random()-.5)*d*1.1]))
  const field=buildRelief(cfg,rows)
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)*w/n-w/2,z=(j+.5)*d/n-d/2
    let best=0
    for(let k=0;k<rows.length;k+=12)
      if((x-rows[k])**2+(z-rows[k+2])**2<=r*r)best=Math.max(best,rows[k+1])
    assert.equal(field[20+4*(i+n*j)],best)
  }
}

// A camera change never moves the receiver. Positive rotation about each
// axis and a mixed pose test the WGSL order, including model spin.
const pose={turn:90,tilt:90,roll:90,x:5,y:13,z:10,scale:3}
const rotated=model({size:450,spin:90},{},pose)
const otherView={...rotated,camera:{turn:'55*p',tilt:38}}
const config=grid({},rotated)
assert.deepEqual(config,grid({},otherView))
// (x,y,z) -> (z,y,-x) -> (-y,z,-x) -> (-y,x,z) -> (z,x,y)
const expected=[0,0,1.5,5,1.5,0,0,13,0,1.5,0,10]
config.matrix.forEach((v,i)=>close(v,expected[i]))
const transformed=buildRelief(config,cloud([[10,40,20,1,0,0]]))
const val=cell(transformed,19,19)
close(val[0],28);close(val[1],0);close(val[2],1);close(val[3],0)
const roof=rain({},{roofRadius:150,roofY:240,roofDepth:70,clock:'T',intensity:'kick'})
assert.equal(checkRelief([model({wet:'p'}),layer('ripples'),roof]).rain,2)
assert.equal(checkRelief([model({},{wetSource:{}}),rain({coat:false})]).coat,false)

// Exercise the real world packer on a synthetic, non-aligned cloud.
// Wave path lengths are packed after geometry and before the relief.
for(const path of [false,true]){
  const set={scene:{},count:101,...path&&{wavePath:{points:[[-100,0,0],[100,0,0]]}}}
  const raw=points.subarray(0,set.count*12)
  const build={cloud:async()=>raw}
  const rainMap=grid({},model({},set))
  const old=await library.model.data({set,build})
  const packed=await library.model.data({set,build,rainMap})
  assert.equal(old.length,4+raw.length+(path?104:0))
  assert.equal(packed.length,old.length+4*rainMap.rows)
  assert.deepEqual(packed.subarray(0,old.length),old)
  assert.deepEqual(packed.subarray(old.length),buildRelief(rainMap,raw))
}

// No option is a complete bypass. Reject ambiguous combinations at stage
// expansion, before loading a model or allocating any map.
assert.equal(checkRelief([layer('model'),layer('rain')]),null)
const rejects=(layers,pattern=/rain\.relief/)=>assert.throws(()=>checkRelief(layers,'acts[2].'),pattern)
for(const layers of [[rain()],[rain(),model(),model()],[rain(),model(),layer('rain')],
    [layer('model',{},{relief:{}}),layer('rain')],[rain(),model(),layer('ripples',{rainLink:1})]])
  rejects(layers)
for(const spec of [null,false,[],{unknown:4},{resolution:31},{resolution:257},{resolution:32.5},
    {radius:-1},{radius:Infinity},{radius:0},{tolerance:'8'},{tolerance:0},{coat:1}])
  rejects([rain(spec),model()])
for(const patch of [{wind:1},{windZ:-1},{wind:'0'},{sphereRadius:1},{width:'100+p'},{depth:99},
    {speed:{speed:'1'}},{gravity:NaN},{floorY:-3001},{height:0},{seed:1.5},{drops:5},
    {roofRadius:20,roofY:-500},{roofRadius:20,roofY:'250*p'},{roofDepth:4501}])
  rejects([rain({},patch),model()])
for(const change of [{scale:2},{x:1},{y:1},{z:1},{roll:2},{turn:5},{tilt:'T'}])
  rejects([rain({},{},change),model()])
for(const change of [{size:0},{dust:.03},{spin:{speed:'1'}},{spin:'t'},{dust:'p'},
    {wave:1},{scatter:.25},{morph:1},{coil:.4},{texture:.1},{assemble:.9},{open:.5},
    {loose:1},{voice:1},{fracture:'t'},{strata:1},{ring:1},{groove:1},{release:1}])
  rejects([rain(),model(change)])
for(const change of [{scale:0},{scale:-1},{turn:'1+kick'},{x:'p'},{tilt:Infinity},{z:NaN}])
  rejects([rain(),model({},{},change)])
for(const given of [{count:99},{count:1_000_001},{scene:{portrait:true}},{motion:[]},{rig:{}},{assembly:{}},{face:{}},{target:{}},
    {paired:true},{midPose:'test'},{elastic:{}},{pen:{}},{wetSource:{}}])
  rejects([rain(),model({},given)])
rejects([rain(),layer('model')],/acts\[2\]\.rain\.relief.*spin/)
for(const input of [[],new Float32Array(0),new Float32Array(13),new Float64Array(12),
    cloud([[NaN,0,0]]),cloud([[0,1,2,0,NaN,0]])])
  assert.throws(()=>buildRelief(setup,input),/rain\.relief/)
assert.throws(()=>buildRelief(setup,cloud([[X(1),310,Z(5)]])),/height/)
assert.equal(buildRelief(setup,cloud([[X(50),310,Z(5)]]))[7],0)

// Worst-case cost includes the full box per point. Check both the declared
// sample budget and the actual source length, without doing an expensive build.
const dense=model({},{count:1_000_000}),small={width:100,depth:100}
const auto=checkRelief([dense,rain({resolution:256},small)])
assert(auto.radius>0&&auto.radius<8&&auto.cellChecks<=32_000_000)
assert.equal(auto.rows,65541)
rejects([dense,rain({resolution:256,radius:8},small)],/cell checks/)
const cheap=checkRelief([model({},{count:100}),rain({resolution:256,radius:80},small)])
assert.equal(cheap.cellChecks,6553600)
assert.throws(()=>buildRelief(cheap,new Float32Array(500*12)),/cell checks/)
console.log('Rain relief CPU: static transforms, planes, normals, openings, layers and cost limits passed.')
