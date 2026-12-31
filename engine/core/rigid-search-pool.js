// A bounded trial already knows its cost and impact. Only branches
// entering the next leg need a second flight, its two settling ticks
// and a saved world. The final replay of the finished recipe is separate.
export function rigidSearchPool({beam,goal,fly,bounded,terminal}){
 const rows=[]
 function finish(state,best,last=false){
   const {kick}=best,r=last?best:fly(state,kick,goal,true)
   const velocity=kick.slice(0,3),angularVelocity=kick.slice(3)
   const push={time:state.at.time,velocity,angularVelocity}
   const landing={time:goal.time,on:goal.on,error:r.error,speed:r.hit.speed,tilt:r.hit.tilt,
     push:Math.hypot(...velocity),spin:Math.hypot(...angularVelocity),cost:r.cost}
   return {at:r.at,before:r.before,on:r.on,cost:state.cost+r.cost,
     kicks:[...state.kicks,push],land:[...(state.land??[]),landing]}
 }
 function add(state,best){
   // Author callbacks can have side effects. Launch at tick zero also
   // primes existing contacts before kicks. Keep both evaluation orders.
   if(!bounded||!state.at.tick)rows.push(finish(state,best))
   else rows.push({state,best,cost:state.cost+best.cost})
 }
 function take(){
   // Preserve the insertion order of ties. No further random draws.
   rows.sort((a,b)=>a.cost-b.cost)
   const last=bounded&&terminal
   return rows.slice(0,last?1:beam).map(row=>row.best?finish(row.state,row.best,last):row)
 }
 return {add,take}
}
