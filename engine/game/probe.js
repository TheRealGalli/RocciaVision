// Local integration fixture. All surfaces and joints are generated in memory.
// Importing this module never starts a server or opens an application.
import {pathToFileURL} from 'node:url'
import {spawn} from 'node:child_process'
import {serveGame,resolveHitRegions} from './host.js'
import {loadClouds} from './clouds.js'
import {stdinCommands} from './channel.js'

function instrument(){
  const strokes=[],motion=[],parts=[],cycle={},impact={}
  const amber='#ff580f',hot='#ffed87',ice='#6fedff',dark='#132d42'
  function ring(radius,z,width,color,part=0){
    strokes.push({ellipse:{center:[0,0,z],radii:[radius,radius]},part,color,width})
  }
  for(const [r,z,w,c] of [[22,65,41,hot],[63,45,43,amber],[100,39,12,hot],
      [116,19,10,dark],[155,0,10,amber],[162,-16,4,hot],[332,-56,4,ice]])ring(r,z,w,c)
  motion.push({name:'hub',firstPart:0,lastPart:0})
  parts.push({id:0,sphereCount:24})
  impact.hub={scale:.78,shift:[0,0,-46]}
  for(let i=0;i<6;i++){
    const angle=i*Math.PI/3,part=i+1,name='rib'+part
    const c=Math.cos(angle),s=Math.sin(angle)
    const v=(x,y,z)=>[x*c-y*s,x*s+y*c,z]
    const anchor=v(260,0,0)
    const path=(points,color,width,closed=false,extrude)=>strokes.push({
      part,color,width,closed,points:points.map(p=>v(...p)),...(extrude?{extrude}:{})})
    path([[186,-32,0],[290,-92,0],[404,-48,0],[331,45,0],[212,68,0]],dark,26,true,
      {by:[0,0,-78],sections:4,ribs:7,twist:12})
    path([[190,-30,18],[290,-92,18],[403,-48,18],[331,45,18],[212,68,18]],ice,8,true)
    path([[220,-23,20],[290,-66,20],[354,-41,20],[314,14,20],[235,39,20]],amber,22,true)
    path([[245,-5,28],[303,-28,28]],hot,14)
    path([[346,58,-32],[415,-26,-32]],hot,7)
    motion.push({name,firstPart:part,lastPart:part,pivot:anchor})
    parts.push({id:part,anchor,sphereCount:12,health:25})
    cycle[name]={shift:v(22,0,0),rotate:[0,0,15]}
    impact[name]={shift:v(94,0,-48),rotate:[0,0,-29]}
  }
  return {
    model:{count:16384,source:{strokes,coverParts:true}},
    actor:{key:'instrument',position:[0,0,-9],motor:{height:3.168,radius:.9},scale:.00235,
      size:2.6,emission:.86,health:100,fitParts:parts,partFractures:true,motion,
      poses:[{driver:'cycle',period:3.5,pose:cycle},{driver:'impact',duration:.74,additive:true,pose:impact},
        {driver:'contact',duration:.48,additive:true,pose:{hub:{rotate:[0,0,45],scale:1.18}}}],
      fractureMetres:{radius:.41,impulse:2.4,gravity:6.5,groundY:0,cell:.044,burn:.5,duration:.65}}
  }
}

export function probeConfig(){
  const {model,actor}=instrument()
  const elements=[]
  const box=(id,center,dimensions,tint,extra)=>elements.push({id,center,dimensions,tint,coverage:1.04,...extra})
  const ink=[.078,.117,.15],steel=[.18,.27,.325],stone=[.45,.49,.5],pale=[.77,.68,.55]
  const gold=[1,.39,.065],blue=[.12,.78,1]
  const strip=(id,center,dimensions,tint,power,attach,lamp)=>box(id,center,dimensions,tint,{solid:false,emission:power,attach,...(lamp?{lamp}:{})})
  const lintel={to:'threshold',anchor:'openingTop'}
  // Continuous runway. Only the single metric wall determines the passage.
  box('floor',[0,-.16,-5],[18,.32,20],ink)
  box('threshold',[0,2.25,-4.4],[9,4.5,.4],steel,{opening:{width:4.6,height:3.55}})
  box('roof',[0,4.65,.4],[9,.3,9.6],ink)
  box('rear',[0,2.25,4.7],[9,4.5,.35],steel)
  box('parapet',[0,.56,-14.75],[18,1.12,.35],steel)
  box('sill',[0,1.14,-14.75],[18,.055,.38],pale)
  strip('trace',[0,.83,-14.56],[17.6,.025,.02],gold,.88)
  box('crown',[0,4.05,-4],[5.3,.52,.45],ink,{solid:false,attach:lintel})
  for(let i=0;i<5;i++)strip('tick'+i,[(i-2)*.14,4.05,-3.76],[.065,i===2?.22:.11,.035],gold,1.5,{to:'crown'})
  for(let i=0;i<11;i++)box('joint'+i,[(i-5)*1.58,.5,-14.53],[.065,1,.08],ink,{solid:false})
  for(const k of [-1,1]){
    const id=k>0?'r':'l'
    const jamb={to:'threshold',anchor:k>0?'openingMax':'openingMin'}
    box(id+'-wall',[k*4.4,2.25,0],[.4,4.5,9],ink)
    box(id+'-edge',[k*8.8,.58,-9.6],[.4,1.16,10.8],steel)
    box(id+'-rail',[k*1.35,.012,-5],[.12,.024,19],steel)
    strip(id+'-guide',[k*1.35,.027,-5],[.034,.004,19],blue,.9,{to:id+'-rail'})
    box(id+'-base',[k*3.47,.35,-3.85],[2,.7,.7],ink,{attach:jamb})
    const lamp=k<0
      ?{offset:[-.24,.46,1.82],color:[.13,.77,1],intensity:2.5,radius:5,shadow:1}
      :{offset:[.04,-.39,1.48],color:[1,.45,.17],intensity:2.6,radius:4.8,shadow:1}
    strip(id+'-seal',[k*2.56,2.04,-4.18],[.043,2.54,.02],gold,1.45,jamb,lamp)
    strip(id+'-lintel',[k*1.77,3.69,-4.18],[1.56,.036,.035],gold,1.4,lintel)
    for(let i=0;i<6;i++)strip(id+'-notch'+i,[k*2.68,.94+i*.42,-4.18],[.11,.021,.024],pale,.7,{to:id+'-seal'})
    for(let i=0;i<3;i++){
      const tag=id+i,z=1.5-i*2.15
      box(tag+'-rib',[k*3.89,2.25,z],[.62,4.5,.38],steel)
      strip(tag+'-slit',[k*3.565,2.35,z],[.02,3.8,.074],blue,1.4)
      box(tag+'-panel',[k*(2.99+i*.52),2.27,-4.08],[.45,2.98,.16],i===0?ink:steel,{solid:false,attach:jamb})
      box(tag+'-pier',[k*5.7,2.6,-6.5-3.1*i],[.94,5.2,.95],stone)
      strip(tag+'-beacon',[k*5.21,3.85,-6.5-3.1*i],[.048,1.7,.095],gold,1.15)
      box(tag+'-plinth',[k*5.7,.4,-6.5-3.1*i],[1.32,.8,1.32],steel)
      strip(tag+'-band',[k*5.7,.84,-6.5-3.1*i],[1.25,.04,1.25],gold,.84)
      box(tag+'-blade',[k*5.7,2.76,-5.99-3.1*i],[.54,3.34,.08],ink,{solid:false})
    }
  }
  for(let i=0;i<3;i++){
    const z=1.5-i*2.15
    box('beam'+i,[0,4.21,z],[7.8,.58,.38],steel)
    strip('lamp'+i,[0,3.91,z],[4.3,.019,.106],blue,1.4)
  }
  for(let i=0;i<10;i++){
    const z=2.7-1.72*i
    box('plate'+i,[0,.005,z],[2.5,.01,1.68],i%2?[.16,.205,.235]:[.185,.235,.265],{solid:false})
  }
  // Distant staggered silhouettes stay beyond the test platform.
  for(let i=0;i<16;i++){
    const h=i===8?5.5:5+(i*19%13),x=(i-7.5)*5,z=-23-i%4*3
    box('tower'+i,[x,h/2-3,z],[2+i%3,h,3.5],i%2?stone:steel,{solid:false})
    if(i>2&&i<14){
      box('step'+i,[x-.64,h*.32-3,z+1],[2.5,h*.64,3],ink,{solid:false})
      box('cap'+i,[x,h-2.67,z],[1.3,.7,2],steel,{solid:false})
      strip('line'+i,[x+.71,h*.64-3,z+1.79],[.095,h*.58,.07],gold,.9)
    }
  }
  return {elements,historyDepth:8,timings:true,poseInterpolation:true,bodyContacts:true,models:{instrument:model},actors:[actor],elementPoints:1728,elementGrain:.16,
    player:{recovery:{below:-3,points:[{on:'floor',offset:[0,5]},[0,0,-6]]},motor:{maxSpeed:5.2},weapon:{interval:.24,magazine:8,reload:1.15},shot:{damage:25}},
    camera:{fov:1.23},comfort:{intensity:.35},budget:{min:90000,max:228000,target:60,minScale:.75},
    contactShadows:{span:24,strength:.86,reach:2.8,maxActors:8},
    shadows:{center:[0,-5],span:24,strength:.94},
    sky:{zenith:[.065,.205,.41],horizon:[.99,.66,.42],nadir:[.11,.16,.22],
      sunDirection:[.228,.255,-1],sunColor:[1,.97,.8],sunRadius:.062},
    lighting:{directional:{direction:[.228,.255,-1],color:[1,.78,.55],intensity:3.1},
      sky:[.44,.55,.72],ground:[.19,.18,.19],
      fog:{start:5,end:39,color:[.88,.59,.435],strength:.93}}}
}

export async function loadProbe(){
  const raw=probeConfig(),models=await loadClouds('.',raw.models)
  return {config:resolveHitRegions(raw,models),models}
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const host=await serveGame('.',probeConfig(),{live:true})
  const controller=new AbortController()
  const stop=async()=>{controller.abort();await host.close()}
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  console.log(host.url)
  console.error('Clic per attivare · WASD per muoversi · mouse per mirare · clic per colpire · Esc per pausa · Ctrl+C per chiudere')
  if(process.platform==='darwin'&&process.stdout.isTTY){
    const child=spawn('/usr/bin/open',['-a','Google Chrome',host.url],{stdio:'ignore'})
    child.on('error',()=>console.error('Aprire il collegamento in Chrome.'))
  }
  await stdinCommands(host,process.stdin,process.stdout,controller.signal)
}
