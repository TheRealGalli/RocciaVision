// One short reply, in seconds from the start of speech. No wall clock, I/O or audio.
// The caller chooses the delivery. There is no emotion inference from text or images.
import {songWords} from './core/cast.js'
import {packRig} from './core/face-rig.js'
import {compileFace} from './core/face.js'

const gestures = {
  question: {focus:-.76, brow:1, smile:.18},
  explain:  {focus:-.38, brow:.48, smile:.05},
  welcome:  {focus:.12, brow:.64, smile:.82}
}
export const intents = Object.freeze(Object.keys(gestures))

export function visualTurn(words, {intent='question'}={}) {
  if (!intents.includes(intent)) throw Error('face.intent: choose '+intents.join(', '))
  const {focus,brow,smile}=gestures[intent]
  const ordered=songWords(words).sort((a,b)=>a.from-b.from)
  const start=ordered[0].from, end=ordered.at(-1).to
  if (start<0 || end>120) throw Error('face.intent: supply a short turn within 0–120 seconds')
  const {poses}=compileFace({words:ordered}) // validate, then place the accent on a vowel
  let gap=0, next=0
  for (let i=1;i<ordered.length;i++) {
    const d=ordered[i].from-ordered[i-1].to
    if (d>=.26 && d>gap) { gap=d; next=i }
  }
  // Prefer a pause. In continuous speech the blink follows the last syllable.
  const blink=next ? ordered[next].from-gap/2 : end+.13
  const pivot=next ? ordered[next].from : start+(end-start)*.45
  const vowel=poses.find(p=>p.from>=pivot && ['A','EI','OU'].includes(p.shape))
  const accent=vowel ? (vowel.from+vowel.to)/2 : (pivot+end)/2
  const focusAt=next ? (ordered[next-1].from+ordered[next-1].to)/2 : start+(accent-start)*.3
  const duration=end+.45
  const expressions=[
    {t:start,brow:0,smile:0},
    {t:focusAt,brow:focus,smile:0},
    {t:blink-.09,blink:0},
    {t:blink,blink:1},
    {t:blink+.13,blink:0},
    {t:accent,brow,smile},
    {t:duration,brow:0,smile:0}
  ].sort((a,b)=>a.t-b.t)
  return {track:{words:ordered,expressions},duration,times:[focusAt,blink,accent].sort((a,b)=>a-b)}
}

// Live say supplies one clock for the entire reply, even when a mask arrives
// halfway through. Leave all manually timed masks and other acts untouched.
export function speakingMoments(moments, words) {
  let faceTiming
  const prepared=moments.map(moment=>{
    const {act}=moment, face=act.set?.face
    if (!face || !Object.hasOwn(face,'intent')) return moment
    if (act.world!=='model' || !act.set.scene || Object.keys(face).some(k=>!['intent','rig'].includes(k)))
      throw Error('live: a speaking mask needs a model scene and set.face with only intent and optional rig')
    packRig(face.rig)
    const timed=words.some(w=>w.t0!==undefined || w.t1!==undefined)
    // Browser speech has no timings at enqueue time. Use the same estimate
    // as the drawing scheduler. Never fill gaps in a partially timed take.
    faceTiming=timed ? 'voice' : 'estimated'
    const list=timed ? words : words.map(({w},i)=>({w,t0:i*.4,t1:(i+1)*.4}))
    const {track}=visualTurn(list,face)
    if (face.rig!==undefined) track.rig=face.rig
    return {...moment,followVoice:true,act:{...act,set:{...act.set,face:track}}}
  })
  return {moments:prepared,...(faceTiming ? {faceTiming} : {})}
}
