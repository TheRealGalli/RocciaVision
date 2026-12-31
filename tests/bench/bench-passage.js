// Test six aligned bodies in pairs at a metric doorway, 9 s at 120 Hz.
// The front pair starts out of sight in the narrowest near cases.
import {createWorld} from '../../engine/game/world.js'
function crossing(axis,sign,speed,width,near,edit){
 const xyz=(x,z)=>axis==='x'?[x,0,z*sign]:[z*sign,0,x]
 const w=createWorld({
  bodyContacts:true,boxes:[{min:[-100,-1,-100],max:[100,0,100]}],
  elements:[{id:'door',center:[0,1.5,0],dimensions:axis==='x'?[40,3,.2]:[.2,3,40],
   opening:{width,height:2.2,axis}}],
  player:{position:xyz(0,-6),health:1e6},
  actors:Array.from({length:6},(_,i)=>({
   position:xyz((i%2-.5)*.8,(near?.45:3)+Math.floor(i/2)*.94),motor:{maxSpeed:speed},
   ai:{cooperate:true,style:'pressure',spacing:1.6,memory:5}
  }))
 })
 const group=w.actors.slice(1)
 for(let tick=1;tick<=1080;tick++){
  if(edit&&tick===4)w.editElements([{id:'door',set:{opening:{offset:.2,width:width+.1}}}],0)
  w.advance(1/120)
  let passed=0
  for(const a of group){
   if(a.input.fire&&!a.input.visible)throw Error('fire without sight')
   if(a.center[axis==='x'?2:0]*sign<-.42)passed++
   for(const b of w.actors){
    if(a===b)break
    if(Math.abs(a.center[0]-b.center[0])<.64-1e-8&&Math.abs(a.center[2]-b.center[2])<.64-1e-8&&
       Math.abs(a.center[1]-b.center[1])<1.8-1e-8)throw Error('body overlap')
   }
  }
  if(passed===group.length)return {tick,limited:w.contacts.limited}
 }
 throw Error('crossing timeout')
}
let total=0,bad=0,slowest=0,limited=0
for(const axis of ['x','z'])for(const sign of [-1,1])for(const speed of [3,8,16,24])
 for(const width of [.64,.7,.84,1,1.3,1.6])for(const near of [true,false])for(const edit of [false,true]){
  total++
  try{
   const result=crossing(axis,sign,speed,width,near,edit)
   slowest=Math.max(slowest,result.tick)
   limited+=result.limited
  }catch(e){
   if(++bad<=5)console.error({axis,sign,speed,width,near,edit,error:e.message})
  }
 }
console.log({bad,total,slowest,limited})
if(bad)process.exitCode=1
