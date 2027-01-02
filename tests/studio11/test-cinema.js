import assert from 'node:assert/strict'
import {cameraAt,example,run} from '../../engine/studio11/cinema.js'

const near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
const norm=p=>Math.hypot(...p)
const sub=(a,b)=>a.map((v,j)=>v-b[j])
const {track}=example
const source=structuredClone(example)
assert.ok(run(example).clearance.clear)
assert.deepEqual(cameraAt(track,-1),cameraAt(track,0))
assert.deepEqual(cameraAt(track,5),cameraAt(track,3))
const ref=Array.from({length:121},(_,i)=>cameraAt(track,i/40))
for(let i=120;i>=0;i--) {
  const c=cameraAt(track,i/40)
  assert.deepEqual(c,ref[i])
  near(norm(c.up),1)
  near(sub(c.target,c.eye).reduce((sum,v,j)=>sum+v*c.up[j],0),0)
  assert.ok(c.fov>=36&&c.fov<=48)
}
for(const key of track) {
  const c=cameraAt(track,key.time)
  for(const name of ['eye','target','fov'])assert.deepEqual(c[name],key[name])
}
const h=1e-5, t=1.2
const pack=t=>{ const {eye,target,up,fov}=cameraAt(track,t); return [...eye,...target,...up,fov] }
const before=sub(pack(t),pack(t-h)),after=sub(pack(t+h),pack(t))
assert.ok(norm(sub(before,after))/h<.001)
assert.ok(norm(before)>h)
assert.deepEqual(source,example)
const anchor={eye:[0,0,2],target:[0,0,0],time:0}
const single=cameraAt([anchor],3)
assert.equal(single.fov,45)
single.eye[0]=10
assert.equal(anchor.eye[0],0)
const rolled=[anchor,{...anchor,time:1,roll:360}]
near(cameraAt(rolled,.5).up[1],-1)
near(cameraAt([{...anchor,roll:90}],0).up[0],1)
near(run({track:rolled}).focusDistance,2)
const polar=[anchor,{...anchor,time:1,eye:[0,2,0]},{...anchor,time:2,eye:[0,0,-2]}]
near(cameraAt(polar,1).up[2],-1)
near(cameraAt(polar,2).up[1],-1)

// A tiny obstacle between two frames, on a curved segment away from the chord.
const center=cameraAt(track,.541).eye
const probe=(center,margin=0)=>run({track,time:2.5,margin,obstacles:[{center,radius:.0001}]}).clearance
assert.equal(probe(center).warnings[0].status,'contact')
const raised=[center[0],center[1]+.2,center[2]]
assert.ok(probe(raised).clear)
assert.equal(probe(raised,.21).clear,false)
assert.equal(run({track:[anchor],obstacles:[{center:anchor.eye,radius:1}]}).clearance.clear,false)
assert.ok(!run({track,obstacles:Array(64).fill({center:[0,0,0],radius:5})}).clearance.complete)
for(const invalid of [
  [],[anchor,anchor],new Array(1025),[null],[{...anchor,time:-1}],
  [{...anchor,target:anchor.eye}],[{...anchor,eye:[0,1,Infinity]}],
  [{...anchor,up:[0,0,1]}],[{...anchor,up:null}],[{...anchor,fov:179}],
  [{...anchor,roll:NaN}],[{...anchor,get time(){throw Error('getter executed')}}],
  [anchor,{...anchor,time:2,eye:[0,0,-1]}],[{...anchor,foo:0}]
]) assert.throws(()=>cameraAt(invalid,0),/cinema/)
for(const invalid of [
  {time:NaN},{obstacles:Array(65)},{obstacles:[{center,radius:0}]},{margin:-1},{track:null},{roll:0}
]) assert.throws(()=>run({...example,...invalid}),/cinema/)
console.log('cinema ok')
