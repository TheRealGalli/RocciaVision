// The model receives the actual frames via MCP. No saved work or project assets.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {proofFrames} from './bozza.js'
import {compileParticleVideo} from './particle-video.js'
import {visualScore} from './visual-score.js'
import {buildTake,plan} from './studio-take.js'
import {inside} from './scenefile.js'

export const previewSchema={type:'object',additionalProperties:false,properties:{
 recipe:{type:'object',description:'Unsaved particle_video input with video, shots and optional rigid, direction, name, target.'},
 score:{type:'object',description:'Unsaved visual_score input, including motifs and cues.'},
 take:{type:'object',description:'Unsaved studio_take input for rig, model, set or vault. Omit name, mode and score.'},
 times:{type:'array',items:{type:'number'},minItems:1,maxItems:9,description:'Video seconds, in viewing order. Default around accents or shot boundaries.'},
 side:{type:'integer',minimum:256,maximum:960,description:'Draft long side, default 432. Short side at least 256.'}
}}
const check=(v,s)=>{if(!v)throw Error('vision_preview: '+s)}
const round=n=>+n.toFixed(5)
function sampleTimes(report,cues,poseFrames){
 const {fps,frames,timeline}=report
 const marks=cues.length?cues:timeline.map(c=>c.at??c.elasticAt??c.from)
 const ticks=new Set([0,frames-1])
 const safe=f=>ticks.size<9&&ticks.add(Math.min(frames-1,Math.max(0,Math.round(f))))
 const contact=report.rigid?.breaks[0]?.detachedAt??report.rigid?.beat?.landings[0]?.actual??report.rigid?.events[0]?.time
 if(contact!==undefined){
   const f=Math.ceil(contact*fps-1e-8)
   safe(f-1);safe(f);safe(f+Math.max(1,Math.round(.12*fps)))
 }
 const keyFrames=timeline.flatMap(c=>(c.poseKeys??[]).map(k=>k.frame))
 if(keyFrames.length)poseFrames=[...new Set([...poseFrames,...keyFrames])].sort((a,b)=>a-b)
 const count=Math.min(5,poseFrames.length)
 for(let i=0;i<count;i++)safe(poseFrames[Math.round(i*(poseFrames.length-1)/Math.max(1,count-1))])
 if(keyFrames.length===1&&timeline.length===1){
  safe(keyFrames[0]-1);safe(keyFrames[0]+1)
 }
 // A rolled scene changes silhouette throughout the shot. Preserve both
 // sides of the transformation as well as the exact beat and shutter edges.
 if(timeline.length===1){
  const fold=timeline[0].poseKeys?.find(k=>k.kind==='unroll'||k.kind==='rewind')
  if(fold){safe(fold.frame/2);safe((fold.frame+frames-1)/2)}
 }
 const interior=marks.filter(t=>t>0&&t<report.duration)
 // Inspect the actual shutter boundary. The nominal shot time can be
 // seconds away from the last blended frame, especially for asymmetric travel.
 const edges=timeline.filter(c=>c.transition)
 function addEdges(){
  const selected=edges.length>1?[edges[0],edges.at(-1)]:edges
  const framesAtEnd=selected.map(({transition:t})=>Math.ceil(t.end*fps-1e-8))
  for(const delta of [0,-1,1])for(const f of framesAtEnd)if(ticks.size<9)safe(f+delta)
 }
 // Reserve space for the voice crest and its physical release even if
 // the director has provided several semantic cues for a single take.
 const drives=timeline.flatMap(c=>(c.drives??[]).map(d=>({...d,to:c.to})))
 if(drives.length){
  const selected=drives.length===1?drives:[drives[0],drives.at(-1)]
  // A sustained note split by a new camera generates two sets of
  // landmarks. Reserve both sides of the actual handover before filling
  // the nine slots with duplicate releases or onsets near that point.
  const joins=edges.filter(c=>c.rigs?.some(r=>r.first<c.index))
  for(const edge of new Set([joins[0],joins.at(-1)]))if(edge){
   const f=Math.ceil(edge.transition.end*fps-1e-8)
   safe(f-1);safe(f)
  }
  for(const d of selected){
   if(ticks.size<9)safe((d.onset-.08)*fps)
   if(ticks.size<9)safe(Math.min(d.peak+.18,d.to-1/fps)*fps)
   if(ticks.size<9)safe(Math.min(d.release+.16,d.to-1/fps)*fps)
  }
  const slots=Math.min(interior.length,9-ticks.size)
  for(let i=0;i<slots;i++)
   safe(interior[Math.round(i*(interior.length-1)/Math.max(1,slots-1))]*fps)
  addEdges()
  if(drives.length===1)for(const t of [drives[0].peak,drives[0].release])
   if(ticks.size<9)safe(t*fps)
  return [...ticks].sort((a,b)=>a-b).map(f=>f/fps)
 }
 // A long wait or hold can leave evenly spaced previews with only
 // stationary poses. Reserve movement samples from the first visible walk.
 const walk=timeline.flatMap(c=>(c.walks??[]).filter(w=>w.start>=c.from&&w.start<c.to))[0]
 if(walk){
  const at=[(walk.start+walk.end)/2,walk.start+.5*walk.secondsPerStep,walk.end]
  for(const t of at)if(timeline.some(c=>t>=c.from&&t<c.to&&c.walks?.some(w=>w.start===walk.start&&w.end===walk.end)))
    safe(t*fps)
 }
 if(edges.length&&edges.length<=2&&interior.length<=2){
  // Keep the intended accent and the beginning of each shot as well.
  for(const t of interior)safe(t*fps)
  for(const {transition:t} of edges)if(!t.cut)safe(t.start*fps)
  addEdges()
 }else if(interior.length>2){
  for(let i=0;i<6;i++)safe(interior[Math.round(i*(interior.length-1)/5)]*fps)
 }else if(interior.length){
  for(const t of interior)for(const d of [-.08,0,.16])safe((t+d)*fps)
 }else if(walk?.complete&&timeline.length===1&&walk.steps>=4){
  for(const n of [.25,walk.steps/4,walk.steps*.75,walk.steps-.5])safe((walk.start+n*walk.secondsPerStep)*fps)
 }else for(const p of [.2,.4,.6,.8])safe(frames*p)
 return [...ticks].sort((a,b)=>a-b).map(f=>f/fps)
}
// Contrast relative to the median border colour, not an object detector.
function meter(frames){
 let prev
 return (image,stats,time)=>{
  const w=image.width,h=image.height,b=image.data(),R=[],G=[],B=[]
  const border=i=>{R.push(b[i]);G.push(b[i+1]);B.push(b[i+2])}
  for(let x=0;x<w;x+=4){border(x*4);border(((h-1)*w+x)*4)}
  for(let y=0;y<h;y+=4){border(y*w*4);border(((y+1)*w-1)*4)}
  const [r,g,blue]=[R,G,B].map(a=>a.sort((x,y)=>x-y)[a.length>>1])
  let mass=0,sx=0,sy=0,diff=0
  const sides=[0,0,0,0],edge=['left','top','right','bottom']
  for(let i=0,y=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
   if(prev)diff+=Math.abs(b[i]-prev[i])+Math.abs(b[i+1]-prev[i+1])+Math.abs(b[i+2]-prev[i+2])
   if(Math.max(Math.abs(b[i]-r),Math.abs(b[i+1]-g),Math.abs(b[i+2]-blue))<24)continue
   mass++;sx+=x;sy+=y
   if(x<2)sides[0]++
   if(y<2)sides[1]++
   if(x>=w-2)sides[2]++
   if(y>=h-2)sides[3]++
  }
  const touched=edge.filter((_,k)=>sides[k]>(k%2?w:h)*.06)
  const {act,light,clipped,black,fibers,elastic}=stats
  const delta=prev?round(diff/(w*h*3*255)):null
  const flags=[]
  if(mass<w*h*.001)flags.push('low contrast')
  if(clipped>.025)flags.push('check highlights')
  if(delta===0)flags.push('same pixels')
  if(fibers?.some(f=>f.overreach>1e-4))flags.push('fiber stretched beyond rest length, increase physics.slack or move anchors')
  if(fibers?.some(f=>f.maxPenetration>1e-3))flags.push('check fiber contact')
  if(elastic?.some(f=>f.minJacobian<=0))flags.push('folded cells, reduce impulse')
  frames.push({time,act,light:round(light),clipped:round(clipped),black:round(black),
   coverage:round(mass/(w*h)),center:mass?[round(sx/(w*mass)),round(sy/(h*mass))]:null,touched,delta,flags,
   ...(fibers?.length?{fibers}: {}),...(elastic?.length?{elastic}:{})})
  prev=Buffer.from(b)
 }
}
export async function visionPreview(root,o){
 const home=path.dirname(root),{side=432,times}=o
 check(Object.keys(o).every(k=>Object.hasOwn(previewSchema.properties,k)),'unexpected property')
 check(Number.isInteger(side)&&side>=256&&side<=960,'side 256..960')
 check(times===undefined||Array.isArray(times)&&times.length>0&&times.length<=9&&times.every(t=>Number.isFinite(t)&&t>=0),'1..9 nonnegative times')
 const keys=['recipe','score','take'].filter(k=>Object.hasOwn(o,k))
 const kind=keys[0]
 check(keys.length===1&&o[kind]&&typeof o[kind]==='object'&&!Array.isArray(o[kind]),'choose exactly one of recipe, score, take')
 let tmp,base=root,recipe=o.recipe,cues=[],poseFrames=[],scoreKeys=[],loops,limits=[]
 try{
  if(kind==='score'){
   const score=await visualScore(root,o.score)
   recipe=score.recipe
   const poses=score.timeline.filter(c=>c.pose?.frame!==undefined)
   poseFrames=poses.map(c=>c.pose.frame)
   scoreKeys=poses.filter(c=>c.pose.key).map(({shot,pose})=>({
     shot,layer:0,phase:pose.to,at:pose.at,frame:pose.frame
   }))
   cues=score.timeline.map(c=>c.from)
   limits=score.limits
  }else if(kind==='take'){
   check(o.take.mode===undefined&&o.take.score===undefined,'omit take.mode and take.score')
   const arg={name:'preview',...o.take,mode:'plan'}
   const spec=plan(root,arg)
   cues=[spec.clock.at]
   if(spec.kind!=='model'){
    base=tmp=fs.mkdtempSync(path.join(os.tmpdir(),'vision-preview-'))
    for(const dir of ['assets','out','versions'])fs.mkdirSync(path.join(base,dir))
    // Use validated project inputs only. No mutable links to masters.
    for(const rel of [arg.music?.timing,arg.music?.file].filter(Boolean)){
     const file=inside(root,rel)
     check(fs.statSync(file).size<=256*1024**2,'use timing alone for audio above 256 MiB')
     fs.copyFileSync(file,inside(base,rel),fs.constants.COPYFILE_FICLONE|fs.constants.COPYFILE_EXCL)
    }
   }
   const {video,shot,built}=await buildTake(home,base,arg,spec,root)
   limits=Array.isArray(built.diagnostics)?built.diagnostics:built.diagnostics?.warnings??[]
   loops=built.loops
   recipe={direction:'manual',video,shots:[shot]}
  }
  check(Object.keys(recipe).every(k=>['name','video','shots','rigid','direction','target'].includes(k)),'use the recipe property of visual_score')
  check(!recipe.video?.finish,'preview the base picture without finish')
  const {data,report}=await compileParticleVideo(home,base,{direction:'cinema',...recipe})
  const frames=[]
  const {canvas,info}=await proofFrames(base,data,{side,times:times??sampleTimes(report,cues,poseFrames),sample:meter(frames),volatile:true})
  const walks=report.timeline.flatMap(c=>(c.walks??[]).map(w=>({shot:c.index,...w})))
  const rigs=report.timeline.flatMap(c=>(c.rigs??[]).map(r=>({shot:c.index,...r})))
  const poseKeys=report.timeline.flatMap(c=>(c.poseKeys??[]).map(k=>({shot:c.index,...k})))
  if(scoreKeys.length)poseKeys.push(...scoreKeys)
  const result={kind,written:false,...info,frames,...(report.rigid?{rigid:report.rigid}:{}),...(walks.length?{walks}:{}),...(loops?{loops}:{}),...(poseKeys.length?{poseKeys}:{}),...(rigs.length?{rigs}:{}),modelBytes:report.modelBytes,fieldBytes:report.fieldBytes,
   warnings:[...new Set([...report.warnings,...limits])].slice(0,12),
   guide:'coverage, center and touched estimate contrast against the border. delta is RGB change from the previous sample. Confirm framing on the sheet.'}
  return Object.defineProperty(result,'canvas',{value:canvas})
 }finally{if(tmp)fs.rmSync(tmp,{force:true,recursive:true})}
}
