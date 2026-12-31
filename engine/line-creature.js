// A jointed, stylized jellyfish. One set of rest strokes, no pose caches.
// The bell and the arms share their attachment points but not their scales.
import {parse} from './formula.js'

const {sin,cos,PI}=Math,tau=2*PI
const fail=m=>{throw Error('creature: '+m)}
const short=x=>+x.toFixed(7)
function range(x,a,b,name){
 if(!Number.isFinite(x)||x<a||x>b)fail(name+' must be in '+a+'..'+b)
}
function formula(x,name){
 if(Number.isFinite(x))return '('+x+')'
 if(typeof x!=='string'||!x.trim()||x.length>180)fail(name+' needs a number or a short formula')
 parse(x)
 return '('+x+')'
}

export function prepareCreature(layer){
 const spec=layer?.source?.creature
 if(spec===undefined)return layer
 if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('expected an object')
 if(Object.keys(layer.source).some(k=>k!=='creature'))fail('use layers for additional sources')
 if(layer.set?.motion!==undefined)fail('use phase and pulse to direct the generated joints')
 for(const k of Object.keys(spec))if(!['kind','height','at','color','accent','width','tentacles','phase','pulse','period'].includes(k))
   fail('unknown field '+k)
 const {kind='jellyfish',height:h=500,at=[0,0,0],width=h*.004,
   color='#a9eaff',accent='#ff6142',tentacles:n=6,phase='beat',pulse,period=2}=spec
 if(kind!=='jellyfish')fail('kind must be jellyfish')
 range(h,40,1200,'height');range(width,.05,30,'width');range(period,.5,16,'period')
 if(!Array.isArray(at)||at.length!==3||!at.every(x=>Number.isFinite(x)&&Math.abs(x)<=900))fail('at needs an XYZ centre')
 if(!Number.isInteger(n)||n<3||n>10)fail('tentacles must be an integer in 3..10')
 for(const c of [color,accent])if(typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))fail('use #rrggbb colours')
 const strokes=[],motion=[]
 const pt=(x,y,z)=>[x,y,z].map((v,d)=>short(at[d]+h*v))
 const polar=(a,r,y)=>pt(r*cos(a),y,r*sin(a))
 const rim=.197,radius=.328
 const origin=pt(0,rim,0)
 const a='(tau*'+formula(phase,'phase')+'/'+period+')'
 // Brief squeeze and slower refill. A score signal can take over part of
 // the contraction without interrupting the underlying travelling wave.
 const squeeze='(.5+.5*cos('+a+'+.45*sin('+a+')))'
 const drive=pulse===undefined?squeeze:'(.62*'+squeeze+'+.38*clamp('+formula(pulse,'pulse')+',0,1))'
 const scale='(1-.12*'+drive+')'
 const shift=(q,f)=>short(q*h)+'*'+f
 motion.push({firstPart:0,name:'core',pivot:origin,
   shift:[shift(.033,'sin(.5*'+a+')'),shift(.044,'sin('+a+'-.58)'),0],
   rotate:['6*sin('+a+'-.8)','9*sin(.5*'+a+')','4*cos(.5*'+a+')']})
 motion.push({firstPart:1,name:'bell',parent:'core',pivot:origin,
   scale:[scale,'1/('+scale+'^2)',scale]})
 const arc=(part,points,ink,w)=>strokes.push({part,points,cubic:true,color:ink,width:width*w})
 const ring=(part,r,y,ink,w)=>strokes.push({part,ellipse:{center:pt(0,y,0),radii:[h*r,h*r],plane:'xz'},color:ink,width:width*w})
 // The inner lantern stays suspended from the central pivot. Four
 // meridional loops define it from every direction.
 for(let i=0;i<4;i++){
   const t=i*PI/2
   arc(0,[pt(0,rim+.118,0),polar(t,.102,rim+.096),polar(t,.06,rim-.005),pt(0,rim-.047,0)],accent,1.05)
 }
 ring(0,.044,rim+.038,accent,.65)
 ring(1,radius,rim,color,1.15)
 ring(1,.316,rim+.035,color,.54)
 // Three folded oral streamers turn around the glowing axis, inside the
 // longer arms. A different pitch for each fold keeps the profile open.
 for(let i=0;i<3;i++){
   const points=Array.from({length:41},(_,k)=>{
     const u=k/40
     return polar(tau*(i/3+u*(1.16+.11*i)),.052*sin(PI*u)*(.9+.16*sin(4*PI*u)),
       rim-.047-u*(.19+.033*i))
   })
   strokes.push({part:0,points,color:accent,width:width*.62})
 }
 // Each arm has a rib above its root. The scallops fit the same rim.
 const ribs=n<6?n*3:n*2,theta=i=>tau*i/n+.19
 for(let i=0;i<ribs;i++){
   const t=theta(i*n/ribs),u=t+tau/ribs
   const base=polar(t,radius,rim)
   arc(1,[base,polar(t,.308,rim+.185),polar(t,.17,rim+.266),pt(0,rim+.266,0)],color,.73)
   arc(1,[base,polar(t+(u-t)*.24,.337,rim-.042),polar(u-(u-t)*.24,.337,rim-.042),
     polar(u,radius,rim)],color,.85)
 }
 // Each arm inherits the rigid pose of the core. Translate its first
 // pivot by the scaled rim displacement. Subsequent links rotate about
 // their shared endpoint in the parent's frame, preserving arc lengths.
 const links=Math.min(5,Math.floor(30/n))
 for(let i=0;i<n;i++){
   const t=theta(i),length=.62+.078*cos(2*t+.45)
   const tip=k=>{
     const u=k/links
     return polar(t+.17*u*u,radius*(1-.42*u)+.038*sin(t+tau*u)*u,rim-length*u)
   }
   let start=tip(0),parent='core'
   for(let j=0;j<links;j++){
     const end=tip(j+1),id=motion.length,name='arm'+(i+1)+'_'+(j+1)
     const lag=short(.2+1.18*j+.57*sin(t)),bend=short((j===0?9:13)+1.2*j)
     const radial=bend+'*sin('+a+'-('+lag+'))'
     const sweep=short(4+1.1*j)+'*cos(.5*'+a+'+('+short(t-.8*j)+'))'
     const joint={firstPart:id,name,parent,pivot:start,rotate:[
       short(-sin(t))+'*'+radial,0,short(cos(t))+'*'+radial+'+'+sweep]}
     if(!j)joint.shift=start.map((v,d)=>d===1?0:short(v-origin[d])+'*('+scale+'-1)')
     motion.push(joint)
     const control=(u,w)=>start.map((x,d)=>short(x+(end[d]-x)*u+
       [cos(t),0,sin(t)][d]*w*h))
     const bow=.022*sin(1.7*j+t)
     arc(id,[start,control(.32,bow),control(.68,-bow),end],color,1.2-.67*j/links)
     if(j===0)arc(id,[start,control(.27,bow-.028),control(.72,-bow-.028),end],color,.65)
     if(j===links-1)strokes.push({part:id,ellipse:{center:end,radii:[.006*h,.01*h]},color:accent,width:width*.78})
     start=end;parent=name
   }
 }
 return {...layer,source:{strokes},set:{...layer.set,motion}}
}
