import assert from 'node:assert/strict'
import caustics,{causticBounds,causticPresets} from '../../engine/core/worlds/caustics.js'
import {library} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

const {cos,sin,abs,hypot,sqrt,min,max,exp,PI}=Math
const close=(a,b,tol=1e-10)=>assert(abs(a-b)<=tol,a+' vs '+b)
const defaults=Object.fromEntries(Object.entries(caustics.set).map(([k,[v]])=>[k,v]))
const presets=Object.values(causticPresets)
assert.equal(presets.length,3)
assert(Object.keys(defaults).length<=24)
for(const preset of presets){
  assert.equal(preset.name,caustics.name)
  for(const key of Object.keys(preset.set))assert(Object.hasOwn(defaults,key))
}
for(const bad of [null,[],{width:NaN},{amplitude:'p'},{ior:null}])
  assert.throws(()=>causticBounds(bad))
assert.equal(causticBounds({ior:1}).offset,0)
assert.equal(causticBounds({amplitude:0}).offset,0)
assert.equal(causticBounds({wavelength:72,amplitude:120}).amplitude,.105*72)
assert.equal(causticBounds({height:80,wavelength:960,amplitude:120}).amplitude,28)

// Read the actual CPU wave coefficients. An independent ray reconstruction
// verifies their spatial gradient, normalization, optical flux and bounds.
function waves(set,clock){
  const rows=[]
  caustics.sheet(rows,{...defaults,...set,clock},{P:34})
  assert.deepEqual(Object.keys(rows),['116','117','118'])
  return rows.slice(116,119)
}
function height(w,x,z){
  let h=0,u=0,v=0
  for(const [kx,kz,c,s] of w){
    const t=x*kx+z*kz,a=sin(t),b=cos(t)
    h+=c*a+s*b
    u+=kx*(c*b-s*a)
    v+=kz*(c*b-s*a)
  }
  return [h,u,v]
}
function ray(w,x,z,n,H){
  const [h,u,v]=height(w,x,z)
  const c=1/hypot(1,u,v),q=1/n
  const t=sqrt(1-q*q*(1-c*c))
  // Vector Snell with a direct difference. The shader rationalizes it.
  const k=c*(t-q*c),dx=k*u,dz=k*v,down=q+k
  const length=(H+h)/down
  const rs=(q*c-t)/(q*c+t),rp=(q*t-c)/(q*t+c),reflection=.5*(rs*rs+rp*rp)
  const floor=(1-reflection)*exp(-.00057*length)
  return {x:x+dx*length,z:z+dz*length,h,u,v,c,dx,dz,down,length,reflection,floor}
}
let tests=0
for(const preset of [...presets.map(p=>p.set),
  {height:80,wavelength:72,amplitude:120,ior:1.65,crossing:1.35},
  {height:2400,wavelength:960,width:5000,depth:150,gravity:3500,amplitude:120,ior:1.65},
  {ior:1},{amplitude:0}]){
  const s={...defaults,...preset},b=causticBounds(preset)
  for(const t of [0,.5,2.273,13.2,86400]){
    const w=waves(preset,t)
    close(w.reduce((a,[,,c,d])=>a+hypot(c,d),0),b.amplitude)
    close(w.reduce((a,[x,z,c,d])=>a+hypot(x,z)*hypot(c,d),0),b.slope)
    for(let i=0;i<384;i++){
      const x=((i*.61803398875)%1-.5)*s.width,z=((i*.41389)%1-.5)*s.depth
      const a=ray(w,x,z,s.ior,s.height)
      const d=.0001
      close(a.u,(height(w,x+d,z)[0]-height(w,x-d,z)[0])/(2*d),1e-7)
      close(a.v,(height(w,x,z+d)[0]-height(w,x,z-d)[0])/(2*d),1e-7)
      close(1,hypot(a.dx,a.dz,a.down))
      // Compare n*sin(theta) using cross products with the normal.
      close(a.c*hypot(a.u,a.v),s.ior*a.c*hypot(a.down*a.v-a.dz,a.dx*a.v-a.dz*a.u,a.down*a.u-a.dx))
      assert(a.h<=b.amplitude+1e-9&&a.h>=-b.amplitude-1e-9)
      assert(a.down>0&&a.length>0&&a.floor>0&&a.reflection>=0)
      assert(hypot(a.x-x,a.z-z)<=b.offset+1e-9)
      assert(hypot(a.x,s.floorY-b.center[1],a.z)<=b.radius+1e-9)
      assert(a.x>=b.min[0]-1e-9&&a.x<=b.max[0]+1e-9)
      assert(a.z>=b.min[2]-1e-9&&a.z<=b.max[2]+1e-9)
      const volume=(1-a.reflection)*(-Math.expm1(-.00057*a.length))
      close(a.reflection+volume+a.floor,1)
      tests++
    }
  }
}

// Bin a uniform sheet of light only for this numerical check. Concentration
// on the floor must increase, while the incident beam keeps the same power.
function focus(extra){
  const s={...defaults,...extra},w=waves(extra,.91)
  const bins=new Float64Array(64*64)
  let flux=0
  for(let i=0;i<192;i++)for(let j=0;j<192;j++){
    const a=ray(w,((i+.5)/192-.5)*s.width,((j+.5)/192-.5)*s.depth,s.ior,s.height)
    flux+=a.floor
    const x=Math.floor(64*(a.x/s.width+.5)),z=Math.floor(64*(a.z/s.depth+.5))
    if(x>=0&&x<64&&z>=0&&z<64)bins[64*z+x]+=a.floor
  }
  const core=bins.filter((v,i)=>i%64>=8&&i%64<56&&i>=512&&i<3584).sort()
  const mean=core.reduce((a,b)=>a+b)/core.length
  return {p99:core[Math.floor(.99*core.length)]/mean,flux:flux/(192*192)}
}
const flat=focus({amplitude:0}),water=focus({}),neutral=focus({ior:1})
close(flat.p99,1)
assert(neutral.p99<1.02&&water.p99>4)
assert(abs(water.flux-flat.flux)<.002)

// Sheet interpolation avoids stepping across an angle wrap even after
// many cycles. The clock moves the water and the sweep modulates only light.
const from=waves({},64000),to=waves({},64000+.6/24)
const mid=from.map((row,j)=>row.map((v,k)=>(v+to[j][k])/2))
const exact=waves({},64000+.3/24)
for(let i=0;i<100;i++){
  const p=w=>ray(w,i*11-550,490-i*7,defaults.ior,defaults.height)
  const a=p(mid),b=p(exact)
  assert(hypot(a.x-b.x,a.z-b.z)<.25)
}
assert.deepEqual(waves({pulse:0},.25),waves({pulse:1,track:3,echo:2},.25))
assert.deepEqual(waves({gravity:0},0),waves({gravity:0},100))
assert.notDeepEqual(waves({},0),waves({},1))
assert.match(caustics.wgsl,/rv_score_time\(P,tt-delay,delay\)/)
assert.match(caustics.wgsl,/musica\(song,i32\(clamp\(\$track,0\.,4\.\)\)\)/)
assert.match(caustics.wgsl,/\$echo,0\.,3\./)
assert.match(caustics.wgsl,/\(1\.-eta\*eta\)\/\(ct\+eta\*c\)/)
assert.match(caustics.wgsl,/bottom\+\(1\.-f\)\*column/)
assert.match(caustics.wgsl,/wave\.yz\*\(path\*bend\)/)
assert.match(caustics.wgsl,/weight=\(1\.-reflected\)\*exp\(-tauWater\)\/\.77/)

// Check the projection of all source and floor samples on the authored
// path at the short dimension of the frame. Perspective is monotone on
// each straight ray, so touching either endpoint bounds the volume too.
const {lens,tilt,distance}=caustics.camera
const cv=cos(tilt*PI/180),sv=sin(tilt*PI/180)
for(const preset of presets){
  const b=causticBounds(preset.set)
  const halfX=b.max[0]-b.offset,halfZ=b.max[2]-b.offset
  for(let turn=-9;turn<=9;turn+=.5){
    const st=sin(turn*PI/180),ct=cos(turn*PI/180)
    for(const [x,y,z] of [[ct,0,-st],[-ct,0,st],[-st*sv,cv,-ct*sv],[st*sv,-cv,ct*sv]]){
      const U=lens*x/(1080*.44)+st*cv,V=lens*y/(1080*.44)+sv,W=lens*z/(1080*.44)+ct*cv
      const support=max(V*b.max[1],V*(b.level-b.amplitude),V*b.min[1]+hypot(U,W)*b.offset)
      assert(abs(U)*halfX+abs(W)*halfZ+support<distance)
    }
  }
}

// All six sheets across a dissolve, three previous slow ramps across
// hard cuts and the live planner. No GPU is requested in this test.
assert.equal(library.caustics,caustics)
const seen=new Set(),records=[]
let rampCount=0
try{
  library.caustics={...caustics,sheet(rows,set,ctx){
    const {A,P,T}=ctx
    const neighbors=rows.map(r=>r.slice())
    caustics.sheet(rows,set,ctx)
    for(const [j,row] of rows.entries())if(j<P+82||j>P+84)
      assert.deepEqual(row,neighbors[j])
    const coeff=rows.slice(P+82,P+85).map(row=>row.slice())
    const t=A.slowMotion?.enabled?A.slowMotion.absolute(T):T
    close(set.clock,t)
    assert.deepEqual(coeff,waves(set,t))
    seen.add(P)
    records.push({rows,P,coeff})
    if(A.scoreHistory)rampCount=max(rampCount,A.scoreHistory.rows.length)
  }}
  const world=presets.map((p,j)=>({name:p.name,set:{...p.set,seed:152+j,echo:3}}))
  const options={size:[320,400],duration:6,fps:30,hold:0}
  const dissolve=[{world,slowMotion:{at:.5}},{world,from:3,travel:{seconds:.4}}]
  await openStage({...options,acts:dissolve},{},{plan:true})
  for(const p of [34,44,54,64,74,84])assert(seen.has(p),'Missing blend slot '+p)
  const acts=Array.from({length:4},(_,j)=>({from:j,world,travel:{cut:true},slowMotion:{at:.5}}))
  const result=await openStage({...options,duration:4,acts},{},{plan:true})
  assert.equal(rampCount,3)
  assert.equal(result.acts[3].scoreHistory.rows.length,3)
  const before=records.length
  await openStage({...options,acts:[{world}]},{},{plan:true,live:true})
  assert(records.length>before)
  for(const {rows,P,coeff} of records)assert.deepEqual(rows.slice(P+82,P+85),coeff)
}finally{library.caustics=caustics}
console.log('Caustics CPU OK',{tests,p99:water.p99,flux:water.flux,sheets:records.length})
