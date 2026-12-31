import assert from 'node:assert/strict'
import fs from 'node:fs'
import {finishPass} from '../../engine/core/finish.js'
const shader=fs.readFileSync(new URL('../../engine/core/light.wgsl',import.meta.url),'utf8')
const pass={picture:'source',wgsl:'fn finishPixel(xy:vec2f,orig:vec3f,t:f32)->vec3f{return orig;}',tracks:[[[0,0,0,5,0],[1,1,1,4,0],[2,1,-1,3,0],[3,12,2,-1,0]]]}
assert.equal(finishPass(undefined,[],shader),null)
const unit=finishPass(pass,['source'],shader)
assert.equal(unit.layer,1)
assert.ok(unit.light.includes('o=finishPixel(xy,o,p(0u).x);'))
const p=[]
for(let j=-10;j<400;j++){
 const t=j/100
 unit.rows(p,t,key=>({kick:.1,energy:.2,voice:.3,spazio:.4})[key])
 assert.deepEqual(p[176],[.1,.2,.3,.4])
 const a=Math.max(0,Math.min(3,Math.floor(t))),b=Math.min(3,a+1)
 for(let i=0;i<4;i++){
  const [lo,hi]=[pass.tracks[0][a][i+1],pass.tracks[0][b][i+1]].sort((x,y)=>x-y)
  assert(p[177][i]>=lo-1e-8&&p[177][i]<=hi+1e-8)
 }
}
assert.throws(()=>finishPass(pass,[],shader),/picture/)
assert.throws(()=>finishPass({...pass,tracks:Array(8).fill(pass.tracks[0])},['source'],shader),/seven/)
assert.throws(()=>finishPass({...pass,tracks:[[[1,0,0,0,0],[1,0,0,0,0]]]},['source'],shader),/ascending/)
console.log('finish pass: picture, shader, audio, track bounds, ends and invalid input OK')
