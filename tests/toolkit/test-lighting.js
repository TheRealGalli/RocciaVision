import assert from 'node:assert/strict'
import {run,info} from '../../engine/toolkit/lighting.js'
import {linearRGB, luminance, swatch} from '../../engine/toolkit/lighting/color.js'
import {shadeSurface} from '../../engine/machine/optics.js'
import {run as assemble} from '../../engine/toolkit/assembly.js'
import {build} from '../../engine/solids/build.js'
import {patchMeter} from '../../engine/toolkit/lighting/solids.js'

const {bounds,camera} = info.example
const make = extra => run({bounds,camera,...extra})
const near = (a,b,tol=1e-10) => assert.ok(Number.isFinite(a) && Math.abs(a-b) <= tol*Math.max(1,Math.abs(b)), a+' vs '+b)
const vector = (a,b,tol) => a.forEach((v,i)=>near(v,b[i],tol))
const diff = (a,b) => a.map((v,i)=>v-b[i])
const len = a => Math.hypot(...a)
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0)
const unit = a => a.map(v=>v/len(a))
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u]
const finite = result => JSON.stringify(result,(_,v)=>{
  if (typeof v === 'number') assert.ok(Number.isFinite(v))
  return v
})
const initial = JSON.stringify(info)
const example = run(info.example)
assert.deepEqual(example,run(JSON.parse(initial).example))
assert.deepEqual(example.roles,['key','fill','rim'])
assert.equal(example.lights.length,3)
for (const l of example.lights) {
  assert.deepEqual(Object.keys(l).sort(),['color','position','power','radius'])
  assert.match(l.color,/^#[0-9a-f]{6}$/)
  assert.ok(l.radius>0 && l.power>0)
  assert.ok(len(l.position)-l.radius>1.5)
}
example.lights[0].position[0]=0
example.camera.eye[0]=5
example.bounds.min[0]=9
assert.equal(JSON.stringify(info),initial)
assert.notDeepEqual(example,run(info.example))

// Color management and independent irradiance measurement.
for (let c=0;c<256;c++) {
  const hex='#'+c.toString(16).padStart(2,'0').repeat(3)
  assert.equal(swatch(linearRGB(hex)),hex)
}
near(luminance('#0000ff'),.0722)
near(luminance('#808080'),.21586050011389926)
const mixed = make({colors:{fill:'#0000FF'},contrast:4,exposure:1})
const [key,fill] = mixed.lights
near(key.power/len(key.position)**2,2)
near(fill.power*.0722/len(fill.position)**2,.5)
near(mixed.contrast.stops,2)
const front = make({})
const boosted = make({exposure:1})
front.samples.forEach((s,i)=>vector(boosted.samples[i].linear,s.linear.map(v=>v*2)))
assert.ok(make({exposure:8}).warnings.includes('sample-clipped'))
const noRim = make({rim:0})
assert.deepEqual(noRim.samples[1],front.samples[1])
assert.ok(noRim.samples[2].linear[0]<front.samples[2].linear[0])
assert.ok(make({material:'glass'}).warnings.includes('reflection-only'))
const red = make({material:{color:'#ff0000',metal:1,roughness:.5}})
assert.ok(red.samples[1].linear[0]>red.samples[1].linear[2])
for (const [material,lo,hi] of [['metal',.35,.6],['matte',.15,.3]]) {
  const l = make({material}).lights[0]
  assert.ok(l.radius/len(l.position)>=lo && l.radius/len(l.position)<=hi)
}
const white = shadeSurface({normal:[0,0,1],view:[0,0,1],light:[Math.sqrt(3)/2,0,.5],
  color:[1,1,1],roughness:1,metal:1})
white.forEach(c=>near(c,1/(6*Math.PI)))

// Camera roll, zenith, reflection about an oblique optical plane.
const roll = make({camera:{...camera,up:[-1,0,0]}})
const top = make({camera:{...camera,eye:[0,5,0],up:[0,0,-1]}})
const diagonal = {...camera,eye:[3,0,4]}
const left=make({camera:diagonal}), right=make({camera:diagonal,side:'right'})
front.lights.forEach(({position:[x,y,z]},i)=>{
  vector(roll.lights[i].position,[-y,x,z])
  vector(top.lights[i].position,[x,z,-y])
  const [a,b,c]=left.lights[i].position
  vector(right.lights[i].position,[-.28*a+.96*c,b,.96*a+.28*c])
  near(left.lights[i].power,right.lights[i].power)
})
const objects = [
  {id:'base',shape:'box',center:[1,1,-1],size:[8,2,4]},
  {id:'cap',shape:'box',center:[4,3,1],size:[2,2,6],rotation:[0,90,0]}
]
const product=run({objects})
assert.deepEqual(product.bounds,{min:[-3,0,-3],max:[7,4,2]})
assert.deepEqual(product.center,[2,2,-.5])
assert.deepEqual(product,run({objects:[...objects].reverse()}))
for (const [shape,size,half] of [
  ['sphere',[2,2,2],[1,1,1]],['cylinder',[2,4,2],[1,2,1]],['capsule',[2,4,2],[1,2,1]],['torus',[6,2,6],[3,1,3]]
]) {
  const item = {...objects[1],shape,size,center:[0,0,0]}
  assert.deepEqual(run({objects:[item]}).bounds,{min:half.map(x=>-x),max:half})
}
const group = [0,1].map(i=>({id:'pair['+i+']/rim',shape:'cylinder',size:[20,6,20],rotation:[90,0,0],center:[30*i,0,0],material:'steel'}))
const assembly = {min:[-10,-10,-3],max:[40,10,3],size:[50,20,6]}
assert.deepEqual(run({objects:group}),run({bounds:assembly}))
assert.throws(()=>run({bounds:{...assembly,size:[50,20,5]}}),/size/)
assert.throws(()=>run({objects:[{...group[0],shape:'capsule'}]}),/altezza/)
assert.throws(()=>run({objects:[{...group[0],shape:'torus',size:[4,2,4]}]}),/diametro/)
const plate = d => make({bounds:{min:[-2,-1,0],max:[2,1,0]},aspect:1.5,camera:{...camera,eye:[0,0,d],fov:90}})
assert.equal(plate(4/3).shots[0].fits,true)
assert.ok(plate(1.2).warnings.includes('reference-cropped'))
assert.ok(make({camera:{...camera,target:[0,0,6]}}).warnings.includes('reference-cropped'))

// Verify framing independently by projecting each corner into normalized device coordinates.
function inspect(result) {
  finite(result)
  assert.deepEqual(result.shots.map(s=>s.name),['reference','left','right','high'])
  for (const {camera:c,fits} of result.shots.slice(1)) {
    assert.ok(fits)
    const forward=unit(diff(c.target,c.eye)), right=unit(cross(forward,c.up))
    const up=cross(right,forward)
    for (let mask=0;mask<8;mask++) {
      const p=diff(result.bounds.min.map((x,i)=>mask&(1<<i)?result.bounds.max[i]:x),c.eye)
      const half=dot(p,forward)*Math.tan(c.fov*Math.PI/360)
      assert.ok(half>0)
      assert.ok(Math.abs(dot(p,up))/half<=.84001)
      assert.ok(Math.abs(dot(p,right))/(half*result.aspect)<=.84001)
    }
  }
}
for (const aspect of [.1,1,16/9,10]) for (const fov of [1,40,170]) {
  inspect(make({camera:{...diagonal,fov},aspect}))
}
for (const [scale,shift] of [[2,[3,-1,4]],[.001,[1e6,-1e6,1e6]]]) {
  const transform = v=>v.map((x,i)=>x*scale+shift[i])
  const obj={...objects[0],center:shift,size:[2*scale,2*scale,scale]}
  const r=run({objects:[obj],camera:{...camera,eye:transform(camera.eye),target:shift}})
  inspect(r)
  r.lights.forEach((l,i)=>{
    const original=front.lights[i]
    vector(diff(l.position,shift).map(x=>x/scale),original.position,1e-6)
    near(l.power/scale**2,original.power,1e-6)
    near(l.radius/scale,original.radius,1e-6)
  })
}

for (const bad of [null,[],{}, {objects:[]},{objects:[objects[0],objects[0]]},{objects,bounds},
  {objects:[{...objects[0],shape:'tube'}]}, {objects:[{...objects[0],size:[0,1,1]}]},
  {bounds:{min:[0,0,0],max:[0,0,0]}},{bounds:{min:[0,,0],max:[1,1,1]}},
  {bounds:{min:[0,2,0],max:[1,1,1]}},{bounds:{min:[NaN,0,0],max:[1,1,1]}}]) {
  assert.throws(()=>run(bad),/lighting/)
}
for (const bad of [{side:'up'},{material:'other'},{material:null},{material:{roughness:1}},
  {color:'#abc'},{colors:{key:'#000000'}},{colors:{other:'#aaaaaa'}},{colors:{rim:null}},
  {aspect:0},{contrast:0},{contrast:Infinity},{exposure:'1'},{rim:-1},{other:true},
  ...[{eye:[0,0,0]},{up:[0,0,-1]},{target:[1,2]},{fov:180}].map(c=>({camera:{...camera,...c}}))]) {
  assert.throws(()=>make(bad),/lighting/)
}
let reads=0
const hidden={...camera,get fov(){reads++;return 40}}
assert.throws(()=>make({camera:hidden}),/lighting/)
assert.equal(reads,0)
console.log('lighting · rig, colore, 4 viste, metrologia, geometria e dati invalidi OK')

// A polished item may clip in a side view before the reference clips.
const bright = run({...info.example,exposure:3})
assert.equal(bright.shots[0].meter.clipped,false)
assert.ok(bright.shots.slice(1).some(s=>s.meter.clipped))
const fixed=run({...info.example,exposure:bright.exposure.suggested})
near(fixed.exposure.peak,.98)
assert.equal(fixed.exposure.current,fixed.exposure.suggested)
assert.ok(fixed.shots.every(s=>!s.meter.clipped))
near(fixed.contrast.ratio,4)
fixed.shots.forEach((s,i)=>near(s.meter.rangeStops,bright.shots[i].meter.rangeStops))

// Rotating a cylinder 45° about Z projects the circular base and the height.
const cyl = {id:'body',center:[0,0,0],shape:'cylinder',size:[2,4,2],rotation:[0,0,45]}
vector(run({objects:[cyl]}).bounds.max,[3/Math.sqrt(2),3/Math.sqrt(2),1])
vector(run({objects:[{...cyl,shape:'capsule'}]}).bounds.max,[1+Math.SQRT1_2,1+Math.SQRT1_2,1])
vector(run({objects:[{...cyl,shape:'torus',size:[6,2,6]}]}).bounds.max,[1+Math.SQRT2,1+Math.SQRT2,3])
const collection=Array.from({length:2048},(_,i)=>({...cyl,id:'stand['+i+']',center:[i,0,0]}))
const large=run({objects:collection})
near(large.center[0],1023.5)
assert.throws(()=>run({objects:[...collection,cyl]}),/2048/)

// Deterministic bounded sweep over scales, lenses, translations and front axes.
let state = 1234
function random() {
  state = (Math.imul(state,1664525)+1013904223)>>>0
  return state/4294967296
}
for (let i=0;i<64;i++) {
  const scale=10**(-4+8*random())
  const center=Array.from({length:3},()=>2000*random()-1000)
  const half=center.map(()=>scale*(.01+random()))
  const shape={min:diff(center,half),max:center.map((x,j)=>x+half[j])}
  const eye=center.map(x=>x+scale*(10*random()-5))
  const roll=center.map(()=>2*random()-1)
  const config={bounds:shape,aspect:10**(2*random()-1),camera:{eye,target:center,up:roll,fov:1+169*random()},
    contrast:1+63*random(),rim:4*random(),exposure:16*random()-8,side:i%2?'left':'right',
    colors:{key:i%2?'#000001':'#ffffff'},material:{roughness:random(),metal:random(),color:'#c69b58'}}
  const result=run(config)
  inspect(result)
  near(result.contrast.ratio,config.contrast)
  assert.equal(result.shots[0].meter.front,result.samples[1].color)
  assert.ok(result.exposure.suggested<=config.exposure)
  if (i%16===0) assert.deepEqual(result,run(structuredClone(config)))
}
console.log('lighting · misure a luci ferme, 2048 oggetti e 64 casi deterministici OK')

const small = make({softness:0}), broad = make({softness:1})
small.lights.forEach((l,i)=>{
  const other=broad.lights[i]
  assert.deepEqual(l.position,other.position)
  assert.equal(l.power,other.power)
  assert.ok(l.radius < other.radius)
})
assert.deepEqual(small.contrast,broad.contrast)
assert.notDeepEqual(small.samples,broad.samples)
assert.throws(()=>make({softness:null}),/softness/)
assert.throws(()=>make({softness:1.01}),/softness/)
console.log('lighting · sorgenti strette e larghe a parità di contrasto OK')

// Lighting integration only. build normalizes a scene in memory, no render.

const recipe = {unit:'mm',objects:[
  {id:'body',shape:'cylinder',size:[40,12,40],rotation:[90,0,0],material:'steel'},
  {id:'ring',shape:'torus',size:[36,4,36],rotation:[90,0,0],center:[0,0,7],material:'brass'}
]}
const part = assemble(recipe)
const lighting = {bounds:part.bounds,aspect:1.5,contrast:4,material:'steel',solids:{unit:part.unit,maxDrift:.25}}
const plan = run(lighting)
const base = {size:[900,600],camera:plan.camera,ambient:0,background:'#000000'}
const {scene} = await build({assembly:recipe,lighting,base})
assert.deepEqual(scene.lights,plan.lights)
assert.deepEqual(scene.camera.eye,plan.camera.eye)
vector(scene.objects[0].size,[.04,.012,.04])
vector(scene.objects[1].center,[0,0,.007])
vector(plan.bounds.min,[-.02,-.02,-.006])
vector(plan.bounds.max,[.02,.02,.009])
const {bounds:assemblyBounds,...params} = lighting
assert.deepEqual(assemblyBounds,part.bounds)
assert.deepEqual(plan,run({...params,objects:part.objects}))
assert.deepEqual(plan,run({...params,objects:scene.objects,solids:{...params.solids,unit:'m'}}))
const alternative = opts=>run({...lighting,solids:{...lighting.solids,...opts}})
const reference = alternative({balance:false})
assert.equal(reference.turntable.layout,'standard')
assert.ok(reference.warnings.includes('pose-drift'))
const report = plan.turntable
assert.equal(report.unit,'m')
assert.equal(report.layout,'balanced')
assert.equal(report.withinLimit,true)
assert.deepEqual(report.poses.map(p=>p.angle),[-30,0,30])
assert.ok(report.poses.every(p=>p.fits))
near(report.initialDrift,reference.turntable.drift)
near(report.drift,.0079847404525,1e-8)
assert.ok(report.drift<.0913)
assert.equal(report.sweep.samples,33)
assert.equal(report.sweep.withinLimit,false)
assert.ok(plan.warnings.includes('sweep-drift'))
assert.ok(!plan.warnings.includes('pose-drift'))
near(report.sweep.initialDrift,reference.turntable.sweep.drift)
near(report.sweep.drift,2.112313350394,1e-8)
// Verify the reported inter-pose flash against an independent denser sweep.
function sweepOf(result) {
  const meter=patchMeter(result.lights,result.center,result.material)
  const levels=Array.from({length:241},(_,i)=>{
    const a=(i/4-30)*Math.PI/180
    const [r,g,b]=meter([Math.sin(a),0,Math.cos(a)],[0,0,1])
    return .2126*r+.7152*g+.0722*b
  })
  return Math.log2(Math.max(...levels)/Math.min(...levels))
}
const dense=sweepOf(plan)
assert.ok(dense<sweepOf(reference))
assert.ok(Math.abs(dense-report.sweep.drift)<.03)
assert.ok(report.peak>Math.max(...report.poses.map(x=>x.peak)))
assert.ok(plan.exposure.peak>=report.peak)
console.log('lighting · 241 samples, initial and adjusted',sweepOf(reference),dense)
assert.ok(Math.min(...report.poses.map(p=>p.luminance)) >= Math.min(...reference.turntable.poses.map(p=>p.luminance)))
near(report.poses[1].deltaStops,0)
near(report.poses[2].normal[0],.5)
near(report.poses[0].normal[2],Math.sqrt(.75))
const mirrored = run({...lighting,side:'right'})
for (let i=0;i<3;i++) {
  const {color,power,position}=scene.lights[i]
  near(power*luminance(color)/(.01+len(diff(position,plan.center))**2),[1,.25,.65][i])
  near(report.poses[i].luminance,mirrored.turntable.poses[2-i].luminance)
}
const brighter = run({...lighting,exposure:1})
near(brighter.turntable.drift,report.drift)
near(brighter.turntable.poses[0].luminance,report.poses[0].luminance*2)
assert.ok(alternative({maxDrift:.001}).warnings.includes('pose-drift'))
for (const name of ['steel','brass']) {
  const m = run({...lighting,material:name}).material
  assert.deepEqual({color:m.color,roughness:m.roughness,metalness:m.metal,emission:0},scene.materials[name])
}

// Absolute distances and emitter powers must agree in all three source units.
for (const [unit,factor] of [['m',.001],['cm',.1],['mm',1]]) {
  const objects=recipe.objects.map(o=>({...o,size:o.size.map(v=>v*factor),
    center:(o.center??[0,0,0]).map(v=>v*factor)}))
  const result=assemble({unit,objects})
  const measured=run({...lighting,bounds:result.bounds,solids:{unit}})
  measured.lights.forEach((l,i)=>{
    near(l.power,plan.lights[i].power)
    near(l.radius,plan.lights[i].radius)
    vector(l.position,plan.lights[i].position)
  })
  near(measured.turntable.drift,report.drift)
}

// Correlated GGX with 1.01/(1²+.01) = 1, N=V and incidence 60 degrees.
const testSource = {color:'#ffffff',power:1.01,radius:0,position:[Math.sqrt(.75),.5,0]}
const patch = patchMeter([testSource],[0,0,0],{color:'#ffffff',roughness:1,metal:1})
patch([0,1,0],[0,1,0]).forEach(x=>near(x,1/(6*Math.PI)))
const gloss = r=>patchMeter([{...testSource,radius:r,position:[0,0,1]}],[0,0,0],
  {color:'#ffffff',roughness:.2,metal:1})([0,0,1],[0,0,1])[0]
// At normal incidence the integrated kernel covers a disk with projected
// solid angle 2*pi*(1-cos(theta)). No broadening when the radius is zero.
near(gloss(0),1/(4*Math.PI*.2**4))
for (const r of [.2,.4]){
  const disk=2*(1-Math.cos(Math.atan(r)))
  near(gloss(r),disk/((4*.2**4+disk)*Math.PI*r*r))
}
assert.ok(gloss(.4)<gloss(.2))

const bottle = assemble({unit:'mm',objects:[
  {id:'bottle',shape:'box',size:[60,90,30],center:[0,45,0],material:'aluminum'},
  {id:'cap',shape:'sphere',size:[26,26,26],center:[0,102,0],material:'steel'}
]})
const upright = run({bounds:bottle.bounds,material:'aluminum',solids:{unit:'mm',angles:[-20,0,45]}})
vector(upright.center,[0,.0575,0])
assert.ok(upright.turntable.poses.every(p=>p.fits))
const crop = run({bounds:{min:[-2,-1,-.5],max:[2,1,.5]},
  camera:{...camera,eye:[0,0,2.51],fov:90},solids:{unit:'m'}})
assert.equal(crop.turntable.poses[1].fits,true)
assert.ok(crop.warnings.includes('pose-cropped'))
const pole = run({...lighting,camera:{eye:[0,1,.0015],target:[0,0,.0015],up:[0,0,-1],fov:40}})
near(pole.turntable.drift,0)
const black = run({...lighting,material:{color:'#000000',metal:1,roughness:.5},
  camera:{eye:[0,0,1],target:[0,0,0],up:[0,1,0],fov:40}})
finite(black)
for (const bad of [null,{},[],{unit:'in'},{unit:'mm',maxDrift:NaN},{unit:'mm',extra:0},
  {unit:'mm',balance:1},...[[-30,0],[1,0,-1],[-1,1,2],[-90,0,20],[-1,0,NaN]].map(angles=>({unit:'mm',angles}))]) {
  assert.throws(()=>run({...lighting,solids:bad}),/lighting/)
}
const trap = [-30,0,30]
Object.defineProperty(trap,0,{get(){reads++;return -30}})
assert.throws(()=>alternative({angles:trap}),/lighting/)
assert.equal(reads,0)
const bigBox = {min:[-3125,0,0],max:[3125,0,0]}
assert.throws(()=>run({bounds:bigBox,solids:{unit:'m'}}),/power/)
console.log('lighting · assembly → Solids, GGX, conversions, three poses and drift limits OK')

// A small, fixed family of further metallic products and oblique views.
for (const name of ['steel','copper','aluminum','gold','brass']) {
  for (const contrast of [1,2,4,8,16,64]) {
    const input={...lighting,material:name,contrast,colors:{fill:'#cee6ff'},camera:{
      ...plan.camera,eye:[.025,.018,.11]},solids:{unit:'mm',angles:[-20,0,45]}}
    const result = run(input)
    const standard=run({...input,solids:{...input.solids,balance:false}})
    const levels = response=>response.turntable.poses.map(p=>p.luminance)
    finite(result)
    near(result.contrast.ratio,contrast)
    assert.ok(result.turntable.drift<=standard.turntable.drift+1e-10)
    assert.ok(result.turntable.sweep.drift<=standard.turntable.sweep.drift+1e-10)
    assert.ok(result.turntable.sweep.minLuminance>=standard.turntable.sweep.minLuminance)
    assert.ok(Math.min(...levels(result))>=Math.min(...levels(standard)))
    for (const [k,l] of result.lights.entries()) {
      near(l.power,standard.lights[k].power)
      near(l.radius,standard.lights[k].radius)
    }
  }
}
console.log('lighting · 30 confronti metallici a camera obliqua OK')
