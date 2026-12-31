// CPU regression. No image, project, GPU or clock history is needed.
import assert from 'node:assert/strict'
import orbital,{orbitalEnvelope} from '../../engine/core/worlds/orbital.js'
import {library} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

const {PI,abs,sqrt,sin,cos,hypot,fround}=Math
const tau=2*PI
const close=(a,b,tol=1e-10)=>assert.ok(abs(a-b)<=tol,a+' vs '+b)
const norm=v=>hypot(...v)
const scale=(v,s)=>v.map(x=>s*x)
const add=(u,v)=>u.map((x,i)=>x+v[i])
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const distance=(u,v)=>norm(add(u,scale(v,-1)))
assert.equal(library.orbital,orbital)
assert.notEqual(library.orbits,orbital)
assert.equal(orbital.set.clock[0],'T')
assert.deepEqual(new Set([...orbital.wgsl.matchAll(/\$(\w+)/g)].map(m=>m[1])),new Set(Object.keys(orbital.set)))
assert.ok(orbital.wgsl.indexOf('o.p=')<orbital.wgsl.indexOf('musica('))
assert.doesNotMatch(orbital.wgsl.split('var beat=')[0],/musica\(|\$(pulse|track|echo)\b/)

// Evaluate the shader's three Halley iterates in single precision.
// Compare to an independent bracketed solution on the whole allowed range.
function kepler(m,e,f=x=>x){
  m=f(m)
  e=f(e)
  let a=f(m+f(f(.82)*e)*Math.sign(m))
  for(let n=0;n<3;n++){
    const b=f(e*f(sin(a))),d=f(1-f(e*f(cos(a))))
    const r=f(f(a-m)-b)
    const denom=f(f(d*d)-f(.5*r*b))
    assert.ok(denom>.02)
    a=f(a-f(f(r*d)/denom))
  }
  return a
}
let solves=0,maxError=0
for(let j=0;j<=84;j++){
  const e=j/100
  for(let k=-160;k<=160;k++){
    const m=PI*(k/160)**3
    let l=-PI,r=PI
    for(let i=0;i<44;i++){
      const z=(l+r)/2
      if(z-e*sin(z)<m)l=z
      else r=z
    }
    const exact=(l+r)/2
    const single=kepler(m,e,fround)
    maxError=Math.max(maxError,abs(exact-single))
    close(single,exact,8e-7)
    close(kepler(m,e),exact,1e-12)
    solves++
  }
}

// Build an inclined reference orbit in an independent orthonormal basis.
// The signed sense must reverse velocity, never angular speed magnitude.
const rotate=(v,k,t)=>add(add(scale(v,cos(t)),scale(cross(k,v),sin(t))),
  scale(k,k.reduce((s,x,i)=>s+x*v[i],0)*(1-cos(t))))
const planeAngle=1.84,node=[.6,0,-.8]
const orient=v=>rotate(rotate(v,[0,1,0],.78),node,planeAngle)
const normal=orient([0,1,0])
let positions=0,maxMomentum=0,maxAccel=0
for(const a of [120,417,2400])for(const gravity of [10,365,1200]){
  for(const e of [0,.19,.69,.84]){
    const cfg={inner:a,outer:a,eccentricity:e,gravity,radius:72}
    if(a>1800){cfg.inner=1800;cfg.fill=1}
    const bounds=orbitalEnvelope(cfg)
    const mu=90000*gravity
    const n=sqrt(mu/a**3),period=tau/n
    close(bounds.periodMax,period)
    for(const sense of [1,-1]){
      function centre(t,age=0){
        const turns=t/period-Math.floor(t/period)-Math.min(age,.85*period)/period
        const m=.5+sense*turns
        const E=kepler(tau*(m-Math.floor(m)-.5),e)
        return orient([a*(cos(E)-e),0,-a*sqrt(1-e*e)*sin(E)])
      }
      const moment=sense*sqrt(mu*a*(1-e*e))
      const dt=.00004/n
      for(const u of [-.5,-.001,0,.001,.02,.1,.25,.49,.5,.75,1,1.001]){
        const t=u*period
        const x=centre(t),lo=centre(t-dt),hi=centre(t+dt)
        const v=scale(add(hi,scale(lo,-1)),.5/dt)
        const accel=scale(add(add(hi,lo),scale(x,-2)),1/(dt*dt))
        const momentum=distance(cross(x,v),scale(normal,moment))/abs(moment)
        const force=distance(accel,scale(x,-mu/norm(x)**3))/(mu/norm(x)**2)
        maxMomentum=Math.max(maxMomentum,momentum)
        maxAccel=Math.max(maxAccel,force)
        assert.ok(momentum<2e-7&&force<5e-5)
        const energy=.5*norm(v)**2-mu/norm(x)
        close(energy/(-mu/(2*a)),1,2e-6)
        assert.ok(norm(v)<=bounds.speedMax*(1+1e-7))
        assert.ok(distance(x,centre(t+period))<1e-8)
        const age=Math.min(.91,.85*period)
        assert.ok(distance(centre(t,age),centre(t-age))<1e-8)
        if(u===0)close(norm(x),a*(1-e))
        if(u===.5)close(norm(x),a*(1+e))
        positions++
      }
    }
  }
}

// Sample both edges of every stratum including partially filled bands.
let lanes=0
for(const bodies of [1,13,57,126,4096])for(const bands of [1,4,16]){
  for(const fill of [0,.43,1]){
    const {axisMin,axisMax,clearRadius,outerRadius}=orbitalEnvelope({bodies,bands,fill})
    const n=Math.min(bands,bodies)
    const {inner:[lo],outer:[hi],eccentricity:[e],radius:[r]}=orbital.set
    for(let i=0;i<bodies;i++){
      const band=i%n,members=1+Math.floor((bodies-1-band)/n)
      for(const edge of [0,1]){
        const rank=(Math.floor(i/n)+edge)/members
        const a=lo+(hi-lo)*(band+.5+fill*(rank-.5))/n
        assert.ok(a>=axisMin-1e-9&&a<=axisMax+1e-9)
        const skin=Math.min(.12*a*(1-e),1.34*r)
        assert.ok(a*(1-e)-skin>=clearRadius-1e-9)
        assert.ok(a*(1+e)+skin<=outerRadius+1e-9)
        lanes++
      }
    }
  }
}
assert.throws(()=>orbitalEnvelope({inner:'300+kick'}),/fixed number/)
assert.throws(()=>orbitalEnvelope({radius:NaN}),/fixed number/)
close(orbitalEnvelope({inner:100,outer:0,gravity:9999}).mu,108000000)
close(orbitalEnvelope({inner:100,outer:0,eccentricity:1,radius:72}).clearRadius,.88*120*.16)

// A single small sphere without a trail used to be completely dark on
// the unlit side. Its largest sample was below the visibility threshold.
for(const radius of [1.5,8,10]){
  const N=1080*1350
  const lit=Math.min(1,140*radius**2/N)
  const gain=4*PI*(1350/1870)**2*radius**2*.17*.59*.78
  assert.ok(gain/N<.0003)
  assert.ok(gain/(N*lit)>.0003)
  assert.ok(Math.round(2048*gain/(N*lit)/4)>0)
  close(gain/(N*lit)*(N*lit),gain)
}

// Check the actual stage planner, including a retimed outgoing shot.
const plan=async set=>openStage({size:[320,400],duration:6,hold:0,fps:30,acts:[
  {world:'orbital',slowMotion:{at:.85}},
  {world:'orbital',set,from:3,travel:{cut:true}}
]},{},{plan:true})
const {acts}=await plan({})
assert.equal(acts[0].layers[0].timeKey,'clock')
assert.equal(acts[0].layers[0].rawScoreTime,undefined)
assert.equal(acts[1].scoreHistory.rows.length,1)
assert.equal((await plan({inclination:80})).acts[1].scoreHistory,undefined)
assert.equal((await plan({clock:'t'})).acts[1].scoreHistory,undefined)
console.log('Orbital CPU OK', {solves,maxError,positions,maxMomentum,maxAccel,lanes})
