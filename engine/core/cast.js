// Named masks carry their own geometry and one clock throughout a video.
// This adapter has no I/O. A Music voice can be pasted straight from song_context.
import {goodName} from '../formula.js'

export function songWords(source, start=0) {
  const words = Array.isArray(source) ? source : source?.phrases?.flatMap?.(p=>p?.words ?? [])
  if (!Array.isArray(words) || !words.length)
    throw new Error('words: supply timed music.words or timing.words (one song_context voice with word_timestamps=true)')
  if (!Number.isFinite(start) || start<0) throw new Error('music.start: expected non-negative seconds')
  return words.map((w,i)=>{
    const from = w?.from ?? w?.start_s ?? w?.t0, to = w?.to ?? w?.end_s ?? w?.t1
    if (!Number.isFinite(from) || !Number.isFinite(to)) throw new Error(`music.words[${i}]: missing start or end in seconds`)
    return {text:w.text ?? w.w, from:from-start, to:to-start}
  })
}

export function makeCast(faces={}, music={}, timing={}) {
  if (!faces || typeof faces!=='object' || Array.isArray(faces)) throw new Error('faces: expected a dictionary of named masks')
  const cast = new Map()
  function resolve(track) {
    return track?.words==='song' ? {...track,words:songWords(music.words ?? timing.words, music.start)} : (track && typeof track==='object' && !Array.isArray(track) ? {...track} : track)
  }
  for (const [name,entry] of Object.entries(faces)) {
    goodName(name,'faces')
    if (!entry || typeof entry!=='object' || !entry.scene || !entry.track ||
        typeof entry.track!=='object' || Array.isArray(entry.track) ||
        Object.keys(entry).some(k=>!['scene','track'].includes(k)))
      throw new Error(`faces.${name}: expected {scene, track} with a scene and an expression track`)
    cast.set(name,{scene:entry.scene,face:resolve(entry.track)})
  }
  return (given,where)=>{
    if (typeof given.face==='string') {
      const entry=cast.get(given.face)
      if (!entry) throw new Error(`${where}set.face: unknown mask "${given.face}" in faces`)
      if (given.scene!==undefined) throw new Error(`${where}set.scene: named masks already have a scene in faces`)
      Object.assign(given,entry)
    } else given.face=resolve(given.face)
    if (!given.scene) throw new Error(`${where}set.scene: a face needs a 3D scene or avatar landmarks`)
    if (!given.face || typeof given.face!=='object' || Array.isArray(given.face))
      throw new Error(`${where}set.face: expected a track or a name in faces`)
  }
}
