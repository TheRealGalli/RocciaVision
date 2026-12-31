// Plan-only CPU integration. No project, device, model export or output file.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {fileURLToPath} from 'node:url'

const home=fileURLToPath(new URL('.',import.meta.url))
const plan=shot=>compileParticleVideo(home,home,{direction:'manual',
 video:{size:[256,256],fps:12,duration:1},shots:[{count:100,...shot}]})
const pose=w=>({design:{unit:'m',params:{w},referenceParams:{w:1},parts:[
 {name:'panel',at:[0,0,0],size:['w',2,.1]},
 {name:'knob',radius:.03}],
 constraints:[{a:'knob.back',b:'panel.front',offset:['w/3',0,0]}],
 checks:[{kind:'clearance',a:'knob',b:'panel',max:0}]}})
const {source,set}=design3d({...pose(1),joints:[{part:'panel',pivot:'panel.left',rotate:[0,75,0]},
 {part:'knob',parent:'panel',rotate:[0,0,45]}]})
const {data,report}=await plan({source,set})
assert.equal(report.frames,12)
assert.deepEqual(data.acts[0].set.scene,source)
assert.deepEqual(data.acts[0].set.motion,set.motion)
const paired=await plan({source,target:pose(1.5),set:{paired:true}})
assert.equal(paired.data.acts[0].set.paired,true)
const invalid=pose(1)
delete invalid.design.referenceParams
invalid.design.parts[0].at[0]=null
await assert.rejects(plan({source:invalid}),/unresolved/)
await assert.rejects(plan({source,target:invalid}),/unresolved/)
await assert.rejects(plan({source,layers:[{source:invalid,share:.2}]}),/unresolved/)
const mismatch=pose(1.2)
mismatch.design.referenceParams.w=1.1
await assert.rejects(plan({source,target:mismatch,set:{paired:true}}),/identical rest/)
console.log('design_3d plan OK · inline motion, two poses and early rejection of unresolved layers')
