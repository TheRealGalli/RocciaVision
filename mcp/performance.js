import fs from 'node:fs'
import {createGzip} from 'node:zlib'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {actingPass,contourPass} from '../engine/acting-pass.js'
import {inside,dir} from '../engine/project.js'
import {measurePerformance,review,cutAudio,videoFrames} from '../engine/performance.js'
import {characters} from '../engine/sources/performance.js'
import {probe} from '../engine/clip.js'

const brief={
  song:'Ask for the actual sung or lip-synced passage, performed to the chosen mix. Ask for the version and time offset if unknown.',
  speech:'Ask for a recording of the actual lines or podcast passage, with its original sound for sync.',
  framing:'One face in frame, eye-level camera, even light, mouth and eyes visible, no beauty filters. Keep a second of rest before and after if possible. Use an existing suitable take when available.'
}
async function archive(file,track,target){
  const [w,h]=track.size,z=640/Math.max(w,h),W=Math.round(w*z),H=Math.round(h*z)
  const src=videoFrames(file,track,W,H),draw=characters(W,H,track.size,8)
  async function* pages(){
    try{
      for(const [i,face] of track.frames.entries()){
        if(i)yield '\f'
        yield draw(await src.get(i),face,true)
      }
    }finally{src.close()}
  }
  await pipeline(Readable.from(pages()),createGzip({level:3}),fs.createWriteStream(target,{flags:'wx'}))
}
export function registerPerformance(tool,{proj,s,n,b,txt}){
  tool('performance','Measure and typeset an actual take',
    'For personal singing, speech, smiles or teeth ask first for a video of the exact passage. Without file, return the recording request. With a take, measure visible contours per frame on macOS, save a new track and return a ready-to-write ASCII video. Read guide performance.',
    {project:proj,file:s('Imported video in assets/'),name:s('New track name, unused in assets/'),
      contours:b('Extend detail with 11 paired lip sections, 12 geometry measurements and 52 expression coefficients. One cut, reuses detail with the same name. No recording export.'),
      detail:b('One cut, locally measure mouth and cheeks with MediaPipe and OpenCV, reuse a matching detail cache. No video or audio export.'),
      kind:s('Type of performance',{enum:['song','speech']}),
      cuts:{type:'array',minItems:1,maxItems:12,items:{type:'array',minItems:2,maxItems:2,items:{type:'number'}},description:'Source [from,to] in seconds, in edit order. Required for detail, otherwise defaults to the first four seconds.'},
      fps:n('12..30 integer frames per second, default 30. Detail requires the native constant frame rate.'),
      audio:b('Keep sound from the recording. Defaults to true for speech and false for song.'),
      text:b('Also save a gzipped ASCII stream, one page per frame separated by form feeds.')},
    [],async a=>{
      const kind=a.kind??'song'
      if(!a.file)return [txt({status:'needs_recording',ask:brief[kind],framing:brief.framing})]
      if(!a.project||!a.name||!/^[a-zA-Z0-9][\w-]{0,59}$/.test(a.name)||!/^assets\/[^/]+\.(mov|mp4|m4v|webm|mkv)$/i.test(a.file))
        throw new Error('performance: provide project, imported video and a new simple name')
      if(a.contours)return [txt(await contourPass(dir(a.project),a.file,a.name,a.cuts,a.fps))]
      if(a.detail)return [txt(await actingPass(dir(a.project),a.file,a.name,a.cuts,a.fps))]
      const at=f=>inside(a.project,f),file=at(a.file),info=await probe(file)
      const audio=a.audio??(kind==='speech'&&info.audio)
      if(audio&&!info.audio)throw new Error('performance: no audio in this take')
      const base='assets/'+a.name,ref=base+'.performance.json',sound=base+'.performance.flac',ascii=base+'.ascii.txt.gz'
      for(const f of [ref,...(audio?[sound]:[]),...(a.text?[ascii]:[])]){
        if(fs.existsSync(at(f)))throw new Error('performance: '+f+' exists. Choose a new name.')
      }
      const fps=a.fps??30
      const track=await measurePerformance(file,a.file,a.cuts??[[0,Math.min(4,info.seconds)]],fps)
      const report=review(track)
      const [w,h]=track.size,z=Math.min(1080/Math.max(w,h),800/Math.min(w,h))
      const size=[Math.max(256,8*Math.round(w*z/8)),Math.max(256,2*Math.round(h*z/2))]
      const data={size,fps,duration:track.frames.length/fps,pictures:{take:{clip:a.file,performance:ref,cell:6}},acts:[{picture:'take'}]}
      if(audio){
        await cutAudio(file,track,at(sound))
        data.music={file:sound}
      }
      if(a.text)await archive(file,track,at(ascii))
      fs.writeFileSync(at(ref),JSON.stringify(track),{flag:'wx'})
      return [txt({track:ref,...(a.text?{ascii}:{}),report,data,
        next:audio?'Review the joined sound and facial details before render.':'Silent edit. Set the approved audio and music.start only after synchronising.',
        warnings:report.gapCount?['Review tracking gaps. The original frames, including any other faces, remain visible.']:[]})]
    })
}
