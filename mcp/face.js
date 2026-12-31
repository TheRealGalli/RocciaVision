// One read-only tool: inspect a reference, derive a track from annotated frames,
// or rehearse a performance at precise times before committing it to a video.
import {readFileSync} from 'node:fs'
import {loadImage} from '@napi-rs/canvas'
import {inside} from '../engine/project.js'
import {analyzeFaceReference,fitMaskRig} from '../engine/face-reference.js'
import {compileFace,sampleFace} from '../engine/core/face.js'
import {packRig} from '../engine/core/face-rig.js'
import {alignVoice} from '../engine/core/vocal-align.js'
import {captureFace} from '../engine/face-capture.js'
import {avatarRig} from '../engine/core/avatar-rig.js'
import {intents,visualTurn} from '../engine/visual-agent.js'
import {songWords} from '../engine/core/cast.js'

const point={type:'array',minItems:2,maxItems:2,items:{type:'number'}}
const group=(n,description)=>({type:'array',description,minItems:n,maxItems:n,items:point})
const features={
  eyes:group(2,'Outer corners, left then right as seen in the image'),
  lids:group(4,'Upper/lower on the left, then upper/lower on the right'),
  brows:group(2,'Centres of the brows, left then right'),
  mouth:group(4,'Left corner, right corner, upper then lower inner edge at centre')
}
const neutral={type:'object',properties:features,additionalProperties:false,required:Object.keys(features)}
const frames={type:'array',minItems:1,maxItems:600,items:{...neutral,properties:{
  ...features,t:{type:'number',description:'Video seconds, increasing'},
  shape:{type:'string',enum:['MBP','A','EI','OU','FV','REST']}
},required:[...neutral.required,'t']}}
const series={type:'object',properties:{neutral,frames},required:['neutral','frames'],additionalProperties:false}

export function registerFace(tool,{proj,s,n,b,img,txt}) {
  tool('face','Rehearse a 3D mask or photo avatar',
    'For actual singing, speech, smile or teeth, ask for the recorded passage and use performance. This tool is for pose studies. Read guide "face". Inspect an imported mask image (project + file), measure annotated frontal frames (reference), or preview a track with optional Music voice timings. For world avatar, supply avatar landmarks for the target photograph. Returns scene and a reusable face track, mouth intervals and samples. On macOS add capture to project + file for local landmarks on a photo or motion on a video. No project files written.',
    {template:b('Return the example mask scene and performance for write. Use this flag alone.'),project:proj,file:s('Imported PNG, JPEG or WebP under assets/'),
      capture:{type:'object',description:'macOS local Vision. Empty object for a still. Video default 4 seconds at 15 fps. Max 600 samples.',
        additionalProperties:false,properties:{from:n('Start in source seconds'),seconds:n('Length in seconds'),
          fps:n('Whole samples per second',{minimum:5,maximum:30}),neutralAt:n('Neutral time relative to the selected excerpt')}},
      reference:{...series,properties:{neutral,frames,end:n('End of last pose in seconds'),rendered:series}},
      avatar:{type:'object',description:'Target photo anchors in original pixels. Set glasses to protect the frame.',
        properties:{size:point,neutral,nose:point,chin:point,glasses:{type:'boolean'}},
        required:['size','neutral','nose','chin'],additionalProperties:false},
      target:{type:'object',description:'Level orthographic front view of the neutral target mask, for estimating rig coordinates',
        properties:{neutral,bounds:{type:'array',items:{type:'number'},minItems:4,maxItems:4,description:'Whole model [left,top,width,height]'}},
        required:['neutral','bounds'],additionalProperties:false},
      intent:s('Visual agent gesture from timed words. Read guide visual-agent.',{enum:intents}),
      track:{type:'object',description:'Optional words, poses, expressions, rig and offset as in set.face'},
      voice:{type:'object',description:'One song_context voice with phrases[].words[], word_timestamps=true'},
      signal:{type:'object',description:'Isolated voice levels on the video clock after trimming. Use with voice or track.words.',
        required:['fps','values'],additionalProperties:false,properties:{fps:{type:'number',minimum:10,maximum:2000},
          values:{type:'array',minItems:1,maxItems:120000,items:{type:'number',minimum:0,maximum:1}}}},
      start:n('Seconds trimmed at the start of the Music voice only'),
      times:{type:'array',maxItems:120,items:{type:'number'},description:'Video seconds to sample'}},
    [],async a=>{
      if(a.template){
        if(Object.keys(a).length!==1)throw new Error('face: template must be used alone')
        const read=name=>JSON.parse(readFileSync(new URL('../examples/'+name+'.json',import.meta.url),'utf8'))
        return [txt({maschera:read('maschera'),performance:read('videoclips/maschera-voce'),
          next:'write the scene as maschera, sketch and review, then write performance under a different name'})]
      }
      if(a.capture!==undefined){
        if(!a.project || !/^assets\/[^/]+\.(png|jpe?g|webp|mov|mp4|m4v|webm)$/i.test(a.file) ||
           !a.capture || typeof a.capture!=='object' || Array.isArray(a.capture) ||
           Object.keys(a).some(k=>!['project','file','capture'].includes(k)))
          throw new Error('face: capture needs a project and one imported photo or video under assets/')
        const file=inside(a.project,a.file)
        const still=/\.(png|jpe?g|webp)$/i.test(a.file)
        if(still && Object.keys(a.capture).length)throw new Error('face: supply an empty capture object for a photo')
        const image=still?await loadImage(file):null
        const result=await captureFace(file,a.capture,image?[image.width,image.height]:null)
        compileFace(result.face)
        return [txt(result)]
      }
      if(a.file!==undefined || a.project!==undefined) {
        if(!a.project || !/^assets\/[^/]+\.(png|jpe?g|webp)$/i.test(a.file) ||
            Object.keys(a).some(k=>k!=='project' && k!=='file'))
          throw new Error('face: inspect with project and file alone, e.g. assets/mask.png')
        const image=await loadImage(inside(a.project,a.file))
        return [img(image,{long:1200,kb:500}),txt({original:[image.width,image.height],
          points:'Use the same image coordinates for all 12 points in one frame, y down. Each frame has its own scale.'})]
      }
      if(a.reference && (a.track || a.voice)) throw new Error('face: measure a reference separately from a track or voice')
      if(a.start!==undefined && !a.voice) throw new Error('face: start needs voice')
      if(!a.reference && !a.track && !a.voice && !a.target && !a.avatar) throw new Error('face: supply reference, avatar, target, track, voice, or project + file')
      const result=a.reference ? analyzeFaceReference(a.reference) : {face:{...a.track}}
      if(a.voice){
        if(result.face.words!==undefined) throw new Error('face: supply voice or track.words once')
        result.face.words=songWords(a.voice,a.start)
      }
      if(a.intent!==undefined){
        const {words,rig,...manual}=result.face
        if(a.reference || a.signal!==undefined || a.avatar || !Array.isArray(words) || Object.keys(manual).length)
          throw Error('face.intent: supply timed track.words or voice, with optional rig. Add manual keys afterwards.')
        const {track,duration,times}=visualTurn(words,{intent:a.intent})
        result.face=rig===undefined?track:{...track,rig}
        result.turn={duration,times}
      }
      if(a.signal!==undefined){
        const {words,...rest}=result.face
        if(a.reference || !Array.isArray(words) || !words.length || Object.keys(rest).some(k=>k!=='rig'))
          throw new Error('face: signal needs voice or track.words with optional rig. Add manual keys after alignment.')
        if(!a.signal || a.signal.values?.length>120000) throw new Error('face: expected up to 120000 voice samples')
        const normalized=songWords(words).map((w,i)=>({...w,probability:words[i].probability}))
        const {poses,expressions,report}=alignVoice(normalized,a.signal)
        result.face={...rest,poses,expressions}
        result.report=report
      }
      if(a.avatar){
        if(a.target || result.face.rig!==undefined)throw new Error('face: use avatar separately from the 3D target and rig')
        avatarRig(a.avatar,1080,1350)
        result.scene={landmarks:a.avatar}
      }
      if(a.target){
        if(result.face.rig!==undefined)throw new Error('face: supply target or track.rig once')
        result.face.rig=fitMaskRig(a.target)
        ;(result.warnings??=[]).push('Estimated from a level front view. Check the mouth, lids and depth cutoff on the rendered mask.')
      }
      packRig(result.face.rig)
      const track=compileFace(result.face)
      const times=a.times ?? result.turn?.times ?? result.measurements?.slice(0,24).map(m=>m.t) ?? []
      return [txt({...result,intervals:track.poses,samples:times.map(t=>({t,...sampleFace(track,t)}))})]
    },true)
}
