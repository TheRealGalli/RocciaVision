// A fixed cloud with two separated fins. Hide the lamp and measure the
// receiver itself. Reversing the bed position must exchange the hot side.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const W=288,H=320,count=8192
const env={...envOf('.'),build:{async cloud(){
  const a=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    const x=(i>=4096?230:-230)+(i%64-31.5)*2.6,y=4*(Math.floor(i/64)%64)-99
    a.set([x,y,0,1,0,0,1,0,.24,.44,.77,0],i*12)
  }
  return a
}}}
const measure=(a,b)=>{
 const sides=[0,0]
 for(let i=0;i<a.length;i+=4){
   const side=+((i>>2)%W>=W/2)
   for(let c=0;c<3;c++)sides[side]+=Math.abs(a[i+c]-b[i+c])
 }
 return sides
}
async function scan(x,intensity,phaseChange=false,join){
  const model={name:'model',share:.71,set:{scene:'two',count,dust:0,spin:0,coating:'macro',
    heat:1,frost:+phaseChange,heatSource:{flame:true,inertia:.16,phaseChange}}}
  const fire={name:'flame',share:.29,set:{x,floorY:-144,width:322,height:430,intensity,wind:0,light:0}}
  const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:30,duration:4,hold:0,
    acts:[{world:[model,fire],camera:{tilt:0,turn:0,distance:1590,lens:1370},light:{glow:0,whiteGlow:0}}]}
  if(join){
    model.set.heatSource.clock=join
    fire.set.phase='T'
    const next=structuredClone(doc.acts[0])
    next.from=2
    next.travel={cut:true}
    doc.acts.push(next)
  }
  const v=await openStage(doc,env)
  try{
    const frames=[]
    for(const t of [.09,.82,1.4,2.5,3.8,.82])frames.push(Buffer.from(await v.pixels(t)))
    assert(frames.pop().equals(frames[1]))
    return frames
  }finally{await v.free()}
}

try{
 const {errors}=await chip()
 const profile='1-smooth(.26,.32,p)'
 const ambient=await scan(-230,0)
 const left=await scan(-230,profile),right=await scan(230,profile)
 const a=left.map((frame,i)=>measure(frame,ambient[i]))
 const b=right.map((frame,i)=>measure(frame,ambient[i]))
 assert(a[1][0]>1000&&b[1][1]>1000)
 assert(a.every(([l,r])=>!r)&&b.every(([l,r])=>!l))
 assert(a[0][0]<a[1][0]&&a[2][0]<a[1][0]&&a[3][0]<a[2][0])
 const frozen=await scan(230,0,true),melt=await scan(230,profile,true)
 const after=measure(frozen[4],melt[4])
 assert(!after[0]&&after[1]>500,'phase change must persist only on the heated side')
 const chain=await scan(230,1,true,'sequence')
 const local=await scan(230,1,true,'shot')
 const uninterrupted=await scan(230,1,true)
 for(let i=0;i<chain.length;i++){
   assert(chain[i].equals(uninterrupted[i]),'heat changed across a camera cut at sample '+i)
   if(i<3)assert(chain[i].equals(local[i]))
 }
 assert(measure(chain[3],local[3])[1]>0,'local restart must differ')
 assert.deepEqual(errors,[])
 console.log('GPU flame, finite response, cooling and lasting thaw OK',a,b,after)
}finally{closeChip()}
