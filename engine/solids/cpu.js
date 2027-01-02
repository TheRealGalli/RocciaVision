import {buildWorld} from './geometry.js'
import {makeShader} from './shade.js'
import {renderPixels} from './cpu-raster.js'

// A normalized scene at one instant. Timeline evaluation belongs to the caller.
export async function renderCPU(scene,options={}) {
  const {signal,region}=options
  if (signal) {
    // An immediate abort after calling renderCPU must also cancel tiny frames.
    await Promise.resolve()
    signal.throwIfAborted()
  }
  const world=buildWorld(scene.objects)
  return renderPixels(scene,makeShader(scene,world),signal,region)
}
