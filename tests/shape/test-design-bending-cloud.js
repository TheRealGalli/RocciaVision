// Pure in-memory surfaces. Check both wall and cap normals against the
// tangent of an independently differentiated displacement polynomial.
import assert from 'node:assert/strict'
import {design3d,designCloud,validateDesignSource} from '../../engine/design-3d.js'
import {cloud} from '../../engine/cloud.js'
import {dot,sub} from '../../engine/design-geometry.js'

const near=(x,y,e=.0001)=>assert(Number.isFinite(x)&&Math.abs(x-y)<e,x+' != '+y)
const n=256
for(const tube of [false,true])for(const support of ['cantilever','simplySupported']){
 const design={unit:'mm',frame:{center:[3,-7,15],span:1600},parts:[
   {part:33,name:'bar',density:5000,at:[20,10,5],...(tube?
     {height:1000,radius:20,innerRadius:12,rotate:[0,0,90]}:
     {size:[1000,30,40],rotate:[10,20,30]})},
   {part:0,name:'fixed',radius:30,at:[350,350,10]}
 ]}
 const bending={part:'bar',axis:tube?'y':'x',loadAxis:tube?'x':'y',support,forceN:100,uniformNPerM:15,
   selfWeight:tube,youngGPa:120,deform:true,samples:5,variants:[{name:'other',density:1800,youngGPa:70}]}
 const args={design,bending,detail:'full'}
 const plan=design3d(args),source=JSON.parse(JSON.stringify(plan.deformedSource))
 assert.deepEqual(plan.source,{design})
 assert(!('deform' in source.bending||'samples' in source.bending||'variants' in source.bending))
 assert.equal(design3d({...args,detail:'summary'}).deformedSource,undefined)
 validateDesignSource(source,n)
 const rest=designCloud(plan.source,n),bent=await cloud(source,n,{cache:false})
 assert.deepEqual(bent.slice(0,1200),designCloud(source,100))
 assert.deepEqual(rest,designCloud(plan.source,n))
 const {axes,pivot}=plan.parts[0],along=axes[tube?1:0],down=tube?[0,-1,0]:axes[1]
 const side=axes[2],mm=plan.frame.scale
 const I=tube?Math.PI*(20**4-12**4)/4:40*30**3/12
 const EI=120000*I,L=1000,P=100,q=(15+(tube?Math.PI*(20**2-12**2)*.005*9.81:0))/1000
 const f=x=>{
   if(support==='cantilever')return (P*x*x*(3*L-x)/6+q*x*x*(6*L*L-4*L*x+x*x)/24)/EI
   const u=Math.min(x,L-x)
   return (P*u*(3*L*L-4*u*u)/48+q*x*(L**3-2*L*x*x+x**3)/24)/EI
 }
 let moving=0,still=0,caps=0
 for(let b=0;b<rest.length;b+=12){
   if(rest[b+11]===0){
     still++
     assert.deepEqual(rest.slice(b,b+12),bent.slice(b,b+12))
     continue
   }
   moving++
   assert.equal(rest[b+3],bent[b+3])
   assert.deepEqual(rest.slice(b+7,b+12),bent.slice(b+7,b+12))
   const local=(data,k)=>[along,down,side].map(v=>dot(v,k?data.slice(b+4,b+7):sub(data.slice(b,b+3),pivot))/ (k?1:mm))
   const [x,y,z]=local(rest,0),[X,Y,Z]=local(bent,0),[a,h,c]=local(rest,1),[A,H,C]=local(bent,1)
   const u=x+L/2,s=(f(u+.001)-f(u-.001))/.002,w=Math.hypot(s,1)
   near(X,x-y*s/w,.0002);near(Y,f(u)+y/w,.0002);near(Z,z)
   near(A,(a-h*s)/w,2e-6);near(H,(h+a*s)/w,2e-6);near(C,c,2e-6)
   near(Math.hypot(A,H,C),1,2e-6)
   if(Math.abs(a)>.99)caps++
 }
 assert(moving>0&&still>0&&caps>0)
 for(const patch of [{samples:3},{deform:true},{variants:[]},{forceN:1e11}])
   assert.throws(()=>validateDesignSource({...source,bending:{...source.bending,...patch}},n),/design_3d/)
 const isolated=plan.source.design.parts[0].at[0]
 plan.deformedSource.design.parts[0].at[0]=42
 assert.equal(plan.source.design.parts[0].at[0],isolated)
 assert.equal(design.parts[0].at[0],isolated)
 console.log('Elastic particle surface OK',{tube,support,moving,still,caps})
}

// Plan the two sources in the public particle API with the guide's MCP
// request. No name or output file. Planning does not generate any frames.
import {fileURLToPath} from 'node:url'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {particles} from '../../engine/particles.js'
const home=fileURLToPath(new URL('../../',import.meta.url))
let handler
registerShapeTools((name,title,description,props,required,run)=>{
 if(name==='design_3d')handler=run
},{txt:value=>({type:'text',text:JSON.stringify(value)})})
const design={unit:'mm',params:{h:10},parts:[
 {name:'rail',at:[0,0,0],size:[300,'h',20],density:7800}
]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',forceN:10,youngGPa:200,
 uniformNPerM:8,selfWeight:true,samples:5,deform:true,
 variants:[{name:'A',density:2700,youngGPa:70},{name:'B',density:5000,youngGPa:100}]}
const d=JSON.parse(handler({design,bending})[0].text)
near(d.bending.totalForceN,16.99108,1e-10)
near(d.bending.profile.at(-1).deflectionMm,.340784685,1e-10)
const {act}=await particles(home,home,{source:d.source,target:d.deformedSource,count:128,set:{morph:'p'}})
assert.deepEqual(act.set.scene,d.source)
assert.deepEqual(act.set.target,d.deformedSource)
assert.equal(act.set.morph,'p')
assert.equal(act.set.count,128)
console.log('Elastic MCP to particle motion plan OK')
