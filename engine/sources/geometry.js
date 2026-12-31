import fs from 'node:fs'
import path from 'node:path'
import {createCanvas} from '@napi-rs/canvas'
import {geometryPlayer,validateGeometry} from '../core/geometry-player.js'

export function readGeometry(s,base){
 if(typeof s.geometry!=='string'||!/^assets\/[\w-]+\.geo\.json$/.test(s.geometry))throw Error('Use assets/name.geo.json')
 const file=path.join(base,s.geometry),st=fs.lstatSync(file)
 if(!fs.lstatSync(base).isDirectory()||!fs.lstatSync(path.dirname(file)).isDirectory()||!st.isFile()||st.size>4e6)throw Error('Use local geometry up to 4 MB')
 return JSON.parse(fs.readFileSync(file,'utf8'))
}
export default {name:'geometry',key:'geometry',about:'Draw a local contour, terrain, branching structure or articulated chain.',
 async check(s,{base}){validateGeometry(readGeometry(s,base),s)},
 async open(s,{W,H,base}){
  const doc=readGeometry(s,base),draw=geometryPlayer(doc,s,createCanvas(W,H))
  return {alpha:true,still:doc.kind==='trace_outline',async frame(t){return draw(t)},async close(){}}
 }
}
