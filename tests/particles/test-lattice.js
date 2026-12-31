import assert from 'node:assert/strict'
import {openVideo,closeChip,worlds} from '../../engine/video.js'

const W=264,H=330
const fixed={cols:8,rows:8,spacing:198,speed:1000,unison:0,voice:0}
const shot=(from,set,camera={})=>({world:'lattice',from,light:{glow:0,whiteGlow:0},travel:{cut:true},set:{...fixed,...set},camera})
const front={turn:0,tilt:0}
const acts=[
  shot(0,{}),
  shot(3,{unison:1,wave:0}),
  shot(6,{track:4}),
  shot(9,{wave:0,net:'smooth(0,.35,p)*(1-smooth(.65,.93,p))',diagonal:1}),
  shot(12,{net:1,diagonal:1,cols:24,rows:20,spacing:130,tilt:90,z:-830,drift:.38,sag:.2},front),
  shot(15,{net:1,bend:1,cols:32,rows:36,spacing:115,twist:1.5,y:-586,drift:.22},front)
]
let v
try{
  assert((await worlds()).lattice.set.unison)
  const timing={hits:{kick:[1,4,7],snare:[8]}}
  v=await openVideo({size:[W,H],duration:18,music:{timing},acts})
  const frame=async t=>Buffer.from(await v.pixels(t))
  const lit=a=>a.reduce((n,x,k)=>n+Number(k%4===1&&x>20),0)
  const difference=(a,b)=>a.reduce((s,x,k)=>s+Math.abs(x-b[k]),0)
  const board=await frame(.5)
  assert(lit(board)>3000)
  // Closest tile centre lies 140 units from the source. It must remain
  // still for .14 s, independent of the positions of individual points.
  assert(board.equals(await frame(1.09)))
  assert(difference(board,await frame(1.35))>50000)
  assert(board.equals(await frame(.5)))
  // The synchronous channel moves all slabs without waiting for travel.
  assert(board.equals(await frame(3.55)))
  assert(difference(board,await frame(4.09))>50000)
  const silent=await frame(6.65)
  assert(silent.equals(await frame(7.5)),'snare channel must ignore the kick')
  assert(difference(silent,await frame(8.35))>50000)
  const tiles=await frame(9)
  const mesh=await frame(10.5)
  assert(difference(tiles,mesh)>50000)
  assert(tiles.equals(await frame(11.999)),'the floor did not return to its initial shape')
  const web=await frame(12.6),tunnel=await frame(16)
  assert(lit(web)>3000&&lit(tunnel)>3000)
  assert(difference(web,tunnel)>50000)
  assert(web.equals(await frame(12.6)),'seeking must preserve the wire addresses')
  console.log('Lattice OK · delayed impact, synchronous lift, channel selection, reversible tiles, backdrop and tunnel')
}finally{await v?.free();closeChip()}
