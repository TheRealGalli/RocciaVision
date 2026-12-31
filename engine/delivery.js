// Final MP4 inspection. FFmpeg sends one tiny image plus four edge strips per
// decoded frame. Preserve the first eight rows/columns at native thickness so
// that even a one-pixel seam on a post can survive the downsampling.
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import fs from 'node:fs'
import path from 'node:path'
import {instagramCheck} from './instagram.js'
import {ffmpegPath} from './shared.js'

const W=128,H=160,N=W*H,strip=8,bytes=N+4*strip*W
const edges=['top','bottom','left','right']
const filter=[
 'showinfo=checksum=0,split=5[p][t][b][l][r]',
 '[p]scale=128:160:flags=area,format=gray[img]',
 '[t]crop=iw:8:0:0:exact=1,scale=128:8:flags=area,format=gray[top]',
 '[b]crop=iw:8:0:ih-8:exact=1,scale=128:8:flags=area,format=gray[bottom]',
 '[l]crop=8:ih:0:0:exact=1,scale=8:128:flags=area,format=gray,transpose=clock[left]',
 '[r]crop=8:ih:iw-8:0:exact=1,scale=8:128:flags=area,format=gray,transpose=clock[right]',
 '[img][top][bottom][left][right]vstack=inputs=5,setsar=1'
].join(';')
const round=x=>+x.toFixed(5)

function expected(o){
 for(const k of ['fps','duration'])if(o[k]!==undefined&&(!Number.isFinite(o[k])||o[k]<=0))throw Error(k+' must be positive')
 if(o.size!==undefined&&(!Array.isArray(o.size)||o.size.length!==2||!o.size.every(v=>Number.isSafeInteger(v)&&v>0)))throw Error('size must be [width,height]')
 for(const k of ['audio','loop'])if(o[k]!==undefined&&typeof o[k]!=='boolean')throw Error(k+' must be boolean')
}

// Count every occurrence, return at most eight intervals per category.
function intervals(minDuration=0){
 const result={count:0,frames:0,longest:0,ranges:[]}
 let run
 function end(i,t){
   if(run&&t-run.t>=minDuration-1e-6){
     const dt=round(t-run.t)
     result.count++
     result.frames+=i-run.i
     result.longest=Math.max(result.longest,dt)
     if(result.ranges.length<8)result.ranges.push({from:round(run.t),to:round(t),first:run.i,last:i-1,...(run.width?{minPixels:run.width}:{})})
   }
   run=undefined
 }
 return {result,end,update(i,t,active,width){
   if(!active)return end(i,t)
   if(!run)run={i,t,width}
   else if(width)run.width=Math.min(width,run.width)
 }}
}

function border(frame,side){
 // A dark edge alone is normal on a star field. Look for an abrupt transition
 // to a lit line just inside, or a wider bar beside a lit portion of the image.
 const reverse=side%2
 let depth=0
 for(;depth<strip;depth++){
   const off=N+(side*strip+(reverse?strip-1-depth:depth))*W
   let sum=0,high=0
   for(let j=off;j<off+W;j++){sum+=frame[j];if(frame[j]>7)high++}
   if(sum>W*2||high>2)return depth&&sum>=W*8?depth:0
 }
 const length=side<2?W:H
 for(let d=0;d<(side<2?H:W)/3;d++){
   // A narrow bright subject against a black sky is not a letterbox.
   // Require the *inner* boundary of a wide bar to span at least half the image.
   let sum=0,lit=0
   for(let j=0;j<length;j++){
     const v=frame[side<2?(reverse?H-1-d:d)*W+j:j*W+(reverse?W-1-d:d)]
     sum+=v
     if(v>7)lit++
   }
   if(sum>=length*8)return lit>=length*.5?strip:0
   if(sum>length*3)return 0
 }
 return 0
}

function analyse(){
 const black=intervals(),freeze=intervals(.5),bars=edges.map(()=>intervals(.25))
 const all=[black,freeze,...bars]
 const jumps={count:0,examples:[]},gaps={count:0,examples:[]}
 let first,prev,last,origin,frames=0,baseline=0,deltaSum=0,rate,size
 function add(frame,meta){
   const {pts,fps,i,w,h,dt}=meta
   if(!frames){origin=pts;rate=fps;size=[w,h];first=frame.subarray(0,N)}
   if(i!==frames||!Number.isFinite(pts)||!(rate>0&&Number.isFinite(rate))||w!==size[0]||h!==size[1])throw Error('Inconsistent dimensions, rate or frame metadata')
   const t=pts-origin
   let diff=0,light=0,peak=0
   for(let j=0;j<N;j++){
     const v=frame[j]
     light+=v
     if(peak<v)peak=v
     if(prev)diff+=Math.abs(v-prev[j])
   }
   const blank=light<=N*2&&peak<=12
   black.update(i,t,blank)
   for(let j=0;j<4;j++){
     const depth=blank?0:border(frame,j)
     bars[j].update(i,t,depth>0,depth)
   }
   if(prev){
     const gap=t-last.t,delta=diff/N
     if(Math.abs(gap*rate-1)>.25){
       gaps.count++
       if(gaps.examples.length<8)gaps.examples.push({frame:i,t:round(t),seconds:round(gap)})
     }
     if(gap<=0)throw Error('Video timestamps must increase')
     if(!blank&&!last.blank&&delta<=.18)freeze.update(i-1,last.t,true)
     else freeze.end(i,t)
     if(delta>=Math.max(14,baseline*5)){
       jumps.count++
       if(jumps.examples.length<8)jumps.examples.push({frame:i,t:round(t),delta:round(delta)})
     }
     baseline=.85*baseline+.15*delta
     deltaSum+=delta
   }
   frames++
   prev=frame
   last={blank,t,dt}
 }
 function finish(audio,o){
   if(!frames)throw Error('No decoded video frames')
   const duration=last.t+(last.dt>0?last.dt:1/rate)
   for(const a of all)a.end(frames,duration)
   let loopDelta=0
   for(let j=0;j<N;j++)loopDelta+=Math.abs(first[j]-prev[j])
   loopDelta/=N
   const issues=[]
   function issue(code,detail,severity='review'){issues.push({code,severity,detail})}
   for(const [k,v,bad] of [
     ['size',size,o.size&&(size[0]!==o.size[0]||size[1]!==o.size[1])],
     ['fps',rate,o.fps!==undefined&&Math.abs(rate-o.fps)>.005],
     ['duration',round(duration),o.duration!==undefined&&Math.abs(duration-o.duration)>.51/rate],
     ['audio',audio,o.audio!==undefined&&audio!==o.audio]
   ])if(bad)issue(k,{expected:o[k],actual:v},'fail')
   if(black.result.count)issue('black',black.result.frames+' dark frames',black.result.frames===frames?'fail':'review')
   if(freeze.result.count)issue('near-freeze','Check repeated frames and intended holds')
   if(jumps.count)issue('jump','Check shot transitions, sudden changes and flashes')
   if(gaps.count)issue('cadence','Check presentation timestamps for irregular frame intervals')
   if(o.loop&&loopDelta>2)issue('loop','First and last frames differ')
   const borders={}
   edges.forEach((side,i)=>{if(bars[i].result.count)borders[side]=bars[i].result})
   if(Object.keys(borders).length)issue('border',Object.keys(borders))
   return {status:issues.some(x=>x.severity==='fail')?'fail':issues.length?'review':'pass',
     size,fps:round(rate),duration:round(duration),frames,audio,issues,
     meanDelta:round(deltaSum/Math.max(1,frames-1)),loopDelta:round(loopDelta),
     black:black.result,nearFreeze:freeze.result,borders,jumps,gaps}
 }
 return {add,finish}
}

export async function inspectDelivery(file,options={}){
 expected(options)
 const source=path.resolve(file)
 if(!/\.mp4$/i.test(source)||!fs.statSync(source).isFile())throw Error('Expected a local MP4 file')
 const stats=analyse()
 const child=spawn(ffmpegPath(),['-hide_banner','-nostdin','-nostats','-loglevel','info','-xerror',
   '-protocol_whitelist','file','-f','mov','-threads','2','-i',source,'-map','0:V:0','-an','-sn','-dn',
   '-filter_threads','1','-vf',filter,'-fps_mode','passthrough','-pix_fmt','gray','-threads','1','-f','rawvideo','pipe:1'],
   {stdio:['ignore','pipe','pipe']})
 let audio=false,fps=0,timeBase=0,offset=0,buf=Buffer.allocUnsafe(bytes),problem
 // Metadata and raw pixels travel on separate pipes. Pair them in decoder order.
 const meta=[],images=[]
 function join(){
   try{
     while(meta.length&&images.length)stats.add(images.shift(),meta.shift())
     if(images.length>512||meta.length>512)throw Error('FFmpeg frame metadata out of sync')
   }catch(e){problem=e;child.kill()}
 }
 createInterface({input:child.stderr}).on('line',line=>{
   if(problem)return
   if(/^\s*Stream #0:\d+.*?Audio:/.test(line))audio=true
   if(!line.includes('Parsed_showinfo'))return
   const rate=/config in time_base:\s*(\d+)\/(\d+).*frame_rate:\s*(\d+)\/(\d+)/.exec(line)
   if(rate){timeBase=+rate[1]/+rate[2];fps=+rate[3]/+rate[4]}
   const m=/\bn:\s*(\d+)\s+pts:\s*(-?\d+).*?\bs:(\d+)x(\d+)/.exec(line)
   if(!m)return
   meta.push({i:+m[1],pts:+m[2]*timeBase,w:+m[3],h:+m[4],dt:+(/duration_time:\s*([\d.e+-]+)/.exec(line)?.[1]),fps})
   join()
 })
 child.stdout.on('data',chunk=>{
   let pos=0
   while(pos<chunk.length&&!problem){
     const n=Math.min(bytes-offset,chunk.length-pos)
     chunk.copy(buf,offset,pos,pos+n)
     offset+=n;pos+=n
     if(offset===bytes){images.push(buf);join();offset=0;buf=Buffer.allocUnsafe(bytes)}
   }
 })
 await new Promise((ok,no)=>{
   child.once('error',no)
   child.once('close',code=>{
     if(problem)return no(problem)
     if(code!==0)return no(Error('FFmpeg failed to decode the video. Check MP4 integrity, dimensions and FFmpeg filters.'))
     if(offset||images.length||meta.length)return no(Error('Incomplete video frame or missing presentation timestamps'))
     ok()
   })
 })
 const result=stats.finish(audio,options)
 const instagram=await instagramCheck(source,result.frames)
 if(instagram){
   result.instagram=instagram
   if(instagram.status==='review'){
     if(result.status==='pass')result.status='review'
     result.issues.push({code:'instagram',severity:'review',detail:instagram.reasons.join(', ')})
   }
 }
 return result
}
