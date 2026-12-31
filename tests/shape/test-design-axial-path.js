import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const tube={name:'tube',part:5,radius:8,innerRadius:5,height:12,at:[0,0,0]}
const key={name:'key',part:9,size:[2,4,6],at:[0,0,0]}
function path(parts,explode,tolerance=0){
 const args={design:{unit:'mm',parts,tolerance},explode}
 const copy=structuredClone(args)
 const result=design3d(args)
 assert.deepEqual(args,copy)
 assert.equal(result.explode.path.tested,1)
 return result.explode.path
}
function intervals(p,windows){
 assert.equal(p.status,windows.length?'interference':'clear')
 assert.equal(p.unresolved,0)
 assert.equal(p.blocked,windows.length?1:0)
 if(!windows.length)return
 near(p.first.enter,windows[0][0])
 near(p.first.exit,windows[0][1])
 if(windows.length===1)return assert.equal(p.first.intervals,undefined)
 assert.equal(p.first.intervals.length,windows.length)
 windows.forEach((range,i)=>range.forEach((t,j)=>near(p.first.intervals[i][j],t)))
}
const travel=(name,dx,assemble=false)=>({steps:[{parts:[name],axis:'x',travel:dx}],assemble})

// The far corner of a 2 by 6 key reaches the bore at |x|=3 by the
// 3-4-5 triangle. The closest side exits the wall at |x|=9.
for(const parts of [[tube,key],[key,tube]])for(const fixed of ['tube','key']){
 const gap={gap:3,axis:'x',fixed}
 intervals(path(parts,{...gap,axis:'y'}),[])
 intervals(path(parts,gap),[[.25,.75]])
 intervals(path(parts,{...gap,assemble:true}),[[.25,.75]])
}
for(const moving of ['tube','key'])for(const sign of [-1,1]){
 const at=[-12*sign,0,0]
 const parts=[key,tube].map(p=>p.name===moving?{...p,at}:p)
 intervals(path(parts,travel(moving,24*sign)),[[3/24,9/24],[15/24,21/24]])
 intervals(path(parts,travel(moving,16*sign)),[[3/16,9/16],[15/16,1]])
 intervals(path(parts,travel(moving,16*sign,true)),[[0,1/16],[7/16,13/16]])
 intervals(path(parts,travel(moving,7*sign)),[[3/7,1]])
 intervals(path(parts,travel(moving,3*sign)),[])
}

// At 45 degrees the leading corner of the square is sqrt(2) ahead
// of its centre. At z=6 the closest corner of the unrotated thin key
// sweeps a chord at distance 5 from the cylinder axis.
const solid={...tube,innerRadius:0}
const square={...key,size:[2,4,2],at:[-12,0,0],rotate:[0,45,0]}
for(const tol of [0,.5]){
 const radius=8-tol,edge=radius+Math.SQRT2
 intervals(path([solid,square],travel('key',24),tol),[[(12-edge)/24,(12+edge)/24]])
 const chord=1+Math.sqrt(radius**2-25)
 intervals(path([solid,{...square,rotate:[0,0,0],at:[-12,0,6]}],travel('key',24),tol),
   [[(12-chord)/24,(12+chord)/24]])
}
// Unaligned axes still use separation bounds.
const tilted={...tube,rotate:[1,0,0]}
assert.equal(path([key,tilted],travel('key',12)).status,'unresolved')
intervals(path([{...key,at:[0,50,0]},tilted],travel('key',12)),[])
console.log('Axial box paths OK · corner chords, both walls, clipping, assembly reversal and fallback')
