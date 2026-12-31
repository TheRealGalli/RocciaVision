import {createContactMap,validateContactMap} from './contact-map.js'
import {createFrameTimings} from './timing.js'
import {createLampMaps} from './lamp.js'
import {createSunMap} from './sun.js'
// Optional browser adapter. Programmatic hosts may supply already decoded rows
// and subscribe to all events, including those between two displayed frames.
import {metricRows,METRIC_KEY} from './map.js'
import {createWorld} from './world.js'
import {createRenderer} from './draw.js'
import {createInput} from './input.js'
import {createBudget} from './clock.js'
import {createPickFrames} from './pick.js'

export async function createSession(canvas, config, load, {onFrame,onError}={}){
  // An empty scene costs no metric buffer. Check headroom on preview,
  // then upload once, just before publishing the first live insertion.
  const maxBytes=48*1024*1024,points=config.elementPoints??32768
  let metricReady=false,loadedBytes=0
  function ensureMetric(preview){
    if(metricReady)return
    if(loadedBytes+points*48>maxBytes)throw RangeError('RVP memory budget')
    if(!preview){
      renderer.register(METRIC_KEY,metricRows(points,config.elementGrain))
      metricReady=true
    }
  }
  const world=createWorld(config,{ensureMetric,deferRigs:true,mapStart:config.liveControl?config.liveStart:undefined})
  const sun=createSunMap(config.shadows,config.lighting)
  const lamps=createLampMaps(config.lighting,{live:true})
  // No contact field allocation for a 2D session, a disabled effect,
  // or an architecture-only scene without any candidate casters.
  const settings=validateContactMap(config.contactShadows)
  const contact=settings&&settings.strength!==0&&world.player.motor.dimension===3&&
    world.actors.some(a=>a!==world.player&&a.visual.key&&a.spec.castContact!==false)
    ?createContactMap(settings):null
  const budget=createBudget(config.budget)
  const timings=config.timings===true?createFrameTimings():null
  const views=config.liveControl?createPickFrames(world.actors):null
  let previousActive=null
  const gpu=navigator.gpu
  const adapter=await gpu?.requestAdapter()
  if(!adapter)throw Error('WebGPU non disponibile')
  const device=await adapter.requestDevice()
  let renderer,input,frameId,context,stopped=false,pending=0,previous=null,skipped=0,elapsed=0
  function destroy(){
    if(stopped)return
    stopped=true
    cancelAnimationFrame(frameId)
    document.removeEventListener('visibilitychange',suspend)
    input?.destroy()
    renderer?.destroy()
    context?.unconfigure()
    device.destroy()
  }
  function fail(error){
    if(stopped)return
    destroy()
    if(onError)onError(error)
    else console.error(error)
  }
  function suspend(){
    previous=previousActive=null
    input?.reset()
    world.clock.suspend(config.poseInterpolation===true)
  }
  try{
    const format=gpu.getPreferredCanvasFormat()
    context=canvas.getContext('webgpu')
    context.configure({device,format,alphaMode:'opaque'})
    renderer=await createRenderer({device,format,pointBudget:budget.points,maxBytes})
    if(world.map.elements.length)ensureMetric(false)
    for(const key of config.models??[])loadedBytes+=renderer.register(key,await load(key)).bytes
    const {player}=world
    input=createInput(canvas,{yaw:player.yaw,pitch:player.pitch,...config.input,dimension:config.dimension??3})
    const maxPixels=config.maxPixels??1280*720
    if(!Number.isSafeInteger(maxPixels)||maxPixels<4096||maxPixels>8294400)throw RangeError('maxPixels')
    let drawnVersion=-1
    const controls={}
    const read=dt=>input.sample(dt,controls)
    let completedVersion=-1,frames=0,lastStats
    function report(profile=false){
      return {completedVersion,frames,skipped,modelBytes:lastStats?.modelBytes??0,
        width:lastStats?.width??0,height:lastStats?.height??0,scale:lastStats?.scale??1,
        pointBudget:lastStats?.pointBudget??budget.points,resizes:lastStats?.resizes??0,
        visible:lastStats?.visible??0,culled:lastStats?.culled??0,
        inlineExtents:lastStats?.inlineExtents??0,joints:lastStats?.joints??0,uploadedBytes:lastStats?.uploadedBytes??0,
        requestedPoints:lastStats?.requested??0,droppedInstances:lastStats?.dropped??0,
        points:lastStats?.points??0,submittedPoints:lastStats?.submittedPoints??0,drawCalls:lastStats?.drawCalls??0,active:input.active&&!document.hidden,
        contactCasters:lastStats?.contactCasters??0,contactBytes:lastStats?.contactBytes??0,
        contactUploadedBytes:lastStats?.contactUploadedBytes??0,
        lampMaps:lastStats?.lampMaps??0,lampBytes:lastStats?.lampBytes??0,lampUploadedBytes:lastStats?.lampUploadedBytes??0,
        partImpacts:lastStats?.partImpacts??0,droppedPartImpacts:lastStats?.droppedPartImpacts??0,
        timings:profile?timings?.report():undefined}
    }
    function draw(now){
      if(stopped)return
      try{
        const delta=previous===null?0:Math.max(0,now-previous)
        previous=now
        const active=input.active&&!document.hidden
        const measured=active&&timings!==null
        if(!active)previousActive=null
        const start=measured?performance.now():0
        if(active){
          world.advance(delta/1000,read)
          if(!world.clock.steps)input.captureButtons()
        }
        else world.events.length=0
        const simulated=measured?performance.now():0
        if(pending>=2){
          skipped++
          if(active)budget.sample(delta,true)
          if(active)onFrame?.({world,active,stats:null,skipped,delta})
        }else if(active||!elapsed||elapsed>=500||drawnVersion!==world.map.version){
          if(active&&delta)budget.sample(delta)
          const w=canvas.clientWidth||1,h=canvas.clientHeight||1
          const factor=budget.scale*Math.min(devicePixelRatio,Math.sqrt(maxPixels/(w*h)),device.limits.maxTextureDimension2D/Math.max(w,h))
          const width=Math.max(1,Math.floor(w*factor)),height=Math.max(1,Math.floor(h*factor))
          if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
          world.frame()
          const lighting=world.lighting
          const pickView=views?.begin(world.map,world.clock.tick,world.clock.alpha,width,height)
          const stats=renderer.draw(context.getCurrentTexture().createView(),width,height,
            world.camera,world.instances,{pointBudget:budget.points,pointScale:budget.scale,lighting,sky:config.sky,pickView,
              shadows:sun?.(world.map),lampMaps:lamps(world.map,lighting),contactMap:contact?.(world)})
          stats.width=width;stats.height=height;stats.scale=budget.scale
          stats.pointBudget=budget.points;stats.resizes=budget.resizes
          const submitted=measured?performance.now():0
          // Measure the gap between actual submissions, including backpressure.
          const interval=measured&&previousActive!==null?now-previousActive:0
          if(measured)previousActive=now
          drawnVersion=world.map.version
          pending++
          const version=drawnVersion
          device.queue.onSubmittedWorkDone().then(()=>{
            pending--;frames++;lastStats=stats;completedVersion=version
            if(pickView)views.complete(pickView)
            if(interval>0)timings.record(interval,simulated-start,submitted-simulated,performance.now()-submitted)
          },fail)
          onFrame?.({world,active,stats,skipped,delta})
          elapsed=1
        }
        elapsed+=delta
        frameId=requestAnimationFrame(draw)
      }catch(error){fail(error)}
    }
    device.addEventListener('uncapturederror',e=>fail(e.error))
    device.lost.then(info=>fail(Error('WebGPU: '+info.message)))
    document.addEventListener('visibilitychange',suspend)
    frameId=requestAnimationFrame(draw)
    function pick(request){
      const start=timings?performance.now():0
      const result=views.read(world.map,request)
      if(timings)result.queryMs=performance.now()-start
      return result
    }
    return {world,renderer,input,budget,report,destroy,
      ...(views?{pick}:{})}
  }catch(error){destroy();throw error}
}
