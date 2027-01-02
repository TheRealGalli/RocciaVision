// The two input points are centres of the outer mating faces. All other
// positions are measured in the strut's local frame, parallel to its Y axis.
import {types} from 'node:util'

export const example={
  radius:.055, flangeRadius:.12, flangeThickness:.026, boltCount:6,
  connections:[
    {id:'left',start:[-.55,0,.2],end:[-.12,1.1,-.15]},
    {id:'right',start:[.55,0,.2],end:[.12,1.1,-.15],phase:30}
  ]
}

const options=['radius','flangeRadius','flangeThickness','boltCount','boltRadius','phase']
const fields=['id','start','end',...options]
const degrees=180/Math.PI
function check(value,message){
  if(!value)throw new RangeError('fasteners: '+message)
}
function data(object,key){
  const d=Object.getOwnPropertyDescriptor(object,key)
  check(d?.enumerable && Object.hasOwn(d,'value') && d.value!==undefined,'expected JSON data')
  return d.value
}
function record(input,keys){
  check(input && typeof input==='object' && !types.isProxy(input) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(input)),'expected an object')
  const result=Object.create(null)
  for(const k of Reflect.ownKeys(input)){
    check(keys.includes(k),'unexpected field '+String(k).slice(0,64))
    result[k]=data(input,k)
  }
  return result
}
function list(a,lo,hi,key){
  check(!types.isProxy(a) && Array.isArray(a) && Object.getPrototypeOf(a)===Array.prototype &&
    a.length>=lo && a.length<=hi && Reflect.ownKeys(a).length===a.length+1,
    key+' requires a dense array of length '+lo+'..'+hi)
  return Array.from({length:a.length},(_,i)=>data(a,i))
}
function number(x,lo,hi,key){
  check(Number.isFinite(x) && x>=lo && x<=hi,key+' outside '+lo+'..'+hi)
  return x===0?0:x
}
const point=(p,key)=>list(p,3,3,key).map(x=>number(x,-1e6,1e6,key))

function validateOptions(input){
  for(const key of options){
    if(input[key]===undefined)continue
    if(key==='boltCount'){
      check(Number.isInteger(input[key]) && input[key]>=3 && input[key]<=24,'boltCount must be an integer 3..24')
    }else if(key==='phase'){
      input.phase=number(input.phase,-36000,36000,key)
    }else number(input[key],1e-6,key==='boltRadius'?1e5:1e6,key)
  }
}

function plan(input,ids){
  validateOptions(input)
  const {id,start:a,end:b}=input
  check(typeof id==='string' && id.length<=48 && /^[A-Za-z][A-Za-z0-9_-]*$/.test(id) &&
    id!=='prototype' && !Object.hasOwn(Object.prototype,id) && !ids.has(id),'invalid or duplicate id')
  ids.add(id)
  const start=point(a,'start'),end=point(b,'end')
  const delta=end.map((x,k)=>x-start[k])
  const length=number(Math.hypot(...delta),.001,1e6,'segment length')
  const axis=delta.map(x=>x/length)
  const center=start.map((x,k)=>x+.5*delta[k])
  // Rz Ry Rx maps local +Y to (-sin(z)cos(x), cos(z)cos(x), sin(x)).
  // At either Z pole local +X stays parallel to world +X.
  const [dx,dy,dz]=axis, xy=Math.hypot(dx,dy)
  const rotation=[degrees*Math.atan2(dz,xy),0,xy?degrees*Math.atan2(-dx,dy):0]
    .map(angle=>angle===0?0:angle)
  const {radius=length*.055,boltCount=6,phase=0}=input
  const {flangeRadius=radius*2.15,flangeThickness=radius*.48}=input
  number(flangeRadius,1e-6,1e6,"flangeRadius")
  number(flangeThickness,1e-6,1e6,"flangeThickness")
  const span=length-2*flangeThickness
  check(span>=1e-6,'flanges consume the entire segment')
  // Clearance uses the inscribed polygon of the flat flange face. Test
  // washer bounds as circles, conservatively including the hex heads.
  const bevel=.08*Math.min(flangeThickness,flangeRadius)
  const flat=(flangeRadius-bevel)*Math.cos(Math.PI/48)
  const pitch=(radius+flat)/2
  const room=Math.min(pitch-radius,pitch*Math.sin(Math.PI/boltCount))
  check(room>0,'flangeRadius leaves no flat face around the strut')
  const {boltRadius=Math.min(.18*radius,.7*room)}=input
  number(boltRadius,1e-6,1e5,'boltRadius')
  const washerRadius=1.24*boltRadius, washerHeight=.18*boltRadius, headHeight=.77*boltRadius
  check(washerRadius<room,'washers overlap or exceed the flange face')
  check(2*(washerHeight+headHeight)<span,'opposing bolt heads overlap')
  return {id,start,end,axis,center,rotation,length,span,radius,flangeRadius,flangeThickness,
    bevel,pitch,phase,boltCount,boltRadius,washerRadius,washerHeight,headHeight}
}

export function run(input){
  const raw=record(input,[...fields,'connections'])
  const ids=new Set(),connections=[]
  if(raw.connections===undefined){
    connections.push(plan({id:'link',...raw},ids))
  }else{
    const {connections:rows,...common}=raw
    check(Object.keys(common).every(k=>options.includes(k)),'put id, start and end on each connection')
    validateOptions(common)
    for(const row of list(rows,1,64,'connections')){
      connections.push(plan({...common,...record(row,fields)},ids))
    }
  }

  const meshes={},instances=[],cache=new Map()
  const prefix=connections[0].id
  const shaft=prefix+'_steel',rim=prefix+'_rim',head=prefix+'_brass'
  const materials={
    [shaft]:{color:'#5a6879',metalness:.86,roughness:.31,emission:0},
    [rim]:{color:'#b8c5d3',metalness:.91,roughness:.23,emission:0},
    [head]:{color:'#e4ae65',metalness:.84,roughness:.28,emission:0}
  }
  function cylinder(key,radius,height,segments,round=0){
    const desc={type:'cylinder',radius,height,segments}
    if(round)Object.assign(desc,{round,bevelSegments:1})
    const signature=JSON.stringify(desc)
    if(cache.has(signature))return cache.get(signature)
    meshes[key]=desc
    cache.set(signature,key)
    return key
  }
  for(const c of connections){
    const {id,span,boltCount,pitch,boltRadius,headHeight,washerHeight}=c
    const strut=cylinder(id+'_tube',c.radius,span,36)
    const flange=cylinder(id+'_disc',c.flangeRadius,c.flangeThickness,48,c.bevel)
    const washer=cylinder(id+'_washer',c.washerRadius,washerHeight,20)
    const bolt=cylinder(id+'_hex',boltRadius,headHeight,6,.1*boltRadius)
    const root=id+'_strut'
    instances.push({id:root,mesh:strut,material:shaft,position:c.center.slice(),rotation:c.rotation.slice()})
    for(const sign of [-1,1]){
      const side=id+(sign<0?'_a':'_b')
      const plate=side+'_flange'
      instances.push({id:plate,mesh:flange,parent:root,material:rim,
        position:[0,sign*(span+c.flangeThickness)/2,0]})
      for(let j=0;j<boltCount;j++){
        const angle=(c.phase+360*j/boltCount)/degrees
        const x=pitch*Math.cos(angle),z=pitch*Math.sin(angle)
        const y=-sign*(c.flangeThickness+washerHeight)/2
        instances.push({id:side+'_washer_'+j,mesh:washer,parent:plate,material:shaft,position:[x,y,z]})
        instances.push({id:side+'_bolt_'+j,mesh:bolt,parent:plate,material:head,
          position:[x,y-sign*(washerHeight+headHeight)/2,z],rotation:[0,angle===0?0:-angle*degrees,0]})
      }
    }
  }
  return {meshes,materials,instances,connections}
}
