import {compileFace} from './face.js'

// The page knows the actual start only after the stage and audio have loaded.
export function speechAct(moment,start) {
  const {act}=moment
  if (!moment.followVoice) return act
  return {...act,set:{...act.set,face:{...act.set.face,offset:start}}}
}

// A model uploads the rig, never the word times or expressions (uniforms).
// Validate before a cache hit too, otherwise a malformed new track could
// survive prepare() and fail much later on the first frame.
export function liveGeometry(layer) {
  const {given}=layer
  if (layer.B.name!=='model' || given.face===undefined) return given
  compileFace(given.face)
  return {...given,face:{rig:given.face.rig}}
}
