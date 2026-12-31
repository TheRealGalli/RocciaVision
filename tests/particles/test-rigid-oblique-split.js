// Isolate the change of topology from the off-centre impact itself. Compare
// with an unbroken box at the same tick, after the same sphere impulse.
import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const add=(a,b,s=1)=>a.map((v,k)=>v+s*b[k])
const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
function rotate(q,r){
 const v=q.slice(0,3),t=cross(v,r)
 return add(add(r,t,2*q[3]),cross(v,t),2)
}

// Tensor product Gauss quadrature integrates these quadratic quantities
// exactly over a uniform box. Avoid the engine's axis and momentum helpers.
function integrate(boxes,origin){
 let mass=0,first=[0,0,0],linear=[0,0,0],angular=[0,0,0],kinetic=0
 const inertia=Array(9).fill(0)
 for(const b of boxes){
   const dm=b.mass/8
   for(let i=0;i<8;i++){
     const arm=rotate(b.rotation,b.box.map((h,k)=>(i>>k&1?1:-1)*h/Math.sqrt(3)))
     const x=add(b.position,arm),r=add(x,origin,-1)
     const v=add(b.velocity,cross(b.angularVelocity,arm))
     mass+=dm
     first=add(first,x,dm)
     linear=add(linear,v,dm)
     angular=add(angular,cross(x,v),dm)
     kinetic+=.5*dm*dot(v,v)
     for(let j=0;j<3;j++)for(let k=0;k<3;k++)
       inertia[3*j+k]+=dm*((j===k?dot(r,r):0)-r[j]*r[k])
   }
 }
 return {mass:[mass],first,linear,angular,kinetic:[kinetic],inertia}
}

const centre=[1,-.3,.55],drift=[.2,-.08,.12],edges=[0,.15,.42,.71,1]
const recipe={hz:240,iterations:10,gravity:[0,0,0],floor:null,bodies:[
 {id:'ball',radius:.24,mass:1.9,position:add(centre,[-2,.35,.2]),velocity:add(drift,[8,0,0]),restitution:.15},
 {id:'rock',size:[1.2,1.3,1.4],rotation:[.1,.2,.3,.85],mass:2,position:centre,
   velocity:drift,angularVelocity:[.3,-.6,.2],restitution:.1}]}
const worst={}
function near(kind,a,b){
 const error=Math.abs(a-b)
 worst[kind]=Math.max(worst[kind]??0,error)
 assert(error<1e-11,kind+': '+a+' differs from '+b)
}
for(const progressive of [false,true]){
 const whole=createGranular(recipe).prime()
 const w=createBreakWorld(recipe,{body:'rock',mode:'groups',firstPart:7,energy:15,
   cuts:[[],edges.slice(1,-1),[]],bonds:{radius:.05},separation:0,accumulate:progressive,progressive})
 const slab=whole.bodies[1]
 let before
 for(let tick=0;tick<=40;tick++){
   if(tick){whole.step();w.step()}
   const cells=w.bodies.filter(b=>b.id!=='ball')
   assert.equal(cells.length,4)
   for(const [i,b] of cells.entries()){
     assert.equal(b.id,'fragment-'+(7+i))
     const fraction=edges[i+1]-edges[i],mass=2*fraction,size=[1.2,1.3*fraction,1.4]
     near('mass',b.mass,mass)
     for(let k=0;k<3;k++){
       near('size',2*b.box[k],size[k])
       near('principal',b.moments[k],mass*(size[(k+1)%3]**2+size[(k+2)%3]**2)/12)
     }
   }
   const actual=integrate(cells,slab.position),expected=integrate([slab],slab.position)
   for(const [key,values] of Object.entries(expected))values.forEach((v,k)=>near(key,actual[key][k],v))
   if(!w.breaks.length){before=actual;continue}
   const [cut]=w.breaks
   assert.equal(cut.tick,tick)
   assert.equal(cut.on,'ball')
   assert.equal(cut.partial,true)
   assert.equal(cut.separationEnergy,0)
   assert.deepEqual(cut.groups,[[7,8,9],[10]])
   assert(cut.normal.every(v=>Math.abs(v)>.2),'impact must be oblique')
   assert(Math.hypot(...add(actual.linear,before.linear,-1))>1,'expected a real collision impulse')
   assert(Math.hypot(...add(slab.angularVelocity,recipe.bodies[1].angularVelocity,-1))>1,'spin must change')
   const ball=w.bodies.find(b=>b.id==='ball')
   for(const k of ['position','velocity','angularVelocity'])assert.deepEqual(ball[k],whole.bodies[0][k])
   break
 }
 assert.equal(w.breaks.length,1)
}
console.log('Oblique partial split · maximum absolute errors',worst)
