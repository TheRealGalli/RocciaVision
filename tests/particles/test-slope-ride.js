import assert from 'node:assert/strict'
import {slopeRide,spline} from '../../engine/core/slope-ride.js'
const straight=spline([[0,0],[500,0],[1000,0]]),near=(a,b,e,m)=>assert.ok(Math.abs(a-b)<=e,`${m}: ${a} vs ${b}`)
// a straight ramp without friction gains the exact speed
const k=-.3,ramp=slopeRide({height:(x,y)=>k*y,line:straight,from:0,speed:100,gravity:1000,friction:0,carve:0,duration:1})
near(ramp.rows.at(-1).speed,100+1000*.3/Math.hypot(1,.3),.05,'ramp speed')
// energy: friction only removes it
const dune=(x,y)=>60*Math.sin(y/140)-.1*y,run=slopeRide({height:dune,line:spline([[0,0],[300,80],[700,-90],[1200,60]]),from:0,speed:700,gravity:2000,friction:.1,carve:.1,duration:1})
let last=Infinity;for(const r of run.rows){const e=.5*r.speed**2+2000*r.z;assert.ok(e<=last+60,'energy');last=e}
// leaving a sharp edge gives a true parabola and the landing time of free fall
const edge=(x,y)=>y<200?.2*y:40-300,jump=slopeRide({height:edge,line:straight,from:0,speed:600,gravity:2000,friction:0,carve:0,jumps:[[150,260]],duration:1.2})
const [leave,land]=jump.events;assert.equal(leave.type,'leave');assert.equal(land.type,'land')
const w=leave.speed*Math.sin(leave.angle*Math.PI/180);near(land.t-leave.t,(w+Math.sqrt(w*w+2*2000*300))/2000,.01,'air time')
// braking stops at the chosen place
const halt=slopeRide({height:()=>0,line:straight,from:0,speed:500,gravity:2000,friction:0,carve:0,stop:{t:.4,y:400},duration:2})
near(halt.rows.at(-1).y,400,1.5,'stop');near(halt.rows.at(-1).speed,0,1e-6,'rest')
assert.throws(()=>spline([[0,0],[0,1],[1,1]]),/slopeRide/);assert.throws(()=>slopeRide({height:edge}),/slopeRide/)
console.log('Slope ride OK · ramp, energy, parabola, landing, stop')

// Spline checks across unevenly spaced stations. Matching the values alone
// would not detect a missing forward-elimination term in the tridiagonal solve.
{
 const stations=[[0,0],[1,1],[2.5,-1],[4,2],[9,0]],curve=spline(stations)
 for(const [y,x] of stations){
  near(curve(y)[0],x,1e-12,'station')
  for(const j of [1,2])near(curve(y-1e-7)[j],curve(y+1e-7)[j],1e-5,'spline derivative '+j)
 }
 assert.deepEqual(spline([[0,1],[1,3]])(-2),[-3,2,0])
 for(const bad of [[],[null,null],[[0,0],[1]],[[0,0],[Infinity,0]]])assert.throws(()=>spline(bad),/slopeRide/)
}
const base={line:straight,height:()=>0,speed:5,from:0,gravity:9.81,friction:0,duration:1,fps:60}
// Changing only the length unit does not alter event times or trajectory.
{
 const simulate=scale=>slopeRide({...base,line:spline([[0,0],[5*scale,scale],[12*scale,-scale],[18*scale,0]]),
  height:(x,y)=>-.2*y+.08*x,gravity:9.81*scale,speed:5*scale,friction:.08,carve:.12})
 const metres=simulate(1)
 for(const scale of [1000,.001]){
  const other=simulate(scale)
  for(const [i,row] of metres.rows.entries())
   for(const k of ['x','y','z','vx','vy','vz','speed','side'])near(other.rows[i][k]/scale,row[k],1e-7,'scale '+k)
 }
 const drive=slopeRide({...base,height:(x,y)=>-.2*y,speed:0,fps:2})
 const a=.2*base.gravity/Math.hypot(1,.2)
 near(drive.at(.25).speed,.25*a,1e-8,'from rest')
 near(drive.at(.25).y,.5*.25**2*a/Math.hypot(1,.2),1e-8,'seek')
 const held=slopeRide({...base,height:(x,y)=>-.2*y,speed:0,friction:.3})
 assert.equal(held.rows.at(-1).speed,0)
}
// A one-millimetre drop gives only 14 ms of air. The 40 ms default filters
// it before changing actual state. The same geometry can opt into small hops.
{
 const small={...base,jumps:[[1,3]],height:(x,y)=>y<2?0:-.001}
 const filtered=slopeRide(small)
 assert(!filtered.events.length&&!filtered.rows.some(r=>r.air))
 const allowed=slopeRide({...small,minFlight:0})
 near(allowed.events[1].air,Math.sqrt(.002/9.81),1e-9,'short flight')
 const hop=slopeRide({...small,height:(x,y)=>y<2?0:-.01,fps:1})
 const [takeoff,touch]=hop.events
 assert(!hop.rows.some(r=>r.air)&&hop.at(takeoff.t).air&&!hop.at(touch.t).air)
 near(touch.air,Math.sqrt(.02/9.81),1e-9,'flight interval')
 near(hop.at(takeoff.t+.02).z,-.5*9.81*.02**2,1e-10,'parabolic seek')
 near(touch.impact,9.81*touch.air,1e-9,'touchdown speed')
 near(hop.at(touch.t).z,-.01,1e-10,'restored contact')
 for(const r of allowed.rows)assert.deepEqual(allowed.at(r.t),r)
}
// Brake targets are in longitudinal coordinates. The controller must not
// mutate a shared spec, reverse after a late command, or pump an uphill path.
{
 const spec=Object.freeze({...base,stop:Object.freeze({t:.132,y:2}),line:spline([[0,0],[5,4]]),
  height:(x,y)=>-.3*y,duration:2})
 const run=slopeRide(spec)
 assert.deepEqual(run.rows,slopeRide(spec).rows)
 near(run.rows.at(-1).y,2,1e-7,'diagonal stop')
 const bend=slopeRide({...base,line:spline([[0,0],[4,2],[9,0]]),height:(x,y)=>-.5*y,duration:4,stop:{t:.2,y:6}})
 assert.equal(bend.events.at(-1).reason,'target')
 near(bend.events.at(-1).y,6,1e-9,'bend stop')
 const late=slopeRide({...base,stop:{t:.757,y:1}})
 near(late.rows.at(-1).y,.757*5,1e-8,'late command')
 assert.equal(late.events.at(-1).reason,'past-target')
 const uphill=slopeRide({...base,speed:1,height:(x,y)=>y,stop:{t:0,y:2}})
 near(uphill.rows.at(-1).y,.5/9.81,1e-8,'passive energy limit')
 const step=slopeRide({...base,height:(x,y)=>y>1?10:0})
 near(step.rows.at(-1).y,1,1e-8,'step contact')
 assert.equal(step.rows.at(-1).z,0)
}
{
 for(const [duration,expectedRows] of [[.07,8],[.001,2],[.205,22]]){
  const r=slopeRide({...base,start:3,duration,fps:100})
  assert.equal(r.rows.at(-1).t,3+duration)
  assert.equal(r.rows.length,expectedRows)
  assert.deepEqual(r.at(-1000),r.rows[0])
  assert.deepEqual(r.at(1000),r.rows.at(-1))
  assert.throws(()=>r.at(NaN),/slopeRide/)
 }
 for(const bad of [{duration:0},{fps:0},{substeps:.1},{duration:600,fps:500},{substeps:65},
  {duration:60,fps:200,substeps:50},{gradientStep:0},{minFlight:1.1},{stop:{t:0,y:-1}},
  {line:()=>[0,0]},{height:()=>NaN},{jumps:[[2,1]]},{jumps:[null]},{settle:0}]){
  assert.throws(()=>slopeRide({...base,...bad}),/slopeRide/)
 }
}
console.log('Slope ride OK · units, continuous spline, sparse seeks, short hops, controller and validation')
