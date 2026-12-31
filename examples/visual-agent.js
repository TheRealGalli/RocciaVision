// node examples/visual-agent.js   Prints a silent, editable clip. Keep maschera.json beside it.
import {pathToFileURL} from 'node:url'
import {visualTurn} from '../engine/visual-agent.js'

export const demo=visualTurn([
  {text:'Mi',from:.24,to:.48},
  {text:'senti?',from:.48,to:1.04},
  {text:'Parliamo?',from:1.46,to:2.55}
],{intent:'question'})

export const clip={
  size:[640,800],duration:demo.duration,fps:30,background:'#080706',
  faces:{oro:{scene:'maschera.json',track:demo.track}},
  marks:{cell:[6,8],shape:'letters',pixels:'1-0.58*smooth(1.12,1.48,T)*(1-smooth(2.35,2.95,T))'},
  acts:[{world:'model',set:{face:'oro',size:1110,spin:0,light:-38,high:32,dust:0,shine:.33},camera:{tilt:0}}]
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  process.stdout.write(JSON.stringify(clip,null,2)+'\n')
