// Compile once. The drawing is a native rest cloud and the GPU advances a
// single pen coordinate. A measured signal uses song time, never cue time.
import {fn} from './formula.js'
const fail=m=>{throw Error('trace: '+m)}
const range=(v,lo,hi,k)=>{
 if(!Number.isFinite(v)||v<lo||v>hi)fail(k+' must be '+lo+'..'+hi)
 return v
}
const keys=['formula','signal','from','duration','at','span','radius','amplitude','width','color','axis','samples']
export function prepareTrace(layer,context={},report){
 const q=layer?.source?.trace
 if(q===undefined)return layer
 if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(layer.source).length!==1)fail('use one trace object per source')
 if(layer.set?.pen!==undefined||layer.target!==undefined)fail('use a separate layer for other subjects')
 for(const k of Object.keys(q))if(!keys.includes(k))fail('unknown field '+k)
 const {formula,signal,from=0,duration,at=[0,0,0],span=720,radius,amplitude=radius===undefined?145:radius*.22,width=2,
    color='#ff6033',axis='#677785',samples=512}=q
 if((formula===undefined)===(signal===undefined))fail('choose formula or signal')
 if(!Array.isArray(at)||at.length!==3||!at.every(Number.isFinite))fail('at needs [x,y,z]')
 range(span,1,1800,'span');range(amplitude,.01,900,'amplitude');range(width,0,90,'width')
 range(from,0,900,'from')
 if(duration!==undefined)range(duration,.001,900,'duration')
 else if(signal!==undefined||q.from!==undefined)fail('duration in seconds is required with signal or from')
 const polar=radius!==undefined
 if(polar){
   range(radius,1,900,'radius')
   if(q.span!==undefined)fail('choose radius or span')
 }
 const left=at[0]-span/2,points=[]
 // Preserve exact time knots. Densify long intervals only on a circle so
 // sparse control signals do not cut across the centre.
 let prevU=0,prevV=0
 function add(u,v){
   if(!Number.isFinite(v))fail('nonfinite sample at '+u)
   if(!polar){points.push([left+span*u,at[1]+amplitude*v,at[2]]);return}
   const n=Math.max(1,Math.ceil((u-prevU)*192))
   for(let j=1;j<=n;j++){
     const a=2*Math.PI*(prevU+(u-prevU)*j/n)
     const r=radius+amplitude*(prevV+(v-prevV)*j/n)
     if(!(r>width/2))fail('curve crosses centre, increase radius or reduce amplitude')
     points.push([at[0]+r*Math.sin(a),at[1]+r*Math.cos(a),at[2]])
   }
   prevU=u;prevV=v
 }
 if(formula!==undefined){
   if(typeof formula!=='string'||formula.length>512)fail('use a short formula in u')
   if(!Number.isInteger(samples)||samples<8||samples>4096)fail('samples must be 8..4096')
   const shape=fn(formula,['u'])
   for(let i=0;i<samples;i++)add(i/(samples-1),shape(i/(samples-1)))
 }else{
   if(q.samples!==undefined)fail('signal keeps the original sample times')
   const table=context.tables
   if(typeof signal!=='string'||!table||!Object.hasOwn(table,signal))fail('provide video.music.timing.signals.'+signal+' in particle_video')
   const {fps,values}=table[signal]??{}
   if(!Number.isFinite(fps)||fps<=0||!Array.isArray(values)||values.length<2)fail('expected signal fps and values')
   const a=((context.offset??0)+from)*fps,b=a+duration*fps
   if(a<0||b>values.length+1e-8)fail('selected interval exceeds signal duration')
   if(b-a>4094)fail('choose a shorter interval, up to 4094 signal intervals')
   const edge=x=>{
     const i=Math.min(Math.floor(x),values.length-1)
     const v=values[i],w=values[Math.min(i+1,values.length-1)]
     if(!Number.isFinite(v)||!Number.isFinite(w))fail('invalid signal sample')
     return v+(x-i)*(w-v)
   }
   add(0,edge(a))
   for(let j=Math.floor(a)+1;j<b&&j<values.length;j++)add((j-a)/(b-a),values[j])
   add(1,edge(b))
 }
 const strokes=[]
 if(axis!==false){
   const line={part:0,width:Math.max(.15,width*.4),color:axis}
   if(polar)strokes.push({...line,ellipse:{center:at,radii:[radius,radius]}})
   else strokes.push({...line,points:[[left,at[1],at[2]],[left+span,at[1],at[2]]]},
     {...line,points:[[left,at[1]-amplitude,at[2]],[left,at[1]+amplitude,at[2]]]})
 }
 // Repeat only the shared endpoint of adjacent polylines.
 for(let i=0;i<points.length-1;i+=511)
   strokes.push({points:points.slice(i,i+512),width,color,part:1})
 const pen={...(polar?{center:at.slice(0,2)}:{left,span}),...(duration===undefined?{}:{from,duration})}
 if(report){
   report.partsByName={...(axis===false?{}:{axes:0}),curve:1}
   report.trace={...(formula===undefined?{signal,songFrom:(context.offset??0)+from}:{formula}),...pen,...(polar?{radius}:{}),samples:points.length}
 }
 return {...layer,source:{strokes},set:{...layer.set,pen}}
}
