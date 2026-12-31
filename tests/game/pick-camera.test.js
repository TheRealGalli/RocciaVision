import assert from 'node:assert/strict'
import test from 'node:test'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createMap} from '../../engine/game/map.js'
import {pickMetric} from '../../engine/game/pick.js'

function close(actual,expected,epsilon=1e-5){
  assert.equal(actual.length,expected.length)
  for(let i=0;i<expected.length;i++)
    assert.ok(Math.abs(actual[i]-expected[i])<epsilon,`[${actual}] expected [${expected}]`)
}

// Independent forward projection from camera angles, without reading the packed frame.
function project({position,yaw,pitch,roll,fov,orthoHeight},aspect,point){
  const [dx,dy,dz]=point.map((v,i)=>v-position[i])
  const x=dx*Math.cos(yaw)+dz*Math.sin(yaw)
  const z=dz*Math.cos(yaw)-dx*Math.sin(yaw)
  const y=dy*Math.cos(pitch)+z*Math.sin(pitch)
  const depth=dy*Math.sin(pitch)-z*Math.cos(pitch)
  const height=orthoHeight??2*depth*Math.tan(fov/2)
  const u=.5+(x*Math.cos(roll)+y*Math.sin(roll))/(height*aspect)
  const v=.5-(y*Math.cos(roll)-x*Math.sin(roll))/height
  return {uv:[u,v],depth}
}

// The rounded shader basis is not exactly orthonormal. Reprojecting with
// those same rows catches using the transpose in place of their inverse.
function shaderUV(frame,point){
  const [x,y,z]=point.map((v,i)=>v-frame[4*i+3])
  const dot=k=>x*frame[k]+y*frame[k+1]+z*frame[k+2]
  const w=frame[14]?1:-dot(8)
  return [.5+.5*dot(0)*frame[12]/w,.5-.5*dot(4)*frame[13]/w]
}

for(const mode of ['perspective','orthographic']){
  test(`${mode} picks round-trip world points through yaw, pitch, roll and resize`,()=>{
    const snapshot=createMap([{id:'wall',center:[5,-2.5,-1.5],dimensions:[6,6,.5]}]).current
    const camera={position:[3.125,-1.25,4.75],yaw:.34,pitch:-.22,roll:.63,fov:1.1}
    if(mode==='orthographic')camera.orthoHeight=8
    const plan=createDrawPlan(),assets=new Map(),points=[]
    for(const x of [4.25,5.25,6.25])for(const y of [-3.65,-2.65,-1.65])points.push([x,y,-1.25])
    for(const [w,h] of [[1280,720],[640,360],[720,1280],[511,511]]){
      const frame=plan(assets,w,h,camera,[]).frame
      const expected=points.map(point=>project(camera,w/h,point))
      const results=pickMetric(snapshot,frame,expected.map(p=>p.uv),{layers:1,solidsOnly:false})
      assert.equal(results.length,points.length)
      for(const [i,{uv,hits}] of results.entries()){
        assert.equal(hits.length,1)
        const hit=hits[0]
        assert.equal(hit.elementId,'wall')
        assert.equal(hit.component,0)
        close(hit.normal,[0,0,1])
        close([...hit.point,hit.depth],[...points[i],expected[i].depth])
        close(uv,expected[i].uv,1e-6)
        close(shaderUV(frame,hit.point),uv,1e-12)
      }
    }
  })

  test(`${mode} uses top-left UVs and clips the entry face by axial depth`,()=>{
    const snapshot=createMap([
      {id:'back',center:[4,-2,.75],dimensions:[42,42,.5]},
      {id:'front',center:[4,-2,3.75],dimensions:[42,42,.5],solid:false},
      {id:'straddles-near',center:[4,-2,6.875],dimensions:[42,42,.125]},
      {id:'past-far',center:[4,-2,.5],dimensions:[42,42,.5]}
    ]).current
    // The rear face at depth 6 remains visible even when the ray length exceeds far.
    const camera={position:[4,-2,7],fov:Math.PI/2,near:.125,far:6.1}
    if(mode==='orthographic')camera.orthoHeight=4
    const frame=createDrawPlan()(new Map(),1200,800,camera,[]).frame
    const result=pickMetric(snapshot,frame,[[.75,.25],[.25,.75]],{layers:4,solidsOnly:false})
    assert.equal(result.length,2)
    for(const [i,{hits}] of result.entries()){
      assert.deepEqual(hits.map(h=>[h.elementId,h.solid]),[['front',false],['back',true]])
      for(const [layer,hit] of hits.entries()){
        const depth=layer===0?3:6
        const halfHeight=(i===0?1:-1)*(camera.orthoHeight?2:depth)
        close([...hit.point,hit.depth],[4+.75*halfHeight,-2+.5*halfHeight,7-depth,depth])
      }
    }
  })
}

test('a quarter roll preserves the screen axes when looking straight up or down',()=>{
  const plan=createDrawPlan()
  for(const sign of [-1,1]){
    const snapshot=createMap([{id:'slab',center:[2,.25*sign,-3],dimensions:[8,.5,8]}]).current
    const camera={position:[2,-4*sign,-3],pitch:sign*Math.PI/2,roll:Math.PI/2,fov:Math.PI/2}
    const frame=plan(new Map(),512,512,camera,[]).frame
    const [{hits}]=pickMetric(snapshot,frame,[[.75,.25]],{layers:1,solidsOnly:false})
    assert.equal(hits.length,1)
    close(hits[0].normal,[0,-sign,0])
    close([...hits[0].point,hits[0].depth],[0,0,-3+2*sign,4])
  }
})
