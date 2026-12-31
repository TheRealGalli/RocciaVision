// Work is measured over a whole tick. Connected impacts share one
// kinetic budget, even if they first touch in different substeps.
// Only simultaneous hits can share a material damage distribution.
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]]
const zero=[0,0,0]
const start=c=>c.group?.start??0
function bySupport(a,b){
 const x=a.left?a.hit.b:a.hit.a,y=b.left?b.hit.b:b.hit.a
 if(x===y)return 0
 if(typeof x!==typeof y)return typeof x<typeof y?-1:1
 return x<y?-1:1
}
const order=(a,b)=>a.hit.time-b.hit.time||start(a)-start(b)||
 a.point[0]-b.point[0]||a.point[1]-b.point[1]||a.point[2]-b.point[2]||bySupport(a,b)

// Each contact is capped by J * incoming speed * (1 - restitution) / 2.
// For a connected set of dynamic bodies the sum is additionally capped by
// the total kinetic loss, with each body counted once in a common frame.
function limit(set,initial,spinEnergy,progressive){
 const bodies=new Set()
 let frame,requested=0
 for(const c of set){
   bodies.add(c.target)
   if(c.other?.active)bodies.add(c.other)
   else{
     const velocity=c.other?.heldVelocity??zero
     // Different prescribed motions can inject work. Keep the existing
     // pair estimates when no single support frame describes the contacts.
     if(frame&&velocity.some((v,i)=>v!==frame[i]))return
     frame=velocity
   }
   // In progressive mode connected pairs can exchange momentum through
   // a third body. An isolated pair loss is then not an upper bound.
   requested+=progressive?c.bound:c.energy
 }
 if(!requested)return
 frame??=initial[set[0].target.index].v
 let loss=0
 for(const body of bodies){
   const before=initial[body.index],u=sub(before.v,frame),v=sub(body.velocity,frame)
   loss+=.5*body.mass*(dot(u,u)-dot(v,v))+before.spin-spinEnergy(body)
 }
 const scale=Math.min(1,Math.max(0,loss)/requested)
 for(const c of set)c.energy=(progressive?c.bound:c.energy)*scale
}

function capComponents(contacts,initial,spinEnergy,progressive){
 // The same striker can touch two already detached islands. Join these
 // contacts for accounting only. Damage still stays local to each island.
 const owner=new Map(),components=new Set()
 for(const c of contacts){
   const a=owner.get(c.target),b=c.other?.active&&owner.get(c.other)
   const set=a||b||[]
   if(a&&b&&a!==b){
     for(const x of b){
       set.push(x);owner.set(x.target,set)
       if(x.other?.active)owner.set(x.other,set)
     }
     components.delete(b)
   }
   set.push(c)
   owner.set(c.target,set)
   if(c.other?.active)owner.set(c.other,set)
   components.add(set)
 }
 for(const set of components)if(set.length>1)limit(set,initial,spinEnergy,progressive)
}

export function simultaneousImpacts(blows,initial,spinEnergy,progressive=true){
 if(blows.length>1){
   if(progressive)blows.sort(order)
   capComponents(blows,initial,spinEnergy,progressive)
 }
 const batches=[]
 for(const c of blows){
   if(!Number.isFinite(c.energy))throw Error('rigid break: non-finite impact energy, check solver scale')
   if(c.energy<=0)continue
   const last=batches.at(-1)
   if(progressive&&last&&last.main.target===c.target&&last.main.hit.time===c.hit.time){
     last.samples.push(c)
     last.available+=c.energy
     // Resolve near ties in the material frame, not by solver iteration.
     if(c.energy>last.main.energy*(1+1e-10))last.main=c
   }else batches.push({main:c,samples:[c],available:c.energy})
 }
 return batches
}

export function contributionList(samples){
 if(samples.length<2)return {}
 return {contributors:samples.map(({hit,left,energy})=>({
   body:left?hit.a:hit.b,on:left?hit.b:hit.a,energy
 }))}
}
