import assert from 'node:assert/strict'
import {cameraCrossingWarnings} from '../../engine/camera-crossing.js'
import {effectCamera} from '../../engine/effect-camera.js'
import {timeEffectCamera} from '../../engine/camera-tempo.js'
import {planCue} from '../../engine/core/cue.js'

const guided=id=>effectCamera(id,0,{camera:'guided'})
const acts=[{from:0,to:6},{from:6,to:12,a0:4.75,a1:7.25}]
const pair=[guided('ripples'),guided('aurora')]
const snapshot=structuredClone(pair)
const warnings=cameraCrossingWarnings(acts,pair)
assert.equal(warnings.length,1)
assert.match(warnings[0],/camera\.tilt reaches at least 31 degrees\/s/)
assert.deepEqual(pair,snapshot)
assert.match(cameraCrossingWarnings(acts,[guided('smoke'),guided('jet')])[0],/camera\.turn/)
assert.deepEqual(cameraCrossingWarnings(acts,[guided('wildfire'),guided('wildfire')]),[])
for(const change of [{tr:{cut:true}},{a0:6,a1:6}]){
  assert.deepEqual(cameraCrossingWarnings([acts[0],{...acts[1],...change}],pair),[])
}
for(const camera of [
  undefined,effectCamera('aurora',0,{camera:'locked'}),
  effectCamera('aurora',0,{brief:'dolly in'}),effectCamera('aurora',0,{brief:'camera orbit'}),
  {...pair[1],bindings:[{target:'camera.turn'}]},
  {...pair[1],motion:{...pair[1].motion,roll:15}},
  {...pair[1],curves:pair[1].curves.map(c=>({...c,easing:'smooth'}))}
])assert.deepEqual(cameraCrossingWarnings(acts,[pair[0],camera]),[])

// Use the selected time and final poses when the accent moves.
const cued=acts.map(a=>({...a,cue:planCue({...a,fps:30,hits:{kick:[3.5,8.5]},
  cue:{at:.5,easing:'c2',window:1}})}))
const retimed=pair.map((camera,i)=>{
  const {patch}=timeEffectCamera({...camera,cameraTiming:{radius:450}},cued[i],30)
  return patch??camera
})
assert.match(cameraCrossingWarnings(cued,retimed)[0],/camera\.tilt/)

// Automatic repeats may use a different fixed pose, never an unwanted move.
const ids=['wildfire','downpour','quench','blizzard','thaw','discharge']
assert.equal(new Set(ids.map(id=>JSON.stringify(effectCamera(id,0)))).size,1)
const poses=ids.map(id=>effectCamera(id,0,{varyPose:true}))
assert.ok(new Set(poses.map(s=>JSON.stringify(s))).size>=5)
for(const [i,id] of ids.entries()){
  assert.equal(poses[i].curves,undefined)
  assert.deepEqual(poses[i],effectCamera(id,0,{varyPose:true}))
  assert.deepEqual(effectCamera(id,0,{camera:'locked',varyPose:true}),effectCamera(id,0))
  assert.deepEqual(effectCamera(id,0,{brief:'camera fissa',varyPose:true}),effectCamera(id,0))
  assert.deepEqual(effectCamera(id,0,{move:true,varyPose:true}),guided(id))
}
for(const radius of [450,615,900,1200,330000]){
  for(const id of ['jet',...ids])for(const varyPose of [true,false]){
    const {motion:m}=effectCamera(id,0,{radius,varyPose})
    const r=radius+Math.hypot(...(m.target??[]))
    const margin=.5-m.lens*r/Math.sqrt(m.distance*m.distance-r*r)/1080
    assert.ok(margin>=.06-1e-10&&m.distance<=1e6)
  }
}
console.log('Camera crossings, cue timing, automatic poses and framing margins OK')
