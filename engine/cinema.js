// Expand choreography into ordinary, editable Vision acts. No film files,
// native renderers, external music or private assets are required.
import {directAct} from './particle-score.js'
import {eigen} from './mesh.js'
// A line drawing has a shared perspective and authored ink. Keep its
// vanishing points and colours unless the score directs a transformation.
const lineDrawing=s=>s.material==='line'||!!s.source?.strokes||!!s.source?.figure||!!s.source?.street||!!s.source?.creature||!!s.source?.strokeLayers||!!s.source?.trace
// A materialization is already the movement. Leave every sample with
// its model and keep the pose, view and palette unless explicitly directed.
const forming=s=>s.set?.assemble!==undefined||s.set?.assembly!==undefined||
  ['materialize','materializeRise','materializeWeave','materializeShell','materializeShards','materializeDrops','materializeCapillary'].includes(s.effect)
export function cinemaRecipe(input,video){
 const s=structuredClone(input)
 s.mark??=s.marks?.shape??video.marks?.shape??(lineDrawing(s)||forming(s)?'pixel':'letters')
 if(s.autoVeil!==false && !lineDrawing(s) && !forming(s) && s.source && !s.environment && !s.layers?.length && s.share===undefined && !s.ambient){
   s.environment='veil'
   s.share=.145
 }
 if(s.from!==undefined && s.travel===undefined)s.travel={seconds:0}
 return s
}

// Fit one plane only when two in-plane directions are well resolved.
// Winding is a separate measurement: PCA alone has no notion of front.
function sheetView(rows,bounds){
 const centre=[0,0,0],inside=[]
 for(let i=0;i<rows.length;i+=12){
   if(bounds.some(([lo,hi],k)=>rows[i+k]<lo||rows[i+k]>hi))continue
   inside.push(i)
   for(let j=0;j<3;j++)centre[j]+=rows[i+j]
 }
 if(inside.length<80)return
 for(let j=0;j<3;j++)centre[j]/=inside.length
 const A=new Float64Array(9),V=new Float64Array(9)
 for(const i of inside)for(let k=0;k<3;k++)for(let j=0;j<3;j++){
   A[k*3+j]+=(rows[i+k]-centre[k])*(rows[i+j]-centre[j])
 }
 eigen(A,V)
 const [minor,mid,major]=[0,1,2].sort((a,b)=>A[a*4]-A[b*4])
 if(A[mid*4]<=1e-8||A[mid*4]<.01*A[major*4]||A[minor*4]>.016*A[mid*4])return
 const n=[V[minor],V[minor+3],V[minor+6]]
 const votes=[0,0],sum=[[0,0,0],[0,0,0]]
 for(const i of inside){
   const dot=rows[i+4]*n[0]+rows[i+5]*n[1]+rows[i+6]*n[2]
   if(Math.abs(dot)<.85)continue
   const side=dot<0?1:0
   votes[side]++
   for(let k=0;k<3;k++)sum[side][k]+=rows[i+k]
 }
 const valid=votes[0]+votes[1]
 if(valid<.8*inside.length)return
 const single=Math.max(...votes)>.86*valid
 let mirrored=false
 if(single){
   if(votes[1]>votes[0])for(let k=0;k<3;k++)n[k]*=-1
 }else{
   // Mirrored patches have separate centres within the plane. The front
   // and back of a closed slab generally occupy the same footprint.
   const delta=sum[0].map((x,j)=>x/votes[0]-sum[1][j]/votes[1])
   let separation=0
   for(const axis of [mid,major]){
     const gap=delta.reduce((a,x,j)=>a+x*V[3*j+axis],0)
     separation+=gap*gap*inside.length/A[4*axis]
   }
   mirrored=separation>1.44&&Math.min(...votes)>=32
   if(!mirrored)return
   const face=Math.abs(n[2])>.18?2:Math.abs(n[1])>.18?1:0
   if(n[face]<0)for(let k=0;k<3;k++)n[k]*=-1
 }
 const rad=180/Math.PI
 const pitch=Math.asin(Math.max(-1,Math.min(1,n[1])))*rad
 // At the pole azimuth is undefined. Preserve the authored up direction
 // and make the tilt with the camera, so the object stays upright.
 const yaw=Math.hypot(n[0],n[2])<.17?0:Math.atan2(n[0],n[2])*rad
 if(Math.abs(yaw)<12&&Math.abs(pitch)<12&&!mirrored)return
 // An oblique shape can be wider than every axis span after alignment.
 // Use its robust radius around the actual rotation origin, not its mean.
 const radii=new Float32Array(rows.length/12)
 for(let i=0;i<radii.length;i++)radii[i]=Math.hypot(rows[i*12],rows[i*12+1],rows[i*12+2])
 const radius=Math.ceil(radii.sort()[Math.floor((radii.length-1)*.98)])
 return {yaw:Math.round(-yaw)||0,elevation:Math.round(Math.max(-60,Math.min(60,pitch)))||0,
   mirrored,turnScale:.48,radius,normal:n.map(x=>Math.round(x*1000)/1000)}
}

// A one-time estimate of the rest pose. Trim outliers such as sparks.
// Return smoothly to the general path for volumes with similar axes.
export function restView(rows){
 const count=rows.length/12
 const trim=Math.floor(count*.02)
 const bounds=[0,1,2].map(axis=>{
   const values=new Float32Array(count)
   for(let i=0;i<count;i++)values[i]=rows[i*12+axis]
   values.sort()
   return [values[trim],values[count-1-trim]]
 })
 const spans=bounds.map(([lo,hi])=>hi-lo)
 const sheet=sheetView(rows,bounds)
 if(sheet)return {samples:count,spans:spans.map(Math.round),...sheet}
 const [x,y,z]=spans
 const ramp=r=>{const t=Math.max(0,Math.min(1,(.68-r)/.38));return t*t*(3-2*t)}
 const top=Math.min(x,z)>0?ramp(y/Math.min(x,z)):0
 const front=x>0?ramp(z/x):0
 // Thin mirrored patches can have opposite winding after reflection.
 // Only infer a two-sided sheet when both outer regions strongly agree
 // internally and face opposite ways along the same thin axis.
 const axis=top>.7?1:front>.7?2:-1
 const sides=[0,0],votes=[0,0]
 if(axis>=0)for(let j=0;j<rows.length;j+=12){
   if(Math.abs(rows[j])<.28*x)continue
   const side=rows[j]>0?1:0,n=rows[j+4+axis]
   sides[side]++
   if(Math.abs(n)>.7)votes[side]+=Math.sign(n)
 }
 const mirrored=sides.every((n,i)=>n>=Math.max(32,count*.05)&&Math.abs(votes[i])>.72*n)&&votes[0]*votes[1]<0
 return {samples:count,spans:spans.map(Math.round),mirrored,elevation:Math.round(32*top),
   turnScale:Math.round(100*(1-.46*front))/100}
}

export function automaticView(shot){
 return !lineDrawing(shot)&&!forming(shot)&&!shot.camera&&!shot.motion&&!shot.set?.motion&&!shot.target&&!shot.layers?.length&&
   (shot.set?.worldLight===undefined||shot.set.worldLight===1)&&
   !['turn','tilt','roll','spin','x','y','z','scale'].some(k=>shot.set?.[k]!==undefined)&&
   ![...(shot.curves??[]),...(shot.bindings??[])].some(c=>/^(camera[.]|(?:layers[.]0[.])?set[.](turn|tilt|roll|spin|x|y|z|scale)$)/.test(c.target))
}

// Distances stay in scene units. Curves use local shot progress, including
// beat retiming. Each move returns to rest before the next shape resolves.
export function choreograph(acts,shots,stage,inputs,video,inertia=false,views=[]){
 return acts.map((act,i)=>{
  const raw=shots[i], time=stage.acts[i], len=time.to-time.from
  const side=i%2?-1:1, drive=Math.min(1,len/3.5)
  const {turnScale=1,elevation=0,yaw=0,normal}=views[i]??{}
  const tiltScale=normal ? .5 : 1-elevation/64
  const curves=[], bindings=[]
  const taken=new Set([...(raw.bindings??[]),...(raw.curves??[])].map(c=>c.target.replace(/^layers\.0\./,'')))
  // Separate path, aim and subject. Shared extrema froze all axes at once.
  const keys=(target,v)=>{
   const times=target.startsWith('camera.')
     ? (['camera.distance','camera.focus'].includes(target)?[0,.23,.54,.79,1]:[0,.29,.59,.82,1])
     : [0,.24,.51,.76,1]
   if(!taken.has(target))curves.push({target,easing:'pchip',keys:v.map((value,j)=>[times[j],value])})
  }
  const link=(target,signal,amp)=>{
   if(inputs.has(signal)&&!taken.has(target))bindings.push({target,signal,amp})
  }
  const mass=inertia?'kickMotion':'kick'
  const world=Array.isArray(act.world)?act.world:[{name:act.world,set:act.set}]
  const matter=world.some(w=>w.name==='model')
  // Contact maps are computed in the rest pose. Keep their subject fixed,
  // while the camera remains free to move around it.
  const relief=world.some(w=>w.name==='rain'&&w.set?.relief)
  if(matter && act.marks?.shape==='letters' && !raw.light && !video.finish &&
     !taken.has('light.shoulder'))act.light={...act.light,shoulder:1}
  // An authored camera is an instruction, including an explicit lock.
  if(!lineDrawing(raw)&&!forming(raw)&&!raw.camera&&!raw.motion){
   const push=matter?410:910
   // Fit the projected sphere within 92% of the short side at the
   // closest key. Leave space for the depth move and a musical accent.
   const fit=normal&&raw.set?.size===undefined
     ? Math.ceil(views[i].radius*Math.hypot(1,1500/(540*.92))+170) : 0
   const start=Math.max(1980,fit+push*drive)
   const distance=[0,.47,1,.28,0].map(v=>start-push*drive*v)
   keys('camera.distance',distance)
   keys('camera.focus',distance)
   keys('camera.turn',[0,-23,14,32,0].map(v=>v*side*drive*turnScale))
   keys('camera.tilt',[0,12,-14,8,0].map(v=>elevation+v*drive*tiltScale))
   keys('camera.roll',[0,-5,6,2,0].map(v=>v*side*drive))
   link('camera.distance',mass,-36)
   link('camera.focus',mass,-36)
   link('camera.roll','voice',.85*side)
  }
  for(const [j,l] of world.entries()){
   if(l.name!=='model')continue
   const fixed=relief||l.set.wetFlow||l.set.snowSettle||l.set.heatSource?.flame||l.set.heatSource?.vapor>0
   l.set.worldLight??=1
   if(!j&&normal){
     if(!raw.light&&!taken.has('set.high'))l.set.high??=Math.min(70,elevation+32)
     // Pixel splats accumulate additively without the glyph shoulder.
     if(act.marks?.shape==='pixel'&&!raw.light&&!video.finish&&!raw.mode&&!video.mode&&
        !taken.has('set.bright'))l.set.bright??=.3
     if(!fixed&&raw.effect==='still')l.set.turn??=yaw
   }
   if(!j&&views[i]?.mirrored){
     l.set.twoSided??=1
     if(l.set.twoSided===1&&!raw.material&&!raw.light&&!raw.marks&&!video.marks&&
        !video.finish&&!raw.mode&&!video.mode&&act.marks?.shape==='letters'){
       // Both sides now contribute to the same additive pass.
       l.set.bright??=.42
     }
   }
   if(fixed||lineDrawing(raw)||l.set.assemble!==undefined||l.set.assembly!==undefined||l.set.scene?.strokes||l.set.scene?.street||l.set.motion||raw.effect==='still')continue
   const prefix=j?'layers.'+j+'.set.':'set.'
   const dir=side*(j%2?-1:1), gain=drive/(1+j*.35)
   if(l.set.turn===undefined && !l.set.spin){
     const angle=raw.source?.text?[0,14,-18,8,0]:[0,43,-26,-55,0]
     keys(prefix+'turn',angle.map(v=>yaw+v*gain*dir*turnScale))
   }
   if(l.set.tilt===undefined)keys(prefix+'tilt',[0,-16,24,-7,0].map(v=>v*gain*tiltScale))
   if(l.set.roll===undefined)keys(prefix+'roll',[0,8,-14,4,0].map(v=>v*gain*dir))
   if(l.set.y===undefined){
     keys(prefix+'y',[0,34,-23,14,0].map(v=>v*gain))
     link(prefix+'y',mass,13*gain)
   }
   if(l.set.z===undefined){
     keys(prefix+'z',[0,-47,98,36,0].map(v=>v*gain))
     link(prefix+'z','bass',26*gain)
   }
  }
  if(raw.light?.glow===undefined)link('light.glow','snare',.085)
  if(i && raw.travel===undefined){
   const prev=stage.acts[i-1],next=stage.acts[i+1]
   const left=prev.tr.cut?prev.from:Math.max(prev.from,prev.a1)
   const right=!next||next.tr.cut?time.to:Math.min(time.to,next.a0)
   const seconds=Math.max(0,Math.min(2.6,.81*(time.from-left),.81*(right-time.from)))
   act.travel={seconds,path:['river','vortex','column'][i%3],wave:i%2?'center':'out',
    ...(time.rigJoin?{spread:0,swirl:0,flow:0,threads:0}:{spread:.52,swirl:.76*side,flow:1.04,threads:.87})}
  }
  if(!lineDrawing(raw)&&!forming(raw)&&!raw.colors&&!video.colors&&!raw.material){
    act.colors={main:'#e4ded2',second:'#99aaba',ink:'#ece6dc'}
    if(raw.set?.own===undefined && world[0].name==='model')world[0].set.own=.12
  }
  return directAct(act,{bindings,curves})
 })
}
