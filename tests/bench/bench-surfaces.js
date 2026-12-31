// Three interleaved runs on the same trajectory, using the in-memory probe.
// Each sample includes two simulation ticks and waits for GPU completion.
import {withHeavyJob} from '../../engine/heavy.js'
import {chip,closeChip} from '../../engine/video.js'
import {loadProbe} from '../../engine/game/probe.js'
import {createWorld} from '../../engine/game/world.js'
import {metricRows,METRIC_KEY} from '../../engine/game/map.js'
import {createRenderer} from '../../engine/game/draw.js'
import {createContactMap} from '../../engine/game/contact-map.js'
import {createLampMaps} from '../../engine/game/lamp.js'
import {createSunMap} from '../../engine/game/sun.js'
import {distribution} from '../../engine/game/clock.js'

await withHeavyJob('probe surfaces',async()=>{
  const {config,models}=await loadProbe()
  const {sky}=config
  const {dev:device,errors}=await chip()
  const pointScale=process.argv.includes('--low-res')?.75:1
  const width=1280*pointScale,height=720*pointScale,format='bgra8unorm'
  let target,draw
  try{
    target=device.createTexture({size:[width,height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT})
    const view=target.createView()
    draw=await createRenderer({device,format})
    for(const [key,rows] of models)draw.register(key,rows)
    draw.register(METRIC_KEY,metricRows(config.elementPoints,config.elementGrain))
    const compare=process.argv.includes('--lamps')
    const pairs=process.argv.includes('--pairs')
    const contact=process.argv.includes('--contact')
    const frustum=process.argv.includes('--frustum')
    const extent=process.argv.includes('--extent')
    const scenarios=[
      {pointBudget:config.budget.max,shadow:true,local:true},
      {pointBudget:config.budget.max,shadow:compare||pairs||contact||frustum||extent,local:pairs||!compare,facePairs:!pairs,noContact:contact,metricFrustum:!frustum,metricExtent:!extent},
      {pointBudget:config.budget.min,shadow:true,local:true}
    ].map(s=>({...s,world:createWorld(config),bake:s.noContact?null:createContactMap(config.contactShadows),time:[],cpu:[],stats:[],prepare:[]}))
    const {lighting}=scenarios[0].world
    const baseLight={...lighting,points:lighting.points.map(p=>({...p,shadow:0}))}
    const bake=createSunMap(config.shadows,lighting)
    const start=performance.now(),shadows=bake(scenarios[0].world.map)
    const bakeMs=performance.now()-start
    const lamps=createLampMaps(lighting)
    const begin=performance.now(),lampMaps=lamps(scenarios[0].world.map)
    const lampMs=performance.now()-begin
    const input=(_dt,tick)=>({yaw:0,z:tick>60&&tick<200?1:0,fire:tick===225})
    for(let i=0;i<150;i++){
      for(let j=0;j<3;j++){
        const s=scenarios[(i+j)%3]
        const t=performance.now()
        s.world.advance(1/60,input).frame()
        const ready=performance.now(),contactMap=s.bake?.(s.world),baked=performance.now()
        const frame=draw.draw(view,width,height,s.world.camera,s.world.instances,
          {pointScale,lighting:s.local?lighting:baseLight,sky,pointBudget:s.pointBudget,facePairs:s.facePairs,metricFrustum:s.metricFrustum,contactMap,
            metricExtent:s.metricExtent,shadows:s.shadow?shadows:undefined,lampMaps:s.local?lampMaps:undefined})
        if(i>0&&frame.lampUploadedBytes)throw Error('repeated static lamp upload')
        const sent=performance.now()
        await device.queue.onSubmittedWorkDone()
        const end=performance.now()
        if(errors.length)throw Error(errors.join('\n'))
        if(i>=30){
          s.prepare.push(baked-ready)
          s.stats.push(frame)
          s.time.push(end-t)
          s.cpu.push(sent-t)
        }
      }
    }
    const report=scenarios.map(({time,cpu,stats,pointBudget,shadow,local,facePairs=true,metricFrustum=true,world,prepare,bake})=>({
      pointBudget,shadow,local,facePairs,metricFrustum,visible:distribution(stats.map(s=>s.visible)),submitted:distribution(stats.map(s=>s.submittedPoints)),health:world.actors[1].health,modelBytes:stats[0].modelBytes,
      contact:!!bake,contactMs:distribution(prepare),contactUpload:distribution(stats.map(s=>s.contactUploadedBytes)),
      inlineExtents:distribution(stats.map(s=>s.inlineExtents)),joints:distribution(stats.map(s=>s.joints)),
      instanceBytes:distribution(stats.map(s=>s.visible*128+(s.joints+s.partImpacts)*64)),
      frameMs:distribution(time),over16_67:time.filter(t=>t>16.67).length,
      cpuToSubmitMs:distribution(cpu),points:distribution(stats.map(s=>s.points)),calls:distribution(stats.map(s=>s.drawCalls))
    }))
    console.log(JSON.stringify({width,height,bakeMs,lampMs,lampBytes:scenarios[0].stats[0].lampBytes,shadowBytes:shadows.data.byteLength,report}))
  }finally{target?.destroy();draw?.destroy();closeChip()}
})
