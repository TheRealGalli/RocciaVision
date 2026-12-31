import assert from 'node:assert/strict'
import {openStage} from '../../engine/core/stage.js'
import {staticReceiver} from '../../engine/core/rain-relief.js'
import {motionRows,writeMaterialRows,WET_FLOW_BIT} from '../../engine/core/particle-motion.js'
import {library} from '../../engine/core/worlds/index.js'
import {NR} from '../../engine/core/gpu.js'

const base={scene:'plane',spin:0,dust:0,wet:1,wetFlow:'gravity'}
const model=set=>({name:'model',set:{...base,...set}})
const plan=world=>openStage({duration:5,acts:[{world}]},{},{plan:true})
const {sin,cos,hypot,PI,abs}=Math
const close=(v,target,epsilon=1e-6)=>assert(abs(v-target)<epsilon,[v,target].join(' != '))
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const unit=v=>v.map(x=>x/hypot(...v))
const projected=(g,n)=>g.map((x,i)=>x-dot(g,n)*n[i])
const rad=a=>Math.fround(a*PI/180)
let orientations=0
for(const roll of [0,90,-57])for(const tilt of [-90,0,45,79])for(const spin of [0,78,-91]){
  const turn=27+orientations,worldLight=orientations%2
  const p=await plan([model({roll,tilt,turn,spin,worldLight,scale:.7,size:880})])
  const layer=p.acts[0].layers[0]
  const {matrix}=staticReceiver(layer,msg=>assert.fail(msg))
  const rows=[0,4,8].map(i=>unit(matrix.slice(i,i+3)))
  const rotate=v=>rows.map(r=>dot(r,v))
  const [a,b]=[rad(roll),rad(tilt)],s=Math.fround(Math.fround(spin*Math.fround(PI))/180)
  // Inverse of spin → roll → tilt → turn, projected in the rest plane.
  const x=-cos(b)*sin(a),z=sin(b)
  const down=[x*cos(s)-z*sin(s),-cos(b)*cos(a),x*sin(s)+z*cos(s)]
  rotate(down).forEach((x,k)=>close(x,k===1?-1:0))
  const horizontal=unit(rows[1])
  close(hypot(...projected(down,horizontal)),0)
  for(const n of [[0,0,1],[0,1,0],unit([.8,-1,1]),unit([-1,.3,1])]){
    const slope=projected(down,n)
    const world=rotate(slope)
    const expected=projected([0,-1,0],unit(rotate(n)))
    world.forEach((v,k)=>close(v,expected[k]))
    close(dot(n,slope),0)
    assert(world[1]<1e-6&&hypot(...world)<=1+1e-6)
  }
  orientations++
}

for(const bad of [{wetFlow:false},{wetFlow:null},{wetFlow:'down'},{wetFlow:1},{spin:'t'},{dust:.02},
  {roll:'p'},{scale:-1},{tilt:NaN},{target:'other'},{wave:.1},{assemble:.4},{motion:[]}]){
  await assert.rejects(plan([model(bad)]),/wetFlow/)
}
const rain={name:'rain',set:{wind:0,windZ:0,relief:{resolution:32}}}
const withRain=await plan([rain,model({coating:'macro',wet:'p'})])
assert(withRain.acts[0].rainRelief.coat)
await assert.rejects(plan([rain,model({wetSource:{}})]),/coat:false/)
await plan([model({wetSource:{}})])
await plan([model({wet:0})])
assert(!library.model.shaderFor([{wetSource:{},coating:'macro'}]).includes('rv_run_film'))
for(const shader of [library.model.wgsl,library.model.liveWithRain(),library.model.shaderFor([base,{}])]){
  assert(shader.includes('rv_run_film')&&shader.includes('rv_local_film'))
  assert(shader.includes('&'+WET_FLOW_BIT+'u'))
}
for(const tail of [0,9]){
  const rows=Array.from({length:motionRows(tail?32:0,tail,true)},()=>[0,0,0,0])
  const args=tail?[rows,0,rows.slice(0,5),[1,2,3,4],32,rows.slice(0,3),true]:[rows,0,null,null,0,null,false]
  for(let i=0;i<6;i++){
    args[1]=34+i*10
    writeMaterialRows(...args)
    const value=rows[NR+i][3]
    assert.equal(value&WET_FLOW_BIT,0)
    writeMaterialRows(...args,true)
    assert.equal(Math.fround(rows[NR+i][3]),value+WET_FLOW_BIT)
    writeMaterialRows(...args)
    assert.equal(rows[NR+i][3],value)
  }
  assert(rows.length*32<=32576)
}
console.log('Wet flow CPU ·',orientations,'rotations, static guards and all six material headers')

if(process.argv.includes('--gpu'))await gpu()
async function gpu(){
  const {chip,envOf,closeChip}=await import('../../engine/video.js')
  const W=320,H=336,count=65536
  const env={...envOf('.'),build:{async cloud(){
    const a=new Float32Array(count*12)
    for(let i=0;i<count;i++)a.set([(i%256-127.5)*3,((i>>8)-127.5)*3,0,1,0,0,1,0,.13,.23,.35,0],i*12)
    return a
  }}}
  const doc={size:[W,H],pointFilter:'quadratic',pointOrder:'balanced',staticGrain:true,fps:60,
    shutter:0,hold:0,duration:4}
  async function frames(set,cameraTilt=0){
    const camera={turn:0,tilt:cameraTilt,distance:1500,lens:1518.75}
    const world=[model({count,coating:'macro',bright:.65,...set})]
    const v=await openStage({...doc,acts:[{world,camera,light:{glow:0,whiteGlow:0}}]},env)
    try{
      const answer=[]
      for(const t of [1.76,1.99,2.01,2.24])answer.push(Buffer.from(await v.pixels(t)))
      assert(answer[0].equals(Buffer.from(await v.pixels(1.76))))
      return answer
    }finally{await v.free()}
  }
  // With the face rolled a quarter turn, local -Y projects rightward.
  // Downhill advances 80 * .25 * (320 / 1080) * (1518.75 / 1500) = 6 px.
  // Correlate temporal differences to discard all pinned highlights.
  function score([a,b,c,d],dx,dy){
    let cross=0,aa=0,bb=0
    for(let y=64;y<H-64;y++)for(let x=64;x<W-64;x++){
      const i=4*(y*W+x)+1,j=i+4*(dy*W+dx)
      const u=b[i]-a[i],v=d[j]-c[j]
      cross+=u*v
      aa+=u*u
      bb+=v*v
    }
    assert(aa>1000&&bb>1000)
    return cross/Math.sqrt(aa*bb)
  }
  try{
    const {errors}=await chip()
    for(const worldLight of [0,1]){
      const f=await frames({worldLight,roll:90})
      const down=score(f,0,6),up=score(f,0,-6),right=score(f,6,0),left=score(f,-6,0)
      console.log('GPU wet flow',JSON.stringify({worldLight,down,up,right,left}))
      assert(down>0&&down>Math.max(up,right,left))
      const plate=await frames({worldLight,tilt:-90},47)
      assert(plate[0].some((x,i)=>i%4!==3&&x>30))
      assert(plate.every(x=>x.equals(plate[0])))
    }
    const dry=await frames({wet:0})
    const bypass=await frames({firstPart:1})
    assert(dry.every(x=>x.equals(dry[0]))&&bypass.every(x=>x.equals(dry[0])))
    assert.deepEqual(errors,[])
  }finally{closeChip()}
}
