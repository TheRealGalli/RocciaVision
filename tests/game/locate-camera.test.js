import assert from 'node:assert/strict'
import test from 'node:test'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createMap} from '../../engine/game/map.js'
import {locateMetric,pickMetric} from '../../engine/game/pick.js'

function close(actual,expected){
  assert.equal(actual.length,expected.length)
  for(let i=0;i<expected.length;i++)
    assert.ok(Math.abs(actual[i]-expected[i])<1e-6,`[${actual}] expected [${expected}]`)
}

function verifyFronts(snapshot,frame,locations){
  const visible=locations.filter(l=>l.uv!==null)
  const picks=pickMetric(snapshot,frame,visible.map(l=>l.uv),{layers:1,solidsOnly:false})
  assert.deepEqual(visible.map(l=>l.front),picks.map(p=>p.hits[0]??null))
}

for(const mode of ['perspective','orthographic']){
  test(`${mode} locates all six face centres and distinguishes the back face from the component`,()=>{
    const center=[3.5,-1.25,4.75],dimensions=[4,2,3],id='block'
    const snapshot=createMap([{id,center,dimensions}]).current
    const plan=createDrawPlan(),faces=[['minX','maxX'],['bottom','top'],['minZ','maxZ']]
    for(const axis of [0,1,2])for(const side of [0,1]){
      const normal=center.map((_,k)=>k===axis?2*side-1:0)
      // Aim from a slight angle so both face centres project off the optical axis.
      const offset=normal.map((n,k)=>10*n+[.7,-.5,.9][k])
      const [x,y,z]=offset,distance=Math.hypot(x,y,z)
      const camera={position:center.map((v,k)=>v+offset[k]),yaw:Math.atan2(-x,z),
        pitch:Math.atan2(-y,Math.hypot(x,z)),roll:.47,fov:1.15}
      if(mode==='orthographic')camera.orthoHeight=8
      const frame=plan(new Map(),997,643,camera,[]).frame
      const face=faces[axis][side],opposite=faces[axis][1-side]
      const targets=[{id,component:0,face},{id},{id,component:0,face:opposite}]
      const locations=locateMetric(snapshot,frame,targets)
      assert.deepEqual(locations.map(l=>l.status),['clear','clear','covered'])
      for(const [i,l] of locations.entries()){
        const delta=(1-i)*dimensions[axis]/2
        const point=center.map((v,k)=>v+normal[k]*delta)
        const depth=distance-delta*normal[axis]*offset[axis]/distance
        assert.equal(l.id,id)
        assert.equal(l.component,0)
        close([...l.point,l.depth],[...point,depth])
        assert.equal(l.front.face,face)
      }
      const [near,middle,far]=locations
      close(near.front.point,near.point)
      close(near.front.normal,normal)
      close(middle.uv,[.5,.5])
      assert.ok(middle.front.depth<middle.depth)
      assert.ok(far.front.depth<far.depth)
      verifyFronts(snapshot,frame,locations)
    }
  })

  test(`${mode} resolves component centres through an opening and reports an intervening non-solid`,()=>{
    const gate={id:'gate',center:[0,0,-6.25],dimensions:[6,4,.5],opening:{width:2,height:3}}
    const snapshot=createMap([gate,
      {id:'mask',center:[-1.5,0,-3.25],dimensions:[2,.5,.5],solid:false},
      {id:'rear',center:[0,0,-8.25],dimensions:[2,2,.5]}]).current
    const camera=mode==='perspective'?{fov:Math.PI/2}:{orthoHeight:8}
    const frame=createDrawPlan()(new Map(),512,512,camera,[]).frame
    const targets=[0,1,2].map(component=>({id:'gate',component,face:'maxZ'}))
    targets.push({id:'rear',face:'maxZ'})
    const locations=locateMetric(snapshot,frame,targets)
    assert.deepEqual(locations.map(l=>l.status),['covered','clear','clear','clear'])
    assert.deepEqual(locations.map(l=>l.component),[0,1,2,0])
    assert.deepEqual(locations.map(l=>l.front.elementId),['mask','gate','gate','rear'])
    const width=mode==='perspective'?12:8
    for(const [i,[x,y]] of [[-2,0],[2,0],[0,1.5],[0,0]].entries()){
      const l=locations[i],d=i===3?8:6
      close([...l.point,l.depth],[x,y,-d,d])
      close(l.uv,[.5+x/width,.5-y/width])
    }
    assert.equal(locations[0].front.solid,false)
    close(locations[0].front.point,[mode==='perspective'?-1:-2,0,-3])
    verifyFronts(snapshot,frame,locations)
  })

  test(`${mode} separates missing targets from points outside the view without shifting the batch`,()=>{
    const elements=[[0,0,3],[0,0,-.5],[0,0,-11],[8,0,-4],[0,-8,-4],[0,0,-4]]
      .map((center,i)=>({id:'box'+i,center,dimensions:[.25,.25,.25]}))
    const snapshot=createMap(elements).current
    const camera={near:1,far:10,fov:Math.PI/2}
    if(mode==='orthographic')camera.orthoHeight=8
    const frame=createDrawPlan()(new Map(),800,800,camera,[]).frame
    const targets=elements.map(({id})=>({id}))
    targets.splice(2,0,{id:'gone'},{id:'box5',component:1})
    const locations=locateMetric(snapshot,frame,targets)
    assert.deepEqual(locations.map(l=>l.id),targets.map(t=>t.id))
    assert.deepEqual(locations.map(l=>l.status),
      ['outside','outside','missing','missing','outside','outside','outside','clear'])
    for(const l of locations.slice(0,-1)){
      assert.equal(l.uv,null)
      assert.equal(l.front,null)
    }
    close(locations.at(-1).uv,[.5,.5])
    verifyFronts(snapshot,frame,locations)
  })
}

test('a different component of the same staircase can cover the requested one',()=>{
  const id='flight'
  const snapshot=createMap([{id,center:[0,2,0],dimensions:[4,4,2],
    stairs:{axis:'x',count:4,reverse:true}}]).current
  const camera={position:[-5,1,0],yaw:Math.PI/2,orthoHeight:8}
  const frame=createDrawPlan()(new Map(),512,512,camera,[]).frame
  const locations=locateMetric(snapshot,frame,[{id},{id,component:3},{id,component:1,face:'minX'}])
  assert.deepEqual(locations.map(l=>l.component),[0,3,1])
  assert.deepEqual(locations.map(l=>l.status),['covered','clear','covered'])
  assert.deepEqual(locations.map(l=>l.front.component),[3,3,3])
  close(locations[0].point,[1.5,.5,0])
  close(locations[2].point,[0,1,0])
  verifyFronts(snapshot,frame,locations)
})

test('an in-frame centre with a clipped entrance stays distinct from a point outside the lens',()=>{
  const id='slab',slab={id,center:[0,0,-2],dimensions:[2,2,2]}
  const rear={id:'rear',center:[0,0,-5],dimensions:[2,2,1]}
  const frame=createDrawPlan()(new Map(),512,512,{near:1.5},[]).frame
  for(const elements of [[slab],[slab,rear]]){
    const snapshot=createMap(elements).current
    const [entrance,center]=locateMetric(snapshot,frame,[{id,face:'maxZ'},{id}])
    assert.equal(entrance.status,'outside')
    assert.equal(entrance.uv,null)
    assert.equal(center.status,'clipped')
    close(center.uv,[.5,.5])
    if(elements.length===1)assert.equal(center.front,null)
    else assert.equal(center.front.elementId,'rear')
    verifyFronts(snapshot,frame,[entrance,center])
  }
})
