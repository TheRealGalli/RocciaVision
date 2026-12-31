import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const parts=[
 {name:'cap',part:7,at:[0,20,0],height:2,radius:2},
 {name:'pin',part:41,at:[-12,0,3],height:4,radius:1},
 {name:'tab',part:13,at:[0,-20,0],height:2,radius:2}
]
const steps=[
 {parts:['cap'],axis:'y',travel:5},
 {parts:['pin'],axis:'x',travel:30},
 {parts:['tab'],axis:'y',travel:-8}
]
const sleeve=[{name:'sleeve',part:3,at:[0,0,0],height:8,radius:9,innerRadius:6}]
const stops=[
 {name:'left',part:4,at:[-5,0,3],height:6,radius:1},
 {name:'right',part:5,at:[7,0,3],height:6,radius:2}
]

function crossing(plan,slot,obstacle,windows,blocked){
 const stage=plan.steps[slot]
 assert.equal(stage.index,1)
 for(const path of [plan.path,stage.path]){
  assert.equal(path.status,'interference')
  assert.equal(path.blocked,blocked)
  assert.equal(path.unresolved,0)
  const hit=path.first
  assert.equal(hit.step,slot)
  assert.deepEqual([hit.a,hit.b].sort(),['pin',obstacle].sort())
  near(hit.enter,windows[0][0])
  near(hit.exit,windows[0][1])
  if(windows.length>1){
   assert.equal(hit.intervals.length,windows.length)
   windows.forEach(([lo,hi],i)=>{
    near(hit.intervals[i][0],lo)
    near(hit.intervals[i][1],hi)
   })
  }
 }
}

function run(obstacles,order){
 const design={unit:'mm',tolerance:0,parts:[...parts,...obstacles]}
 const args={design,explode:{steps,order},detail:'full'}
 const saved=structuredClone(args)
 const out=design3d(args)
 const back=design3d({...args,explode:{steps,order,assemble:true}})
 assert.deepEqual(args,saved)
 assert.deepEqual(back.source,out.source)
 const plan=back.explode
 assert.equal(plan.assemble,true)
 const reverse=order.slice().reverse()
 assert.deepEqual(plan.assemblyOrder,reverse)
 assert.deepEqual(plan.steps.map(s=>s.index),reverse)
 const start=[[0,25,0],[18,0,3],[0,-28,0]]
 for(const [slot,s] of plan.steps.entries()){
  const i=s.index,part=parts[i]
  near(s.from,slot/3)
  near(s.to,(slot+1)/3)
  assert.deepEqual(s.parts,[part.name])
  assert.deepEqual(s.ids,[part.part])
  assert.deepEqual(s.centers,[{start:start[i],end:part.at}])
  part.at.forEach((v,k)=>near(s.shift[k],v-start[i][k]))
 }
 return [out.explode,plan]
}

// A pin of radius 1 at z=3 crosses both walls when 5 < hypot(x,3) < 10.
// Outbound x = -12 + 90p. On return the pin moves in the last third,
// x = 18 - 90(p-2/3). The positive-X wall now comes first.
const h=Math.sqrt(91)
const [out,back]=run(sleeve,[1,2,0])
crossing(out,0,'sleeve',[[(12-h)/90,8/90],[16/90,(12+h)/90]],1)
crossing(back,2,'sleeve',[[(78-h)/90,74/90],[82/90,(78+h)/90]],1)

// Separate obstacles block x in (-7,-3) and (4,10). Reversing just
// the old first window would incorrectly report the left stop again.
const [away,home]=run(stops,[0,2,1])
crossing(away,2,'left',[[65/90,69/90]],2)
crossing(home,0,'right',[[8/90,14/90]],2)
