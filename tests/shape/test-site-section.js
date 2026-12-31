import assert from 'node:assert/strict'
import {siteSection} from '../../engine/site-section.js'
import {cloud} from '../../engine/cloud.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8, a+' != '+b)
const has=(q,k)=>q.warnings.some(w=>w.code===k)
const v=siteSection()
assert.deepEqual(v.warnings,[])
assert.deepEqual(v.assumptions.defaults.lot,[24,24])
assert.equal(v.unit,'m')
assert.ok(v.levels.cutBottom<v.levels.shellBottom&&v.levels.shellBottom<v.levels.water&&v.levels.water<v.levels.rim)
close(v.levels.floor,.85)
close(v.levels.basement,-1.95)
close(v.levels.roof,3.85)
close(v.levels.water,.07)
assert.equal(v.section.floorSegments.length,2)
assert.deepEqual(v.section.floorSegments.map(s=>s.map(p=>p[0])),[[6,7],[11.5,14]])
const shifted=siteSection({rise:3})
close(shifted.levels.floor,1.9)
close(shifted.levels.water,.295)
close(shifted.terrainOffsets.patio[1],-.225)
assert.deepEqual(shifted.plan,v.plan)
const buried=q=>q.warnings.filter(w=>w.code==='below-grade')
assert.deepEqual(shifted.warnings.map(w=>w.code),['below-grade','below-grade'])
close(shifted.terrainSpans.patio.below.fromZ,15.2)
close(shifted.terrainSpans.path.below.maxGap,.225)
const spanCheck=(span,from,to,gap,at)=>{
 assert.ok(span)
 close(span.fromZ,from);close(span.toZ,to);close(span.maxGap,gap);close(span.atZ,at)
}
spanCheck(v.terrainSpans.patio.above,14,17,.15,14)
assert.equal(v.terrainSpans.patio.below,null)
assert.deepEqual(v.terrainSpans.path,{above:null,below:null})
const steep=siteSection({rise:2.4})
assert.deepEqual(steep.section.profiles.entrance[0],steep.section.profiles.patio[0])
assert.deepEqual(steep.section.profiles.path[0],steep.section.profiles.patio[1])
assert.deepEqual(buried(steep).map(w=>w.name),['patio','path'])
spanCheck(steep.terrainSpans.patio.above,14,15.5,.15,14)
spanCheck(buried(steep)[0],15.5,17,.15,17)
spanCheck(buried(steep)[1],17,24,.15,17)
assert.equal(steep.terrainSpans.path.above,null)
assert.deepEqual(siteSection({rise:2.4,sectionX:6}).terrainSpans,steep.terrainSpans)
assert.deepEqual(buried(siteSection({rise:2.4,sectionX:6})),buried(steep))
const reverse=siteSection({rise:-2.4,floorOffset:-.15,grade:11500})
assert.deepEqual(buried(reverse).map(w=>w.name),['patio'])
spanCheck(buried(reverse)[0],14,15.5,.15,14)
spanCheck(reverse.terrainSpans.patio.above,15.5,17,.15,17)
spanCheck(reverse.terrainSpans.path.above,17,24,.15,17)
const downhill=siteSection({rise:-2.4})
assert.equal(buried(downhill).length,0)
spanCheck(downhill.terrainSpans.patio.above,14,17,.45,17)
spanCheck(downhill.terrainSpans.path.above,17,24,.45,17)
const flat=siteSection({rise:0,floorOffset:-.2})
spanCheck(flat.terrainSpans.patio.below,14,17,.2,14)
spanCheck(flat.terrainSpans.path.below,17,24,.2,17)
assert.equal(buried(siteSection({rise:0,floorOffset:-1e-10})).length,0)
const noPatio=siteSection({patio:false,floorOffset:-.2})
assert.deepEqual(Object.keys(noPatio.terrainSpans),['path'])
spanCheck(buried(noPatio)[0],14,24,.2,14)
const noPath=siteSection({path:false,rise:2.4})
assert.deepEqual(noPath.warnings.map(w=>w.code),['missing-path','below-grade'])
assert.equal(noPath.terrainSpans.path,undefined)
const neither=siteSection({patio:false,path:false,rise:2.4})
assert.deepEqual(neither.terrainSpans,{})
assert.equal(buried(neither).length,0)
const origin=siteSection({grade:100})
for(const [k,y] of Object.entries(v.levels))close(origin.levels[k]-y,100)
for(const q of [v,shifted,origin,siteSection({basementDepth:4,steps:24,rise:-1.6})]){
 const {floor,basement,frontGrade}=q.levels, {stairs,entrance,path}=q.connections
 close(stairs.riser*stairs.steps,floor-basement)
 close(stairs.tread*stairs.steps,stairs.opening[3])
 close(entrance.threshold[1],floor)
 close(path.start[1],floor)
 close(path.end[1],frontGrade)
 const {profiles}=q.section
 assert.deepEqual(profiles.entrance[0],[entrance.threshold[2],floor])
 assert.deepEqual(profiles.entrance[0],profiles.patio[0])
 assert.deepEqual(profiles.patio.at(-1),profiles.path[0])
 assert.deepEqual(profiles.path.at(-1),q.section.ground.at(-1))
 assert.deepEqual(profiles.stairs[0],[stairs.bottom[2],basement])
 assert.deepEqual(profiles.stairs.at(-1),[stairs.top[2],floor])
 assert.equal(profiles.stairs.length,2*stairs.steps+1)
 assert.deepEqual(profiles.opening,q.section.floorSegments.map((s,i)=>s[1-i]))
}
const moved=siteSection({sectionX:6.5})
assert.equal(moved.section.floorSegments.length,1)
assert.ok(!moved.section.profiles.stairs)
assert.ok(has(siteSection({sectionX:23}),'section-misses-house'))
const collision=siteSection({pool:[7,7,5,3]})
const hit=(q,a)=>q.warnings.find(w=>w.code==='volume-overlap'&&w.a===a&&w.b==='basement')
close(hit(collision,'pool').area,15)
close(hit(collision,'pool').volume,22.5)
close(hit(collision,'excavation').volume,36.9075)
// A touching pool rim still requires a larger excavation.
const edge=siteSection({pool:[7,3,5,3]})
assert.equal(hit(edge,'pool'),undefined)
assert.ok(hit(edge,'excavation'))
assert.equal(hit(siteSection({pool:[7,7,5,3],floorOffset:10}),'pool'),undefined)
assert.ok(has(siteSection({pool:[7,7,5,3],floorOffset:10}),'plan-overlap'))
const missing=siteSection({entrance:false,path:false,stairs:false})
for(const code of ['missing-entrance','missing-path','missing-stairs'])assert.ok(has(missing,code))
assert.ok(has(siteSection({stairs:[2,6,2,2]}),'stairs-outside'))
assert.ok(has(siteSection({basement:false,stairs:[7,7,1,4]}),'stairs-without-basement'))
assert.ok(has(siteSection({path:[2,18,2,5]}),'path-off-boundary'))
assert.ok(has(siteSection({path:[2,17,2,7]}),'disconnected'))
assert.ok(has(siteSection({patio:[7,15,4,3]}),'disconnected'))
assert.ok(has(siteSection({lot:[10,24]}),'outside-lot'))
assert.deepEqual(siteSection({basement:false,pool:false,patio:false}).warnings,[])
for(const bad of [null,[],{unit:'cm'},{lot:[30]},{grade:NaN},{stairs:true},{steps:2.3},
 {steps:101},{house:false},{rise:Infinity},{unknown:true},{pool:[2,3,.2,6]},{path:[0,1,-1,1]}])
 assert.throws(()=>siteSection(bad),/site_section:/)
const input={house:[4,6,8,8],lot:[20,24],northDeg:37}
const saved=structuredClone(input)
const a=siteSection(input)
assert.deepEqual(input,saved)
assert.deepEqual(a,siteSection(input))
assert.deepEqual(a,JSON.parse(JSON.stringify(a)))
assert.equal(a.northDeg,37)
assert.equal(a.assumptions.defaults.northDeg,undefined)
const cloudA=await cloud(v.source,4096)
assert.deepEqual(cloudA.slice(0,1200),await cloud(v.source,100))
assert.deepEqual(new Set(cloudA.filter((_,i)=>i%12===11)),new Set(Object.values(v.partsByName)))
for(const q of [shifted,origin,collision,siteSection({basement:false,pool:false}),siteSection({steps:100})]){
 const points=await cloud(q.source,1024)
 assert.ok(points.every(x=>Number.isFinite(x)&&Math.abs(x)<=900))
}
// Sweep ordinary lots, with independent centre-distance overlap as oracle.
let seed=11201, overlaps=0, belowGrade=0
function random(){
 seed=(Math.imul(seed,1664525)+1013904223)>>>0
 return seed/4294967296
}
const runs=process.argv.includes('--sweep')?3000:64
function extent(a,w,b,d){
 return Math.max(0,Math.min(w,d,(w+d)/2-Math.abs(a+w/2-b-d/2)))
}
for(let n=0;n<runs;n++){
 const q=siteSection({steps:Math.floor(2+99*random()),grade:random()*100-50,rise:random()*16-8,
   pool:[random()*20,random()*20,1+random()*5,1+random()*5],
   house:[random()*12,random()*10,4+10*random(),3+random()*10],
   floorOffset:random(),basementDepth:1+5*random(),sectionX:24*random()})
 const p=q.plan.pool,b=q.plan.basement,y=q.levels
 const area=extent(p[0],p[2],b[0],b[2])*extent(p[1],p[3],b[1],b[3])
 const volume=area*extent(y.shellBottom,y.rim-y.shellBottom,y.basement,y.floor-y.basement)
 close(hit(q,'pool')?.volume??0,volume)
 if(volume>0)overlaps++
 // Reconstruct levels from the actual stroke vertices, independently
 // of the offsets and section plane. Compare ends and sample interiors.
 for(const name of ['patio','path']){
   const line=q.source.strokes.find(s=>s.part===q.partsByName[name])
   const [a,b]=[0,2].map(i=>line.points[i].map((x,k)=>x/q.transform.scale+q.transform.origin[k]))
   const delta=t=>(a[1]+(b[1]-a[1])*t)-(y.grade+(y.frontGrade-y.grade)*(a[2]+(b[2]-a[2])*t)/q.plan.lot[3])
   const {above,below}=q.terrainSpans[name]
   const warning=buried(q).find(w=>w.name===name)
   assert.equal(!!warning,Math.min(delta(0),delta(1)) < -1e-8)
   if(warning){
     belowGrade++
     assert.deepEqual(warning,{code:'below-grade',name,...below})
   }
   for(const [side,sign] of [[above,1],[below,-1]]){
     const gap=Math.max(sign*delta(0),sign*delta(1))
     assert.equal(!!side,gap>1e-8)
     if(!side)continue
     close(side.maxGap,gap)
     const t=z=>(z-a[2])/(b[2]-a[2])
     close(sign*delta(t(side.atZ)),gap)
     if(side.fromZ>a[2]+1e-8)close(delta(t(side.fromZ)),0)
     if(side.toZ<b[2]-1e-8)close(delta(t(side.toZ)),0)
     for(const u of [.1,.5,.9]){
       const z=a[2]+u*(b[2]-a[2])
       if(Math.abs(delta(u))>1e-8)assert.equal(z>side.fromZ&&z<side.toZ,delta(u)*sign>0)
     }
   }
 }
 for(const f of q.section.floorSegments)assert.ok(f[1][0]>f[0][0])
 const points=await cloud(q.source,128)
 assert.ok(points.every(x=>Number.isFinite(x)&&Math.abs(x)<=900))
}
assert.ok(overlaps>0&&overlaps<runs)
assert.ok(belowGrade>0&&belowGrade<2*runs)
console.log('site_section · '+runs+' layouts, '+overlaps+' pool/basement intersections')
console.log('site_section · '+belowGrade+' below-grade spans verified against XYZ strokes')
console.log('site_section · terrain, openings, stairs, volumes, links and native XYZ strokes verified')
