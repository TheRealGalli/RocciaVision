// Synthetic parallel decks. The two surfaces share their horizontal footprint.
// Light from the drops can be disabled independently of their collision mask.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const count=64*64*2
const env={...envOf('.'),build:{async cloud(){
  const a=new Float32Array(count*12)
  for(let i=0;i<count;i++){
    const x=(i%64-31.5)*7,z=((i>>6)%64-31.5)*4
    a.set([x,i>=4096?155:-155,z,1,0,1,0,0,.26,.56,.78,0],i*12)
  }
  return a
}}}
const shot=(from,resolution,{wet=1,ice=false,coat=true,roofRadius=0,light=0,swap=false,x=0,sphereRadius=0}={})=>{
  const model={name:'model',share:.62,set:{scene:'plates',size:900,x,count,wet,...(ice?{frost:1,...(ice===true?{}:{snowSettle:ice})}:{}),coating:'macro',spin:0,dust:0}}
  const rain={name:'rain',share:.38,set:{wind:0,windZ:0,width:900,depth:900,light,roofRadius,sphereRadius,
    ...(resolution?{relief:{resolution,radius:14,coat}}:{})}}
  return {from,world:swap?[rain,model]:[model,rain],camera:{tilt:22,turn:0,distance:1650,lens:1450},
    light:{glow:0,whiteGlow:0},travel:from===2?{seconds:.8}:{cut:true}}
}
const doc=acts=>({size:[288,320],fps:30,hold:0,duration:Math.max(4,acts.length*2),pointOrder:'balanced',acts})
async function plate(opt,resolution=128){
  const v=await openStage(doc([shot(0,resolution,opt)]),env)
  try{return Buffer.from(await v.pixels(1.25))}finally{await v.free()}
}
const delta=(a,b)=>a.reduce((s,c,i)=>s+Math.abs(c-b[i]),0)
async function replay(modelThreshold){
  const acts=[shot(0,128,{light:1}),shot(2,64,{light:1,ice:{},swap:true,x:101,roofRadius:121}),
    shot(4,0,{light:1,sphereRadius:160}),shot(6,96,{light:1,coat:false})]
  const v=await openStage(doc(acts),{...env,modelThreshold})
  const frames=[]
  try{
    assert.equal(v.modelMemory.stream,modelThreshold===1)
    for(const t of [1,2,2.1,2.9,4.2,6.1,7.4,1,2]){
      const image=Buffer.from(await v.pixels(t)),s=v.sheet(t)
      const verify=(model,rain,n)=>{
        const rows=n*n+5
        assert.equal(s[rain][3],rows)
        assert.equal(s[rain][2],s[model][2]+s[model][3]-rows)
        assert(s[rain][2]>s[model][2])
      }
      if(t<2.4){verify(34,44,128);assert.equal(s[31][3],-44)}
      if(t>=2&&t<=2.1){verify(74,64,64);assert.equal(s[33][3],-64)}
      if(t===2.9){verify(44,34,64);assert.equal(s[31][3],-34)}
      if(t===4.2){assert.equal(s[44][3],0);assert(s[31][3]>=0)}
      if(t>=6){verify(34,44,96);assert(s[31][3]>=0)}
      frames.push(image)
    }
    assert(frames[0].equals(frames.at(-2)))
    assert(frames[1].equals(frames.at(-1)))
    return frames
  }finally{await v.free()}
}

try{
  const {errors}=await chip()
  const dry=await plate({wet:0}),covered=await plate({roofRadius:500})
  const both=await plate({coat:false}),upper=await plate({})
  const exposed=delta(upper,dry),shielded=delta(both,upper)
  assert(dry.equals(covered),'the whole object must be sheltered')
  assert(exposed>500&&shielded>500,'both deck surfaces should respond independently')
  // Only the upper half changes under exposure. The bottom stays dry.
  const half=Math.floor(dry.length/2)
  const top=(a,b)=>delta(a.subarray(0,half),b)
  const ratio=top(upper,dry)/exposed,other=top(both,upper)/shielded
  assert(Math.abs(ratio-other)>.9,'changes should be on opposite halves '+ratio+' '+other)
  const direct=await plate({light:1,wet:0}),flat=await plate({light:1,wet:0},0)
  assert(delta(direct,dry)>500&&delta(direct,flat)>500)
  const frost=ice=>plate({wet:0,ice})
  const snowfall=await frost({}),all=await frost(true),sheltered=await frost({roof:{radius:500,y:370}})
  assert(sheltered.equals(dry),'an overhead cover keeps the model free of frost')
  assert(delta(snowfall,dry)>500&&delta(snowfall,all)>500)
  assert.equal(+(top(snowfall,dry)/delta(snowfall,dry)>.9),+(ratio>.9),'same exposed upper surface')
  assert(Math.abs(top(all,snowfall)/delta(all,snowfall)-other)<.1)
  const resident=await replay(Infinity),stream=await replay(1)
  assert(resident.every((image,i)=>image.equals(stream[i])))
  assert.deepEqual(errors,[])
  console.log('GPU rain mask, roof, changes of layer order, crossfade and seek OK',exposed,shielded)
}finally{closeChip()}
