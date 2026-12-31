import assert from 'node:assert/strict'
import dust,{dustPressBounds as bounds} from '../../engine/core/worlds/dust.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'
import {effectIdeas,atmospherePresets} from '../../engine/effect-ideas.js'

const {abs,min,max,hypot,sqrt}=Math
const close=(a,b,tol=1e-9)=>assert(abs(a-b)<tol,a+' vs '+b)
const keys=Object.keys(dust.set),base={pressRadius:180,pressSlipX:21,pressSlipZ:-8}
const b=bounds(base)
assert(keys.length<=44&&keys.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.equal(dust.set.pressRadius[0],0)
assert.deepEqual(new Set(dust.wgsl.match(/\$\w+/g).map(s=>s.slice(1))),new Set(keys))
const ordinary=dust.shaderFor([{}, {pressRadius:0}])
assert.doesNotMatch(ordinary,/rv_dust_press|\$press/)
assert.equal(dust.shaderFor([{},base]),dust.wgsl)
assert.equal(dust.shaderFor([{pressRadius:'0'}]),dust.wgsl)
const press=dust.wgsl.slice(0,dust.wgsl.indexOf('fn rv_dust_drag'))
assert.match(press,/rv_dust_press/)
assert.doesNotMatch(press,/musica\(|rv_score_time\(|\$wind|\$pulse/)
assert.deepEqual(b.min,[-590,-311,-395])
close(b.max[1],-275+7.03125)
assert(b.contained&&b.minEdgeLight>.82&&b.minEdgeLight<.83)
assert.equal(bounds({...base,depth:880}).minEdgeLight,1)
assert.equal(b.maxSphereRadius,150)
assert.equal(b.outerRadius,324)
close(b.residual,26.64)
close(b.loaded,.61)
close(b.release,.76)
close(b.end,1.12)
assert.throws(()=>bounds(),/positive pressRadius/)
assert.throws(()=>bounds(null),/settings/)
assert.throws(()=>bounds({...base,pressTime:'kick'}),/fixed number/)
assert.throws(()=>bounds({...base,pressSlipZ:NaN}),/fixed number/)
for(const friction of [0,.1,.25,.5,.75,1,2]){
  const {slip:[x,z]}=bounds({...base,pressFriction:friction})
  close(hypot(x,z),min(36*friction,.15*180,hypot(21,8)))
  close(8*x+21*z,0)
}

// Independent continuous reference. Normalize radius by the cavity radius.
// The raised material is measured in world space after tangential motion.
function shape(r,rim){
  if(r<=1)return (r*r-1)**3
  const u=min(1,(r*r-1)/2.24)
  return rim*35/2.24*(u-u*u)**3
}
for(const rim of [0,.4,.8,1]){
  let displaced=0,raised=0
  for(let i=0;i<2000;i++){
    const r=1.8*(i+.5)/2000,h=shape(r,rim)
    displaced+=r*max(0,-h);raised+=r*max(0,h)
  }
  close(raised/displaced,rim,1e-6)
}
// The bottom of the ball meets the middle of the bowl. At the maximum
// admissible radius it does not cut through the profile, even on unloading.
let samples=0
for(const depth of [6,12,24,36,60]){
  const {radius,depth:D,maxSphereRadius:B}=bounds({...base,pressDepth:depth})
  for(let j=0;j<=32;j++)for(let i=0;i<=128;i++){
    const load=j/32,r=B*i/128,ball=B-sqrt(max(0,B*B-r*r))-load*D
    for(const ratio of [load,load+.74*(1-load)]){
      assert(ball+1e-10>=D*ratio*shape(r/radius,1))
      samples++
    }
  }
}
// Worst-case friction, clipped support and maximum indentation. Check the
// deformation determinant by finite differences, independent of the bound.
const worst=bounds({...base,pressDepth:900,pressFriction:2,pressSlipX:300,pressX:470})
assert(!worst.contained)
close(worst.depth,.24*worst.radius)
close(hypot(...worst.slip),.15*worst.radius)
const at=(x,z)=>{
  const [u,,v]=worst.center,r=worst.radius
  const f=max(0,1-((x-u)**2+(z-v)**2)/worst.outerRadius**2)**3
  return [x+f*(1.5*worst.depth/r*(x-u)+worst.slip[0]),
    z+f*(1.5*worst.depth/r*(z-v)+worst.slip[1])]
}
let least=1
for(let i=-80;i<=80;i++)for(let j=-80;j<=80;j++){
  const x=470+4*i,z=j*4,h=.001
  const [a,c]=at(x,z),[ax,cx]=at(x+h,z),[az,cz]=at(x,z+h)
  least=min(least,((ax-a)*(cz-c)-(az-a)*(cx-c))/(h*h))
  if(hypot(x/590,z/395)<=1){
    assert(a>=worst.min[0]&&a<=worst.max[0]&&c>=worst.min[2]&&c<=worst.max[2])
  }
}
assert(least>.62)

// The extra parameters fit below the history rows. A camera cut keeps
// absolute time while the first ramp changes the instant of compression.
const observed=new Set()
const plan=extra=>openStage({size:[320,400],duration:6,fps:30,hold:0,acts:[
  {from:0,world:'dustBed',set:base,slowMotion:{at:.48}},
  {from:2,travel:{cut:true},world:'dustBed',set:{...base,...extra},camera:{tilt:43}}
]}, {}, {plan:true})
try{
  library.dustBed={...dust,sheet(rows,set,{T,A,P}){
    for(const [i,key] of keys.entries()){
      const row=i<24?4+(i>>2):82+((i-24)>>2)
      assert.equal(rows[P+row][i&3],set[key])
    }
    close(set.clock,A.slowMotion?A.slowMotion.absolute(T):T)
    close(set.pressAt,.375)
    observed.add(A.from)
  }}
  assert((await plan()).acts[1].scoreHistory)
  assert(!(await plan({pressSlipX:8})).acts[1].scoreHistory)
  assert.deepEqual(observed,new Set([0,2]))
}finally{library.dustBed=dust}

// The same suggested imprint can be placed after another shot. Replacing
// pressAt with a number still schedules a single absolute contact.
const {ideas:[{shot}]}=effectIdeas({brief:'Impronta elastica nella polvere',seconds:4,seed:0,count:1})
assert.equal(shot.environment,'dustPress')
const imprint={...atmospherePresets[shot.environment].set,...shot.ambient}
for(const [set,at] of [[imprint,2+.17*4],[{...imprint,pressAt:.375},.375]]){
  const times=[]
  try{
    library.dustBed={...dust,sheet(rows,values,{A}){
      if(A.i===1)times.push(bounds(values))
    }}
    await plan(set)
  }finally{library.dustBed=dust}
  assert(times.length>=3)
  for(const t of times){
    close(t.start,at)
    close(t.loaded,at+.21*4)
    close(t.end,at+(.21+.14+.3)*4)
  }
}
console.log('dust press: fixed bed, slip, volume,',samples,'sphere samples, clock and cut OK')
