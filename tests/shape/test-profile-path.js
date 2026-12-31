import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {profilePath} from '../../engine/profile-path.js'
import {fn} from '../../engine/formula.js'
import {parametricCloud} from '../../engine/parametric-cloud.js'
import {particles,inspectPack} from '../../engine/particles.js'
import {readParticles} from '../../engine/particle-pack.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {NR} from '../../engine/core/gpu.js'
import {compileParticleMotion,motionRows,writeParticleMotion} from '../../engine/core/particle-motion.js'

const near=(x,y,tol=1e-8)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const point=(p,u,v)=>p.position.map(s=>fn(s,['u','v'])(u,v))
const spec={points:[[0,0,0],[0,30,0],[22,52,8]],radii:[4,3,1],firstPart:5,unit:'mm',color:'#ebb35c'}
const profile=profilePath(spec)
const {source,motion,joints,frame}=profile
assert.deepEqual(profile.warnings,[])
assert(profile.metrics.maxAxisError<.003&&profile.metrics.maxDot<.007)
const full=profilePath({points:Array.from({length:33},(_,i)=>[i*10,Math.sin(i*.62)*2,Math.sin(i*.2)])})
assert.equal(compileParticleMotion(full.motion).length,32)
assert(full.source.parametric.length<=64)
assert.deepEqual(full.warnings,[])
assert.deepEqual(JSON.parse(JSON.stringify(profile)),JSON.parse(JSON.stringify(profilePath(spec))))
assert.deepEqual(motion.map(x=>x.firstPart),[5,6])
assert.deepEqual(motion[1].pivot,joints[1].pivot)
assert.equal(frame.unit,'mm')
assert.equal(joints[1].incoming,5)
assert.equal(joints[1].outgoing,6)

// A taper along z has an analytic cross section at every axial sample.
const straight=profilePath({points:[[0,0,10],[0,0,30]],radii:[[3,2],[1,1]],up:[1,0,0],caps:false})
assert.equal(straight.source.parametric.length,1)
assert.deepEqual(straight.frame.center,[0,0,20])
near(straight.frame.scale,45)
const rows=parametricCloud(straight.source,1024)
for(let i=0;i<rows.length;i+=12){
 const [x,y,z,,nx,ny]=rows.subarray(i,i+6)
 const u=(z+450)/900,t=u*u*(3-2*u)
 near((x/(45*(3-2*t)))**2+(y/(45*(2-t)))**2,1,1e-6)
 assert(x*nx+y*ny>0,'outward lateral normal')
}
const capped=parametricCloud(profilePath({points:[[0,0,10],[0,0,30]],radii:[5,5]}).source,1024)
const ends=new Set()
for(let i=0;i<capped.length;i+=12)if(Math.abs(capped[i+6])>.999){
 ends.add(capped[i+6])
 assert.equal(capped[i+2],450*capped[i+6])
}
assert.equal(ends.size,2)

// The same angular coordinate meets exactly across all subpatches, seams
// across part changes, and both end caps. Exercise a 3D inflection too.
for(const p of [profile,profilePath({points:[[0,0,0],[10,0,3],[16,8,7],[20,14,0],[30,12,-2]],
 radii:[1,[1.5,.9],.8,[.4,1],1]})]){
 const surfaces=p.source.parametric,sides=surfaces.slice(0,-2)
 const pairs=sides.slice(1).map((b,i)=>[sides[i],1,b,0])
 pairs.push([surfaces.at(-2),1,sides[0],0],[surfaces.at(-1),1,sides.at(-1),1])
 for(const [a,u,b,w] of pairs)for(let k=0;k<16;k++){
  const p1=point(a,u,k/16),p2=point(b,w,k/16)
  p1.forEach((v,j)=>near(v,p2[j]))
 }
}

// Parent motion must carry the hinge on both rigid pieces to the same point.
const articulated=structuredClone(motion)
articulated[0].rotate=[30,45,-15]
articulated[1].rotate=[-40,5,60]
const table=Array.from({length:motionRows(2)},()=>[0,0,0,0])
writeParticleMotion(table,34,compileParticleMotion(articulated))
const transformed=offset=>table.slice(offset+1,offset+4).map(row=>
 joints[1].pivot.reduce((s,x,i)=>s+x*row[i],row[3]))
const start=table[NR][1]
transformed(start).forEach((v,j)=>near(v,transformed(start+4)[j]))

const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-profile-'))
try{
 const base=path.join(home,'neutral')
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const shot={source,count:4096,material:'original',effect:'still',set:{motion}}
 const pack=await particles(home,base,{...shot,name:'profile',storage:'exact'})
 assert.deepEqual(inspectPack(base,pack.file).parts.map(q=>q.id),[5,6])
 const data=readParticles(path.join(base,pack.file),4096)
 assert.deepEqual(data.slice(0,256*12),parametricCloud(source,256))
 const video={duration:1,fps:24,size:[256,256]}
 const plan=await compileParticleVideo(home,base,{video,shots:[{...shot,set:{motion:articulated}}]})
 assert.equal(plan.report.frames,24)
}finally{fs.rmSync(home,{recursive:true,force:true})}
for(const bad of [{points:[]},{points:[[0,0,0],[0,0,0]]},{points:[[0,0,0],[0,1,0],[0,-2,0]]},
 {up:[0,1,0]},{firstPart:0xffffff},{radii:[1,1]},{radii:[3,0,4]},{points:[[0,0,0],[0,0,NaN]]},
 {caps:0},{unit:' '},{metal:3},{color:'metal'},{other:true}]){
 assert.throws(()=>profilePath({...spec,...bad}),/profile_path/)
}
assert(profilePath({...spec,radii:[60,60,60]}).warnings.length)
console.log('profile_path OK · elliptical taper, orientation, joins, two pivots, RVP prefix, video plan')
