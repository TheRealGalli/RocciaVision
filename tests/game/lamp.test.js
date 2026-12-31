import test from 'node:test'
import assert from 'node:assert/strict'
import {createLampMaps,LAMP_SIDE as n,LAMP_FLOATS} from '../../engine/game/lamp.js'
import {createMap} from '../../engine/game/map.js'

const origin=[0,0,0]
const source=(position=origin,radius=4)=>({position,radius,shadow:1})
const bake=(lamp,boxes)=>createLampMaps({points:[lamp]})({boxes})[0]
const index=(face,i,j)=>(face*n+j)*n+i
const depth=(map,face,i=48,j=48)=>map.data[index(face,i,j)]

// Independent oracle: each of the three entering planes yields a point.
// A candidate must lie within that face rectangle and inside the light ball.
function oracle(boxes,p,radius,d){
  let nearest=1e9
  const length=Math.hypot(...d)
  for(const {min,max} of boxes){
    let inside=true
    for(let k=0;k<3;k++){
      if(p[k]<min[k]||p[k]>max[k]||p[k]===min[k]&&d[k]<0||p[k]===max[k]&&d[k]>0)inside=false
    }
    if(inside)return 0
    for(let k=0;k<3;k++){
      const plane=d[k]>0?min[k]:max[k]
      const t=(plane-p[k])/d[k]
      if(t<=0||t>=nearest||t*length>radius)continue
      const u=(k+1)%3,v=(k+2)%3
      const x=p[u]+d[u]*t,y=p[v]+d[v]*t
      if(x>=min[u]&&x<=max[u]&&y>=min[v]&&y<=max[v])nearest=t
    }
  }
  return Math.fround(nearest)
}
test('all 55,296 texel centres per lamp agree with independent face intersections',()=>{
  assert.equal(n,96)
  assert.equal(LAMP_FLOATS,55296)
  let seed=63871
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const boxes=Array.from({length:36},()=>{
    const min=origin.map(()=>rand()*9-4.5)
    return {min,max:min.map(x=>x+.05+rand()*1.25)}
  })
  for(const light of [source([.14,-.27,.83],4.7),source([2.57,.73,-1.34],3.1)]){
    const map=bake(light,boxes)
    assert.ok(map.data instanceof Float32Array)
    const d=[0,0,0]
    let hits=0
    for(let f=0;f<6;f++)for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const axis=f>>1
      d[axis]=f%2?-1:1
      d[(axis+1)%3]=2*(i+.5)/n-1
      d[(axis+2)%3]=2*(j+.5)/n-1
      const expected=oracle(boxes,light.position,light.radius,d)
      const actual=depth(map,f,i,j)
      if(actual!==expected)assert.fail(JSON.stringify({f,i,j,d,expected,actual}))
      if(actual!==1e9)hits++
    }
    assert.ok(hits>500&&hits<LAMP_FLOATS-500)
    assert.deepEqual(map.data,bake(light,boxes.slice().reverse()).data)
  }
})

test('inside, inward and outward boundary rays, edges, sphere clipping and nearest depth',()=>{
  const slab={min:[0,-2,-2],max:[1,2,2]}
  const surface=bake(source(),[slab])
  assert.equal(depth(surface,0),0)
  assert.equal(depth(surface,1),1e9)
  assert.equal(depth(surface,2,48,47),1e9)
  assert.equal(depth(surface,2,48,48),0)
  const corner=bake(source([0,-2,-2]),[slab])
  assert.equal(depth(corner,0,48,48),0)
  assert.equal(depth(corner,0,47,48),1e9)
  assert.equal(depth(corner,0,48,47),1e9)
  assert.ok(bake(source([.5,0,0]),[slab]).data.every(v=>v===0))
  const back={min:[2,-8,-8],max:[3,8,8]}
  const front={min:[1,-.5,-.5],max:[1.1,.5,.5]}
  const separated=bake(source(origin,2.7),[back,front])
  assert.equal(depth(separated,0),1)
  assert.equal(depth(separated,0,79,48),2)
  assert.equal(depth(separated,0,88,88),1e9)
})

test('only nearby solid bounds, lamp motion and radius trigger storage updates',()=>{
  const wall={id:'w',center:[0,1.5,-3],dimensions:[5,3,.4],opening:{width:1,height:2.2}}
  const map=createMap([wall,{id:'far',center:[22,1,-1],dimensions:[1,1,1]}])
  const light=source([0,1,0],6),other=source([20,1,0],5)
  const lighting={points:[light,other]},capture=createLampMaps(lighting)
  const a=capture(map.current)
  assert.equal(capture(map.current),a)
  assert.equal(depth(a[0],5),1e9)
  assert.equal(depth(a[0],5,66,48),Math.fround(2.8))
  assert.equal(depth(a[0],5,48,75),Math.fround(2.8))
  light.shadow=.4;other.color=[.2,.3,.4]
  assert.equal(capture(map.edit([{id:'w',set:{emission:1}}])),a)
  assert.throws(()=>map.edit([{id:'w',set:{opening:{width:9}}}]))
  assert.equal(capture(map.current),a)
  const b=capture(map.edit([{id:'w',set:{opening:{offset:1}}}]))
  assert.notEqual(a[0],b[0]);assert.equal(a[0].data,b[0].data)
  assert.equal(a[1],b[1])
  assert.equal(depth(b[0],5),Math.fround(2.8))
  assert.equal(depth(b[0],5,66,48),1e9)
  const c=capture(map.edit([{id:'far',set:{solid:false}}]))
  assert.equal(c[0],b[0]);assert.notEqual(c[1],b[1])
  assert.ok(c[1].data.every(v=>v===1e9))
  other.position[0]=21
  const d=capture(map.current)
  assert.equal(c[0],d[0]);assert.notEqual(c[1],d[1]);assert.equal(c[1].position[0],20)
  light.radius=2
  const e=capture(map.current)
  assert.equal(d[1],e[1]);assert.notEqual(d[0],e[0])
  assert.ok(e[0].data.every(v=>v===1e9))
  light.shadow=0
  assert.deepEqual(capture(map.current),[null,e[1]])
  light.shadow=1
  assert.equal(capture(map.current)[0],e[0])
})

test('disabled slots, mutable inputs, interval checks and finite limits',()=>{
  for(const setting of [undefined,{}, {points:[]},{points:[{position:origin}]},{points:[{shadow:0}]}])
    assert.equal(createLampMaps(setting),null)
  for(const value of [-1,1.001,Infinity,NaN,null,'1'])
    assert.throws(()=>createLampMaps({points:[{...source(),shadow:value}]}),/shadow/)
  for(const invalid of [{radius:0},{radius:Infinity},{position:[]},{position:[NaN,0,0]}])
    assert.throws(()=>createLampMaps({points:[{...source(),...invalid}]}))
  assert.throws(()=>createLampMaps({points:[source(),source(),source()]}))
  const box={min:[.5,-1,-1],max:[1,1,1]}
  const scene={boxes:[box]}
  const capture=createLampMaps({points:[{shadow:0},{position:origin,shadow:1}]})
  const first=capture(scene)
  assert.equal(first.length,2)
  assert.equal(first[0],null)
  assert.equal(first[1].radius,4)
  assert.equal(depth(first[1],0),.5)
  box.min[0]=.75
  const next=capture(scene)
  assert.notEqual(next[1],first[1])
  assert.equal(depth(next[1],0),.75)
  assert.equal(next,capture(scene))
})

test('mixed fixed and anchored lamps resolve only on publication and keep the fixed slot',async()=>{
  const {createWorld}=await import('../../engine/game/world.js')
  const {dispatch}=await import('../../engine/game/commands.js')
  const {revise}=await import('../../engine/game/map-check.js')
  const wall={id:'wall',center:[0,1.5,-4],dimensions:[5,3,.2],opening:{width:1,height:2}}
  const sign={id:'sign',solid:false,center:[.5,1.5,-3.8],dimensions:[.1,1,.05],
    attach:{to:'wall',anchor:'openingMax'},lamp:{offset:[0,0,.4],shadow:1}}
  const fixed=source([20,1,-1],4)
  const scene={lighting:{points:[fixed]},elements:[wall,sign]}
  const w=createWorld(scene),bake=createLampMaps(scene.lighting,{live:true})
  const tick=()=>bake(w.map,w.lighting)
  const original=tick(),oldLighting=w.lighting
  assert.equal(w.lighting.points[0],fixed)
  assert.equal(w.lighting.points[1].position[0],.5)
  const changes=[{id:'wall',set:{opening:{width:3}}}]
  const preview=dispatch(w,{op:'preview',expectedVersion:0,changes})
  assert.deepEqual(preview.proposedLamps,revise({scene,changes,preview:true}).proposedLamps)
  assert.equal(preview.proposedLamps[0].position[0],1.5)
  assert.equal(w.lighting,oldLighting)
  assert.equal(tick(),original)
  const added=[{id:'wall',set:{lamp:{shadow:.2}}}]
  assert.throws(()=>revise({scene,changes:added}),/too many lamps/)
  assert.throws(()=>w.editElements(added,0),/too many lamps/)
  assert.equal(tick(),original)
  const moved=dispatch(w,{op:'edit',expectedVersion:0,changes})
  assert.deepEqual(moved.lamps,revise({scene,changes}).lamps)
  const next=tick()
  assert.equal(next[0],original[0])
  assert.notEqual(next[1],original[1])
  assert.equal(next[1].data,original[1].data)
  assert.equal(next[1].position[0],1.5)
  w.editElements([{id:'sign',set:{lamp:{color:[1,0,0]}}}],1)
  assert.equal(tick(),next)
  assert.deepEqual(w.lighting.points[1].color,[1,0,0])
  w.editElements([{id:'sign',set:{lamp:null}}],2)
  assert.equal(w.lighting,scene.lighting)
  assert.deepEqual(tick(),[original[0],null])
  w.restoreElements('undo',3)
  assert.equal(tick()[1],next[1])
  w.restoreElements('redo',4)
  assert.equal(w.lighting,scene.lighting)
  assert.equal(w.clock.tick,0)
})
