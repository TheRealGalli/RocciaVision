import assert from 'node:assert/strict'
import {openVideo,closeChip} from '../../engine/video.js'

// A single WebGPU pipeline spans all three room forms, the flight and the
// round trip. There is only one hit. Its nearest tile is 127 units away.
let v
try{
 v=await openVideo({
  duration:12,size:[264,330],music:{timing:{hits:{kick:[[1,1]]}}},
  acts:[{world:'room',light:{glow:0,whiteGlow:0},marks:{shape:'letters',pixels:.85},
    camera:{z:'-2900*(smooth(6,8,t)-smooth(8,9.8,t))'},
    set:{speed:1000,wave:'1-smooth(2,2.4,t)',form:'smooth(3,4,t)+smooth(4,5,t)-2*smooth(5,6,t)',
      levels:'4-4*smooth(10,11,t)'}}]
 })
 const frame=async t=>Buffer.from(await v.pixels(t))
 const lit=b=>b.filter((x,i)=>i%4===1&&x>18).length
 const start=await frame(.5)
 assert(lit(start)>2500)
 assert(start.equals(await frame(1.05)),'kick precedes the first slab')
 assert(!start.equals(await frame(1.7)),'kick must reach the walls')
 assert(start.equals(await frame(2.8)),'wave release must restore the room')
 const hall=await frame(4),maze=await frame(5)
 assert(!start.equals(hall)&&!hall.equals(maze)&&!start.equals(maze))
 const flight=await frame(8)
 assert(lit(flight)>1700&&!start.equals(flight),'inside the nave')
 assert(start.equals(await frame(10)),'unchanged addresses on return')
 assert(!start.equals(await frame(11.5)),'recursive apertures must change the architecture')
 assert(flight.equals(await frame(8)),'reproducible after seek')
 console.log('Room OK · nave, hall, maze, delayed impulse, recursive panels, flight and return')
}finally{
 await v?.free()
 closeChip()
}
