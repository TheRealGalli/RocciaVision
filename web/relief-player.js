import {makeVolume} from './roccia-volume.js'
const el=x=>document.getElementById(x)
async function start(){
 const canvas=el('points'),data=JSON.parse(el('data').textContent)
 const paint=await makeVolume(canvas,data)
 const v=window.visions
 if(v){
  el('panel').remove()
  Object.assign(canvas.style,{width:'100vw',height:'100vh'})
  canvas.width=v.video.width;canvas.height=v.video.height
  v.onFrame((t,s)=>paint({yaw:s.orbit??0,pitch:s.elev??0,zoom:s.macro??1,mode:s.spMark??0,time:t}))
  return
 }
 const info=data.parts[0].stats
 el('title').textContent=data.name
 el('info').textContent=info.points.toLocaleString('it-IT')+' punti da '+info.source.toLocaleString('it-IT')+' campioni'
 const draw=()=>{
  const yaw=+el('yaw').value,pitch=+el('pitch').value
  el('angles').textContent=yaw+'° / '+pitch+'°'
  paint({yaw,pitch,mode:+el('style').value,zoom:+el('zoom').value})
 }
 let drag=null
 canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY,+el('yaw').value,+el('pitch').value];canvas.setPointerCapture(e.pointerId)}
 canvas.onpointermove=e=>{if(drag){el('yaw').value=drag[2]+(e.clientX-drag[0])*.25;el('pitch').value=drag[3]-(e.clientY-drag[1])*.25;draw()}}
 canvas.onpointerup=canvas.onpointercancel=()=>drag=null
 el('panel').oninput=draw
 el('reset').onclick=()=>{el('yaw').value=0;el('pitch').value=0;el('zoom').value=1;el('style').value=0;draw()}
 draw()
}
if(window.visions)window.visions.wait(start())
else start().catch(e=>{el('title').textContent=e.message})
