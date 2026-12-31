// Compare the full simulation and RVP rendering on one machine. All test state
// is transient. No browser, encoder, audio output, swapchain, or file writes.
import {withHeavyJob} from '../../engine/heavy.js'
import {readParticles,packHeader} from '../../engine/particle-pack.js'
import {chip,closeChip} from '../../engine/video.js'
import {createWorld} from '../../engine/game/world.js'
import {createRenderer} from '../../engine/game/draw.js'
import {distribution} from '../../engine/game/clock.js'

const [file,quantity='16',budget='250000',resolution='720']=process.argv.slice(2)
const count=+quantity,pointBudget=+budget,height=+resolution
const width=Math.round(height*16/9)
if(!file?.endsWith('.rvp')||![count,pointBudget,height].every(Number.isSafeInteger)||
  height<256||height>1440||count<1||count>128||pointBudget<1000||pointBudget>1000000)
  throw Error('node tests/bench/bench-world.js model.rvp [actors=16 budget=250000 height=720]')
const source=readParticles(file,Math.min(32768,packHeader(file).count))
const part=source[11],warmup=60,samples=300
const anchor=[0,0,0]
let n=0
for(let i=0;i<source.length;i+=12)if(source[i+11]===part){
  for(let k=0;k<3;k++)anchor[k]+=source[i+k]
  n++
}
for(let k=0;k<3;k++)anchor[k]/=n
const actors=Array.from({length:count},(_,i)=>({
  key:'cloud',scale:.002,health:1e6,
  position:[(i%8-3.5)*2,0,-9-Math.floor(i/8)*2],
  motion:[{name:'a',firstPart:part,pivot:anchor}],
  poses:[{signal:'kick',pose:{a:{rotate:[0,0,20]}}},{signal:'charge',additive:true,pose:{a:{shift:[0,60,0]}}}],
  ai:{style:['pressure','kite','orbit'][i%3],reaction:(i%11)*.03,telegraph:.2,turnRate:12},
  weapon:{interval:.06},shot:{speed:22},radius:.6,
  parts:[{id:part,anchor,radius:300}]
}))
const w=createWorld({actors,boxes:[{min:[-100,-1,-100],max:[100,0,100]}],
  player:{health:1e6,weapon:{interval:.05},shot:{speed:60,radius:.1}},
  music:{bpm:120,timing:{hits:{kick:Array.from({length:20},(_,i)=>i/2)}}}})
const control=(_dt,tick)=>({yaw:.25*Math.sin(tick/75),pitch:-.07,x:.35*Math.sin(tick/40),fire:true})
await withHeavyJob('game integrated benchmark',async()=>{
  const {dev:device,errors}=await chip()
  const format='bgra8unorm'
  let target,draw
  try{
    draw=await createRenderer({device,format,pointBudget})
    draw.register('cloud',source)
    target=device.createTexture({size:[width,height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT})
    const view=target.createView(),cpu=[],total=[],visible=[],points=[],calls=[]
    let hits=0,shots=0,active=0
    for(let i=0;i<samples+warmup;i++){
      const start=performance.now()
      w.advance(1/60,control).frame()
      const sim=performance.now()
      const stats=draw.draw(view,width,height,w.camera,w.instances)
      await device.queue.onSubmittedWorkDone()
      const end=performance.now()
      if(errors.length)throw Error(errors.join('\n'))
      if(i<warmup)continue
      for(const e of w.events){if(e.type==='fire')shots++;if(e.type==='hit')hits++}
      active=Math.max(active,w.combat.count)
      cpu.push(sim-start);total.push(end-start);visible.push(stats.visible);points.push(stats.points);calls.push(stats.drawCalls)
    }
    const range=a=>[Math.min(...a),Math.max(...a)]
    if(!shots||!hits||!Math.max(...points))throw Error('Insufficient activity for this point source')
    console.log(JSON.stringify({size:[width,height],actors:count,pointBudget,warmup,samples,shots,hits,peakActiveShots:active,
      visible:range(visible),points:range(points),drawCalls:range(calls),twoSimulationStepsMs:distribution(cpu),
      offscreenFrameMs:distribution(total),over16_67:total.filter(v=>v>1000/60).length},null,2))
  }finally{target?.destroy();draw?.destroy();closeChip()}
})
